# Progress

## Now

Part B, phase 2 (finance, approvals, audit log, parent fee card). Live site: https://wise-rise-connect.vercel.app.
Plan: fee and priority rules in `src/lib/finance/rules.ts`; the fee list reader in `src/lib/finance/import.ts`; the
steps that must not half-happen (import, payment, approval, decision) as database functions in migration 0004. Then
/admin/finance, /admin/approvals, /admin/audit, the dashboard cards, and the fee card on /parent.
Next: failing tests, then code.

## Phases

Part A
- Step 1, read the docs and click through the prototype: done (all admin, teacher and parent screens)
- Step 2, check the laptop: done. Node 24.22.1, npm 11.19.1, Git 2.56, Python 3.14.8
- Step 3, Git, .gitignore, .env.example, PROGRESS.md: done
- Step 4, accounts: done. Every push to `main` deploys
- Step 5, settings: done. On the live site the database, secret key and Gemini key answer, and
  `SUPABASE_DB_URL` is absent
- Step 6, whole path: done. Migration 0002 and commit 4d3bf06 were live 25 seconds after the push
- Steps 7 and 8: done. The owner has left and Part B has started

Phase 0, ring test: done. 7 unit tests and 3 two-window browser tests pass on the laptop and on the live site.
The office page is /ring-test and the phone page is /ring-test/phone

Phase 1, database, security, logins, layouts: done. 29 unit tests, 10 security tests against the real database, and 8
browser tests pass; the browser tests also pass on the live site. Screens compared with the design at 1440 and 380 px

Phases 2 to 7, 7B, and 8 to 11: not started

## Decisions

- Added `SUPABASE_DB_URL` to the variables in SPEC.md. It is needed to apply migrations from the laptop.
  It stays in `.env.local` and never goes in Vercel.
- No GitHub, Supabase or Vercel command-line tools installed. Git for Windows can sign in to GitHub itself.
- New Supabase projects give a "publishable" and a "secret" key in place of "anon" and "service_role".
  They go in the same two variables named in SPEC.md.
- The Supabase project is in Sydney (ap-southeast-2), not Mumbai. Run the Vercel functions in Sydney (`syd1`) so
  they sit next to the database.
- Voice model tested: `gemini-3.8-flash-tts`, voice Sulafat. It returns a finished WAV (24 kHz), so no header is
  added. One 22.6-second call used 560 audio tokens, about $0.005, and took 7.9 seconds to make.
- Migrations: `npm run db:migrate` applies new files in `supabase/migrations` and records them in the database.
- Browser tests use the Chrome or Edge already on the laptop, to save disk space.
- Urdu calls are written in Urdu script. English is used when the guardian's language is `en`.
- The parent's fee card gets an "I have paid" button, because `payment_claims` needs a way in. It never changes
  the balance.
- `amount_paid` in an imported fee list counts as a payment verified by the admin who imported it.
- There is no principal login. Escalated accounts wait in Approvals, marked for the principal.
- The "Tomorrow" card on the parent's Home is left out. SPEC.md has no data for it.
- Teachers can sign in from phase 1 and see a short notice until phase 8 builds their screens.
- The login screen keeps the three role cards. Choosing one fills in that demo email.
- Owner's answer: build everything in the planned order, as soon as possible.
- Owner's answer: the admin gets a "Reset demo data" button, with a confirmation. This is an addition to SPEC.md.
- Owner's answer: parents can create an account on a join page with their family code. Also an addition. Because
  strangers can then sign up, Gemini also needs one daily limit for the whole app, not only per user.
- `payments` has an extra `paid_on` date. Without it, a payment made on time but verified late would get a late fee.
- Demo phone numbers start with +92399, a prefix chosen because it does not appear to be in use.
- Nobody can change the password or email of the three demo logins, because their password is public.
- Fee messages are written by a fixed template in code, in the guardian's language, not by Gemini, so an amount can
  never be wrong. The screen calls them "Draft", not "AI draft".
- "Reminders" counts reminders that were opened in WhatsApp. The app can't know whether one was sent.
- An imported payment has no payment date, so it is treated as paid on time. An import never lowers a payment.
- `approvals` has an extra `payload` column that says what approving should do.

## Problems

- The laptop's C: drive has only 3.7 GB free, and test browsers are still to install.
- Gemini's free plan reportedly allows only about 10 voice recordings a day (forum reports, not confirmed
  in the official docs). Check the project's real limit at the Gemini step. Audio reuse matters.
- Urdu is not on Google's list of languages for either Gemini 3.8 voice model (Hindi is). Make a short Urdu
  sample for the owner to judge before phase 3. Fallback to look at: the Live API, which lists Urdu.
- Vercel's free plan deploys a private repo only if the commit author is the Vercel account's owner. The
  Git email on this laptop matches the verified email on GitHub, so this should work. Confirm at first deploy.
- Google's voice language list has no Urdu. In the test, a transcription matched the script except for the school
  name in "Wise and Rise", heard as "Vision Rise". Try other spellings of the name in phase 4.

## For me to check

- Ring your real phone: open /ring-test on the laptop and /ring-test/phone on the phone, tap "Turn on calls", then
  "Ring the phone". Check that you hear the ringtone.
