-- AI notice reader + AI sorting. Only adds columns / a table; existing data is untouched.
alter table mails add column if not exists ai_status text;              -- null = not read yet | done | private | failed
alter table mails add column if not exists ai_summary text;
alter table mails add column if not exists ai_action text;
alter table mails add column if not exists ai_amount numeric(16,2);
alter table mails add column if not exists ai_deadline date;
alter table mails add column if not exists ai_deadline_quote text;      -- the words in the notice the date comes from
alter table mails add column if not exists ai_sorted boolean not null default false; -- tab chosen by AI, not by a rule
-- Mails AI decided are not finance mails, so they are never sent to AI twice
create table if not exists ai_ignored (
  message_id text primary key,
  created_at timestamptz not null default now()
);
alter table ai_ignored enable row level security;
