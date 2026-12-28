import Link from 'next/link'
import { Chip } from '@/components/chip'
import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { dayInKarachi, longDay } from '@/lib/dates'
import { coverOptions } from '@/lib/teaching/cover'
import { PERIOD_TIMES } from '@/lib/teaching/day'
import { schoolDay } from '@/lib/teaching/school-day'
import { AbsenceForm } from './absence-form'
import { Propose } from './propose'

const TONE = { Recommended: 'green', Possible: 'amber', Excluded: 'red' } as const

export default async function AbsencePage({ searchParams }: { searchParams: Promise<{ teacher?: string; period?: string }> }) {
  await requireRole('admin')
  const today = dayInKarachi(new Date()), [day, query] = await Promise.all([schoolDay(today), searchParams])
  if (!day.teachers.length) return (
    <>
      <PageHeader title="Absence and substitutes" sub="Find cover for an absent teacher from the timetable" />
      <div className="card body-text muted">No teachers are recorded yet, so there is no timetable to search.</div>
    </>
  )
  const name = (id: string) => day.teachers.find((t) => t.id === id)?.name ?? ''
  const period = PERIOD_TIMES[Number(query.period) - 1] ? Number(query.period) : 1
  const chosen = day.teachers.find((t) => t.id === query.teacher)
  const away = (id: string, p: number) => day.absences.some((a) => a.teacher_id === id && (a.period === null || a.period === p))
  const shown = chosen && away(chosen.id, period) ? chosen : null
  const { lesson, options } = shown ? coverOptions(day, shown.id, period) : { lesson: null, options: [] }
  const settled = (cls: string, section: string, p: number) => day.proposals.find((x) => x.period === p && x.class === cls && x.section === section)
  const current = lesson && settled(lesson.class, lesson.section, period)
  const lessons = day.slots.filter((s) => s.class && away(s.teacher_id, s.period)).sort((a, b) => a.period - b.period)
  const onLeave = day.absences.filter((a) => a.period === null).map((a) => name(a.teacher_id))
  return (
    <>
      <PageHeader title="Absence and substitutes" sub="Find cover for an absent teacher from the timetable" />
      <AbsenceForm key={`${shown?.id}-${period}`} teachers={day.teachers} teacher={(chosen ?? day.teachers[0]).id} period={period} today={longDay(today)}>
        {shown && !lesson && <p className="cover-line">{shown.name} has no class in period {period}, so no cover is needed.</p>}
        {shown && lesson && (
          <>
            <p className="cover-line">{shown.name} teaches Class {lesson.class}-{lesson.section} {lesson.subject} in period {period}. Cover options:</p>
            {current && <p className="notice">{current.status === 'approved' ? `${current.teachers.name} covers this lesson. It was approved.` : `${current.teachers.name} is proposed and waits in Approvals. To choose someone else, reject that draft first.`}</p>}
            <div className="table-wrap">
              <table className="table table-stack">
                <thead><tr><th style={{ width: '26%' }}>Teacher</th><th style={{ width: '14%' }}>Subject</th><th style={{ width: '16%' }}>Result</th><th style={{ width: '30%' }}>Reason from timetable</th><th style={{ width: '14%' }}>Action</th></tr></thead>
                <tbody>
                  {options.map((o) => (
                    <tr key={o.id}>
                      <td><b>{o.name}</b></td><td>{o.subject}</td><td><Chip tone={TONE[o.result]}>{o.result}</Chip></td><td className="ink-2">{o.why}</td>
                      <td>{o.result !== 'Excluded' && <Propose teacher={shown.id} period={period} substitute={o.id} name={o.name} state={!current ? 'open' : current.substitute_id === o.id && current.status === 'proposed' ? 'proposed' : 'closed'} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small muted">The AI only recommends. Nobody is assigned until you approve, and a teacher with no availability record is never assumed free.</p>
          </>
        )}
      </AbsenceForm>
      {(lessons.length > 0 || onLeave.length > 0) && (
        <section className="card stack-10" aria-label="Away today">
          <h2 className="label">Away today</h2>
          {onLeave.length > 0 && <p className="small">On leave: {onLeave.join(', ')}</p>}
          <ul className="activity">
            {lessons.map((s) => {
              const p = settled(s.class!, s.section!, s.period), isShown = shown?.id === s.teacher_id && s.period === period
              return (
                <li key={`${s.teacher_id}${s.period}`}>
                  <span><b>{name(s.teacher_id)}</b> · period {s.period}, {s.class}-{s.section} {s.subject}</span>
                  <span className="callback-side">
                    <Chip tone={!p ? 'red' : p.status === 'approved' ? 'green' : 'amber'}>{!p ? 'Needs cover' : p.status === 'approved' ? 'Covered' : 'Waiting for approval'}</Chip>
                    {!p && !isShown && <Link href={`/admin/absence?teacher=${s.teacher_id}&period=${s.period}`}>Find cover</Link>}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </>
  )
}
