-- Run this in Supabase SQL Editor

alter table public.messages
add column if not exists read_at timestamptz;

create table if not exists public.user_presence (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  is_online boolean default false,
  last_seen timestamptz default now(),
  current_chat_id uuid,
  typing_chat_id uuid
);

alter table public.user_presence enable row level security;

drop policy if exists "presence read all" on public.user_presence;
create policy "presence read all" on public.user_presence
for select to authenticated
using (true);

drop policy if exists "presence upsert own" on public.user_presence;
create policy "presence upsert own" on public.user_presence
for insert to authenticated
with check (user_id = auth.uid());

drop policy if exists "presence update own" on public.user_presence;
create policy "presence update own" on public.user_presence
for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "messages update own chats" on public.messages;
create policy "messages update own chats" on public.messages
for update to authenticated
using (
  exists (
    select 1 from public.chat_members cm
    where cm.chat_id = messages.chat_id and cm.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.chat_members cm
    where cm.chat_id = messages.chat_id and cm.user_id = auth.uid()
  )
);
