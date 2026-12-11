-- Vaishnav mail automation: core schema. All access is server-side via the service role key.

create table if not exists mails (
  message_id   text primary key,
  thread_id    text not null,
  received_at  timestamptz not null,
  direction    text not null check (direction in ('Sent','Received')),
  counterparty text,
  organisation text,
  subject      text,
  category     text not null,          -- one of the Google Sheet tab names
  txn_type     text,                   -- Credit / Debit / Transfer / Info / ...
  amount       numeric(16,2),
  details      text,
  reference    text,
  attachment_details text,
  pdf_status   text,                   -- none | opened | locked_no_password | failed
  issue_type   text,                   -- set when the mail is a notice / mismatch / hold
  issue_severity text check (issue_severity in ('High','Medium','Low')),
  issue_note   text,
  sheet_synced boolean not null default false,
  sheet_synced_at timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists mails_received_idx on mails (received_at desc);
create index if not exists mails_category_idx on mails (category);
create index if not exists mails_unsynced_idx on mails (sheet_synced) where sheet_synced = false;

-- PDF passwords, typed by the user on the Settings page. Stored AES-256-GCM encrypted.
create table if not exists pdf_passwords (
  id            bigint generated always as identity primary key,
  label         text not null,         -- e.g. "HPCL payment advice (HDFC)"
  sender_match  text not null,         -- substring of the From address, e.g. "hdfcbank.net"
  secret_enc    text not null,
  created_at    timestamptz not null default now()
);

-- Key/value store for the encrypted Google refresh token and sync cursor.
create table if not exists app_settings (
  key   text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists sync_log (
  id         bigint generated always as identity primary key,
  kind       text not null,            -- fetch | sheet
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  fetched    int default 0,
  inserted   int default 0,
  synced     int default 0,
  error      text
);

alter table mails         enable row level security;
alter table pdf_passwords enable row level security;
alter table app_settings  enable row level security;
alter table sync_log      enable row level security;
-- No policies: anon/authenticated roles get no access; only the service role (server) can read/write.
