import { Clock, Check, X } from "lucide-react";
import { AttendanceStatus, LeaveType, LeaveStatus } from "../types";

export const STATUS_CONFIG: Record<
  AttendanceStatus,
  { label: string; bg: string; text: string; dot: string; border: string }
> = {
  hadir: {
    label: "Hadir",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    dot: "bg-emerald-500",
    border: "border-emerald-200/80",
  },
  terlambat: {
    label: "Terlambat",
    bg: "bg-amber-50",
    text: "text-amber-700",
    dot: "bg-amber-500",
    border: "border-amber-200/80",
  },
  absen: {
    label: "Absen",
    bg: "bg-rose-50",
    text: "text-rose-700",
    dot: "bg-rose-500",
    border: "border-rose-200/80",
  },
  izin: {
    label: "Izin",
    bg: "bg-sky-50",
    text: "text-sky-700",
    dot: "bg-sky-500",
    border: "border-sky-200/80",
  },
  belum_pulang: {
    label: "Sedang Bekerja",
    bg: "bg-teal-50",
    text: "text-teal-700",
    dot: "bg-teal-500 animate-pulse",
    border: "border-teal-200/80",
  },
};

export function StatusBadge({ status }: { status: AttendanceStatus }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.absen;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap ${cfg.bg} ${cfg.text} ${cfg.border}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

export const LEAVE_CONFIG: Record<LeaveType, { label: string; color: string }> = {
  izin: { label: "Izin", color: "bg-indigo-50 text-indigo-700 border border-indigo-200/70" },
  sakit: { label: "Sakit", color: "bg-rose-50 text-rose-700 border border-rose-200/70" },
  cuti: { label: "Cuti", color: "bg-sky-50 text-sky-700 border border-sky-200/70" },
};

export const LEAVE_STATUS_CONFIG: Record<
  LeaveStatus,
  { label: string; color: string; icon: React.ReactNode }
> = {
  pending: {
    label: "Menunggu",
    color: "bg-amber-50 text-amber-700 border border-amber-200/70",
    icon: <Clock className="w-3 h-3" />,
  },
  approved: {
    label: "Disetujui",
    color: "bg-emerald-50 text-emerald-700 border border-emerald-200/70",
    icon: <Check className="w-3 h-3" />,
  },
  rejected: {
    label: "Ditolak",
    color: "bg-rose-50 text-rose-700 border border-rose-200/70",
    icon: <X className="w-3 h-3" />,
  },
};
