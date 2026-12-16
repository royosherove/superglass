import path from 'node:path'
import { dataUrl } from '../../src/files/base64'
import type { FileCard } from '../../src/files/card'
import { HEAD_BYTES, isPicture, typeOfBytes, UNKNOWN_TYPE } from '../../src/files/kinds'
import { FILE_LIMITS } from '../../src/files/limits'
import { pictureFootprint, pictureSize } from '../../src/files/pictureSize'
import type { PictureSize } from '../../src/files/pictureSize'
import { cleanName } from '../../src/files/table'
import { fileWords, sizeWords } from '../../src/files/words'
import { keepFile, StoreFull, storedFiles, storeLimit } from '../../server/files'
import type { StoredFile } from '../../server/files'
import { show } from '../../src/api/fields'
import { NAME } from '../../src/name.mjs'
import { text } from '../args'
import { ServerError } from '../client'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP, identity } from '../command'
import type { Command, Context } from '../command'
import { CliError, EXIT, toCliError, UsageError } from '../errors'
import { plural, resultLine, sentence, table } from '../format'
import { bytesOf, PIPE_WITHIN } from '../files'
import { commandName } from '../host/installed'
import type { Io } from '../io'
import { describeWhere, expandHome, openDiagram, resolveWhere } from '../where'
import type { Where } from '../where'

/**
 * `superglass files`: the files of the workspace's store, which a diagram names from its table of files
 * (src/files/table.ts). `superglass files add <path>` stores a file from this machine's disk and prints its card:
 * with a server through the server's own route, without one straight into the workspace's folder, the same
 * store either way.
 */

/** The status a store with no room answers an upload with. */
const FULL = 507

interface StoreList {
  files: StoredFile[]
  bytes: number
  limit: number
}

async function listed(where: Where): Promise<StoreList> {
  if (where.kind === 'server') {
    const answer = await where.client.request('GET', '/api/files')
    if (answer.status !== 200) throw new CliError(`The ${NAME.display} server at ${where.client.url} does not keep files yet: it is an older build. Start it again from this one.`, EXIT.unavailable)
    return answer.body as StoreList
  }
  const files = await storedFiles(where.workspace.dir)
  return { files, bytes: files.reduce((sum, file) => sum + file.bytes, 0), limit: storeLimit() }
}

/**
 * The bytes of the file at a path, as the store takes one: looked at before a byte is read, and read through
 * the one reader that counts, no further than a stored file's bound. A file that holds more is refused in the
 * store's own sentence, and a pipe that is not written to its end within `pipeWithin` in the reader's.
 */
export function fileBytes(file: string, name: string, pipeWithin = PIPE_WITHIN): Promise<Buffer> {
  return bytesOf(file, { most: FILE_LIMITS.file, what: 'a file', tooLargeFor: 'to store', tooLarge: (bytes) => fileWords.tooLarge(name, bytes), pipeWithin })
}

export async function stored(where: Where, bytes: Buffer, name: string): Promise<FileCard> {
  try {
    if (where.kind === 'server') return await where.client.sendBytes<FileCard>(`/api/files?name=${encodeURIComponent(name)}`, bytes)
    return await keepFile(where.workspace.dir, bytes, name)
  } catch (error) {
    // The server's own answer names its option alone; here the variable is said too, which alone sets the bound with no server.
    const full = error instanceof StoreFull || (error instanceof ServerError && error.status === FULL)
    if (full) throw new CliError(fileWords.storeFull((await listed(where)).limit, 'commandLine'), EXIT.refused)
    throw error
  }
}

const cardSaid = (card: FileCard): string => `${card.known ? 'Already here' : 'New'}: ${show(card.name)}, ${card.type}, ${sizeWords(card.bytes)} (${card.bytes} bytes)\n${card.hash}`

/** Stores the file at a path in the workspace's store and answers its card. */
async function add(ctx: Context, bytes: Buffer, name: string, said: Io['err'] = ctx.io.err) {
  const where = await resolveWhere(ctx.globals, { ...ctx.io, err: said })
  const card = await stored(where, bytes, name)
  return { card, json: { ...card, where: describeWhere(where) }, text: cardSaid(card) }
}

/**
 * Holds a picture that comes by its path to the bounds of a picture in a document's table, before anything is
 * stored, and answers its size in pixels where its header says it; null for a file that is no picture.
 */
function pictureHeld(bytes: Buffer, name: string): PictureSize | null {
  if (!isPicture(typeOfBytes(bytes.subarray(0, HEAD_BYTES)))) return null
  if (bytes.length > FILE_LIMITS.pictureBytes) throw new CliError(fileWords.pictureTooLarge(name, bytes.length), EXIT.refused)
  const size = pictureSize(bytes)
  if (size !== null && size.width > FILE_LIMITS.pictureSide) throw new CliError(fileWords.pictureTooWide(name, size.width, 'wide'), EXIT.refused)
  if (size !== null && size.height > FILE_LIMITS.pictureSide) throw new CliError(fileWords.pictureTooWide(name, size.height, 'tall'), EXIT.refused)
  return size
}

/**
 * Adds a picture shape that shows the file to a diagram. In a workspace the file is stored first and the shape
 * names its card; a diagram that is a file of its own, with no workspace, keeps the bytes inside itself.
 */
async function addToDiagram(ctx: Context, bytes: Buffer, name: string, diagram: string, label: string | undefined) {
  const handle = await openDiagram(diagram, ctx.globals, ctx.io)
  // Said here, beginning with the file's name: the operation would say the same under its own number.
  if (handle.kind === 'file' && bytes.length > FILE_LIMITS.inside) throw new CliError(fileWords.tooLargeInside(name, bytes.length), EXIT.refused)
  const natural = pictureHeld(bytes, name)
  // Where the work happens was said once, as the diagram was found.
  const kept = handle.kind === 'file' ? null : await add(ctx, bytes, name, () => undefined)
  // Kept inside the diagram, the file goes by the name that the diagram's table of files keeps for it.
  const inside = cleanName(name)
  const file = kept ? { hash: kept.card.hash, bytes: kept.card.bytes, type: kept.card.type, name: kept.card.name } : { name: inside, data: dataUrl(UNKNOWN_TYPE, bytes) }
  const applied = await handle.apply([{ op: 'addShape', kind: 'image', label: label ?? (kept ? name : inside), file, ...(natural === null ? {} : { size: pictureFootprint(natural) }) }]).catch((error: unknown) => {
    throw toCliError(error)
  })
  const added = applied.results.map((result) => sentence(resultLine(result)))
  const lines = [...(kept ? [kept.text] : [`Inside the diagram: ${show(inside)}, ${sizeWords(bytes.length)}`]), ...added, `${handle.describe()}${applied.revision === null ? '' : ` (revision ${applied.revision})`}`]
  return { json: { ...(kept?.json ?? { name: inside, bytes: bytes.length }), ...identity(handle), revision: applied.revision, results: applied.results, warnings: applied.warnings, ...applied.kept }, text: lines.join('\n'), warnings: applied.warnings, kept: applied.kept }
}

async function list(ctx: Context) {
  const where = await resolveWhere(ctx.globals, ctx.io)
  const { files, bytes, limit } = await listed(where)
  const rows = files.map((file) => [file.hash, file.type, sizeWords(file.bytes)])
  const total = `${plural(files.length, 'file')}, ${sizeWords(bytes)} of ${sizeWords(limit)}, in ${describeWhere(where)}`
  return { json: { files, bytes, limit, where: describeWhere(where) }, text: files.length === 0 ? total : `${table(['Hash', 'Type', 'Size'], rows)}\n\n${total}` }
}

/** The one thing the command does besides listing: the word after its name. */
const ADD = 'add'
/** What "files" does, by the word after its name: with no word it lists the stored files. */
const VERBS: readonly string[] = [ADD]

const filesCommand: Command = {
  name: 'files',
  group: 'Diagrams',
  summary: "list the workspace's stored files, or store one (files add <path>)",
  usage: `${NAME.command} files [add <path>] [--name <name>] [--diagram <diagram> [--label <text>]]`,
  help: `Lists the files of the workspace's store, or stores one from this machine's disk.

A diagram keeps a large file (a photo, a PDF, a 3D model) out of its own text: the bytes lie once in the
workspace's store, under their hash, and the diagram's table of files names them. The same bytes twice are
one file. A file is at most ${sizeWords(FILE_LIMITS.file)}; a workspace's store ${sizeWords(FILE_LIMITS.store)}.

  ${`${NAME.command} files`.padEnd(30)} every stored file: its hash, its type (told by its first bytes), its size
  ${`${NAME.command} files add <path>`.padEnd(30)} store the file and print its card: "New" or "Already here", the type, the
                                 size and the hash
  ${NAME.command} files add <path> --diagram <diagram>
                                 store it, and add a picture shape that shows it to the diagram: connect to
                                 it like to any shape. The shape has the picture's proportions (a PNG's, a
                                 JPEG's, a GIF's); a picture is at most ${FILE_LIMITS.pictureSide} px on a side and ${sizeWords(FILE_LIMITS.pictureBytes)}.
                                 A diagram that is a file of its own (no workspace)
                                 keeps the bytes inside itself: at most ${sizeWords(FILE_LIMITS.inside)} a file

Arguments
${DIAGRAM_ARGUMENT}

Options
  --name <name>          the name the card carries, where it is not the file's own
  --diagram <diagram>    add a picture shape that shows the file to this diagram
  --label <text>         the new shape's name (default: the file's name)

Examples
  ${NAME.command} files add ./photo.png
  ${NAME.command} files add ./photo.png --diagram checkout --label "Team photo"
  ${NAME.command} files add ./export-0042.pdf --name "Spec.pdf"
  ${NAME.command} files --json

${GLOBAL_HELP}`,
  options: { name: { type: 'string' }, diagram: { type: 'string' }, label: { type: 'string' } },
  positionals: [0, 2],
  verbs: { at: 0, names: VERBS },
  run: async (ctx, args) => {
    const [verb, written] = args.positionals
    if (verb === undefined) return list(ctx)
    if (!VERBS.includes(verb) || written === undefined) throw new UsageError(`Say "${commandName()} files" to list the stored files, or "${commandName()} files add <path>" to store one.`, 'files')
    const file = path.resolve(ctx.io.cwd, expandHome(written, ctx.io.home))
    const name = text(args, 'name') ?? path.basename(file)
    const bytes = await fileBytes(file, name, ctx.io.pipeWithin)
    const diagram = text(args, 'diagram')
    if (diagram !== undefined) return addToDiagram(ctx, bytes, name, diagram, text(args, 'label'))
    if (text(args, 'label') !== undefined) throw new UsageError('--label names the shape that --diagram adds: give --diagram <diagram> with it.', 'files')
    return add(ctx, bytes, name)
  },
}

export const fileCommands: readonly Command[] = [filesCommand]
