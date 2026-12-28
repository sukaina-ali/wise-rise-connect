import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { must, server } from './helpers'

const tag = crypto.randomUUID().slice(0, 6), school = crypto.randomUUID(), rival = crypto.randomUUID()
const online = (p_school = school) => must(server.rpc('desk_online', { p_school }))
const seen = (p_window: string) => must(server.rpc('desk_seen', { p_school: school, p_window }))
const left = (p_window: string, p_school = school) => must(server.rpc('desk_left', { p_school, p_window }))
beforeAll(async () => { await must(server.from('schools').insert([{ id: school, name: `Test ${tag}` }, { id: rival, name: `Rival ${tag}` }])) })
afterAll(async () => { await Promise.all([school, rival].map((p_school) => must(server.rpc('delete_test_school', { p_school })))) })

describe('is somebody in the office?', () => {
  it('is yes while at least one office window is open, and only for that school', async () => {
    const [a, b] = [crypto.randomUUID(), crypto.randomUUID()]
    expect(await online()).toBe(false)
    await Promise.all([seen(a), seen(b), seen(a)])
    expect(await online()).toBe(true)
    expect(await online(rival)).toBe(false)
    await left(a, rival)
    await left(b)
    expect(await online()).toBe(true)
    await left(a)
    expect(await online()).toBe(false)
  })
  it('forgets a window that stopped reporting without signing off', async () => {
    const w = crypto.randomUUID()
    await seen(w)
    await must(server.from('desk_windows').update({ seen_at: new Date(Date.now() - 100_000).toISOString() }).eq('id', w).select('id'))
    expect(await online()).toBe(false)
    await seen(w)
    expect(await online()).toBe(true)
  })
})
