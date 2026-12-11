-- When the PDFs of a mail were last re-checked (so one retry run never loops on the same mail)
alter table mails add column if not exists pdf_retried_at timestamptz;
