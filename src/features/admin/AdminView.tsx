import { useState, useMemo } from "react";
import {
  ClipboardList,
  UserCheck,
  BarChart3,
  FileText,
  Users,
  LogOut,
  Clock,
  AlertCircle,
  Coffee,
  UserX,
  AlertTriangle,
  Check,
  X,
  MapPin,
  Download,
  Trash2,
  Edit,
  KeyRound,
  Settings,
  QrCode,
  ScanFace,
  Moon,
  Search,
} from "lucide-react";
import {
  AttendanceRecord,
  LeaveRequest,
  Employee,
  AttendanceStatus,
  AppSettings,
  LeaveType,
} from "../../types";
import { StatusBadge, LEAVE_CONFIG, LEAVE_STATUS_CONFIG } from "../../components/StatusBadge";
import { ThemeToggle } from "../../components/ThemeToggle";
import {
  getTodayStr,
  getYesterdayStr,
  getServerTime,
  formatDate,
  formatDateTime,
  calculateDurationMins,
  calculateWorkDurationMins,
  formatMinutesToDecimal,
  OVERTIME_MAX_TIME,
  OVERTIME_MAX_HOUR,
} from "../../utils";
import { exportProfessionalExcel } from "../../utils/excelExport";

const AVATAR_PALETTE = [
  "#0f766e", // teal
  "#0284c7", // sky
  "#4f46e5", // indigo
  "#059669", // emerald
  "#d97706", // amber
  "#be123c", // rose
  "#7c3aed", // violet
  "#334155", // slate
];

export function AdminView({
  attendance,
  leaveRequests,
  employees,
  onApprove,
  onReject,
  onLogout,
  onAddEmployee,
  onEditEmployee,
  onDeleteEmployee,
  appSettings = { allowQrScan: true, allowFaceScan: true },
  onUpdateSettings,
}: {
  attendance: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  employees: Employee[];
  onApprove: (id: string, newType?: LeaveType) => void;
  onReject: (id: string) => void;
  onLogout: () => void;
  onAddEmployee: (emp: Employee) => void;
  onEditEmployee: (emp: Employee) => void;
  onDeleteEmployee: (id: string) => void;
  appSettings?: AppSettings;
  onUpdateSettings: (settings: AppSettings) => void;
}) {
  const [tab, setTab] = useState<
    "today" | "all" | "leave" | "employees" | "recap" | "recap_leave" | "settings"
  >("today");
  const [filterDate, setFilterDate] = useState(getTodayStr());
  const [filterStatus, setFilterStatus] = useState<AttendanceStatus | "all">("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedPhoto, setSelectedPhoto] = useState<{ src: string; label: string } | null>(null);

  const [newEmpId, setNewEmpId] = useState("");
  const [newEmpName, setNewEmpName] = useState("");
  const [newEmpDept, setNewEmpDept] = useState("Umum");
  const [newEmpRole, setNewEmpRole] = useState("");
  const [newEmpIsField, setNewEmpIsField] = useState(false);

  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [editEmpName, setEditEmpName] = useState("");
  const [editEmpRole, setEditEmpRole] = useState("");
  const [editEmpDept, setEditEmpDept] = useState("");
  const [editEmpIsField, setEditEmpIsField] = useState(false);

  const [recapMonth, setRecapMonth] = useState(getTodayStr().substring(0, 7));
  const [leaveOverrides, setLeaveOverrides] = useState<Record<string, LeaveType>>({});

  const serverNow = getServerTime();
  const todayStr = getTodayStr();
  const yesterdayStr = getYesterdayStr();
  const isBeforeOtCutoff = serverNow.getHours() < OVERTIME_MAX_HOUR;

  // Null-safe employee lookup so deleted employees never crash historical tables
  const getEmp = (id: string): Employee =>
    employees.find((e) => e.id === id) || {
      id,
      name: `Karyawan (${id})`,
      department: "–",
      position: "Nonaktif",
      initials: id.substring(0, 2).toUpperCase(),
      color: "#64748b",
    };

  const todayRecords = attendance.filter((r) => r.date === todayStr);
  const yesterdayActiveOt = isBeforeOtCutoff
    ? attendance.filter((r) => r.date === yesterdayStr && r.lemburIn && !r.lemburOut)
    : [];

  const todayGrid = employees.map((emp) => {
    const rec = todayRecords.find((r) => r.employeeId === emp.id);
    const activeOtRec =
      rec?.lemburIn && !rec?.lemburOut
        ? rec
        : yesterdayActiveOt.find((r) => r.employeeId === emp.id);
    return { emp, rec, activeOtRec };
  });

  const filteredTodayGrid = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return todayGrid;
    return todayGrid.filter(
      ({ emp }) =>
        emp.name.toLowerCase().includes(q) ||
        emp.position.toLowerCase().includes(q) ||
        emp.id.toLowerCase().includes(q)
    );
  }, [todayGrid, searchTerm]);

  const getDerivedStatus = (rec?: AttendanceRecord): AttendanceStatus => {
    if (!rec) return "absen";
    if ((rec.status === "hadir" || rec.status === "terlambat") && !rec.checkOut) {
      return "belum_pulang";
    }
    return rec.status;
  };

  const stats = {
    hadir: todayGrid.filter((x) => getDerivedStatus(x.rec) === "hadir").length,
    belum_pulang: todayGrid.filter((x) => getDerivedStatus(x.rec) === "belum_pulang").length,
    lembur: todayGrid.filter((x) => x.rec?.lemburIn || x.activeOtRec).length,
    terlambat: todayGrid.filter((x) => getDerivedStatus(x.rec) === "terlambat").length,
    izin: todayGrid.filter((x) => getDerivedStatus(x.rec) === "izin").length,
    absen: todayGrid.filter((x) => getDerivedStatus(x.rec) === "absen").length,
  };

  const pendingLeave = leaveRequests.filter((l) => l.status === "pending");

  const filtered = attendance
    .filter((r) => r.date === filterDate)
    .filter((r) => filterStatus === "all" || getDerivedStatus(r) === filterStatus)
    .sort((a, b) => a.employeeId.localeCompare(b.employeeId));

  const handleAddEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmpId.trim() || !newEmpName.trim() || !newEmpRole.trim()) return;
    const initials = newEmpName
      .trim()
      .split(/\s+/)
      .map((n) => n[0])
      .join("")
      .substring(0, 2)
      .toUpperCase();
    const color = AVATAR_PALETTE[employees.length % AVATAR_PALETTE.length];
    onAddEmployee({
      id: newEmpId.trim().toUpperCase(),
      name: newEmpName.trim(),
      department: newEmpDept.trim() || "Umum",
      position: newEmpRole.trim(),
      initials,
      color,
      isFieldWorker: newEmpIsField,
    });
    setNewEmpId("");
    setNewEmpName("");
    setNewEmpDept("Umum");
    setNewEmpRole("");
    setNewEmpIsField(false);
  };

  const handleEditEmployeeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmp) return;
    const initials = editEmpName
      .trim()
      .split(/\s+/)
      .map((n) => n[0])
      .join("")
      .substring(0, 2)
      .toUpperCase();
    onEditEmployee({
      ...editingEmp,
      name: editEmpName.trim(),
      department: editEmpDept.trim() || "Umum",
      position: editEmpRole.trim(),
      initials,
      isFieldWorker: editEmpIsField,
    });
    setEditingEmp(null);
  };

  const recapData = employees.map((emp) => {
    const records = attendance.filter(
      (r) => r.employeeId === emp.id && r.date.startsWith(recapMonth)
    );
    let totalWorkMins = 0;
    let totalOvertimeMins = 0;
    let countHadir = 0;
    let countTelat = 0;
    let countIzin = 0;
    let countAbsen = 0;

    records.forEach((r) => {
      const s = getDerivedStatus(r);
      if (s === "hadir") countHadir++;
      if (s === "terlambat") countTelat++;
      if (s === "izin") countIzin++;
      if (s === "absen") countAbsen++;

      if (r.checkIn && r.checkOut) {
        totalWorkMins += calculateWorkDurationMins(r.checkIn, r.checkOut, r.date);
      }
      if (r.lemburIn && r.lemburOut) {
        totalOvertimeMins += calculateDurationMins(r.lemburIn, r.lemburOut);
      }
    });

    return {
      emp,
      totalWorkHours: formatMinutesToDecimal(totalWorkMins),
      totalOvertimeHours: formatMinutesToDecimal(totalOvertimeMins),
      countHadir,
      countTelat,
      countIzin,
      countAbsen,
    };
  });

  const recapLeaveData = employees.map((emp) => {
    const approvedLeaves = leaveRequests.filter(
      (l) => l.employeeId === emp.id && l.status === "approved"
    );
    let countIzin = 0;
    let countSakit = 0;
    let countCuti = 0;

    approvedLeaves.forEach((l) => {
      const start = new Date(l.startDate + "T00:00:00");
      const end = new Date(l.endDate + "T00:00:00");
      const diffTime = Math.abs(end.getTime() - start.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      if (l.type === "izin") countIzin += diffDays;
      if (l.type === "sakit") countSakit += diffDays;
      if (l.type === "cuti") countCuti += diffDays;
    });

    return {
      emp,
      countIzin,
      countSakit,
      countCuti,
      total: countIzin + countSakit + countCuti,
    };
  });

  const handleDownloadExcel = () => {
    exportProfessionalExcel({
      recapMonth,
      employees,
      attendance,
      leaveRequests,
      recapData,
    });
  };

  const navItems: {
    key: typeof tab;
    label: string;
    shortLabel: string;
    Icon: typeof UserCheck;
    badge?: number;
  }[] = [
    { key: "today", label: "Absensi Hari Ini", shortLabel: "Hari Ini", Icon: UserCheck },
    { key: "all", label: "Semua Data", shortLabel: "Semua", Icon: BarChart3 },
    {
      key: "leave",
      label: "Pengajuan Izin",
      shortLabel: "Pengajuan",
      Icon: FileText,
      badge: pendingLeave.length,
    },
    { key: "recap", label: "Rekap Absen", shortLabel: "Rekap", Icon: Download },
    { key: "recap_leave", label: "Rekap Izin/Cuti", shortLabel: "Izin/Cuti", Icon: FileText },
    { key: "employees", label: "Data Karyawan", shortLabel: "Karyawan", Icon: Users },
    { key: "settings", label: "Pengaturan", shortLabel: "Setelan", Icon: Settings },
  ];

  return (
    <div className="min-h-dvh bg-background flex flex-col lg:flex-row">
      {/* ── Desktop Sidebar ── */}
      <aside className="hidden lg:flex flex-col w-64 bg-slate-900 text-white shrink-0 sticky top-0 h-dvh">
        <div className="px-6 py-6 border-b border-white/10">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt="FAST ABSEN"
              className="w-10 h-10 rounded-xl shadow-lg shadow-teal-900/40 object-cover shrink-0"
            />
            <div>
              <span className="font-extrabold text-base tracking-tight block leading-tight">
                FAST ABSEN
              </span>
              <span className="text-[11px] text-slate-400">Panel Admin</span>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map(({ key, label, Icon, badge }) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                tab === key
                  ? "bg-teal-600 text-white shadow-sm shadow-teal-900/30"
                  : "text-slate-300 hover:bg-white/10 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="w-4 h-4 shrink-0" />
                {label}
              </span>
              {badge && badge > 0 ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400 text-slate-950">
                  {badge}
                </span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="px-3 pb-6 pt-3 border-t border-white/10 space-y-1">
          <ThemeToggle variant="sidebar" />
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-300 hover:bg-rose-500/20 hover:text-rose-200 transition-all"
          >
            <LogOut className="w-4 h-4" /> Keluar Admin
          </button>
        </div>
      </aside>

      {/* ── Mobile & Tablet Header + Scrollable Tabs ── */}
      <div className="lg:hidden sticky top-0 z-30 bg-card border-b border-border shadow-xs">
        <header className="bg-slate-900 text-white px-4 py-3.5 flex items-center justify-between pt-safe">
          <div className="flex items-center gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="FAST ABSEN"
              className="w-8 h-8 rounded-lg object-cover shrink-0"
            />
            <div>
              <span className="font-bold text-sm leading-tight block">FAST ABSEN</span>
              <span className="text-[10px] text-slate-400 block leading-none mt-0.5">
                Panel Admin
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle variant="header" />
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" /> Keluar
            </button>
          </div>
        </header>

        <div className="flex gap-1.5 px-3 py-2.5 overflow-x-auto no-scrollbar bg-card">
          {navItems.map(({ key, shortLabel, badge }) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all shrink-0 flex items-center gap-1.5 ${
                tab === key
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              {shortLabel}
              {badge && badge > 0 ? (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                    tab === key ? "bg-amber-300 text-slate-950" : "bg-amber-500 text-white"
                  }`}
                >
                  {badge}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {/* ── Main Content ── */}
      <main className="flex-1 min-w-0">
        <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-5">
          {/* ═══════════════ TODAY TAB ═══════════════ */}
          {tab === "today" && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
                    Absensi Hari Ini
                  </h1>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                    {formatDate(todayStr)} · Batas lembur {OVERTIME_MAX_TIME} WIB
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Cari karyawan…"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/25"
                  />
                </div>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
                {[
                  {
                    key: "hadir",
                    label: "Hadir",
                    icon: <UserCheck className="w-4 h-4" />,
                    color: "text-emerald-700 bg-emerald-50 border-emerald-100",
                    val: stats.hadir,
                  },
                  {
                    key: "belum_pulang",
                    label: "Bekerja",
                    icon: <Clock className="w-4 h-4" />,
                    color: "text-teal-700 bg-teal-50 border-teal-100",
                    val: stats.belum_pulang,
                  },
                  {
                    key: "lembur",
                    label: "Lembur",
                    icon: <Moon className="w-4 h-4" />,
                    color: "text-indigo-700 bg-indigo-50 border-indigo-100",
                    val: stats.lembur,
                  },
                  {
                    key: "terlambat",
                    label: "Terlambat",
                    icon: <AlertCircle className="w-4 h-4" />,
                    color: "text-amber-700 bg-amber-50 border-amber-100",
                    val: stats.terlambat,
                  },
                  {
                    key: "izin",
                    label: "Izin/Sakit",
                    icon: <Coffee className="w-4 h-4" />,
                    color: "text-sky-700 bg-sky-50 border-sky-100",
                    val: stats.izin,
                  },
                  {
                    key: "absen",
                    label: "Absen",
                    icon: <UserX className="w-4 h-4" />,
                    color: "text-rose-700 bg-rose-50 border-rose-100",
                    val: stats.absen,
                  },
                ].map((s) => (
                  <div
                    key={s.key}
                    className="bg-card rounded-2xl border border-border shadow-xs p-4 flex flex-col gap-2"
                  >
                    <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${s.color}`}>
                      {s.icon}
                    </div>
                    <div>
                      <p className="text-2xl font-extrabold text-foreground tabular-nums leading-none">
                        {s.val}
                      </p>
                      <p className="text-xs text-muted-foreground font-medium mt-1">{s.label}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Employee Attendance List (Mobile + Tablet + Desktop Friendly!) */}
              <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-primary" />
                    <span className="font-bold text-sm text-foreground">
                      Daftar Karyawan ({filteredTodayGrid.length})
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-border">
                  {filteredTodayGrid.map(({ emp, rec, activeOtRec }) => {
                    const status: AttendanceStatus = getDerivedStatus(rec);
                    return (
                      <div key={emp.id} className="p-4 sm:px-5 space-y-2.5 hover:bg-muted/30 transition-colors">
                        <div className="flex items-center gap-3">
                          <div
                            className="w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-xs"
                            style={{ background: emp.color || "#0f766e" }}
                          >
                            {emp.initials}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold text-foreground truncate flex items-center gap-2">
                              {emp.name}
                              {emp.isFieldWorker && (
                                <span className="px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold shrink-0">
                                  Lapangan
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-muted-foreground truncate">
                              {emp.position} · {emp.department}
                            </p>
                          </div>
                          <StatusBadge status={status} />
                        </div>

                        {/* Time & Proof Pills visible on ALL screen sizes */}
                        {(rec || activeOtRec) && (
                          <div className="flex flex-wrap items-center gap-2 pl-0 sm:pl-13">
                            {rec?.checkIn && (
                              <div className="inline-flex items-center gap-1.5 bg-muted/60 border border-border rounded-xl px-2.5 py-1.5 text-[11px]">
                                <span className="text-muted-foreground">Masuk</span>
                                <span className="font-mono font-bold text-foreground tabular-nums">
                                  {rec.checkIn}
                                </span>
                                {rec.photoCheckIn && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedPhoto({
                                        src: rec.photoCheckIn!,
                                        label: `Masuk · ${emp.name}`,
                                      })
                                    }
                                    className="ml-0.5 shrink-0"
                                  >
                                    <img
                                      src={rec.photoCheckIn}
                                      alt="Masuk"
                                      className="w-5 h-5 rounded object-cover border border-border"
                                    />
                                  </button>
                                )}
                                {rec.locationCheckIn && (
                                  <a
                                    href={`https://maps.google.com/?q=${rec.locationCheckIn.lat},${rec.locationCheckIn.lng}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-teal-700 hover:text-teal-900"
                                    title={rec.locationCheckIn.address || "Lihat Lokasi Masuk"}
                                  >
                                    <MapPin className="w-3.5 h-3.5" />
                                  </a>
                                )}
                              </div>
                            )}

                            {rec?.checkOut && (
                              <div className="inline-flex items-center gap-1.5 bg-emerald-50/70 border border-emerald-200/70 rounded-xl px-2.5 py-1.5 text-[11px]">
                                <span className="text-emerald-700">Pulang</span>
                                <span className="font-mono font-bold text-emerald-950 tabular-nums">
                                  {rec.checkOut}
                                </span>
                                {rec.photoCheckOut && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedPhoto({
                                        src: rec.photoCheckOut!,
                                        label: `Pulang · ${emp.name}`,
                                      })
                                    }
                                    className="ml-0.5 shrink-0"
                                  >
                                    <img
                                      src={rec.photoCheckOut}
                                      alt="Pulang"
                                      className="w-5 h-5 rounded object-cover border border-emerald-200"
                                    />
                                  </button>
                                )}
                                {rec.locationCheckOut && (
                                  <a
                                    href={`https://maps.google.com/?q=${rec.locationCheckOut.lat},${rec.locationCheckOut.lng}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-emerald-700 hover:text-emerald-900"
                                    title={rec.locationCheckOut.address || "Lihat Lokasi Pulang"}
                                  >
                                    <MapPin className="w-3.5 h-3.5" />
                                  </a>
                                )}
                              </div>
                            )}

                            {(rec?.lemburIn || activeOtRec?.lemburIn) && (
                              <div className="inline-flex items-center gap-1.5 bg-indigo-50 border border-indigo-200/80 rounded-xl px-2.5 py-1.5 text-[11px] text-indigo-800">
                                <Moon className="w-3 h-3" />
                                <span className="font-mono font-bold tabular-nums">
                                  {rec?.lemburIn || activeOtRec?.lemburIn} –{" "}
                                  {rec?.lemburOut || activeOtRec?.lemburOut || "Berjalan"}
                                </span>
                                {(rec?.lemburOut === OVERTIME_MAX_TIME) && (
                                  <span className="text-[10px] font-semibold">(Auto 04:00)</span>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* ═══════════════ ALL DATA TAB ═══════════════ */}
          {tab === "all" && (
            <>
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
                  Semua Data Absensi
                </h1>
                <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                  Filter riwayat harian berdasarkan tanggal dan status
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/25"
                />
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value as AttendanceStatus | "all")}
                  className="px-3.5 py-2.5 rounded-xl border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/25"
                >
                  <option value="all">Semua Status</option>
                  <option value="hadir">Hadir</option>
                  <option value="belum_pulang">Sedang Bekerja</option>
                  <option value="terlambat">Terlambat</option>
                  <option value="absen">Absen</option>
                  <option value="izin">Izin</option>
                </select>
              </div>

              <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-border flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-primary" />
                  <span className="font-bold text-sm text-foreground">
                    {formatDate(filterDate)} — {filtered.length} catatan
                  </span>
                </div>

                {filtered.length === 0 ? (
                  <p className="p-10 text-center text-sm text-muted-foreground">
                    Tidak ada data absensi untuk filter ini
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-muted/60 border-b border-border">
                          <th className="text-left px-5 py-3 text-[11px] font-bold text-muted-foreground uppercase tracking-wider sticky left-0 bg-muted/95 backdrop-blur-xs">
                            Karyawan
                          </th>
                          <th className="text-left px-4 py-3 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                            Masuk
                          </th>
                          <th className="text-left px-4 py-3 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                            Pulang
                          </th>
                          <th className="text-center px-4 py-3 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                            Lembur
                          </th>
                          <th className="text-center px-4 py-3 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {filtered.map((rec) => {
                          const emp = getEmp(rec.employeeId);
                          return (
                            <tr key={rec.id} className="hover:bg-muted/30 transition-colors">
                              <td className="px-5 py-3 sticky left-0 bg-card min-w-[180px]">
                                <div className="flex items-center gap-2.5">
                                  <div
                                    className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                                    style={{ background: emp.color }}
                                  >
                                    {emp.initials}
                                  </div>
                                  <div className="min-w-0">
                                    <span className="font-bold text-foreground block text-xs sm:text-sm truncate">
                                      {emp.name}
                                    </span>
                                    <span className="text-[11px] text-muted-foreground truncate block">
                                      {emp.department}
                                    </span>
                                  </div>
                                </div>
                              </td>

                              <td className="px-4 py-3 align-top min-w-[160px]">
                                {rec.checkIn ? (
                                  <div className="space-y-1">
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono text-xs font-bold tabular-nums">
                                        {rec.checkIn}
                                      </span>
                                      {rec.photoCheckIn && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSelectedPhoto({
                                              src: rec.photoCheckIn!,
                                              label: `Masuk · ${emp.name}`,
                                            })
                                          }
                                        >
                                          <img
                                            src={rec.photoCheckIn}
                                            alt="Masuk"
                                            className="w-7 h-7 object-cover rounded-md border border-border"
                                          />
                                        </button>
                                      )}
                                    </div>
                                    {rec.locationCheckIn && (
                                      <a
                                        href={`https://maps.google.com/?q=${rec.locationCheckIn.lat},${rec.locationCheckIn.lng}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-start gap-1 text-[10px] text-teal-700 hover:underline leading-tight"
                                      >
                                        <MapPin className="w-3 h-3 shrink-0 mt-0.5" />
                                        <span className="line-clamp-2">
                                          {rec.locationCheckIn.address || "Lokasi Masuk"}
                                        </span>
                                      </a>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-muted-foreground text-xs">–</span>
                                )}
                              </td>

                              <td className="px-4 py-3 align-top min-w-[160px]">
                                {rec.checkOut ? (
                                  <div className="space-y-1">
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono text-xs font-bold tabular-nums">
                                        {rec.checkOut}
                                      </span>
                                      {rec.photoCheckOut && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSelectedPhoto({
                                              src: rec.photoCheckOut!,
                                              label: `Pulang · ${emp.name}`,
                                            })
                                          }
                                        >
                                          <img
                                            src={rec.photoCheckOut}
                                            alt="Pulang"
                                            className="w-7 h-7 object-cover rounded-md border border-border"
                                          />
                                        </button>
                                      )}
                                    </div>
                                    {rec.isPulangCepat && (
                                      <div className="p-1.5 bg-amber-50 text-amber-800 rounded-lg text-[10px] border border-amber-200">
                                        <span className="font-bold block">Pulang Cepat</span>
                                        <span className="italic opacity-90">{rec.pulangCepatReason}</span>
                                      </div>
                                    )}
                                    {rec.locationCheckOut && (
                                      <a
                                        href={`https://maps.google.com/?q=${rec.locationCheckOut.lat},${rec.locationCheckOut.lng}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-start gap-1 text-[10px] text-emerald-700 hover:underline leading-tight"
                                      >
                                        <MapPin className="w-3 h-3 shrink-0 mt-0.5" />
                                        <span className="line-clamp-2">
                                          {rec.locationCheckOut.address || "Lokasi Pulang"}
                                        </span>
                                      </a>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-muted-foreground text-xs">–</span>
                                )}
                              </td>

                              <td className="px-4 py-3 text-center align-top whitespace-nowrap">
                                {rec.lemburIn ? (
                                  <div className="inline-flex flex-col items-center gap-1">
                                    <span className="font-mono text-xs font-bold text-indigo-800 tabular-nums">
                                      {rec.lemburIn} – {rec.lemburOut || "…"}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      {rec.photoLemburIn && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSelectedPhoto({
                                              src: rec.photoLemburIn!,
                                              label: `Mulai Lembur · ${emp.name}`,
                                            })
                                          }
                                        >
                                          <img
                                            src={rec.photoLemburIn}
                                            alt="Lembur In"
                                            className="w-6 h-6 rounded object-cover border border-indigo-200"
                                          />
                                        </button>
                                      )}
                                      {rec.photoLemburOut && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSelectedPhoto({
                                              src: rec.photoLemburOut!,
                                              label: `Selesai Lembur · ${emp.name}`,
                                            })
                                          }
                                        >
                                          <img
                                            src={rec.photoLemburOut}
                                            alt="Lembur Out"
                                            className="w-6 h-6 rounded object-cover border border-indigo-200"
                                          />
                                        </button>
                                      )}
                                    </div>
                                    {rec.lemburOut === OVERTIME_MAX_TIME && (
                                      <span className="text-[10px] font-semibold text-indigo-600">
                                        Batas 04:00
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-muted-foreground text-xs">–</span>
                                )}
                              </td>

                              <td className="px-4 py-3 text-center align-top">
                                <StatusBadge status={getDerivedStatus(rec)} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ═══════════════ LEAVE TAB ═══════════════ */}
          {tab === "leave" && (
            <>
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
                  Pengajuan Izin &amp; Cuti
                </h1>
                <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                  {pendingLeave.length} pengajuan menunggu persetujuan
                </p>
              </div>

              {pendingLeave.length > 0 && (
                <div className="bg-card rounded-2xl border border-amber-200 shadow-xs overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span className="font-bold text-amber-900 text-xs sm:text-sm">
                      Menunggu Persetujuan ({pendingLeave.length})
                    </span>
                  </div>
                  <div className="divide-y divide-border">
                    {pendingLeave.map((lr) => {
                      const emp = getEmp(lr.employeeId);
                      const ltc = LEAVE_CONFIG[lr.type];
                      return (
                        <div
                          key={lr.id}
                          className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start gap-4"
                        >
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            <div
                              className="w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                              style={{ background: emp.color }}
                            >
                              {emp.initials}
                            </div>
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-sm text-foreground">{emp.name}</span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${ltc.color}`}>
                                  {ltc.label}
                                </span>
                              </div>
                              <p className="text-xs text-muted-foreground">
                                {emp.position} · {lr.startDate} s/d {lr.endDate}
                              </p>
                              <p className="text-xs sm:text-sm text-foreground bg-muted/60 rounded-xl px-3 py-2 leading-relaxed">
                                {lr.reason}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                Dikirim {formatDateTime(lr.submittedAt)}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-col gap-2 sm:w-36 shrink-0">
                            <select
                              className="px-2.5 py-2 text-xs bg-input-background text-foreground border border-border rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-primary/25"
                              value={leaveOverrides[lr.id] || lr.type}
                              onChange={(e) =>
                                setLeaveOverrides((prev) => ({
                                  ...prev,
                                  [lr.id]: e.target.value as LeaveType,
                                }))
                              }
                            >
                              <option value="izin">Izin</option>
                              <option value="sakit">Sakit</option>
                              <option value="cuti">Cuti</option>
                            </select>
                            <div className="grid grid-cols-2 sm:grid-cols-1 gap-2">
                              <button
                                type="button"
                                onClick={() => onApprove(lr.id, leaveOverrides[lr.id] || lr.type)}
                                className="flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" /> Setuju
                              </button>
                              <button
                                type="button"
                                onClick={() => onReject(lr.id)}
                                className="flex items-center justify-center gap-1.5 px-3 py-2 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold hover:bg-rose-100 transition-colors"
                              >
                                <X className="w-3.5 h-3.5" /> Tolak
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-border flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-primary" />
                  <span className="font-bold text-sm text-foreground">Semua Pengajuan</span>
                </div>
                {leaveRequests.length === 0 ? (
                  <p className="p-10 text-center text-sm text-muted-foreground">Belum ada pengajuan</p>
                ) : (
                  <div className="divide-y divide-border">
                    {leaveRequests
                      .slice()
                      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
                      .map((lr) => {
                        const emp = getEmp(lr.employeeId);
                        const ltc = LEAVE_CONFIG[lr.type];
                        const lsc = LEAVE_STATUS_CONFIG[lr.status];
                        return (
                          <div key={lr.id} className="px-5 py-3.5 flex items-center gap-3">
                            <div
                              className="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                              style={{ background: emp.color }}
                            >
                              {emp.initials}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-sm text-foreground truncate">
                                  {emp.name}
                                </span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${ltc.color}`}>
                                  {ltc.label}
                                </span>
                              </div>
                              <p className="text-xs text-muted-foreground truncate mt-0.5">
                                {lr.startDate} s/d {lr.endDate} · {lr.reason}
                              </p>
                            </div>
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 ${lsc.color}`}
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
            </>
          )}

          {/* ═══════════════ RECAP TAB ═══════════════ */}
          {tab === "recap" && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
                    Rekap Absen Bulanan
                  </h1>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                    Ringkasan kehadiran, jam kerja, dan lembur per karyawan
                  </p>
                </div>
                <div className="flex items-center gap-2.5 w-full sm:w-auto">
                  <input
                    type="month"
                    value={recapMonth}
                    onChange={(e) => setRecapMonth(e.target.value)}
                    className="bg-card border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/25 flex-1 sm:flex-none"
                  />
                  <button
                    type="button"
                    onClick={handleDownloadExcel}
                    className="flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 text-white rounded-xl text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shrink-0 shadow-xs"
                  >
                    <Download className="w-4 h-4" /> Ekspor Excel
                  </button>
                </div>
              </div>

              <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left whitespace-nowrap text-sm">
                    <thead>
                      <tr className="bg-muted/60 border-b border-border">
                        <th className="px-5 py-3.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider sticky left-0 bg-muted/95">
                          Karyawan
                        </th>
                        <th className="text-center px-4 py-3.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                          Hadir
                        </th>
                        <th className="text-center px-4 py-3.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                          Telat
                        </th>
                        <th className="text-center px-4 py-3.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                          Izin
                        </th>
                        <th className="text-center px-4 py-3.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                          Absen
                        </th>
                        <th className="text-center px-4 py-3.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                          Jam Kerja
                        </th>
                        <th className="text-center px-4 py-3.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                          Jam Lembur
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {recapData.map((row) => (
                        <tr key={row.emp.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-5 py-3 sticky left-0 bg-card">
                            <div className="flex items-center gap-2.5">
                              <div
                                className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                                style={{ background: row.emp.color }}
                              >
                                {row.emp.initials}
                              </div>
                              <div>
                                <span className="font-bold text-foreground block text-xs sm:text-sm">
                                  {row.emp.name}
                                </span>
                                <span className="text-[11px] text-muted-foreground">
                                  {row.emp.position}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center font-bold text-emerald-700 tabular-nums">
                            {row.countHadir}
                          </td>
                          <td className="px-4 py-3 text-center font-bold text-amber-700 tabular-nums">
                            {row.countTelat}
                          </td>
                          <td className="px-4 py-3 text-center font-bold text-sky-700 tabular-nums">
                            {row.countIzin}
                          </td>
                          <td className="px-4 py-3 text-center font-bold text-rose-700 tabular-nums">
                            {row.countAbsen}
                          </td>
                          <td className="px-4 py-3 text-center font-mono text-xs sm:text-sm font-semibold tabular-nums">
                            {row.totalWorkHours} j
                          </td>
                          <td className="px-4 py-3 text-center font-mono text-xs sm:text-sm font-semibold text-indigo-700 tabular-nums">
                            {row.totalOvertimeHours} j
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════ RECAP LEAVE TAB ═══════════════ */}
          {tab === "recap_leave" && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
                    Rekap Izin, Sakit &amp; Cuti
                  </h1>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                    Total hari berdasarkan pengajuan yang telah disetujui
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadExcel}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 text-white rounded-xl text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shrink-0 shadow-xs"
                >
                  <Download className="w-4 h-4" /> Ekspor Excel
                </button>
              </div>

              <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm whitespace-nowrap">
                    <thead>
                      <tr className="bg-muted/60 border-b border-border">
                        <th className="text-left px-5 py-3.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider sticky left-0 bg-muted/95">
                          Karyawan
                        </th>
                        <th className="text-center px-4 py-3.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                          Izin (Hari)
                        </th>
                        <th className="text-center px-4 py-3.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                          Sakit (Hari)
                        </th>
                        <th className="text-center px-4 py-3.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                          Cuti (Hari)
                        </th>
                        <th className="text-center px-4 py-3.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                          Total
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {recapLeaveData.map((row) => (
                        <tr key={row.emp.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-5 py-3 sticky left-0 bg-card">
                            <div className="flex items-center gap-2.5">
                              <div
                                className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                                style={{ background: row.emp.color }}
                              >
                                {row.emp.initials}
                              </div>
                              <div>
                                <span className="font-bold text-foreground block text-xs sm:text-sm">
                                  {row.emp.name}
                                </span>
                                <span className="text-[11px] font-mono text-muted-foreground">
                                  {row.emp.id}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center font-bold text-indigo-700 tabular-nums">
                            {row.countIzin}
                          </td>
                          <td className="px-4 py-3 text-center font-bold text-rose-700 tabular-nums">
                            {row.countSakit}
                          </td>
                          <td className="px-4 py-3 text-center font-bold text-sky-700 tabular-nums">
                            {row.countCuti}
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-extrabold text-foreground tabular-nums">
                            {row.total}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════ EMPLOYEES TAB ═══════════════ */}
          {tab === "employees" && (
            <div className="space-y-5">
              <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-border">
                  <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-primary" /> Tambah Karyawan Baru
                  </h3>
                </div>
                <div className="p-5">
                  <form
                    onSubmit={handleAddEmployee}
                    className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 items-end"
                  >
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-muted-foreground uppercase">
                        ID Karyawan
                      </label>
                      <input
                        value={newEmpId}
                        onChange={(e) => setNewEmpId(e.target.value)}
                        required
                        placeholder="EMP009"
                        className="w-full bg-input-background border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/25"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-muted-foreground uppercase">
                        Nama Lengkap
                      </label>
                      <input
                        value={newEmpName}
                        onChange={(e) => setNewEmpName(e.target.value)}
                        required
                        placeholder="Nama karyawan"
                        className="w-full bg-input-background border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/25"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-muted-foreground uppercase">
                        Departemen
                      </label>
                      <input
                        value={newEmpDept}
                        onChange={(e) => setNewEmpDept(e.target.value)}
                        placeholder="Operasional"
                        className="w-full bg-input-background border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/25"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-muted-foreground uppercase">
                        Jabatan
                      </label>
                      <input
                        value={newEmpRole}
                        onChange={(e) => setNewEmpRole(e.target.value)}
                        required
                        placeholder="Staff"
                        className="w-full bg-input-background border border-border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/25"
                      />
                    </div>
                    <label
                      htmlFor="newFieldWorker"
                      className="flex items-center gap-2 h-[42px] px-3 rounded-xl bg-muted/50 border border-border cursor-pointer select-none text-xs font-semibold text-foreground"
                    >
                      <input
                        type="checkbox"
                        id="newFieldWorker"
                        checked={newEmpIsField}
                        onChange={(e) => setNewEmpIsField(e.target.checked)}
                        className="w-4 h-4 rounded accent-teal-600 cursor-pointer"
                      />
                      Kerja Lapangan
                    </label>
                    <button
                      type="submit"
                      className="h-[42px] bg-primary text-primary-foreground font-bold px-4 rounded-xl text-sm hover:bg-primary/90 active:scale-[0.99] transition-all shadow-xs"
                    >
                      + Tambah
                    </button>
                  </form>
                </div>
              </div>

              <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-border flex items-center justify-between">
                  <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                    <Users className="w-4 h-4 text-primary" /> Daftar Karyawan ({employees.length})
                  </h3>
                </div>
                <div className="divide-y divide-border">
                  {employees.map((emp) => (
                    <div key={emp.id} className="px-5 py-3.5 flex items-center gap-3 hover:bg-muted/30 transition-colors">
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-xs"
                        style={{ background: emp.color || "#0f766e" }}
                      >
                        {emp.initials}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-bold text-sm text-foreground flex items-center gap-1.5 flex-wrap">
                          <span className="truncate">{emp.name}</span>
                          {emp.isFieldWorker && (
                            <span className="px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                              Lapangan
                            </span>
                          )}
                          {emp.faceDescriptor && emp.faceDescriptor.length > 0 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              Wajah OK
                            </span>
                          )}
                        </h4>
                        <p className="text-xs text-muted-foreground truncate">
                          {emp.position} · {emp.department} · <span className="font-mono">{emp.id}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEmp(emp);
                            setEditEmpName(emp.name);
                            setEditEmpRole(emp.position);
                            setEditEmpDept(emp.department);
                            setEditEmpIsField(!!emp.isFieldWorker);
                          }}
                          className="p-2 text-muted-foreground hover:text-sky-700 hover:bg-sky-50 rounded-xl transition-colors"
                          title="Edit Karyawan"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              window.confirm(
                                `Reset PIN untuk ${emp.name}? Karyawan akan diminta membuat PIN baru.`
                              )
                            ) {
                              onEditEmployee({ ...emp, pin: "" });
                            }
                          }}
                          className="p-2 text-muted-foreground hover:text-amber-700 hover:bg-amber-50 rounded-xl transition-colors"
                          title="Reset PIN"
                        >
                          <KeyRound className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              window.confirm(
                                `Hapus karyawan ${emp.name}? Riwayat absensi lama tetap tersimpan.`
                              )
                            ) {
                              onDeleteEmployee(emp.id);
                            }
                          }}
                          className="p-2 text-muted-foreground hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-colors"
                          title="Hapus Karyawan"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════ SETTINGS TAB ═══════════════ */}
          {tab === "settings" && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
                  Pengaturan Sistem Absensi
                </h1>
                <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                  Atur metode absensi yang tersedia untuk seluruh karyawan
                </p>
              </div>

              <div className="bg-card rounded-2xl border border-border p-5 sm:p-6 shadow-xs space-y-4">
                {/* QR Toggle */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 bg-muted/40 rounded-2xl border border-border">
                  <div className="flex items-start sm:items-center gap-3.5">
                    <div className="w-11 h-11 rounded-2xl bg-teal-50 border border-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                      <QrCode className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="font-bold text-sm sm:text-base text-foreground flex items-center gap-2 flex-wrap">
                        Absen QR Code
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            appSettings.allowQrScan
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}
                        >
                          {appSettings.allowQrScan ? "AKTIF" : "NONAKTIF"}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {appSettings.allowQrScan
                          ? "Karyawan dapat absen menggunakan QR Code."
                          : "QR Code dinonaktifkan sementara."}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...appSettings, allowQrScan: !appSettings.allowQrScan })
                    }
                    className={`w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
                      appSettings.allowQrScan
                        ? "bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                        : "bg-emerald-600 text-white hover:bg-emerald-700"
                    }`}
                  >
                    {appSettings.allowQrScan ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                </div>

                {/* Face Scan Toggle */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 bg-muted/40 rounded-2xl border border-border">
                  <div className="flex items-start sm:items-center gap-3.5">
                    <div className="w-11 h-11 rounded-2xl bg-teal-50 border border-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                      <ScanFace className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="font-bold text-sm sm:text-base text-foreground flex items-center gap-2 flex-wrap">
                        Scan Wajah Biometrik (AI)
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            appSettings.allowFaceScan
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}
                        >
                          {appSettings.allowFaceScan ? "AKTIF" : "NONAKTIF"}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {appSettings.allowFaceScan
                          ? "Verifikasi wajah aktif & dioptimalkan untuk iOS Safari dan Android."
                          : "Scan wajah dinonaktifkan sementara."}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...appSettings,
                        allowFaceScan: !appSettings.allowFaceScan,
                      })
                    }
                    className={`w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
                      appSettings.allowFaceScan
                        ? "bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                        : "bg-emerald-600 text-white hover:bg-emerald-700"
                    }`}
                  >
                    {appSettings.allowFaceScan ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                </div>

                {/* Overtime Cutoff Rule Card */}
                <div className="p-4 sm:p-5 bg-indigo-50/70 rounded-2xl border border-indigo-200 flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <Moon className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-bold text-sm text-indigo-950">
                      Aturan Batas Lembur Otomatis (Aktif)
                    </p>
                    <p className="text-xs text-indigo-800 mt-1 leading-relaxed">
                      Lembur dimulai setelah karyawan absen pulang dengan batas maksimal{" "}
                      <strong>pukul {OVERTIME_MAX_TIME} WIB (subuh)</strong>. Karyawan yang masih berstatus lembur melewati pukul {OVERTIME_MAX_TIME} WIB akan{" "}
                      <strong>otomatis diselesaikan pada jam {OVERTIME_MAX_TIME}</strong> sehingga pagi harinya dapat langsung absen masuk kerja kembali seperti biasa.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Photo Modal */}
      {selectedPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-sm"
          onClick={() => setSelectedPhoto(null)}
        >
          <div
            className="bg-card rounded-3xl overflow-hidden shadow-2xl max-w-sm w-full border border-border"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-border flex justify-between items-center">
              <span className="font-bold text-xs text-foreground">{selectedPhoto.label}</span>
              <button
                type="button"
                onClick={() => setSelectedPhoto(null)}
                className="p-1.5 hover:bg-muted rounded-xl text-muted-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-950">
              <img
                src={selectedPhoto.src}
                alt="Bukti Absen"
                className="w-full rounded-2xl max-h-[70vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* Edit Employee Modal */}
      {editingEmp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-sm"
          onClick={() => setEditingEmp(null)}
        >
          <div
            className="bg-card rounded-3xl overflow-hidden shadow-2xl max-w-md w-full border border-border"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-border flex justify-between items-center">
              <span className="font-bold text-foreground text-sm">
                Edit Karyawan · <span className="font-mono text-primary">{editingEmp.id}</span>
              </span>
              <button
                type="button"
                onClick={() => setEditingEmp(null)}
                className="p-1.5 hover:bg-muted rounded-xl text-muted-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6">
              <form onSubmit={handleEditEmployeeSubmit} className="space-y-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">Nama Lengkap</label>
                  <input
                    value={editEmpName}
                    onChange={(e) => setEditEmpName(e.target.value)}
                    required
                    className="w-full bg-input-background border border-border rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/25"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">Departemen</label>
                  <input
                    value={editEmpDept}
                    onChange={(e) => setEditEmpDept(e.target.value)}
                    required
                    className="w-full bg-input-background border border-border rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/25"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground">Jabatan / Posisi</label>
                  <input
                    value={editEmpRole}
                    onChange={(e) => setEditEmpRole(e.target.value)}
                    required
                    className="w-full bg-input-background border border-border rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/25"
                  />
                </div>
                <label
                  htmlFor="editFieldWorker"
                  className="flex items-center gap-2.5 pt-1 cursor-pointer text-sm font-semibold text-foreground"
                >
                  <input
                    type="checkbox"
                    id="editFieldWorker"
                    checked={editEmpIsField}
                    onChange={(e) => setEditEmpIsField(e.target.checked)}
                    className="w-4 h-4 rounded accent-teal-600 cursor-pointer"
                  />
                  Karyawan Kerja Lapangan
                </label>
                <div className="pt-3 flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditingEmp(null)}
                    className="flex-1 bg-muted text-foreground font-semibold px-4 py-2.5 rounded-xl text-sm hover:bg-muted/80 transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="flex-1 bg-primary text-primary-foreground font-bold px-4 py-2.5 rounded-xl text-sm hover:bg-primary/90 transition-colors shadow-xs"
                  >
                    Simpan
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
