import { inflateSync } from 'node:zlib'
import type { ArchDocument } from '../../model/types'
import { buildPdf } from '../pdf'

/** What the PDF of a drawing draws on the one page of the open diagram: every stream of the file that inflates, as text. */
export async function drawnInPdf(doc: ArchDocument): Promise<string> {
  const blob = await buildPdf(doc, { includeSubDiagrams: false, perLayer: false })
  const raw = Buffer.from(new Uint8Array(await blob.arrayBuffer())).toString('latin1')
  let content = ''
  for (const found of raw.matchAll(/stream\r?\n/g)) {
    const start = (found.index ?? 0) + found[0].length
    try {
      content += inflateSync(Buffer.from(raw.slice(start, raw.indexOf('endstream', start)), 'latin1')).toString('latin1') + '\n'
    } catch {
      // not a deflated stream
    }
  }
  return content
}

/** How many curves the drawing instructions of a PDF hold. */
export const curvesIn = (content: string): number => content.match(/ c\n/g)?.length ?? 0
