import Link from 'next/link'
import { PageHeader } from '@/components/page-header'
import { requireRole } from '@/lib/auth'
import { TERM } from '@/lib/results/marks'
import { lessonMarks, myLessons } from '@/lib/results/service'
import { myTeacher } from '@/lib/teaching/service'
import { MarksDesk } from './marks-desk'

// Drafting a whole class can take two Gemini requests.
export const maxDuration = 60

export default async function MarksPage({ searchParams }: { searchParams: Promise<{ class?: string }> }) {
  await requireRole('teacher')
  const teacher = await myTeacher(), lessons = teacher ? await myLessons(teacher) : [], { class: wanted } = await searchParams
  const key = (l: { class: string; section: string }) => `${l.class}-${l.section}`
  const lesson = lessons.find((l) => key(l) === wanted) ?? lessons[0]
  if (!lesson) return (
    <>
      <PageHeader title="Marks and comments" sub={TERM} />
      <div className="card body-text muted">No class is recorded for you in the timetable yet, so there are no marks to enter.</div>
    </>
  )
  const { status, students } = await lessonMarks(lesson)
  return (
    <>
      <PageHeader title="Marks and comments" sub={`${TERM} · ${lesson.subject} · Class ${key(lesson)}`} />
      {lessons.length > 1 && <nav className="pill-row" aria-label="Choose a class">{lessons.map((l) => <Link key={key(l)} className="pill pill-link" href={`/teacher/marks?class=${key(l)}`} aria-current={l === lesson ? 'true' : undefined}>Class {key(l)}</Link>)}</nav>}
      <MarksDesk key={key(lesson)} lesson={lesson} status={status} students={students} />
    </>
  )
}
