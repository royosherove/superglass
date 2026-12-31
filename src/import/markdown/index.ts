import { NAME } from '../../name.mjs'
import type { ImportFormat } from '../format'
import { FORMATS } from '../formats'
import { soFar, teller } from '../progress'
import type { Imported, Importer, ReadOptions } from '../result'
import { fencedBlocks } from './fences'
import { MARKDOWN_LIMITS } from './limits'

type KindWords = NonNullable<Importer['leftOut']>[string]

/**
 * The words of what the reader of a block left out, by the word of its row and its kind ("mermaid.merged"). It
 * holds the words of each reader that has read a block: a kind that a reader says in words of its own is handed
 * on under that key, so that the one sentence of the Markdown file says it as the reader does.
 */
const LEFT_OUT: Record<string, KindWords> = {}

/**
 * Reads a Markdown file by the fenced blocks of the formats that are handed in: the blocks are tried in their
 * order, a few at the most, each by the reader of its row and within that row's bound. The first that opens is
 * the diagram, named after the Markdown file, and is counted among the blocks that are tried. A file over the
 * bound is not searched.
 */
export async function readBlocks(bytes: Uint8Array, fileName: string, formats: readonly ImportFormat[], { progress, ...laidAs }: ReadOptions = {}): Promise<Imported> {
  if (bytes.length > MARKDOWN_LIMITS.fileBytes) return { refused: { kind: 'tooLarge' } }
  const tell = progress && teller(progress, bytes.length)
  await tell?.(0, soFar(0, 0))
  const blocks = fencedBlocks(bytes, formats)
  for (const [at, { row, bytes: block }] of blocks.slice(0, MARKDOWN_LIMITS.blocksTried).entries()) {
    if (block.length > row.fileBytes) continue
    // A reader that cannot be loaded opens nothing: the next block is tried.
    const reader = (await row.load?.().catch(() => undefined))?.importer
    const read = await reader?.read(block, fileName, laidAs)
    if (reader === undefined || read === undefined || 'refused' in read) continue
    const own = reader.leftOut ?? {}
    for (const [kind, words] of Object.entries(own)) LEFT_OUT[`${row.word}.${kind}`] = words
    await tell?.(bytes.length, soFar(read.counts.shapes, read.counts.connectors), true)
    return {
      ...read,
      // The sentence counts among the blocks that are tried: of the blocks past them nothing is known but their tag.
      counts: { ...read.counts, parts: Math.min(blocks.length, MARKDOWN_LIMITS.blocksTried) },
      part: at + 1,
      leftOut: read.leftOut.map((one) => (Object.hasOwn(own, one.kind) ? { ...one, kind: `${row.word}.${one.kind}` } : one)),
    }
  }
  return { refused: { kind: 'own', key: 'noBlock' } }
}

/**
 * The reader of Markdown files: the first fenced block that holds a diagram of a format of the list opens, read
 * by that format's reader. It reads the bytes that it is handed and nothing else: it opens no file, asks no
 * address and runs nothing.
 */
export const importer: Importer = {
  read: (bytes, fileName, options) => readBlocks(bytes, fileName, FORMATS, options),
  leftOut: LEFT_OUT,
  refusals: { noBlock: { why: `holds no diagram in a fenced block that ${NAME.display} opens` } },
}
