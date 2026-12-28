import { describe, expect, it } from 'vitest'
import { liveResult, talkTime } from '@/lib/calls/live-status'

const at = (seconds: number) => new Date(Date.UTC(2026, 11, 28, 10, 0, seconds)).toISOString()
const now = Date.parse(at(200))

describe('how long people talked', () => {
  it('writes minutes and seconds', () => {
    expect(talkTime(0)).toBe('0:00')
    expect(talkTime(65)).toBe('1:05')
    expect(talkTime(3725)).toBe('62:05')
  })
})
describe('what the log says about a live call', () => {
  const call = { status: 'completed', ringing_at: at(0), answered_at: at(5), connected_at: at(6), ended_at: at(71), seen_at: at(60), error: null }
  it('gives the talking time, counted from the moment they were connected', () => expect(liveResult(call, now)).toEqual({ status: 'completed', note: 'Talked for 1:05' }))
  it('says no answer once the ringing time is over', () => expect(liveResult({ ...call, status: 'ringing', answered_at: null, connected_at: null, ended_at: null }, now).status).toBe('no_answer'))
  it('closes a call whose pages both went away, using the last sign of life', () => expect(liveResult({ ...call, status: 'answered', ended_at: null }, now)).toEqual({ status: 'completed', note: 'Talked for 0:54' }))
  it('keeps a running call as answered', () => expect(liveResult({ ...call, status: 'answered', ended_at: null, seen_at: at(190) }, now).status).toBe('answered'))
  it('gives the reason of a failed call', () => expect(liveResult({ ...call, status: 'failed', error: 'It did not connect.' }, now)).toEqual({ status: 'failed', note: 'It did not connect.' }))
})
