import { stat } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import { LISTS, TELL_BYTES } from '../../src/drop/tell'
import { heldUnread, largestOf, notMadeSays, readByRow, readsSaid, roadOf, tooLargeSays } from '../../src/import/door'
import { asShapesNeedsTheFormat } from '../../src/drawio/words'
import type { ImportFormat } from '../../src/import/format'
import type { Parsed } from '../args'
import type { Context } from '../command'
import { CliError, EXIT } from '../errors'
import { bytesOf, openPlain, PIPE_WITHIN } from '../files'
import { drawioRead, fileToConvert, readingFlag } from './newFromDrawio'
import type { DrawioFileRead, ReadsAFile } from './newFromDrawio'

/** What `new --from` says where its options do not go together. */
const FROM: ReadsAFile = {
  option: 'from',
  noFile: '--from needs a file: a file of another diagram tool.',
  writesTheFileRead: '--file names the file that --from reads. That file is read and never written: give another path.',
}

/** What the help of `new` says of --from: each format that is read, with what its files end in. */
export const FROM_READS = readsSaid()

/** The first bytes of an open file, by which it is told: one read from its start that asks for no more. */
export async function headOf(handle: FileHandle, most: number): Promise<Uint8Array> {
  const { bytesRead, buffer } = await handle.read(Buffer.alloc(most), 0, most, 0)
  return buffer.subarray(0, bytesRead)
}

/** The first bytes of a plain file at a path. @throws as `openPlain` */
async function firstBytes(file: string, most: number): Promise<Uint8Array> {
  const handle = await openPlain(file)
  try {
    return await headOf(handle, most)
  } finally {
    await handle.close()
  }
}

/**
 * `new --from <file>`: a file of any format of the list. Its size is asked, then its first bytes, the one teller
 * says what it is, and it is read once, no further than the bound of its format. A pipe has no size: what comes
 * within the largest bound and the time of a pipe is told by its first bytes, and then held against the bound of
 * its format. A draw.io file goes the road of --from-drawio from there. Nothing in the file is run or fetched and
 * nothing is written into it.
 */
export async function readFileOf(ctx: Context, args: Parsed, written: string): Promise<DrawioFileRead> {
  const typed = await fileToConvert(ctx, args, written, FROM)
  const { file, name, real, said } = typed
  const tooLarge = (row: ImportFormat, bytes: number): string => tooLargeSays(row, { name: said, bytes })
  const within = (row: ImportFormat): Promise<Buffer> =>
    bytesOf(file, { most: row.fileBytes, what: 'a file', tooLargeFor: 'to open as a diagram', tooLarge: (bytes) => tooLarge(row, bytes ?? row.fileBytes + 1), pipeWithin: ctx.io.pipeWithin ?? PIPE_WITHIN })

  const largest = largestOf()
  const found = await stat(file).catch(() => null)
  const size = found?.isFile() ? found.size : null
  // A file that is held unread by its name, or by the real one of a link, is not refused by its size: its head is read.
  if (size !== null && size > largest.fileBytes && !heldUnread([name, real])) throw new CliError(tooLarge(largest, size), EXIT.refused)
  // Whatever is no plain file is read once: a pipe as it is written, and anything else is refused in the sentence of every file that is read.
  const came = size === null ? await within(largest) : undefined
  const head = came ?? (await firstBytes(file, TELL_BYTES).catch(() => within(largest)))
  const road = roadOf(head, size ?? head.length, name, LISTS, real)
  if (road.to !== 'reader') throw new CliError(notMadeSays(road, { name: said, bytes: size ?? head.length }), EXIT.refused)
  const { format } = road
  const bytes = came ?? (await within(format))
  if (bytes.length > format.fileBytes) throw new CliError(tooLarge(format, bytes.length), EXIT.refused)

  if (format.load === undefined) {
    const { json, ...read } = await drawioRead(typed, bytes, args)
    const { pages, pagesNotRead, ...keys } = json
    return { ...read, json: { ...keys, format: format.word, parts: pages, partsNotRead: pagesNotRead } }
  }
  const reading = readingFlag(args)
  if (reading !== undefined) throw new CliError(asShapesNeedsTheFormat(reading), EXIT.usage)
  const read = await readByRow(format, format.load, bytes, name, said)
  if ('refused' in read) throw new CliError(read.refused, EXIT.refused)
  return { pages: [{ doc: read.doc, number: 1, lines: read.lines }], before: [], after: [], notChanged: read.notChanged, json: { from: file, ...read.json } }
}
