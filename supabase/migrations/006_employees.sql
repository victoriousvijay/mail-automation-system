-- Employee master: site mapping + how the bank writes each name (to match statement payments)
create table if not exists employees (
  id bigint generated always as identity primary key,
  name text not null,
  site text,
  bank_names text[] not null default '{}',
  monthly_salary numeric(12,2),
  active boolean not null default true,
  created_at timestamptz default now()
);
alter table employees enable row level security;
