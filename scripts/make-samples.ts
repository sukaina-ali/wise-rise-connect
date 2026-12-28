// Writes the two sample fee lists. The names are invented and the phone numbers are fake.
import { writeFileSync } from 'node:fs'
import { buildDemoData } from '../src/lib/demo/seed.ts'

const header = 'family_code,guardian_name,phone,language,student_name,class,section,month,amount_due,amount_paid,due_date'
const FEE: Record<string, number> = { 3: 7000, 4: 8000, 5: 8500, 6: 8500, 7: 8500, 8: 9000 }
const demo = buildDemoData({ today: '2026-12-28', ids: { admin: '', parent: '' } })
const local = (phone: string) => `0${phone.slice(3, 6)} ${phone.slice(6)}`
const unpaid = ['Ali Raza', 'Zainab Shah', 'Bilal Ahmed']

// Ten children the school already has, then thirty new ones.
const known = ['Ali Raza', 'Sara Raza', 'Saad Qureshi', 'Areeba Khan', 'Daniyal Butt', 'Ayesha Malik', 'Hassan Ali', 'Zainab Shah', 'Bilal Ahmed', 'Faizan Khan'].map((name) => {
  const s = demo.students.find((x) => x.name === name)!, f = demo.families.find((x) => x.id === s.family_id)!, g = demo.guardians.find((x) => x.family_id === f.id)!
  return [f.family_code, g.name, local(g.phone_e164), g.language, name, s.class, s.section, '2026-12', FEE[s.class], unpaid.includes(name) ? 0 : FEE[s.class], '2026-12-05']
})
const first = ['Abeer', 'Danish', 'Esha', 'Fahad', 'Gulrukh', 'Hadiya', 'Ismail', 'Javeria', 'Kabir', 'Laraib', 'Mustafa', 'Nimra', 'Osama', 'Parisa', 'Qasim']
const last = ['Dar', 'Gill', 'Janjua', 'Kiani', 'Niazi', 'Paracha', 'Soomro']
const added = Array.from({ length: 30 }, (_, i) => {
  const surname = last[(i * 2 + Math.floor(i / 15)) % 7], cls = String(3 + (i % 6))
  return [`WR-F-${5001 + i}`, `${i % 2 ? 'Mrs.' : 'Mr.'} ${['Arif', 'Bushra', 'Adnan', 'Saima', 'Faisal', 'Huma'][i % 6]} ${surname}`, `0399 01${String(i + 1).padStart(5, '0')}`,
    i % 4 === 3 ? 'en' : 'ur', `${first[i % 15]} ${surname}`, cls, 'ABC'[Math.floor(i / 6) % 3], '2026-12', FEE[cls], i % 6 === 2 ? 0 : FEE[cls], '2026-12-05']
})
writeFileSync('sample-data/students.csv', [header, ...[...known, ...added].map((r) => r.join(','))].join('\n') + '\n')

const mixed = added.slice(0, 10).map((r) => [...r])
mixed[2][2] = '12345'
mixed[4][3] = 'fr'
mixed[6][10] = '2026-13-05'
mixed[8][8] = 'eight thousand'
writeFileSync('sample-data/students-with-errors.csv', [header, ...mixed.map((r) => r.join(','))].join('\n') + '\n')
