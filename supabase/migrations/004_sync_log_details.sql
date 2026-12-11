-- Per-run details for the Activity log (PDF results, counts, locked senders)
alter table sync_log add column if not exists details jsonb;
