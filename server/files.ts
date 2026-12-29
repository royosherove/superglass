import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { once } from 'node:events'
import { variableValue } from '../src/api/variables.mjs'
import type { FileCard } from '../src/files/card'
import { HEAD_BYTES, typeOfBytes } from '../src/files/kinds'
import type { FileType } from '../src/files/kinds'
import { FILE_LIMITS } from '../src/files/limits'
import { forExport } from '../src/files/pack'
import { isHash } from '../src/files/sha256'
import { cleanName, entryOf } from '../src/files/table'
import { fileWords } from '../src/files/words'
import type { ArchDocument } from '../src/model/types'

/**
 * The workspace's store of files (everything under `/api/files`): the bytes of what a diagram's table of files
 * names by hash (src/files/table.ts).
 *
 * - ONE FILE A HASH, in `<workspace>/files/<hash>`. The name on disk is the SHA-256 this server reckoned of the
 *   bytes as they came in, and nothing a request chose; a file is written through a temporary file and a rename,
 *   so a reader never sees half of one. The same bytes twice are one file.
 * - A BODY IS READ AS A STREAM, its size checked as it grows: what is over the bound is never kept.
 * - A STORED FILE IS NEVER SERVED SO THAT A BROWSER RUNS IT: it is a download, of a type from this server's own
 *   list by its first bytes (an SVG and an HTML page are plain bytes), in a sandbox, for this origin alone.
 * - The store is one workspace's. Nothing is removed from it by an edit of a diagram.
 */

const FOLDER = 'files'
const MB = 1024 * 1024
const MINUTE = 60_000

/** What a browser is told of every stored file it is given: download it, guess nothing, run nothing, share it with no other site. */
export const DOWNLOAD_ONLY = {
  'Content-Disposition': 'attachment',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "sandbox; default-src 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
} as const

export interface StoredFile {
  hash: string
  bytes: number
  type: FileType
}

export interface FileRouteAsk {
  req: IncomingMessage
  res: ServerResponse
  /** The address after `files`. */
  parts: string[]
  query: URLSearchParams
  /** Who asks (`X-Superglass-Client`). */
  by: string
  /** The workspace's folder. */
  dir: string
  /** How many bytes the store may hold, where the server was started with a bound of its own (`serve --max-files`). */
  limit?: number
  send: (res: ServerResponse, status: number, body: unknown, headers?: Record<string, string>) => void
  fail: (status: number, message: string, details?: Record<string, unknown>) => never
}

/** How many bytes a workspace's store may hold: `SUPERGLASS_MAX_FILES` megabytes, or 2 GB. */
export function storeLimit(env: NodeJS.ProcessEnv = process.env): number {
  const megabytes = Number(variableValue(env, 'MAX_FILES'))
  return Number.isFinite(megabytes) && megabytes > 0 ? Math.floor(megabytes * MB) : FILE_LIMITS.store
}

/** Where the store keeps a file. The hash is checked first, so this is a name of 64 hex characters and never a path. */
export function storedPath(dir: string, hash: string): string {
  if (!isHash(hash)) throw new Error(fileWords.notAHash)
  return path.join(dir, FOLDER, hash)
}

async function sizeOf(file: string): Promise<number | null> {
  try {
    const found = await stat(file)
    return found.isFile() ? found.size : null
  } catch {
    return null
  }
}

async function headOf(file: string): Promise<Uint8Array> {
  const handle = await open(file, 'r')
  try {
    const { bytesRead, buffer } = await handle.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0)
    return buffer.subarray(0, bytesRead)
  } finally {
    await handle.close()
  }
}

/** The files of the store by their hashes, with their sizes. What is not named by a hash (a temporary file, a stranger's) is not of the store. */
async function sizesIn(dir: string): Promise<{ hash: string; bytes: number }[]> {
  const names = await readdir(path.join(dir, FOLDER)).catch(() => [])
  const sized = await Promise.all(names.filter(isHash).sort().map(async (hash) => ({ hash, bytes: await sizeOf(storedPath(dir, hash)) })))
  return sized.filter((file): file is { hash: string; bytes: number } => file.bytes !== null)
}

/** Every file of the store: its hash, its size, and its type by its first bytes. */
export async function storedFiles(dir: string): Promise<StoredFile[]> {
  const files: StoredFile[] = []
  for (const file of await sizesIn(dir)) files.push({ ...file, type: typeOfBytes(await headOf(storedPath(dir, file.hash))) })
  return files
}

export interface ForServerExport {
  doc: ArchDocument
  /** What whoever asked for the export is told with its file: the pictures that are not here, that are not drawn and that the file leaves out, a sentence each; nothing where there is none. */
  told: { said?: string }
}

/**
 * The document an export of the server is made from (`forExport`): a copy with the stored pictures it uses in
 * hand, read from this workspace's store. With no workspace (the command line on a file) only what is inside
 * the document is in hand; a picture that is not here is drawn as its small picture, and named; one that an
 * export leaves out (src/art/imageText.ts) is said too, and so is a picture that fills the canvas or a shape
 * where the file leaves it out.
 */
export async function withStoredPictures(doc: ArchDocument, dir: string | undefined, format: string): Promise<ForServerExport> {
  const read = async (id: string): Promise<Uint8Array | null> => {
    const hash = entryOf(doc, id)?.hash
    return dir !== undefined && isHash(hash) ? readFile(storedPath(dir, hash)).catch(() => null) : null
  }
  const { doc: copy, notHere, withSmall, notDrawn, leftOut } = await forExport(doc, format, read)
  const said = [notHere.length === 0 ? '' : fileWords.notHereUsed(notHere, withSmall), notDrawn, leftOut].filter(Boolean)
  return { doc: copy, told: said.length === 0 ? {} : { said: said.join(' ') } }
}

/** The uploads of the last minute, by who sent them: under a client's name at its address, and under the address alone. */
const uploads = new Map<string, number[]>()

/**
 * Says whether an upload is one too many for its sender: for the client it names itself, or for the address it
 * comes from (a sender that changes its name with every upload is still one address). One that may go on is
 * counted under both.
 */
function overTheRate(address: string, client: string, now: number): boolean {
  for (const [who, times] of uploads) {
    const recent = times.filter((time) => now - time < MINUTE)
    if (recent.length === 0) uploads.delete(who)
    else uploads.set(who, recent)
  }
  const sent = (who: string): number[] => uploads.get(who) ?? []
  // An address holds no space, so a client's name can never make this key an address.
  const named = `${address} ${client}`
  if (sent(named).length >= FILE_LIMITS.uploadsAMinute || sent(address).length >= FILE_LIMITS.uploadsAMinuteAnAddress) return true
  for (const who of [named, address]) uploads.set(who, [...sent(who), now])
  return false
}

/** A file of the store before it has its name: where it waits, and what was reckoned of it as it came. */
interface Taken {
  temporary: string
  hash: string
  bytes: number
  head: Uint8Array
}

/** Thrown where a new file would make the store larger than a workspace's may be. */
export class StoreFull extends Error {
  readonly limit: number

  constructor(limit: number) {
    super(fileWords.storeFull(limit, 'page'))
    this.limit = limit
  }
}

const temporaryIn = (folder: string): string => path.join(folder, `.${randomBytes(8).toString('hex')}.tmp`)

/**
 * Writes a request's body into a temporary file of the store as it comes, reckoning its hash and its size on
 * the way. Null where it grew over a file's bound: nothing of it is kept then, and the sender can still read
 * the answer.
 */
async function takeBody(req: IncomingMessage, folder: string): Promise<Taken | null> {
  await mkdir(folder, { recursive: true })
  const temporary = temporaryIn(folder)
  const file = createWriteStream(temporary, { flags: 'wx' })
  const hash = createHash('sha256')
  const head: Buffer[] = []
  let bytes = 0
  let headBytes = 0
  try {
    // Left alive when the loop is left early: the sender is still writing, and must be able to read the answer.
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      const part = chunk as Buffer
      bytes += part.length
      if (bytes > FILE_LIMITS.file) break
      hash.update(part)
      if (headBytes < HEAD_BYTES) {
        head.push(part.subarray(0, HEAD_BYTES - headBytes))
        headBytes += part.length
      }
      if (!file.write(part)) await once(file, 'drain')
    }
    file.end()
    await once(file, 'finish')
  } catch (error) {
    file.destroy()
    await rm(temporary, { force: true })
    throw error
  }
  if (bytes > FILE_LIMITS.file) {
    req.resume()
    await rm(temporary, { force: true })
    return null
  }
  return { temporary, hash: hash.digest('hex'), bytes, head: Buffer.concat(head) }
}

/** The last file that waits for its place in each store, by the store's folder. */
const settling = new Map<string, Promise<unknown>>()

/** Runs `task` once every task that was queued for this folder before it has ended, however it ended. */
function inTurn<T>(folder: string, task: () => Promise<T>): Promise<T> {
  const next = (settling.get(folder) ?? Promise.resolve()).then(task)
  const ended = next.catch(() => undefined)
  settling.set(folder, ended)
  void ended.then(() => {
    if (settling.get(folder) === ended) settling.delete(folder)
  })
  return next
}

/**
 * Gives a file that was taken its place in the store, under its hash, and answers its card. Bytes the store
 * holds already are not kept a second time. One file after the other: the room that the store has is asked,
 * and the file gets its name, before the next one asks.
 * @throws StoreFull when the store has no room for it; nothing of it is kept then
 */
const settle = (dir: string, taken: Taken, name: string, limit = storeLimit()): Promise<FileCard> => inTurn(path.resolve(dir, FOLDER), () => place(dir, taken, name, limit))

/** What `settle` does of one file when its turn has come. */
async function place(dir: string, taken: Taken, name: string, limit: number): Promise<FileCard> {
  const card: FileCard = { hash: taken.hash, bytes: taken.bytes, type: typeOfBytes(taken.head), name: cleanName(name), known: false }
  const file = storedPath(dir, taken.hash)
  const known = (await sizeOf(file)) !== null
  const full = !known && (await sizesIn(dir)).reduce((sum, stored) => sum + stored.bytes, 0) + taken.bytes > limit
  if (known || full) await rm(taken.temporary, { force: true })
  else await rename(taken.temporary, file)
  if (full) throw new StoreFull(limit)
  return { ...card, known }
}

/**
 * Keeps bytes that are in hand in a workspace's store, with no server between: the command line's road where
 * it works on a folder.
 * @throws StoreFull
 */
export async function keepFile(dir: string, bytes: Uint8Array, name: string): Promise<FileCard> {
  const folder = path.join(dir, FOLDER)
  await mkdir(folder, { recursive: true })
  const temporary = temporaryIn(folder)
  await writeFile(temporary, bytes, { flag: 'wx' })
  return settle(dir, { temporary, hash: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length, head: bytes.subarray(0, HEAD_BYTES) }, name)
}

async function upload({ req, res, query, by, dir, limit, send, fail }: FileRouteAsk): Promise<void> {
  const name = cleanName(query.get('name'))
  if (overTheRate(req.socket.remoteAddress ?? '', by, Date.now())) {
    req.resume()
    fail(429, fileWords.tooMany)
  }
  const declared = Number(req.headers['content-length'] ?? 0)
  if (declared > FILE_LIMITS.file) {
    // Not reading it would leave the client writing into a closed socket instead of reading the answer.
    req.resume()
    fail(413, fileWords.tooLarge(name, declared))
  }
  const taken = await takeBody(req, path.join(dir, FOLDER))
  if (taken === null) return fail(413, fileWords.tooLarge(name, null))
  try {
    const card = await settle(dir, taken, name, limit)
    send(res, card.known ? 200 : 201, card)
  } catch (error) {
    if (error instanceof StoreFull) return fail(507, error.message)
    throw error
  }
}

/** The header that names a download, where the page said what the file is called. */
function namedDownload(name: string | null): string {
  if (name === null) return DOWNLOAD_ONLY['Content-Disposition']
  return `${DOWNLOAD_ONLY['Content-Disposition']}; filename*=UTF-8''${encodeURIComponent(cleanName(name)).replace(/['()*]/g, (mark) => `%${mark.charCodeAt(0).toString(16).toUpperCase()}`)}`
}

async function download({ req, res, query, dir, fail }: FileRouteAsk, hash: string): Promise<void> {
  if (!isHash(hash)) fail(400, fileWords.notAHash)
  const file = storedPath(dir, hash)
  const bytes = await sizeOf(file)
  if (bytes === null) return fail(404, fileWords.noSuchFile(hash))
  const type = typeOfBytes(await headOf(file))
  const etag = `"${hash}"`
  // The bytes under a hash never change, so a browser may keep them; it asks each time whether they are still here.
  const headers = { ...DOWNLOAD_ONLY, 'Content-Disposition': namedDownload(query.get('name')), 'Cache-Control': 'no-cache', ETag: etag }
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers)
    res.end()
    return
  }
  res.writeHead(200, { ...headers, 'Content-Type': type === 'text/plain' ? 'text/plain; charset=utf-8' : type, 'Content-Length': bytes })
  const stream = createReadStream(file)
  stream.on('error', () => res.destroy())
  stream.pipe(res)
  await once(res, 'close')
}

/** Everything under `/api/files`, after the checks every API request goes through. */
export async function fileRoute(ask: FileRouteAsk): Promise<void> {
  const { req, res, parts, dir, send, fail } = ask
  const method = req.method ?? 'GET'
  const allow = (...methods: string[]): void => {
    if (!methods.includes(method)) fail(405, `${method} is not supported here. Use ${methods.join(' or ')}.`, { allow: methods })
  }
  if (parts.length === 0) {
    allow('GET', 'POST')
    if (method === 'POST') return upload(ask)
    const files = await storedFiles(dir)
    return send(res, 200, { files, bytes: files.reduce((sum, file) => sum + file.bytes, 0), limit: ask.limit ?? storeLimit() })
  }
  if (parts.length > 1) fail(404, 'A file is asked for by its hash alone: /api/files/<hash>.')
  allow('GET')
  return download(ask, parts[0])
}
