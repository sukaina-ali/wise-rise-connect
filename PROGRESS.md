# Progress

## Now

Part A (setup), step 4: GitHub is connected (private repo `sukaina-ali/wise-rise-connect`).
Supabase project exists. Publishable key and database connection tested and working (Postgres 17, empty).
The secret key in `.env.local` is cut short and refused: waiting for the owner to copy the full key.
Next: retest the secret key, then the Gemini key, then Vercel.

## Phases

Part A
- Step 1, read the docs and click through the prototype: done (all admin, teacher and parent screens)
- Step 2, check the laptop: done. Node 24.22.1, npm 11.19.1, Git 2.56, Python 3.14.8
- Step 3, Git, .gitignore, .env.example, PROGRESS.md: done
- Step 4: GitHub done. Supabase, Gemini and Vercel not started
- Steps 5 to 8: not started

Phases 0 to 7, 7B, and 8 to 11: not started

## Decisions

- Added `SUPABASE_DB_URL` to the variables in SPEC.md. It is needed to apply migrations from the laptop.
  It stays in `.env.local` and never goes in Vercel.
- No GitHub, Supabase or Vercel command-line tools installed. Git for Windows can sign in to GitHub itself.

- New Supabase projects give a "publishable" and a "secret" key in place of "anon" and "service_role".
  They go in the same two variables named in SPEC.md.
- The Supabase project is in Sydney (ap-southeast-2), not Mumbai. Run the Vercel functions in Sydney (`syd1`) so
  they sit next to the database.

## Problems

- The laptop's C: drive has only 4.5 GB free. Packages and test browsers need roughly 2 GB.
- Gemini's free plan reportedly allows only about 10 voice recordings a day (forum reports, not confirmed
  in the official docs). Check the project's real limit at the Gemini step. Audio reuse matters.
- Not yet confirmed: whether Gemini's voice model officially supports Urdu.
- Vercel's free plan deploys a private repo only if the commit author is the Vercel account's owner. The
  Git email on this laptop matches the verified email on GitHub, so this should work. Confirm at first deploy.

## For me to check

Nothing yet.
