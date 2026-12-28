import { createHash } from 'node:crypto'

/** Gemini may return a finished WAV or raw sound. Only raw sound gets a header, so there is never a second one. */
export function asWav(bytes: Buffer, mimeType: string): Buffer {
  if (!bytes.length) throw new Error('The audio is empty')
  if (bytes.subarray(0, 4).toString('latin1') === 'RIFF') return bytes
  if (!/^audio\/(L16|pcm)/i.test(mimeType)) throw new Error(`Unknown audio type ${mimeType}`)
  const rate = Number(/rate=(\d+)/.exec(mimeType)?.[1] ?? 24_000), header = Buffer.alloc(44)
  header.write('RIFF', 0); header.writeUInt32LE(36 + bytes.length, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22); header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(bytes.length, 40)
  return Buffer.concat([header, bytes])
}

/** Length in seconds, or 0 if this is not a WAV. */
export function wavSeconds(wav: Buffer) {
  if (wav.length < 45 || wav.subarray(0, 4).toString('latin1') !== 'RIFF') return 0
  return (wav.length - 44) / wav.readUInt32LE(28)
}

/** The same words, voice and model always give the same name, so audio is only paid for once. */
export const audioName = (text: string, voice: string, model: string) => `${createHash('sha256').update([model, voice, text].join('\n')).digest('hex')}.wav`
