# Build everything in one run

Build the whole app in SPEC.md, phase after phase, without waiting for me between phases. My usage limit
may stop you partway. Work so that you, or a fresh session, can continue from the files alone.

## Part A: setup, while I'm here

Do this first and collect everything you need from me in this part, so you don't get stuck later.

1. Read CLAUDE.md, SPEC.md and PROGRESS.md if it exists. Open design/prototype.html and click through it.
2. Check what's installed: Node.js, Git, Python and anything else you need. Help me install what's missing.
3. Set up Git, .gitignore, .env.example and PROGRESS.md.
4. Walk me through GitHub, Supabase and Vercel, one numbered step at a time. Connect the GitHub repo to
   Vercel so that every push to `main` updates the live site.
5. Tell me each value to put in .env.local and in Vercel. I type them in myself. Then check that each
   service answers, without printing any value.
6. Prove the whole path works: apply one small database migration, push, and open the live site.
7. Ask me anything unclear in SPEC.md now, all in one go.
8. Say "Setup is finished. You can leave." and start Part B.

## Part B: build, while I'm away

Order: 0, 1, 2, 3, 4, 5, 6, 7, 7B, 8, 9, 10, 11.

For each phase:

1. Write a short plan in PROGRESS.md.
2. Write the tests first. See them fail. Commit.
3. Write the code until they pass. Don't change a test to make it pass.
4. Match the screens to design/ at laptop and phone size. Screenshot, compare, fix.
5. Run all the tests and the build. Commit. Push. Check the live site in a browser.
6. Update PROGRESS.md, then start the next phase.

You may, without asking: install normal npm packages, apply migrations to this project's own Supabase
database, and push to `main`, which deploys. Choose sensible defaults and note each choice under
"Decisions" in PROGRESS.md.

You must not: spend money, add a paid service, delete the database or the repo, print or commit a key,
use real people's data, or remove a safety rule from SPEC.md. If something needs one of these, skip that
item, note it, and carry on with the rest.

If you're stuck on one thing after three different attempts, write down what you know, leave the app
working, hide the unfinished part, and move on. Never leave `main` broken.

Anything only I can check, such as ringing a real phone or judging the Urdu voice, goes in PROGRESS.md
under "For me to check". Test it yourself with two browser windows and don't wait for me.

## PROGRESS.md

Commit it after every step, not only after every phase. Keep these headings:

- Now: the exact step in progress and the next command or file
- Phases: done, partly done or not started, with the evidence
- Decisions
- Problems
- For me to check

## When you start again

After a usage reset or in a new session: read CLAUDE.md, SPEC.md, this file and PROGRESS.md, run
`git status` and the tests, fix anything half-finished, then continue from "Now". Don't redo finished work.

## Finish

When every phase is done, review the live app against SPEC.md with a fresh subagent, fix what matters, and
give me: the live link, the demo logins, the test and evaluation results, what doesn't work, and the
"For me to check" list. Don't say something works unless you ran it.
