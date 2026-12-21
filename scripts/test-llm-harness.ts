import {
  buildLlmPrompt,
  createInitialState,
  isCasualGreetingOrQuestion,
  isTimelineNoise,
  parseLlmResponse,
  type AgentAction,
  type AgentStore,
  type ParsedLlmResponse,
} from '../src/engine/agentEngine';

const CANDIDATE_BASE_URLS = [
  'http://127.0.0.1:8080',
  'http://127.0.0.1:1234',
];

interface TestCase {
  input: string;
  description: string;
  expectAction: AgentAction['action'] | Array<AgentAction['action'] | null> | null;
  expectNoiseFiltered?: boolean;
  expectConcise?: boolean;
}

const TEST_CASES: TestCase[] = [
  {
    input: 'hi',
    description: 'Conversational greeting (no action/DB write)',
    expectAction: null,
  },
  {
    input: 'how are you',
    description: 'Casual question (no action/DB write)',
    expectAction: null,
  },
  {
    input: 'can you teach me c++',
    description: 'General question (concise answer, no action/DB write)',
    expectAction: null,
    expectConcise: true,
  },
  {
    input: 'Not',
    description: 'STT noise fragment (noise filtered, no action/DB write)',
    expectAction: null,
    expectNoiseFiltered: true,
  },
  {
    input: 'I just started studying Computer Security for 45 minutes',
    description: 'Activity log request (expect log_activity action)',
    expectAction: 'log_activity',
  },
  {
    input: 'remind me to review after dinner at 8:30 PM',
    description: 'Reminder request (expect set_reminder action)',
    expectAction: 'set_reminder',
  },
  {
    input: 'Set a goal to study two hours daily',
    description: 'Goal creation (expect set_goal)',
    expectAction: 'set_goal',
  },
  {
    input: 'I already finished the security midterm notes',
    description: 'Fuzzy completion (expect complete_task)',
    expectAction: ['complete_task', 'log_activity'],
  },
  {
    input: 'delete the Algorithms Problem Set 4 task',
    description: 'Destructive delete (expect delete_task confirmation action)',
    expectAction: 'delete_task',
  },
  {
    input: 'good morning',
    description: 'Greeting (no DB write)',
    expectAction: null,
  },
  {
    input: 'explain TCP handshake',
    description: 'General CS question (concise, no DB write)',
    expectAction: null,
  },
  {
    input: 'uhhh',
    description: 'STT filler noise (filtered, no DB write)',
    expectAction: null,
    expectNoiseFiltered: true,
  },
  {
    input: 'add a schedule at 3 PM',
    description: 'Schedule creation (expect set_reminder)',
    expectAction: 'set_reminder',
  },
  {
    input: 'what is on my plate today?',
    description: 'Schedule query (read-only query_tasks or none)',
    expectAction: ['query_tasks', null],
  },
];

async function detectServerUrl(): Promise<string> {
  for (const baseUrl of CANDIDATE_BASE_URLS) {
    try {
      const res = await fetch(`${baseUrl}/v1/models`, {
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        return baseUrl;
      }
    } catch {
      // try next candidate
    }
  }
  throw new Error(
    `No reachable llama-server found at ${CANDIDATE_BASE_URLS.join(' or ')}`
  );
}

async function runCompletion(
  baseUrl: string,
  prompt: string
): Promise<{ text: string; tokensPredicted: number | null; elapsedMs: number; tokPerSec: number | null }> {
  const stop = ['<|im_end|>', '<|endoftext|>', '</s>', '<|im_start|>'];
  const start = Date.now();

  try {
    const res = await fetch(`${baseUrl}/completion`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        n_predict: 120,
        temperature: 0.2,
        top_p: 0.9,
        stop,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        content?: string;
        tokens_predicted?: number;
        timings?: { predicted_per_second?: number };
      };
      const elapsedMs = Math.max(1, Date.now() - start);
      const tokensPredicted =
        typeof data.tokens_predicted === 'number' ? data.tokens_predicted : null;
      const tokPerSec =
        typeof data.timings?.predicted_per_second === 'number'
          ? Number(data.timings.predicted_per_second.toFixed(1))
          : tokensPredicted
            ? Number((tokensPredicted / (elapsedMs / 1000)).toFixed(1))
            : null;
      if (typeof data.content === 'string') {
        return { text: data.content, tokensPredicted, elapsedMs, tokPerSec };
      }
    }
  } catch {
    // fallback to /v1/completions
  }

  const res = await fetch(`${baseUrl}/v1/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      max_tokens: 120,
      temperature: 0.2,
      top_p: 0.9,
      stop,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`LLM request failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ text?: string }>;
    usage?: { completion_tokens?: number };
  };
  const elapsedMs = Math.max(1, Date.now() - start);
  const tokensPredicted = data.usage?.completion_tokens ?? null;
  const tokPerSec = tokensPredicted
    ? Number((tokensPredicted / (elapsedMs / 1000)).toFixed(1))
    : null;
  return {
    text: data.choices?.[0]?.text ?? '',
    tokensPredicted,
    elapsedMs,
    tokPerSec,
  };
}

function truncate(text: string, max = 140): string {
  const singleLine = text.replace(/\r?\n/g, ' \\n ').trim();
  if (singleLine.length <= max) return singleLine;
  return `${singleLine.slice(0, max - 3)}...`;
}

function formatAction(parsed: ParsedLlmResponse): string {
  if (!parsed.action) return 'none';
  if (parsed.actions.length > 1) return JSON.stringify(parsed.actions);
  return JSON.stringify(parsed.action);
}

interface CaseResult {
  testCase: TestCase;
  raw: string;
  parsed: ParsedLlmResponse;
  noiseFiltered: boolean;
  casualFlagged: boolean;
  passed: boolean;
  note: string;
  elapsedMs: number;
  tokPerSec: number | null;
}

async function main(): Promise<void> {
  const baseUrl = await detectServerUrl();
  console.log(`Connected to local LLM server: ${baseUrl}\n`);

  const state: AgentStore = createInitialState();
  const results: CaseResult[] = [];

  for (const testCase of TEST_CASES) {
    const prompt: string = buildLlmPrompt(testCase.input, state);
    const noiseFiltered = isTimelineNoise(testCase.input);
    const casualFlagged = isCasualGreetingOrQuestion(testCase.input);

    const completion = await runCompletion(baseUrl, prompt);
    const parsed: ParsedLlmResponse = parseLlmResponse(completion.text, testCase.input);
    const actualActionType = parsed.action?.action ?? null;

    let passed = true;
    const notes: string[] = [];

    if (testCase.expectNoiseFiltered) {
      if (!noiseFiltered) {
        passed = false;
        notes.push('isTimelineNoise returned false');
      }
      if (actualActionType !== null) {
        notes.push(`LLM emitted ${actualActionType} (blocked by noise filter)`);
      }
    } else if (Array.isArray(testCase.expectAction)) {
      if (!testCase.expectAction.includes(actualActionType)) {
        passed = false;
        notes.push(
          `expected one of [${testCase.expectAction.map((a) => a ?? 'none').join(', ')}], got ${actualActionType ?? 'none'}`
        );
      }
    } else if (actualActionType !== testCase.expectAction) {
      passed = false;
      notes.push(
        `expected action=${testCase.expectAction ?? 'none'}, got ${actualActionType ?? 'none'}`
      );
    }

    if (parsed.hadMalformedJson) {
      notes.push('hadMalformedJson=true');
    }

    results.push({
      testCase,
      raw: completion.text,
      parsed,
      noiseFiltered,
      casualFlagged,
      passed,
      note: notes.join('; ') || 'ok',
      elapsedMs: completion.elapsedMs,
      tokPerSec: completion.tokPerSec,
    });
  }

  console.log('=== LLM Prompt / Routing Harness Results ===\n');
  console.log(
    [
      'Status'.padEnd(6),
      'Input'.padEnd(32),
      'Got'.padEnd(14),
      'Noise'.padEnd(6),
      'Time'.padEnd(7),
      'Tok/s'.padEnd(7),
      'Note',
    ].join(' | ')
  );
  console.log('-'.repeat(110));

  for (const r of results) {
    const inputShort =
      r.testCase.input.length > 32
        ? `${r.testCase.input.slice(0, 29)}...`
        : r.testCase.input;
    console.log(
      [
        (r.passed ? 'PASS' : 'FAIL').padEnd(6),
        inputShort.padEnd(32),
        (r.parsed.action?.action ?? 'none').padEnd(14),
        (r.noiseFiltered ? 'yes' : 'no').padEnd(6),
        `${r.elapsedMs}ms`.padEnd(7),
        (r.tokPerSec ? `${r.tokPerSec}` : '—').padEnd(7),
        r.note,
      ].join(' | ')
    );
  }

  console.log('\n=== Detailed Raw Replies & Parsed Actions ===\n');
  for (const [idx, r] of results.entries()) {
    console.log(`[${idx + 1}] ${r.passed ? 'PASS' : 'FAIL'} — "${r.testCase.input}"`);
    console.log(`    Raw LLM  : ${truncate(r.raw, 200)}`);
    console.log(`    Reply    : ${r.parsed.reply}`);
    console.log(`    Action   : ${formatAction(r.parsed)}\n`);
  }

  const passedCount = results.filter((r) => r.passed).length;
  const avgMs = Math.round(
    results.reduce((acc, r) => acc + r.elapsedMs, 0) / Math.max(1, results.length)
  );
  const tpsVals = results.map((r) => r.tokPerSec).filter((v): v is number => v !== null);
  const avgTps = tpsVals.length
    ? (tpsVals.reduce((a, b) => a + b, 0) / tpsVals.length).toFixed(1)
    : '—';
  console.log(`Summary: ${passedCount}/${results.length} passed | avg latency: ${avgMs}ms | avg tok/s: ${avgTps}`);
  if (passedCount !== results.length) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Harness error:', err);
  process.exit(1);
});
