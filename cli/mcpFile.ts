import { randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import type { Stats } from 'node:fs'
import { mkdir, open, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import path from 'node:path'
import { entryForms, MCP_FILES } from '../src/api/connect'
import type { McpEntry, McpFileAgent } from '../src/api/connect'
import { NAME, TECH } from '../src/name.mjs'
import { isHome } from './io'
import { BYTES_MOST, looked, plainFile } from './skillFiles'

/**
 * The entry of this app's MCP server in the file where an agent keeps a person's MCP servers (`MCP_FILES`): the
 * one look at it and the one write of it. A leaf: `start` asks and writes with it (cli/host/offer.ts) and the
 * server says what the look found (server/connect.ts). Nothing that the file holds is said, kept or sent.
 */

/** Why a file is left as it is: no plain file of the person's own, too large to read, servers that are set in a way that cannot be told, or a file that lacks the entry and that the person may not write. */
export type Left = 'notPlain' | 'large' | 'form' | 'readOnly'

/** A file as it was looked at: by these it is known again right before a write. Null where no file stood. */
type Seen = Pick<Stats, 'ino' | 'size' | 'mtimeMs' | 'ctimeMs' | 'mode'> | null

/** The entry is not in the agent's file, and the file can take it; `seen` is null where the file would be made, and `folder` is the folder of the file where a write makes that too. */
export interface EntryMissing {
  is: 'missing'
  file: string
  seen: Seen
  folder?: string
}

/** The file cannot take the entry safely, and is left as it is. */
export interface EntryLeft {
  is: 'left'
  file: string
  why: Left
}

/** Under a key that the app reads stands an entry that does not run the app's command: it is not called the app's, and it is never written over. */
export interface EntryOther {
  is: 'other'
  file: string
  key: string
}

/**
 * What stands of the entry: `there`, under a key that the app reads, where it runs the app's command; `other`,
 * where the entry under such a key runs something else; `missing`; `left`, in a file that cannot take it
 * safely; `none`, where the agent keeps no file in this home: it has no folder there, the variable that moves
 * its folder is set, or no home folder is known.
 */
export type EntryThere = { is: 'there' | 'none' } | EntryMissing | EntryLeft | EntryOther

/** What a file holds of the entry: it (true), nothing under a key of the app (false), or under such a key something that does not run the app's command. */
type Holds = boolean | { other: string }

/** The values of the environment that are read: whether the variable of an agent's folder is set. */
export type Env = Readonly<Record<string, string | undefined>>

const SERVERS = 'mcpServers'
/** The keys under which an entry is this app's, compared letter by letter: a key that only looks like one is another server's. */
const OURS: readonly string[] = TECH.mcpKey.read

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const blankEnd = (text: string, at: number): number => {
  while (/\s/.test(text[at] ?? '')) at++
  return at
}

/** Where the value that begins at `at` ends, in a text that is JSON. */
function valueEnd(text: string, at: number): number {
  let depth = 0
  let i = at
  do {
    const mark = text[i]
    if (mark === '"') {
      for (i++; text[i] !== '"'; i++) if (text[i] === '\\') i++
    } else if (mark === '{' || mark === '[') depth++
    else if (mark === '}' || mark === ']') depth--
    i++
  } while (depth > 0)
  // A number or a word ends before the next mark.
  while (!/[\s,:}\]]/.test(text[i] ?? ',')) i++
  return i
}

/** A member of an object in a text that is JSON: its key as it reads, where the key begins, and where its value begins and ends. */
interface Member {
  key: string
  at: number
  from: number
  to: number
}

/** The members of the object that opens at `open`, and where it closes. */
function members(text: string, open: number): { all: Member[]; close: number } {
  const all: Member[] = []
  let i = blankEnd(text, open + 1)
  while (text[i] !== '}') {
    const keyEnd = valueEnd(text, i)
    const from = blankEnd(text, blankEnd(text, keyEnd) + 1)
    const to = valueEnd(text, from)
    all.push({ key: JSON.parse(text.slice(i, keyEnd)) as string, at: i, from, to })
    i = blankEnd(text, to)
    if (text[i] === ',') i = blankEnd(text, i + 1)
  }
  return { all, close: i }
}

/**
 * Whether a command with its arguments runs this app's MCP server, told by their letters as the app writes
 * them (`mcpEntry`): the command is `node`, by its name alone or by a path; the first argument is the command
 * line of a copy of the app, a path that ends in `cli/bin.js`; the second is `mcp`. What follows is the app's
 * own to read (`--server`, `--dir`). No path is opened, so a copy of the app counts wherever it is installed.
 */
function runsTheApp(command: unknown, args: unknown): boolean {
  if (typeof command !== 'string' || !Array.isArray(args)) return false
  const [script, word]: unknown[] = args
  return /^node(?:\.exe)?$/i.test(command.split(/[\\/]/).at(-1) ?? '') && typeof script === 'string' && /(?:^|[\\/])cli[\\/]bin\.js$/.test(script) && word === 'mcp'
}

/** What a JSON file holds of the entry; null where it is no JSON object, or `mcpServers` is no object or stands twice. */
function jsonHolds(text: string): Holds | null {
  let held: unknown
  try {
    held = JSON.parse(text)
  } catch {
    return null
  }
  if (!isObject(held)) return null
  if (!Object.hasOwn(held, SERVERS)) return false
  const servers = held[SERVERS]
  if (!isObject(servers) || members(text, text.indexOf('{')).all.filter(({ key }) => key === SERVERS).length !== 1) return null
  const keys = OURS.filter((key) => Object.hasOwn(servers, key))
  const runs = (server: unknown): boolean => isObject(server) && runsTheApp(server.command, server.args)
  if (keys.some((key) => runs(servers[key]))) return true
  return keys.length === 0 ? false : { other: keys[0] }
}

/** The blanks at the head of the line that holds `at`. */
const indentAt = (text: string, at: number): string => /^[ \t]*/.exec(text.slice(text.lastIndexOf('\n', at - 1) + 1))?.[0] ?? ''

const lineEnd = (text: string): string => (text.includes('\r\n') ? '\r\n' : '\n')

/**
 * The text with one more member in the object that opens at `open`, after its last one. Every member that
 * stood stands as it was written, in its place: the member is laid in as the object sets its own apart (each
 * on a line of its own with that indent, or all on one line), with the line ends of the text. Every other
 * letter of the text stands too, but the blanks inside an object that held no member: the new member takes
 * their place.
 */
function withMember(text: string, open: number, key: string, value: unknown, unit: string): string {
  const { all, close } = members(text, open)
  const last = all.at(-1)
  const lines = (indent: string): string => JSON.stringify(value, null, unit).split('\n').join(`${lineEnd(text)}${indent}`)
  if (last !== undefined) {
    const apart = /\s*$/.exec(text.slice(0, last.at))?.[0] ?? ''
    const worth = apart.includes('\n') ? lines(indentAt(text, last.at)) : JSON.stringify(value)
    return `${text.slice(0, last.to)},${apart}${JSON.stringify(key)}: ${worth}${text.slice(last.to)}`
  }
  if (!text.includes('\n')) return `${text.slice(0, open + 1)}${JSON.stringify(key)}: ${JSON.stringify(value)}${text.slice(close)}`
  const outer = indentAt(text, open)
  return `${text.slice(0, open + 1)}${lineEnd(text)}${outer}${unit}${JSON.stringify(key)}: ${lines(`${outer}${unit}`)}${lineEnd(text)}${outer}${text.slice(close)}`
}

/** A JSON file's text with the entry laid into `mcpServers`, which is added after the last key where the file has none. */
function jsonWith(text: string, key: string, server: unknown): string {
  const top = text.indexOf('{')
  const { all } = members(text, top)
  const unit = (all[0] === undefined ? '' : indentAt(text, all[0].at)) || '  '
  const servers = all.find((member) => member.key === SERVERS)
  return servers === undefined ? withMember(text, top, SERVERS, { [key]: server }, unit) : withMember(text, servers.from, key, server, unit)
}

/** Whether `next` reads as `text` does, key for key and in their order, but for the one entry. */
function sameButTheEntry(text: string, next: string, key: string, server: unknown): boolean {
  const was = JSON.parse(text) as Record<string, unknown>
  const servers = Object.hasOwn(was, SERVERS) ? (was[SERVERS] as Record<string, unknown>) : {}
  return JSON.stringify(JSON.parse(next)) === JSON.stringify({ ...was, [SERVERS]: { ...servers, [key]: server } })
}

/** The head of a table of one MCP server, or of a table under it (`[mcp_servers.<name>.env]`, with what follows the name kept apart): the only way of naming `mcp_servers` that is told by lines. */
const TABLE = /^[ \t]*\[mcp_servers\.([A-Za-z0-9_-]+)((?:\.[A-Za-z0-9_-]+)*)\][ \t]*(?:#.*)?$/
/** A TOML text on one line, at the head of what is read: between double marks with its escapes, or between single ones. */
const TEXT = /^(?:"(?:[^"\\\n]|\\.)*"|'[^'\n]*')/
/** A line that sets a key written between quotation marks, or a key of several parts that begins with one. */
const QUOTED_KEY = /^[ \t]*(?:"(?:[^"\\]|\\.)*"|'[^']*')[ \t]*[.=]/
/** What may stand after a value on its line: blanks and a comment. */
const LINE_REST = /^[ \t]*(?:#[^\n]*)?(?:\n|$)/

/**
 * A TOML text of one line as it reads; undefined where it cannot be told: an escape that JSON does not know
 * (the two write every other escape alike).
 */
function tomlText(written: string): string | undefined {
  if (written.startsWith("'")) return written.slice(1, -1)
  try {
    const read: unknown = JSON.parse(written)
    return typeof read === 'string' ? read : undefined
  } catch {
    return undefined
  }
}

/** The value of a TOML key where it is one text of one line and nothing but a comment follows on its line; undefined for anything else. */
function tomlOneText(value: string): string | undefined {
  const rest = value.trimStart()
  const written = TEXT.exec(rest)?.[0]
  return written !== undefined && LINE_REST.test(rest.slice(written.length)) ? tomlText(written) : undefined
}

/**
 * The value of a TOML key where it is a list of texts, on one line or on several, with blanks, comments and a
 * comma after the last; undefined for anything else: a list in the list, a number, a text of several lines,
 * a list that does not close, something after it on its line.
 */
function tomlTexts(value: string): string[] | undefined {
  const texts: string[] = []
  let rest = value.trimStart()
  if (!rest.startsWith('[')) return undefined
  const on = (length: number): void => {
    rest = rest.slice(length).replace(/^(?:\s+|#[^\n]*)+/, '')
  }
  on(1)
  while (!rest.startsWith(']')) {
    const written = TEXT.exec(rest)?.[0]
    const text = written === undefined ? undefined : tomlText(written)
    if (written === undefined || text === undefined) return undefined
    texts.push(text)
    on(written.length)
    if (rest.startsWith(',')) on(1)
    else if (!rest.startsWith(']')) return undefined
  }
  return LINE_REST.test(rest.slice(1)) ? texts : undefined
}

/** What follows `<key> =` in the lines of a table, to the end of those lines; undefined where the key is not set there, null where it is set twice. */
function valueIn(body: readonly string[], key: 'command' | 'args'): string | undefined | null {
  const set = new RegExp(`^[ \\t]*${key}[ \\t]*=`)
  const at = body.flatMap((line, index) => (set.test(line) ? [index] : []))
  if (at.length !== 1) return at.length === 0 ? undefined : null
  return [body[at[0]].replace(set, ''), ...body.slice(at[0] + 1)].join('\n')
}

/**
 * Whether the lines of a server's table run this app's command, by its keys `command` and `args`; null where
 * the lines cannot tell: a text of several lines among them, a key between quotation marks, a key that is set
 * twice, or a value of one of the two that is not read as a text or as a list of texts.
 */
function tomlRuns(body: readonly string[]): boolean | null {
  if (body.some((line) => /"""|'''/.test(line) || QUOTED_KEY.test(line))) return null
  const [command, args] = [valueIn(body, 'command'), valueIn(body, 'args')]
  if (command === null || args === null) return null
  const program = command === undefined ? undefined : tomlOneText(command)
  const list = args === undefined ? undefined : tomlTexts(args)
  if ((command !== undefined && program === undefined) || (args !== undefined && list === undefined)) return null
  return runsTheApp(program, list)
}
/** A head or a key whose first word is a quoted text with an escape in it: it may spell any name. */
const SPELLED = /^[ \t]*\[{0,2}[ \t]*"[^"]*\\/

/** Whether a TOML text ends inside a text of several lines: a table added after it would be part of that text. */
function endsInText(text: string): boolean {
  let open = ''
  for (let i = 0; i < text.length; i++) {
    const mark = text[i]
    if (open === '') {
      if (mark === '#') {
        const end = text.indexOf('\n', i)
        i = end < 0 ? text.length : end
      } else if (mark === '"' || mark === "'") {
        open = text.startsWith(mark.repeat(3), i) ? mark.repeat(3) : mark
        i += open.length - 1
      }
    } else if (open[0] === '"' && mark === '\\') i++
    else if (text.startsWith(open, i)) {
      i += open.length - 1
      open = ''
    } else if (open.length === 1 && mark === '\n') open = ''
  }
  return open.length === 3
}

/**
 * What a TOML file holds of the entry, told by its lines alone; null where they cannot tell: a line names
 * `mcp_servers` in another way than as the head of a server's table (an inline table, a dotted key, a quoted or
 * spaced head, a comment), a name may be spelled by an escape, the file ends inside a text of several lines, or
 * the lines of the table of a key of the app do not tell what it runs (`tomlRuns`). The lines of a table are
 * those from its head to the next line that opens with a bracket.
 */
function tomlHolds(text: string): Holds | null {
  const lines = text.split(/\r?\n/)
  const tables: boolean[] = []
  let named: string | undefined
  let untold = false
  for (const [at, line] of lines.entries()) {
    const [, name, under] = TABLE.exec(line) ?? []
    if (name === undefined && (line.includes('mcp_servers') || SPELLED.test(line))) return null
    if (name === undefined || !OURS.includes(name)) continue
    named ??= name
    if (under !== '') continue
    const next = lines.findIndex((later, index) => index > at && /^[ \t]*\[/.test(later))
    const runs = tomlRuns(lines.slice(at + 1, next < 0 ? undefined : next))
    if (runs === null) untold = true
    else tables.push(runs)
  }
  if (endsInText(text) || untold) return null
  if (named === undefined) return false
  return tables.includes(true) ? true : { other: named }
}

/** A file or folder of the person's own, where the system says whose a file is. */
export const own = (at: Stats): boolean => typeof process.getuid !== 'function' || at.uid === process.getuid()

/** The folder of an agent in a home: the first step of its file's path. */
const agentFolder = (agent: McpFileAgent, home: string): string => path.join(home, MCP_FILES[agent].file[0])

/** The look, with the text that it read where the entry is missing from a file that stands. */
async function look(agent: McpFileAgent, home: string, env: Env): Promise<{ there: EntryThere; text?: string }> {
  const { file: steps, form, moved } = MCP_FILES[agent]
  if (!isHome(home) || (env[moved] ?? '') !== '') return { there: { is: 'none' } }
  const file = path.join(home, ...steps)
  const left = (why: Left): { there: EntryThere } => ({ there: { is: 'left', file, why } })
  // Each folder between the home and the file is a plain folder of the person's own: a link there would lead elsewhere.
  for (let depth = 1; depth < steps.length; depth++) {
    const at = path.join(home, ...steps.slice(0, depth))
    const folder = await looked(at)
    if (folder === undefined) return { there: depth === 1 ? { is: 'none' } : { is: 'missing', file, seen: null, folder: at } }
    if (folder === null || !folder.isDirectory() || !own(folder)) return left('notPlain')
  }
  const at = await looked(file)
  if (at === undefined) return { there: { is: 'missing', file, seen: null } }
  // A file with a second name is another file's too: a new file in its place would part the two.
  if (at === null || !at.isFile() || at.nlink > 1 || !own(at)) return left('notPlain')
  if (at.size > BYTES_MOST) return left('large')
  const bytes = await plainFile(file)
  if (bytes === undefined) return left('notPlain')
  const text = bytes.toString('utf8')
  // Bytes that are no text would not be written back as they were.
  if (!Buffer.from(text, 'utf8').equals(bytes)) return left('form')
  const holds = form === 'json' ? jsonHolds(text) : tomlHolds(text)
  if (holds === null) return left('form')
  if (holds === true) return { there: { is: 'there' } }
  if (holds !== false) return { there: { is: 'other', file, key: holds.other } }
  // A person who took their own right to write away meant it: the file is not written, and not replaced by a new one.
  return (at.mode & constants.S_IWUSR) === 0 ? left('readOnly') : { there: { is: 'missing', file, seen: at }, text }
}

/**
 * What stands of this app's entry in the file where an agent keeps a person's MCP servers, in a home. It only
 * looks, and writes nothing. It reads a plain file of the person's own alone: the path is asked first, no link
 * at the file or at a folder between it and the home is followed, a file of more than 1 MiB is not opened, and
 * a named pipe is never waited for. A file without the entry that its owner may not write is left as it is.
 */
export async function mcpEntryThere(agent: McpFileAgent, home: string, env: Env): Promise<EntryThere> {
  return (await look(agent, home, env)).there
}

/** The key and the server of an entry as they are written into a JSON file: under the key that is written, whichever key the entry holds its server under. */
const keyAndServer = (entry: McpEntry): [string, unknown] => Object.entries((JSON.parse(entryForms(entry).json) as McpEntry).mcpServers)[0]

/** The entry as it is written for an agent, line by line: its key and its server in a JSON file, its table in a TOML file. */
export function entryLines(agent: McpFileAgent, entry: McpEntry): string[] {
  if (MCP_FILES[agent].form === 'toml') return entryForms(entry).codex.split('\n')
  const [key, server] = keyAndServer(entry)
  return `${JSON.stringify(key)}: ${JSON.stringify(server, null, 2)}`.split('\n')
}

const same = (one: Seen, other: Seen): boolean => (one === null || other === null ? one === other : one.ino === other.ino && one.size === other.size && one.mtimeMs === other.mtimeMs && one.ctimeMs === other.ctimeMs)

/**
 * What an addition did: `added`; `changed`: the file is not as it was shown; why the file is left; or `busy`:
 * another process may add in the agent's folder now, with the file there that says so.
 */
export type Added = 'added' | 'changed' | Left | { busy: string }

/**
 * Lays the entry into a JSON file. The new text is written to a new file beside it, made only where no file of
 * that name stands, with the mode of the file that stood (for the person alone where none did), and renamed
 * into its place once the file was asked again: a process that ends meanwhile leaves the file whole.
 */
async function jsonAdd(file: string, seen: Seen, text: string | undefined, entry: McpEntry): Promise<Added> {
  const [key, server] = keyAndServer(entry)
  const next = text === undefined ? `${JSON.stringify({ [SERVERS]: { [key]: server } }, null, 2)}\n` : jsonWith(text, key, server)
  if (text !== undefined && !sameButTheEntry(text, next, key, server)) return 'form'
  if ((await looked(path.dirname(file))) === undefined) await mkdir(path.dirname(file))
  const fresh = `${file}.${randomBytes(6).toString('hex')}.new`
  const handle = await open(fresh, 'wx', 0o600)
  try {
    try {
      await handle.writeFile(next)
      if (seen !== null) await handle.chmod(seen.mode & 0o777)
    } finally {
      await handle.close()
    }
    const now = await looked(file)
    if (now === null || !same(now ?? null, seen)) return 'changed'
    await rename(fresh, file)
    return 'added'
  } finally {
    // Gone already where it took the file's place.
    await unlink(fresh).catch(() => {})
  }
}

/**
 * Adds the table at the end of a TOML file in one write, after an empty line, with the line ends of the file:
 * every byte that stood stands. A file that was not there is made new, only where none stands by then. The
 * opening never waits: where a link or a named pipe took the file's place since the look, nothing is written.
 */
async function tomlAdd(file: string, seen: Seen, text: string | undefined, entry: McpEntry): Promise<Added> {
  const lines = entryForms(entry).codex.split('\n')
  if (seen === null || text === undefined) {
    await writeFile(file, `${lines.join('\n')}\n`, { flag: 'wx', mode: 0o600 })
    return 'added'
  }
  const end = lineEnd(text)
  const apart = text === '' ? '' : text.endsWith('\n') ? end : `${end}${end}`
  let handle: FileHandle
  try {
    // Opened so that what took the file's place since the look is neither followed nor waited for.
    handle = await open(file, constants.O_WRONLY | constants.O_APPEND | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  } catch (error) {
    // A link stands there now, or a named pipe that nobody reads.
    if (['ELOOP', 'ENXIO'].includes((error as NodeJS.ErrnoException).code ?? '')) return 'changed'
    throw error
  }
  try {
    // Asked again through the opening itself: only the plain file that the look saw is written to.
    const at = await handle.stat()
    if (!at.isFile() || !same(at, seen)) return 'changed'
    await handle.write(`${apart}${lines.join(end)}${end}`)
    return 'added'
  } finally {
    await handle.close()
  }
}

/** How the name of the small file ends that a process lays in an agent's folder while it adds the entry: before it stands the number of the process. */
const AT_WORK = `.${NAME.command}-adds`
/** How long such a file counts: one that is older was left by a process that ended. */
const AT_WORK_MOST_MS = 30_000
/** How far ahead of this process's clock the time of such a file may lie: the clock of the files and this one are read apart. */
const AT_WORK_AHEAD_MOST_MS = 2000

/** The number of the process in the name of a mark, as a system writes one: digits alone, with no nought in front. Undefined for any other name. */
function markNumber(name: string): number | undefined {
  const number = name.endsWith(AT_WORK) ? name.slice(0, -AT_WORK.length) : ''
  return /^[1-9][0-9]{0,9}$/.test(number) ? Number(number) : undefined
}

/**
 * Whether the process of a mark still adds. The mark is one that this app lays: a plain, empty file of the
 * person's own with one name, laid within the last 30 seconds; and a process of that number runs as this
 * person. Any other file of such a name is not a mark, and is passed over.
 */
async function atWork(mark: string, pid: number): Promise<boolean> {
  const at = await looked(mark)
  if (!at?.isFile() || at.size !== 0 || at.nlink !== 1 || !own(at)) return false
  const age = Date.now() - at.mtimeMs
  if (age > AT_WORK_MOST_MS || age < -AT_WORK_AHEAD_MOST_MS) return false
  try {
    // Signal 0 sends nothing: it asks whether the process is there. A process of another user (EPERM) adds nothing in this home.
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/**
 * Runs `add` only where no other process adds in the same folder now; `busy` where one does, with its mark.
 * Each lays its mark before it looks for the others, so of two that start at once one sees the other, or each
 * sees the other: never do both add. The mark is made only where no file of its name stands: a file that
 * stands there is not this process's own, so it is not opened, not emptied and not taken away, and nothing is
 * added (`busy`, with that file). The mark that was made is taken away in every way out.
 */
async function alone(folder: string, add: () => Promise<Added>): Promise<Added> {
  const mine = path.join(folder, `${process.pid}${AT_WORK}`)
  try {
    await (await open(mine, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600)).close()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    return { busy: mine }
  }
  try {
    for (const name of await readdir(folder)) {
      const pid = markNumber(name)
      if (pid !== undefined && pid !== process.pid && (await atWork(path.join(folder, name), pid))) return { busy: path.join(folder, name) }
    }
    return await add()
  } finally {
    await unlink(mine).catch(() => {})
  }
}

/** The look made again after a yes: the file where it still lacks the entry and is as it was shown, with its text; else what the addition says. */
async function asShown(agent: McpFileAgent, home: string, env: Env, shown: EntryMissing): Promise<{ stopped: Added } | { there: EntryMissing; text?: string }> {
  const { there, text } = await look(agent, home, env)
  if (there.is === 'left') return { stopped: there.why }
  if (there.is !== 'missing' || !same(there.seen, shown.seen)) return { stopped: 'changed' }
  return { there, text }
}

/**
 * Adds the entry to the agent's file, which the look found without it (`shown`). The look is made again twice.
 * First before anything is made: the mark of this process is laid in the agent's folder only once every folder
 * on the way is held to be a plain folder of the person's own, and the file to be as it was shown. Then under
 * the mark, right before the write: a file that is not as it was shown gets nothing, and an entry under a key
 * that the app reads is never written over. Every other key or line of the file stays as it is, in its order;
 * of a JSON file only the blanks inside an empty object that is filled go. Where the system refuses a write,
 * its error is thrown.
 */
export async function addMcpEntry(agent: McpFileAgent, home: string, env: Env, entry: McpEntry, shown: EntryMissing): Promise<Added> {
  // No look says missing where no home is known: nothing was shown there.
  if (!isHome(home)) return 'changed'
  const before = await asShown(agent, home, env, shown)
  if ('stopped' in before) return before.stopped
  return alone(agentFolder(agent, home), async () => {
    const now = await asShown(agent, home, env, shown)
    if ('stopped' in now) return now.stopped
    return (MCP_FILES[agent].form === 'json' ? jsonAdd : tomlAdd)(now.there.file, now.there.seen, now.text, entry)
  })
}
