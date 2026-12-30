import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import type { Stats } from 'node:fs'
import { lstat, open, readdir, readFile, realpath } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import path from 'node:path'
import { commandLine, earlierEntrySaid } from '../src/api/connect'
import { variableWritten } from '../src/api/variables.mjs'
import { NAME, TECH } from '../src/name.mjs'
import { installedAs } from './host/installed'
import { cliScript } from './paths'

/**
 * What is read of a skill folder and written beside its copy. A leaf: the command line installs with it
 * (cli/skill.ts) and the server hands the same files out (server/connect.ts), which cannot read cli/skill.ts,
 * since that reaches the server itself.
 */

/** Every file of a folder, as paths relative to it, in a stable order. Hidden files are left out. */
export async function listFiles(dir: string, prefix = ''): Promise<string[]> {
  const out: string[] = []
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('.')) continue
    const relative = path.join(prefix, entry.name)
    if (entry.isDirectory()) out.push(...(await listFiles(path.join(dir, entry.name), relative)))
    else if (entry.isFile()) out.push(relative)
  }
  return out
}

/** The most bytes of one file in a person's folder that are read: a larger file is not opened. */
export const BYTES_MOST = 1024 * 1024

/** What stands at a path, itself and not what a link there leads to: undefined where nothing does, null where it cannot be asked. */
export const looked = (file: string): Promise<Stats | undefined | null> => lstat(file).catch((error: NodeJS.ErrnoException) => (error.code === 'ENOENT' ? undefined : null))

/** A plain file that is small enough to be read. */
const isRead = (at: Stats | undefined | null): at is Stats => at?.isFile() === true && at.size <= BYTES_MOST

/**
 * The bytes of a file in a person's folder, where a plain file of at most `BYTES_MOST` bytes stands at the path
 * itself. Undefined for a link, a named pipe, a folder, a device, a larger file, nothing, and what cannot be
 * read: the path is asked first, and none of those is opened. It never waits for another program.
 */
export async function plainFile(file: string): Promise<Buffer | undefined> {
  if (!isRead(await looked(file))) return undefined
  let handle: FileHandle | undefined
  try {
    // Opened so that what took the file's place since it was asked is neither followed nor waited for, and asked again once it is open.
    handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
    const at = await handle.stat()
    if (!isRead(at)) return undefined
    const bytes = Buffer.alloc(at.size)
    const { bytesRead } = await handle.read(bytes, 0, at.size, 0)
    return bytes.subarray(0, bytesRead)
  } catch {
    return undefined
  } finally {
    await handle?.close()
  }
}

/** The line of a head that names the skill by a word of the declaration, in quotation marks or in none. */
const NAMED_AS_THE_SKILL = new RegExp(`^name:\\s*["']?(?:${TECH.skill.read.join('|')})["']?\\s*$`, 'm')

/**
 * True when the folder holds a skill that calls itself by a name of the declaration, today's or an earlier one:
 * something this command put there. Its SKILL.md is read only where it is a plain file of at most 1 MiB: a
 * link, a named pipe or anything else in its place is not opened, and the folder holds no skill.
 */
export async function isArch3dSkill(dir: string): Promise<boolean> {
  const text = (await plainFile(path.join(dir, 'SKILL.md')))?.toString('utf8') ?? ''
  const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ''
  return NAMED_AS_THE_SKILL.test(frontMatter)
}

/** The name of the skill's folder as it is written. */
export const SKILL_NAME = TECH.skill.written

/** The names that the skill had before the one that is written, the newest first. */
export const EARLIER_NAMES = TECH.skill.read.slice(TECH.skill.read.indexOf(SKILL_NAME) + 1)

/** A folder as the system finds it through every link, or as it is written where nothing is there. */
export const real = (dir: string): Promise<string> => realpath(dir).catch(() => path.resolve(dir))

/**
 * The first folder beside the destination, under a name that the skill had before, that holds the skill. The
 * destination itself is no such copy, by whatever path or link it is reached.
 */
export async function earlierCopy(destination: string): Promise<string | undefined> {
  for (const name of EARLIER_NAMES) {
    const folder = path.join(path.dirname(destination), name)
    if ((await isArch3dSkill(folder)) && (await real(folder)) !== (await real(destination))) return folder
  }
  return undefined
}

/**
 * What stands of the skill in the folder where an agent keeps it: nothing (`missing`); every file of this
 * installation's skill with the same bytes (`current`); the skill with a file that differs or is missing
 * (`changed`); nothing in the folder and the skill beside it under a name that it had before (`earlier`, with
 * that folder); or `other`: something that is not the skill, a link where a folder or a file of the skill
 * would stand, or what cannot be read.
 */
export type SkillThere = { is: 'missing' | 'current' | 'changed' | 'other' } | { is: 'earlier'; copy: string }

/** The most files of a skill that are held against a copy. A file of more than `BYTES_MOST` bytes is held by its size alone. */
const FILES_MOST = 200

/** Whether a file of a copy is the installation's: a plain file of the same size and the same bytes. Null where something that is no plain file stands in its place. */
async function sameFile(mine: string, theirs: string): Promise<boolean | null> {
  const [source, copy] = await Promise.all([lstat(mine), looked(theirs)])
  if (copy === undefined) return false
  if (copy === null || !copy.isFile()) return null
  if (source.size !== copy.size) return false
  if (source.size > BYTES_MOST) return true
  const bytes = await plainFile(theirs)
  return bytes === undefined ? null : (await readFile(mine)).equals(bytes)
}

/** Whether each folder on the way to a file of a skill folder is a folder of its own, or is not there: a link would lead the reading elsewhere. */
async function throughNoLink(folder: string, file: string): Promise<boolean> {
  for (let inside = path.dirname(file); inside !== '.'; inside = path.dirname(inside)) {
    const on = await looked(path.join(folder, inside))
    if (on !== undefined && !on?.isDirectory()) return false
  }
  return true
}

/** A digest of the bytes of each file of a skill, by its path in the folder of the skill. */
export type Prints = Readonly<Record<string, string>>

const printOf = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex')

/** The digests of a skill as it lies in a folder, or null where a file of it cannot be read or is too large to be. */
export async function printsOf(source: string): Promise<Prints | null> {
  const files = await listFiles(source).catch((): string[] => [])
  if (!files.includes('SKILL.md') || files.length > FILES_MOST) return null
  const prints: Record<string, string> = {}
  for (const file of files) {
    const bytes = await plainFile(path.join(source, file))
    if (bytes === undefined) return null
    prints[file] = printOf(bytes)
  }
  return prints
}

/** Whether a folder holds every one of these files with those bytes. A file beside them is a person's own and says nothing. */
export async function holdsPrints(folder: string, prints: Prints): Promise<boolean> {
  for (const [file, print] of Object.entries(prints)) {
    const bytes = (await throughNoLink(folder, file)) ? await plainFile(path.join(folder, file)) : undefined
    if (bytes === undefined || printOf(bytes) !== print) return false
  }
  return true
}

/** The files of the installation's skill held against a folder: all the same, some that differ or are missing, or `other` where a link, or anything that is no plain file or folder, stands in the place of one. */
async function heldAgainst(source: string, files: readonly string[], folder: string): Promise<'current' | 'changed' | 'other'> {
  let held: 'current' | 'changed' = 'current'
  for (const file of files) {
    if (!(await throughNoLink(folder, file))) return 'other'
    const same = await sameFile(path.join(source, file), path.join(folder, file))
    if (same === null) return 'other'
    if (!same) held = 'changed'
  }
  return held
}

/**
 * What stands of the skill of `source` (this installation's) in `destination`. It only looks: the names of the
 * folder, and of the skill's own files there their size and, at the same size, their bytes. Every file is asked
 * before it is read, and only a plain file of at most 1 MiB is opened: it follows no link, waits for no other
 * program, starts nothing and writes nothing. LOCAL.md and a file that a person added are not held against
 * anything. A copy under an earlier name counts only beside a folder that holds nothing, as the installer
 * renames it only then; a folder there whose SKILL.md is no such plain file is passed over.
 */
export async function skillThere(source: string, destination: string): Promise<SkillThere> {
  const other: SkillThere = { is: 'other' }
  const files = await listFiles(source).catch((): string[] => [])
  if (!files.includes('SKILL.md') || files.length > FILES_MOST) return other
  const folder = await looked(destination)
  if (folder === null || (folder !== undefined && !folder.isDirectory())) return other
  const names = folder === undefined ? [] : await readdir(destination).catch(() => null)
  if (names === null) return other
  if (names.length === 0) {
    const copy = await earlierCopy(destination)
    if (copy === undefined) return { is: 'missing' }
    return (await looked(copy))?.isDirectory() && (await heldAgainst(source, files, copy)) !== 'other' ? { is: 'earlier', copy } : other
  }
  if (!(await isArch3dSkill(destination))) return other
  return { is: await heldAgainst(source, files, destination) }
}

/** The file added to a copy of the skill: how to run this installation, which the skill itself cannot know. */
export const LOCAL_FILE = 'LOCAL.md'

/** Who writes the notes, the examples that follow from it, and the one sentence under them on where a command finds an app. */
interface WhereSaid {
  from: string
  examples: string[]
  under: string
}

/**
 * What the notes say of where a command finds an app. The installer writes for no app. A running app hands the
 * notes out for itself: its examples reach it as they are written, with its address unless a command that is
 * given none finds it (`byItself`), and none starts a server: one runs, and a second would open another workspace.
 */
function whereSaid(server: string | undefined, byItself: boolean): WhereSaid {
  const variable = variableWritten('SERVER')
  const another = (first: 'An' | 'an'): string =>
    `${first} app at another address, or one that an agent session started, takes \`--server <its address>\` on each command, or \`${variable}=<its address>\` where the commands get their environment.`
  if (server === undefined) {
    const usual = `A command with no address finds the app that a person started on the usual port; ${another('an')}`
    return { from: `Written by \`${NAME.command} skill install\`.`, examples: ['status', 'serve --background', 'catalogue --search database'], under: usual }
  }
  const handedOut = `Handed out by the ${NAME.display} app that runs at ${server}:`
  if (byItself) return { from: `${handedOut} a command finds this app by itself, with neither \`--server\` nor a variable.`, examples: ['status', 'catalogue --search database'], under: another('An') }
  return {
    from: `${handedOut} put \`--server ${server}\` on every command.`,
    examples: [`status --server ${server}`, `catalogue --search database --server ${server}`],
    under: `\`${variable}=${server}\`, set where the commands get their environment, does the same as \`--server\`; in a shell that forgets a variable between two commands, keep \`--server\`.`,
  }
}

/**
 * What an agent on this machine needs that the skill cannot say in general: the exact command that runs this
 * installation, and the MCP configuration that starts its server. `server`: the address of the running app
 * that hands the notes out; `byItself`: a command that is given no address finds that app.
 */
export function localNotes(root: string, mcpConfig: unknown, server?: string, byItself = false): string {
  const command = commandLine(cliScript(root))
  const earlier = earlierEntrySaid()
  const { from, examples, under } = whereSaid(server, byItself)
  // Only the repository is put on the PATH by a link, and the link is written into the folder of npm for the whole computer: the person's step.
  const link = installedAs(root) === 'source' ? [`To type \`${NAME.command}\` in any folder, the person runs \`npm link\` once in \`${root}\`: that step is theirs, not yours.`, ''] : []
  return [
    `# ${NAME.display} on this machine`,
    '',
    `${from} ${NAME.display} is installed in \`${root}\`.`,
    '',
    '## The command',
    '',
    `When \`${NAME.command}\` is not on the PATH, run it like this, from any folder:`,
    '',
    '```bash',
    ...examples.map((example) => `${command} ${example}`),
    '```',
    '',
    under,
    '',
    ...link,
    `(\`${NAME.npx} …\` works too, from inside \`${root}\`.) If it says it has not been built, run \`npm run build\` in that folder.`,
    '',
    '## The MCP server',
    '',
    `To give an agent the ${NAME.display} tools, add this to its MCP configuration (\`.mcp.json\` in a project for Claude Code):`,
    '',
    '```json',
    JSON.stringify(mcpConfig, null, 2),
    '```',
    '',
    ...(earlier === undefined ? [] : [earlier, '']),
  ].join('\n')
}
