import { inflateSync } from 'node:zlib'
import type { ArchDocument } from '../../model/types'
import { buildPdf } from '../pdf'
import type { PdfOptions } from '../pdf'

/** The PDF of a drawing as its bytes, a letter a byte: of the one page of the open diagram, unless `opts` says otherwise. */
export async function writtenPdf(doc: ArchDocument, opts: PdfOptions = { includeSubDiagrams: false, perLayer: false }): Promise<string> {
  const blob = await buildPdf(doc, opts)
  return Buffer.from(new Uint8Array(await blob.arrayBuffer())).toString('latin1')
}

/** A stream of a PDF as text: inflated where it is deflated; null where it is not. */
export function inflated(stream: string): string | null {
  try {
    return inflateSync(Buffer.from(stream, 'latin1')).toString('latin1')
  } catch {
    return null
  }
}

/** Every stream of a PDF that inflates, as text. */
export function streamsOf(raw: string): string {
  let content = ''
  for (const found of raw.matchAll(/stream\r?\n/g)) {
    const start = (found.index ?? 0) + found[0].length
    const text = inflated(raw.slice(start, raw.indexOf('endstream', start)))
    if (text !== null) content += text + '\n'
  }
  return content
}

/** What the PDF of a drawing draws on the one page of the open diagram: every stream of the file that inflates, as text. */
export async function drawnInPdf(doc: ArchDocument): Promise<string> {
  return streamsOf(await writtenPdf(doc))
}

/** How many curves the drawing instructions of a PDF hold. */
export const curvesIn = (content: string): number => content.match(/ c\n/g)?.length ?? 0
