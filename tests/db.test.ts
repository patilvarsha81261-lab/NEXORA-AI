import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path: string) => readFile(new URL(path, import.meta.url), 'utf8');

test('private API routes verify Supabase access tokens before accessing user data', async () => {
  const routes = await read('../server/routes.ts');
  const publicModels = routes.indexOf("router.get('/models'");
  const authGuard = routes.indexOf('router.use(async (req, res, next)');
  const privateConversations = routes.indexOf("router.get('/conversations'");
  assert.ok(publicModels >= 0 && authGuard > publicModels && privateConversations > authGuard);
  assert.match(routes, /authClient\.auth\.getUser\(match\[1\]\)/);
  assert.match(routes, /db\.runAsUser\(data\.user\.id/);
});

test('database queries scope conversations, settings, and messages to the authenticated owner', async () => {
  const db = await read('../server/db.ts');
  assert.match(db, /eq\('user_id',this\.currentUserId\(\)\)/);
  assert.match(db, /if\(!await this\.getConversation\(conversationId\)\) return \[\]/);
  assert.match(db, /if\(!await this\.getConversation\(input\.conversationId\)\) throw new Error/);
  assert.match(db, /conversations!inner\(user_id\)/);
});

test('migration enables ownership RLS and only claims legacy rows for the first account', async () => {
  const sql = await read('../supabase/migrations/202612300001_user_ownership.sql');
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /auth\.uid\(\) = user_id/i);
  assert.match(sql, /select count\(\*\) from auth\.users\) <> 1/i);
  assert.match(sql, /update public\.conversations set user_id = target_user_id where user_id is null/i);
  assert.match(sql, /update public\.settings set user_id = target_user_id where user_id is null/i);
  assert.match(sql, /as \$function\$/);
});
