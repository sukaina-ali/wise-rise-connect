const LONGEST = 1000

/** Splits a document into short parts, keeping paragraphs whole where they fit. */
export function splitDocument(content: string): string[] {
  const parts: string[] = []
  let part = ''
  const add = (piece: string, joiner: string) => {
    if (part && part.length + joiner.length + piece.length > LONGEST) { parts.push(part); part = piece } else part = part ? part + joiner + piece : piece
  }
  for (const paragraph of content.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)) {
    if (paragraph.length <= LONGEST) { add(paragraph, '\n\n'); continue }
    // A single "word" longer than a part is cut, so nothing can go over the limit.
    paragraph.split(/\s+/).flatMap((word) => word.match(new RegExp(`.{1,${LONGEST}}`, 'gsu')) ?? []).forEach((word, i) => add(word, i ? ' ' : '\n\n'))
  }
  return part ? [...parts, part] : parts
}

/** Many PDFs store Urdu as joined letter shapes in the order they are drawn, so the words come out backwards. */
export const hasBrokenUrdu = (text: string) => /[\uFB50-\uFDFF\uFE70-\uFEFC]/.test(text)
