import assert from 'node:assert/strict';
import test from 'node:test';
import { NexoraDatabase } from '../server/db.ts';

test('NexoraDatabase supports conversation CRUD, search, and cascade delete', () => {
  const db = new NexoraDatabase(':memory:', 'gemini-helium');
  try {
    const conv = db.createConversation('Architecture Brief');
    assert.equal(conv.title, 'Architecture Brief');
    assert.equal(conv.messageCount, 0);

    db.createMessage({
      conversationId: conv.id,
      role: 'user',
      content: 'Compare SQLite WAL mode with Postgres 100%.',
      clientRequestId: 'req_unique_001',
    });

    const renamed = db.renameConversation(conv.id, 'Database Trade-offs');
    assert.equal(renamed?.title, 'Database Trade-offs');

    // Wildcard characters in search queries must match literally, not act as LIKE wildcards.
    assert.equal(db.listConversations('100%').length, 1);
    assert.equal(db.listConversations('nonexistent_term').length, 0);
    assert.equal(db.listConversations('Database').length, 1);

    // Duplicate clientRequestId must be rejected by unique partial index.
    assert.throws(() => {
      db.createMessage({
        conversationId: conv.id,
        role: 'user',
        content: 'Duplicate attempt',
        clientRequestId: 'req_unique_001',
      });
    });

    assert.equal(db.deleteConversation(conv.id), true);
    assert.equal(db.getConversation(conv.id), null);
    assert.equal(db.getMessages(conv.id).length, 0);
  } finally {
    db.close();
  }
});

test('NexoraDatabase persists settings and computes honest usage summaries without fabricated pricing', () => {
  const db = new NexoraDatabase(':memory:', 'gemini-helium');
  try {
    const emptyUsage = db.getUsageSummary();
    assert.equal(emptyUsage.totalConversations, 0);
    assert.equal(emptyUsage.hasAnyTokenData, false);
    assert.equal(emptyUsage.pricingConfigured, false);
    assert.equal(emptyUsage.estimatedTotalCost, null);

    const conv = db.createConversation('Token Tracking');
    db.createMessage({
      conversationId: conv.id,
      role: 'user',
      content: 'Hello',
    });
    db.createMessage({
      conversationId: conv.id,
      role: 'assistant',
      content: 'Hi there!',
      model: 'gemini-helium',
      inputTokens: 1000,
      outputTokens: 500,
      thoughtTokens: 120,
      totalTokens: 1620,
      status: 'completed',
    });
    db.createMessage({
      conversationId: conv.id,
      role: 'assistant',
      content: '',
      model: 'gemini-helium',
      status: 'error',
      errorMessage: 'Rate limit reached.',
    });

    const beforePricing = db.getUsageSummary();
    assert.equal(beforePricing.totalInputTokens, 1000);
    assert.equal(beforePricing.totalOutputTokens, 500);
    assert.equal(beforePricing.errorMessages, 1);
    assert.equal(beforePricing.pricingConfigured, false);
    assert.equal(beforePricing.estimatedTotalCost, null);

    db.updateSettings({
      systemInstruction: 'Be precise.',
      model: 'gemini-4-hydrogen',
      maxOutputTokens: 4096,
      thinkingLevel: 'high',
      temperature: null,
      responseFormat: 'json',
      inputCostPerMillion: 2,
      outputCostPerMillion: 10,
    });

    const persisted = db.getSettings();
    assert.equal(persisted.model, 'gemini-4-hydrogen');
    assert.equal(persisted.responseFormat, 'json');
    assert.equal(persisted.maxOutputTokens, 4096);

    const withPricing = db.getUsageSummary();
    assert.equal(withPricing.pricingConfigured, true);
    assert.ok(withPricing.estimatedInputCost !== null);
    assert.ok(withPricing.estimatedOutputCost !== null);
    assert.ok(Math.abs((withPricing.estimatedInputCost ?? 0) - 0.002) < 1e-9);
    assert.ok(Math.abs((withPricing.estimatedOutputCost ?? 0) - 0.005) < 1e-9);
    assert.ok(Math.abs((withPricing.estimatedTotalCost ?? 0) - 0.007) < 1e-9);
  } finally {
    db.close();
  }
});
