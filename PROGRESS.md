# Progress

## Now

Part A (setup), step 4: GitHub is connected (private repo `sukaina-ali/wise-rise-connect`).
Supabase is finished: publishable key, secret key and database connection all tested and working.
Gemini key tested and working; EVAL_TOKEN is filled. The owner approved up to about $5 of testing on the paid key.
The owner approved the Urdu voice (Sulafat). A tiny setup app and migration 0001 work on the laptop.
Waiting for the owner to import the repo in Vercel with six variables. Next: check the live `/api/health` with
the EVAL_TOKEN header, then ask the SPEC.md questions.

## Phases

Part A
- Step 1, read the docs and click through the prototype: done (all admin, teacher and parent screens)
- Step 2, check the laptop: done. Node 24.22.1, npm 11.19.1, Git 2.56, Python 3.14.8
- Step 3, Git, .gitignore, .env.example, PROGRESS.md: done
- Step 4: GitHub, Supabase and the Gemini key done. Vercel not started
- Steps 5 and 6: keys tested and migration 0001 applied from the laptop. Live site not checked yet
- Steps 7 and 8: not started

Phases 0 to 7, 7B, and 8 to 11: not started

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

Nothing yet.
