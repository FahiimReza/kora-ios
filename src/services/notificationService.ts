import * as Notifications from 'expo-notifications';
import {
  parseTimeLabelToHourMinute,
  type CheckInSlot,
  type RepeatRule,
} from '../engine/agentEngine';

export const REMINDER_CATEGORY_ID = 'kora_reminder_actions';
export const ACTION_SNOOZE_15 = 'snooze_15m';
export const ACTION_MARK_DONE = 'mark_done';

export async function registerNotificationCategories(): Promise<void> {
  try {
    await Notifications.setNotificationCategoryAsync(REMINDER_CATEGORY_ID, [
      {
        identifier: ACTION_SNOOZE_15,
        buttonTitle: 'Snooze 15m',
        options: { opensAppToForeground: false },
      },
      {
        identifier: ACTION_MARK_DONE,
        buttonTitle: 'Mark Done',
        options: { opensAppToForeground: true },
      },
    ]);
  } catch (err) {
    console.warn('[Notifications] Failed to register categories:', err);
  }
}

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
  reminderId?: string,
  repeatRule: RepeatRule = 'none'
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
          data: { kind: 'voice_reminder', reminderId, repeatRule },
          categoryIdentifier: REMINDER_CATEGORY_ID,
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

    if (repeatRule === 'daily') {
      return await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Kora Daily Reminder',
          body,
          data: { kind: 'voice_reminder', reminderId, repeatRule },
          categoryIdentifier: REMINDER_CATEGORY_ID,
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: parsed.hour,
          minute: parsed.minute,
        },
      });
    }

    if (repeatRule === 'weekdays') {
      // Expo WEEKLY weekday: 1 = Sunday, 2 = Monday ... 6 = Friday, 7 = Saturday
      let firstId: string | null = null;
      for (const weekday of [2, 3, 4, 5, 6]) {
        const id = await Notifications.scheduleNotificationAsync({
          content: {
            title: 'Kora Weekday Reminder',
            body,
            data: { kind: 'voice_reminder', reminderId, repeatRule, weekday },
            categoryIdentifier: REMINDER_CATEGORY_ID,
            sound: true,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday,
            hour: parsed.hour,
            minute: parsed.minute,
          },
        });
        if (!firstId) firstId = id;
      }
      return firstId;
    }

    if (repeatRule === 'weekly') {
      return await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Kora Weekly Reminder',
          body,
          data: { kind: 'voice_reminder', reminderId, repeatRule },
          categoryIdentifier: REMINDER_CATEGORY_ID,
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: new Date().getDay() + 1,
          hour: parsed.hour,
          minute: parsed.minute,
        },
      });
    }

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
        data: { kind: 'voice_reminder', reminderId, repeatRule },
        categoryIdentifier: REMINDER_CATEGORY_ID,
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

export async function scheduleSnoozeNotification(
  message: string,
  reminderId?: string,
  minutes = 15
): Promise<string | null> {
  return scheduleReminderNotification(`In ${minutes} min`, message, reminderId, 'none');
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
