# Progress

## Now

Part B. All phases, 0 to 11, are built. An independent review of the live app is done and its
findings are fixed and live. What is left is under "For me to check", and running the evaluations once more (see Problems).
Live site: https://wise-rise-connect.vercel.app.
To run the browser tests: `npm run build`, then `bash scripts/serve.sh npm run -s test:e2e` (about 4 minutes).
Each person may make 80 AI requests a day. One full browser run uses about 55 of the app's 200.
The laptop and the live site share one database, so never run browser tests against both at once.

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

Phase 0, ring test: done. The /ring-test pages were replaced by the real calls in phase 4 and removed

Phase 1, database, security, logins, layouts: done. 29 unit tests, 10 security tests against the real database, and 8
browser tests pass; the browser tests also pass on the live site. Screens compared with the design at 1440 and 380 px

Phase 2, finance, approvals, audit log, parent fee card: done. 75 unit tests, 21 database tests and 16 browser tests
pass; the browser tests also pass on the live site (commit 23d4026). Screens compared with the design at 1440 and 380 px

Phase 3, AI call scripts, checks, approval: done. 102 unit tests, 30 database tests and 22 browser tests pass with the
real Gemini; the browser tests also pass on the live site (commit 4609b09). 12 of 12 scripts (six reasons, two languages) passed both checks, and the tone check
judged 5 of 5 trial scripts correctly. The page compared with design 05 at 1440 and 380 px

Phase 4, voice, in-app calls, live dashboard: built. 107 unit tests, 42 database tests and 27 browser tests pass on the
laptop. The whole story runs in two windows with the real Gemini script and voice: approve, ring, accept, press 1, and
the dashboard changes by itself. Screens compared with designs 02, 06, 07, 08, 09 and 13

Phase 7, evaluations and README: done. 20 of 20 cases passed on the live site (29 December, commit 17adaff). An earlier run
on the laptop also passed 20 of 20

Phase 7B, live voice call: built. 135 unit tests, 66 database tests, and 8 browser tests with two windows and pretend
microphones pass on the laptop. Both sides really receive sound. Two real devices on two networks: not tested

Phase 8, teacher login, attendance, absence calls: built. Screens compared with designs 14 and 15

Phase 9, absence and substitutes: built. Screen compared with design 18

After phases 8 and 9, on the laptop: 147 unit tests and 85 database tests pass. The browser tests were run in two parts, not in
one go. 46 passed in the first; the rest passed in the second, except the one families test (since corrected) and the phone-size
test after it, which is skipped because of it

Live site, phases 7B to 9 (29 December, commit 990c202): 57 browser tests passed. Two failed: the families test (since corrected),
and the last step, which reloads the demo records. That step ran the laptop's files, which already had phase 10's demo records while
the database did not. The step works again since phase 10's database part was applied

Phase 10, admissions: built. 161 unit tests for phases 1 to 10 and 90 database tests pass. The 4 new browser tests pass with the real
Gemini, and so do the login, finance, cover, attendance and reset ones. Screen compared with design 19. They also pass on the live site (commit 8851d9f)

Independent review, 29 December: 3 serious, 6 medium and 4 small findings. All are fixed except open sign-up in Supabase, which only
the owner can switch off. Full run on the live site (commit 4242f71): 76 browser tests passed and one families test failed
because of a badly written line in it. With the owner's yes that line was corrected, and all 4 families tests now pass on the live site. 191 unit tests and 106 database tests pass.

Phase 11, marks, comments, results, meetings, notices: built. In one full run on the laptop, 179 unit tests, 98 database tests and 69 browser
tests pass with the real Gemini. The families test failed then (since corrected), and the one after it was skipped. Screens compared with
designs 09, 11, 12, 14, 16 and 17. 20 sample comments and summaries were read by the builder: every number and direction was right.
Its 7 browser tests also pass on the live site (commit 6a71f33)

Phase 5, school assistant, documents, escalated questions: built. 126 unit tests, 48 database tests and 34 browser tests pass
on the laptop, using the real Gemini. Screens compared with designs 04 and 10

### Phase 5 plan: school assistant, documents, escalated questions

1. Database: add a document with its parts in one step, archive it, search only this school's approved parts, save a
   question, mark a question handled. Each change goes in the audit log, without the parent's words.
2. Documents: seven made-up ones from SPEC.md. Text and PDF upload. Each is split into short parts and embedded.
3. Assistant, in this order: is it sensitive (unsure counts as sensitive)? Find the best parts. Answer only from them,
   naming the document. Code checks that the named document was really one of the parts. Otherwise it goes to the office.
   The assistant's code can reach only the document search, never fees, students or guardians.
4. Screens: Parent communication for the admin (design 04) with the escalated questions, and Ask for the parent
   (design 10). A question that can't be sent stays in the box.
5. Tests: splitting, answer rules, privacy between schools and parents, and both screens in a browser.

Phase 6, students and families, joining, reset: built. 129 unit tests, 54 database tests and 39 of 40 browser tests pass on
the laptop. Screens compared with designs 21 and 02. The join page has no design, so it follows the login screen

### Phase 6 plan: students and families, joining, reset, finished dashboard

1. Students and families (design 21): choose class and section, see each family's code, children and guardians. "New code"
   asks first, then the old code stops working at once.
2. Join page: a parent gives the family code, the phone number the school already has, an email and a password. Both the code
   and the phone must match a guardian who has not joined. Wrong tries are limited. A joined parent signs in with their email.
3. Reset button for the admin on the dashboard, with a confirmation. It reloads the made-up records and keeps every login.
   A parent whose link was reset can join again with the same account. Saved search numbers are reused, so it costs nothing.
4. Dashboard: compare with design 02 once more and finish what is missing for the phases built so far.
5. Tests: codes and joining in the database, all three flows in a browser. The reset test runs last, on its own.

### Phase 7 plan: error handling, evaluation, README

1. One address, /api/eval, that needs EVAL_TOKEN. It uses the app's own code to write a script, check an edited script, answer
   a question, and say whether a call would be blocked. It saves nothing and rings nobody.
2. evals/golden_set.json: 20 cases, written before the first run. evals/run_evals.py calls the live app and checks each answer
   with its own rules, not the app's, then writes evals/results.md. A failure stays in the results.
3. Error pages for every part of the app, including the ones before sign-in, each with a way to try again.
4. README as listed in SPEC.md, with costs worked out from measured use.
5. Tests: the address refuses a missing or wrong token, and leaves calls and questions as they were.

### Phase 7B plan: live voice call

1. Database: a live call is a row in `calls` with kind 'live', who started it, which admin is in it, and the times. The
   database decides who is in the call, refuses a second call ("busy"), and never stores any sound or words.
2. A private channel for each call. Only that parent and that admin can join it. It carries the connection details (WebRTC).
   The sound goes straight between the two browsers.
3. The parent sees whether an admin is online. If nobody is, or nobody answers, the parent can ask for a callback, which
   goes on the dashboard's callback list.
4. Office: "Call" on the callback list and on Students and families, for guardians who are in the app. An incoming call shows
   on every office page. School calls follow 9 am to 9 pm.
5. Both sides: accept, decline, mute, hang up and a timer. Closing the page ends it for both. Both pages report every 20
   seconds that they are still there, so a crashed page can't leave a parent "busy".
6. No connection within 20 seconds: say so, log it as failed, suggest Wi-Fi.
7. Tests: rules and privacy in the database; two browser windows with fake microphones.

### Phase 8 plan: teacher login, attendance, absence calls

1. Database: `teachers`, `timetable_slots` (a recorded free period is a row without a class, so "no record" is different from
   "free") and `attendance` (one row per student per day). Teachers can read only students in their own classes, and still
   nothing about money, guardians or calls.
2. Submitting saves the whole class, locks it, and puts one absence call per absent child in Approvals, all in one step. The
   attendance row and its call are tied together, so submitting twice, or again after a reopening, can't make two calls.
3. Gemini then writes each script with the usual checks. If it can't, the card in Approvals says so and has a button to
   write it again. An absence is never lost because the AI was slow.
4. Approving uses the same rules as every AI call, and is refused if the absence is not from today or was corrected.
   A child marked present after a reopening has the waiting call withdrawn.
5. A guardian who opted out gets no call. The office is told to contact them another way.
6. Teacher screens: Today (design 14, only the attendance card for now) and Attendance (design 15). The office reopens a
   submitted class on Students and families.

### Phase 9 plan: absence and substitutes

1. Database: `teacher_absences` (a day, and one period or the whole day) and `cover_proposals`. One rule in the database says
   why a teacher can't take a period: on leave, absent, teaching, already covering, or nothing recorded.
2. The list of options is worked out in code from the timetable, never by the AI: Recommended, Possible, Excluded, each with
   its reason (design 18).
3. "Propose" puts one draft per lesson in Approvals. Approving checks the rule again with the teacher's row locked, so nobody
   can be given two classes at once. If they are no longer free, nothing is approved and the reason is shown.
4. The dashboard card counts today's lessons that still need cover. The substitute sees the approved cover on their Today page.
5. Demo: Ms. Amna Javed is on leave today, and Mr. Usman Shah has no record.

### Phase 10 plan: admissions

1. Database: `enquiries` (New, Contacted, Visit scheduled, Follow-up due, Closed) and `tasks`. Only admins can read them.
2. Gemini writes only the middle of a follow-up, from the approved admissions document. Code adds the greeting, the sentence
   that no place is promised, and the signature. Code refuses words that promise a place, and any number that isn't in the
   document. The note about a family is information, never an instruction.
3. The checked words are kept on the server. "Send to approval queue" sends those, not what the browser holds. Approving
   changes the status to Contacted and gives a WhatsApp link, as for fee messages.
4. A follow-up task is due in 2 days. When it is due, the enquiry shows "Follow-up due" until the office changes the status.
5. Design 19, plus a small status choice in the open enquiry, because the design has no way to change a status.
6. Dashboard card "New enquiries".

### Phase 11 plan: marks, comments, results, meetings, notices

1. Marks: the teacher types marks or loads a CSV for a class they teach, checks them, then saves. The change since last term is
   worked out in code (design 16).
2. Comments: Gemini drafts one for each child from that child's marks. Code refuses a number that isn't theirs, and "improved" or
   "dropped" when the marks say otherwise. The teacher edits, then sends the set to Approvals. Parents see comments only after
   approval. While a set waits or is published, marks and comments are locked; the teacher can take a published set back to
   correct it.
3. Results tab (design 11): marks, a short AI summary from that child's marks only, checked the same way and kept until the marks
   change, and the teacher's comment.
4. Meetings (designs 12 and 17): a parent asks for a slot after school on a school day. The database allows one request for a slot.
   The teacher or the office approves or declines. An online meeting needs a link.
5. Notices: on Parent communication the office gives a topic, Gemini drafts from the approved documents, then Approvals. An
   approved notice shows on the parent's Home, for the whole school or for one class.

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
- The parent's keypad shows the parent's words ("Call me back"); the office sees the same key as "Wants a callback".
- Only the first key counts in a call. If a parent presses 1 and then wants to opt out, they press 9 on the next call.
- An answered call whose page was simply closed shows as Completed after 10 minutes.
- The live connection carries only a call's id and status. Names, words and recordings are always read from the server.
- Correction: commit de3d60d changed one line of an older test (tests/db/rls.test.ts, the audit log one) to stop it
  clashing with other tests. BUILD.md says not to change a test to make it pass, so the original line is back and that
  file now runs by itself after the other database tests.
- Suggestion, not built: a "Done" button on the callback list. SPEC.md asks only for the list.
- The assistant's answer is shown only if every number in it is in the document it names, or in this week's dates.
  Anything else goes to the office.
- Questions the admin tries out on Parent communication are not saved or passed on. A small "Archive" link was added to each
  document, because SPEC.md asks for archiving and the design has no button for it.
- The Ask page has a box for typing, which design 10 does not show. The example questions disappear after the first question.
- One line in a new phase 5 test was reworded to satisfy the type checker. What it checks is the same.
- Joining needs the family code and the phone number the school already has for that guardian, because short codes such as
  WR-F-1042 can be guessed. After 10 wrong tries in an hour, that network must wait. New codes are 6 random letters and numbers.
- A joining parent's email address is not checked by sending an email. The app has no email service.
- Resetting the demo keeps all logins. A parent who had joined sees a form to link their family again.
- If Gemini has not answered after 7 seconds, the app asks a second time and uses whichever answer comes first. On the night
  of 28 December the same small request took between 2 and 13 seconds.
- Students and families also shows each guardian's name and phone number, so the office can help a parent who can't join.
- Live call: the parent sees "Someone is in the office now" when an admin has any office page open. All office pages ring,
  and the first admin to answer gets the call. Any admin's "Decline" ends the ringing for the whole office.
- Live call: a parent may call the school at any hour an admin is online. Only calls from the school follow 9 am to 9 pm.
- "Ask for a callback" adds the parent to the callback list, once an hour at most.
- The "Call results" numbers on the dashboard count automated calls only. Live calls are in the call log.
- Live calls use Google's free address-finding (STUN) server. It sees internet addresses, never sound or names.
- The demo timetable has lessons on all seven days, so the demo also works at a weekend.
- The teacher's day shows the sixth period too, because the records have it.
- An absence makes one call draft for each child. Reopening the class and correcting the mistake withdraws a wrong one.
- "Someone is in the office now" uses our own list of open office windows. Supabase's list was sometimes late or lost. If an
  office laptop loses power, the sign can stay for up to 90 seconds.
- The browser tests clear that list before the live call tests, because the test before may stop its browser without closing
  the page. Without this, "with no admin online" failed in one full run. The test itself was not changed.
- Absence and substitutes also has a short "Away today" list, so the dashboard card leads to the lesson that needs cover.
- Phase 9's tests were written before its code but were not committed separately while failing.
- Admissions: the open enquiry has a small status choice, because the design has no way to change a status. Choosing a status
  finishes the follow-up task. "Follow-up due" appears by itself on the day a task is due, 2 days after it was created.
- Admissions: approving a follow-up makes a new enquiry Contacted. A booked visit keeps its status.
- Admissions: code, not Gemini, writes the greeting, the signature and the sentence that a place can't be promised.
- One new phase 11 unit test compared "22 Dec 2026" with "22 December 2026", which could never match. It was corrected before it was
  committed. It now compares the full date.
- Results: parents see marks as soon as the teacher saves them, as in design 11. Comments wait for approval. The page tells the teacher.
- Results: the AI summary is shown to the parent without a separate approval, as in design 11 and SPEC.md. Code refuses a number that is not
  the child's, a wrong "improved" or "dropped", an unkind word, and he or she, because the app knows only a name.
- Comments: a teacher can take a published set back to correct it. Parents then see no comment until it is approved again.
- Marks and comments has buttons to choose a class and to edit marks, which design 16 does not show.
- Meetings: the times are 3:30 pm and 4:00 pm on the next school days. A request holds its time until it is declined. The way to
  meet is called "Online", not "Online (Google Meet)", because any https link works.
- Meetings and notices for the office are on Parent communication, because the design has no page for them.
- The "Tomorrow" card in design 09 was not built. SPEC.md asks only for the fee card and notices on Home.
- One phase 11 database test was corrected after it failed once. It should ask twice for the same meeting time, but read the clock
  twice, so the times could differ by a millisecond. It now reads the clock once. What it expects is the same.
- Review: a fee draft can't be approved when what the family owes has changed since. A message approved before a payment loses its
  WhatsApp button, because the amount in it is wrong.
- Review: a replaced family code is remembered only so that a fee list with the old code still finds the same family. It lets nobody join.
- Review: when the assistant fails or the daily AI limit is used up, the parent's question still goes to the office, marked Sensitive,
  because nobody checked it. One parent can send 100 questions a day.
- Review: "No payment found" was added in Finance, so "I have paid" can be answered. No balance changes, and the parent can say it again.
- Review: a call script may have a year only straight after a month. Any other number from 100 up counts as an amount.
- tests/e2e/families.spec.ts, line 60, was corrected with the owner's yes. It looked for the only "alert" on the page, but Next.js always
  adds a hidden one. It still checks that the old code is refused with the same words.
- Suggestion, not built: a way to remove a teacher absence that was recorded by mistake.
- 29 December: the sign-in page shows the demo password, with the owner's yes, because the owner could not sign in. The design's
  picture says "Any password for the demo", which is not true of real logins. The line is hidden under "Use my own email".

## Problems

- The live site refuses calls outside 9 am to 9 pm Karachi time, as it should. Late-night live tests place their test calls
  directly in the database, so writing, approving and ringing with the real voice in one go is not yet proven on the live
  site. It passes on the laptop. Run the live tests again between 9 am and 9 pm.
- The evaluations (20 of 20) ran before the review's fixes, which made two number checks stricter. They were not run again, because
  the daily AI limit had too little left. 12 new scripts, all six reasons in both languages, passed the new check.
  To run them again on another day: `python evals/run_evals.py`.
- A live call may not connect when both people are on mobile data, because that needs a paid relay server. The app says so
  after 20 seconds, logs the call as failed and suggests Wi-Fi.
- Once, with three jobs running on the laptop, the parent's sign-in hung for a minute. Five repeats were fine (1.4 seconds).
- The laptop's connection to Supabase dropped for a moment twice on 29 December. Each time three database tests hung for 20 seconds.
  The next runs passed, 90 of 90 twice, with no slow request out of 722. The cause is not proven.
- Urdu text inside many PDFs comes out backwards. The app refuses such a PDF and asks the admin to paste the words.
- The laptop's C: drive has only about 3 GB free.
- Settled: the owner approved the Urdu voice, the Gemini key is a paid one, and the school's name was heard correctly in
  eight of eight recordings.

## For me to check

- Done on 29 December: the owner uploaded the demo video, https://youtu.be/KsGkyZG5Klk. The link is at the top of the README. It answers
  without signing in. Playing it all the way through on YouTube was not checked by Claude.
- Done on 29 December: the owner made the GitHub repo public. Checked signed out: the page, the README and a copy of the code all open.
  No keys were found in the repo or its history.
- Ring your real phone, between 9 am and 9 pm. On the phone, open the live site, sign in as the parent and tap "Turn on
  calls". On the laptop, sign in as the admin, open AI calls, choose Ali Raza (Class 5, Section B) and Fee reminder, tap
  "Generate script", then "Approve and call parent". Check that the phone rings aloud, the Urdu voice is clear, and
  pressing 1 shows on the laptop's dashboard. A parent can get only 2 automated calls in 7 days.
- Switch off open sign-up in Supabase, which this app does not need. The review found no data exposed by it. Open supabase.com, your
  project, then Authentication, then "Sign In / Providers", turn off "Allow new users to sign up", and save. Parents can still
  join with their family code, because the server makes their login.
- Try a live call with two real devices. Sign in as the admin on the laptop and as the parent on the phone. On the phone open
  Calls and tap "Call the school". Allow the microphone on both and tap Accept on the laptop. Check that you hear each other.
  Then try once more with the phone on mobile data instead of Wi-Fi.
