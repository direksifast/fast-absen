import { useState, useEffect, useRef, useMemo } from "react";
import QRCode from "qrcode";
import {
  LogOut,
  Clock,
  CheckCircle2,
  AlertCircle,
  FileText,
  QrCode,
  CalendarDays,
  Download,
  Printer,
  MapPin,
  Shield,
  KeyRound,
  ScanFace,
  Moon,
  Timer,
  User,
  Scan,
  ChevronRight,
  X,
} from "lucide-react";
import {
  Employee,
  AttendanceRecord,
  LeaveRequest,
  LeaveType,
  AttendanceStatus,
  AppSettings,
} from "../../types";
import { StatusBadge, LEAVE_CONFIG, LEAVE_STATUS_CONFIG } from "../../components/StatusBadge";
import { BarcodeScanner } from "../../components/BarcodeScanner";
import { AttendanceAlarm } from "../../components/AttendanceAlarm";
import { ThemeToggle } from "../../components/ThemeToggle";
import { api } from "../../services/api";
import {
  getTodayStr,
  getServerTime,
  formatDate,
  formatDateShort,
  calculateDurationMins,
  calculateWorkDurationMins,
  formatMinutesToDecimal,
  formatMinutesToHM,
  getActiveOvertimeContext,
  getRemainingOvertimeText,
  OVERTIME_MAX_TIME,
} from "../../utils";

// ─── Leave Form ────────────────────────────────────────────────────────────────

function LeaveForm({
  employee,
  onSubmit,
}: {
  employee: Employee;
  onSubmit: (req: Omit<LeaveRequest, "id" | "status" | "submittedAt">) => void;
}) {
  const [type, setType] = useState<LeaveType>("izin");
  const [startDate, setStartDate] = useState(getTodayStr());
  const [endDate, setEndDate] = useState(getTodayStr());
  const [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return;
    onSubmit({ employeeId: employee.id, type, startDate, endDate, reason });
    setSubmitted(true);
    setReason("");
    setTimeout(() => setSubmitted(false), 3000);
  };

  const typeOptions: { value: LeaveType; label: string; desc: string; icon: string }[] = [
    { value: "izin", label: "Izin", desc: "Keperluan mendadak", icon: "📋" },
    { value: "sakit", label: "Sakit", desc: "Kurang sehat", icon: "🩺" },
    { value: "cuti", label: "Cuti", desc: "Cuti tahunan", icon: "🌴" },
  ];

  return (
    <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
          <FileText className="w-4 h-4" />
        </div>
        <div>
          <h3 className="font-bold text-sm text-foreground leading-tight">
            Pengajuan Izin / Cuti
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Kirim pengajuan untuk persetujuan admin
          </p>
        </div>
      </div>

      <div className="p-5">
        {submitted ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-600" />
            </div>
            <h3 className="font-bold text-foreground">Pengajuan Terkirim</h3>
            <p className="text-xs text-muted-foreground max-w-xs">
              Permintaan Anda sedang menunggu persetujuan dari admin.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-foreground mb-2">
                Jenis Pengajuan
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {typeOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setType(opt.value)}
                    className={`flex flex-col items-center gap-1 p-3 rounded-2xl border-2 text-center transition-all ${
                      type === opt.value
                        ? "border-primary bg-secondary shadow-xs"
                        : "border-border bg-card hover:border-primary/30"
                    }`}
                  >
                    <span className="text-xl">{opt.icon}</span>
                    <span className="text-xs font-bold text-foreground">{opt.label}</span>
                    <span className="text-[10px] text-muted-foreground leading-tight">
                      {opt.desc}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">
                  Tanggal Mulai
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (endDate < e.target.value) setEndDate(e.target.value);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-input-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">
                  Tanggal Selesai
                </label>
                <input
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-input-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-foreground mb-1.5">
                Alasan / Keterangan
              </label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                placeholder="Tuliskan alasan pengajuan secara singkat dan jelas…"
                className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-input-background text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50"
              />
            </div>

            <button
              type="submit"
              disabled={!reason.trim()}
              className="w-full min-h-[46px] bg-primary text-primary-foreground py-3 rounded-xl font-bold text-sm hover:bg-primary/90 active:scale-[0.99] disabled:opacity-50 transition-all shadow-sm shadow-primary/20"
            >
              Kirim Pengajuan
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

// ─── Barcode Card ──────────────────────────────────────────────────────────────

function BarcodeDisplay({ employee }: { employee: Employee }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    try {
      QRCode.toCanvas(canvasRef.current, employee.id, {
        width: 220,
        margin: 2,
        color: { dark: "#0f172a", light: "#ffffff" },
      });
    } catch {}
  }, [employee.id]);

  const handleDownload = () => {
    if (!canvasRef.current) return;
    const link = document.createElement("a");
    link.download = `qr-${employee.id}-${employee.name.replace(/\s+/g, "_")}.png`;
    link.href = canvasRef.current.toDataURL("image/png");
    link.click();
  };

  const handlePrint = () => {
    if (!canvasRef.current) return;
    const dataUrl = canvasRef.current.toDataURL("image/png");
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`
      <html><head><title>QR ${employee.id}</title>
      <style>
        body { margin: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 100vh; font-family: sans-serif; background: #f4f7fb; }
        .card { background: #fff; border: 2px solid #0f766e; border-radius: 16px; padding: 28px 36px; text-align: center; box-shadow: 0 8px 24px rgba(15,23,42,0.08); }
        h2 { margin: 0 0 4px; font-size: 20px; color: #0f172a; }
        p { margin: 0 0 18px; font-size: 13px; color: #64748b; }
        img { max-width: 100%; }
      </style></head>
      <body><div class="card">
        <h2>${employee.name}</h2>
        <p>${employee.position} &middot; ${employee.department} (${employee.id})</p>
        <img src="${dataUrl}" />
      </div></body></html>
    `);
    w.document.close();
    w.focus();
    w.print();
  };

  return (
    <div className="max-w-md mx-auto bg-card rounded-3xl border border-border shadow-sm overflow-hidden">
      <div className="bg-gradient-to-br from-teal-700 to-teal-600 px-6 py-5 text-white text-center">
        <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-sm flex items-center justify-center font-bold text-base mx-auto mb-2.5">
          {employee.initials}
        </div>
        <h3 className="font-bold text-base leading-tight">{employee.name}</h3>
        <p className="text-xs text-teal-100 mt-0.5">
          {employee.position} · {employee.department}
        </p>
      </div>

      <div className="p-6 flex flex-col items-center gap-5">
        <div className="bg-white rounded-2xl border-2 border-dashed border-border p-4 shadow-inner">
          <canvas ref={canvasRef} className="max-w-full" />
        </div>

        <div className="px-3.5 py-1.5 rounded-full bg-muted text-xs font-mono font-bold text-foreground tracking-wide">
          ID: {employee.id}
        </div>

        <div className="flex gap-2.5 w-full">
          <button
            type="button"
            onClick={handleDownload}
            className="flex-1 min-h-[44px] flex items-center justify-center gap-2 bg-primary text-primary-foreground px-4 py-2.5 rounded-xl text-sm font-bold hover:bg-primary/90 active:scale-[0.99] transition-all"
          >
            <Download className="w-4 h-4" /> Download
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 min-h-[44px] flex items-center justify-center gap-2 bg-muted text-foreground px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-muted/80 active:scale-[0.99] transition-all border border-border"
          >
            <Printer className="w-4 h-4" /> Cetak
          </button>
        </div>

        <p className="text-xs text-muted-foreground text-center leading-relaxed">
          Simpan atau cetak QR Code ini sebagai kartu absensi pribadi Anda.
        </p>
      </div>
    </div>
  );
}

// ─── Employee View ─────────────────────────────────────────────────────────────

export function EmployeeView({
  employee,
  attendance,
  leaveRequests,
  employees,
  onScanSuccess,
  onLeaveSubmit,
  onLogout,
  onUpdateEmployee,
  appSettings = { allowQrScan: true, allowFaceScan: true },
}: {
  employee: Employee;
  attendance: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  employees: Employee[];
  onScanSuccess: (
    empId: string,
    action?: "absen" | "lemburIn" | "lemburOut" | "pulang_cepat",
    photoData?: string,
    location?: any,
    reason?: string
  ) => void;
  onLeaveSubmit: (req: Omit<LeaveRequest, "id" | "status" | "submittedAt">) => void;
  onLogout: () => void;
  onUpdateEmployee: (emp: Employee) => Promise<void>;
  appSettings?: AppSettings;
}) {
  const [tab, setTab] = useState<"scan" | "lembur" | "barcode" | "izin" | "riwayat" | "akun">("scan");
  const [currentTime, setCurrentTime] = useState(() => getServerTime());
  const [riwayatMonth, setRiwayatMonth] = useState(() => getTodayStr().substring(0, 7));

  const [oldPin, setOldPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinError, setPinError] = useState("");

  const [showPulangCepat, setShowPulangCepat] = useState(false);
  const [pulangCepatReason, setPulangCepatReason] = useState("");
  const [previewPhoto, setPreviewPhoto] = useState<{ src: string; label: string } | null>(null);

  const handleRegisterFace = async (empId: string, descriptor: number[], photoData?: string) => {
    let photoUrl = employee.facePhotoUrl;
    if (photoData) {
      photoUrl = await api.uploadPhoto(photoData, `profiles/${empId}.jpg`);
    }
    await onUpdateEmployee({
      ...employee,
      faceDescriptor: descriptor,
      facePhotoUrl: photoUrl,
    });
  };

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(getServerTime());
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  const todayStr = getTodayStr();
  const isSaturday = currentTime.getDay() === 6;
  const currentMinsTotal = currentTime.getHours() * 60 + currentTime.getMinutes();
  const startCheckOutMins = isSaturday ? 12 * 60 : 17 * 60;
  const endCheckOutMins = isSaturday ? 12 * 60 + 30 : 20 * 60;

  const todayRecord = attendance.find((r) => r.date === todayStr && r.employeeId === employee.id);
  const { record: otRecord, isOvernightFromYesterday } = getActiveOvertimeContext(
    attendance,
    employee.id,
    currentTime
  );
  const isCurrentlyInOvertime = !!(otRecord?.lemburIn && !otRecord?.lemburOut);
  const remainingOtText = otRecord ? getRemainingOvertimeText(otRecord, currentTime) : null;

  const nowTimeStr = `${String(currentTime.getHours()).padStart(2, "0")}:${String(
    currentTime.getMinutes()
  ).padStart(2, "0")}`;
  const elapsedOtMins =
    isCurrentlyInOvertime && otRecord?.lemburIn
      ? calculateDurationMins(otRecord.lemburIn, nowTimeStr)
      : 0;

  const myLeave = leaveRequests
    .filter((r) => r.employeeId === employee.id)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

  const scanLabel = isCurrentlyInOvertime
    ? "Sedang Lembur"
    : !todayRecord
    ? "Belum Absen"
    : todayRecord.checkOut
    ? "Sudah Pulang"
    : "Sedang Bekerja";

  const isPastCheckOutLimit =
    !employee.isFieldWorker &&
    todayRecord &&
    !todayRecord.checkOut &&
    !!todayRecord.checkIn &&
    currentMinsTotal > endCheckOutMins;

  const hasAutoAbsen = useRef(false);
  useEffect(() => {
    if (isPastCheckOutLimit && todayRecord && todayRecord.status !== "absen" && !hasAutoAbsen.current) {
      hasAutoAbsen.current = true;
      api
        .saveAttendanceRecord({ ...todayRecord, status: "absen" as AttendanceStatus })
        .catch(console.error);
    }
  }, [isPastCheckOutLimit, todayRecord]);

  const canScan =
    !todayRecord ||
    (!todayRecord.checkOut &&
      !!todayRecord.checkIn &&
      (employee.isFieldWorker ||
        (currentMinsTotal >= startCheckOutMins && currentMinsTotal <= endCheckOutMins)));

  const riwayatRecords = useMemo(
    () =>
      attendance
        .filter((r) => r.employeeId === employee.id && r.date.startsWith(riwayatMonth))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [attendance, employee.id, riwayatMonth]
  );

  const riwayatSummary = useMemo(() => {
    let hadir = 0;
    let telat = 0;
    let workMins = 0;
    let otMins = 0;
    riwayatRecords.forEach((r) => {
      if (r.status === "hadir") hadir++;
      if (r.status === "terlambat") telat++;
      if (r.checkIn && r.checkOut) workMins += calculateWorkDurationMins(r.checkIn, r.checkOut, r.date);
      if (r.lemburIn && r.lemburOut) otMins += calculateDurationMins(r.lemburIn, r.lemburOut);
    });
    return {
      hadir,
      telat,
      workHours: formatMinutesToDecimal(workMins),
      otHours: formatMinutesToDecimal(otMins),
    };
  }, [riwayatRecords]);

  const navItems: {
    key: typeof tab;
    label: string;
    shortLabel: string;
    Icon: typeof Scan;
    badge?: boolean;
  }[] = [
    { key: "scan", label: "Absen", shortLabel: "Absen", Icon: Scan },
    {
      key: "lembur",
      label: "Lembur",
      shortLabel: "Lembur",
      Icon: Moon,
      badge: isCurrentlyInOvertime,
    },
    { key: "barcode", label: "QR Saya", shortLabel: "QR", Icon: QrCode },
    { key: "izin", label: "Pengajuan", shortLabel: "Izin", Icon: FileText },
    { key: "riwayat", label: "Riwayat", shortLabel: "Riwayat", Icon: CalendarDays },
    { key: "akun", label: "Akun", shortLabel: "Akun", Icon: User },
  ];

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      {/* ── Sticky Header ── */}
      <header className="sticky top-0 z-30 bg-gradient-to-r from-teal-800 to-teal-700 text-white shadow-md shadow-teal-950/10 pt-safe">
        <div className="max-w-4xl mx-auto px-4 py-3.5 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-white/15 border border-white/25 flex items-center justify-center font-bold text-sm shrink-0">
            {employee.initials}
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-bold text-sm sm:text-base truncate leading-tight">
              {employee.name}
            </p>
            <p className="text-[11px] sm:text-xs text-teal-100 truncate mt-0.5">
              {employee.position} · {employee.department}
            </p>
          </div>
          <div className="hidden sm:flex flex-col items-end mr-1">
            <span className="text-[10px] uppercase tracking-wider text-teal-200 font-semibold">
              Status
            </span>
            <span className="text-xs font-bold flex items-center gap-1.5">
              {isCurrentlyInOvertime && (
                <span className="w-2 h-2 rounded-full bg-amber-300 animate-pulse" />
              )}
              {scanLabel}
            </span>
          </div>
          <ThemeToggle variant="header" />
          <button
            type="button"
            onClick={onLogout}
            className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 transition-all"
            title="Keluar"
            aria-label="Keluar"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

        {/* Status Summary Strip */}
        {(todayRecord || isCurrentlyInOvertime) && (
          <div className="border-t border-white/10 bg-black/10">
            <div className="max-w-4xl mx-auto px-4 py-2 flex items-center gap-x-4 gap-y-1 flex-wrap text-[11px] sm:text-xs">
              {todayRecord && (
                <>
                  <span className="inline-flex items-center gap-1 text-teal-50">
                    <Clock className="w-3.5 h-3.5 text-teal-200" />
                    Masuk: <strong className="font-mono tabular-nums">{todayRecord.checkIn || "–"}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 text-teal-50">
                    Pulang: <strong className="font-mono tabular-nums">{todayRecord.checkOut || "–"}</strong>
                  </span>
                </>
              )}
              {otRecord?.lemburIn && (
                <span className="inline-flex items-center gap-1 text-amber-200 font-medium">
                  <Moon className="w-3.5 h-3.5" />
                  Lembur:{" "}
                  <strong className="font-mono tabular-nums">
                    {otRecord.lemburIn} – {otRecord.lemburOut || "Berjalan"}
                  </strong>
                </span>
              )}
              {todayRecord && (
                <div className="ml-auto">
                  <StatusBadge status={todayRecord.status} />
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* ── Tablet / Desktop Navigation Tabs ── */}
      <div className="hidden md:block max-w-4xl mx-auto w-full px-4 pt-5">
        <div className="flex gap-1.5 bg-card border border-border rounded-2xl p-1.5 shadow-xs">
          {navItems.map(({ key, label, Icon, badge }) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`relative flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition-all ${
                tab === key
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
              {badge && (
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ── Main Content ── */}
      <main className="flex-1 max-w-4xl mx-auto w-full px-4 pt-4 pb-28 md:pb-10 space-y-4">
        {/* Overnight active overtime banner when user is on another tab */}
        {isCurrentlyInOvertime && tab !== "lembur" && (
          <button
            type="button"
            onClick={() => setTab("lembur")}
            className="w-full bg-indigo-50 border border-indigo-200 rounded-2xl p-3.5 flex items-center gap-3 text-left hover:bg-indigo-100/70 transition-colors"
          >
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Moon className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-indigo-950">
                Sesi Lembur Sedang Berjalan ({otRecord?.lemburIn} WIB)
              </p>
              <p className="text-[11px] text-indigo-700 mt-0.5">
                {remainingOtText ? `Batas maks ${OVERTIME_MAX_TIME} WIB (${remainingOtText})` : `Otomatis selesai pukul ${OVERTIME_MAX_TIME} WIB`}
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-indigo-500 shrink-0" />
          </button>
        )}

        {/* ═══════════════ TAB: ABSEN ═══════════════ */}
        {tab === "scan" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Scanner Column */}
            <div className="lg:col-span-7 space-y-4">
              <BarcodeScanner
                onScan={(id, photo, loc) => onScanSuccess(id, "absen", photo, loc)}
                onRegisterFace={handleRegisterFace}
                disabled={!canScan}
                employees={employees}
                targetEmployeeId={employee.id}
                appSettings={appSettings}
              />
            </div>

            {/* Info & Actions Column */}
            <div className="lg:col-span-5 space-y-3.5">
              {/* Date & Rule Card */}
              <div className="bg-card rounded-2xl border border-border shadow-xs p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Hari Ini
                    </p>
                    <p className="font-bold text-foreground text-sm mt-0.5">
                      {formatDate(todayStr)}
                    </p>
                  </div>
                  <div className="px-2.5 py-1 rounded-full bg-secondary text-secondary-foreground text-[11px] font-bold">
                    {scanLabel}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border">
                  <div className="bg-muted/50 rounded-xl p-2.5">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase">
                      Jam Masuk
                    </p>
                    <p className="text-sm font-bold text-foreground font-mono tabular-nums mt-0.5">
                      {todayRecord?.checkIn || "09:00"}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {todayRecord?.checkIn ? "Tercatat" : "Telat ≥ 09:15"}
                    </p>
                  </div>
                  <div className="bg-muted/50 rounded-xl p-2.5">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase">
                      Jam Pulang
                    </p>
                    <p className="text-sm font-bold text-foreground font-mono tabular-nums mt-0.5">
                      {todayRecord?.checkOut || (isSaturday ? "12:00" : "17:00")}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {todayRecord?.checkOut ? "Tercatat" : `Batas ${isSaturday ? "12:30" : "20:00"}`}
                    </p>
                  </div>
                </div>
              </div>

              {/* Status notices */}
              {!canScan &&
                !employee.isFieldWorker &&
                todayRecord &&
                !todayRecord.checkOut &&
                currentMinsTotal < startCheckOutMins && (
                  <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-3.5 text-xs font-medium leading-relaxed">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <span>
                      Belum waktunya absen pulang. Absen pulang dibuka mulai pukul{" "}
                      <strong>{isSaturday ? "12:00" : "17:00"} WIB</strong>.
                    </span>
                  </div>
                )}

              {isPastCheckOutLimit && (
                <div className="flex items-start gap-2.5 bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl p-3.5 text-xs font-medium leading-relaxed">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>
                    Batas waktu absen pulang ({isSaturday ? "12:30" : "20:00"} WIB) telah lewat. Kehadiran tercatat tidak lengkap.
                  </span>
                </div>
              )}

              {!canScan && todayRecord?.checkOut && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-start gap-2.5 text-emerald-900 text-xs font-semibold">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                    <span>Absen hari ini selesai. Jika ada lembur, lanjutkan di tab Lembur.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("lembur")}
                    className="w-full py-2 px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Moon className="w-3.5 h-3.5" /> Buka Menu Lembur
                  </button>
                </div>
              )}

              {/* Compact collapsible alarm */}
              <AttendanceAlarm
                employee={employee}
                todayRecord={todayRecord}
                onGoToScan={() => setTab("scan")}
              />

              {/* Early Leave */}
              {!todayRecord?.checkOut && todayRecord?.checkIn && (
                <div className="bg-card rounded-2xl border border-border shadow-xs p-4">
                  <button
                    type="button"
                    onClick={() => setShowPulangCepat((v) => !v)}
                    className="w-full flex items-center justify-between text-xs font-bold text-amber-700"
                  >
                    <span>Keperluan mendadak (Pulang Cepat)?</span>
                    <ChevronRight
                      className={`w-4 h-4 transition-transform ${showPulangCepat ? "rotate-90" : ""}`}
                    />
                  </button>

                  {showPulangCepat && (
                    <div className="mt-3 pt-3 border-t border-border space-y-3">
                      <textarea
                        placeholder="Tuliskan alasan pulang cepat…"
                        value={pulangCepatReason}
                        onChange={(e) => setPulangCepatReason(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-input-background border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-400/50"
                        rows={2}
                      />
                      {pulangCepatReason.trim().length > 0 ? (
                        <BarcodeScanner
                          onScan={(id, photo, loc) =>
                            onScanSuccess(id, "pulang_cepat", photo, loc, pulangCepatReason)
                          }
                          onRegisterFace={handleRegisterFace}
                          disabled={false}
                          employees={employees}
                          targetEmployeeId={employee.id}
                          forceMode="face"
                          title="Konfirmasi Pulang Cepat"
                          appSettings={appSettings}
                        />
                      ) : (
                        <p className="text-[11px] text-amber-700">
                          Isi alasan terlebih dahulu untuk membuka kamera verifikasi.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══════════════ TAB: LEMBUR ═══════════════ */}
        {tab === "lembur" && (
          <div className="space-y-4">
            {/* Rules banner */}
            <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-2xl p-5 shadow-md">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center shrink-0">
                  <Moon className="w-5 h-5 text-teal-300" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="font-bold text-sm sm:text-base leading-tight">
                    Aturan Lembur Karyawan
                  </h2>
                  <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                    Lembur dimulai setelah <strong>absen pulang</strong> dengan batas maksimal{" "}
                    <strong className="text-teal-300">pukul {OVERTIME_MAX_TIME} WIB (subuh)</strong>.
                    Jika melewati jam {OVERTIME_MAX_TIME}, sesi lembur{" "}
                    <strong>otomatis selesai</strong> dan pagi hari Anda dapat absen masuk kembali seperti biasa.
                  </p>
                </div>
              </div>

              {isOvernightFromYesterday && otRecord && (
                <div className="mt-3.5 px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-200 text-xs font-semibold">
                  Melanjutkan sesi lembur shift tanggal {formatDateShort(otRecord.date)}
                </div>
              )}
            </div>

            {/* Active overtime live timer */}
            {isCurrentlyInOvertime && otRecord && (
              <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 sm:p-5 grid grid-cols-3 gap-3 text-center">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                    Mulai
                  </p>
                  <p className="text-lg font-extrabold font-mono text-indigo-950 tabular-nums mt-0.5">
                    {otRecord.lemburIn}
                  </p>
                </div>
                <div className="border-x border-indigo-200/80 px-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 flex items-center justify-center gap-1">
                    <Timer className="w-3 h-3" /> Berjalan
                  </p>
                  <p className="text-lg font-extrabold font-mono text-indigo-950 tabular-nums mt-0.5">
                    {formatMinutesToHM(elapsedOtMins)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                    Batas {OVERTIME_MAX_TIME}
                  </p>
                  <p className="text-sm sm:text-base font-extrabold text-indigo-900 mt-1 leading-tight">
                    {remainingOtText || "Segera"}
                  </p>
                </div>
              </div>
            )}

            {/* Conditional Scanner / Status */}
            {!otRecord?.checkOut ? (
              <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-5 text-sm">
                <AlertCircle className="w-5 h-5 shrink-0 text-amber-600 mt-0.5" />
                <div>
                  <p className="font-bold">Belum Bisa Memulai Lembur</p>
                  <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                    Lakukan <strong>absen pulang (check-out)</strong> terlebih dahulu di tab Absen sebelum mengambil lembur.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab("scan")}
                    className="mt-3 px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition-colors"
                  >
                    Ke Tab Absen
                  </button>
                </div>
              </div>
            ) : otRecord?.lemburOut ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 space-y-2">
                <div className="flex items-center gap-2.5 text-emerald-900">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <p className="font-bold text-sm">Lembur Telah Selesai</p>
                </div>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  Shift {formatDateShort(otRecord.date)}:{" "}
                  <strong className="font-mono">
                    {otRecord.lemburIn} – {otRecord.lemburOut} WIB
                  </strong>{" "}
                  ({formatMinutesToDecimal(calculateDurationMins(otRecord.lemburIn || "", otRecord.lemburOut))} jam)
                  {otRecord.lemburOut === OVERTIME_MAX_TIME && (
                    <span className="block mt-1 font-semibold">
                      • Ditutup pada batas maksimal {OVERTIME_MAX_TIME} WIB. Pagi hari Anda dapat absen masuk kembali seperti biasa.
                    </span>
                  )}
                </p>
              </div>
            ) : otRecord?.lemburIn ? (
              <BarcodeScanner
                onScan={(id, photo, loc) => onScanSuccess(id, "lemburOut", photo, loc)}
                onRegisterFace={handleRegisterFace}
                employees={employees}
                targetEmployeeId={employee.id}
                forceMode="face"
                title="Scan Wajah — Selesai Lembur"
                appSettings={appSettings}
              />
            ) : (
              <BarcodeScanner
                onScan={(id, photo, loc) => onScanSuccess(id, "lemburIn", photo, loc)}
                onRegisterFace={handleRegisterFace}
                employees={employees}
                targetEmployeeId={employee.id}
                forceMode="face"
                title="Scan Wajah — Mulai Lembur"
                appSettings={appSettings}
              />
            )}
          </div>
        )}

        {/* ═══════════════ TAB: BARCODE ═══════════════ */}
        {tab === "barcode" && <BarcodeDisplay employee={employee} />}

        {/* ═══════════════ TAB: IZIN ═══════════════ */}
        {tab === "izin" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-7">
              <LeaveForm employee={employee} onSubmit={onLeaveSubmit} />
            </div>

            <div className="lg:col-span-5 bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-border">
                <h3 className="font-bold text-foreground text-sm">Riwayat Pengajuan</h3>
              </div>
              {myLeave.length === 0 ? (
                <p className="p-8 text-center text-xs text-muted-foreground">
                  Belum ada pengajuan izin atau cuti
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {myLeave.slice(0, 8).map((lr) => {
                    const lsc = LEAVE_STATUS_CONFIG[lr.status];
                    const ltc = LEAVE_CONFIG[lr.type];
                    return (
                      <div key={lr.id} className="px-5 py-3.5 flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${ltc.color}`}>
                              {ltc.label}
                            </span>
                            <span className="text-[11px] text-muted-foreground font-mono">
                              {lr.startDate} → {lr.endDate}
                            </span>
                          </div>
                          <p className="text-xs text-foreground leading-relaxed">{lr.reason}</p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${lsc.color}`}
                        >
                          {lsc.icon}
                          {lsc.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══════════════ TAB: RIWAYAT ═══════════════ */}
        {tab === "riwayat" && (
          <div className="space-y-4">
            {/* Month picker & KPI strip */}
            <div className="bg-card rounded-2xl border border-border shadow-xs p-4 space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
                    <CalendarDays className="w-4 h-4" />
                  </div>
                  <h2 className="font-bold text-foreground text-sm sm:text-base">
                    Riwayat Absensi
                  </h2>
                </div>
                <input
                  type="month"
                  value={riwayatMonth}
                  onChange={(e) => setRiwayatMonth(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-border bg-input-background text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/25"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="bg-emerald-50/70 border border-emerald-100 rounded-xl p-3">
                  <p className="text-[10px] font-bold uppercase text-emerald-700">Hadir</p>
                  <p className="text-xl font-extrabold text-emerald-900 tabular-nums mt-0.5">
                    {riwayatSummary.hadir}
                  </p>
                </div>
                <div className="bg-amber-50/70 border border-amber-100 rounded-xl p-3">
                  <p className="text-[10px] font-bold uppercase text-amber-700">Terlambat</p>
                  <p className="text-xl font-extrabold text-amber-900 tabular-nums mt-0.5">
                    {riwayatSummary.telat}
                  </p>
                </div>
                <div className="bg-teal-50/70 border border-teal-100 rounded-xl p-3">
                  <p className="text-[10px] font-bold uppercase text-teal-700">Jam Kerja</p>
                  <p className="text-xl font-extrabold text-teal-900 tabular-nums mt-0.5">
                    {riwayatSummary.workHours}j
                  </p>
                </div>
                <div className="bg-indigo-50/70 border border-indigo-100 rounded-xl p-3">
                  <p className="text-[10px] font-bold uppercase text-indigo-700">Jam Lembur</p>
                  <p className="text-xl font-extrabold text-indigo-900 tabular-nums mt-0.5">
                    {riwayatSummary.otHours}j
                  </p>
                </div>
              </div>
            </div>

            {/* Records list */}
            <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
              {riwayatRecords.length === 0 ? (
                <p className="p-10 text-center text-sm text-muted-foreground">
                  Belum ada data absensi untuk bulan ini
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {riwayatRecords.map((rec) => (
                    <div key={rec.id} className="p-4 sm:px-5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-foreground">
                          {formatDate(rec.date)}
                        </p>
                        <StatusBadge status={rec.status} />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {/* Check-in */}
                        <div className="bg-muted/40 rounded-xl p-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="text-[10px] font-bold uppercase text-muted-foreground">
                                Masuk
                              </p>
                              <p className="text-sm font-mono font-bold text-foreground tabular-nums">
                                {rec.checkIn || "–"}
                              </p>
                            </div>
                            {rec.photoCheckIn && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewPhoto({
                                    src: rec.photoCheckIn!,
                                    label: `Masuk · ${rec.date}`,
                                  })
                                }
                              >
                                <img
                                  src={rec.photoCheckIn}
                                  alt="Foto Masuk"
                                  className="w-10 h-10 object-cover rounded-lg border border-border"
                                />
                              </button>
                            )}
                          </div>
                          {rec.locationCheckIn && (
                            <a
                              href={`https://maps.google.com/?q=${rec.locationCheckIn.lat},${rec.locationCheckIn.lng}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-start gap-1 text-[10px] text-teal-700 hover:underline leading-snug"
                            >
                              <MapPin className="w-3 h-3 shrink-0 mt-0.5" />
                              <span className="line-clamp-2">
                                {rec.locationCheckIn.address || "Lihat di Peta"}
                              </span>
                            </a>
                          )}
                        </div>

                        {/* Check-out */}
                        <div className="bg-muted/40 rounded-xl p-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="text-[10px] font-bold uppercase text-muted-foreground">
                                Pulang
                              </p>
                              <p className="text-sm font-mono font-bold text-foreground tabular-nums">
                                {rec.checkOut || "–"}
                              </p>
                            </div>
                            {rec.photoCheckOut && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewPhoto({
                                    src: rec.photoCheckOut!,
                                    label: `Pulang · ${rec.date}`,
                                  })
                                }
                              >
                                <img
                                  src={rec.photoCheckOut}
                                  alt="Foto Pulang"
                                  className="w-10 h-10 object-cover rounded-lg border border-border"
                                />
                              </button>
                            )}
                          </div>
                          {rec.isPulangCepat && (
                            <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                              Pulang Cepat
                            </span>
                          )}
                          {rec.locationCheckOut && (
                            <a
                              href={`https://maps.google.com/?q=${rec.locationCheckOut.lat},${rec.locationCheckOut.lng}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-start gap-1 text-[10px] text-emerald-700 hover:underline leading-snug"
                            >
                              <MapPin className="w-3 h-3 shrink-0 mt-0.5" />
                              <span className="line-clamp-2">
                                {rec.locationCheckOut.address || "Lihat di Peta"}
                              </span>
                            </a>
                          )}
                        </div>

                        {/* Overtime */}
                        <div className="bg-indigo-50/50 border border-indigo-100/80 rounded-xl p-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="text-[10px] font-bold uppercase text-indigo-700">
                                Lembur
                              </p>
                              <p className="text-sm font-mono font-bold text-indigo-950 tabular-nums">
                                {rec.lemburIn
                                  ? `${rec.lemburIn} – ${rec.lemburOut || "…"}`
                                  : "–"}
                              </p>
                            </div>
                            {rec.photoLemburOut && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewPhoto({
                                    src: rec.photoLemburOut!,
                                    label: `Selesai Lembur · ${rec.date}`,
                                  })
                                }
                              >
                                <img
                                  src={rec.photoLemburOut}
                                  alt="Foto Lembur"
                                  className="w-10 h-10 object-cover rounded-lg border border-indigo-200"
                                />
                              </button>
                            )}
                          </div>
                          {rec.lemburOut === OVERTIME_MAX_TIME && (
                            <p className="text-[10px] text-indigo-700 font-semibold">
                              Batas maks {OVERTIME_MAX_TIME} WIB
                            </p>
                          )}
                          {rec.lemburIn && rec.lemburOut && (
                            <p className="text-[10px] text-indigo-700 font-mono">
                              Durasi:{" "}
                              {formatMinutesToDecimal(
                                calculateDurationMins(rec.lemburIn, rec.lemburOut)
                              )}{" "}
                              jam
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══════════════ TAB: AKUN ═══════════════ */}
        {tab === "akun" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {/* Biometric Status Card */}
            <div className="bg-card rounded-2xl border border-border shadow-sm p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
                  <ScanFace className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-foreground">Data Biometrik Wajah</h3>
                  <p className="text-[11px] text-muted-foreground">Keamanan anti-titip absen</p>
                </div>
              </div>

              {employee.faceDescriptor && employee.faceDescriptor.length > 0 ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    {employee.facePhotoUrl ? (
                      <img
                        src={employee.facePhotoUrl}
                        alt="Wajah Terdaftar"
                        className="w-14 h-14 rounded-2xl object-cover border border-emerald-300 shadow-xs shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-7 h-7" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-bold text-emerald-900 text-sm">Wajah Sudah Terdaftar</p>
                      <p className="text-xs text-emerald-700 mt-0.5 leading-relaxed">
                        Hanya wajah Anda yang dapat digunakan untuk verifikasi absensi.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (confirm("Hapus data wajah saat ini dan lakukan perekaman ulang?")) {
                        await onUpdateEmployee({
                          ...employee,
                          faceDescriptor: undefined,
                          facePhotoUrl: undefined,
                        });
                      }
                    }}
                    className="w-full py-2.5 bg-card text-emerald-700 border border-emerald-300 hover:bg-emerald-100 rounded-xl text-xs font-bold transition-colors"
                  >
                    Foto Ulang Data Wajah
                  </button>
                </div>
              ) : (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                    <AlertCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-bold text-amber-900 text-sm">Wajah Belum Terdaftar</p>
                    <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
                      Wajah Anda akan direkam otomatis saat pertama kali melakukan Face Scan.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* PIN Security Card */}
            <div className="bg-card rounded-2xl border border-border shadow-sm p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-foreground">Pengaturan PIN Keamanan</h3>
                  <p className="text-[11px] text-muted-foreground">PIN 6 digit untuk login akun</p>
                </div>
              </div>

              {!employee.pin && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex gap-2.5 text-amber-900 text-xs">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Anda belum memiliki PIN. Buat PIN 6 digit untuk melindungi akun absensi Anda.
                  </span>
                </div>
              )}

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setPinError("");
                  if (employee.pin && oldPin !== employee.pin) {
                    setPinError("PIN lama tidak sesuai.");
                    return;
                  }
                  if (newPin.length !== 6 || confirmPin.length !== 6) {
                    setPinError("PIN harus terdiri dari 6 digit angka.");
                    return;
                  }
                  if (newPin !== confirmPin) {
                    setPinError("PIN baru dan konfirmasi tidak cocok.");
                    return;
                  }
                  try {
                    await onUpdateEmployee({ ...employee, pin: newPin });
                    setOldPin("");
                    setNewPin("");
                    setConfirmPin("");
                  } catch (err: any) {
                    setPinError(
                      "Gagal menyimpan ke database: " + (err?.message || "Unknown error")
                    );
                  }
                }}
                className="space-y-3.5"
              >
                {employee.pin && (
                  <div>
                    <label className="block text-xs font-bold text-foreground mb-1">
                      PIN Lama
                    </label>
                    <input
                      type="password"
                      maxLength={6}
                      inputMode="numeric"
                      value={oldPin}
                      onChange={(e) => setOldPin(e.target.value.replace(/[^0-9]/g, ""))}
                      className="w-full px-4 py-2.5 rounded-xl border border-border bg-input-background text-sm font-mono tracking-[0.45em] focus:outline-none focus:ring-2 focus:ring-primary/25"
                      placeholder="••••••"
                      required
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">
                    {employee.pin ? "PIN Baru (6 Digit)" : "Buat PIN Baru (6 Digit)"}
                  </label>
                  <input
                    type="password"
                    maxLength={6}
                    inputMode="numeric"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/[^0-9]/g, ""))}
                    className="w-full px-4 py-2.5 rounded-xl border border-border bg-input-background text-sm font-mono tracking-[0.45em] focus:outline-none focus:ring-2 focus:ring-primary/25"
                    placeholder="••••••"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">
                    Konfirmasi PIN Baru
                  </label>
                  <input
                    type="password"
                    maxLength={6}
                    inputMode="numeric"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/[^0-9]/g, ""))}
                    className="w-full px-4 py-2.5 rounded-xl border border-border bg-input-background text-sm font-mono tracking-[0.45em] focus:outline-none focus:ring-2 focus:ring-primary/25"
                    placeholder="••••••"
                    required
                  />
                </div>

                {pinError && <p className="text-rose-600 text-xs font-semibold">{pinError}</p>}

                <button
                  type="submit"
                  disabled={!newPin || !confirmPin || (!!employee.pin && !oldPin)}
                  className="w-full min-h-[46px] bg-primary text-primary-foreground py-3 rounded-xl font-bold text-sm hover:bg-primary/90 active:scale-[0.99] disabled:opacity-50 transition-all flex items-center justify-center gap-2 shadow-sm shadow-primary/20"
                >
                  <KeyRound className="w-4 h-4" />
                  {employee.pin ? "Simpan Perubahan PIN" : "Simpan PIN Baru"}
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      {/* ── Mobile Bottom Navigation Bar ── */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-card/95 backdrop-blur-lg border-t border-border shadow-[0_-4px_20px_rgba(15,23,42,0.06)] pb-safe">
        <div className="grid grid-cols-6 px-1 pt-1.5">
          {navItems.map(({ key, shortLabel, Icon, badge }) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-all ${
                  active ? "text-primary" : "text-muted-foreground"
                }`}
              >
                <div
                  className={`w-10 h-7 rounded-full flex items-center justify-center transition-colors ${
                    active ? "bg-teal-50" : ""
                  }`}
                >
                  <Icon className="w-4.5 h-4.5" />
                </div>
                <span className={`text-[10px] leading-none ${active ? "font-bold" : "font-medium"}`}>
                  {shortLabel}
                </span>
                {badge && (
                  <span className="absolute top-1.5 right-2.5 w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Photo Preview Modal */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-sm"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-card rounded-3xl overflow-hidden shadow-2xl max-w-sm w-full border border-border"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <span className="font-bold text-xs text-foreground">{previewPhoto.label}</span>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1.5 rounded-xl hover:bg-muted text-muted-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-950">
              <img
                src={previewPhoto.src}
                alt={previewPhoto.label}
                className="w-full rounded-2xl max-h-[70vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
