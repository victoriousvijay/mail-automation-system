-- Transactions read from opened bank-statement PDFs (for the Salary / payee report)
create table if not exists statement_txns (
  id bigint generated always as identity primary key,
  message_id text not null references mails(message_id) on delete cascade,
  account text,
  txn_date date not null,
  narration text,
  payee text,
  debit numeric(14,2) default 0,
  credit numeric(14,2) default 0,
  balance numeric(14,2),
  salary_keyword boolean default false,
  created_at timestamptz default now()
);
create index if not exists statement_txns_msg_idx on statement_txns(message_id);
create index if not exists statement_txns_date_idx on statement_txns(txn_date);
alter table statement_txns enable row level security;
