import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCheckInSlot,
  applyAgentAction,
  applyUndoSnapshot,
  buildDailyBriefing,
  buildLlmPrompt,
  buildQuestionsFromNotes,
  cancelFocusTimer,
  cleanupNoiseFromTimeline,
  completeFocusTimer,
  createInitialState,
  createModelFromFilename,
  createUndoSnapshot,
  deleteTimelineEntry,
  detectConfirmationIntent,
  detectRepeatRule,
  evaluateQuizAnswer,
  executeAgentAction,
  extendFocusTimer,
  extractTimeFromText,
  findMatchingTasksInStore,
  focusMemoryItem,
  forgetMemoryItem,
  formatTime24To12,
  generateProactiveNudge,
  getProactivePriorityCopy,
  getRamPressure,
  getRelativeNudgeHint,
  getStatusLabel,
  isActivityReportWithoutReminderCue,
  isCasualGreetingOrQuestion,
  isTimelineNoise,
  parseLlmResponse,
  parseTimeLabelToHourMinute,
  processUserMessage,
  removeCheckInSlot,
  resolvePendingConfirmation,
  retrieveRelevantNotes,
  startFocusTimer,
  startNewMemoryPrompt,
  startQuizSession,
  toggleCheckInSlot,
  updateMemoryItem,
  validateMemoryEdit,
  validateQuickReply,
} from './agentEngine';
import { getPowerRecommendation } from '../services/powerGuardService';

function parseJsonBackupForTest(raw: string) {
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  return {
    tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
    goals: Array.isArray(parsed.goals) ? parsed.goals : [],
    notes: Array.isArray(parsed.notes) ? parsed.notes : [],
  };
}

  test('initial state seeds honest unloaded defaults, Kokoro presets, and minimal Agent greeting', () => {
  const state = createInitialState();
  assert.equal(state.voiceState, 'idle');
  assert.equal(state.messages.length, 1);
  assert.equal(state.tracking.activity, 'Coding');
  assert.equal(state.tracking.nextNudge, '8:30 PM');
  assert.equal(state.settings.activeModel.fileUri, undefined);
  assert.equal(state.settings.activeModel.isCatalogPreset, false);
  assert.match(state.settings.activeModel.statusLabel, /no models imported/i);
  assert.equal(state.settings.selectedVoiceId, 'af_heart');
  assert.equal(state.settings.gpuLayers, 16);
  assert.equal(state.settings.fullDuplexBargeIn, false);
});

test('casual greetings and general questions write ZERO rows to activity_logs or tasks', () => {
  const initial = createInitialState();
  const casualInputs = [
    'hi',
    'Hello!',
    'how are you',
    'can you teach me c++',
    'what is dynamic programming?',
    'explain RAII in C++',
    'Not',
    "I'm",
    'thanks',
  ];

  for (const input of casualInputs) {
    assert.equal(isCasualGreetingOrQuestion(input), true, `Expected casual: ${input}`);
    const result = processUserMessage(initial, input, '8:00 PM');
    assert.equal(result.didMutateMemory, false, `Should not mutate memory for: ${input}`);
    assert.equal(result.action, null, `Should emit no action for: ${input}`);
    assert.equal(result.nextState.spokenTimeline.length, initial.spokenTimeline.length);
    assert.equal(result.nextState.memories.length, initial.memories.length);
    assert.ok(result.agentReply.length > 0);
  }
});

test('noise filter detects short fillers and fragments and cleanup removes them', () => {
  assert.equal(isTimelineNoise('Not'), true);
  assert.equal(isTimelineNoise('Hi'), true);
  assert.equal(isTimelineNoise('Hello'), true);
  assert.equal(isTimelineNoise("I'm"), true);
  assert.equal(isTimelineNoise('ok'), true);
  assert.equal(isTimelineNoise('two words'), true);
  assert.equal(isTimelineNoise('Finished parser unit tests'), false);
  assert.equal(isTimelineNoise('Started coding project'), false);

  const initial = createInitialState();
  const noisy = {
    ...initial,
    spokenTimeline: [
      ...initial.spokenTimeline,
      { id: 'n-1', timeLabel: '8:01 PM', summary: 'Not' },
      { id: 'n-2', timeLabel: '8:02 PM', summary: 'Hello' },
    ],
  };

  const cleaned = cleanupNoiseFromTimeline(noisy);
  assert.equal(cleaned.spokenTimeline.length, initial.spokenTimeline.length);

  const deletedOne = deleteTimelineEntry(cleaned, cleaned.spokenTimeline[0].id);
  assert.equal(deletedOne.spokenTimeline.length, initial.spokenTimeline.length - 1);
});

test('explicit task, log, and reminder actions mutate state deterministically', () => {
  const initial = createInitialState();

  const added = processUserMessage(initial, 'Add OS quiz next week', '8:05 PM');
  assert.equal(added.didMutateMemory, true);
  assert.equal(added.action?.action, 'add_task');
  assert.equal(added.nextState.memories.length, initial.memories.length + 1);
  assert.equal(added.nextState.memories[0].category, 'exam');

  const logged = processUserMessage(initial, 'Log finished chapter 3 notes', '8:06 PM');
  assert.equal(logged.didMutateMemory, true);
  assert.equal(logged.action?.action, 'log_activity');
  assert.equal(logged.nextState.spokenTimeline.length, initial.spokenTimeline.length + 1);

  const reminded = processUserMessage(initial, 'Push nudge to 9:15 PM', '8:07 PM');
  assert.equal(reminded.didMutateMemory, true);
  assert.equal(reminded.action?.action, 'set_reminder');
  assert.equal(reminded.nextState.tracking.nextNudge, '9:15 PM');

  const review = processUserMessage(initial, 'Done coding, ready to review', '8:10 PM');
  assert.equal(review.didMutateMemory, true);
  assert.equal(review.nextState.tracking.activity, 'Midterm Review');
});

test('parseLlmResponse handles plain replies, valid JSON actions, and malformed/truncated JSON safely', () => {
  const plain = parseLlmResponse('In C++, start with smart pointers and RAII.<|im_end|>');
  assert.equal(plain.reply, 'In C++, start with smart pointers and RAII.');
  assert.equal(plain.action, null);
  assert.equal(plain.hadMalformedJson, undefined);

  const inline = parseLlmResponse(
    'Saved OS Quiz for next week.\n{"action":"add_task","title":"OS Quiz","category":"exam","countdown":"Next week","durationMinutes":40}'
  );
  assert.equal(inline.reply, 'Saved OS Quiz for next week.');
  assert.deepEqual(inline.action, {
    action: 'add_task',
    title: 'OS Quiz',
    category: 'exam',
    countdown: 'Next week',
    durationMinutes: 40,
  });

  const fenced = parseLlmResponse(
    'Moving your nudge to 9:15 PM.\n```json\n{"action":"set_reminder","time":"9:15 PM","message":"Study Security"}\n```'
  );
  assert.equal(fenced.reply, 'Moving your nudge to 9:15 PM.');
  assert.equal(fenced.action?.action, 'set_reminder');

  const truncated = parseLlmResponse('Sure thing, I saved that.\n{"action":"add_ta');
  assert.equal(truncated.reply, 'Sure thing, I saved that.');
  assert.equal(truncated.action, null);
  assert.equal(truncated.hadMalformedJson, true);

  const brokenFenced = parseLlmResponse('Here you go.\n```json\n{not valid json}\n```');
  assert.equal(brokenFenced.reply, 'Here you go.');
  assert.equal(brokenFenced.action, null);
  assert.equal(brokenFenced.hadMalformedJson, true);
});

test('applyAgentAction refuses noisy log_activity entries', () => {
  const initial = createInitialState();
  const afterNoise = applyAgentAction(
    initial,
    { action: 'log_activity', summary: 'Hi' },
    '8:00 PM'
  );
  assert.equal(afterNoise.spokenTimeline.length, initial.spokenTimeline.length);

  const afterReal = applyAgentAction(
    initial,
    { action: 'log_activity', summary: 'Completed lab exercise four', activity: 'Labs' },
    '8:00 PM'
  );
  assert.equal(afterReal.spokenTimeline.length, initial.spokenTimeline.length + 1);
  assert.equal(afterReal.tracking.activity, 'Labs');
});

test('buildLlmPrompt omits JSON schema for casual Q&A and guides action extraction on non-casual turns', () => {
  const state = createInitialState();

  const casualPrompt = buildLlmPrompt('can you teach me c++', state);
  assert.match(casualPrompt, /NO JSON/i);
  assert.match(casualPrompt, /Computer Security Midterm/);
  assert.doesNotMatch(casualPrompt, /"action"/);
  assert.doesNotMatch(casualPrompt, /log_activity/);
  assert.doesNotMatch(casualPrompt, /set_reminder/);
  assert.ok(casualPrompt.length < 1400, 'Casual prompt should remain compact for Qwen2.5-0.5B @ n_ctx 1024');

  const activityPrompt = buildLlmPrompt(
    'I just started studying Computer Security for 45 minutes',
    state
  );
  assert.match(activityPrompt, /log_activity/);
  assert.match(activityPrompt, /complete_task/);
  assert.doesNotMatch(activityPrompt, /short note/i);
  assert.ok(activityPrompt.length < 1400, `Action prompt should remain compact for Qwen2.5-0.5B @ n_ctx 1024 (got ${activityPrompt.length})`);

  const reminderPrompt = buildLlmPrompt('remind me to review after dinner at 8:30 PM', state);
  assert.match(reminderPrompt, /set_reminder/);
  assert.match(reminderPrompt, /"message"/);
});

test('parseLlmResponse parses log_activity and set_reminder with topic accurately', () => {
  const logReply = parseLlmResponse(
    'Nice focus session.\n{"action":"log_activity","summary":"Started studying Computer Security for 45 minutes","activity":"Computer Security"}'
  );
  assert.equal(logReply.reply, 'Nice focus session.');
  assert.deepEqual(logReply.action, {
    action: 'log_activity',
    summary: 'Started studying Computer Security for 45 minutes',
    activity: 'Computer Security',
  });
  assert.equal(logReply.hadMalformedJson, undefined);

  const reminderReply = parseLlmResponse(
    'Got it, reminder set.\n{"action":"set_reminder","time":"8:30 PM","message":"review after dinner"}',
    'remind me to review after dinner at 8:30 PM'
  );
  assert.equal(reminderReply.reply, 'Got it, reminder set.');
  assert.deepEqual(reminderReply.action, {
    action: 'set_reminder',
    time: '8:30 PM',
    message: 'review after dinner',
  });
  assert.equal(reminderReply.hadMalformedJson, undefined);

  // Coercion guard: hallucinated set_reminder on an activity report becomes log_activity
  assert.equal(
    isActivityReportWithoutReminderCue('I just started studying Computer Security for 45 minutes'),
    true
  );
  assert.equal(
    isActivityReportWithoutReminderCue('remind me to review after dinner at 8:30 PM'),
    false
  );
  const coerced = parseLlmResponse(
    'Got it. Setting a reminder for a 2-hour study session.\n{"action":"set_reminder","time":"10:00 AM","message":"study"}',
    'I just started studying Computer Security for 45 minutes'
  );
  assert.equal(coerced.action?.action, 'log_activity');
  if (coerced.action?.action === 'log_activity') {
    assert.match(coerced.action.summary, /Computer Security/i);
    assert.equal(coerced.action.activity, 'Computer Security');
  }
  assert.doesNotMatch(coerced.reply, /reminder/i);
});

test('check-in slots, RAM pressure, validation, and model import helpers work accurately', () => {
  assert.equal(formatTime24To12('09:00'), '09:00 AM');
  assert.equal(formatTime24To12('18:15'), '06:15 PM');
  assert.equal(formatTime24To12('bad'), null);
  assert.deepEqual(parseTimeLabelToHourMinute('08:30 PM'), { hour: 20, minute: 30 });

  const initial = createInitialState();
  assert.ok(addCheckInSlot(initial.settings.checkInSlots, '14:00').error);
  const added = addCheckInSlot(initial.settings.checkInSlots, '18:15');
  assert.equal(added.slots.length, 4);
  const toggled = toggleCheckInSlot(added.slots, added.slots[0].id);
  assert.equal(toggled[0].enabled, false);
  const removed = removeCheckInSlot(toggled, added.slots[2].id);
  assert.equal(removed.length, 3);

  assert.equal(getRamPressure(1.4, 4.0).level, 'optimal');
  assert.equal(getRamPressure(2.8, 4.0).level, 'elevated');
  assert.equal(getRamPressure(3.5, 4.0).level, 'tight');
  const fakeNow = new Date(2026, 11, 21, 19, 42, 0);
  assert.equal(getRelativeNudgeHint('8:30 PM', fakeNow), 'in 48m');
  assert.equal(getRelativeNudgeHint('9:15 PM', fakeNow), 'in 1h 33m');
  assert.equal(getRelativeNudgeHint('In 30 min', fakeNow), null);

  assert.equal(validateQuickReply('   ').valid, false);
  assert.equal(validateQuickReply('ok').valid, true);
  assert.equal(validateMemoryEdit('', '3d left').valid, false);

  assert.equal(extractTimeFromText('Remind me at 9:15 pm'), '9:15 PM');
  assert.equal(extractTimeFromText('Check in 25 minutes'), 'In 25 min');

  const imported = createModelFromFilename(
    'Qwen2.5-0.5B-Instruct-Q4_K_M.gguf',
    412 * 1024 * 1024,
    'file:///var/mobile/Documents/models/Qwen2.5-0.5B-Instruct-Q4_K_M.gguf'
  );
  assert.equal(imported.isCatalogPreset, false);
  assert.equal(imported.contextLength, 1024);
  assert.equal(imported.sizeMb, 412);
});

test('memory item CRUD, proactive priority, and status labels work cleanly', () => {
  const initial = createInitialState();
  const edited = updateMemoryItem(initial, 'mem-algo', {
    title: 'Algorithms PS4 (DP)',
    countdownLabel: '4d left',
  });
  const focused = focusMemoryItem(edited, 'mem-algo', '8:20 PM');
  assert.equal(focused.nextState.tracking.activeItemId, 'mem-algo');
  const afterForget = forgetMemoryItem(focused.nextState, 'mem-algo');
  assert.equal(afterForget.memories.some((m) => m.id === 'mem-algo'), false);

  assert.equal(getProactivePriorityCopy(initial).headline, 'Computer Security Midterm (in 2 days)');
  assert.equal(startNewMemoryPrompt(initial, '8:22 PM').nextState.voiceState, 'listening');
  assert.equal(generateProactiveNudge(initial, '8:30 PM').nextState.nudgeCursor, 1);

  assert.equal(getStatusLabel('idle'), 'Offline Agent · Ready');
  assert.equal(getStatusLabel('listening'), 'Offline Agent · Listening');
  assert.equal(getStatusLabel('settling'), 'Offline Agent · Settling…');
  assert.equal(getStatusLabel('speaking'), 'Offline Agent · Speaking');
  assert.equal(getStatusLabel('thinking'), 'Offline Agent · Thinking');
  assert.equal(getStatusLabel('cooldown'), 'Offline Agent · Ready Soon');
  assert.equal(getStatusLabel('paused'), 'Offline Agent · Mic Paused');
  assert.equal(getStatusLabel('ended'), 'Offline Agent · Standby');
});

test('Phase A typed tools: create_task, fuzzy complete_task, delete_task confirmation guard, set_goal, reminder cancel, query_tasks', () => {
  const initial = createInitialState();

  // 1. create_task
  const created = executeAgentAction(
    initial,
    {
      action: 'create_task',
      title: 'Computer Security Notes Review',
      category: 'task',
      countdown: '2d left',
      durationMinutes: 30,
    },
    '9:00 AM'
  );
  assert.equal(created.didMutateMemory, true);
  assert.equal(created.nextState.memories[0].title, 'Computer Security Notes Review');

  // 2. Fuzzy match & complete_task ("I already finished the security notes")
  const matches = findMatchingTasksInStore(created.nextState, 'security notes');
  assert.ok(matches.length > 0);
  assert.equal(matches[0].item.title, 'Computer Security Notes Review');
  const completed = processUserMessage(
    created.nextState,
    'I already finished the security notes',
    '9:30 AM'
  );
  assert.equal(completed.didMutateMemory, true);
  assert.equal(completed.action?.action, 'complete_task');
  assert.equal(
    completed.nextState.memories.find((m) => m.title === 'Computer Security Notes Review')?.completed,
    true
  );

  // 3. delete_task confirmation guard (never silently deletes)
  const delAttempt = processUserMessage(
    completed.nextState,
    'delete the Computer Security Midterm',
    '9:35 AM'
  );
  assert.equal(delAttempt.didMutateMemory, false);
  assert.ok(delAttempt.pendingConfirmation);
  assert.equal(delAttempt.pendingConfirmation?.kind, 'delete_task');
  assert.equal(
    delAttempt.nextState.memories.some((m) => m.title === 'Computer Security Midterm'),
    true
  );

  // Cancel keeps task and does not pollute timeline
  const beforeCancelLen = delAttempt.nextState.spokenTimeline.length;
  const cancelled = processUserMessage(delAttempt.nextState, 'cancel', '9:36 AM');
  assert.equal(cancelled.nextState.pendingConfirmation, null);
  assert.equal(cancelled.nextState.spokenTimeline.length, beforeCancelLen);
  assert.equal(
    cancelled.nextState.memories.some((m) => m.title === 'Computer Security Midterm'),
    true
  );

  // Confirm deletes task
  const delAttempt2 = processUserMessage(
    cancelled.nextState,
    'delete the Computer Security Midterm',
    '9:37 AM'
  );
  assert.equal(detectConfirmationIntent('yes, delete it'), 'confirm');
  const confirmed = processUserMessage(delAttempt2.nextState, 'yes, delete it', '9:38 AM');
  assert.equal(confirmed.didMutateMemory, true);
  assert.equal(
    confirmed.nextState.memories.some((m) => m.title === 'Computer Security Midterm'),
    false
  );

  // 4. set_goal
  const withGoal = processUserMessage(
    confirmed.nextState,
    'Set a goal to study two hours daily',
    '9:40 AM'
  );
  assert.equal(withGoal.didMutateMemory, true);
  assert.equal(withGoal.action?.action, 'set_goal');
  assert.equal(withGoal.nextState.goals.length, 1);

  // 5. set_reminder + cancel_reminder confirmation
  const withRem = processUserMessage(
    withGoal.nextState,
    'Remind me to stretch at 11:00 AM',
    '9:45 AM'
  );
  assert.equal(withRem.didMutateMemory, true);
  assert.equal(withRem.nextState.reminders.length, 1);
  assert.equal(withRem.nextState.reminders[0].timeLabel, '11:00 AM');

  const cancelRemAsk = processUserMessage(
    withRem.nextState,
    'delete the 11:00 AM reminder',
    '9:46 AM'
  );
  assert.equal(cancelRemAsk.pendingConfirmation?.kind, 'cancel_reminder');
  const cancelRemDone = resolvePendingConfirmation(cancelRemAsk.nextState, 'confirm', '9:47 AM');
  assert.equal(cancelRemDone.nextState.reminders[0].status, 'cancelled');

  // 6. query_tasks (read-only)
  const queried = processUserMessage(cancelRemDone.nextState, 'what are my tasks', '9:50 AM');
  assert.equal(queried.didMutateMemory, false);
  assert.equal(queried.action?.action, 'query_tasks');
  assert.match(queried.agentReply, /open task/i);

  // 7. JSON tool array parsing
  const arrayParsed = parseLlmResponse(
    'Done.\n[{"action":"set_goal","title":"Read daily","targetLabel":"Daily"},{"action":"set_reminder","time":"8:00 PM","message":"read"}]'
  );
  assert.equal(arrayParsed.actions.length, 2);
  assert.equal(arrayParsed.actions[0].action, 'set_goal');
  assert.equal(arrayParsed.actions[1].action, 'set_reminder');
});

test('schedule/reminder add, delete/cancel confirmation loop, and no hardcoded model presets', () => {
  const initial = createInitialState();

  // Add reminder at 11 AM
  const added = processUserMessage(initial, 'add a reminder at 11 AM', '9:00 AM');
  assert.equal(added.didMutateMemory, true);
  assert.equal(added.action?.action, 'set_reminder');
  assert.equal(added.nextState.reminders.length, 1);
  assert.equal(added.nextState.reminders[0].timeLabel, '11:00 AM');

  // Delete my 11 AM schedule -> requires confirmation
  const askDelete = processUserMessage(added.nextState, 'delete my 11 AM schedule', '9:05 AM');
  assert.equal(askDelete.didMutateMemory, false);
  assert.ok(askDelete.pendingConfirmation);
  assert.equal(askDelete.pendingConfirmation?.kind, 'cancel_reminder');

  // Spoken/typed confirmation ("yes") cancels the reminder
  const confirmed = processUserMessage(askDelete.nextState, 'yes', '9:06 AM');
  assert.equal(confirmed.didMutateMemory, true);
  assert.equal(confirmed.nextState.reminders[0].status, 'cancelled');

  // Cancel generic "that reminder" reference
  const addedAgain = processUserMessage(confirmed.nextState, 'add a schedule at 3 PM', '9:10 AM');
  assert.equal(addedAgain.nextState.reminders.filter((r) => r.status === 'scheduled').length, 1);
  const askCancelThat = processUserMessage(addedAgain.nextState, 'cancel that reminder', '9:11 AM');
  assert.equal(askCancelThat.pendingConfirmation?.kind, 'cancel_reminder');
  const confirmedThat = processUserMessage(askCancelThat.nextState, 'confirm', '9:12 AM');
  assert.equal(confirmedThat.nextState.reminders.filter((r) => r.status === 'scheduled').length, 0);
});

test('inspector corner cases: noise fragments, relative/dotted times, dedupe, move reminder, plate query, completion synthesis', () => {
  const initial = createInitialState();

  // 1. STT noise & fragments -> zero DB write
  for (const noise of ['Not', 'um', 'how', 'uhhh', '...', '  uhhh!  ']) {
    const res = processUserMessage(initial, noise, '9:00 AM');
    assert.equal(res.didMutateMemory, false, `Noise should not mutate memory: "${noise}"`);
    assert.equal(res.nextState.spokenTimeline.length, initial.spokenTimeline.length);
  }

  // 2. Time extraction corner cases
  assert.equal(extractTimeFromText('set reminder at 11 a.m.'), '11:00 AM');
  assert.equal(extractTimeFromText('call at 8:30 p.m.'), '8:30 PM');
  assert.equal(extractTimeFromText('put dentist tomorrow at 10:30'), '10:30 AM');
  assert.equal(extractTimeFromText('remind me in 20 minutes'), 'In 20 min');
  assert.equal(extractTimeFromText('remind me tomorrow morning'), '9:00 AM');

  // 3. "put dentist tomorrow at 10:30" creates reminder
  const dentist = processUserMessage(initial, 'put dentist tomorrow at 10:30', '9:05 AM');
  assert.equal(dentist.didMutateMemory, true);
  assert.equal(dentist.nextState.reminders[0].timeLabel, '10:30 AM');

  // 4. Duplicate reminder prevention
  const dup = executeAgentAction(
    dentist.nextState,
    { action: 'set_reminder', time: '10:30 AM', message: dentist.nextState.reminders[0].message },
    '9:06 AM'
  );
  assert.equal(dup.didMutateMemory, false);
  assert.equal(dup.nextState.reminders.length, dentist.nextState.reminders.length);

  // 5. Move existing reminder ("move dinner reminder to 9 PM")
  const dinner = processUserMessage(dentist.nextState, 'remind me dinner at 8:00 PM', '9:07 AM');
  const countBeforeMove = dinner.nextState.reminders.length;
  const moved = processUserMessage(dinner.nextState, 'move dinner reminder to 9 PM', '9:08 AM');
  assert.equal(moved.didMutateMemory, true);
  assert.equal(moved.nextState.reminders.length, countBeforeMove);
  assert.equal(moved.nextState.reminders[0].timeLabel, '9:00 PM');

  // 6. "what is on my plate today?" -> read-only query_tasks
  const plate = processUserMessage(moved.nextState, 'what is on my plate today?', '9:10 AM');
  assert.equal(plate.didMutateMemory, false);
  assert.equal(plate.action?.action, 'query_tasks');

  // 7. Completion synthesis when LLM replies in plain text with NO JSON
  const synth = parseLlmResponse(
    "Good to know. Let's move on to the next task.",
    'I already finished the security midterm notes'
  );
  assert.equal(synth.action?.action, 'log_activity');
  if (synth.action?.action === 'log_activity') {
    assert.match(synth.action.summary, /security midterm notes/i);
  }

  // 8. Empty pendingConfirmation resolve stays safe
  const emptyConfirm = resolvePendingConfirmation(initial, 'confirm', '9:15 AM');
  assert.equal(emptyConfirm.didMutateMemory, false);
  assert.equal(emptyConfirm.action, null);

  // 9. add_schedule alias normalizes to set_reminder
  const schedAlias = parseLlmResponse(
    "Sure, I'll add the schedule at 3 PM.\n{\"action\":\"add_schedule\",\"time\":\"3:00 PM\"}",
    'add a schedule at 3 PM'
  );
  assert.deepEqual(schedAlias.action, {
    action: 'set_reminder',
    time: '3:00 PM',
    message: undefined,
  });
});

test('Track 1-3 upgrades: undo, recurring/snooze, briefing, notes/RAG, quiz mode, focus timer, power guard', () => {
  const initial = createInitialState();

  // 1. Undo snapshot stack
  const snap = createUndoSnapshot(initial, 'Delete test');
  const afterDelete = forgetMemoryItem(initial, initial.memories[0].id);
  assert.equal(afterDelete.memories.length, initial.memories.length - 1);
  const restored = applyUndoSnapshot(afterDelete, snap);
  assert.equal(restored.memories.length, initial.memories.length);

  // 2. Recurring reminder rule detection & smart snooze
  assert.equal(detectRepeatRule('remind me daily at 9 AM'), 'daily');
  assert.equal(detectRepeatRule('remind me on weekdays at 8 AM'), 'weekdays');
  assert.equal(detectRepeatRule('standup weekly at 10 AM'), 'weekly');
  const snoozed = processUserMessage(initial, 'snooze 15 min', '9:00 AM');
  assert.equal(snoozed.didMutateMemory, true);
  assert.equal(snoozed.nextState.reminders[0].timeLabel, 'In 15 min');

  // 3. Spoken Daily Briefing (deterministic, zero LLM latency)
  const briefing = buildDailyBriefing(snoozed.nextState);
  assert.match(briefing, /Top focus:/i);
  assert.match(briefing, /Computer Security Midterm/i);

  // 4. Task notes & Local RAG retrieval into buildLlmPrompt
  const withNote = processUserMessage(
    snoozed.nextState,
    'add note to security midterm: focus on Kerberos tickets',
    '9:05 AM'
  );
  assert.equal(withNote.didMutateMemory, true);
  assert.equal(withNote.nextState.notes.length, 1);
  const ragMatches = retrieveRelevantNotes('Kerberos', withNote.nextState.notes, 2);
  assert.equal(ragMatches.length, 1);
  const ragPrompt = buildLlmPrompt('explain Kerberos tickets', withNote.nextState);
  assert.match(ragPrompt, /Kerberos/i);

  // 5. Active Recall / Flashcard Quiz Mode + weak-topic follow-up reminder
  const quizStart = startQuizSession(withNote.nextState, 'Computer Security');
  assert.ok(quizStart.nextState.activeQuiz);
  const q1 = evaluateQuizAnswer(quizStart.nextState, 'I do not remember', '9:10 AM');
  assert.ok(q1.nextState.activeQuiz);
  const q2 = evaluateQuizAnswer(q1.nextState, 'kdc service ticket authenticates', '9:11 AM');
  assert.equal(q2.nextState.activeQuiz, null);
  assert.ok(q2.scheduledReminder);
  assert.match(q2.reply, /1\/2/);

  // 6. Voice Focus Timer / Pomodoro
  const started = startFocusTimer(q2.nextState, 'Security Midterm Review', 45);
  assert.equal(started.nextState.focusTimer?.active, true);
  const finished = completeFocusTimer(started.nextState, '9:55 AM');
  assert.equal(finished.focusTimer, null);
  assert.ok(
    finished.spokenTimeline.some((e) => /Finished 45m focus block/i.test(e.summary))
  );

  // 7. Low-Power / Thermal Guard recommendation
  assert.equal(getPowerRecommendation(true).recommendedGpuLayers, 0);
  assert.equal(getPowerRecommendation(false).recommendedGpuLayers, 16);
});

test('Highest-value updates: dynamic note quiz, voice timer controls, backup JSON round-trip', () => {
  const initial = createInitialState();

  // 1. Direct voice timer routing ("start a 45 minute timer")
  const timerRes = processUserMessage(initial, 'start a 45 minute timer for OS review', '10:00 AM');
  assert.ok(timerRes.nextState.focusTimer?.active);
  assert.equal(timerRes.nextState.focusTimer?.durationMinutes, 45);
  const extended = extendFocusTimer(timerRes.nextState, 5);
  assert.equal(extended.focusTimer?.durationMinutes, 50);
  const cancelled = cancelFocusTimer(extended);
  assert.equal(cancelled.focusTimer, null);

  // 2. Dynamic quiz generation from user SQLite notes
  const withNotes = processUserMessage(
    initial,
    'add note to Security Midterm: Kerberos uses TGT issued by KDC',
    '10:05 AM'
  );
  const noteQs = buildQuestionsFromNotes(withNotes.nextState.notes, 'Security Midterm');
  assert.equal(noteQs.length, 1);
  assert.equal(noteQs[0].fromNote, true);
  assert.match(noteQs[0].question, /Security Midterm/i);

  const dynamicQuiz = startQuizSession(withNotes.nextState, 'Security Midterm');
  assert.equal(dynamicQuiz.nextState.activeQuiz?.questions?.[0].fromNote, true);
  const answerCorrect = evaluateQuizAnswer(
    dynamicQuiz.nextState,
    'Kerberos uses TGT and KDC',
    '10:06 AM'
  );
  assert.equal(answerCorrect.nextState.activeQuiz?.score, 1);

  // 3. JSON backup round-trip structure check
  const exported = JSON.stringify({
    tasks: withNotes.nextState.memories,
    goals: withNotes.nextState.goals,
    notes: withNotes.nextState.notes,
  });
  const parsed = parseJsonBackupForTest(exported);
  assert.equal(parsed.tasks.length, withNotes.nextState.memories.length);
  assert.equal(parsed.notes.length, 1);
});
