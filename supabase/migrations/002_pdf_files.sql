-- Which PDFs a mail had and whether each opened: "advice.pdf: opened; stmt.pdf: locked"
alter table mails add column if not exists pdf_files text;
create index if not exists mails_pdf_locked_idx on mails (pdf_status) where pdf_status in ('locked_no_password','partial');
