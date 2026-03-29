-- Run this in Supabase SQL Editor to support message status diamonds

alter table public.messages
add column if not exists read_at timestamptz;

-- Optional: existing messages become delivered-only until opened by recipient.
