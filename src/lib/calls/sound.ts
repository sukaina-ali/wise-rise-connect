let context: AudioContext | null = null

/** Browsers only allow sound after a tap, so call this from the "Turn on calls" button. */
export async function unlockSound() {
  context ??= new AudioContext()
  await context.resume()
}

/** Plays a two-tone ring, two seconds on and two seconds off. Returns a function that stops it. */
export function startRingtone() {
  const audio = context
  if (!audio) return () => {}
  const gain = audio.createGain()
  gain.gain.value = 0
  gain.connect(audio.destination)
  const tones = [440, 480].map((frequency) => {
    const tone = audio.createOscillator()
    tone.frequency.value = frequency
    tone.connect(gain)
    tone.start()
    return tone
  })
  const ringOnce = () => {
    gain.gain.setTargetAtTime(0.12, audio.currentTime, 0.02)
    gain.gain.setTargetAtTime(0, audio.currentTime + 2, 0.02)
  }
  ringOnce()
  const timer = setInterval(ringOnce, 4000)
  return () => {
    clearInterval(timer)
    tones.forEach((tone) => tone.stop())
    gain.disconnect()
  }
}

/** Downloads and plays a recording. Throws if it can't. Returns a function that stops it. */
export async function playMessage(url: string, onEnd: () => void) {
  await unlockSound()
  const audio = context!, response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error('The recording could not be downloaded')
  const source = audio.createBufferSource()
  source.buffer = await audio.decodeAudioData(await response.arrayBuffer())
  if (audio.state !== 'running') throw new Error('Sound is blocked')
  source.connect(audio.destination)
  source.onended = onEnd
  source.start()
  return () => { source.onended = null; source.stop() }
}
