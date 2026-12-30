import { lstat, realpath, stat } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import path from 'node:path'
import { modelNeedsDiagramWords, modelOutsideWords, modelStandsWords, notAddedWords, refusalNamed } from '../../src/drop/modelWords'
import { becomes } from '../../src/drop/plan'
import { svgIsFirst } from '../../src/drop/svgFirst'
import { tell, TELL_BYTES } from '../../src/drop/tell'
import { FORMS_READ, shapeNameOf } from '../../src/drop/words'
import { dataUrl } from '../../src/files/base64'
import type { FileCard } from '../../src/files/card'
import { HEAD_BYTES, isPicture, typeOfBytes, UNKNOWN_TYPE } from '../../src/files/kinds'
import { FILE_LIMITS } from '../../src/files/limits'
import { MODEL_LIMITS } from '../../src/solid/model/limits'
import { pictureFootprint, pictureSize } from '../../src/files/pictureSize'
import type { PictureSize } from '../../src/files/pictureSize'
import { cleanName } from '../../src/files/table'
import type { FileSolid } from '../../src/files/table'
import { fileWords, sizeWords } from '../../src/files/words'
import { pathUnder } from '../../server/agent/file'
import { keepFile, StoreFull, storeList } from '../../server/files'
import type { StoreList } from '../../server/files'
import { show } from '../../src/api/fields'
import type { ModelRefusal } from '../../src/solid/model/index'
import { NAME } from '../../src/name.mjs'
import { text } from '../args'
import { ServerError } from '../client'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP, identity } from '../command'
import type { Command, Context } from '../command'
import { CliError, EXIT, toCliError, UsageError } from '../errors'
import { plural, resultLine, sentence, table } from '../format'
import { bytesOf, bytesStillOpen, PIPE_WITHIN } from '../files'
import type { BytesStillOpen, Taken } from '../files'
import { commandName } from '../host/installed'
import type { Io } from '../io'
import { readModelInThread } from '../modelThread'
import { describeWhere, expandHome, openDiagram, resolveWhere } from '../where'
import type { DiagramHandle, Where } from '../where'
import { change } from './drawing'
import { svgShape, svgTyped, withWhatCame } from './svgFile'

/**
 * `superglass files`: the files of the workspace's store, which a diagram names from its table of files
 * (src/files/table.ts). `superglass files add <path>` stores a file from this machine's disk and prints its card:
 * with a server through the server's own route, without one straight into the workspace's folder, the same
 * store either way.
 */

/** The status a store with no room answers an upload with. */
const FULL = 507

async function listed(where: Where): Promise<StoreList> {
  if (where.kind === 'server') {
    const answer = await where.client.request('GET', '/api/files')
    if (answer.status !== 200) throw new CliError(`The ${NAME.display} server at ${where.client.url} does not keep files yet: it is an older build. Start it again from this one.`, EXIT.unavailable)
    return answer.body as StoreList
  }
  return storeList(where.workspace.dir)
}

/** What the reader takes of a file that is stored: no more than a stored file's bound, refused past it in the store's own sentence. */
const asStored = (name: string, pipeWithin: number): Taken => ({ most: FILE_LIMITS.file, what: 'a file', tooLargeFor: 'to store', tooLarge: (bytes) => fileWords.tooLarge(name, bytes), pipeWithin })

/**
 * The bytes of the file at a path, as the store takes one: looked at before a byte is read, and read through
 * the one reader that counts, no further than a stored file's bound. A file that holds more is refused in the
 * store's own sentence, and a pipe that is not written to its end within `pipeWithin` in the reader's.
 */
export function fileBytes(file: string, name: string, pipeWithin = PIPE_WITHIN): Promise<Buffer> {
  return bytesOf(file, asStored(name, pipeWithin))
}

/** The same bytes, with the plain file that they were read through still open: `files add` closes it at its end. */
export function fileStillOpen(file: string, name: string, pipeWithin = PIPE_WITHIN): Promise<BytesStillOpen> {
  return bytesStillOpen(file, asStored(name, pipeWithin))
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

export const cardSaid = (card: FileCard): string => `${card.known ? 'Already here' : 'New'}: ${show(card.name)}, ${card.type}, ${sizeWords(card.bytes)} (${card.bytes} bytes)\n${card.hash}`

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
export function pictureHeld(bytes: Buffer, name: string): PictureSize | null {
  if (!isPicture(typeOfBytes(bytes.subarray(0, HEAD_BYTES)))) return null
  if (bytes.length > FILE_LIMITS.pictureBytes) throw new CliError(fileWords.pictureTooLarge(name, bytes.length), EXIT.refused)
  const size = pictureSize(bytes)
  if (size !== null && size.width > FILE_LIMITS.pictureSide) throw new CliError(fileWords.pictureTooWide(name, size.width, 'wide'), EXIT.refused)
  if (size !== null && size.height > FILE_LIMITS.pictureSide) throw new CliError(fileWords.pictureTooWide(name, size.height, 'tall'), EXIT.refused)
  return size
}

/** What makes a kept file a shape of a diagram, and what the answer says of it beside the lines of the file. */
interface Shown {
  /** The fields of the new shape beside its label and its file. */
  shape: Record<string, unknown>
  /** The label of the shape, by the name that the file is kept under. */
  label: (keptAs: string) => string
  /** What the card of the file says of a 3D model, where it is one. */
  solid?: FileSolid
  /** What is said after the lines of the kept file. */
  said?: readonly string[]
  /** What the answer of --json says beside the keys of the kept file. */
  json?: Record<string, unknown>
}

/** Bytes that a diagram which is a file of its own would keep inside itself are held to what one file may be there. Said here, beginning with the file's name: the operation would say the same under its own number. */
function heldInside(handle: DiagramHandle, bytes: Uint8Array, name: string): void {
  if (handle.kind === 'file' && bytes.length > FILE_LIMITS.inside) throw new CliError(fileWords.tooLargeInside(name, bytes.length), EXIT.refused)
}

/**
 * Keeps bytes with a diagram and adds the one shape that shows them. In a workspace they are stored first and
 * the shape names their card; a diagram that is a file of its own, with no workspace, keeps them inside itself.
 */
async function keptAndShown(ctx: Context, handle: DiagramHandle, bytes: Buffer, name: string, shown: Shown) {
  // Where the work happens was said once, as the diagram was found.
  const kept = handle.kind === 'file' ? null : await add(ctx, bytes, name, () => undefined)
  // Kept inside the diagram, the file goes by the name that the diagram's table of files keeps for it.
  const inside = cleanName(name)
  const card = kept ? { hash: kept.card.hash, bytes: kept.card.bytes, type: kept.card.type, name: kept.card.name } : { name: inside, data: dataUrl(UNKNOWN_TYPE, bytes) }
  const file = shown.solid ? { ...card, solid: shown.solid } : card
  const applied = await handle.apply([{ op: 'addShape', ...shown.shape, label: shown.label(kept ? name : inside), file }]).catch((error: unknown) => {
    throw toCliError(error)
  })
  const added = applied.results.map((result) => sentence(resultLine(result)))
  const lines = [...(kept ? [kept.text] : [`Inside the diagram: ${show(inside)}, ${sizeWords(bytes.length)}`]), ...(shown.said ?? []), ...added, `${handle.describe()}${applied.revision === null ? '' : ` (revision ${applied.revision})`}`]
  return { json: { ...(kept?.json ?? { name: inside, bytes: bytes.length }), ...shown.json, ...identity(handle), revision: applied.revision, results: applied.results, warnings: applied.warnings, ...applied.kept }, text: lines.join('\n'), warnings: applied.warnings, kept: applied.kept }
}

/** Adds a picture shape that shows the file to a diagram. */
async function addToDiagram(ctx: Context, bytes: Buffer, name: string, diagram: string, label: string | undefined) {
  const handle = await openDiagram(diagram, ctx.globals, ctx.io)
  heldInside(handle, bytes, name)
  const natural = pictureHeld(bytes, name)
  return keptAndShown(ctx, handle, bytes, name, { shape: { kind: 'image', ...(natural === null ? {} : { size: pictureFootprint(natural) }) }, label: (keptAs) => label ?? keptAs })
}

/**
 * Adds the shape that an SVG file draws to a diagram, lying flat as a drop of the file does. The diagram keeps the
 * picture in the shape: no file is stored.
 */
async function addSvgToDiagram(ctx: Context, typed: string, name: string | undefined, diagram: string, label: string | undefined) {
  const drawn = await svgShape(ctx, typed, { diagram, name })
  const laid = withWhatCame(typed, await change(ctx, diagram, [{ op: 'addShape', ...drawn, label: label ?? drawn.label }]))
  return { ...laid, text: `${laid.text}\nIt lies flat. To add one that stands up in 3D: ${svgTyped(ctx, typed, { diagram, standing: true })}` }
}

/** What the teller of a drop makes of a file: by its first bytes, its size and the name it has on the disk. */
const told = (bytes: Buffer, onDisk: string) => becomes(tell(bytes.subarray(0, TELL_BYTES), bytes.length, onDisk))

/** Whether the teller of a drop calls a file a 3D model. */
export const isModel = (bytes: Buffer, onDisk: string): boolean => told(bytes, onDisk) === 'model'

/**
 * Whether the file that was opened at a path lies under a folder. The open file says what it is, and the real
 * path of its name must hold that very file as a plain file, with no link at it or above it: a link in the
 * folder that leads out of it is outside, and so is a name that holds another file since the open. The folder
 * is known by what it is on the disk, never by how a path begins, and a folder that this computer does not
 * have holds nothing. What came through a pipe has no open file to ask and lies under no folder.
 */
export async function openedLiesUnder(opened: FileHandle | undefined, file: string, folder: string): Promise<boolean> {
  if (opened === undefined) return false
  try {
    const [is, real, holds] = await Promise.all([opened.stat({ bigint: true }), realpath(file), realpath(folder)])
    const there = await lstat(real, { bigint: true })
    if (!there.isFile() || there.dev !== is.dev || there.ino !== is.ino) return false
    const { dev, ino } = await stat(holds, { bigint: true })
    return (await pathUnder(real, { path: holds, dev, ino })) !== null && (await realpath(real)) === real
  } catch {
    return false
  }
}

/** The words of the reader that speak of a page or of a drop of several files, each by the word that is true of one file at a terminal. */
export const AT_A_TERMINAL: Partial<Record<ModelRefusal, ModelRefusal>> = { 'named-twice': 'elsewhere', 'no-worker': 'failed' }

/** The bytes of a file in an array of their own. A small Buffer is a window on a pool that other Buffers share, and what is handed to a thread crosses with its whole buffer. */
export const alone = (bytes: Buffer): Uint8Array => (bytes.byteLength === bytes.buffer.byteLength ? bytes : new Uint8Array(bytes))

/**
 * Stands a 3D model file in a diagram as a drop of the file does: the file is read in a thread of its own, the
 * diagram keeps the small form that the reader made, never the file as it came, and one shape stands by it.
 * `read`: its bytes with the file that was opened for them at `file`. That file lies under the folder of the
 * diagram, or no byte of it is handed to the reader and nothing is kept.
 */
async function addModelToDiagram(ctx: Context, { bytes, opened }: BytesStillOpen, file: string, name: string, diagram: string, label: string | undefined) {
  const handle = await openDiagram(diagram, ctx.globals, ctx.io)
  const onDisk = path.basename(file)
  // Asked before anything of the model is read or kept: a diagram that is not there is refused as ever.
  await handle.read().catch((error: unknown) => {
    throw toCliError(error)
  })
  if (!(await openedLiesUnder(opened, file, handle.workspace()))) throw new CliError(modelOutsideWords(onDisk, handle.workspace()), EXIT.refused)
  const read = await (ctx.io.readModel ?? readModelInThread)(alone(bytes))
  if (!read.ok) {
    const why = refusalNamed(onDisk, read.why)
    throw new CliError(notAddedWords(onDisk, AT_A_TERMINAL[why] ?? why, read.had), EXIT.refused)
  }
  const form = Buffer.from(read.stored.buffer, read.stored.byteOffset, read.stored.byteLength)
  const formName = `${name}.solid`
  heldInside(handle, form, formName)
  const solid: FileSolid = { triangles: read.triangles, box: read.box, ...(read.plain ? { plain: true } : {}) }
  return keptAndShown(ctx, handle, form, formName, { shape: { kind: 'art' }, label: () => label ?? shapeNameOf(name, 'Model'), solid, said: [modelStandsWords(read.had, read.triangles)], json: { model: { ...solid, had: read.had } } })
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

An SVG file with --diagram is drawn as a shape that lies flat, and no file is stored: the diagram keeps the
picture itself. "${NAME.command} add-shape <diagram> --svg <path> --standing" stands one up in 3D.

A 3D model file (${FORMS_READ.join(', ')}) is added with --diagram alone, and stands in the
diagram as a 3D shape. It must lie in the folder of the diagram or in a folder inside it. The diagram keeps
a small form of the model, at most ${MODEL_LIMITS.trianglesKept.toLocaleString('en-US')} triangles, and not the file: the hash and the size that are
printed are the form's. With no --diagram a model file is refused, and nothing is stored.

Arguments
${DIAGRAM_ARGUMENT}

Options
  --name <name>          the name the card carries, where it is not the file's own
  --diagram <diagram>    add a shape that shows the file to this diagram: a picture, a drawing in
                         SVG, or a 3D model
  --label <text>         the new shape's name (default: the file's name; an SVG's and a model's without its
                         ending)

Examples
  ${NAME.command} files add ./photo.png
  ${NAME.command} files add ./photo.png --diagram checkout --label "Team photo"
  ${NAME.command} files add ./export-0042.pdf --name "Spec.pdf"
  ${NAME.command} files add ./logo.svg --diagram checkout
  ${NAME.command} files add ./crane.stl --diagram checkout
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
    const read = await (ctx.io.readAdded ?? fileStillOpen)(file, name, ctx.io.pipeWithin)
    const { bytes } = read
    try {
      const diagram = text(args, 'diagram')
      const model = isModel(bytes, path.basename(file))
      const svg = told(bytes, path.basename(file)) === 'artwork'
      if (diagram !== undefined && svg) return await addSvgToDiagram(ctx, written, text(args, 'name'), diagram, text(args, 'label'))
      if (diagram !== undefined) return await (model ? addModelToDiagram(ctx, read, file, name, diagram, text(args, 'label')) : addToDiagram(ctx, bytes, name, diagram, text(args, 'label')))
      if (text(args, 'label') !== undefined) throw new UsageError('--label names the shape that --diagram adds: give --diagram <diagram> with it.', 'files')
      if (model) throw new CliError(modelNeedsDiagramWords(path.basename(file)), EXIT.refused)
      const card = await add(ctx, bytes, name)
      // The first bytes tell it here, never the name alone: the line is for a file that can be drawn.
      return svg && svgIsFirst(bytes.toString('utf8', 0, TELL_BYTES)) ? { ...card, text: `${card.text}\nTo draw it as a shape: ${svgTyped(ctx, written)}` } : card
    } finally {
      await read.opened?.close()
    }
  },
}

export const fileCommands: readonly Command[] = [filesCommand]
