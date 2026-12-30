import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from '../../server/app'
import { liesWritten, withoutPage } from '../../server/packInstall/testing/trees'
import { WRITE_SAYS } from '../../server/packInstall/write'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import { packFacts } from '../../src/model/packFacts'
import { NAME } from '../../src/name.mjs'
import { copiedShapeId, isCopiedShapeId } from '../../src/packs/id'
import { typedLine } from '../ask'
import { EXIT } from '../errors'
import { onThisComputer } from '../host/found'
import type { Io } from '../io'
import { run } from '../run'

/** `superglass pack install`: the packs of a folder are shown, asked for once and written into a workspace that every row names. */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => '') }))
vi.mock('../host/found', async (original) => {
  const found = await original<typeof import('../host/found')>()
  return { ...found, onThisComputer: vi.fn(found.onThisComputer) }
})

const HELLO = path.resolve(__dirname, '../../examples/packs/hello')
const SMALL = 'superglass-pack.json'
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>'
const QUESTION = /^Install this pack into ".*packs"\?\nType y and Enter \(anything else: nothing is installed\)\.$/

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-install-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

beforeEach(() => {
  // A line that an earlier row laid for a question that was never asked answers no later question.
  vi.mocked(typedLine).mockReset()
  vi.mocked(typedLine).mockResolvedValue('')
})

function fresh(name: string): string {
  made += 1
  const folder = path.join(root, `${name}-${made}`)
  fs.mkdirSync(folder)
  return folder
}

/** A copy of the example pack in a folder named `id` under `under`, with what a row changes laid over its small file. */
function copyOfHello(id = 'hello', over: Record<string, unknown> = {}, under = fresh('from')): string {
  const folder = path.join(under, id)
  fs.cpSync(HELLO, folder, { recursive: true })
  const small = JSON.parse(fs.readFileSync(path.join(folder, SMALL), 'utf8')) as Record<string, unknown>
  fs.writeFileSync(path.join(folder, SMALL), JSON.stringify({ ...small, ...over }))
  return folder
}

/** Every name under a folder: a file with its bytes. */
function lies(folder: string): string[] {
  return (fs.readdirSync(folder, { recursive: true }) as string[]).sort().map((name) => {
    const info = fs.lstatSync(path.join(folder, name))
    return info.isDirectory() ? `${name}/` : `${name} ${info.size}`
  })
}

interface Ran {
  code: number
  out: string
  err: string
  /** What was said, in the order it was said: `out` or `err` before each text. */
  said: string[]
  readStdin: ReturnType<typeof vi.fn>
}

/**
 * Runs `pack install` with these arguments; `typed` is the line of a person at a terminal, and without it standard
 * input is a pipe that hands "y". `errIsTerminal` is whether that person reads standard error on the terminal too.
 */
async function install(args: string[], typed?: string, errIsTerminal = true): Promise<Ran> {
  const said: string[] = []
  const readStdin = vi.fn(async () => 'y\n')
  if (typed !== undefined) vi.mocked(typedLine).mockResolvedValueOnce(typed)
  const io: Io = { out: (text) => said.push(`out ${text}`), err: (text) => said.push(`err ${text}`), outBytes: () => undefined, readStdin, env: {}, cwd: root, home: root, ...(typed !== undefined && { inIsTerminal: true, errIsTerminal }) }
  const code = await run(['pack', 'install', ...args], io)
  const of = (stream: string): string => said.filter((text) => text.startsWith(stream)).map((text) => text.slice(4)).join('\n')
  return { code, out: of('out'), err: of('err'), said, readStdin }
}

describe('superglass pack install', () => {
  it('says under a pack whose name a pack that comes with the app has too that it is installed beside that one, and installs it: the shapes of the two never share an id', async () => {
    const OWN = `  ${NAME.display} comes with a pack "cloud" of its own. This one is installed beside it, in packs/, and changes nothing of it.`
    const under = fresh('from')
    const workspace = fresh('ws')
    const ran = await install([copyOfHello('cloud', {}, under), '--dir', workspace, '--yes'])
    expect([ran.code, ran.said[0].split('\n').slice(-2), fs.readdirSync(path.join(workspace, 'packs'))]).toEqual([EXIT.ok, ['  Writes 7 files into "packs/cloud".', OWN], ['cloud']])
    // The name as a disk holds it: capitals make no other pack. A pack that is installed already, and one of another name, get no such line.
    expect((await install([copyOfHello('Cloud'), '--dir', fresh('ws'), '--dry-run'])).out.split('\n')).toContain(OWN)
    expect((await install([path.join(under, 'cloud'), '--dir', workspace, '--dry-run'])).out).not.toContain('comes with a pack')
    expect((await install([copyOfHello('hello', {}, under), '--dir', workspace, '--dry-run'])).out).not.toContain('comes with a pack')

    // A drawing keeps a shape of an installed pack under an id of a kind that no shape of the app has.
    expect(copiedShapeId('cloud', 'crate')).toBe('x-cloud.crate')
    const own = packFacts()
    expect([own.some(({ id }) => id === 'cloud'), own.flatMap(({ shapes }) => shapes).filter(({ id }) => isCopiedShapeId(id))]).toEqual([true, []])
  })

  it('says under the card of a pack that it installs or replaces how many files it writes and where, and in --json for each pack: the count is the files that are written', async () => {
    const workspace = fresh('ws')
    const from = copyOfHello()
    fs.writeFileSync(path.join(from, 'README.md'), 'a page that is not installed')
    const WRITES = '  Writes 7 files into "packs/hello".'
    const dry = async (...options: string[]): Promise<string[]> => (await install([from, '--dir', workspace, '--dry-run', ...options])).out.split('\n')
    const files = async (...options: string[]): Promise<unknown> => (JSON.parse((await install([from, '--dir', workspace, '--dry-run', '--json', ...options])).out) as { packs: { id: string; files: number }[] }).packs.map((pack) => [pack.id, pack.files])

    expect([(await dry()).slice(-2), await files()]).toEqual([[WRITES, 'Nothing was installed: this was a dry run.'], [['hello', 7]]])
    expect((await install([from, '--dir', workspace, '--yes'])).out.split('\n')).toContain(WRITES)
    expect(lies(path.join(workspace, 'packs', 'hello')).filter((name) => !name.endsWith('/'))).toHaveLength(7)

    // Installed already, and a pack of the name that holds another picture without --replace: nothing is written, so no line and no file.
    expect([(await dry()).some((line) => line.includes('Writes ')), await files()]).toEqual([false, [['hello', 0]]])
    const crate = path.join(from, 'icons', 'crate.svg')
    fs.writeFileSync(crate, fs.readFileSync(crate, 'utf8').replace('<rect x="10"', '<rect x="11"'))
    expect([(await dry()).some((line) => line.includes('Writes ')), await files()]).toEqual([false, [['hello', 0]]])
    const replacing = await dry('--replace')
    expect(replacing.slice(-3)).toEqual(['  Replaces the pack "hello" in packs/. That one is moved to packs/.removed.', WRITES, 'Nothing was installed: this was a dry run.'])
    expect(await files('--replace')).toEqual([['hello', 7]])

    const pictures = path.join(fresh('from'), 'one-picture')
    fs.mkdirSync(pictures)
    fs.writeFileSync(path.join(pictures, 'dot.svg'), SVG)
    expect((await install([pictures, '--dir', fresh('ws'), '--dry-run'])).out.split('\n').at(-2)).toBe('  Writes 1 file into "packs/one-picture".')
  })

  it('says the id of a pack on the line of its files as its card says it: a mark of quotation in a folder\'s name is an apostrophe on both', async () => {
    const tick = String.fromCharCode(96)
    const packs = fresh('from')
    copyOfHello(`b${tick}id${tick}`, {}, packs)
    const ran = await install([packs, '--dir', fresh('ws'), '--dry-run'])
    const lines = ran.out.split('\n')
    expect([ran.code, lines[1].slice(0, 7), lines.filter((line) => line.startsWith('  Writes ')), ran.out.includes(tick)]).toEqual([EXIT.ok, `"b'id'"`, [`  Writes 4 files into "packs/b'id'".`], false])
  })

  it('says how many folders of a folder of packs it passed over, as pack check says it: a name that begins with a dot leaves the exit code 0, and one that cannot be shown on a line ends 4 after the others were installed', async () => {
    const PASSED = (count: number): string => `${count} ${count === 1 ? 'folder was' : 'folders were'} passed over: a name that begins with a dot, or that cannot be said on one line, is not read as a pack.`
    const escape = String.fromCharCode(27)
    const packs = fresh('from')
    for (const id of ['alpha', 'beta', '.git']) copyOfHello(id, {}, packs)
    const cloned = fresh('ws')
    const dotted = await install([packs, '--dir', cloned, '--yes'])
    expect([dotted.code, dotted.out.includes(PASSED(1)), fs.readdirSync(path.join(cloned, 'packs')).sort()]).toEqual([EXIT.ok, true, ['alpha', 'beta']])
    expect((JSON.parse((await install([packs, '--dir', fresh('ws'), '--dry-run', '--json'])).out) as { said: string[] }).said).toEqual([PASSED(1)])

    copyOfHello(`two${escape}[2Jlines`, {}, packs)
    const workspace = fresh('ws')
    const ran = await install([packs, '--dir', workspace, '--yes'])
    expect([ran.code, ran.out.includes(PASSED(2)), `${ran.out}${ran.err}`.includes(escape), fs.readdirSync(path.join(workspace, 'packs')).sort()]).toEqual([EXIT.refused, true, false, ['alpha', 'beta']])
    expect(ran.out.split('\n').at(-1)).toBe('2 packs installed. If the app is open, go back to its window: it shows the packs.')
    // Why it ends 4 is the last thing said, on standard error; the folder whose name begins with a dot is not counted.
    expect([dotted.err, ran.said.at(-1)]).toEqual(['', 'err Warning: 1 folder was passed over because its name cannot be shown on one line, so the command ends with exit code 4.'])
    // The packs that --only names are all installed, and a dry run ends as every dry run.
    expect([(await install([packs, '--dir', fresh('ws'), '--yes', '--only', 'alpha'])).code, (await install([packs, '--dir', fresh('ws'), '--dry-run'])).code]).toEqual([EXIT.ok, EXIT.ok])
    // Once every pack stands, the folder that was passed over still keeps the line from a 0.
    expect((await install([packs, '--dir', workspace, '--yes'])).code).toBe(EXIT.refused)
  })

  it('shows the list before the question, and after a typed y writes the pack whole and says that an open app shows it', async () => {
    const workspace = fresh('ws')
    const from = copyOfHello()
    const ran = await install([from, '--dir', workspace], 'y')

    expect(ran.code).toBe(EXIT.ok)
    const lines = ran.out.split('\n')
    expect(lines[0]).toBe(`From "${from}":`)
    expect(lines[1]).toBe('"hello": "Hello pack", release "1.0.0"')
    expect(lines.slice(-2)).toEqual(['Installed "hello".', '1 pack installed. If the app is open, go back to its window: it shows the pack.'])
    expect(ran.err).toMatch(QUESTION)
    expect(ran.err).toContain(`"${path.join(workspace, 'packs')}"`)
    // The list is one thing on standard output, then the question on standard error, then the result.
    expect(ran.said.map((text) => text.slice(0, 3))).toEqual(['out', 'err', 'out'])
    expect(ran.said[0]).toContain('Brings 2 shapes and 3 pictures.')
    expect(lies(path.join(workspace, 'packs', 'hello'))).toEqual(withoutPage(liesWritten(from)))
  })

  it('writes nothing before the yes: a typed no, a dry run and a refusal make no file and no folder, not even packs', async () => {
    const workspace = fresh('ws')
    const from = copyOfHello()
    for (const answer of ['n', '', 'yes', 'y y']) {
      const no = await install([from, '--dir', workspace], answer)
      expect([answer, no.code, no.out.split('\n').at(-1)]).toEqual([answer, EXIT.refused, 'Nothing was installed.'])
    }
    const dry = await install([from, '--dir', workspace, '--dry-run'])
    expect([dry.code, dry.err, dry.out.split('\n').at(-1)]).toEqual([EXIT.ok, '', 'Nothing was installed: this was a dry run.'])
    expect(dry.out).toContain('"hello": "Hello pack"')
    expect((await install([copyOfHello('hello', { format: 'other' }), '--dir', workspace, '--yes'])).code).toBe(EXIT.refused)
    expect(lies(workspace)).toEqual([])
    expect(typedLine).toHaveBeenCalledTimes(4)
  })

  it('asks nobody and installs nothing where standard input is no terminal and --yes is not given, also where a pipe hands a y', async () => {
    const workspace = fresh('ws')
    const ran = await install([copyOfHello(), '--dir', workspace])
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.out.split('\n').slice(-2)).toEqual(['Nothing was installed: there is no terminal to ask at.', 'The question needs a person at a terminal: run the command there.'])
    // Whoever runs the line with no terminal is told of no option: nothing that begins with two hyphens is said.
    expect(ran.out).not.toMatch(/--[a-z]/)
    expect(ran.err).toBe('')
    expect(ran.readStdin).not.toHaveBeenCalled()
    expect(typedLine).not.toHaveBeenCalled()
    expect(lies(workspace)).toEqual([])
  })

  it('asks nobody and installs nothing where the question would go into a file: standard error is no terminal', async () => {
    const workspace = fresh('ws')
    const ran = await install([copyOfHello(), '--dir', workspace], 'y', false)
    expect([ran.code, ran.out.split('\n').slice(-2)]).toEqual([EXIT.refused, ['Nothing was installed: there is no terminal to ask at.', 'The question needs a person at a terminal: run the command there.']])
    expect(ran.err).toBe('')
    expect(typedLine).not.toHaveBeenCalled()
    expect(lies(workspace)).toEqual([])
  })

  it('installs with --yes without a question, and takes only the packs that --only names of a folder of packs', async () => {
    const workspace = fresh('ws')
    const several = fresh('from')
    for (const id of ['a', 'b', 'c']) copyOfHello(id, { name: `Pack ${id}` }, several)

    const one = await install([several, '--dir', workspace, '--yes', '--only', 'b'])
    expect([one.code, one.err]).toEqual([EXIT.ok, ''])
    expect(one.out).not.toMatch(/"a"|"c"/)
    expect(fs.readdirSync(path.join(workspace, 'packs'))).toEqual(['b'])

    const rest = await install([several, '--dir', workspace, '--yes', '--only', 'c, a'])
    expect(rest.out.split('\n').slice(-3)).toEqual(['Installed "a".', 'Installed "c".', '2 packs installed. If the app is open, go back to its window: it shows the packs.'])
    expect(fs.readdirSync(path.join(workspace, 'packs')).sort()).toEqual(['a', 'b', 'c'])
    expect(typedLine).not.toHaveBeenCalled()

    const unknown = await install([several, '--dir', fresh('ws'), '--yes', '--only', 'a,../b'])
    expect([unknown.code, unknown.err]).toEqual([EXIT.notFound, expect.stringContaining('This folder holds no pack "../b". It holds: "a", "b", "c".')])
  })

  it('leaves a pack that stands alone where its files are the same, and leaves out one that would replace it unless --replace is given, at a terminal and with --yes alike', async () => {
    const workspace = fresh('ws')
    const from = copyOfHello()
    expect((await install([from, '--dir', workspace, '--yes'])).code).toBe(EXIT.ok)
    const stood = lies(workspace)

    const again = await install([from, '--dir', workspace], 'y')
    expect([again.code, again.err]).toEqual([EXIT.ok, ''])
    expect(again.out.split('\n').slice(-2)).toEqual(['  Installed already: nothing would change.', 'Nothing to install: every pack is installed already.'])

    const changed = copyOfHello('hello', { name: 'Hello again' })
    for (const how of [['--yes'], []]) {
      const left = await install([changed, '--dir', workspace, ...how], 'y')
      expect([left.code, left.err]).toEqual([EXIT.refused, ''])
      expect(left.out.split('\n').slice(-2)).toEqual(['  Not installed. A pack "hello" is already in packs/. Add --replace to replace it.', 'Nothing was installed.'])
    }
    expect(lies(workspace)).toEqual(stood)
    expect(typedLine).not.toHaveBeenCalled()

    const replaced = await install([changed, '--dir', workspace, '--replace'], 'y')
    expect(replaced.code).toBe(EXIT.ok)
    expect(replaced.said[0]).toContain('  Replaces the pack "hello" in packs/. That one is moved to packs/.removed.')
    expect(replaced.err).toMatch(QUESTION)
    const [aside] = fs.readdirSync(path.join(workspace, 'packs', '.removed'))
    const lastLines = replaced.out.split('\n').slice(-3)
    expect(lastLines).toEqual(['Installed "hello".', `  The pack it replaced is now in "${path.join(workspace, 'packs', '.removed', aside, 'hello')}".`, '1 pack installed. If the app is open, go back to its window: it shows the pack.'])
    expect(lies(path.join(workspace, 'packs', '.removed', aside)).map((name) => `packs/${name}`)).toEqual(stood.slice(1))

    // The pack that was moved aside kept its folder's name: installed from where it lies, it stands again.
    const back = await install([path.join(workspace, 'packs', '.removed', aside, 'hello'), '--dir', workspace, '--replace', '--yes'])
    expect(back.code).toBe(EXIT.ok)
    expect(lies(path.join(workspace, 'packs', 'hello')).map((name) => `packs/hello/${name}`)).toEqual(stood.slice(2))
  })

  it('ends 4 where a folder holds more packs than one look takes: the packs that were looked at are installed, and a line says how many were not', async () => {
    const workspace = fresh('ws')
    const many = fresh('from')
    for (let at = 0; at < 13; at += 1) copyOfHello(`p${String(at).padStart(2, '0')}`, {}, many)
    const ran = await install([many, '--dir', workspace, '--yes'])
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.out).toContain('1 more folder was not read: one install takes 12 packs. Install it from its own folder.')
    expect(ran.out.split('\n').at(-1)).toBe('12 packs installed. If the app is open, go back to its window: it shows the packs.')
    expect(fs.readdirSync(path.join(workspace, 'packs'))).toHaveLength(12)
    expect((await install([many, '--dir', workspace, '--yes', '--only', 'p03'])).code).toBe(EXIT.ok)
  })

  it('says of a pack that --only names past the 12 of one install that folders were not read', async () => {
    const many = fresh('from')
    for (let at = 0; at < 13; at += 1) copyOfHello(`p${String(at).padStart(2, '0')}`, {}, many)
    const ran = await install([many, '--dir', fresh('ws'), '--yes', '--only', 'p12'])
    expect(ran.code).toBe(EXIT.notFound)
    expect(ran.err).toContain('This folder holds no pack "p12". It holds: "p00", ')
    expect(ran.err).toContain('"p11". 1 more folder was not read: one install takes 12 packs. Install it from its own folder.')
  })

  it('leaves out the 21st pack of a workspace and ends 4', async () => {
    const workspace = fresh('ws')
    for (let at = 0; at < PACK_LIMITS.packs; at += 1) {
      fs.mkdirSync(path.join(workspace, 'packs', `p${at}`), { recursive: true })
      fs.writeFileSync(path.join(workspace, 'packs', `p${at}`, 'a.svg'), SVG)
    }
    const stood = lies(workspace)
    const ran = await install([copyOfHello(), '--dir', workspace, '--yes'])
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.out.split('\n').slice(-2)).toEqual([`  Not installed. ${WRITE_SAYS.full}`, 'Nothing was installed.'])
    expect(lies(workspace)).toEqual(stood)
  })

  it('says the same as one object with --json, and takes --json only with --yes or --dry-run', async () => {
    const workspace = fresh('ws')
    const from = copyOfHello()
    const alone = await install([from, '--dir', workspace, '--json'], 'y')
    expect([alone.code, alone.out]).toEqual([EXIT.usage, ''])
    expect(alone.err.replaceAll('\\"', '"')).toContain('"--json" needs --yes or --dry-run.')

    const dry = await install([from, '--dir', workspace, '--json', '--dry-run'])
    expect(dry.code).toBe(EXIT.ok)
    expect(JSON.parse(dry.out)).toMatchObject({ from, folder: path.join(workspace, 'packs'), asked: 'dry-run', packs: [{ id: 'hello', name: 'Hello pack', shapes: 2, icons: 3, does: 'install' }], installed: [], notInstalled: [] })
    expect(lies(workspace)).toEqual([])

    const yes = await install([from, '--dir', workspace, '--json', '--yes'])
    expect(JSON.parse(yes.out)).toMatchObject({ asked: 'yes', installed: ['hello'], notInstalled: [] })
    const left = await install([copyOfHello('hello', { name: 'Hello again' }), '--dir', workspace, '--json', '--yes'])
    expect(left.code).toBe(EXIT.refused)
    expect(JSON.parse(left.out)).toMatchObject({ packs: [{ id: 'hello', does: 'left-out' }], installed: [], notInstalled: [{ id: 'hello', why: 'A pack "hello" is already in packs/. Add --replace to replace it.' }] })
  })

  it('says with --json where each pack that was replaced is now', async () => {
    const workspace = fresh('ws')
    await install([copyOfHello(), '--dir', workspace, '--yes'])
    const ran = await install([copyOfHello('hello', { name: 'Hello again' }), '--dir', workspace, '--json', '--yes', '--replace'])
    const [aside] = fs.readdirSync(path.join(workspace, 'packs', '.removed'))
    expect(JSON.parse(ran.out)).toMatchObject({ installed: ['hello'], replaced: [{ id: 'hello', to: path.join(workspace, 'packs', '.removed', aside, 'hello') }] })
    expect(JSON.parse((await install([copyOfHello('other'), '--dir', workspace, '--json', '--yes'])).out)).toMatchObject({ installed: ['other'], replaced: [] })
  })

  it('refuses a text that is no folder\'s path, a folder or a workspace that is not there, and an option of the other verb, each with its exit code', async () => {
    const workspace = fresh('ws')
    const from = copyOfHello()
    const typedIn = (await install(['hello', '--dir', workspace, '--yes']))
    expect([typedIn.code, typedIn.err]).toEqual([EXIT.usage, expect.stringContaining('"hello": Start the folder\'s path with ./, / or ~, such as ./shapes/uml.')])
    expect((await install([path.join(root, 'not-there'), '--dir', workspace, '--yes'])).code).toBe(EXIT.notFound)

    const gone = path.join(workspace, 'not', 'there')
    const noWorkspace = await install([from, '--dir', gone, '--yes'])
    expect([noWorkspace.code, noWorkspace.out.split('\n')[0]]).toEqual([EXIT.notFound, `From "${from}":`])
    expect(noWorkspace.err).toContain(`There is no workspace folder "${gone}".`)
    expect(lies(workspace)).toEqual([])

    const other = await install([from, '--dir', workspace, '--page'])
    expect([other.code, other.err]).toEqual([EXIT.usage, expect.stringContaining('"--page" goes with "pack check".')])
    expect((await install(['--dir', workspace])).code).toBe(EXIT.usage)
    expect(lies(workspace)).toEqual([])
  })

  it('says which pack a failed write stopped at and which were not tried, keeps the ones before, and ends 1', async () => {
    const workspace = fresh('ws')
    const several = fresh('from')
    for (const id of ['a', 'b', 'c']) copyOfHello(id, {}, several)
    // The question is answered after the folder of b has changed: what was shown of it is no longer what lies there.
    vi.mocked(typedLine).mockImplementationOnce(async () => {
      fs.rmSync(path.join(several, 'b', 'icons', 'router.svg'))
      return 'y'
    })
    const io: string[] = []
    const code = await run(['pack', 'install', several, '--dir', workspace], { out: (text) => io.push(text), err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root, inIsTerminal: true, errIsTerminal: true })
    expect(code).toBe(EXIT.failed)
    expect(io.at(-1)?.split('\n')).toEqual(['Installed "a".', `"b" was not installed: ${WRITE_SAYS.changed}`, 'Not tried after it: "c".'])
    expect(fs.readdirSync(path.join(workspace, 'packs'))).toEqual(['a'])
  })

  it('writes into the workspace of the app that answers on this computer, and refuses a server whose workspace is on another one', async () => {
    const dir = fresh('served')
    const appDir = fresh('app')
    fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
    const server = await startServer({ dir, port: 0, appDir })
    try {
      vi.mocked(onThisComputer).mockReturnValueOnce(false)
      const far = await install([copyOfHello(), '--server', server.url, '--yes'])
      expect([far.code, far.out]).toEqual([EXIT.refused, ''])
      expect(far.err).toContain(`The app at ${server.url} keeps its workspace on another computer. Run the command there, or give a workspace folder with --dir.`)
      expect(fs.existsSync(path.join(dir, 'packs'))).toBe(false)

      const near = await install([copyOfHello(), '--server', server.url, '--yes'])
      expect(near.code).toBe(EXIT.ok)
      const listed = (await (await fetch(`${server.url}/api/packs`)).json()) as { packs: { id: string; shapes: string[] }[] }
      expect(listed.packs.map(({ id, shapes }) => ({ id, shapes }))).toEqual([{ id: 'hello', shapes: ['crate', 'router'] }])
    } finally {
      await server.close()
    }
  })
})
