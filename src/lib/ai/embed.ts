import { geminiFetch } from './gemini.ts'
import { EMBED_MODEL } from './models.ts'

const SIZE = 768

/** Turns texts into lists of numbers that can be compared by meaning. Written the way the database reads them. */
async function embed(texts: string[]): Promise<string[]> {
  return geminiFetch(EMBED_MODEL, 'batchEmbedContents', {
    requests: texts.map((text) => ({ model: `models/${EMBED_MODEL}`, content: { parts: [{ text }] }, outputDimensionality: SIZE })),
  }, (answer) => {
    const lists = answer.embeddings?.map((e: any) => e.values)
    if (lists?.length !== texts.length || lists.some((l: unknown) => !Array.isArray(l) || l.length !== SIZE)) throw new SyntaxError('incomplete')
    return lists.map((l: number[]) => JSON.stringify(l))
  })
}

export async function embedParts(title: string, parts: string[]) {
  const lists: string[] = []
  for (let i = 0; i < parts.length; i += 50) lists.push(...await embed(parts.slice(i, i + 50).map((p) => `title: ${title} | text: ${p}`)))
  return parts.map((chunk, i) => ({ chunk, embedding: lists[i] }))
}
export const embedQuestion = async (question: string) => (await embed([`task: question answering | query: ${question}`]))[0]
