import { createHash } from 'node:crypto'
import { addDays, addMonths, latestDueMonth, longDay, shortDay } from '../dates.ts'
import { isOpen, meetingSlots } from '../meetings/slots.ts'
import { LAST_TERM, SUBJECTS, TERM } from '../results/marks.ts'
import { feeMessage } from '../finance/messages.ts'
import { DEMO_SCHOOL_ID } from './accounts.ts'

// Everything here is invented. Dates are worked out from today, so the demo never looks old.

const CLASSES = ['3', '4', '5', '6', '7', '8']
const SECTIONS = ['A', 'B', 'C']
const FEE: Record<string, number> = { 3: 7000, 4: 8000, 5: 8500, 6: 8500, 7: 8500, 8: 9000 }

const FIRST = ['Ayaan', 'Zoya', 'Rayyan', 'Hania', 'Ibrahim', 'Minahil', 'Zain', 'Eman', 'Moiz', 'Laiba', 'Taha', 'Anaya',
  'Shayan', 'Mahnoor', 'Arham', 'Kinza', 'Talha', 'Rida', 'Huzaifa', 'Sana', 'Faris', 'Iqra', 'Haris', 'Aiza', 'Rohan', 'Maham', 'Junaid']
const LAST = ['Sheikh', 'Mirza', 'Ansari', 'Chaudhry', 'Baig', 'Hashmi', 'Rizvi', 'Memon', 'Abbasi', 'Lodhi', 'Farooqi']
const MEN = ['Asif', 'Kashif', 'Tahir', 'Naveed', 'Salman', 'Waqas', 'Imtiaz', 'Rashid', 'Yasir']
const WOMEN = ['Nadia', 'Rubina', 'Shabana', 'Samina', 'Uzma', 'Farzana', 'Lubna', 'Tahira']

// Children named in the design, with their guardians. The same family name joins brothers and sisters.
type Named = { name: string; guardian: string; family?: string }
const NAMED: Record<string, Named[]> = {
  '5B': [
    { name: 'Ali Raza', guardian: 'Mr. Imran Raza', family: 'raza' },
    { name: 'Saad Qureshi', guardian: 'Mrs. Nadia Qureshi' },
    { name: 'Areeba Khan', guardian: 'Mr. Kashif Khan', family: 'khan' },
    { name: 'Daniyal Butt', guardian: 'Mrs. Rubina Butt' },
    { name: 'Ayesha Malik', guardian: 'Mr. Tahir Malik', family: 'malik' },
    { name: 'Hassan Ali', guardian: 'Mrs. Shabana Ali' },
  ],
  '3A': [
    { name: 'Sara Raza', guardian: 'Mr. Imran Raza', family: 'raza' },
    { name: 'Bilal Ahmed', guardian: 'Mrs. Saima Ahmed' },
  ],
  '4A': [{ name: 'Hamdan Malik', guardian: 'Mr. Tahir Malik', family: 'malik' }],
  '4C': [{ name: 'Zainab Shah', guardian: 'Mr. Kamran Shah' }],
  '6B': [{ name: 'Maryam Iqbal', guardian: 'Mrs. Shazia Iqbal' }],
  '7A': [
    { name: 'Hamza Siddiqui', guardian: 'Mr. Nadeem Siddiqui' },
    { name: 'Usman Tariq', guardian: 'Mrs. Sana Tariq' },
  ],
  '8A': [{ name: 'Faizan Khan', guardian: 'Mr. Kashif Khan', family: 'khan' }],
}
const UNPAID_MONTHS: Record<string, number> = {
  'Maryam Iqbal': 3, 'Hamza Siddiqui': 2, 'Ali Raza': 1, 'Zainab Shah': 1, 'Usman Tariq': 1, 'Bilal Ahmed': 1,
}
const REMINDERS: Record<string, number> = { 'Maryam Iqbal': 3, 'Hamza Siddiqui': 2, 'Zainab Shah': 1 }
const SAYS_PAID = 'Zainab Shah'
const OPTED_OUT = 'Mr. Tahir Malik'

// Who teaches which class in periods 1 to 6, as in the design. A dash is a recorded free period. Mr. Usman Shah has no record.
// Every day of the week is filled, so the demo also works at a weekend.
const TEACHERS: [name: string, subject: string, looksAfter: string, day: string][] = [
  ['Mrs. Hina Aslam', 'English', '5B', '5B 5A 5B - 6A -'], ['Mr. Kamran Ali', 'Maths', '6B', '6B 7A - 5B - 8A'],
  ['Mr. Faraz Ahmed', 'English', '7B', '6A - - 7B 8B -'], ['Ms. Nida Pervez', 'Maths', '4A', '- - 4A - 3A -'],
  ['Ms. Sadia Noor', 'Urdu', '5A', '- 5B 5A - - 5B'], ['Ms. Amna Javed', 'English', '3B', '- - - - - -'], ['Mr. Usman Shah', 'Science', '', ''],
]

// Marks last term and this term. The design's children have the design's marks; the others get made-up ones that never change.
const MARKS: Record<string, [before: number, now: number]> = {
  'Ali Raza/English': [80, 71], 'Ali Raza/Maths': [85, 88], 'Ali Raza/Science': [82, 84], 'Ali Raza/Urdu': [78, 79], 'Saad Qureshi/English': [82, 84], 'Areeba Khan/English': [58, 66],
  'Daniyal Butt/English': [88, 90], 'Ayesha Malik/English': [79, 77], 'Hassan Ali/English': [65, 59],
  'Sara Raza/English': [88, 90], 'Sara Raza/Maths': [75, 76], 'Sara Raza/Science': [80, 82], 'Sara Raza/Urdu': [84, 85],
}

/** The same name always gives the same id, so links keep working after a reset. */
export function demoId(...parts: (string | number)[]) {
  const h = createHash('sha256').update(`wise-and-rise:${parts.join(':')}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}

export function buildDemoData({ today, ids }: { today: string; ids: { admin: string; parent: string; teacher?: string } }) {
  const families: { id: string; school_id: string; name: string; family_code: string }[] = []
  const guardians: { id: string; family_id: string; name: string; phone_e164: string; language: 'ur' | 'en'; opted_out: boolean; profile_id: string | null }[] = []
  const students: { id: string; school_id: string; family_id: string; name: string; roll_no: string; class: string; section: string }[] = []
  const fees: { id: string; student_id: string; month: string; amount_due: number; late_fee: number; due_date: string }[] = []
  const payments: { id: string; fee_id: string; amount: number; reference: string; paid_on: string; verified_at: string; verified_by: string }[] = []

  const addGuardian = (familyId: string, name: string, language: 'ur' | 'en') => guardians.push({
    id: demoId('guardian', familyId, name), family_id: familyId, name,
    phone_e164: `+92399${String(guardians.length + 1).padStart(7, '0')}`, language,
    opted_out: name === OPTED_OUT, profile_id: name === 'Mr. Imran Raza' ? ids.parent : null,
  })

  const lastMonth = latestDueMonth(today)
  let made = 0
  for (const cls of CLASSES) for (const section of SECTIONS) for (let i = 0; i < 6; i++) {
    let child = NAMED[cls + section]?.[i]
    if (!child) {
      const last = LAST[(made * 3 + Math.floor(made / FIRST.length)) % LAST.length]
      child = { name: `${FIRST[made % FIRST.length]} ${last}`, guardian: made % 2 ? `Mrs. ${WOMEN[made % WOMEN.length]} ${last}` : `Mr. ${MEN[made % MEN.length]} ${last}` }
      made++
    }
    const surname = child.name.split(' ')[1]
    const familyId = demoId('family', child.family ?? child.name)
    if (!families.some((f) => f.id === familyId)) {
      const n = families.length
      families.push({ id: familyId, school_id: DEMO_SCHOOL_ID, name: `${surname} family`, family_code: child.family === 'raza' ? 'WR-F-1042' : `WR-F-${2101 + n * 7}` })
      addGuardian(familyId, child.guardian, n % 5 === 4 ? 'en' : 'ur')
      if (n % 3 === 1 && child.family !== 'raza') {
        addGuardian(familyId, child.guardian.startsWith('Mr.') ? `Mrs. ${WOMEN[(n + 3) % WOMEN.length]} ${surname}` : `Mr. ${MEN[(n + 4) % MEN.length]} ${surname}`, 'ur')
      }
    }
    const studentId = demoId('student', child.name)
    students.push({ id: studentId, school_id: DEMO_SCHOOL_ID, family_id: familyId, name: child.name, roll_no: String(i + 1).padStart(2, '0'), class: cls, section })

    for (let back = 2; back >= 0; back--) {
      const month = addMonths(lastMonth, -back)
      const feeId = demoId('fee', child.name, back)
      fees.push({ id: feeId, student_id: studentId, month, amount_due: FEE[cls], late_fee: 500, due_date: addDays(month, 4) })
      if (back < (UNPAID_MONTHS[child.name] ?? 0)) continue
      const paidOn = addDays(month, (students.length + back) % 4)
      payments.push({ id: demoId('payment', child.name, back), fee_id: feeId, amount: FEE[cls], reference: `CH-${month.slice(2, 4)}${month.slice(5, 7)}-${String(students.length).padStart(4, '0')}`, paid_on: paidOn, verified_at: `${paidOn}T11:00:00+05:00`, verified_by: ids.admin })
    }
  }

  const yesterday = addDays(today, -1)
  const child = (name: string) => {
    const student = students.find((s) => s.name === name)!
    return { student, guardian: guardians.find((g) => g.family_id === student.family_id)! }
  }
  const messages = Object.entries(REMINDERS).flatMap(([name, count]) => {
    const { student, guardian } = child(name)
    const months = fees.filter((f) => f.student_id === student.id).slice(-UNPAID_MONTHS[name]).map((f) => f.month)
    const body = feeMessage('reminder', guardian.language, { guardian: guardian.name, student: name, class: student.class, section: student.section, balance: months.length * (FEE[student.class] + 500), months })
    return Array.from({ length: count }, (_, i) => {
      const at = `${addDays(today, -1 - i * 9)}T10:${10 + i}:00+05:00`
      return { id: demoId('message', name, i), guardian_id: guardian.id, student_id: student.id, kind: 'fee_reminder', body, opened_at: at, created_at: at }
    })
  })
  // Earlier calls, so the call log, the dashboard and the parent's Calls tab have something to show. None of them has a recording.
  const calls = ([
    ['Ali Raza', 'ptm', 18, 'completed', '1', 'السلام علیکم محترم عمران رضا صاحب۔ یہ وائز اینڈ رائز اسکول کا خودکار پیغام ہے۔ علی کی والدین اور اساتذہ کی میٹنگ میں آپ مدعو ہیں۔ شرکت کے لیے 1، کال بیک کے لیے 2، اور خودکار کالز بند کرنے کے لیے 9 دبائیے۔'],
    ['Ayesha Malik', 'ptm', 18, 'completed', '9', ''], ['Daniyal Butt', 'ptm', 17, 'no_answer', null, ''], ['Areeba Khan', 'ptm', 17, 'completed', '1', ''],
    ['Saad Qureshi', 'meet', 3, 'completed', '2', ''], ['Hassan Ali', 'sports', 2, 'declined', null, ''], ['Daniyal Butt', 'sports', 2, 'blocked', null, ''],
  ] as const).map(([name, reason, ago, status, keypress, words], i) => {
    const { student, guardian } = child(name), at = (seconds: number) => new Date(Date.parse(`${addDays(today, -ago)}T${status === 'blocked' ? 21 : 11}:${10 + i * 3}:00+05:00`) + seconds * 1000).toISOString()
    const rang = status !== 'blocked', first = name.split(' ')[0], purpose = { ptm: `You are invited to ${first}’s parent-teacher meeting.`, meet: `${first}’s class teacher would like to meet you.`, sports: `You are invited to Sports Day, where ${first} will take part.` }[reason]
    return {
      id: demoId('call', name, reason), school_id: DEMO_SCHOOL_ID, kind: 'ai', guardian_id: guardian.id, student_id: student.id, reason, status, keypress,
      script: words || `Assalam-o-alaikum ${guardian.name}. This is an automated message from Wise and Rise School. ${purpose} Press 1 if you will come, press 2 for a call back, or press 9 to stop automated calls.`,
      block_reasons: rang ? [] : ['Calls are allowed only from 9 am to 9 pm in Karachi.'], approved_at: rang ? at(0) : null, approved_by: rang ? ids.admin : null, checked_at: at(0),
      ringing_at: rang ? at(12) : null, answered_at: status === 'completed' ? at(20) : null, created_at: at(0),
    }
  })
  const claimed = child(SAYS_PAID)
  const payment_claims = [{
    id: demoId('claim', SAYS_PAID), fee_id: fees.findLast((f) => f.student_id === claimed.student.id)!.id, guardian_id: claimed.guardian.id,
    note: '', created_at: `${yesterday}T18:20:00+05:00`,
  }]

  const audit = (key: string, department: string, text: string, created_at: string) =>
    ({ id: demoId('audit', key), school_id: DEMO_SCHOOL_ID, actor_id: ids.admin, department, text, created_at })
  const audit_log = [
    audit('sara', 'Finance', 'Payment verified by administrator: Sara Raza, Class 3-A, PKR 7,000', `${yesterday}T08:15:00+05:00`),
    audit('fees', 'Finance', `Fee records checked for ${students.length} students`, `${addDays(today, -2)}T09:30:00+05:00`),
    audit('codes', 'Records', `Family codes issued to ${families.length} families`, `${addDays(today, -3)}T15:05:00+05:00`),
  ]
  const teachers = TEACHERS.map(([name, subject, own]) => ({
    id: demoId('teacher', name), school_id: DEMO_SCHOOL_ID, name, subject, class: own[0] ?? null, section: own[1] ?? null, profile_id: name === 'Mrs. Hina Aslam' ? ids.teacher || null : null,
  }))
  const timetable_slots = TEACHERS.flatMap(([name, subject, , day]) => (day ? day.split(' ') : []).flatMap((where, i) => [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    id: demoId('slot', name, weekday, i + 1), school_id: DEMO_SCHOOL_ID, teacher_id: demoId('teacher', name), weekday, period: i + 1,
    class: where === '-' ? null : where[0], section: where === '-' ? null : where[1], subject: where === '-' ? null : subject,
  }))))
  const teacher_absences = [{ id: demoId('absence', 'amna'), school_id: DEMO_SCHOOL_ID, teacher_id: demoId('teacher', 'Ms. Amna Javed'), day: today, period: null as number | null }]
  // The next Saturday, for the booked campus visit.
  const saturday = Array.from({ length: 7 }, (_, i) => addDays(today, i + 1)).find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 6)!
  const enquiries = ([
    ['Mrs. Sana Khalid', 'Ayan', '3', 'Asked about admission test dates', 'new'], ['Mr. Adeel Hussain', 'Fatima', '6', 'Moving from Lahore in January', 'contacted'],
    ['Mrs. Rabia Anwar', 'Hadi', '4', `Campus visit booked for ${shortDay(saturday)}`, 'visit'], ['Mr. Tariq Mehmood', 'Zara', '8', 'Asked about O Level subject choices', 'contacted'],
  ] as const).map(([guardian_name, child_name, cls, note, status], i) => ({
    id: demoId('enquiry', child_name), school_id: DEMO_SCHOOL_ID, guardian_name, phone_e164: `+92399700000${i + 1}`, child_name, class: cls, note, status, created_at: `${addDays(today, -1 - i * 2)}T10:20:00+05:00`,
  }))
  const tasks = [{ id: demoId('task', 'Zara'), school_id: DEMO_SCHOOL_ID, enquiry_id: demoId('enquiry', 'Zara'), due_on: today, created_by: ids.admin }]
  const marks = students.flatMap((s) => SUBJECTS.flatMap((subject) => {
    const n = parseInt(demoId('mark', s.name, subject).slice(0, 6), 16), before = 55 + (n % 38), [last, now] = MARKS[`${s.name}/${subject}`] ?? [before, before - 6 + (Math.floor(n / 50) % 13)]
    return [{ id: demoId('mark', s.name, subject, 0), school_id: DEMO_SCHOOL_ID, student_id: s.id, subject, term: LAST_TERM, score: last }, { id: demoId('mark', s.name, subject, 1), school_id: DEMO_SCHOOL_ID, student_id: s.id, subject, term: TERM, score: now }]
  }))
  const comment_sets = [{ id: demoId('comments', '3A'), school_id: DEMO_SCHOOL_ID, teacher_id: demoId('teacher', 'Ms. Amna Javed'), class: '3', section: 'A', subject: 'English', term: TERM, status: 'published' }]
  const comments = [{ id: demoId('comment', 'Sara Raza'), set_id: comment_sets[0].id, student_id: child('Sara Raza').student.id, body: 'Sara reads with confidence and helps others in class.' }]
  const saad = child('Saad Qureshi')
  const meetings = [{ id: demoId('meeting', 'saad'), school_id: DEMO_SCHOOL_ID, guardian_id: saad.guardian.id, student_id: saad.student.id, teacher_id: demoId('teacher', 'Mrs. Hina Aslam'), mode: 'in_person', starts_at: meetingSlots(today)[0], reason: 'Reading progress', created_at: `${yesterday}T17:40:00+05:00` }]
  // Two class notices, on the next school days.
  const openDays = Array.from({ length: 90 }, (_, i) => addDays(today, i + 2)).filter(isOpen)
  const notices = ([['5', 'B', 'Story writing competition', `Entries due ${longDay(openDays[3])}`], ['3', 'A', 'Bring a small plant for science', longDay(openDays[1])]] as const).map(([cls, section, title, body], i) => ({
    id: demoId('notice', title), school_id: DEMO_SCHOOL_ID, class: cls, section, title, body, status: 'published', created_by: ids.admin, published_at: `${addDays(today, -5 - i)}T09:00:00+05:00`,
  }))
  return { teachers, timetable_slots, teacher_absences, enquiries, tasks, marks, comment_sets, comments, meetings, notices, families, guardians, students, fees, payments, payment_claims, messages, calls, audit_log }
}
