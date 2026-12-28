# Wise and Rise School Operations

The full spec is in SPEC.md. The approved design is in design/. Progress is in PROGRESS.md.
Read SPEC.md and PROGRESS.md at the start of a session.

## About me
- I'm mostly a non-coder. Explain in plain words and tell me exactly what to click.
- When you need a key or an account step from me, give numbered steps and wait.

## How we work
- If I started you with BUILD.md, follow its rules on when to ask and when to carry on. Otherwise:
  do one phase at a time and don't start the next until I say so.
- Plan first and wait for my "go" before writing code for a new phase.
- Don't add features that aren't in SPEC.md. Suggest them in one line instead.
- Every screen must match its picture in design/. Take exact values from design/prototype.html, screenshot
  your version at laptop and phone size, compare, and fix the differences before showing me.
- Professional finish: loading, empty and error states, no dead buttons, no placeholder text.
- After each phase: run the tests and the build, check the screen in a real browser, commit,
  update PROGRESS.md, and show me the evidence (command output or screenshot).
- If something isn't tested or doesn't work, say so plainly.

## Never
- Never ask me to paste a key into the chat. I put keys in .env.local and Vercel myself.
- Never commit .env.local or print its values.
- Never add Twilio or any paid service without asking me. Calls ring in the parent's web page.
- Never describe an in-app call as a real telephone call.
- Never use real student or parent data.

## Commands
- Dev server: `npm run dev`
- Type check: `npm run typecheck`
- Build: `npm run build`
- Apply database migrations: `npm run db:migrate`
- Tests, rules and calculations: `npm test`
- Tests, database security: `npm run test:db`
- Tests, real browser: `npm run build`, then `bash scripts/serve.sh npm run -s test:e2e` (reloads the demo records)
- Evaluations on the live app: `python evals/run_evals.py`
- Load fresh demo data: `npm run db:seed`

## Lessons
(Add a line here each time I correct you, so it doesn't happen again.)
