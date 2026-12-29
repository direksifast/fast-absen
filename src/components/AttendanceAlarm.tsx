import { useState, useEffect, useRef } from "react";
import {
  BellRing,
  Volume2,
  CheckCircle2,
  X,
  Smartphone,
  Bell,
  RefreshCw,
  HelpCircle,
  AlertTriangle,
  ChevronDown,
} from "lucide-react";
import { AttendanceRecord, Employee } from "../types";
import { getTodayStr, getServerTime, isMedianApp } from "../utils";
import { soundService } from "../utils/sound";
import { NotificationService } from "../utils/notification";
import { registerPushNotification } from "../utils/pushSubscription";
import {
  isCapacitorNative,
  getNativeNotificationPermission,
  requestNativeNotificationPermission,
  scheduleAttendanceReminders,
  sendTestNativeNotification,
} from "../utils/nativeNotifications";

interface AttendanceAlarmProps {
  employee: Employee;
  todayRecord?: AttendanceRecord;
  onGoToScan: () => void;
}

export function AttendanceAlarm({ employee, todayRecord, onGoToScan }: AttendanceAlarmProps) {
  const [activeAlarm, setActiveAlarm] = useState<"in" | "out" | null>(null);
  const [testingSound, setTestingSound] = useState<"in" | "out" | null>(null);
  const [testingPush, setTestingPush] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(
    NotificationService.getPermission()
  );
  const [nativePerm, setNativePerm] = useState<"granted" | "denied" | "prompt">("prompt");
  const hasTriggeredRef = useRef<{ inDate?: string; outDate?: string }>({});
  const inCapacitor = isCapacitorNative();

  useEffect(() => {
    const handleFirstInteraction = () => {
      soundService.enableAudio();
      window.removeEventListener("click", handleFirstInteraction);
      window.removeEventListener("touchstart", handleFirstInteraction);
    };
    window.addEventListener("click", handleFirstInteraction);
    window.addEventListener("touchstart", handleFirstInteraction);

    if (inCapacitor) {
      getNativeNotificationPermission().then((status) => {
        setNativePerm(status);
        if (status === "granted") {
          scheduleAttendanceReminders(employee.name, employee.isFieldWorker).catch(() => {});
        }
      });
    } else if (!isMedianApp() && NotificationService.getPermission() === "granted") {
      registerPushNotification(employee.id).catch((err) => {
        console.warn("[AttendanceAlarm] Push registration warning:", err);
      });
    }

    return () => {
      window.removeEventListener("click", handleFirstInteraction);
      window.removeEventListener("touchstart", handleFirstInteraction);
    };
  }, [employee.id, employee.name, employee.isFieldWorker, inCapacitor]);

  useEffect(() => {
    const checkAlarmTime = () => {
      if (employee.isFieldWorker) return;
      const now = getServerTime();
      const todayStr = getTodayStr();
      const totalMins = now.getHours() * 60 + now.getMinutes();
      const isSaturday = now.getDay() === 6;

      // 1. Alarm Absen Masuk (08:30 - 09:15)
      if (!todayRecord && totalMins >= 8 * 60 + 30 && totalMins <= 9 * 60 + 15) {
        const dismissedKey = `fast-absen-dismissed-in-${todayStr}-${employee.id}`;
        if (!localStorage.getItem(dismissedKey) && hasTriggeredRef.current.inDate !== todayStr) {
          hasTriggeredRef.current.inDate = todayStr;
          setActiveAlarm("in");
          soundService.startAlarmLoop("in");
          NotificationService.sendSystemNotification("⏰ Peringatan Absen Masuk!", {
            body: `Halo ${employee.name}, sudah jam 08:30 WIB! Segera lakukan absen masuk sebelum jam 09:00 WIB.`,
          });
          return;
        }
      }

      // 2. Alarm Absen Pulang (17:00 / Sabtu 12:00)
      const ALARM_OUT_START = isSaturday ? 12 * 60 : 17 * 60;
      const ALARM_OUT_END = isSaturday ? 13 * 60 : 18 * 60;
      if (
        todayRecord &&
        todayRecord.checkIn &&
        !todayRecord.checkOut &&
        totalMins >= ALARM_OUT_START &&
        totalMins <= ALARM_OUT_END
      ) {
        const dismissedKey = `fast-absen-dismissed-out-${todayStr}-${employee.id}`;
        if (!localStorage.getItem(dismissedKey) && hasTriggeredRef.current.outDate !== todayStr) {
          hasTriggeredRef.current.outDate = todayStr;
          setActiveAlarm("out");
          soundService.startAlarmLoop("out");
          NotificationService.sendSystemNotification("🔔 Peringatan Absen Pulang!", {
            body: `Halo ${employee.name}, sudah jam ${
              isSaturday ? "12:00" : "17:00"
            } WIB! Jam kerja selesai, silakan absen pulang.`,
          });
        }
      }
    };

    checkAlarmTime();
    const interval = setInterval(checkAlarmTime, 5000);
    return () => clearInterval(interval);
  }, [todayRecord, employee.id, employee.name, employee.isFieldWorker]);

  const handleDismiss = () => {
    const todayStr = getTodayStr();
    if (activeAlarm === "in") {
      localStorage.setItem(`fast-absen-dismissed-in-${todayStr}-${employee.id}`, "true");
    } else if (activeAlarm === "out") {
      localStorage.setItem(`fast-absen-dismissed-out-${todayStr}-${employee.id}`, "true");
    }
    soundService.stopAlarmLoop();
    setActiveAlarm(null);
  };

  const handleAction = () => {
    handleDismiss();
    onGoToScan();
  };

  const handleTestSound = (type: "in" | "out") => {
    soundService.enableAudio();
    if (testingSound === type) {
      soundService.stopAlarmLoop();
      setTestingSound(null);
    } else {
      setTestingSound(type);
      soundService.startAlarmLoop(type);
      setTimeout(() => {
        soundService.stopAlarmLoop();
        setTestingSound(null);
      }, 12000);
    }
  };

  const [testCountdown, setTestCountdown] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [showGuideModal, setShowGuideModal] = useState(false);

  const handleEnableNotification = async () => {
    if (inCapacitor) {
      const granted = await requestNativeNotificationPermission();
      const status = await getNativeNotificationPermission();
      setNativePerm(status);
      if (granted) {
        const scheduled = await scheduleAttendanceReminders(
          employee.name,
          employee.isFieldWorker
        );
        if (scheduled) {
          setTestResult(
            employee.isFieldWorker
              ? "Izin notifikasi aktif (karyawan lapangan tidak dijadwalkan alarm rutin)."
              : "Jadwal notif otomatis aktif! Masuk 08:30 (Sen–Sab) & Pulang 17:00 (Sabtu 12:00) WIB."
          );
        } else {
          setTestResult("Izin aktif, namun penjadwalan alarm gagal. Coba buka ulang APK.");
        }
      } else {
        setTestResult("Izin notifikasi ditolak. Aktifkan di Pengaturan HP → Aplikasi → FAST ABSEN → Notifikasi.");
      }
      return;
    }

    const granted = await NotificationService.requestPermission();
    setNotifPermission(NotificationService.getPermission());
    if (granted) {
      const ok = await registerPushNotification(employee.id, true);
      if (ok) {
        setTestResult("Notifikasi HP berhasil diaktifkan dan didaftarkan!");
        NotificationService.sendSystemNotification("✅ Notifikasi HP Aktif!", {
          body: "Anda akan menerima pengingat absen masuk (08:30) & pulang (17:00).",
        });
      } else {
        setTestResult("Izin diberikan, namun pendaftaran push server gagal. Coba lagi.");
      }
    } else {
      setTestResult("Izin notifikasi ditolak. Aktifkan di pengaturan browser/HP.");
    }
  };

  const handleTestNativePopup = async () => {
    setTestingPush(true);
    setTestResult(null);
    const ok = await sendTestNativeNotification(employee.name, 5);
    setTestingPush(false);
    if (ok) {
      setExpanded(true);
      setTestResult("Notif tes dikirim dalam 5 detik! Tutup APK atau kunci layar HP sekarang.");
    } else {
      setTestResult("Gagal menjadwalkan notif tes. Pastikan izin notifikasi diaktifkan.");
    }
  };

  const handleTestCloudPush = async () => {
    setTestingPush(true);
    setTestResult(null);
    const registered = await registerPushNotification(employee.id, true);
    if (!registered) {
      setTestResult("Gagal mendapatkan token push. Pastikan izin notifikasi aktif.");
      setTestingPush(false);
      return;
    }

    let secondsLeft = 5;
    setTestCountdown(secondsLeft);
    const timer = setInterval(() => {
      secondsLeft -= 1;
      if (secondsLeft > 0) {
        setTestCountdown(secondsLeft);
      } else {
        clearInterval(timer);
        setTestCountdown(null);
        fetch("/api/cron-reminder?type=in&test=true")
          .then((res) => res.json())
          .then((data) => {
            if (data.success) {
              setTestResult(
                `Notifikasi dikirim ke ${data.sentCount} dari ${data.totalSubscriptions} perangkat terdaftar.`
              );
            } else {
              setTestResult(data.error || data.message || "Gagal mengirim push.");
            }
          })
          .catch((err) => setTestResult(`Gagal menghubungi server: ${err.message}`))
          .finally(() => setTestingPush(false));
      }
    }, 1000);
  };

  const isSat = getServerTime().getDay() === 6;
  const inMedian = isMedianApp();

  return (
    <>
      {/* Compact collapsible reminder widget */}
      <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
        <div className="px-4 py-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
          >
            <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 border border-teal-100 flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-foreground truncate">
                Pengingat &amp; Alarm Absen
              </p>
              <p className="text-[11px] text-muted-foreground truncate">
                Masuk 08:30 · Pulang {isSat ? "12:00" : "17:00"} WIB
              </p>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-muted-foreground shrink-0 transition-transform duration-200 ${
                expanded ? "rotate-180" : ""
              }`}
            />
          </button>

          {inCapacitor ? (
            nativePerm !== "granted" ? (
              <button
                type="button"
                onClick={handleEnableNotification}
                className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-amber-500 text-white hover:bg-amber-600 transition-colors shrink-0 shadow-xs"
              >
                Aktifkan
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-full text-[11px] font-semibold border border-emerald-200 shrink-0">
                <Bell className="w-3 h-3" /> Jadwal Aktif
              </span>
            )
          ) : inMedian ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-teal-50 text-teal-700 rounded-full text-[11px] font-semibold border border-teal-200 shrink-0">
              <Smartphone className="w-3 h-3" /> Mode App
            </span>
          ) : notifPermission !== "granted" ? (
            <button
              type="button"
              onClick={handleEnableNotification}
              className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-amber-500 text-white hover:bg-amber-600 transition-colors shrink-0 shadow-xs"
            >
              Aktifkan
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-full text-[11px] font-semibold border border-emerald-200 shrink-0">
              <Bell className="w-3 h-3" /> Aktif
            </span>
          )}
        </div>

        {expanded && (
          <div className="px-4 pb-3.5 pt-2 border-t border-border space-y-2.5 bg-muted/20">
            {testCountdown !== null && (
              <div className="p-2.5 bg-sky-50 border border-sky-200 rounded-xl text-xs text-sky-800 font-medium flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0 text-sky-600" />
                <span>
                  Mengirim dalam <strong>{testCountdown} detik</strong> — tutup/minimize aplikasi sekarang untuk menguji.
                </span>
              </div>
            )}

            {testResult && (
              <div className="p-2.5 bg-card border border-border rounded-xl text-xs text-foreground flex items-center justify-between gap-2">
                <span>{testResult}</span>
                <button
                  type="button"
                  onClick={() => setTestResult(null)}
                  className="text-muted-foreground hover:text-foreground shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleTestSound("in")}
                className={`flex-1 min-w-[110px] px-3 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${
                  testingSound === "in"
                    ? "bg-amber-500 text-white border-amber-600"
                    : "bg-card text-foreground border-border hover:bg-muted"
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                {testingSound === "in" ? "Stop" : "Nada Masuk"}
              </button>

              <button
                type="button"
                onClick={() => handleTestSound("out")}
                className={`flex-1 min-w-[110px] px-3 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 ${
                  testingSound === "out"
                    ? "bg-emerald-600 text-white border-emerald-700"
                    : "bg-card text-foreground border-border hover:bg-muted"
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                {testingSound === "out" ? "Stop" : "Nada Pulang"}
              </button>

              {inCapacitor && nativePerm === "granted" && (
                <button
                  type="button"
                  onClick={handleTestNativePopup}
                  disabled={testingPush}
                  className="flex-1 min-w-[110px] px-3 py-2 rounded-xl text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {testingPush ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Smartphone className="w-3.5 h-3.5" />
                  )}
                  {testingPush ? "Mengatur…" : "Tes Notif (5 dtk)"}
                </button>
              )}

              {!inMedian && notifPermission === "granted" && (
                <button
                  type="button"
                  onClick={handleTestCloudPush}
                  disabled={testingPush}
                  className="flex-1 min-w-[110px] px-3 py-2 rounded-xl text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {testingPush ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Smartphone className="w-3.5 h-3.5" />
                  )}
                  {testingPush ? "Menguji…" : "Tes Push"}
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowGuideModal(true)}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-card border border-border text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
              >
                <HelpCircle className="w-3.5 h-3.5" /> Panduan
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Guide Modal */}
      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="bg-card border border-border rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[88dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-primary" /> Panduan Notifikasi HP
              </h3>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs leading-relaxed text-muted-foreground">
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-amber-900 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  Agar notifikasi tetap muncul saat aplikasi ditutup:
                </p>
                <p>
                  Beberapa HP mengaktifkan penghemat baterai otomatis yang menunda notifikasi browser.
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="font-bold text-foreground">Android (Chrome)</p>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Pengaturan HP → Aplikasi → Chrome → Notifikasi: izinkan Pop-up &amp; Layar Kunci.</li>
                  <li>Ubah Penghemat Baterai menjadi <strong>Tidak Dibatasi</strong>.</li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <p className="font-bold text-foreground">iPhone / iPad (Safari)</p>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Buka di Safari → tekan <strong>Bagikan (Share)</strong> → <strong>Tambah ke Layar Utama</strong>.</li>
                  <li>Buka dari ikon layar utama lalu tekan <strong>Aktifkan</strong>.</li>
                </ul>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full py-3 bg-primary text-primary-foreground font-bold rounded-xl text-xs hover:bg-primary/90 transition-colors"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}

      {/* Ringing Alarm Modal */}
      {activeAlarm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-md">
          <div className="bg-card border border-border rounded-3xl p-6 max-w-sm w-full shadow-2xl text-center relative overflow-hidden">
            <button
              type="button"
              onClick={handleDismiss}
              className="absolute top-4 right-4 p-2 text-muted-foreground hover:text-foreground rounded-xl hover:bg-muted transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div
              className={`w-18 h-18 rounded-2xl flex items-center justify-center mx-auto mb-4 text-white shadow-lg animate-bounce ${
                activeAlarm === "in"
                  ? "bg-amber-500 shadow-amber-500/30"
                  : "bg-emerald-600 shadow-emerald-600/30"
              }`}
            >
              <BellRing className="w-9 h-9" />
            </div>

            {activeAlarm === "in" ? (
              <>
                <span className="px-3 py-1 bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold rounded-full uppercase tracking-wider mb-2 inline-block">
                  Pengingat Absen Masuk
                </span>
                <h2 className="text-xl font-extrabold text-foreground mb-2">Sudah Jam 08:30 WIB</h2>
                <p className="text-xs sm:text-sm text-muted-foreground mb-6 leading-relaxed">
                  Halo <strong className="text-foreground">{employee.name}</strong>, segera lakukan absen masuk sebelum pukul 09:00 WIB.
                </p>
                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={handleAction}
                    className="w-full min-h-[46px] bg-amber-500 text-white py-3 rounded-xl font-bold text-sm hover:bg-amber-600 shadow-md shadow-amber-500/20 flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Absen Masuk Sekarang
                  </button>
                  <button
                    type="button"
                    onClick={handleDismiss}
                    className="w-full bg-muted text-muted-foreground py-2.5 rounded-xl font-semibold text-xs hover:bg-muted/80"
                  >
                    Nanti Saja
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold rounded-full uppercase tracking-wider mb-2 inline-block">
                  Pengingat Absen Pulang
                </span>
                <h2 className="text-xl font-extrabold text-foreground mb-2">
                  Sudah Jam {isSat ? "12:00" : "17:00"} WIB
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground mb-6 leading-relaxed">
                  Halo <strong className="text-foreground">{employee.name}</strong>, waktu kerja hari ini selesai. Silakan lakukan absen pulang.
                </p>
                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={handleAction}
                    className="w-full min-h-[46px] bg-emerald-600 text-white py-3 rounded-xl font-bold text-sm hover:bg-emerald-700 shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Absen Pulang Sekarang
                  </button>
                  <button
                    type="button"
                    onClick={handleDismiss}
                    className="w-full bg-muted text-muted-foreground py-2.5 rounded-xl font-semibold text-xs hover:bg-muted/80"
                  >
                    Nanti Saja
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
