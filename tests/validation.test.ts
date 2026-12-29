import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyGeminiError,
  deriveConversationTitle,
  sanitizeControlCharacters,
  sendMessageSchema,
  updateSettingsSchema,
  validateJsonOutput,
} from '../server/validation.ts';
import { SlidingWindowRateLimiter } from '../server/rateLimit.ts';

test('sendMessageSchema rejects empty or whitespace-only prompts', () => {
  const emptyResult = sendMessageSchema.safeParse({ content: '   \n\t  ' });
  assert.equal(emptyResult.success, false);
});

test('sendMessageSchema accepts valid prompt and clientRequestId', () => {
  const valid = sendMessageSchema.safeParse({
    content: 'Summarize the Q4 roadmap.',
    clientRequestId: 'req_abc12345',
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.content, 'Summarize the Q4 roadmap.');
  }
});

test('sendMessageSchema rejects prompts exceeding max length', () => {
  const oversized = sendMessageSchema.safeParse({ content: 'a'.repeat(32_001) });
  assert.equal(oversized.success, false);
});

test('updateSettingsSchema rejects deprecated models', () => {
  const res = updateSettingsSchema.safeParse({
    systemInstruction: 'Be concise.',
    model: 'gemini-1.5-flash',
    maxOutputTokens: 2048,
    thinkingLevel: 'low',
    responseFormat: 'text',
  });
  assert.equal(res.success, false);
});

test('updateSettingsSchema rejects unsupported minimal thinking level on gemini-4-hydrogen', () => {
  const res = updateSettingsSchema.safeParse({
    systemInstruction: '',
    model: 'gemini-4-hydrogen',
    maxOutputTokens: 4096,
    thinkingLevel: 'minimal',
    responseFormat: 'text',
  });
  assert.equal(res.success, false);
});

test('updateSettingsSchema rejects maxOutputTokens exceeding model limit', () => {
  const res = updateSettingsSchema.safeParse({
    systemInstruction: '',
    model: 'gemini-3.5-flash-lite',
    maxOutputTokens: 50_000,
    thinkingLevel: 'minimal',
    responseFormat: 'text',
  });
  assert.equal(res.success, false);
});

test('sanitizeControlCharacters strips null bytes while keeping newlines', () => {
  const raw = 'Hello\u0000\u0007\nWorld\t!';
  assert.equal(sanitizeControlCharacters(raw), 'Hello\nWorld\t!');
});

test('deriveConversationTitle condenses whitespace and truncates gracefully', () => {
  assert.equal(deriveConversationTitle('   '), 'New Conversation');
  assert.equal(deriveConversationTitle('API   design   review'), 'API design review');
  const long = deriveConversationTitle(
    'Please evaluate the operational trade-offs between single-region SQLite deployments and clustered PostgreSQL instances',
  );
  assert.ok(long.endsWith('…'));
  assert.ok(long.length <= 53);
});

test('validateJsonOutput formats valid JSON and reports invalid JSON', () => {
  const valid = validateJsonOutput('{"ok":true,"count":3}');
  assert.equal(valid.valid, true);
  assert.equal(valid.formatted, '{\n  "ok": true,\n  "count": 3\n}');

  const invalid = validateJsonOutput('Here is JSON: {broken}');
  assert.equal(invalid.valid, false);
  assert.ok(invalid.error);
});

test('classifyGeminiError maps auth, quota, and abort errors clearly', () => {
  const keyErr = classifyGeminiError(Object.assign(new Error('API_KEY_INVALID'), { status: 403 }));
  assert.equal(keyErr.code, 'API_KEY_INVALID');
  assert.equal(keyErr.retryable, false);

  const rateErr = classifyGeminiError(Object.assign(new Error('RESOURCE_EXHAUSTED'), { status: 429 }));
  assert.equal(rateErr.code, 'RATE_LIMITED');
  assert.equal(rateErr.retryable, true);

  const abortErr = classifyGeminiError(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
  assert.equal(abortErr.code, 'GENERATION_STOPPED');
});

test('SlidingWindowRateLimiter enforces max requests per window', () => {
  const limiter = new SlidingWindowRateLimiter(10_000, 2);
  assert.equal(limiter.check('ip1', 1000).allowed, true);
  assert.equal(limiter.check('ip1', 2000).allowed, true);
  const blocked = limiter.check('ip1', 3000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
  // After the oldest request falls outside the 10s window, traffic resumes.
  assert.equal(limiter.check('ip1', 12_000).allowed, true);
});
