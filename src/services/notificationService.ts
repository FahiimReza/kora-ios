import * as Notifications from 'expo-notifications';
import {
  parseTimeLabelToHourMinute,
  type CheckInSlot,
} from '../engine/agentEngine';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function requestNotificationPermissions(): Promise<boolean> {
  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted;
  } catch {
    return false;
  }
}

/**
 * Cancels previously scheduled Kora notifications and reschedules daily
 * check-in nudges based on the user's enabled Engine schedule slots.
 */
export async function syncDailyCheckInNotifications(
  enabled: boolean,
  slots: CheckInSlot[],
  topExamTitle?: string
): Promise<void> {
  try {
    const existing = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of existing) {
      if (item.content.data?.kind === 'daily_checkin') {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }

    if (!enabled) return;

    const hasPermission = await requestNotificationPermissions();
    if (!hasPermission) return;

    for (const slot of slots) {
      if (!slot.enabled) continue;
      const parsed = parseTimeLabelToHourMinute(slot.timeLabel);
      if (!parsed) continue;

      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Kora Check-In',
          body: topExamTitle
            ? `Quick check-in: how is progress on ${topExamTitle}?`
            : "Quick check-in: what are you working on right now?",
          data: { kind: 'daily_checkin', slotId: slot.id },
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: parsed.hour,
          minute: parsed.minute,
        },
      });
    }
  } catch (err) {
    console.warn('[Notifications] Failed to sync daily check-ins:', err);
  }
}

/**
 * Schedules a one-off local notification for voice-requested reminders
 * (e.g. "In 25 min" or "9:15 PM") and returns the notification identifier.
 * Gracefully returns null if permissions are denied so the voice loop never crashes.
 */
export async function scheduleReminderNotification(
  timeLabel: string,
  message?: string,
  reminderId?: string
): Promise<string | null> {
  try {
    const hasPermission = await requestNotificationPermissions();
    if (!hasPermission) return null;

    const body = message || `Time for your scheduled Kora nudge (${timeLabel}).`;

    // Relative minutes: e.g. "In 25 min"
    const relMatch = timeLabel.match(/^in\s+(\d{1,3})\s*min/i);
    if (relMatch) {
      const minutes = Math.max(1, Number(relMatch[1]));
      return await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Kora Reminder',
          body,
          data: { kind: 'voice_reminder', reminderId },
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: minutes * 60,
        },
      });
    }

    // Clock time: e.g. "9:15 PM"
    const parsed = parseTimeLabelToHourMinute(timeLabel);
    if (!parsed) return null;

    const now = new Date();
    const target = new Date();
    target.setHours(parsed.hour, parsed.minute, 0, 0);
    if (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 1);
    }

    return await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Kora Reminder',
        body,
        data: { kind: 'voice_reminder', reminderId },
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: target,
      },
    });
  } catch (err) {
    console.warn('[Notifications] Failed to schedule reminder:', err);
    return null;
  }
}

export async function cancelScheduledNotification(
  notificationId?: string | null
): Promise<void> {
  if (!notificationId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch (err) {
    console.warn('[Notifications] Failed to cancel reminder notification:', err);
  }
}

export async function scheduleOneOffReminder(
  timeLabel: string,
  message?: string
): Promise<string | null> {
  return scheduleReminderNotification(timeLabel, message);
}
