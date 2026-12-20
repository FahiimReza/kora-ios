import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCheckInSlot,
  applyAgentAction,
  buildLlmPrompt,
  createInitialState,
  createModelFromFilename,
  extractTimeFromText,
  focusMemoryItem,
  forgetMemoryItem,
  formatTime24To12,
  generateProactiveNudge,
  getProactivePriorityCopy,
  getRamPressure,
  getRelativeNudgeHint,
  getStatusLabel,
  parseLlmResponse,
  parseTimeLabelToHourMinute,
  processUserMessage,
  removeCheckInSlot,
  startNewMemoryPrompt,
  toggleCheckInSlot,
  updateMemoryItem,
  validateMemoryEdit,
  validateQuickReply,
} from './agentEngine';

test('initial state seeds requested midterm conversation, spoken timeline, deadlines, and Agent Brain defaults', () => {
  const state = createInitialState();
  assert.equal(state.messages.length, 3);
  assert.match(state.messages[0].text, /midterm in 2 days/i);
  assert.equal(state.tracking.activity, 'Coding');
  assert.equal(state.tracking.nextNudge, '8:30 PM');

  assert.equal(state.memories[0].title, 'Computer Security Midterm');
  assert.equal(state.memories[0].countdownLabel, '2d left');
  assert.equal(state.memories[0].heardAtLabel, 'Heard at 7:42 PM');
  assert.equal(state.memories[1].countdownLabel, '3d left');
  assert.equal(state.memories[2].countdownLabel, 'Next week');

  assert.equal(state.spokenTimeline.length, 3);
  assert.equal(state.spokenTimeline[0].timeLabel, '10:00 AM');
  assert.equal(state.spokenTimeline[0].summary, 'Started coding project');

  assert.equal(state.settings.activeModel.name, 'Qwen2.5-0.5B-Instruct (Q4_K_M)');
  assert.equal(state.settings.activeModel.sizeMb, 412);
  assert.equal(state.settings.activeModel.ramUsedGb, 1.4);
  assert.equal(state.settings.activeModel.ramTotalGb, 4.0);
  assert.equal(state.settings.selectedVoiceId, 'samantha');
  assert.equal(state.settings.continuousHandsFree, true);
  assert.equal(state.settings.fullDuplexBargeIn, true);
  assert.equal(state.settings.proactiveNudges, true);
  assert.equal(state.settings.checkInSlots.length, 3);
});

test('formatTime24To12, check-in slot CRUD, RAM pressure levels, relative hints, and GGUF import work accurately', () => {
  assert.equal(formatTime24To12('09:00'), '09:00 AM');
  assert.equal(formatTime24To12('18:15'), '06:15 PM');
  assert.equal(formatTime24To12('bad'), null);
  assert.deepEqual(parseTimeLabelToHourMinute('08:30 PM'), { hour: 20, minute: 30 });
  assert.deepEqual(parseTimeLabelToHourMinute('09:00 AM'), { hour: 9, minute: 0 });

  const initial = createInitialState();
  const duplicate = addCheckInSlot(initial.settings.checkInSlots, '14:00');
  assert.ok(duplicate.error);
  assert.equal(duplicate.slots.length, 3);

  const added = addCheckInSlot(initial.settings.checkInSlots, '18:15');
  assert.equal(added.error, undefined);
  assert.equal(added.slots.length, 4);
  assert.equal(added.slots[2].timeLabel, '06:15 PM');
  assert.equal(added.slots[2].isCustom, true);

  const toggled = toggleCheckInSlot(added.slots, added.slots[0].id);
  assert.equal(toggled[0].enabled, false);

  const removed = removeCheckInSlot(toggled, added.slots[2].id);
  assert.equal(removed.length, 3);

  assert.equal(getRamPressure(1.4, 4.0).level, 'optimal');
  assert.equal(getRamPressure(2.8, 4.0).level, 'elevated');
  assert.equal(getRamPressure(3.5, 4.0).level, 'tight');

  assert.equal(getRelativeNudgeHint('8:30 PM'), 'in 48m');
  assert.equal(getRelativeNudgeHint('In 30 min'), null);

  const imported = createModelFromFilename(
    'Gemma-3-1B-Q4_K_M.gguf',
    640 * 1024 * 1024,
    'file:///var/mobile/Documents/models/Gemma-3-1B-Q4_K_M.gguf'
  );
  assert.equal(imported.name, 'Gemma-3-1B (Q4_K_M)');
  assert.equal(imported.sizeMb, 640);
  assert.equal(imported.ramTotalGb, 4.0);
  assert.equal(imported.contextLength, 1024);
  assert.ok(imported.fileUri?.endsWith('.gguf'));
});

test('validateQuickReply and validateMemoryEdit reject empty or invalid input', () => {
  assert.equal(validateQuickReply('   ').valid, false);
  assert.equal(validateQuickReply('Done coding').valid, true);
  assert.equal(validateQuickReply('x'.repeat(241)).valid, false);

  assert.equal(validateMemoryEdit('', '3d left').valid, false);
  assert.equal(validateMemoryEdit('Security Midterm', '   ').valid, false);
  assert.equal(validateMemoryEdit('Security Midterm', '2d left').valid, true);
});

test('extractTimeFromText parses explicit clock times and relative phrases', () => {
  assert.equal(extractTimeFromText('Remind me at 9:15 pm'), '9:15 PM');
  assert.equal(extractTimeFromText('Push to 9pm'), '9:00 PM');
  assert.equal(extractTimeFromText('Check in 25 minutes'), 'In 25 min');
  assert.equal(extractTimeFromText('Remind me after dinner'), '8:30 PM');
  assert.equal(extractTimeFromText('No time mentioned here'), null);
});

test('buildLlmPrompt injects SQLite context concisely for n_ctx 1024', () => {
  const state = createInitialState();
  const prompt = buildLlmPrompt('What should I study next?', state);
  assert.match(prompt, /Computer Security Midterm/);
  assert.match(prompt, /Started coding project/);
  assert.match(prompt, /Tracking: Coding/);
  assert.match(prompt, /What should I study next\?/);
  assert.ok(prompt.length < 1800, 'Prompt should stay compact for n_ctx 1024');
});

test('parseLlmResponse separates spoken reply and optional JSON action cleanly', () => {
  const plain = parseLlmResponse('Got it, focus on crypto for 30 minutes.<|im_end|>');
  assert.equal(plain.reply, 'Got it, focus on crypto for 30 minutes.');
  assert.equal(plain.action, null);

  const inline = parseLlmResponse(
    'Saved your OS quiz for next week.\n{"action":"add_task","title":"OS Quiz","category":"exam","countdown":"Next week","durationMinutes":40}'
  );
  assert.equal(inline.reply, 'Saved your OS quiz for next week.');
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
  assert.deepEqual(fenced.action, {
    action: 'set_reminder',
    time: '9:15 PM',
    message: 'Study Security',
  });
});

test('applyAgentAction mutates state deterministically for log_activity, add_task, and set_reminder', () => {
  const initial = createInitialState();

  const logged = applyAgentAction(
    initial,
    { action: 'log_activity', summary: 'Finished parser tests', activity: 'Testing' },
    '8:05 PM'
  );
  assert.equal(logged.tracking.activity, 'Testing');
  assert.equal(logged.spokenTimeline.at(-1)?.summary, 'Finished parser tests');

  const added = applyAgentAction(
    logged,
    { action: 'add_task', title: 'Networks Lab', category: 'task', countdown: '2d left', durationMinutes: 50 },
    '8:06 PM'
  );
  assert.equal(added.memories[0].title, 'Networks Lab');
  assert.equal(added.memories[0].durationMinutes, 50);

  const reminded = applyAgentAction(
    added,
    { action: 'set_reminder', time: '9:15 PM', message: 'Start Networks Lab' },
    '8:07 PM'
  );
  assert.equal(reminded.tracking.nextNudge, '9:15 PM');
  assert.match(reminded.spokenTimeline.at(-1)?.summary ?? '', /9:15 PM/);
});

test('processUserMessage transitions coding to midterm review and logs spoken timeline', () => {
  const initial = createInitialState();
  const { nextState, agentReply, action } = processUserMessage(
    initial,
    'Done coding, ready to review',
    '8:10 PM'
  );

  assert.equal(nextState.voiceState, 'speaking');
  assert.equal(nextState.messages.length, 5);
  assert.equal(nextState.tracking.activity, 'Midterm Review');
  assert.equal(nextState.tracking.nextNudge, '9:15 PM');
  assert.equal(action?.action, 'log_activity');
  assert.match(agentReply, /45-minute/i);
  assert.equal(nextState.spokenTimeline.length, initial.spokenTimeline.length + 1);
  assert.equal(nextState.spokenTimeline.at(-1)?.timeLabel, '8:10 PM');
});

test('processUserMessage reschedules next nudge time cleanly', () => {
  const initial = createInitialState();
  const { nextState, agentReply, action } = processUserMessage(
    initial,
    'Push nudge to 9:15 PM',
    '8:00 PM'
  );

  assert.equal(nextState.tracking.activity, 'Coding');
  assert.equal(nextState.tracking.nextNudge, '9:15 PM');
  assert.equal(action?.action, 'set_reminder');
  assert.match(agentReply, /9:15 PM/);
  assert.match(nextState.spokenTimeline.at(-1)?.summary ?? '', /9:15 PM/);
});

test('processUserMessage adds new exam memory with countdown badge and timeline log', () => {
  const initial = createInitialState();
  const { nextState, agentReply, action } = processUserMessage(
    initial,
    'Add OS quiz next week',
    '8:05 PM'
  );

  assert.equal(nextState.memories.length, initial.memories.length + 1);
  assert.equal(nextState.memories[0].category, 'exam');
  assert.equal(nextState.memories[0].countdownLabel, 'Next week');
  assert.equal(action?.action, 'add_task');
  assert.match(agentReply, /Saved/i);
  assert.match(nextState.spokenTimeline.at(-1)?.summary ?? '', /OS quiz/i);
});

test('updateMemoryItem, focusMemoryItem, and forgetMemoryItem update memory state safely', () => {
  const initial = createInitialState();
  const edited = updateMemoryItem(initial, 'mem-algo', {
    title: 'Algorithms PS4 (DP)',
    countdownLabel: '4d left',
  });
  const updatedItem = edited.memories.find((m) => m.id === 'mem-algo');
  assert.equal(updatedItem?.title, 'Algorithms PS4 (DP)');
  assert.equal(updatedItem?.countdownLabel, '4d left');

  const focused = focusMemoryItem(edited, 'mem-algo', '8:20 PM');
  assert.equal(focused.nextState.tracking.activeItemId, 'mem-algo');
  assert.match(focused.agentReply, /Algorithms PS4/);

  const afterForget = forgetMemoryItem(focused.nextState, 'mem-algo');
  assert.equal(afterForget.memories.some((m) => m.id === 'mem-algo'), false);
  assert.notEqual(afterForget.tracking.activeItemId, 'mem-algo');
});

test('proactive priority summary, new memory prompt, and status labels work cleanly', () => {
  const initial = createInitialState();
  const priority = getProactivePriorityCopy(initial);
  assert.equal(priority.headline, 'Computer Security Midterm (in 2 days)');
  assert.equal(priority.body, 'You planned to study tonight at 8:30 PM.');

  const capture = startNewMemoryPrompt(initial, '8:22 PM');
  assert.equal(capture.nextState.voiceState, 'listening');
  assert.match(capture.agentReply, /remember/i);

  const nudge = generateProactiveNudge(initial, '8:30 PM');
  assert.equal(nudge.nextState.nudgeCursor, 1);

  assert.equal(getStatusLabel('listening'), 'Offline Agent · Listening');
  assert.equal(getStatusLabel('speaking'), 'Offline Agent · Speaking');
  assert.equal(getStatusLabel('paused'), 'Offline Agent · Mic Paused');
  assert.equal(getStatusLabel('ended'), 'Offline Agent · Standby');
});
