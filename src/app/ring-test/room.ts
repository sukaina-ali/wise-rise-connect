import { browserClient } from '@/lib/supabase/browser'

export function roomChannel(presenceKey: string) {
  const asked = new URLSearchParams(window.location.search).get('room') ?? ''
  const room = /^[a-z0-9]{1,20}$/.test(asked) ? asked : 'main'
  return browserClient().channel(`ring-test:${room}`, { config: { presence: { key: presenceKey } } })
}
