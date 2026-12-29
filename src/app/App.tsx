import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  ClipboardList,
  UserCheck,
  Shield,
  ChevronRight,
  Maximize,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Search,
  Delete,
  Clock,
  Lock,
} from "lucide-react";
import {
  Employee,
  AppView,
  AttendanceRecord,
  LeaveRequest,
  LocationData,
  AppSettings,
  LeaveType,
} from "../types";
import { api } from "../services/api";
import { supabase } from "../services/supabase";
import {
  getTodayStr,
  getNowTime,
  getCheckInStatus,
  timeToMinutes,
  minutesToTime,
  fetchAddressFromCoordinates,
  syncServerTime,
  getServerTime,
  isOvertimeExpired,
  OVERTIME_MAX_TIME,
  getActiveOvertimeContext,
  isMedianApp,
} from "../utils";
import { EmployeeView } from "../features/employee/EmployeeView";
import { AdminView } from "../features/admin/AdminView";
import { AdminLogin } from "../features/auth/AdminLogin";
import { InstallPwaButton } from "../components/InstallPwaButton";
import { VersionChecker } from "../components/VersionChecker";
import { ThemeToggle } from "../components/ThemeToggle";

// ─── Scan Toast ────────────────────────────────────────────────────────────────

function ScanToast({
  message,
  type,
  onDone,
}: {
  message: string;
  type: "success" | "warning" | "error";
  onDone: () => void;
}) {
  useEffect(() => {
    const t = setTimeout(onDone, 3800);
    return () => clearTimeout(t);
  }, [onDone]);

  const colors = {
    success: "bg-emerald-600 text-white border-emerald-500/40",
    warning: "bg-amber-500 text-white border-amber-400/40",
    error: "bg-rose-600 text-white border-rose-500/40",
  };
  const icons = {
    success: <CheckCircle2 className="w-5 h-5 shrink-0" />,
    warning: <AlertCircle className="w-5 h-5 shrink-0" />,
    error: <XCircle className="w-5 h-5 shrink-0" />,
  };

  return (
    <div
      className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] max-w-[92vw] sm:max-w-md flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl border text-sm font-semibold ${colors[type]}`}
      style={{
        animation: "toastSlideDown 0.28s cubic-bezier(0.16, 1, 0.3, 1)",
        marginTop: "env(safe-area-inset-top)",
      }}
      role="alert"
    >
      <style>{`
        @keyframes toastSlideDown {
          from { transform: translate(-50%, -18px) scale(0.96); opacity: 0; }
          to   { transform: translate(-50%, 0) scale(1); opacity: 1; }
        }
      `}</style>
      {icons[type]}
      <span className="leading-snug">{message}</span>
    </div>
  );
}

// ─── Main App ──────────────────────────────────────────────────────────────────

export default function App() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings>({
    allowQrScan: true,
    allowFaceScan: true,
  });

  const [view, setView] = useState<AppView | "admin_login">(() => {
    return (localStorage.getItem("fast-absen-view") as AppView | "admin_login") || "login";
  });
  const [currentEmployee, setCurrentEmployee] = useState<Employee | null>(() => {
    const saved = localStorage.getItem("fast-absen-emp");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return null;
      }
    }
    return null;
  });

  const closingOvertimeIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    localStorage.setItem("fast-absen-view", view);
  }, [view]);

  useEffect(() => {
    if (currentEmployee) {
      localStorage.setItem("fast-absen-emp", JSON.stringify(currentEmployee));
    } else {
      localStorage.removeItem("fast-absen-emp");
    }
  }, [currentEmployee]);

  const [toast, setToast] = useState<{
    msg: string;
    type: "success" | "warning" | "error";
  } | null>(null);
  const [loading, setLoading] = useState(true);

  // ─── Auto-close expired overtime sessions at mandatory 04:00 WIB cutoff ─────
  const closeExpiredOvertimeRecords = useCallback(
    async (records: AttendanceRecord[], notifyForEmployeeId?: string) => {
      const now = getServerTime();
      const expired = records.filter(
        (r) =>
          isOvertimeExpired(r, now) && !closingOvertimeIdsRef.current.has(r.id)
      );
      if (expired.length === 0) return;

      for (const rec of expired) {
        closingOvertimeIdsRef.current.add(rec.id);
        const updated: AttendanceRecord = { ...rec, lemburOut: OVERTIME_MAX_TIME };
        try {
          await api.saveAttendanceRecord(updated);
          setAttendance((prev) =>
            prev.map((item) => (item.id === rec.id ? updated : item))
          );
          if (notifyForEmployeeId && rec.employeeId === notifyForEmployeeId) {
            setToast({
              msg: `Lembur (${rec.date}) otomatis diselesaikan pukul ${OVERTIME_MAX_TIME} WIB. Pagi ini Anda bisa absen masuk seperti biasa.`,
              type: "warning",
            });
          }
        } catch (err) {
          console.error("[OvertimeAutoClose] Failed to auto-close:", rec.id, err);
          closingOvertimeIdsRef.current.delete(rec.id);
        }
      }
    },
    []
  );

  // Load initial data (non-blocking time sync so startup is fast!)
  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      setLoading(true);
      const fallbackTimer = setTimeout(() => {
        if (isMounted) setLoading(false);
      }, 6000);

      // Sync server time in background without stalling UI
      syncServerTime().catch(() => {});

      try {
        const [emps, atts, leaves, sets] = await Promise.all([
          api.getEmployees().catch(() => [] as Employee[]),
          api.getAttendance().catch(() => [] as AttendanceRecord[]),
          api.getLeaveRequests().catch(() => [] as LeaveRequest[]),
          api.getSettings().catch(() => ({ allowQrScan: true, allowFaceScan: true })),
        ]);

        if (isMounted) {
          setEmployees(emps);
          setCurrentEmployee((prev) => {
            if (!prev) return null;
            return emps.find((e) => e.id === prev.id) || null;
          });
          setAttendance(atts);
          setLeaveRequests(leaves);
          setAppSettings(sets);
        }
      } catch (err) {
        console.warn("[App] Error loading initial data:", err);
      } finally {
        clearTimeout(fallbackTimer);
        if (isMounted) setLoading(false);
      }
    }

    loadData();

    const channel = supabase
      .channel("app-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance" }, () => {
        api.getAttendance().then(setAttendance).catch(() => {});
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "leave_requests" }, () => {
        api.getLeaveRequests().then(setLeaveRequests).catch(() => {});
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "employees" }, () => {
        api
          .getEmployees()
          .then((emps) => {
            setEmployees(emps);
            setCurrentEmployee((prev) => {
              if (!prev) return null;
              return emps.find((e) => e.id === prev.id) || prev;
            });
          })
          .catch(() => {});
        api.getSettings().then(setAppSettings).catch(() => {});
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "app_settings" }, () => {
        api.getSettings().then(setAppSettings).catch(() => {});
      })
      .subscribe();

    return () => {
      isMounted = false;
      supabase.removeChannel(channel);
    };
  }, []);

  // Run overtime cutoff check whenever attendance updates and every 20 seconds
  useEffect(() => {
    if (attendance.length === 0) return;
    closeExpiredOvertimeRecords(attendance, currentEmployee?.id);

    const interval = setInterval(() => {
      closeExpiredOvertimeRecords(attendance, currentEmployee?.id);
    }, 20000);
    return () => clearInterval(interval);
  }, [attendance, currentEmployee?.id, closeExpiredOvertimeRecords]);

  const handleScan = useCallback(
    async (
      empId: string,
      action?: "absen" | "lemburIn" | "lemburOut" | "pulang_cepat",
      photoData?: string,
      location?: LocationData,
      reason?: string
    ) => {
      const emp = employees.find((e) => e.id === empId);
      if (!emp) {
        setToast({ msg: "ID karyawan tidak dikenali", type: "error" });
        return;
      }

      // Resolve readable address in parallel safely (never stall excessively)
      let enrichedLoc = location ? { ...location } : undefined;
      if (enrichedLoc && !enrichedLoc.address) {
        const address = await fetchAddressFromCoordinates(enrichedLoc.lat, enrichedLoc.lng);
        if (address) enrichedLoc.address = address;
      }

      const today = getTodayStr();
      const now = getNowTime();
      const serverNow = getServerTime();

      // Upload proof photo
      let finalPhotoUrl = photoData;
      if (photoData) {
        finalPhotoUrl = await api.uploadPhoto(
          photoData,
          `attendance/${today}/${empId}-${Date.now()}.jpg`
        );
      }

      // ─── OVERTIME START (supports after check-out & late night < 04:00) ────
      if (action === "lemburIn") {
        const { record: otRec } = getActiveOvertimeContext(attendance, empId, serverNow);
        if (!otRec || !otRec.checkOut) {
          setToast({
            msg: "Gagal: Anda harus absen pulang terlebih dahulu sebelum memulai lembur!",
            type: "error",
          });
          return;
        }
        if (otRec.lemburIn && !otRec.lemburOut) {
          setToast({ msg: "Anda sudah sedang dalam sesi lembur.", type: "warning" });
          return;
        }
        const updated: AttendanceRecord = {
          ...otRec,
          lemburIn: now,
          photoLemburIn: finalPhotoUrl,
          locationLemburIn: enrichedLoc,
        };
        try {
          await api.saveAttendanceRecord(updated);
          setAttendance((prev) => prev.map((r) => (r.id === otRec.id ? updated : r)));
          setToast({
            msg: `${emp.name} — Lembur dimulai pukul ${now} (maks ${OVERTIME_MAX_TIME} WIB)`,
            type: "success",
          });
        } catch {
          setToast({ msg: "Gagal memproses lembur. Periksa koneksi internet.", type: "error" });
        }
        return;
      }

      // ─── OVERTIME FINISH (supports overnight < 04:00 & clamps cutoff) ──────
      if (action === "lemburOut") {
        const { record: otRec } = getActiveOvertimeContext(attendance, empId, serverNow);
        if (!otRec || !otRec.lemburIn) {
          setToast({
            msg: "Tidak ada sesi lembur aktif (atau sudah otomatis selesai pukul 04:00).",
            type: "warning",
          });
          return;
        }
        const expiredNow = isOvertimeExpired(otRec, serverNow);
        const finalOut = expiredNow ? OVERTIME_MAX_TIME : now;
        const updated: AttendanceRecord = {
          ...otRec,
          lemburOut: finalOut,
          photoLemburOut: finalPhotoUrl,
          locationLemburOut: enrichedLoc,
        };
        try {
          await api.saveAttendanceRecord(updated);
          setAttendance((prev) => prev.map((r) => (r.id === otRec.id ? updated : r)));
          setToast({
            msg: `${emp.name} — Lembur selesai pukul ${finalOut}${
              expiredNow ? " (batas maks 04:00 WIB)" : ""
            }`,
            type: "success",
          });
        } catch {
          setToast({ msg: "Gagal menyimpan data lembur. Periksa koneksi internet.", type: "error" });
        }
        return;
      }

      // ─── NORMAL CHECK-IN / CHECK-OUT / PULANG CEPAT ────────────────────────
      const existingIdx = attendance.findIndex((r) => r.date === today && r.employeeId === empId);

      if (existingIdx === -1) {
        if (action === "pulang_cepat") {
          setToast({
            msg: "Gagal: Anda harus Absen Masuk terlebih dahulu sebelum pulang cepat!",
            type: "error",
          });
          return;
        }

        // Auto check-out previous day for field workers if they forgot
        if (emp.isFieldWorker) {
          const pastUnfinishedList = attendance.filter(
            (r) => r.employeeId === empId && r.date < today && r.checkIn && !r.checkOut
          );
          for (const pastUnfinished of pastUnfinishedList) {
            const updatedPast = { ...pastUnfinished, checkOut: "23:59" };
            try {
              await api.saveAttendanceRecord(updatedPast);
              setAttendance((prev) =>
                prev.map((r) => (r.id === updatedPast.id ? updatedPast : r))
              );
            } catch (e) {
              console.error("Gagal auto checkout hari sebelumnya", e);
            }
          }
        }

        const status = emp.isFieldWorker ? "hadir" : getCheckInStatus(now);
        const newRecord: AttendanceRecord = {
          id: `${today}-${empId}`,
          employeeId: empId,
          date: today,
          checkIn: now,
          photoCheckIn: finalPhotoUrl,
          locationCheckIn: enrichedLoc,
          status,
        };
        try {
          await api.saveAttendanceRecord(newRecord);
          setAttendance((prev) => [...prev, newRecord]);
          if (emp.isFieldWorker) {
            setToast({ msg: `${emp.name} — Check-in Lapangan pukul ${now}`, type: "success" });
          } else if (status === "hadir") {
            setToast({ msg: `${emp.name} — Check-in tepat waktu pukul ${now}`, type: "success" });
          } else {
            setToast({ msg: `${emp.name} — Terlambat! Check-in pukul ${now}`, type: "warning" });
          }
        } catch {
          setToast({ msg: "Gagal check-in. Periksa koneksi internet Anda.", type: "error" });
        }
      } else {
        const rec = attendance[existingIdx];
        if (rec.checkOut) {
          setToast({
            msg: "Sudah absen pulang hari ini. Anda bisa lembur di tab Lembur atau absen masuk besok.",
            type: "warning",
          });
          return;
        }

        const currentMins = timeToMinutes(now);
        const isSaturday = serverNow.getDay() === 6;
        const requiredCheckOutMins = isSaturday ? 12 * 60 : 17 * 60;

        if (action !== "pulang_cepat" && currentMins < requiredCheckOutMins && !emp.isFieldWorker) {
          setToast({
            msg: `Belum waktunya pulang! Jam kerja selesai pukul ${minutesToTime(
              requiredCheckOutMins
            )}`,
            type: "error",
          });
          return;
        }

        const updated: AttendanceRecord = {
          ...rec,
          checkOut: now,
          photoCheckOut: finalPhotoUrl,
          locationCheckOut: enrichedLoc,
          ...(action === "pulang_cepat" && { isPulangCepat: true, pulangCepatReason: reason }),
        };
        try {
          await api.saveAttendanceRecord(updated);
          setAttendance((prev) => prev.map((r, i) => (i === existingIdx ? updated : r)));
          setToast({ msg: `${emp.name} — Absen pulang pukul ${now}`, type: "success" });
        } catch {
          setToast({ msg: "Gagal check-out. Periksa koneksi internet Anda.", type: "error" });
        }
      }
    },
    [attendance, employees]
  );

  const handleLeaveSubmit = async (req: Omit<LeaveRequest, "id" | "status" | "submittedAt">) => {
    const newReq: LeaveRequest = {
      ...req,
      id: `LR${Date.now()}`,
      status: "pending",
      submittedAt: new Date().toISOString(),
    };
    try {
      await api.saveLeaveRequest(newReq);
      setLeaveRequests((prev) => [...prev, newReq]);
      setToast({ msg: "Pengajuan izin berhasil dikirim", type: "success" });
    } catch {
      setToast({ msg: "Gagal mengirim pengajuan izin", type: "error" });
    }
  };

  const handleApprove = async (id: string, newType?: LeaveType) => {
    const req = leaveRequests.find((r) => r.id === id);
    if (req) {
      const updated = { ...req, status: "approved" as const };
      if (newType) updated.type = newType;
      try {
        await api.saveLeaveRequest(updated);
        setLeaveRequests((prev) => prev.map((r) => (r.id === id ? updated : r)));
        setToast({ msg: "Pengajuan berhasil disetujui", type: "success" });
      } catch {
        setToast({ msg: "Gagal menyetujui izin", type: "error" });
      }
    }
  };

  const handleReject = async (id: string) => {
    const req = leaveRequests.find((r) => r.id === id);
    if (req) {
      const updated = { ...req, status: "rejected" as const };
      try {
        await api.saveLeaveRequest(updated);
        setLeaveRequests((prev) => prev.map((r) => (r.id === id ? updated : r)));
        setToast({ msg: "Pengajuan ditolak", type: "warning" });
      } catch {
        setToast({ msg: "Gagal menolak izin", type: "error" });
      }
    }
  };

  if (loading) {
    return (
      <div className="min-h-dvh bg-background flex flex-col items-center justify-center p-6">
        <img
          src="/pwa-192x192.png"
          alt="FAST ABSEN"
          className="w-16 h-16 rounded-2xl shadow-lg shadow-teal-900/20 mb-4 animate-pulse object-cover"
        />
        <p className="font-bold text-foreground text-base tracking-tight">FAST ABSEN</p>
        <p className="text-xs text-muted-foreground mt-1">Memuat data absensi…</p>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <VersionChecker />
      {toast && (
        <ScanToast message={toast.msg} type={toast.type} onDone={() => setToast(null)} />
      )}

      {view === "admin_login" ? (
        <AdminLogin onLogin={() => setView("admin")} onBack={() => setView("login")} />
      ) : view === "admin" ? (
        <AdminView
          attendance={attendance}
          leaveRequests={leaveRequests}
          employees={employees}
          appSettings={appSettings}
          onUpdateSettings={async (newSettings) => {
            try {
              await api.saveSettings(newSettings);
              setAppSettings(newSettings);
              setToast({
                msg: "Pengaturan metode absen berhasil disimpan!",
                type: "success",
              });
            } catch {
              setToast({ msg: "Gagal menyimpan pengaturan", type: "error" });
            }
          }}
          onApprove={handleApprove}
          onReject={handleReject}
          onLogout={() => setView("login")}
          onAddEmployee={async (emp) => {
            try {
              await api.saveEmployee(emp);
              setEmployees((prev) => [...prev, emp]);
              setToast({ msg: `Karyawan ${emp.name} berhasil ditambahkan`, type: "success" });
            } catch {
              setToast({ msg: "Gagal menambahkan karyawan", type: "error" });
            }
          }}
          onEditEmployee={async (emp) => {
            try {
              await api.saveEmployee(emp);
              setEmployees((prev) => prev.map((e) => (e.id === emp.id ? emp : e)));
              setToast({ msg: "Data karyawan berhasil diperbarui", type: "success" });
            } catch {
              setToast({ msg: "Gagal memperbarui data karyawan", type: "error" });
            }
          }}
          onDeleteEmployee={async (id) => {
            try {
              await api.deleteEmployee(id);
              setEmployees((prev) => prev.filter((emp) => emp.id !== id));
              setToast({ msg: "Karyawan berhasil dihapus", type: "success" });
            } catch {
              setToast({ msg: "Gagal menghapus karyawan", type: "error" });
            }
          }}
        />
      ) : view === "employee" && currentEmployee ? (
        <EmployeeView
          employee={currentEmployee}
          attendance={attendance}
          leaveRequests={leaveRequests}
          employees={employees}
          appSettings={appSettings}
          onScanSuccess={handleScan}
          onLeaveSubmit={handleLeaveSubmit}
          onLogout={() => {
            setCurrentEmployee(null);
            setView("login");
          }}
          onUpdateEmployee={async (emp) => {
            await api.saveEmployee(emp);
            setEmployees((prev) => prev.map((e) => (e.id === emp.id ? emp : e)));
            setCurrentEmployee(emp);
            setToast({ msg: "Data akun berhasil diperbarui!", type: "success" });
          }}
        />
      ) : (
        <LoginSelectionView
          employees={employees}
          onEmployeeLogin={(id) => {
            const found = employees.find((e) => e.id === id);
            if (!found) return;
            setCurrentEmployee(found);
            setView("employee");
          }}
          onAdminLogin={() => setView("admin_login")}
        />
      )}
    </div>
  );
}

// ─── Login Selection View ──────────────────────────────────────────────────────

function LoginSelectionView({
  onEmployeeLogin,
  onAdminLogin,
  employees,
}: {
  onEmployeeLogin: (id: string) => void;
  onAdminLogin: () => void;
  employees: Employee[];
}) {
  const [mode, setMode] = useState<"select" | "employee" | "pin">("select");
  const [selectedEmp, setSelectedEmp] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [nowClock, setNowClock] = useState(() => getServerTime());

  useEffect(() => {
    const timer = setInterval(() => setNowClock(getServerTime()), 1000);
    return () => clearInterval(timer);
  }, []);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.id.toLowerCase().includes(q) ||
        e.position.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q)
    );
  }, [employees, searchQuery]);

  const verifyPin = useCallback(
    (code: string) => {
      const emp = employees.find((e) => e.id === selectedEmp);
      if (emp?.pin === code) {
        onEmployeeLogin(selectedEmp);
      } else {
        setPinError("PIN yang Anda masukkan salah. Silakan coba lagi.");
        setPinInput("");
      }
    },
    [employees, selectedEmp, onEmployeeLogin]
  );

  useEffect(() => {
    if (mode !== "pin") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" && pinInput.length === 6) {
        verifyPin(pinInput);
      } else if (/^[0-9]$/.test(e.key)) {
        if (pinInput.length < 6) {
          const next = pinInput + e.key;
          setPinInput(next);
          setPinError("");
          if (next.length === 6) {
            setTimeout(() => verifyPin(next), 120);
          }
        }
      } else if (e.key === "Backspace") {
        if (pinInput.length > 0) {
          setPinInput((prev) => prev.slice(0, -1));
          setPinError("");
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mode, pinInput, verifyPin]);

  const timeStr = `${String(nowClock.getHours()).padStart(2, "0")}:${String(
    nowClock.getMinutes()
  ).padStart(2, "0")}:${String(nowClock.getSeconds()).padStart(2, "0")}`;
  const dateLabel = nowClock.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const handleDigitClick = (digit: string) => {
    if (pinInput.length >= 6) return;
    const next = pinInput + digit;
    setPinInput(next);
    setPinError("");
    if (next.length === 6) {
      setTimeout(() => verifyPin(next), 120);
    }
  };

  return (
    <div className="min-h-dvh relative overflow-hidden bg-background flex flex-col items-center justify-center p-4 sm:p-6 pt-safe pb-safe transition-colors">
      {/* Subtle decorative orbs */}
      <div className="pointer-events-none fixed -top-24 -left-24 w-72 h-72 rounded-full bg-teal-400/15 dark:bg-teal-500/10 blur-3xl" />
      <div className="pointer-events-none fixed -bottom-24 -right-24 w-80 h-80 rounded-full bg-sky-400/15 dark:bg-sky-500/10 blur-3xl" />

      <div className="fixed top-4 right-4 z-20 flex items-center gap-2" style={{ marginTop: "env(safe-area-inset-top)" }}>
        <ThemeToggle showLabel />
        {!isMedianApp() && (
          <button
            type="button"
            onClick={() => {
              if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen().catch(() => {});
              } else {
                document.exitFullscreen().catch(() => {});
              }
            }}
            className="hidden sm:flex p-2.5 bg-card/90 backdrop-blur-md border border-border rounded-xl shadow-sm text-muted-foreground hover:text-primary hover:border-primary/30 transition-all"
            title="Layar Penuh"
          >
            <Maximize className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="w-full max-w-md relative z-10">
        {/* Brand & live clock */}
        <div className="text-center mb-7">
          <img
            src="/pwa-192x192.png"
            alt="FAST ABSEN"
            className="w-18 h-18 rounded-2xl mx-auto mb-4 shadow-xl shadow-teal-900/25 object-cover ring-4 ring-white/80"
          />
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
            FAST ABSEN
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Sistem Absensi Karyawan Modern
          </p>

          <div className="inline-flex items-center gap-2 mt-4 px-3.5 py-1.5 rounded-full bg-card/90 border border-border shadow-xs text-xs text-muted-foreground">
            <Clock className="w-3.5 h-3.5 text-primary" />
            <span className="font-mono font-bold text-foreground tabular-nums">{timeStr}</span>
            <span className="text-border">|</span>
            <span>{dateLabel}</span>
          </div>
        </div>

        {/* Mode: Role Selection */}
        {mode === "select" && (
          <div className="space-y-3">
            <InstallPwaButton />

            <button
              type="button"
              onClick={() => setMode("employee")}
              className="w-full bg-card border border-border rounded-2xl p-5 flex items-center gap-4 hover:border-primary/40 hover:shadow-md active:scale-[0.99] transition-all group text-left shadow-sm"
            >
              <div className="w-12 h-12 bg-teal-50 border border-teal-100 rounded-2xl flex items-center justify-center shrink-0 group-hover:bg-teal-600 group-hover:border-teal-600 transition-colors">
                <UserCheck className="w-6 h-6 text-teal-700 group-hover:text-white transition-colors" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-foreground text-base leading-tight">
                  Masuk sebagai Karyawan
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Absen masuk, pulang, lembur &amp; pengajuan izin
                </p>
              </div>
              <ChevronRight className="w-5 h-5 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>

            <button
              type="button"
              onClick={onAdminLogin}
              className="w-full bg-card border border-border rounded-2xl p-5 flex items-center gap-4 hover:border-primary/40 hover:shadow-md active:scale-[0.99] transition-all group text-left shadow-sm"
            >
              <div className="w-12 h-12 bg-slate-100 border border-slate-200 rounded-2xl flex items-center justify-center shrink-0 group-hover:bg-slate-900 group-hover:border-slate-900 transition-colors">
                <Shield className="w-6 h-6 text-slate-700 group-hover:text-white transition-colors" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-foreground text-base leading-tight">
                  Masuk sebagai Admin
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Pantau kehadiran, kelola karyawan &amp; ekspor rekap
                </p>
              </div>
              <ChevronRight className="w-5 h-5 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>
          </div>
        )}

        {/* Mode: Employee Picker */}
        {mode === "employee" && (
          <div className="bg-card rounded-3xl border border-border shadow-lg shadow-slate-900/5 overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setMode("select");
                  setSelectedEmp("");
                  setSearchQuery("");
                }}
                className="p-2 -ml-1 rounded-xl hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                aria-label="Kembali"
              >
                <ChevronRight className="w-5 h-5 rotate-180" />
              </button>
              <div>
                <h2 className="font-bold text-foreground text-base leading-tight">
                  Pilih Akun Karyawan
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  {employees.length} karyawan terdaftar
                </p>
              </div>
            </div>

            <div className="px-4 pt-3 pb-2">
              <div className="relative">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, jabatan, atau ID…"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-border bg-input-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50 transition-all"
                />
              </div>
            </div>

            <div className="px-4 py-2 space-y-1.5 max-h-[42vh] overflow-y-auto">
              {filteredEmployees.length === 0 ? (
                <p className="text-center text-sm text-muted-foreground py-8">
                  Karyawan tidak ditemukan
                </p>
              ) : (
                filteredEmployees.map((emp) => {
                  const isSelected = selectedEmp === emp.id;
                  return (
                    <button
                      type="button"
                      key={emp.id}
                      onClick={() => setSelectedEmp(emp.id)}
                      className={`w-full flex items-center gap-3 p-3 rounded-2xl border transition-all text-left ${
                        isSelected
                          ? "border-primary bg-secondary shadow-xs"
                          : "border-transparent hover:bg-muted/70"
                      }`}
                    >
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-xs"
                        style={{ background: emp.color || "#0f766e" }}
                      >
                        {emp.initials}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm text-foreground truncate">
                          {emp.name}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {emp.position} · {emp.department}
                        </p>
                      </div>
                      <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                        {emp.id}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="p-4 border-t border-border bg-muted/30">
              <button
                type="button"
                disabled={!selectedEmp}
                onClick={() => {
                  const emp = employees.find((e) => e.id === selectedEmp);
                  if (emp && emp.pin) {
                    setMode("pin");
                    setPinInput("");
                    setPinError("");
                  } else {
                    onEmployeeLogin(selectedEmp);
                  }
                }}
                className="w-full min-h-[46px] bg-primary text-primary-foreground py-3 rounded-xl font-bold text-sm hover:bg-primary/90 active:scale-[0.99] disabled:opacity-50 transition-all shadow-sm shadow-primary/20"
              >
                Lanjutkan
              </button>
            </div>
          </div>
        )}

        {/* Mode: PIN Input */}
        {mode === "pin" && (
          <div className="bg-card rounded-3xl border border-border shadow-lg shadow-slate-900/5 overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setMode("employee");
                  setPinInput("");
                  setPinError("");
                }}
                className="p-2 -ml-1 rounded-xl hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                aria-label="Kembali"
              >
                <ChevronRight className="w-5 h-5 rotate-180" />
              </button>
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-primary" />
                <span className="font-bold text-foreground text-base">Masukkan PIN</span>
              </div>
            </div>

            <div className="p-6">
              <p className="text-xs sm:text-sm text-center text-muted-foreground mb-5">
                Masukkan 6 digit PIN untuk{" "}
                <strong className="text-foreground">
                  {employees.find((e) => e.id === selectedEmp)?.name}
                </strong>
              </p>

              <div className="flex justify-center gap-2.5 mb-3">
                {[0, 1, 2, 3, 4, 5].map((index) => (
                  <div
                    key={index}
                    className={`w-10 h-12 sm:w-11 sm:h-13 rounded-xl border-2 flex items-center justify-center transition-all ${
                      pinError
                        ? "border-rose-300 bg-rose-50"
                        : pinInput.length > index
                        ? "border-primary bg-secondary scale-105"
                        : "border-border bg-input-background"
                    }`}
                  >
                    {pinInput.length > index && (
                      <span className="w-3 h-3 rounded-full bg-primary" />
                    )}
                  </div>
                ))}
              </div>

              {pinError ? (
                <p className="text-rose-600 text-xs text-center font-semibold mb-4">
                  {pinError}
                </p>
              ) : (
                <div className="h-4 mb-4" />
              )}

              <div className="grid grid-cols-3 gap-2.5">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
                  <button
                    type="button"
                    key={num}
                    onClick={() => handleDigitClick(num)}
                    className="h-14 rounded-2xl bg-muted/70 hover:bg-muted active:scale-95 active:bg-teal-100 font-bold text-xl text-foreground transition-all tabular-nums"
                  >
                    {num}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setPinInput("");
                    setPinError("");
                  }}
                  className="h-14 rounded-2xl text-rose-600 hover:bg-rose-50 active:scale-95 font-bold text-xs transition-all"
                >
                  Hapus
                </button>
                <button
                  type="button"
                  onClick={() => handleDigitClick("0")}
                  className="h-14 rounded-2xl bg-muted/70 hover:bg-muted active:scale-95 active:bg-teal-100 font-bold text-xl text-foreground transition-all tabular-nums"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (pinInput.length > 0) setPinInput((prev) => prev.slice(0, -1));
                    setPinError("");
                  }}
                  className="h-14 rounded-2xl text-muted-foreground hover:bg-muted active:scale-95 transition-all flex items-center justify-center"
                  aria-label="Hapus satu digit"
                >
                  <Delete className="w-5 h-5" />
                </button>
              </div>

              <button
                type="button"
                disabled={pinInput.length !== 6}
                onClick={() => verifyPin(pinInput)}
                className="w-full min-h-[46px] mt-5 bg-primary text-primary-foreground py-3 rounded-xl font-bold text-sm hover:bg-primary/90 active:scale-[0.99] disabled:opacity-50 transition-all shadow-sm shadow-primary/20"
              >
                Konfirmasi PIN
              </button>
            </div>
          </div>
        )}

        <p className="text-center text-[11px] text-muted-foreground mt-6 leading-relaxed">
          Jam Masuk <strong className="text-foreground">09:00</strong> · Toleransi 15 menit · Pulang{" "}
          <strong className="text-foreground">17:00</strong> · Maks Lembur{" "}
          <strong className="text-foreground">04:00 WIB</strong>
        </p>
      </div>
    </div>
  );
}
