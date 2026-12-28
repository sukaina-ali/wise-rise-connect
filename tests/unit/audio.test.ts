import { describe, expect, it } from 'vitest'
import { asWav, audioName, wavSeconds } from '../../src/lib/calls/audio'

const pcm = Buffer.alloc(48_000, 7) // one second at 24 kHz, 16-bit, one channel

describe('the audio Gemini returns', () => {
  it('wraps raw sound in a WAV header', () => {
    const wav = asWav(pcm, 'audio/L16;codec=pcm;rate=24000')
    expect(wav.subarray(0, 4).toString()).toBe('RIFF')
    expect(wav.subarray(8, 12).toString()).toBe('WAVE')
    expect(wav.readUInt32LE(24)).toBe(24_000)
    expect(wav.length).toBe(pcm.length + 44)
    expect(wavSeconds(wav)).toBeCloseTo(1)
  })
  it('never adds a second header', () => {
    const once = asWav(pcm, 'audio/L16;rate=24000')
    expect(asWav(once, 'audio/wav').equals(once)).toBe(true)
    expect(asWav(once, 'audio/L16;rate=24000').equals(once)).toBe(true)
  })
  it('uses the rate it was told', () => expect(wavSeconds(asWav(pcm, 'audio/L16;rate=48000'))).toBeCloseTo(0.5))
  it('refuses nothing, or a kind it does not know', () => {
    expect(() => asWav(Buffer.alloc(0), 'audio/wav')).toThrow()
    expect(() => asWav(pcm, 'audio/mpeg')).toThrow()
  })
  it('refuses to guess the length of something that is not a WAV', () => expect(wavSeconds(pcm)).toBe(0))
})

describe('reusing audio', () => {
  it('gives the same name only when the text, voice and model are all the same', () => {
    const name = audioName('hello', 'Sulafat', 'model-1')
    expect(audioName('hello', 'Sulafat', 'model-1')).toBe(name)
    expect(new Set([name, audioName('hello!', 'Sulafat', 'model-1'), audioName('hello', 'Kore', 'model-1'), audioName('hello', 'Sulafat', 'model-2')]).size).toBe(4)
    expect(name).toMatch(/^[0-9a-f]{64}\.wav$/)
  })
})
