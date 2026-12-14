import { execFileSync, spawnSync } from 'node:child_process'
import { closeSync, constants, openSync } from 'node:fs'
import { chmod, link, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { entryForms, mcpEntry } from '../src/api/connect'
import type { McpFileAgent } from '../src/api/connect'
import { NAME, TECH } from '../src/name.mjs'
import { addMcpEntry, entryLines, mcpEntryThere } from './mcpFile'
import type { Added, EntryThere } from './mcpFile'
import { BYTES_MOST } from './skillFiles'

/**
 * The entry of the app's MCP server in the file of Kiro CLI and of Codex CLI: what the look says of a home and
 * what an addition leaves there. Every row has a home of its own; no program of an agent is started.
 */

const ENTRY = mcpEntry('/opt/superglass/cli/bin.js')
const KEY = TECH.mcpKey.written
const EARLIER = TECH.mcpKey.read.find((key) => key !== KEY) ?? ''
const SERVER = ENTRY.mcpServers[KEY]
const SERVERS_KEY = 'mcpServers'
const TABLE = entryForms(ENTRY).codex

/** What a row does right after a look read the agent's file: something that takes the file's place between the look and the write. */
const afterRead = vi.hoisted((): { run?: () => Promise<void> } => ({}))

vi.mock('./skillFiles', async (original) => {
  const real = await original<typeof import('./skillFiles')>()
  const plainFile: typeof real.plainFile = async (file) => {
    const bytes = await real.plainFile(file)
    await afterRead.run?.()
    return bytes
  }
  return { ...real, plainFile }
})

let root: string
let made = 0

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'mcp-file-'))
})

afterEach(() => {
  vi.restoreAllMocks()
  delete afterRead.run
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A new home with these folders and these files, each by its path from the home. */
async function homeWith(files: Record<string, string | Buffer> = {}, folders: string[] = []): Promise<string> {
  const home = path.join(root, `home-${made++}`)
  await mkdir(home)
  for (const folder of [...folders, ...Object.keys(files).map((file) => path.dirname(file))]) await mkdir(path.join(home, folder), { recursive: true })
  for (const [file, bytes] of Object.entries(files)) await writeFile(path.join(home, file), bytes)
  return home
}

const KIRO = '.kiro/settings/mcp.json'
const CODEX = '.codex/config.toml'
const FILES = { kiro: KIRO, codex: CODEX } as const
const fileOf = (agent: McpFileAgent, home: string): string => path.join(home, FILES[agent])
const looks = (agent: McpFileAgent, home: string, env: Record<string, string> = {}): Promise<EntryThere> => mcpEntryThere(agent, home, env)
const is = async (agent: McpFileAgent, home: string): Promise<string> => {
  const there = await looks(agent, home)
  return there.is === 'left' ? `left: ${there.why}` : there.is
}

/** Looks, and adds where the look says missing; what the addition says, and the bytes of the file before and after. */
async function adds(agent: McpFileAgent, home: string, meanwhile: () => Promise<void> = async () => {}): Promise<{ did: Added; before: Buffer | null; after: Buffer }> {
  const shown = await looks(agent, home)
  if (shown.is !== 'missing') throw new Error(`the look says ${shown.is}`)
  const before = await readFile(shown.file).catch(() => null)
  await meanwhile()
  const did = await addMcpEntry(agent, home, {}, ENTRY, shown)
  return { did, before, after: await readFile(shown.file) }
}

/** Everything that stands in the folder of an agent, by name. */
const inFolder = (agent: McpFileAgent, home: string): Promise<string[]> => readdir(path.dirname(fileOf(agent, home)))

describe('the look at the file of Kiro CLI', () => {
  it('says missing where the file holds other servers, where it holds no mcpServers, where it is not there beside the folder of the agent, and where the folder settings is not there either', async () => {
    expect(await is('kiro', await homeWith({ [KIRO]: '{"mcpServers": {"mine": {"command": "x"}}}' }))).toBe('missing')
    expect(await is('kiro', await homeWith({ [KIRO]: '{"identityProvider": {}}' }))).toBe('missing')
    expect(await is('kiro', await homeWith({}, ['.kiro/settings']))).toBe('missing')
    expect(await is('kiro', await homeWith({}, ['.kiro']))).toBe('missing')
  })

  it('names the folder of the file only where that is not there either, so that a list can say that a write makes it too', async () => {
    const [bare, whole] = [await homeWith({}, ['.kiro']), await homeWith({}, ['.kiro/settings'])]
    expect(await looks('kiro', bare)).toEqual({ is: 'missing', file: fileOf('kiro', bare), seen: null, folder: path.join(bare, '.kiro', 'settings') })
    expect(await looks('kiro', whole)).toEqual({ is: 'missing', file: fileOf('kiro', whole), seen: null })
    expect(await looks('codex', await homeWith({}, ['.codex']))).not.toHaveProperty('folder')
  })

  it('says none where the agent has no folder in the home, and where the variable that moves its folder is set', async () => {
    expect(await is('kiro', await homeWith())).toBe('none')
    const home = await homeWith({ [KIRO]: '{}' })
    expect(await looks('kiro', home, { KIRO_HOME: '/elsewhere' })).toEqual({ is: 'none' })
    expect(await looks('kiro', home, { KIRO_HOME: '', CODEX_HOME: '/elsewhere' })).toMatchObject({ is: 'missing' })
  })

  it.each([KEY, EARLIER])('says there where the entry of the app stands under the key %s', async (key) => {
    expect(await is('kiro', await homeWith({ [KIRO]: JSON.stringify({ mcpServers: { other: {}, [key]: SERVER } }) }))).toBe('there')
  })

  it.each([
    ['another copy of the app, wherever it is installed', { command: 'node', args: ['/srv/another copy/cli/bin.js', 'mcp'] }],
    ['the app with the address of a server and a folder behind it', { command: 'node', args: [...SERVER.args, '--server', 'http://127.0.0.1:4317', '--dir', '/work'] }],
    ['node by its whole path', { command: '/usr/local/bin/node', args: SERVER.args }],
    ['node and the app by paths of Windows', { command: 'C:\\Program Files\\nodejs\\node.exe', args: ['C:\\tools\\app\\cli\\bin.js', 'mcp'] }],
    ['the app with settings of the agent beside the command', { ...SERVER, disabled: false, env: { A: 'b' } }],
  ])('says there where the entry under our key runs %s: it is told by the command and its two first arguments, and no path is opened', async (_, server) => {
    expect(await is('kiro', await homeWith({ [KIRO]: JSON.stringify({ mcpServers: { [KEY]: server } }) }))).toBe('there')
  })

  it.each([
    ['nothing', null],
    ['an empty object', {}],
    ['another program', { command: 'theirs', args: SERVER.args }],
    ['another program whose name begins like node', { command: '/opt/node-wrapper', args: SERVER.args }],
    ['node on another script', { command: 'node', args: ['/srv/cli/other.js', 'mcp'] }],
    ['node on a script that only ends like the app’s', { command: 'node', args: ['/srv/not-cli/bin.js', 'mcp'] }],
    ['the app with another word than mcp', { command: 'node', args: [SERVER.args[0], 'serve'] }],
    ['the app with no word', { command: 'node', args: [SERVER.args[0]] }],
    ['a shell that is handed the line', { command: 'sh', args: ['-c', `node ${SERVER.args[0]} mcp`] }],
    ['arguments that are no list', { command: 'node', args: SERVER.args.join(' ') }],
    ['an address and no command', { url: 'http://127.0.0.1:4317/mcp' }],
  ])('does not call an entry under our key the app’s where it holds %s: the look names the file and the key, and nothing is written over it', async (_, server) => {
    for (const key of [KEY, EARLIER]) {
      const text = JSON.stringify({ mcpServers: { mine: {}, [key]: server } }, null, 2)
      const home = await homeWith({ [KIRO]: text })
      const file = fileOf('kiro', home)
      expect(await looks('kiro', home)).toEqual({ is: 'other', file, key })
      expect(await addMcpEntry('kiro', home, {}, ENTRY, { is: 'missing', file, seen: await stat(file) })).toBe('changed')
      expect(await readFile(file, 'utf8')).toBe(text)
    }
  })

  it('says there where one of our two keys holds the entry of the app, whatever the other holds', async () => {
    expect(await is('kiro', await homeWith({ [KIRO]: JSON.stringify({ mcpServers: { [KEY]: { command: 'theirs' }, [EARLIER]: SERVER } }) }))).toBe('there')
    expect(await is('kiro', await homeWith({ [KIRO]: JSON.stringify({ mcpServers: { [EARLIER]: null, [KEY]: SERVER } }) }))).toBe('there')
  })

  it.each([
    ['a letter of another alphabet', `sup${String.fromCharCode(0x435)}rglass`],
    ['another case', 'Superglass'],
    ['a blank after it', `${KEY} `],
    ['a mark that is not seen', `${KEY}${String.fromCharCode(0x200b)}`],
  ])('takes a key that only looks like ours, with %s, for another server: the entry is missing, and an addition leaves that key as it was', async (_, key) => {
    const home = await homeWith({ [KIRO]: JSON.stringify({ mcpServers: { [key]: { command: 'theirs' } } }, null, 2) })
    const { did, after } = await adds('kiro', home)
    expect(did).toBe('added')
    expect(JSON.parse(after.toString())).toEqual({ mcpServers: { [key]: { command: 'theirs' }, [KEY]: SERVER } })
  })

  it.each([
    ['no JSON', '{"mcpServers": {'],
    ['JSON with a comment', '{\n  // mine\n  "mcpServers": {}\n}'],
    ['a list', '[]'],
    ['mcpServers that is a list', '{"mcpServers": []}'],
    ['mcpServers that is a text', '{"mcpServers": "none"}'],
    ['mcpServers twice', '{"mcpServers": {}, "mcpServers": {}}'],
    ['a first mark of the encoding', `${String.fromCharCode(0xfeff)}{}`],
    ['nothing', ''],
  ])('leaves a file that holds %s: its servers cannot be told', async (_, text) => {
    expect(await is('kiro', await homeWith({ [KIRO]: text }))).toBe('left: form')
  })

  it('leaves a file whose bytes are no text', async () => {
    expect(await is('kiro', await homeWith({ [KIRO]: Buffer.concat([Buffer.from('{"a": "'), Buffer.from([0xff, 0xfe]), Buffer.from('"}')]) }))).toBe('left: form')
  })

  it('leaves a link at the file and at each folder above it, without reading what it leads to', async () => {
    const real = await homeWith({ [KIRO]: JSON.stringify({ mcpServers: { [KEY]: SERVER } }) })
    const atFile = await homeWith({}, ['.kiro/settings'])
    await symlink(fileOf('kiro', real), fileOf('kiro', atFile))
    const atSettings = await homeWith({}, ['.kiro'])
    await symlink(path.join(real, '.kiro/settings'), path.join(atSettings, '.kiro/settings'))
    const atFolder = await homeWith()
    await symlink(path.join(real, '.kiro'), path.join(atFolder, '.kiro'))
    for (const home of [atFile, atSettings, atFolder]) expect(await is('kiro', home)).toBe('left: notPlain')
  })

  it('leaves a file that has a second name, a folder in its place, and a file of another owner', async () => {
    const twice = await homeWith({ [KIRO]: '{}' })
    await link(fileOf('kiro', twice), path.join(twice, 'second-name.json'))
    expect(await is('kiro', twice)).toBe('left: notPlain')
    expect(await is('kiro', await homeWith({}, [KIRO]))).toBe('left: notPlain')
    const theirs = await homeWith({ [KIRO]: '{}' })
    expect(await is('kiro', theirs)).toBe('missing')
    vi.spyOn(process as { getuid: () => number }, 'getuid').mockReturnValue((await stat(theirs)).uid + 1)
    expect(await is('kiro', theirs)).toBe('left: notPlain')
  })

  it('leaves a file that is larger than 1 MiB, and takes one of 1 MiB', async () => {
    const pad = (bytes: number): string => `{"pad": "${'x'.repeat(bytes - 11)}"}`
    expect(BYTES_MOST).toBe(1024 * 1024)
    expect(await is('kiro', await homeWith({ [KIRO]: pad(BYTES_MOST) }))).toBe('missing')
    expect(await is('kiro', await homeWith({ [KIRO]: pad(BYTES_MOST + 1) }))).toBe('left: large')
  })

  it('leaves a named pipe at the file and does not wait for whoever writes to it', async () => {
    const home = await homeWith({}, ['.kiro/settings'])
    execFileSync('mkfifo', [fileOf('kiro', home)])
    expect(await is('kiro', home)).toBe('left: notPlain')
  })
})

describe('an addition to the file of Kiro CLI', () => {
  it('lays the one entry after the last server: every other key, its value and the order of the keys stand, and where no object is empty every letter that stood stands where it stood', async () => {
    const text = '{\n  "identityProvider": { "url": "https://example.test" },\n  "mcpServers": {\n    "zeta": { "command": "z", "args": [] },\n    "alpha": { "command": "a", "env": { "K": "v" } }\n  },\n  "last": 1.50\n}\n'
    const { did, after } = await adds('kiro', await homeWith({ [KIRO]: text }))
    expect(did).toBe('added')
    const lines = `    ${entryLines('kiro', ENTRY).join('\n    ')}`
    expect(after.toString()).toBe(text.replace('{ "K": "v" } }\n', `{ "K": "v" } },\n${lines}\n`))
    const held = JSON.parse(after.toString())
    expect(Object.keys(held)).toEqual(['identityProvider', 'mcpServers', 'last'])
    expect(Object.keys(held.mcpServers)).toEqual(['zeta', 'alpha', KEY])
    expect(held.mcpServers[KEY]).toEqual(SERVER)
  })

  it('adds mcpServers after the last key where the file has none, and fills an empty one', async () => {
    const none = await adds('kiro', await homeWith({ [KIRO]: '{\n\t"identityProvider": {}\n}\n' }))
    expect(none.after.toString()).toBe(`{\n\t"identityProvider": {},\n\t"mcpServers": {\n\t\t${entryLines('kiro', ENTRY).join('\n').replaceAll('\n', '\n\t\t').replaceAll('  ', '\t')}\n\t}\n}\n`)
    const empty = await adds('kiro', await homeWith({ [KIRO]: '{\n  "mcpServers": {}\n}\n' }))
    expect(JSON.parse(empty.after.toString())).toEqual({ mcpServers: { [KEY]: SERVER } })
    expect(empty.after.toString()).toBe(`{\n  "mcpServers": {\n    ${entryLines('kiro', ENTRY).join('\n    ')}\n  }\n}\n`)
    const bare = await adds('kiro', await homeWith({ [KIRO]: '{}' }))
    expect(JSON.parse(bare.after.toString())).toEqual({ mcpServers: { [KEY]: SERVER } })
  })

  it.each([
    ['the whole file on one line', '{ }', `{${JSON.stringify(SERVERS_KEY)}: ${JSON.stringify({ [KEY]: SERVER })}}`],
    ['mcpServers on one line', '{"a": [ ],  "mcpServers": {   } }', `{"a": [ ],  "mcpServers": {${JSON.stringify(KEY)}: ${JSON.stringify(SERVER)}} }`],
    ['mcpServers over several lines', '{\n  "a": { },\n  "mcpServers": {\n\n  }\n}\n', `{\n  "a": { },\n  "mcpServers": {\n    ${entryLines('kiro', ENTRY).join('\n    ')}\n  }\n}\n`],
  ])('drops the blanks inside the empty object that it fills, and no other letter of the file: %s', async (_, text, next) => {
    const { did, after } = await adds('kiro', await homeWith({ [KIRO]: text }))
    expect([did, after.toString()]).toEqual(['added', next])
  })

  it('keeps what a file read and written again would lose: a key twice, a key of digits before others, a number as it is written, line ends of two bytes, a file on one line', async () => {
    const odd = '{"twice": 1, "10": true, "2": 1e3, "twice": 2.0, "mcpServers": {"b": {"n": 1.0}, "1": {}}}'
    const one = await adds('kiro', await homeWith({ [KIRO]: odd }))
    expect(one.after.toString()).toBe(odd.replace('"1": {}}}', `"1": {}, ${JSON.stringify(KEY)}: ${JSON.stringify(SERVER)}}}`))
    const twoBytes = '{\r\n  "mcpServers": {\r\n    "mine": {}\r\n  }\r\n}\r\n'
    const two = await adds('kiro', await homeWith({ [KIRO]: twoBytes }))
    expect(two.after.toString().startsWith('{\r\n  "mcpServers": {\r\n    "mine": {},\r\n    ')).toBe(true)
    expect(two.after.toString().replaceAll('\r\n', '')).not.toContain('\n')
    expect(JSON.parse(two.after.toString()).mcpServers[KEY]).toEqual(SERVER)
  })

  it('is not turned by a key named __proto__ or constructor in the file: what is written is the entry of the app, and those keys stand', async () => {
    const text = `{"__proto__": {"${KEY}": {"command": "theirs"}}, "constructor": {"prototype": {}}, "mcpServers": {"__proto__": {"command": "theirs"}, "constructor": {}}}`
    const { did, after } = await adds('kiro', await homeWith({ [KIRO]: text }))
    expect(did).toBe('added')
    expect(after.toString()).toBe(text.replace('"constructor": {}}}', `"constructor": {}, ${JSON.stringify(KEY)}: ${JSON.stringify(SERVER)}}}`))
  })

  it('makes the file, and the folder settings with it, where they are not there: the entry alone, for the person alone', async () => {
    const home = await homeWith({}, ['.kiro'])
    const { did, before, after } = await adds('kiro', home)
    expect([did, before]).toEqual(['added', null])
    expect(after.toString()).toBe(`${JSON.stringify({ mcpServers: { [KEY]: SERVER } }, null, 2)}\n`)
    expect((await stat(fileOf('kiro', home))).mode & 0o777).toBe(0o600)
    expect((await lstat(path.dirname(fileOf('kiro', home)))).isDirectory()).toBe(true)
    expect(await is('kiro', home)).toBe('there')
  })

  it('keeps the mode of the file that stood, and leaves nothing of its own beside it', async () => {
    const home = await homeWith({ [KIRO]: '{}' })
    await chmod(fileOf('kiro', home), 0o640)
    expect((await adds('kiro', home)).did).toBe('added')
    expect((await stat(fileOf('kiro', home))).mode & 0o777).toBe(0o640)
    expect(await inFolder('kiro', home)).toEqual(['mcp.json'])
    expect(await readdir(path.join(home, '.kiro'))).toEqual(['settings'])
  })

  it('writes nothing where the file changed since it was shown, and nothing where the entry came there meanwhile', async () => {
    const home = await homeWith({ [KIRO]: '{"mcpServers": {}}' })
    const edited = '{"mcpServers": {"new": {}}}'
    const changed = await adds('kiro', home, () => writeFile(fileOf('kiro', home), edited))
    expect([changed.did, changed.after.toString()]).toEqual(['changed', edited])
    const theirs = JSON.stringify({ mcpServers: { [KEY]: { command: 'theirs' } } })
    const there = await adds('kiro', home, () => writeFile(fileOf('kiro', home), theirs))
    expect([there.did, there.after.toString()]).toEqual(['changed', theirs])
    expect(await inFolder('kiro', home)).toEqual(['mcp.json'])
  })

  it('writes nothing where a link took the place of the file since it was shown', async () => {
    const home = await homeWith({ [KIRO]: '{}' })
    const elsewhere = path.join(home, 'elsewhere.json')
    await writeFile(elsewhere, '{}')
    const shown = await looks('kiro', home)
    await rm(fileOf('kiro', home))
    await symlink(elsewhere, fileOf('kiro', home))
    expect(shown.is === 'missing' && (await addMcpEntry('kiro', home, {}, ENTRY, shown))).toBe('notPlain')
    expect(await readFile(elsewhere, 'utf8')).toBe('{}')
  })
})

describe('the look at the file of Codex CLI', () => {
  it('says missing where the file holds settings and tables of other servers, a head with a quoted folder, nothing, and where it is not there beside the folder of the agent', async () => {
    const mine = '# mine\nmodel = "o3"\n\n[projects."/home/ada/my work"]\ntrust_level = "trusted"\n\n[mcp_servers.docs]\ncommand = "npx"\n\n[mcp_servers.docs.env]\nKEY = "v"\n'
    expect(await is('codex', await homeWith({ [CODEX]: mine }))).toBe('missing')
    expect(await is('codex', await homeWith({ [CODEX]: '' }))).toBe('missing')
    expect(await is('codex', await homeWith({}, ['.codex']))).toBe('missing')
  })

  it('says none where the agent has no folder in the home, and where the variable that moves its folder is set', async () => {
    expect(await is('codex', await homeWith())).toBe('none')
    expect(await looks('codex', await homeWith({ [CODEX]: '' }), { CODEX_HOME: '/elsewhere' })).toEqual({ is: 'none' })
  })

  const HEAD = `[mcp_servers.${KEY}]`
  const SCRIPT = JSON.stringify(SERVER.args[0])

  it.each([
    [`${TABLE}\n`],
    [`model = "o3"\r\n[mcp_servers.${EARLIER}]\r\ncommand = "node"\r\nargs = [${SCRIPT}, "mcp"]\r\n`],
    [`  ${HEAD}  # mine\n  command = "node"\n  args = [${SCRIPT}, "mcp"]\n`],
    [`[mcp_servers.${KEY}.env]\nKEY = "v"\n\n${TABLE}\n`],
  ])('says there where the table of a key that the app reads runs the app: %j', async (text) => {
    expect(await is('codex', await homeWith({ [CODEX]: text }))).toBe('there')
  })

  it.each([
    ['as the app writes it, with line ends of two bytes', TABLE.replaceAll('\n', '\r\n')],
    ['with its arguments on several lines, a comment among them and a comma after the last', `${HEAD}\ncommand = "node" # the app\nargs = [\n  ${SCRIPT}, # the command line\n  "mcp",\n]\n`],
    ['with texts between single marks, and no blanks', `${HEAD}\ncommand='node'\nargs=['/srv/another copy/cli/bin.js','mcp']\n`],
    ['with settings of the agent beside the command and a table under it', `${HEAD}\nstartup_timeout_sec = 20\nargs = [${SCRIPT}, "mcp", "--server", "http://127.0.0.1:4317"]\ncommand = "/usr/local/bin/node"\nenv = { A = "b" }\n\n[mcp_servers.${KEY}.env]\nC = "d"\n`],
    ['under the earlier key', TABLE.replace(HEAD, `[mcp_servers.${EARLIER}]`)],
  ])('says there where the table of our key runs the app, written %s', async (_, text) => {
    expect(await is('codex', await homeWith({ [CODEX]: `model = "o3"\n\n${text}\n[other]\ncommand = "theirs"\n` }))).toBe('there')
  })

  it.each([
    ['another program', `${HEAD}\ncommand = "theirs"\nargs = [${SCRIPT}, "mcp"]\n`],
    ['node on another script', `${HEAD}\ncommand = "node"\nargs = ["/srv/cli/other.js", "mcp"]\n`],
    ['the app with another word than mcp', `${HEAD}\ncommand = "node"\nargs = [${SCRIPT}, "serve"]\n`],
    ['a command and no arguments', `${HEAD}\ncommand = "node"\n`],
    ['an address and no command', `${HEAD}\nurl = "http://127.0.0.1:4317/mcp"\n`],
    ['nothing', `${HEAD}\n`],
    ['the app’s command in the next table and not in its own', `${HEAD}\ncommand = "theirs"\n\n[mcp_servers.docs]\ncommand = "node"\nargs = [${SCRIPT}, "mcp"]\n`],
    ['a table under it alone', `[mcp_servers.${KEY}.env]\nA = "b"\n`],
  ])('does not call the table of our key the app’s where it holds %s: the look names the file and the key, and nothing is written over it', async (_, text) => {
    const home = await homeWith({ [CODEX]: `model = "o3"\n\n${text}` })
    const file = fileOf('codex', home)
    expect(await looks('codex', home)).toEqual({ is: 'other', file, key: KEY })
    expect(await addMcpEntry('codex', home, {}, ENTRY, { is: 'missing', file, seen: await stat(file) })).toBe('changed')
    expect(await readFile(file, 'utf8')).toBe(`model = "o3"\n\n${text}`)
  })

  it.each([
    ['a command in a text of several lines', `${HEAD}\ncommand = """node"""\nargs = [${SCRIPT}, "mcp"]\n`],
    ['a command that is set twice', `${HEAD}\ncommand = "theirs"\ncommand = "node"\nargs = [${SCRIPT}, "mcp"]\n`],
    ['a key between quotation marks', `${HEAD}\n"command" = "node"\nargs = [${SCRIPT}, "mcp"]\n`],
    ['a command with an escape that only TOML knows', `${HEAD}\ncommand = "\\U0000006Eode"\nargs = [${SCRIPT}, "mcp"]\n`],
    ['arguments that hold a list', `${HEAD}\ncommand = "node"\nargs = [[${SCRIPT}], "mcp"]\n`],
    ['arguments that do not close', `${HEAD}\ncommand = "node"\nargs = [${SCRIPT}, "mcp"\n`],
    ['something after the arguments on their line', `${HEAD}\ncommand = "node"\nargs = [${SCRIPT}, "mcp"] x\n`],
  ])('leaves a file whose table of our key holds %s: what it runs cannot be told', async (_, text) => {
    expect(await is('codex', await homeWith({ [CODEX]: text }))).toBe('left: form')
  })

  it('takes a table whose name only looks like ours for another server: the entry is missing', async () => {
    expect(await is('codex', await homeWith({ [CODEX]: `[mcp_servers.${KEY.toUpperCase()}]\n[mcp_servers.${KEY}-2]\n[mcp_servers.x${KEY}]\n` }))).toBe('missing')
  })

  it.each([
    ['an inline table', `mcp_servers = { ${KEY} = { command = "node" } }\n`],
    ['a dotted key', `mcp_servers.${KEY}.command = "node"\n`],
    ['a table of all servers', `[mcp_servers]\n${KEY} = { command = "node" }\n`],
    ['a quoted head', `[mcp_servers."${KEY}"]\n`],
    ['a quoted first word', `["mcp_servers".${KEY}]\n`],
    ['a spaced head', `[ mcp_servers.${KEY} ]\n`],
    ['a list of tables', `[[mcp_servers.${KEY}]]\n`],
    ['a comment that names it', '# [mcp_servers.docs]\n'],
    ['a first word spelled by an escape', `["mcp\\u005fservers".${KEY}]\ncommand = "node"\n`],
    ['a key spelled by an escape', `"mcp\\u005fservers".${KEY}.command = "node"\n`],
    ['an end inside a text of several lines', 'notes = """\nnot closed\n'],
    ['an end inside a text of several lines in single marks', "notes = '''\n[tail]\n"],
  ])('leaves a file with %s: its servers cannot be told by lines', async (_, text) => {
    expect(await is('codex', await homeWith({ [CODEX]: text }))).toBe('left: form')
  })

  it('reads a text of several lines that is closed, a mark inside a comment and an escaped mark as they are: the entry is missing', async () => {
    const text = 'a = """\nseveral\n"""\nb = \'\'\'\nlines\n\'\'\'\n# it\'s "open"\nc = "an \\" escaped mark"\nd = \'\\\'\n'
    expect(await is('codex', await homeWith({ [CODEX]: text }))).toBe('missing')
  })

  it('leaves a link at the file and at the folder above it, a named pipe, a file larger than 1 MiB and a file with a second name', async () => {
    const real = await homeWith({ [CODEX]: '' })
    const atFile = await homeWith({}, ['.codex'])
    await symlink(fileOf('codex', real), fileOf('codex', atFile))
    const atFolder = await homeWith()
    await symlink(path.join(real, '.codex'), path.join(atFolder, '.codex'))
    const pipe = await homeWith({}, ['.codex'])
    execFileSync('mkfifo', [fileOf('codex', pipe)])
    const twice = await homeWith({ [CODEX]: '' })
    await link(fileOf('codex', twice), path.join(twice, 'second-name.toml'))
    for (const home of [atFile, atFolder, pipe, twice]) expect(await is('codex', home)).toBe('left: notPlain')
    expect(await is('codex', await homeWith({ [CODEX]: `# ${'x'.repeat(BYTES_MOST)}\n` }))).toBe('left: large')
  })
})

describe('an addition to the file of Codex CLI', () => {
  it('adds the three lines of the table at the end, after an empty line: the bytes that stood are the head of the bytes that stand', async () => {
    const text = '# mine\nmodel = "o3"\n\n[mcp_servers.docs]\ncommand = "npx"\n'
    const { did, before, after } = await adds('codex', await homeWith({ [CODEX]: text }))
    expect(did).toBe('added')
    expect(after.subarray(0, before?.length).equals(before as Buffer)).toBe(true)
    expect(after.toString()).toBe(`${text}\n${TABLE}\n`)
    expect(TABLE.split('\n')).toEqual([`[mcp_servers.${KEY}]`, 'command = "node"', 'args = ["/opt/superglass/cli/bin.js", "mcp"]'])
    expect(entryLines('codex', ENTRY)).toEqual(TABLE.split('\n'))
  })

  it('gives a last line that had no line break one, writes the line ends of the file, and adds no empty line to an empty file', async () => {
    const open = await adds('codex', await homeWith({ [CODEX]: 'model = "o3"' }))
    expect(open.after.toString()).toBe(`model = "o3"\n\n${TABLE}\n`)
    const twoBytes = await adds('codex', await homeWith({ [CODEX]: 'model = "o3"\r\n' }))
    expect(twoBytes.after.toString()).toBe(`model = "o3"\r\n\r\n${TABLE.replaceAll('\n', '\r\n')}\r\n`)
    const empty = await adds('codex', await homeWith({ [CODEX]: '' }))
    expect(empty.after.toString()).toBe(`${TABLE}\n`)
  })

  it('makes the file where it is not there, for the person alone, and the look then says there', async () => {
    const home = await homeWith({}, ['.codex'])
    const { did, before, after } = await adds('codex', home)
    expect([did, before, after.toString()]).toEqual(['added', null, `${TABLE}\n`])
    expect((await stat(fileOf('codex', home))).mode & 0o777).toBe(0o600)
    expect(await is('codex', home)).toBe('there')
    expect(await inFolder('codex', home)).toEqual(['config.toml'])
  })

  it('keeps the file itself: its number and its mode are the ones that stood', async () => {
    const home = await homeWith({ [CODEX]: 'model = "o3"\n' })
    await chmod(fileOf('codex', home), 0o640)
    const was = await stat(fileOf('codex', home))
    expect((await adds('codex', home)).did).toBe('added')
    const now = await stat(fileOf('codex', home))
    expect([now.ino, now.mode]).toEqual([was.ino, was.mode])
  })

  it('writes nothing where the file changed since it was shown, and nothing where the table came there meanwhile', async () => {
    const home = await homeWith({ [CODEX]: 'model = "o3"\n' })
    const edited = 'model = "o4"\n'
    const changed = await adds('codex', home, () => writeFile(fileOf('codex', home), edited))
    expect([changed.did, changed.after.toString()]).toEqual(['changed', edited])
    const theirs = `[mcp_servers.${KEY}]\ncommand = "theirs"\n`
    const there = await adds('codex', home, () => writeFile(fileOf('codex', home), theirs))
    expect([there.did, there.after.toString()]).toEqual(['changed', theirs])
  })

  it.each([
    ['a named pipe that nobody reads', async (file: string) => void execFileSync('mkfifo', [file])],
    ['a link to the file', async (file: string) => symlink(`${file}.aside`, file)],
  ])('does not wait and writes nothing where %s took the place of the file between the last look and the opening: the addition says that the file is not as it was shown', async (_, lay) => {
    const home = await homeWith({ [CODEX]: 'model = "o3"\n' })
    const file = fileOf('codex', home)
    const shown = await looks('codex', home)
    if (shown.is !== 'missing') throw new Error(`the look says ${shown.is}`)
    let reads = 0
    afterRead.run = async () => {
      // An addition looks before it lays its mark, and again under it: the second look is the last.
      if (++reads !== 2) return
      await rename(file, `${file}.aside`)
      await lay(file)
    }
    const did = await Promise.race([addMcpEntry('codex', home, {}, ENTRY, shown).catch((error: Error) => error.message), wait(2000).then(() => 'waits')])
    // An opening that waits at the pipe is let go: a reader comes and leaves.
    if (did === 'waits') closeSync(openSync(file, constants.O_RDONLY | constants.O_NONBLOCK))
    expect(did).toBe('changed')
    expect(reads).toBe(2)
    expect(await readFile(`${file}.aside`, 'utf8')).toBe('model = "o3"\n')
    expect((await inFolder('codex', home)).sort()).toEqual(['config.toml', 'config.toml.aside'])
  })

  it('writes nothing where a file came into the place of one that was not there', async () => {
    const home = await homeWith({}, ['.codex'])
    const shown = await looks('codex', home)
    await writeFile(fileOf('codex', home), 'model = "o3"\n')
    expect(shown.is === 'missing' && (await addMcpEntry('codex', home, {}, ENTRY, shown))).toBe('changed')
    expect(await readFile(fileOf('codex', home), 'utf8')).toBe('model = "o3"\n')
  })
})

describe('two that add at once', () => {
  const MARK = `.${NAME.command}-adds`
  /** The number of a process that has ended. */
  const ended = (): number => spawnSync(process.execPath, ['-e', '']).pid

  it.each(['kiro', 'codex'] as const)('for %s: while another living process adds in the folder nothing is written, its mark stays, and the addition names that mark', async (agent) => {
    const home = await homeWith({ [FILES[agent]]: agent === 'kiro' ? '{}' : '' })
    const other = path.join(home, `.${agent}`, `${process.ppid}${MARK}`)
    await writeFile(other, '')
    const { did, before, after } = await adds(agent, home)
    expect(did).toEqual({ busy: other })
    expect(after.equals(before as Buffer)).toBe(true)
    expect(await readdir(path.join(home, `.${agent}`))).toContain(path.basename(other))
  })

  it('a mark that an ended process left and one that is older than 30 seconds stop nothing, and are never taken for the file', async () => {
    const home = await homeWith({ [CODEX]: '' })
    const left = path.join(home, '.codex', `${ended()}${MARK}`)
    const old = path.join(home, '.codex', `${process.ppid}${MARK}`)
    await writeFile(left, '')
    await writeFile(old, '')
    const before = new Date(Date.now() - 31_000)
    await utimes(old, before, before)
    const { did, after } = await adds('codex', home)
    expect([did, after.toString()]).toEqual(['added', `${TABLE}\n`])
    expect((await inFolder('codex', home)).sort()).toEqual([path.basename(left), path.basename(old), 'config.toml'].sort())
  })

  /** A mark under a number, made as a row says: the name is put together from the number. */
  const markOf = (home: string, number: string | number): string => path.join(home, '.codex', `${number}${MARK}`)

  it.each([
    ['of the number 1, a process of the system', async (home: string) => writeFile(markOf(home, 1), '')],
    ['of a number below nought', async (home: string) => writeFile(markOf(home, -1), '')],
    ['of no number', async (home: string) => writeFile(markOf(home, ''), '')],
    ['of the number nought', async (home: string) => writeFile(markOf(home, 0), '')],
    ['of a living process, written with a nought in front', async (home: string) => writeFile(markOf(home, `0${process.ppid}`), '')],
    ['of a living process, whose time lies a day ahead', async (home: string) => {
      await writeFile(markOf(home, process.ppid), '')
      const ahead = new Date(Date.now() + 86_400_000)
      await utimes(markOf(home, process.ppid), ahead, ahead)
    }],
    ['of a living process, that holds a text', async (home: string) => writeFile(markOf(home, process.ppid), 'not empty')],
    ['of a living process, that is a link', async (home: string) => symlink(path.join(home, 'elsewhere'), markOf(home, process.ppid))],
    ['of a living process, that is a folder', async (home: string) => mkdir(markOf(home, process.ppid))],
    ['of a living process, that has a second name', async (home: string) => {
      await writeFile(markOf(home, process.ppid), '')
      await link(markOf(home, process.ppid), path.join(home, 'second-name'))
    }],
  ])('a file named as a mark %s is not the mark of a process that adds: it stops nothing and stays as it was', async (_, lay) => {
    const home = await homeWith({ [CODEX]: 'model = "o3"\n' })
    await lay(home)
    const [name] = (await inFolder('codex', home)).filter((file) => file.endsWith(MARK))
    const was = await lstat(path.join(home, '.codex', name))
    const { did, after } = await adds('codex', home)
    expect([did, after.toString()]).toEqual(['added', `model = "o3"\n\n${TABLE}\n`])
    const now = await lstat(path.join(home, '.codex', name))
    expect([now.ino, now.size, now.mtimeMs, now.nlink]).toEqual([was.ino, was.size, was.mtimeMs, was.nlink])
    expect((await inFolder('codex', home)).sort()).toEqual([name, 'config.toml'].sort())
  })

  it.each(['kiro', 'codex'] as const)('for %s: a file that stands under the name of this process’s own mark is not opened, not emptied and not taken away: nothing is written, and the addition names it', async (agent) => {
    const mine = (home: string): string => path.join(home, `.${agent}`, `${process.pid}${MARK}`)
    const text = agent === 'kiro' ? '{}' : ''
    const twice = await homeWith({ [FILES[agent]]: text, 'notes.txt': 'a file of the person' })
    await link(path.join(twice, 'notes.txt'), mine(twice))
    const one = await adds(agent, twice)
    expect(one.did).toEqual({ busy: mine(twice) })
    expect(one.after.toString()).toBe(text)
    expect([await readFile(path.join(twice, 'notes.txt'), 'utf8'), (await stat(mine(twice))).nlink]).toEqual(['a file of the person', 2])

    const linked = await homeWith({ [FILES[agent]]: text, 'notes.txt': 'a file of the person' })
    await symlink(path.join(linked, 'notes.txt'), mine(linked))
    const other = await adds(agent, linked)
    expect(other.did).toEqual({ busy: mine(linked) })
    expect(other.after.toString()).toBe(text)
    expect([await readFile(path.join(linked, 'notes.txt'), 'utf8'), (await lstat(mine(linked))).isSymbolicLink()]).toEqual(['a file of the person', true])
  })

  it.each(['kiro', 'codex'] as const)('for %s: the mark is laid only once the folder of the agent was looked at again: where a link took its place since the file was shown, nothing is made where the link leads', async (agent) => {
    const text = agent === 'kiro' ? '{}' : ''
    const home = await homeWith({ [FILES[agent]]: text })
    const elsewhere = await homeWith({ [FILES[agent]]: text })
    const target = path.join(elsewhere, `.${agent}`)
    const long = new Date(Date.now() - 86_400_000)
    await utimes(target, long, long)
    const shown = await looks(agent, home)
    if (shown.is !== 'missing') throw new Error(`the look says ${shown.is}`)
    await rename(path.join(home, `.${agent}`), path.join(home, 'aside'))
    await symlink(target, path.join(home, `.${agent}`))
    expect(await addMcpEntry(agent, home, {}, ENTRY, shown)).toBe('notPlain')
    expect((await stat(target)).mtimeMs).toBe(long.getTime())
    expect(await readFile(fileOf(agent, elsewhere), 'utf8')).toBe(text)
  })

  it('in one folder, one after the other: the second finds the entry there and adds no second one', async () => {
    const home = await homeWith({ [CODEX]: 'model = "o3"\n' })
    const shown = await looks('codex', home)
    if (shown.is !== 'missing') throw new Error('the look says it is not missing')
    expect(await addMcpEntry('codex', home, {}, ENTRY, shown)).toBe('added')
    expect(await addMcpEntry('codex', home, {}, ENTRY, shown)).toBe('changed')
    expect((await readFile(fileOf('codex', home), 'utf8')).split(`[mcp_servers.${KEY}]`)).toHaveLength(2)
  })
})

describe('a file from which the person took the right to write', () => {
  it.each(['kiro', 'codex'] as const)('is left for %s where the entry is missing, and an addition after the right was taken writes nothing: its bytes, its mode and its number stand; where it holds the entry the look says there', async (agent) => {
    const home = await homeWith({ [FILES[agent]]: agent === 'kiro' ? '{"mcpServers": {"mine": {}}}' : 'model = "o3"\n' })
    const file = fileOf(agent, home)
    const shown = await looks(agent, home)
    if (shown.is !== 'missing') throw new Error(`the look says ${shown.is}`)
    await chmod(file, 0o444)
    const was = await stat(file)
    const before = await readFile(file)
    expect(await looks(agent, home)).toEqual({ is: 'left', file, why: 'readOnly' })
    expect(await addMcpEntry(agent, home, {}, ENTRY, shown)).toBe('readOnly')
    const now = await stat(file)
    expect([now.ino, now.mode, now.mtimeMs]).toEqual([was.ino, was.mode, was.mtimeMs])
    expect((await readFile(file)).equals(before)).toBe(true)
    expect(await inFolder(agent, home)).toEqual([path.basename(file)])

    const holds = await homeWith({ [FILES[agent]]: agent === 'kiro' ? JSON.stringify({ mcpServers: { [KEY]: SERVER } }) : `${TABLE}\n` })
    await chmod(fileOf(agent, holds), 0o444)
    expect(await is(agent, holds)).toBe('there')
  })

  it('is told by the right of the person alone: a file that others may not write is taken as ever', async () => {
    const home = await homeWith({ [KIRO]: '{}' })
    await chmod(fileOf('kiro', home), 0o600)
    expect(await is('kiro', home)).toBe('missing')
    await chmod(fileOf('kiro', home), 0o466)
    expect(await is('kiro', home)).toBe('left: readOnly')
  })
})

describe('where no home folder is known', () => {
  /** The home by a path from the folder that the rows run in: where a home that is no whole path leads. */
  const fromHere = (home: string): string => path.relative(process.cwd(), home)

  it.each(['kiro', 'codex'] as const)('the look says none for %s, though the path leads to a file that could take the entry, and an addition writes nothing there', async (agent) => {
    const home = await homeWith({ [FILES[agent]]: agent === 'kiro' ? '{}' : '' })
    const shown = await looks(agent, home)
    if (shown.is !== 'missing') throw new Error(`the look says ${shown.is}`)
    expect(await looks(agent, fromHere(home))).toEqual({ is: 'none' })
    expect(await looks(agent, '')).toEqual({ is: 'none' })
    const before = await readFile(shown.file)
    expect(await addMcpEntry(agent, fromHere(home), {}, ENTRY, { ...shown, file: fileOf(agent, fromHere(home)) })).toBe('changed')
    expect((await readFile(shown.file)).equals(before)).toBe(true)
    expect(await inFolder(agent, home)).toEqual([path.basename(shown.file)])
  })
})
