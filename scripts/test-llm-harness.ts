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
  expectAction: AgentAction['action'] | null;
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

async function runCompletion(baseUrl: string, prompt: string): Promise<string> {
  const stop = ['<|im_end|>', '<|endoftext|>', '</s>', '<|im_start|>'];

  // Prefer llama-server native /completion (closest to llama.rn prompt execution)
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
      const data = (await res.json()) as { content?: string };
      if (typeof data.content === 'string') {
        return data.content;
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
  };
  return data.choices?.[0]?.text ?? '';
}

function truncate(text: string, max = 120): string {
  const singleLine = text.replace(/\r?\n/g, ' \\n ').trim();
  if (singleLine.length <= max) return singleLine;
  return `${singleLine.slice(0, max - 3)}...`;
}

function formatAction(parsed: ParsedLlmResponse): string {
  if (!parsed.action) return 'none';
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

    const start = Date.now();
    const raw = await runCompletion(baseUrl, prompt);
    const elapsedMs = Date.now() - start;

    const parsed: ParsedLlmResponse = parseLlmResponse(raw);
    const actualActionType = parsed.action?.action ?? null;

    let passed = true;
    const notes: string[] = [];

    if (testCase.expectNoiseFiltered) {
      if (!noiseFiltered) {
        passed = false;
        notes.push('isTimelineNoise returned false');
      }
      if (actualActionType !== null) {
        notes.push(`LLM emitted unexpected action=${actualActionType} (blocked by noise filter)`);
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

    if (testCase.expectConcise) {
      const wordCount = parsed.reply.split(/\s+/).filter(Boolean).length;
      if (wordCount > 55) {
        notes.push(`verbose reply (${wordCount} words)`);
      }
    }

    results.push({
      testCase,
      raw,
      parsed,
      noiseFiltered,
      casualFlagged,
      passed,
      note: notes.join('; ') || 'ok',
      elapsedMs,
    });
  }

  console.log('=== LLM Prompt / Routing Harness Results ===\n');
  console.log(
    [
      'Status'.padEnd(6),
      'Input'.padEnd(32),
      'Exp'.padEnd(13),
      'Got'.padEnd(13),
      'Noise'.padEnd(6),
      'Time'.padEnd(7),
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
        (r.testCase.expectAction ?? 'none').padEnd(13),
        (r.parsed.action?.action ?? 'none').padEnd(13),
        (r.noiseFiltered ? 'yes' : 'no').padEnd(6),
        `${r.elapsedMs}ms`.padEnd(7),
        r.note,
      ].join(' | ')
    );
  }

  console.log('\n=== Detailed Raw Replies & Parsed Actions ===\n');
  for (const [idx, r] of results.entries()) {
    console.log(`[${idx + 1}] ${r.passed ? 'PASS' : 'FAIL'} — "${r.testCase.input}"`);
    console.log(`    Expected : ${r.testCase.description}`);
    console.log(`    Flags    : isTimelineNoise=${r.noiseFiltered}, isCasualGreetingOrQuestion=${r.casualFlagged}`);
    console.log(`    Raw LLM  : ${truncate(r.raw, 220)}`);
    console.log(`    Reply    : ${r.parsed.reply}`);
    console.log(`    Action   : ${formatAction(r.parsed)}`);
    if (r.parsed.hadMalformedJson) {
      console.log(`    Warning  : malformed/truncated JSON stripped`);
    }
    console.log();
  }

  const passedCount = results.filter((r) => r.passed).length;
  console.log(`Summary: ${passedCount}/${results.length} passed.`);
  if (passedCount !== results.length) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Harness error:', err);
  process.exit(1);
});
