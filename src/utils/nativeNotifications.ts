import { Capacitor } from "@capacitor/core";
import { LocalNotifications, LocalNotificationSchema } from "@capacitor/local-notifications";

// New channel ID because Android locks channel sound settings permanently once created
const OLD_CHANNEL_ID = "fast-absen-reminders";
const CHANNEL_ID = "fast-absen-alarm-v2";
const ALARM_SOUND = "absen_alarm.wav";

const CHECK_IN_IDS = [102, 103, 104, 105, 106, 107]; // Mon (2) - Sat (7)
const CHECK_OUT_IDS = [112, 113, 114, 115, 116, 117]; // Mon-Fri 17:00, Sat 12:00
const ALL_REMINDER_IDS = [...CHECK_IN_IDS, ...CHECK_OUT_IDS];
const TEST_NOTIF_ID = 999;

export function isCapacitorNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function getNativeNotificationPermission(): Promise<"granted" | "denied" | "prompt"> {
  if (!isCapacitorNative()) return "denied";
  try {
    const status = await LocalNotifications.checkPermissions();
    if (status.display === "granted") return "granted";
    if (status.display === "denied") return "denied";
    return "prompt";
  } catch {
    return "denied";
  }
}

export async function requestNativeNotificationPermission(): Promise<boolean> {
  if (!isCapacitorNative()) return false;
  try {
    const res = await LocalNotifications.requestPermissions();
    return res.display === "granted";
  } catch (e) {
    console.warn("[NativeNotifications] Permission request error:", e);
    return false;
  }
}

async function ensureAndroidChannel() {
  if (Capacitor.getPlatform() !== "android") return;
  try {
    // Clean up old silent channel so user doesn't see duplicate channels in Settings
    await LocalNotifications.deleteChannel({ id: OLD_CHANNEL_ID }).catch(() => {});

    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: "Pengingat Absensi (Suara)",
      description: "Alarm suara & notifikasi jadwal absen masuk dan pulang FAST ABSEN",
      importance: 5, // MAX importance: popup heads-up + sound + vibration
      visibility: 1, // PUBLIC on lock screen
      sound: ALARM_SOUND,
      vibration: true,
      lights: true,
      lightColor: "#0F766E",
    });
  } catch (e) {
    console.warn("[NativeNotifications] Channel setup warning:", e);
  }
}

export async function cancelAttendanceReminders(): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    await LocalNotifications.cancel({
      notifications: ALL_REMINDER_IDS.map((id) => ({ id })),
    });
  } catch (e) {
    console.warn("[NativeNotifications] Cancel warning:", e);
  }
}

/**
 * Schedules repeating weekly native Android alarms directly on the device:
 * - Mon–Sat 08:30 WIB: Absen Masuk
 * - Mon–Fri 17:00 WIB: Absen Pulang
 * - Sat     12:00 WIB: Absen Pulang (Sabtu)
 * Uses bundled res/raw/absen_alarm.wav so sound plays reliably on every Android phone.
 */
export async function scheduleAttendanceReminders(
  employeeName: string,
  isFieldWorker = false
): Promise<boolean> {
  if (!isCapacitorNative()) return false;

  try {
    const perm = await getNativeNotificationPermission();
    if (perm !== "granted") return false;

    await ensureAndroidChannel();
    await cancelAttendanceReminders();

    if (isFieldWorker) {
      return true;
    }

    const notifications: LocalNotificationSchema[] = [];

    // Check-in reminders: Monday (2) through Saturday (7) at 08:30
    for (let weekday = 2; weekday <= 7; weekday++) {
      notifications.push({
        id: 100 + weekday,
        title: "⏰ Waktunya Absen Masuk!",
        body: `Halo ${employeeName}, sudah jam 08:30 WIB. Segera lakukan absen masuk sebelum 09:00 WIB.`,
        channelId: CHANNEL_ID,
        sound: ALARM_SOUND,
        schedule: {
          on: { weekday, hour: 8, minute: 30 },
          allowWhileIdle: true,
        },
        smallIcon: "ic_launcher",
        iconColor: "#0F766E",
      });
    }

    // Check-out reminders: Monday (2) through Friday (6) at 17:00
    for (let weekday = 2; weekday <= 6; weekday++) {
      notifications.push({
        id: 110 + weekday,
        title: "🔔 Waktunya Absen Pulang!",
        body: `Halo ${employeeName}, sudah jam 17:00 WIB. Jam kerja hari ini selesai, silakan absen pulang.`,
        channelId: CHANNEL_ID,
        sound: ALARM_SOUND,
        schedule: {
          on: { weekday, hour: 17, minute: 0 },
          allowWhileIdle: true,
        },
        smallIcon: "ic_launcher",
        iconColor: "#0F766E",
      });
    }

    // Saturday check-out reminder: Saturday (7) at 12:00
    notifications.push({
      id: 117,
      title: "🔔 Waktunya Absen Pulang (Sabtu)!",
      body: `Halo ${employeeName}, sudah jam 12:00 WIB. Silakan lakukan absen pulang hari ini.`,
      channelId: CHANNEL_ID,
      sound: ALARM_SOUND,
      schedule: {
        on: { weekday: 7, hour: 12, minute: 0 },
        allowWhileIdle: true,
      },
      smallIcon: "ic_launcher",
      iconColor: "#0F766E",
    });

    await LocalNotifications.schedule({ notifications });
    return true;
  } catch (e) {
    console.warn("[NativeNotifications] Schedule failed:", e);
    return false;
  }
}

/**
 * Schedules a one-shot native test notification 5 seconds from now so users can
 * lock their screen / close the APK and confirm both popup + sound work.
 */
export async function sendTestNativeNotification(
  employeeName: string,
  delaySeconds = 5
): Promise<boolean> {
  if (!isCapacitorNative()) return false;

  try {
    const perm = await getNativeNotificationPermission();
    if (perm !== "granted") {
      const granted = await requestNativeNotificationPermission();
      if (!granted) return false;
    }

    await ensureAndroidChannel();
    await LocalNotifications.cancel({ notifications: [{ id: TEST_NOTIF_ID }] }).catch(() => {});

    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_NOTIF_ID,
          title: "✅ Tes Notif APK FAST ABSEN Berhasil!",
          body: `Mantap ${employeeName}! Notif absen masuk (08:30) & pulang (17:00) sekarang lengkap dengan suara.`,
          channelId: CHANNEL_ID,
          sound: ALARM_SOUND,
          schedule: {
            at: new Date(Date.now() + delaySeconds * 1000),
            allowWhileIdle: true,
          },
          smallIcon: "ic_launcher",
          iconColor: "#0F766E",
        },
      ],
    });
    return true;
  } catch (e) {
    console.warn("[NativeNotifications] Test schedule failed:", e);
    return false;
  }
}
