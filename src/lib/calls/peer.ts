import type { RealtimeChannel } from '@supabase/supabase-js'
import { browserClient } from '../supabase/browser'

const CONNECT_MS = 20_000, LOST_MS = 6_000
export type PeerEvents = { answered: () => void; talking: () => void; sound: (stream: MediaStream) => void; over: (reason: 'ended' | 'declined' | 'failed') => void }
type Signal = { from: string; kind: 'ready' | 'offer' | 'answer' | 'ice' | 'bye'; data?: unknown }

/**
 * Connects two browsers for sound, one to one. Supabase only carries the connection details, on a channel that only
 * these two people can join. The sound never passes through the school's server and is never saved.
 */
export function connectPeer(id: string, side: 'school' | 'parent', starter: boolean, microphone: MediaStream, on: PeerEvents) {
  const supabase = browserClient()
  // Google's free server tells each browser its own internet address, so two networks can find each other.
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
  const waiting: RTCIceCandidateInit[] = []
  let channel: RealtimeChannel | null = null, closed = false, offered = false, talking = false
  let readyTimer: ReturnType<typeof setInterval> | undefined, connectTimer: ReturnType<typeof setTimeout> | undefined, lostTimer: ReturnType<typeof setTimeout> | undefined

  const send = (kind: Signal['kind'], data?: unknown) => channel?.send({ type: 'broadcast', event: 'signal', payload: { from: side, kind, data } })
  const over = (reason: 'ended' | 'declined' | 'failed') => { if (!closed) on.over(reason) }
  const waitForSound = () => { connectTimer ??= setTimeout(() => { if (!talking) over('failed') }, CONNECT_MS) }

  microphone.getTracks().forEach((track) => pc.addTrack(track, microphone))
  pc.ontrack = ({ streams }) => on.sound(streams[0])
  pc.onicecandidate = ({ candidate }) => { if (candidate) void send('ice', candidate.toJSON()) }
  pc.onconnectionstatechange = () => {
    clearTimeout(lostTimer)
    if (pc.connectionState === 'connected' && !talking) { talking = true; on.talking() }
    if (pc.connectionState === 'failed') over(talking ? 'ended' : 'failed')
    // A short gap in the network often mends itself.
    if (pc.connectionState === 'disconnected') lostTimer = setTimeout(() => over('ended'), LOST_MS)
  }

  async function receive({ from, kind, data }: Signal) {
    if (closed || from === side) return
    if (kind === 'bye') return over('ended')
    if (kind === 'ready' && starter && !offered) {
      offered = true
      on.answered(); waitForSound()
      await pc.setLocalDescription(await pc.createOffer())
      await send('offer', pc.localDescription)
    } else if (kind === 'offer' && !starter && !offered) {
      offered = true
      clearInterval(readyTimer)
      await pc.setRemoteDescription(data as RTCSessionDescriptionInit)
      await pc.setLocalDescription(await pc.createAnswer())
      await send('answer', pc.localDescription)
    } else if (kind === 'answer' && starter) await pc.setRemoteDescription(data as RTCSessionDescriptionInit)
    else if (kind === 'ice' && !pc.remoteDescription) return void waiting.push(data as RTCIceCandidateInit)
    else if (kind === 'ice') await pc.addIceCandidate(data as RTCIceCandidateInit)
    if (pc.remoteDescription) for (const candidate of waiting.splice(0)) await pc.addIceCandidate(candidate)
  }

  void (async () => {
    await supabase.realtime.setAuth()
    if (closed) return
    channel = supabase.channel(`live:${id}`, { config: { private: true } })
    channel.on('broadcast', { event: 'signal' }, ({ payload }) => void receive(payload as Signal).catch(() => over(talking ? 'ended' : 'failed')))
      .on('broadcast', { event: 'call' }, ({ payload }) => {
        if (payload.status === 'declined') over('declined')
        else if (['completed', 'failed', 'no_answer'].includes(payload.status)) over('ended')
      })
      .subscribe((status) => {
        if (closed) return
        if (status === 'SUBSCRIBED' && !starter && !offered) {
          // Said again every second, in case the other side is not listening yet.
          clearInterval(readyTimer)
          void send('ready'); readyTimer = setInterval(() => void send('ready'), 1000)
        } else if (status === 'CHANNEL_ERROR' && !talking) over('failed')
      })
  })().catch(() => over('failed'))
  if (!starter) waitForSound()

  return {
    async close(tellOther: boolean) {
      if (closed) return
      closed = true
      clearInterval(readyTimer); clearTimeout(connectTimer); clearTimeout(lostTimer)
      pc.close()
      if (channel) {
        if (tellOther) await Promise.race([send('bye'), new Promise((resolve) => setTimeout(resolve, 800))])
        void supabase.removeChannel(channel)
      }
    },
  }
}
