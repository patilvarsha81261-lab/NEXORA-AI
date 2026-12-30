-- NEXORA AI per-user ownership and RLS migration.
-- Existing rows remain untouched with user_id NULL until the verified owner is assigned.
begin;

alter table public.conversations
  add column if not exists user_id uuid references auth.users(id) on delete cascade;
create index if not exists idx_conversations_user_updated
  on public.conversations(user_id, updated_at desc);

alter table public.settings
  add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.settings drop constraint if exists settings_pkey;
alter table public.settings drop constraint if exists settings_id_check;
alter table public.settings alter column id drop not null;
create unique index if not exists idx_settings_user_id
  on public.settings(user_id) where user_id is not null;

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.settings enable row level security;

drop policy if exists "Users can access their own conversations" on public.conversations;
create policy "Users can access their own conversations"
  on public.conversations for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can access messages in their own conversations" on public.messages;
create policy "Users can access messages in their own conversations"
  on public.messages for all to authenticated
  using (exists (
    select 1 from public.conversations c
    where c.id = messages.conversation_id and c.user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.conversations c
    where c.id = messages.conversation_id and c.user_id = auth.uid()
  ));

drop policy if exists "Users can access their own settings" on public.settings;
create policy "Users can access their own settings"
  on public.settings for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.conversations to authenticated;
grant select, insert, update, delete on public.messages to authenticated;
grant select, insert, update, delete on public.settings to authenticated;

-- The first verified account can safely claim the existing workspace once.
-- If more than one account exists, no legacy data is assigned automatically.
create or replace function public.claim_legacy_data_for_user(target_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $
begin
  if not exists (select 1 from auth.users where id = target_user_id) then
    return false;
  end if;
  if (select count(*) from auth.users) <> 1 then
    return false;
  end if;
  update public.conversations set user_id = target_user_id where user_id is null;
  update public.settings set user_id = target_user_id where user_id is null;
  return true;
end;
$;

revoke all on function public.claim_legacy_data_for_user(uuid) from public, anon, authenticated;
grant execute on function public.claim_legacy_data_for_user(uuid) to service_role;

commit;

-- IMPORTANT: after the first account is created, assign the legacy 7 conversations,
-- their 22 messages (via conversation ownership), and the existing settings row
-- to that account's UUID using the one-time ownership SQL provided separately.
