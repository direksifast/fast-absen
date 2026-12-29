import { Capacitor } from "@capacitor/core";

let timeOffset = 0;

export const OVERTIME_MAX_HOUR = 4; // 04:00 WIB (Subuh)
export const OVERTIME_MAX_TIME = "04:00";

export function isNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (Capacitor.isNativePlatform()) return true;
  } catch {}
  const ua = typeof navigator !== "undefined" ? navigator.userAgent.toLowerCase() : "";
  return ua.includes("median") || ua.includes("gonative");
}

export function isMedianApp(): boolean {
  return isNativeApp();
}

export async function syncServerTime() {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch("https://worldtimeapi.org/api/timezone/Asia/Jakarta", {
      signal: controller.signal,
    });
    if (!res.ok) return;
    const data = await res.json();
    const serverTime = new Date(data.datetime).getTime();
    if (!Number.isNaN(serverTime)) {
      timeOffset = serverTime - Date.now();
    }
  } catch (e) {
    // Fallback gracefully to device time without blocking app
    console.warn("Gagal sinkronisasi waktu server, menggunakan waktu perangkat.");
  } finally {
    clearTimeout(timeoutId);
  }
}

export function getServerTime() {
  return new Date(Date.now() + timeOffset);
}

export function getDateStrOffset(daysOffset: number, baseDate?: Date): string {
  const d = baseDate ? new Date(baseDate.getTime()) : getServerTime();
  d.setDate(d.getDate() + daysOffset);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getTodayStr() {
  return getDateStrOffset(0);
}

export function getYesterdayStr() {
  return getDateStrOffset(-1);
}

export function getNowTime() {
  const now = getServerTime();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

export function getCheckInStatus(timeStr: string): "hadir" | "terlambat" {
  const [h, m] = timeStr.split(":").map(Number);
  const totalMins = h * 60 + m;
  const limit = 9 * 60 + 15;
  return totalMins <= limit ? "hadir" : "terlambat";
}

export function timeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h >= 24) {
    return `${String(h % 24).padStart(2, "0")}:${String(m).padStart(2, "0")} (Besok)`;
  }
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function calculateDurationMins(startStr: string, endStr: string): number {
  if (!startStr || !endStr) return 0;
  const startMins = timeToMinutes(startStr);
  let endMins = timeToMinutes(endStr);
  if (endMins < startMins) {
    // cross midnight
    endMins += 24 * 60;
  }
  return endMins - startMins;
}

export function calculateWorkDurationMins(startStr: string, endStr: string, dateStr?: string): number {
  if (!startStr || !endStr) return 0;
  let startMins = timeToMinutes(startStr);
  let endMins = timeToMinutes(endStr);

  if (endMins < startMins) {
    endMins += 24 * 60;
  }

  const d = dateStr ? new Date(dateStr + "T00:00:00") : getServerTime();
  const isSaturday = d.getDay() === 6;

  const WORK_START = 9 * 60; // 09:00
  const WORK_END = isSaturday ? 12 * 60 : 17 * 60; // 12:00 (Sabtu) / 17:00 (Biasa)

  if (startMins < WORK_START) {
    startMins = WORK_START;
  }
  if (endMins > WORK_END) {
    endMins = WORK_END;
  }
  if (endMins <= startMins) {
    return 0;
  }
  return endMins - startMins;
}

export function formatMinutesToDecimal(mins: number): string {
  return parseFloat((mins / 60).toFixed(2)).toString();
}

export function formatMinutesToHM(mins: number): string {
  if (mins <= 0) return "0j 0m";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}j ${String(m).padStart(2, "0")}m`;
}

/**
 * Checks whether an open overtime record has passed the mandatory 04:00 AM cutoff.
 */
export function isOvertimeExpired(
  record: { date: string; lemburIn?: string; lemburOut?: string },
  now?: Date
): boolean {
  if (!record.lemburIn || record.lemburOut) return false;
  const current = now || getServerTime();
  const todayStr = getDateStrOffset(0, current);
  const yesterdayStr = getDateStrOffset(-1, current);
  const currentMins = current.getHours() * 60 + current.getMinutes();
  const cutoffMins = OVERTIME_MAX_HOUR * 60; // 04:00 = 240 mins

  // Record from 2+ days ago is always expired
  if (record.date < yesterdayStr) return true;
  // Record from yesterday expires at 04:00 today
  if (record.date === yesterdayStr) return currentMins >= cutoffMins;
  // Same-day overtime started between 00:00 and 03:59 expires at 04:00 same day
  if (record.date === todayStr) {
    const startMins = timeToMinutes(record.lemburIn);
    if (startMins < cutoffMins && currentMins >= cutoffMins) {
      return true;
    }
  }
  return false;
}

/**
 * Returns the exact Date object representing the 04:00 AM cutoff for a given overtime record.
 */
export function getOvertimeCutoffDate(record: { date: string; lemburIn?: string }): Date {
  const d = new Date(record.date + "T00:00:00");
  const startMins = record.lemburIn ? timeToMinutes(record.lemburIn) : 17 * 60;
  const cutoffMins = OVERTIME_MAX_HOUR * 60;
  if (startMins < cutoffMins) {
    d.setHours(OVERTIME_MAX_HOUR, 0, 0, 0);
  } else {
    d.setDate(d.getDate() + 1);
    d.setHours(OVERTIME_MAX_HOUR, 0, 0, 0);
  }
  return d;
}

export function getRemainingOvertimeText(
  record: { date: string; lemburIn?: string; lemburOut?: string },
  now?: Date
): string | null {
  if (!record.lemburIn || record.lemburOut) return null;
  const current = now || getServerTime();
  const cutoff = getOvertimeCutoffDate(record);
  const diffMs = cutoff.getTime() - current.getTime();
  if (diffMs <= 0) return "0j 00m (otomatis selesai)";
  const totalMins = Math.ceil(diffMs / 60000);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${hrs}j ${String(mins).padStart(2, "0")}m lagi`;
}

/**
 * Finds the relevant attendance record for an employee's overtime session,
 * properly supporting overnight overtime (00:00 - 03:59) attached to yesterday's shift.
 */
export function getActiveOvertimeContext<
  T extends {
    employeeId: string;
    date: string;
    checkOut?: string;
    lemburIn?: string;
    lemburOut?: string;
  }
>(
  attendance: T[],
  employeeId: string,
  now?: Date
): { record: T | undefined; isOvernightFromYesterday: boolean } {
  const current = now || getServerTime();
  const todayStr = getDateStrOffset(0, current);
  const yesterdayStr = getDateStrOffset(-1, current);
  const currentMins = current.getHours() * 60 + current.getMinutes();
  const isBeforeCutoff = currentMins < OVERTIME_MAX_HOUR * 60;

  const todayRecord = attendance.find((r) => r.date === todayStr && r.employeeId === employeeId);
  const yesterdayRecord = attendance.find((r) => r.date === yesterdayStr && r.employeeId === employeeId);

  // Active open overtime from yesterday before 04:00 AM
  if (yesterdayRecord && yesterdayRecord.lemburIn && !yesterdayRecord.lemburOut && isBeforeCutoff) {
    return { record: yesterdayRecord, isOvernightFromYesterday: true };
  }

  // If employee already checked in today, use today's record
  if (todayRecord) {
    return { record: todayRecord, isOvernightFromYesterday: false };
  }

  // Between 00:00 - 03:59, allow starting overtime attached to yesterday's completed shift
  if (yesterdayRecord && yesterdayRecord.checkOut && !yesterdayRecord.lemburIn && isBeforeCutoff) {
    return { record: yesterdayRecord, isOvernightFromYesterday: true };
  }

  return { record: undefined, isOvernightFromYesterday: false };
}

export function formatDate(dateStr: string) {
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
}

export function formatDateShort(dateStr: string) {
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" });
}

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export async function fetchAddressFromCoordinates(lat: number, lng: number): Promise<string | undefined> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
      { signal: controller.signal }
    );
    if (!res.ok) return undefined;
    const data = await res.json();
    if (data && data.address) {
      const { road, village, suburb, city_district, town, city, county, state } = data.address;
      const parts = [road, village || suburb, city_district || town || city || county, state].filter(Boolean);
      if (parts.length > 0) {
        return parts.join(", ");
      }
      return data.display_name;
    }
  } catch (error) {
    console.error("Failed to fetch address:", error);
  } finally {
    clearTimeout(timeoutId);
  }
  return undefined;
}
