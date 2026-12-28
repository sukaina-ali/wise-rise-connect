# Progress

## Now

Part A (setup), step 4: waiting for the owner to create an empty private GitHub repo and send its link.
Next: `git remote add origin <link>`, push `main`, then Supabase, then Vercel.

## Phases

Part A
- Step 1, read the docs and click through the prototype: done (all admin, teacher and parent screens)
- Step 2, check the laptop: done. Node 24.22.1, npm 11.19.1, Git 2.56, Python 3.14.8
- Step 3, Git, .gitignore, .env.example, PROGRESS.md: done
- Steps 4 to 8: not started

Phases 0 to 7, 7B, and 8 to 11: not started

## Decisions

- Added `SUPABASE_DB_URL` to the variables in SPEC.md. It is needed to apply migrations from the laptop.
  It stays in `.env.local` and never goes in Vercel.
- No GitHub, Supabase or Vercel command-line tools installed. Git for Windows can sign in to GitHub itself.

- New Supabase projects give a "publishable" and a "secret" key in place of "anon" and "service_role".
  They go in the same two variables named in SPEC.md.

## Problems

- The laptop's C: drive has only 4.5 GB free. Packages and test browsers need roughly 2 GB.
- Gemini's free plan reportedly allows only about 10 voice recordings a day (forum reports, not confirmed
  in the official docs). Check the project's real limit at the Gemini step. Audio reuse matters.
- Not yet confirmed: whether Gemini's voice model officially supports Urdu.
- Vercel's free plan deploys a private repo only if the commit author is the Vercel account's owner. The
  Git email on this laptop is not the email of the owner's Claude account, so it must be checked on GitHub.

## For me to check

Nothing yet.
