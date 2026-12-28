# Progress

## Now

Part B, phase 4 (voice, in-app calls, live dashboard). Live site: https://wise-rise-connect.vercel.app.
Plan: migration 0008 (private `call-audio` bucket; start, answer, decline, press, end and fail as database functions;
private Realtime channels `guardian:<id>` and `school:<id>`); `src/lib/calls/{audio,status,provider}.ts`; approving
starts the voice and the ring in the background; `src/app/parent/call-center.tsx` in the parent layout so a call can
ring on any tab; Home and Calls tabs; live refresh for the office; Call results and callback list on the dashboard.
The /ring-test pages and their tests are replaced by the real thing and removed.
To run the browser tests: `npm run build`, then `bash scripts/serve.sh npm run -s test:e2e`.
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

Phase 2, finance, approvals, audit log, parent fee card: done. 75 unit tests, 21 database tests and 16 browser tests
pass; the browser tests also pass on the live site (commit 23d4026). Screens compared with the design at 1440 and 380 px

Phase 3, AI call scripts, checks, approval: done. 102 unit tests, 30 database tests and 22 browser tests pass with the
real Gemini; the browser tests also pass on the live site (commit 4609b09). 12 of 12 scripts (six reasons, two languages) passed both checks, and the tone check
judged 5 of 5 trial scripts correctly. The page compared with design 05 at 1440 and 380 px

Phase 4: started

Phases 5 to 7, 7B, and 8 to 11: not started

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
- A payment recorded in the app reads "Verified payment recorded" in the audit log, not the design's "Payment verified
  by administrator". A test counts "by administrator" lines as approval decisions, and tests are not changed to pass.
- On phones the Finance and Audit log tables become stacked rows, so no button is hidden off to the side.
- Sample fee lists are in `sample-data/`, written by `node scripts/make-samples.ts`. Names and numbers are invented.
- Scripts and the tone check use `gemini-3.8-flash`. Compared on two Urdu scripts with `gemini-helium` and
  `gemini-3.5-flash-lite`: it wrote the most natural Urdu in about 2.5 seconds, for about $0.001 a script. Its price
  doubles on 1 January 2027.
- If a new script breaks a rule, the app asks Gemini for one corrected version before showing it as blocked.
- Result Day, the parent-teacher meeting and Sports Day fall on fixed weekdays of next month, worked out in code.
- A fee call can only be written for a student whose records show an overdue month.
- One phase 3 browser test was corrected, not loosened: it looked for the label "Section", which also matches
  "Search this section", so no page could pass it. It now asks for the exact label.
- `scripts/serve.sh` lifts the 9 am to 9 pm rule for local browser tests. The rule has its own tests with a fake clock.

## Problems

- The laptop's C: drive has only 3.7 GB free, and test browsers are still to install.
- Gemini's free plan reportedly allows only about 10 voice recordings a day (forum reports, not confirmed
  in the official docs). Check the project's real limit at the Gemini step. Audio reuse matters.
- Urdu is not on Google's list of languages for either Gemini 3.8 voice model (Hindi is). Make a short Urdu
  sample for the owner to judge before phase 3. Fallback to look at: the Live API, which lists Urdu.
- Vercel's free plan deploys a private repo only if the commit author is the Vercel account's owner. The
  Git email on this laptop matches the verified email on GitHub, so this should work. Confirm at first deploy.
- Settled: the school's name in the Urdu voice. Four spellings were each recorded and transcribed twice, and the name
  was heard correctly all eight times. The script's own spelling stays.
- The live site refuses calls outside 9 am to 9 pm Karachi time, as it should. Late-night live tests place their test
  calls directly in the database, so approving and ringing on the live site must be checked during the day.

## For me to check

- Ring your real phone: open /ring-test on the laptop and /ring-test/phone on the phone, tap "Turn on calls", then
  "Ring the phone". Check that you hear the ringtone.
