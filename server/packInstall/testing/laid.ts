import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PACK_FILE } from '../../../src/extend/packs/manifest'

/**
 * Folders for the cases of a look, made by the case itself: no file of a stranger is kept in the repository,
 * and a name with a mark that no person sees is made from the mark's number.
 */

/** What is laid under a name: a text; so many bytes; a folder with what it holds; a link to a place; a pipe with a name. */
export type Laid = string | number | { [name: string]: Laid } | { link: string } | 'fifo'

export const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#2f6fde"/></svg>'

/** The example pack that comes with the app. */
export const HELLO = fileURLToPath(new URL('../../../examples/packs/hello', import.meta.url))
const HELLO_SAYS = JSON.parse(fs.readFileSync(path.join(HELLO, PACK_FILE), 'utf8')) as { format: string; version: number }

/** A small file that brings the kinds named, under a name of its own: its form is the example's. */
export function smallFile(name: string, ...brings: string[]): string {
  return JSON.stringify({ format: HELLO_SAYS.format, version: HELLO_SAYS.version, name, brings: Object.fromEntries(brings.map((kind) => [kind, { contract: 1 }])) })
}

const isLink = (laid: Laid): laid is { link: string } => typeof laid === 'object' && typeof (laid as { link?: unknown }).link === 'string'

/** Lays `holds` in a folder that is made for it, and says where the folder is. */
export function lay(folder: string, holds: { [name: string]: Laid }): string {
  fs.mkdirSync(folder, { recursive: true })
  for (const [name, laid] of Object.entries(holds)) {
    const file = path.join(folder, name)
    if (laid === 'fifo') execFileSync('mkfifo', [file])
    else if (typeof laid === 'string') fs.writeFileSync(file, laid)
    else if (typeof laid === 'number') {
      // So many bytes without one written: the size is what a look asks.
      fs.writeFileSync(file, '')
      fs.truncateSync(file, laid)
    }
    else if (isLink(laid)) fs.symlinkSync(laid.link, file)
    else lay(file, laid)
  }
  return folder
}

/** One file that was opened: its path, with the flags it was opened by. */
export interface Opened {
  file: string
  flags: unknown
}

/** Writes down every file that is opened from now on; `stop` ends it and puts the opening back as it was. */
function watching(): { files: Opened[]; stop: () => void } {
  const real = fs.openSync
  const files: Opened[] = []
  fs.openSync = ((...asked: Parameters<typeof fs.openSync>) => (files.push({ file: String(asked[0]), flags: asked[1] }), real(...asked))) as typeof fs.openSync
  syncBuiltinESMExports()
  return {
    files,
    stop: () => {
      fs.openSync = real
      syncBuiltinESMExports()
    },
  }
}

/** What is opened while `run` runs: each path with the flags it was opened by. */
export function opened(run: () => unknown): Opened[] {
  const { files, stop } = watching()
  try {
    run()
  } finally {
    stop()
  }
  return files
}

/** What is opened until a `run` that waits has ended, with what it answered. */
export async function openedUntil<T>(run: () => Promise<T>): Promise<{ files: Opened[]; answer: T }> {
  const { files, stop } = watching()
  try {
    return { files, answer: await run() }
  } finally {
    stop()
  }
}

/**
 * The files that are opened while `run` runs, each by the names of its folders: a file that is opened through a
 * folder that is held open is said under the name that the folder was opened by, and the opening of a folder to
 * be held is none of them.
 */
export function filesRead(run: () => unknown): Opened[] {
  const real = fs.openSync
  const files: Opened[] = []
  const folders = new Map<number, string>()
  fs.openSync = ((...asked: Parameters<typeof fs.openSync>) => {
    const [, held, rest = ''] = /^\/proc\/self\/fd\/(\d+)(\/.*)?$/.exec(String(asked[0])) ?? []
    const file = folders.has(Number(held)) ? `${folders.get(Number(held))}${rest}` : String(asked[0])
    const folder = (Number(asked[1]) & fs.constants.O_DIRECTORY) !== 0
    if (!folder) files.push({ file, flags: asked[1] })
    const answered = real(...asked)
    if (folder) folders.set(answered, file)
    return answered
  }) as typeof fs.openSync
  syncBuiltinESMExports()
  try {
    run()
  } finally {
    fs.openSync = real
    syncBuiltinESMExports()
  }
  return files
}

/** What a reading did with files and folders: each opening that answered, each folder that was listed, and how many openings were closed. */
export interface Seen {
  opened: Opened[]
  listed: string[]
  closed: number
}

/** Writes down every opening, listing and closing from now on; `before` is told each path that is about to be opened. `stop` puts the three back as they were. */
function watchingAll(before?: (file: string) => void): { seen: Seen; stop: () => void } {
  const real = { openSync: fs.openSync, opendirSync: fs.opendirSync, closeSync: fs.closeSync }
  const seen: Seen = { opened: [], listed: [], closed: 0 }
  fs.openSync = ((...asked: Parameters<typeof fs.openSync>) => {
    before?.(String(asked[0]))
    const answered = real.openSync(...asked)
    seen.opened.push({ file: String(asked[0]), flags: asked[1] })
    return answered
  }) as typeof fs.openSync
  fs.opendirSync = ((...asked: Parameters<typeof fs.opendirSync>) => (seen.listed.push(String(asked[0])), real.opendirSync(...asked))) as typeof fs.opendirSync
  fs.closeSync = ((held: number) => {
    seen.closed += 1
    real.closeSync(held)
  }) as typeof fs.closeSync
  syncBuiltinESMExports()
  return {
    seen,
    stop: () => {
      Object.assign(fs, real)
      syncBuiltinESMExports()
    },
  }
}

/** What is opened, listed and closed while `run` runs, also where it throws; `before` is told each path that is about to be opened, so that a case lays something else under a name at an exact step. */
export function seenIn(run: () => unknown, before?: (file: string) => void): Seen & { threw: boolean } {
  const { seen, stop } = watchingAll(before)
  try {
    run()
    return { ...seen, threw: false }
  } catch {
    return { ...seen, threw: true }
  } finally {
    stop()
  }
}

/** What is opened, listed and closed until a `run` that waits has ended, with what it answered. */
export async function seenUntil<T>(run: () => Promise<T>, before?: (file: string) => void): Promise<Seen & { answer: T }> {
  const { seen, stop } = watchingAll(before)
  try {
    const answer = await run()
    return { ...seen, answer }
  } finally {
    stop()
  }
}

/** The openings of a folder among what was opened: those that ask for a folder and nothing else. */
export const foldersOpened = (files: readonly Opened[]): Opened[] => files.filter(({ flags }) => (Number(flags) & fs.constants.O_DIRECTORY) !== 0)

/** Whoever runs as root reads every folder, so a folder without rights shows nothing there. */
export const readsEverything = process.getuid?.() === 0
