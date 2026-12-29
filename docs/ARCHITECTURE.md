# Architecture — Vaishnav Electricals Finance Mail Desk

```
 ┌────────────┐  Fetch current mails   ┌──────────────────────────┐   Gmail API (read-only)   ┌───────┐
 │  Dashboard │ ─────────────────────▶ │  /api/fetch  (Vercel fn) │ ────────────────────────▶ │ Gmail │
 │  (Next.js) │                        │  classify → open PDFs    │                           └───────┘
 │            │ ◀──── /api/mails ───── │  → upsert into Supabase  │
 │            │                        └────────────┬─────────────┘
 │            │  Update Google Sheet   ┌────────────▼─────────────┐   Sheets API              ┌──────────────┐
 │            │ ─────────────────────▶ │  /api/sync               │ ────────────────────────▶ │ Google Sheet │
 └────────────┘                        │  unsynced rows → tabs    │   (append, deduped)       │ 11 tabs +    │
                                       └──────────────────────────┘                           │ Issues tab   │
                                                Supabase (Postgres)                           └──────────────┘
                                   mails · pdf_passwords (encrypted) · app_settings · sync_log
```

## Workflow
1. **Fetch current mails** (`POST /api/fetch`, called in a loop by the dashboard, 40 mails per call).
   - Gmail search = finance / accounts / invoice / GST / tax / legal / government / notice keywords, `after:<last fetch>`.
   - Each new message (deduped by Gmail message id) is classified by `src/lib/classify.ts`:
     - **category** = one of the Sheet tabs (Bank Transactions, Payments Received, Credit Card, Bank Statements,
       Invoices & Billing, GST & Tax, Loans & Credit, Wages PF ESIC, Insurance, Online Orders & Subs, Bank Notices & KYC);
     - **type** (Credit / Debit / Transfer / Invoice Sent / Bill Received / Deposit-Hold / Failed / Info …);
     - **issue** (legal notice, GST notice, income-tax notice, GST mismatch, amount mismatch, payment hold, payment failed,
       labour notice, overdue, deposit held, KYC, invoice query …) with High / Medium / Low severity.
   - PDF attachments are opened with pdf.js. If a PDF is locked, every saved password whose *sender contains* value
     matches the From address is tried. Text from the PDF is used for the amount and the details column.
   - Long digit runs (account / card numbers) are masked to `XXXX1234` before anything is stored.
2. **Update Google Sheet** (`POST /api/sync`): unsynced rows are appended to their tab in the same column layout as the
   existing workbook (Date · Sent/Received · From/To · Organisation · Subject · Type · Amount · Details · Reference · Open-mail link,
   plus “Details from attachment” on Invoices & Billing). Issue mails are also appended to **Issues & Notices**.
   Before appending, the thread ids already linked in each tab are read, so re-running never duplicates rows.

3. **AI (optional, `OPENAI_API_KEY`)**: `src/lib/ai.ts` calls OpenAI; `src/lib/ai-rules.ts` decides what may be sent and
   accepts a deadline or amount only if it is really written in the notice. AI never changes the amount found by the rules.
4. **Daily auto-run** (`GET /api/cron/daily`, Vercel Cron, `CRON_SECRET`): fetch → AI → Sheet, logged as `auto`.

## Security
- Dashboard behind a password (`APP_PASSWORD`) with an HMAC-signed, httpOnly session cookie (`middleware.ts`).
- Google refresh token and PDF passwords are AES-256-GCM encrypted with `ENCRYPTION_KEY` before they reach Supabase.
- PDF passwords are typed once on **Settings**; the API never returns them again. Nothing secret is in the code.
- Supabase tables have RLS on with no policies: only the server (service-role key) can read or write.
- Gmail scope is read-only. Sheets scope is needed to append rows.

## Modules
| File | Role |
|---|---|
| `src/lib/classify.ts` | Mapping rules (category, type, organisation), issue detection, amount/reference extraction, masking |
| `src/lib/gmail.ts` | Gmail search, message parsing, attachment download, upsert |
| `src/lib/pdf.ts` | PDF text extraction with auto-unlock from saved passwords |
| `src/lib/sheets.ts` | Deduped append to Sheet tabs and Issues tab |
| `src/lib/crypto.ts` / `session.ts` | Encryption and session cookie |
| `supabase/migrations/001_init.sql` | Database schema |
