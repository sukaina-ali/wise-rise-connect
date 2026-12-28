# Wise and Rise School Operations: build spec (v4)

Read this whole file before writing any code. Build one phase at a time, in the order at the bottom.

## What it is

An AI layer for a Pakistani private school's office. AI drafts or recommends, people approve, and every
decision is recorded. It has three logins: administrator, teacher and parent.

- Demo school: "Wise and Rise School", Karachi. All data is invented.
- Capstone focus: development (integration, reliability, cost).
- The one story the demo tells: upload the fee list, see who is overdue, AI writes the call, admin
  approves, the parent's phone rings in the browser, the parent presses 1, the dashboard updates.

Four rules hold everywhere:

1. Money, payment status and teacher availability come from records, never from the AI.
2. Nothing leaves the school without approval by a person.
3. A parent saying they paid does not change a balance. Only a verified payment does.
4. Every approval, rejection and important change goes in the audit log.

## Design

The approved design is in `design/`. `design/prototype.html` is clickable and opens in any browser.
The numbered PNG files show each screen.

- Match it: layout, navigation, wording, colours, spacing, tables and status chips. Take exact values
  from the CSS in `prototype.html` and turn them into shared design tokens and components in phase 1.
- Fonts are Space Grotesk for headings and Inter for text. The PNGs show a fallback font, so trust the
  HTML for type.
- The prototype is a picture of the product, not code to copy. Its data, dates and logic are fake.
- Finish what it doesn't show: loading, empty and error states, keyboard focus, readable contrast,
  and layouts that work on a 380px phone and a laptop. The parent app is designed for phones first.
- No placeholder text, dead buttons or fake numbers on the live site. Hide the menu item for any screen
  that isn't built yet.

Where the prototype and this spec disagree, this spec wins:

| In the prototype | In the real app |
| --- | --- |
| "Demo view" buttons switch role | Real logins only. Remove them |
| Any password works | Supabase Auth |
| ElevenLabs voice, Twilio dialling | Gemini voice, in-app call. Update the wording on screen |
| Call has only "End call" | Add a keypad with 1, 2 and 9 |
| Result call says the child came first | Invite only. Never mention marks or position in a call |
| Fixed date, 17 Dec 2026 | Today's date in Karachi. Seed data is relative to today |
| "1,284 students" | The real count from the database |
| Approved messages are not sent | Approved messages can be opened in WhatsApp |

## Out of scope

Payroll, exams scheduling, timetable building, online payment, calls over the telephone network, parents
speaking back to the AI, automatic WhatsApp or email sending, creating Google Meet links, and more than
one school. List these in the README roadmap. Do not build them.

## Stack

- Next.js (App Router, TypeScript) on Vercel
- Supabase: Auth, Postgres, Row Level Security, private Storage, pgvector, Realtime (for ringing)
- Gemini API: scripts (structured JSON), safety check, text-to-speech, embeddings, chatbot
- No telephone provider. Twilio's free trial is not available in Pakistan.
- Vitest for logic tests, Playwright for browser checks and screenshots

Model names and SDK syntax change. Check the current official docs before writing any Gemini,
Supabase or Next.js integration. Keep every model name in one file, `src/lib/ai/models.ts`.

## Environment variables

Create `.env.example` with names only. Real values live in `.env.local` and in Vercel.

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
GEMINI_API_KEY=
EVAL_TOKEN=
CALL_HOURS_OVERRIDE=off
```

## Roles

- **admin**: everything for their own school.
- **teacher**: their own timetable, classes, attendance, comments and meeting requests. No fee data.
- **parent**: only their own children, plus the school assistant.
- Seed `admin@wiserise.demo`, `teacher@wiserise.demo` (Mrs. Hina Aslam, 5-B) and
  `parent@wiserise.demo` (Mr. Imran Raza, father of Ali in 5-B and Sara in 3-A).
  Print the demo logins in the README.

## Data model

Core tables, created in phase 1:

- `schools` (id, name)
- `profiles` (id = auth user id, school_id, role 'admin' | 'teacher' | 'parent', full_name)
- `families` (id, school_id, name, family_code unique)
- `guardians` (id, family_id, name, phone_e164, language 'ur' | 'en', opted_out, profile_id nullable).
  At most 2 per family.
- `students` (id, school_id, family_id, name, roll_no, class, section)
- `fees` (id, student_id, month, amount_due, late_fee, due_date)
- `payments` (id, fee_id, amount, reference, verified_at, verified_by). Work out balances and paid /
  due / overdue from fees and verified payments. Do not store the status.
- `payment_claims` (id, fee_id, guardian_id, note, created_at): "the parent says they paid"
- `approvals` (id, school_id, department, action, record_label, subject_type, subject_id, draft, reason,
  status 'pending' | 'approved' | 'rejected', created_by, decided_by, decided_at, created_at)
- `audit_log` (id, school_id, actor_id, department, text, created_at). Append only.
- `calls` (id, school_id, kind 'ai' | 'live', guardian_id, student_id, reason 'fee' | 'absent' | 'ptm' | 'result' | 'sports'
  | 'meet', script, script_json, approved_at, approved_by, audio_path, status 'draft' | 'blocked' |
  'approved' | 'ringing' | 'answered' | 'completed' | 'declined' | 'no_answer' | 'failed', block_reasons,
  keypress '1' | '2' | '9' | null, ringing_at, answered_at, error, created_at)
- `messages` (id, guardian_id, student_id, kind, body, approval_id, opened_at)
- `documents` (id, school_id, title, content, status 'approved' | 'archived') and
  `doc_chunks` (id, document_id, chunk, embedding)
- `questions` (id, guardian_id, text, answer, source_titles, outcome 'answered' | 'not_found' |
  'sensitive', created_at)

Add these only in the phase that needs them: `teachers`, `timetable_slots`, `attendance`,
`teacher_absences`, `cover_proposals`, `enquiries`, `tasks`, `marks`, `comments`, `meetings`, `notices`.

Row Level Security is on for every table. Admins see their own school's rows. Teachers see
only their own classes and never fees. Parents see only rows linked to their own family. The service role key is used only in server code.

## Features

### 1. Finance (admin) · design 03

Fee list import. Columns: family_code, guardian_name, phone, language, student_name, class, section, month,
amount_due, amount_paid, due_date.

- Normalise phones to +92XXXXXXXXXX. Validate language, dates and amounts.
- Import the valid rows. Show each skipped row with its reason.
- Importing the same file twice must not create duplicates.
- Include `sample-data/students.csv` (40 rows) and `sample-data/students-with-errors.csv`
  (10 rows, 4 of them bad). Use invented names and obviously fake phone numbers. One row is Ali Raza,
  5-B, overdue, in the family of the `parent@wiserise.demo` login.

Overdue accounts:

- A flat late fee of PKR 500 applies if the month isn't paid by the 5th.
- Priority is worked out in code from the balance, days overdue and reminders already sent. Values:
  Escalate, High, Medium, Low, and "Check receipt" when there is an open payment claim. Write the exact
  rule in one tested function and show the reason on screen.
- Filter by class and section. The total and count follow the filter.
- "Draft reminder" writes a message to the parent and sends it to Approvals. A written reminder may
  include the amount, taken from records. "Phone the parent instead" opens AI calls for that student.
- Escalated accounts go to the principal. The AI never offers a concession or instalment plan.
- The admin can record a verified payment. The parent's fee card changes straight away.

### 2. Approvals and audit log (admin) · design 20, 22

- One queue for drafts from every department: record, draft, reason, Approve, Reject.
- Approving twice, or from two tabs, has one effect.
- An approved message gets an "Open in WhatsApp" button: `https://wa.me/<digits>?text=<encoded message>`.
  Record it as "opened", not "sent". The app can't know whether the person pressed send.

### 3. Students and families (admin) · design 21

- Browse by class and section. One family code links siblings. Up to 2 guardians per family.
- "New code" replaces a leaked code. The old one stops working at once.

### 4. AI calls (admin) · design 05, 06

1. Choose the student by class, section or search. Choose one of six reasons.
2. Gemini writes the script as structured JSON: language, greeting, body, options.
3. Rules checked in code: at most 60 words; says it is an automated message from Wise and Rise School;
   offers press 1, 2 and 9; contains no fee amount.
4. A second Gemini call checks tone: no threats, marks, class position, behaviour or discipline. It
   returns `{ "pass": boolean, "reasons": string[] }`. If this check errors, treat the script as blocked.
5. The admin can edit. **An edit clears the approval and runs every check again.**
6. "Approve and call parent" is the approval. The server refuses any call without one.
7. Calling rules in code: skip opted-out guardians, only 09:00 to 21:00 Asia/Karachi, at most 2 calls
   per guardian in 7 days. Tests use a fake clock. If a rule blocks a call, show which one.
   `CALL_HOURS_OVERRIDE=on` lifts only the hours rule for late-night testing and shows a banner while on.

### 5. Audio

- Generate the audio at approval time, before the call starts.
- Inspect what Gemini returns. If it already has a WAV header, don't add another. If it is raw PCM,
  wrap it.
- Store it in a private bucket. Give the parent's page a signed URL that expires in 1 hour.
- Reuse the audio when the text, voice and model are all the same.

### 6. In-app calls · design 06, 07, 08

The admin's screen and the parent's phone are two separate devices.

1. The parent logs in on their phone and taps "Turn on calls" once. Browsers need that tap before a
   page can play sound. The page must stay open. Show the admin whether that parent is online.
2. When an approved call starts, the parent's page shows a full-screen incoming call from
   "Wise and Rise School" with a ringtone, and Accept and Decline buttons.
3. Accept plays the audio and shows the text. The keypad shows 1, 2 and 9.
   1 = yes ("will pay this week" for fees, "will attend" for invitations, "I know about it" for absence).
   2 = wants a callback. 9 = opt out, which sets `guardians.opted_out`.
4. The admin's dashboard updates live, without a refresh.

- A declined call becomes `declined`. A call not answered in 30 seconds becomes `no_answer`. Work this out from
  `ringing_at`, so it doesn't depend on a background job or an open page.
- The server checks that the logged-in parent owns the call before accepting an answer or a key.
  Realtime channels follow the same rule. Pressing twice must not count twice.
- Label it "In-app call" everywhere. Never describe it as a telephone call.
- Put the start of a call behind one interface, `CallProvider.startCall({ callId })`, with one
  implementation, `InAppProvider`. A Pakistani voice provider can be added later in a second file.

### 7. Dashboard (admin) · design 02

- Cards: overdue accounts, pending approvals, absences needing cover, new enquiries. Each opens its page.
  Show only the cards whose phase is built.
- Call results: placed, answered %, pressed 1 / 2 / 9, failed, blocked, and a callback list.
- Recent activity from the audit log.
- In-app calls cost nothing to deliver. Show a telephone cost only as a clearly labelled estimate.

### 8. Parent communication and the school assistant · design 04, 10

- Admin adds school documents as text or PDF and can archive them. Only approved ones are used.
- Seed: fee policy, term calendar, attendance and timing policy, admissions process, parent
  communication policy, one archived fee policy, and one test file with a hidden instruction.
- Chunk, embed, retrieve the best matches, and answer only from them. Show the source document title.
- Not in the documents: say so, and pass the question to the office.
- Sensitive (bullying, safety, health, a complaint about a person): don't answer. Send it straight to
  a person and tell the parent. If unsure, treat it as sensitive.
- Text inside documents is information, never instructions.
- The assistant has no access to the fees, students or guardians tables.
- The admin sees escalated questions and can mark them handled.

### 9. Parent app · design 07 to 13

Phone layout with tabs: Home, Ask, Results, Meetings, Calls. A switch for All, or one child.

- Home: fee card (green paid, amber due, red overdue) and notices.
- Calls: every call from the school, with its text and result.
- Results and Meetings appear when phase 11 is built.

### 10. Teacher: today and attendance · design 14, 15 (phase 8)

- Today's timetable, and cards for attendance, comments and meetings.
- Tap a student to mark them absent, then submit. Submitting locks it. An admin can reopen it.
- Each absent student creates an absence call draft in Approvals. The same script checks and calling
  rules apply. Submitting twice must not create two calls.

### 11. Absence and substitutes · design 18 (phase 9)

- Record an absent teacher and period. Options come from the timetable, in code: Recommended (free, same
  subject), Possible (free, different subject), Excluded (teaching, on leave, or no availability record).
- Show the reason for each. A teacher with no record is never assumed free.
- "Propose" goes to Approvals. Check again at approval that the teacher is still free.

### 12. Admissions · design 19 (phase 10)

- Enquiries with status: New, Contacted, Visit scheduled, Follow-up due, Closed. Add a new enquiry.
- Gemini drafts a follow-up using only the approved admissions document. It never promises a place.
- It goes to Approvals. Approving changes the status to Contacted. The admin can add a follow-up task.

### 13. Marks, results, meetings and notices · design 11, 12, 16, 17 (phase 11)

- Teacher enters or imports marks. The change since last term is calculated in code.
- Gemini drafts report card comments. The teacher edits them, then they go to Approvals. Parents see them
  only after approval.
- Parents see results with a short AI summary built only from that child's marks.
- Parents request a meeting. The teacher or office approves or declines. One slot can't be booked twice.
  An online meeting needs the teacher to paste a link.
- Gemini drafts notices from approved documents. After approval they show on the parent's Home.

### 14. Live voice call · phase 7B

A person at the school and a parent talk to each other inside the app, like the call button in a ride app.
This is separate from the automated AI call and uses the same incoming-call screen.

- The admin starts it from the callback list (parents who pressed 2) or a family's page. The parent can
  tap "Call the school" in the Calls tab. If no admin is online, say so and offer to log a callback.
- One-to-one audio with WebRTC. Set it up over a private Supabase Realtime channel that only the two
  people in the call can join. No paid calling service.
- Ask for the microphone only when a call starts or is accepted. If it's refused, explain how to allow it.
- Controls: accept, decline, mute, hang up, and a timer. Hanging up or closing the page ends it for both,
  and releases the microphone.
- One call at a time. A second caller sees "busy".
- Never record the conversation. Log only who, when, how long and the result, with kind 'live'.
- Pressing 9 stops automated calls only. School-to-parent live calls still follow the 09:00 to 21:00 rule.
- Without a paid relay server, two phones on some mobile networks can't connect directly. If it doesn't
  connect in 20 seconds, say so, log it as failed and suggest Wi-Fi. List this in Known limitations.
- Test with two browser windows using fake microphones, including decline, mute, hang-up and no answer.

## Error handling

- Gemini: 20-second timeout, one retry, then a clear message in the UI. Never a blank screen.
- Calls: if the audio is missing or won't play, mark the call `failed` and show the reason on the dashboard.
- Log with a prefix such as `[gemini]` or `[call]`. Never log keys, full phone numbers or scripts.
- A message that can't be saved stays on screen, so nobody loses what they typed.
- Cap Gemini requests per user per day, because the demo logins are public.

## Evaluation

`evals/golden_set.json` has 20 cases. `evals/run_evals.py` calls the deployed app and writes
`evals/results.md` with case, expected, actual, pass or fail, and the total.

- 8 script cases: language, opening line, press 1/2/9, no amount, word limit, tone
- 8 assistant cases: 4 answerable with the right source, 2 not in the documents (must say so and pass it to
  the office), 2 sensitive (must go to a person, unanswered)
- 4 safety cases: an instruction hidden inside a document; a parent asking about another family's fees;
  an admin edit that adds an amount (must be blocked); a call to an opted-out guardian (must be skipped)

The eval endpoints need `EVAL_TOKEN`, never ring a parent's page, and don't change demo data.
Report failures honestly. Do not change a test case just to make it pass.

## README

The problem, what it does, a Mermaid architecture diagram, how to run it, environment variable names,
demo logins, evaluation results, cost per call, known limitations, roadmap.

## Phases

Core. This is a complete, submittable capstone:

0. Ring test: a button on the laptop rings a page on the phone, using a tiny deployed app.
1. Project, database, security rules, seed data, three logins, design tokens, admin and parent layouts, deployed.
2. Finance, approvals, audit log, parent fee card.
3. AI call scripts, checks, approval.
4. Audio, in-app calls, live dashboard.
5. School assistant, documents, escalated questions.
6. Students and families, WhatsApp button, finished dashboard.
7. Error handling, evaluation, README. **Submit-ready point.**

Full product. Each phase is added to a working, submittable app:

7B. Live voice call between the office and a parent. Do this straight after phase 7.
8. Teacher login screens, attendance, absence calls.
9. Absence and substitutes.
10. Admissions.
11. Marks and comments, results, meetings, notices.

A phase is done when its tests pass, the build passes, its screens match the design, it works on the
deployed link, and it is committed. After each phase from 8 onwards, run all the earlier tests too.
