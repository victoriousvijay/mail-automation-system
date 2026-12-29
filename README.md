# Vaishnav Electricals — Finance Mail Desk

Dashboard that fetches finance, accounts, invoice, GST/tax, legal and government-notice mails from Gmail,
sorts them category-wise, opens password-protected PDFs (HPCL / HDFC payment advices etc.) with passwords
you save once, and appends everything to the company Google Sheet. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## One-time setup
1. **Supabase** — create a project, open SQL Editor, run `supabase/migrations/001_init.sql`.
   Copy the Project URL and the `service_role` key.
2. **Google Cloud** — create a project → enable **Gmail API** and **Google Sheets API** →
   OAuth consent screen (External, add your Gmail as a test user) →
   **Publish app** (Audience → Publishing status → *In production*; in *Testing*, Google expires the login every 7 days) → Credentials → OAuth client ID (Web application).
   Authorised redirect URI: `https://<your-vercel-domain>/api/google/callback` (and `http://localhost:3000/api/google/callback` for local).
3. **Vercel** — import this repo, then add every key from `.env.example` under Settings → Environment Variables.
   Generate `ENCRYPTION_KEY` with
   `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
4. Open the site → sign in → **Settings → Connect Google** (sign in with the Vaishnav Gmail account).
5. **Settings → Add PDF password**: e.g. label “HPCL payment advice”, sender contains `hdfcbank.net`, and the PDF password.
6. Dashboard → **Fetch current mails** → review → **Update Google Sheet**.

## AI and daily auto-run (optional)
- **Database:** run `supabase/migrations/007_ai.sql`.
- **Auto-run:** set `CRON_SECRET` in Vercel (one project only) and redeploy. Every morning it fetches new mails,
  reads notices and updates the Sheet. Results appear on the dashboard and in Logs.
- **AI:** set `OPENAI_API_KEY` and redeploy. AI sorts mails the rules are unsure about and reads notices
  (summary, amount, deadline, next step). Always check a deadline against the original mail.
- **Privacy:** salary mails and bank statements are filtered out and not sent to OpenAI; account, card, phone and PAN
  numbers are masked first. The text of other unclear mails and of notices, including their PDFs, is sent.

## Local
```
npm install
cp .env.example .env.local   # fill in values
npm run dev
npm test                     # classifier tests
```
