-- NEXORA AI hosted database schema for Supabase.
-- Run once in Supabase SQL Editor after reviewing the deployment branch.
-- The application uses the service-role key server-side only; never expose it in Vite/client code.

create table if not exists public.conversations (
  id text primary key,
  title text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null
);

create table if not exists public.messages (
  id text primary key,
  conversation_id text not null references public.conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  model text,
  response_format text not null default 'text' check (response_format in ('text', 'json')),
  json_valid boolean,
  input_tokens bigint,
  output_tokens bigint,
  thought_tokens bigint,
  cached_tokens bigint,
  total_tokens bigint,
  status text not null default 'completed' check (status in ('completed', 'stopped', 'error')),
  error_message text,
  client_request_id text,
  created_at timestamptz not null
);

create index if not exists idx_messages_conversation_created
  on public.messages (conversation_id, created_at);

create unique index if not exists idx_messages_client_request_id
  on public.messages (conversation_id, client_request_id)
  where client_request_id is not null;

create table if not exists public.settings (
  id integer primary key check (id = 1),
  system_instruction text not null default '',
  model text not null,
  max_output_tokens integer not null,
  thinking_level text not null,
  temperature double precision,
  response_format text not null default 'text' check (response_format in ('text', 'json')),
  input_cost_per_million double precision,
  output_cost_per_million double precision,
  updated_at timestamptz not null
);

insert into public.settings (
  id, system_instruction, model, max_output_tokens, thinking_level,
  temperature, response_format, input_cost_per_million, output_cost_per_million, updated_at
)
values (
  1,
  'You are NEXORA AI, a concise, accurate, and thoughtful executive assistant. Structure responses clearly with headings, lists, or tables only when they improve comprehension.',
  'gemini-helium',
  8192,
  'medium',
  null,
  'text',
  null,
  null,
  now()
)
on conflict (id) do nothing;

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.settings enable row level security;

-- No anon/authenticated policies are created. The server-only service_role key
-- is used by the backend and bypasses RLS. Keep it out of all client bundles.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.conversations to service_role;
grant select, insert, update, delete on public.messages to service_role;
grant select, insert, update, delete on public.settings to service_role;
