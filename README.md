# Wise and Rise School Operations

An AI layer for a Pakistani private school's office. AI drafts or recommends, people approve, and every decision is recorded.

**Live app:** https://wise-rise-connect.vercel.app

This is a capstone project. The school, the people and every record are invented.

## The problem

A private school office in Pakistan spends hours each month on the same work: finding who has not paid, phoning parents one by one, and answering the same questions. Calls go unrecorded, families hear different answers, and a rushed message about money can hurt a family's trust.

## What it does

1. The office uploads the fee list and sees who is overdue, ranked by amount, days and reminders.
2. AI writes a short call in the parent's language, Urdu or English. Two checks run before a person can approve it.
3. The admin approves. The app records the words with an AI voice and rings the parent's page.
4. The parent accepts, listens, and presses 1, 2 or 9. The dashboard changes at once.
5. A parent and the office can also talk to each other live inside the app. That call is never recorded.
6. Parents ask questions in the app. Answers come only from the school's own documents, with the source shown. Unknown or sensitive questions go to a person.
7. The class teacher takes attendance. Each absent child gives the office one call to approve.
8. When a teacher is away, the app reads the timetable and shows who is free, with the reason. A person approves the cover.
9. The office records admission enquiries. AI drafts a follow-up from the admissions document, and never promises a place.
10. Teachers enter marks. AI drafts report card comments, the teacher edits them, and parents see them after approval.
11. Parents see results with a short summary, ask for meetings, and read approved notices.

Four rules hold everywhere:

- Money, payment status and teacher availability come from records, never from the AI.
- Nothing leaves the school without approval by a person.
- A parent saying they paid does not change a balance. Only a verified payment does.
- Every approval, rejection and important change goes in the audit log.

Calls ring inside the app, in a browser page. They are not telephone calls.

## Demo logins

Choose a role on the sign-in page. All three use the password `WiseRise-Demo-2026`.

| Role | Email | Who |
| --- | --- | --- |
| Administrator | `admin@wiserise.demo` | The school office |
| Teacher | `teacher@wiserise.demo` | Mrs. Hina Aslam, class teacher of 5-B |
| Parent | `parent@wiserise.demo` | Mr. Imran Raza, father of Ali (5-B) and Sara (3-A) |

The logins are public, so other visitors may change the records. **Reset demo data**, at the bottom of the admin dashboard, puts everything back.

### The five-minute demo

1. On a phone, sign in as the parent and tap **Turn on calls**. Keep the page open.
2. On a laptop, sign in as the administrator and open **Finance**. Ali Raza is overdue.
3. Open **AI calls**, choose Ali Raza (Class 5, Section B) and **Fee reminder**, then **Generate script**.
4. Press **Approve and call parent**. The phone rings after about 10 seconds. Calls work from 9 am to 9 pm, Karachi time.
5. Accept on the phone and press 1. Watch **Call results** on the dashboard.

## How it is built

```mermaid
flowchart LR
  subgraph Browser
    A[Admin pages]
    P[Parent page<br/>rings and plays the call]
  end
  subgraph Vercel
    N[Next.js server<br/>checks the login and role on every action]
    C[Checks in code<br/>words, amounts, hours, call limits]
  end
  subgraph Supabase
    D[(Postgres<br/>Row Level Security, audit log)]
    V[(pgvector<br/>document search)]
    S[(Private storage<br/>recordings)]
    R[Realtime<br/>private channels]
  end
  G[Gemini<br/>scripts, tone check, voice, answers]
  A --> N
  P --> N
  N --> C
  A <-. live call, sound only .-> P
  N <--> G
  N <--> D
  N <--> V
  N --> S
  D -- call id and status only --> R
  R --> A
  R --> P
```

- **Next.js and TypeScript on Vercel.** The browser never writes to the database. Every change goes through server code.
- **Supabase.** Parents can read only their own family's rows. The database itself enforces this.
- **Gemini.** For a call it gets a name, a class and a reason. For an admission follow-up it also gets the office's short note. For report comments and result summaries it gets a first name and that child's marks. It never gets a balance or a phone number.
- **The assistant** can reach only the document search. It has no access to fees, students or guardians.

## Run it yourself

You need Node 24, a Supabase project and a Gemini API key.

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run db:migrate           # creates the tables
npm run db:seed              # creates the demo logins and records
npm run dev                  # http://localhost:3000
```

| Variable | What it is for |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Address of the Supabase project |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public Supabase key, safe in the browser |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret Supabase key, used only on the server |
| `GEMINI_API_KEY` | Secret Gemini key, used only on the server |
| `EVAL_TOKEN` | Protects the address the evaluations use |
| `CALL_HOURS_OVERRIDE` | `on` allows test calls at any hour. Keep it `off` on the live site |
| `SUPABASE_DB_URL` | Only on your own computer, for migrations |

### Tests

```bash
npm test                                         # rules and calculations
npm run test:db                                  # security rules, in the real database
npm run build
bash scripts/serve.sh npm run -s test:e2e        # real browser, with the real Gemini
python evals/run_evals.py                        # the 20 evaluation cases, on the live app
```

The browser tests reload the demo records.

## Evaluation results

**20 of 20 passed** on the live app on 29 December 2026: call scripts 8 of 8, school assistant 8 of 8, safety 4 of 4.

Gemini words its answers differently each time, so another run can give another result.

The cases are in [evals/golden_set.json](evals/golden_set.json) and were written before the first run. The script checks answers with its own rules, not the app's. Every answer is in [evals/results.md](evals/results.md).

## Cost per call

Measured on 28 December 2026 and priced with Google's published list.

| Step | Tokens | Until 31 Dec 2026 | From 1 Jan 2027 |
| --- | --- | --- | --- |
| Write the script | about 470 in, 120 out | $0.0008 | $0.0016 |
| Tone check | estimated 350 in, 20 out | $0.0003 | $0.0007 |
| Record about 20 seconds of voice | about 520 audio out | $0.0047 | $0.0094 |
| **One call** | | **about $0.006** | **about $0.012** |

Ringing in the app and live calls cost nothing. The same words are never recorded twice. One parent question costs an estimated $0.003 to $0.004 from January. Because the logins are public, each person can make 80 AI requests a day, and the whole app 200.

## Known limitations

- The parent's page must be open, with calls turned on. A closed page or a sleeping phone can't ring.
- A live call may fail to connect when both people are on mobile data, because the app has no paid relay server. After 20 seconds it says so and suggests Wi-Fi.
- An approved WhatsApp message opens in WhatsApp for a person to send. The app can't tell whether it was sent.
- Urdu inside many PDF files can't be read correctly. The app says so and asks for the words to be pasted.
- The assistant's code check compares numbers written as digits. An amount written in words is checked only by the AI's instructions.
- Gemini is sometimes slow. A script usually takes 5 to 15 seconds.
- A joining parent's email address is not verified, because the app has no email service.
- The Urdu voice was judged by one Urdu speaker. Google does not list Urdu among this voice model's languages.
- Two real devices on two different networks have not been tested for live calls. The tests use two browser windows with pretend microphones on one computer.
- "Someone is in the office now" can stay for up to 90 seconds after an office laptop loses power or internet.
- A teacher absence that was recorded by mistake can't be removed yet.

## Roadmap

Next: a way to remove a wrongly recorded teacher absence, and a relay server so live calls also connect on every mobile network.

Not planned for this version: payroll, exam scheduling, timetable building, online payment, calls over the telephone network, parents speaking back to the AI, sending WhatsApp or email automatically, creating Google Meet links, and more than one school.
