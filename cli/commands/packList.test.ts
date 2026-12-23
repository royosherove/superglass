import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from '../../server/app'
import { sha256Of } from '../../server/linkedCopies'
import { holdsWritten, withoutPage } from '../../server/packInstall/testing/trees'
import { PACK_LIMITS, PACK_ROWS_MOST } from '../../src/extend/packs/manifest'
import type { PackListing } from '../../src/extend/packs/manifest'
import { writeOrigin } from '../../src/extend/packs/origin'
import { readPackSource } from '../../src/extend/packs/source'
import type { PackSource } from '../../src/extend/packs/source'
import { typedLine } from '../ask'
import { EXIT } from '../errors'
import { onThisComputer } from '../host/found'
import type { Io } from '../io'
import { run } from '../run'

/** `superglass pack list` and `superglass pack remove`: the packs of a workspace that every row names, listed and taken out. */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => '') }))
vi.mock('../host/found', async (original) => {
  const found = await original<typeof import('../host/found')>()
  return { ...found, onThisComputer: vi.fn(found.onThisComputer) }
})
// The rename that a row makes fail; every other call is the system's own.
vi.mock('node:fs', async (original) => {
  const actual = await original<typeof import('node:fs')>()
  return { ...actual, renameSync: vi.fn(actual.renameSync) }
})

const HELLO = path.resolve(__dirname, '../../examples/packs/hello')
const SMALL = 'superglass-pack.json'
const HELLO_LINE = '"hello": "Hello pack", release "1.0.0", 2 shapes and 3 pictures'
const [ESCAPE, BELL, TURN, NO_WIDTH] = [0x1b, 0x07, 0x202e, 0x200b].map((code) => String.fromCharCode(code))

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-list-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

beforeEach(() => {
  vi.mocked(typedLine).mockReset()
  vi.mocked(typedLine).mockResolvedValue('')
})

function fresh(name: string): string {
  made += 1
  const folder = path.join(root, `${name}-${made}`)
  fs.mkdirSync(folder)
  return folder
}

/** A workspace with the example pack copied into `packs/` under each of these names. */
function workspaceWith(...ids: string[]): string {
  const workspace = fresh('ws')
  fs.mkdirSync(path.join(workspace, 'packs'))
  for (const id of ids) fs.cpSync(HELLO, path.join(workspace, 'packs', id), { recursive: true })
  return workspace
}

/** Lays this over the small file of a pack that stands in a workspace. */
function overSmall(workspace: string, id: string, over: Record<string, unknown>): void {
  const file = path.join(workspace, 'packs', id, SMALL)
  fs.writeFileSync(file, JSON.stringify({ ...(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>), ...over }))
}

/** Every name under a folder, no link followed: a file with its bytes, a link with where it points. */
function holds(folder: string, under = ''): string[] {
  return fs.readdirSync(folder).sort().flatMap((name) => {
    const [file, said] = [path.join(folder, name), `${under}${name}`]
    const info = fs.lstatSync(file)
    if (info.isSymbolicLink()) return [`${said} -> ${fs.readlinkSync(file)}`]
    return info.isDirectory() ? [`${said}/`, ...holds(file, `${said}/`)] : [`${said} ${fs.readFileSync(file).toString('base64')}`]
  })
}

interface Ran {
  code: number
  out: string
  err: string
  readStdin: ReturnType<typeof vi.fn>
}

/**
 * Runs `pack` with these arguments; `typed` is the line of a person at a terminal, and without it standard input
 * is a pipe that hands "y".
 */
async function pack(args: string[], typed?: string): Promise<Ran> {
  const [out, err]: string[][] = [[], []]
  const readStdin = vi.fn(async () => 'y\n')
  if (typed !== undefined) vi.mocked(typedLine).mockResolvedValueOnce(typed)
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin, env: {}, cwd: root, home: root, ...(typed !== undefined && { inIsTerminal: true, errIsTerminal: true }) }
  const code = await run(['pack', ...args], io)
  return { code, out: out.join('\n'), err: err.join('\n'), readStdin }
}

/** The letters of a text that a terminal obeys or draws as nothing: none may be printed. */
const obeyed = (text: string): string[] => [...text].filter((letter) => letter !== '\n' && (letter.charCodeAt(0) < 0x20 || (letter.charCodeAt(0) >= 0x7f && letter.charCodeAt(0) <= 0x9f) || [TURN, NO_WIDTH].includes(letter)))

/** A server of the app on a workspace, for the time of one row. */
async function served<T>(dir: string, row: (url: string) => Promise<T>): Promise<T> {
  const appDir = fresh('app')
  fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
  const server = await startServer({ dir, port: 0, appDir })
  try {
    return await row(server.url)
  } finally {
    await server.close()
  }
}

describe('superglass pack list', () => {
  it('says the folder it read and one line for each pack, by the names of the folders, and writes nothing', async () => {
    const workspace = workspaceWith('zebra', 'hello')
    overSmall(workspace, 'zebra', { name: 'Zebra pack', release: '2.1.0' })
    const stood = holds(workspace)

    const ran = await pack(['list', '--dir', workspace])

    expect([ran.code, ran.err]).toEqual([EXIT.ok, ''])
    expect(ran.out.split('\n')).toEqual([`Packs in "${path.join(workspace, 'packs')}":`, HELLO_LINE, '"zebra": "Zebra pack", release "2.1.0", 2 shapes and 3 pictures'])
    expect(holds(workspace)).toEqual(stood)
  })

  it('says under the line of a pack that the app does not read why, in the words of the app, and then what lies loose in packs/', async () => {
    const workspace = workspaceWith('broken', 'hello', 'left')
    fs.writeFileSync(path.join(workspace, 'packs', 'broken', SMALL), 'no json')
    fs.symlinkSync(HELLO, path.join(workspace, 'packs', 'linked'))
    fs.mkdirSync(path.join(workspace, 'packs', 'con'))
    fs.writeFileSync(path.join(workspace, 'packs', 'left', 'icons', 'note.txt'), 'no picture')
    fs.writeFileSync(path.join(workspace, 'packs', 'loose.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>')

    await served(workspace, async (url) => {
      const route = (await (await fetch(`${url}/api/packs`)).json()) as PackListing
      const ran = await pack(['list', '--dir', workspace])
      expect(ran.code).toBe(EXIT.ok)
      const lines = ran.out.split('\n')
      expect(route.packs.map((row) => row.id)).toEqual(['broken', 'con', 'hello', 'left', 'linked'])
      expect(lines.filter((line) => !line.startsWith('  '))).toEqual([
        `Packs in "${path.join(workspace, 'packs')}":`,
        '"broken": "broken"',
        '"con": "con"',
        HELLO_LINE,
        '"left": "Hello pack", release "1.0.0", 2 shapes and 3 pictures',
        '"linked": "linked"',
        '1 picture lies loose in "packs". Put it in a folder of its own: the folder\'s name is the pack\'s name.',
      ])
      // Every sentence under a line is the route's own, with the word that the card of a pack puts before it.
      const under = route.packs.flatMap((row) => [...row.faults.map((fault) => `  Fault: ${fault}`), ...row.left.map((left) => `  Left out: ${left}`)])
      expect(under).toHaveLength(4)
      expect(lines.filter((line) => line.startsWith('  '))).toEqual(under)
      expect(lines).toContain('  Fault: "linked" is a link, and a pack is a folder of its own: copy the folder itself into "packs".')
      expect(lines.at(-1)).toBe(route.left[0])

      // The same as JSON: what the route answers, without the two folders that only the app's page names.
      const { folder, packs, left, unread } = route
      const json = await pack(['list', '--dir', workspace, '--json'])
      expect(json.code).toBe(EXIT.ok)
      expect(JSON.parse(json.out)).toEqual({ folder, packs, left, unread })
    })
  })

  it('says a folder past the 20 packs that the app reads with the reason of the app, and how many folders have no row', async () => {
    const named = (index: number): string => `p${String(index).padStart(2, '0')}`
    const workspace = workspaceWith(...Array.from({ length: PACK_ROWS_MOST + 2 }, (_, index) => named(index)))
    const lines = (await pack(['list', '--dir', workspace])).out.split('\n')
    expect(lines.slice(PACK_LIMITS.packs + 1, PACK_LIMITS.packs + 3)).toEqual([
      '"p20": "p20"',
      '  Fault: Superglass reads 20 packs in a workspace, and this folder is past them: take a pack out of "packs" to have this one read.',
    ])
    expect(lines.filter((line) => line.startsWith('"'))).toHaveLength(PACK_ROWS_MOST)
    expect(lines.at(-1)).toBe('2 more folders are not listed: a list has 40 rows at the most.')
  })

  it('says in one sentence that there is no pack, for an empty packs/ and for a workspace without one, and makes no folder', async () => {
    for (const workspace of [workspaceWith(), fresh('ws')]) {
      const stood = holds(workspace)
      expect(await pack(['list', '--dir', workspace])).toMatchObject({ code: EXIT.ok, out: `There is no pack in "${path.join(workspace, 'packs')}".`, err: '' })
      expect(JSON.parse((await pack(['list', '--dir', workspace, '--json'])).out)).toEqual({ folder: path.join(workspace, 'packs'), packs: [], left: [], unread: null })
      expect(holds(workspace)).toEqual(stood)
    }
    // The folder that a remove moves packs to is no pack, and nothing is said of it.
    const removed = workspaceWith()
    fs.mkdirSync(path.join(removed, 'packs', '.removed'))
    expect((await pack(['list', '--dir', removed])).out).toBe(`There is no pack in "${path.join(removed, 'packs')}".`)
  })

  it('ends with 1 and the reason of the app where packs/ is a link, and reads nothing through it', async () => {
    const elsewhere = workspaceWith('hello')
    const workspace = fresh('ws')
    fs.symlinkSync(path.join(elsewhere, 'packs'), path.join(workspace, 'packs'))
    const ran = await pack(['list', '--dir', workspace])
    expect([ran.code, ran.err]).toEqual([EXIT.failed, ''])
    expect(ran.out).toMatch(/^"packs" of this workspace is a link, not a folder of its own: no pack is read\. /)
    const json = await pack(['list', '--dir', workspace, '--json'])
    expect(json.code).toBe(EXIT.failed)
    expect(JSON.parse(json.out)).toEqual({ folder: path.join(workspace, 'packs'), packs: [], left: [], unread: ran.out })
  })

  it('refuses a word after list and an option of another verb, and a workspace that is not there', async () => {
    const workspace = workspaceWith('hello')
    expect(await pack(['list', 'hello', '--dir', workspace])).toMatchObject({ code: EXIT.usage, out: '', err: expect.stringContaining('"pack list" takes nothing after it: it lists the packs of the workspace.') })
    expect(await pack(['list', '--dir', workspace, '--page'])).toMatchObject({ code: EXIT.usage, err: expect.stringContaining('"--page" goes with "pack check".') })
    const gone = path.join(fresh('none'), 'gone')
    expect(await pack(['list', '--dir', gone])).toMatchObject({ code: EXIT.notFound, out: '', err: expect.stringContaining(`There is no workspace folder "${gone}".`) })
    expect(fs.existsSync(gone)).toBe(false)
  })

  it('lets no control character, escape sequence or mark of direction of a pack reach the terminal', async () => {
    const hostile = `${ESCAPE}[31mred${BELL}${TURN}${NO_WIDTH}\nnext`
    const workspace = workspaceWith('hello', `odd${ESCAPE}[2J`, `turned${TURN}`)
    overSmall(workspace, 'hello', { name: hostile, about: hostile, release: hostile })
    fs.writeFileSync(path.join(workspace, 'packs', `loose${ESCAPE}[2J.svg`), '<svg xmlns="http://www.w3.org/2000/svg"/>')
    for (const said of [await pack(['list', '--dir', workspace]), await pack(['list', '--dir', workspace, '--json'])]) {
      expect(said.code).toBe(EXIT.ok)
      expect(`${said.out}${said.err}`.length).toBeGreaterThan(100)
      expect(obeyed(`${said.out}${said.err}`)).toEqual([])
    }
  })
})

describe('superglass pack list says where a pack came from', () => {
  const COMMIT = '1a2b3c4d'.repeat(5)
  const AT = '2026-12-13T08:00:00.000Z'
  const LINE = '  From github.com/octo/shapes, folder "uml", commit 1a2b3c4, installed on 2026-12-13.'
  /** A workspace with the example pack under each of these names as an install writes it: the files that the app takes, and no other. */
  async function workspaceOfInstalled(...ids: string[]): Promise<string> {
    const workspace = fresh('ws')
    for (const id of ids) {
      const folder = path.join(fresh('from'), id)
      fs.cpSync(HELLO, folder, { recursive: true })
      expect((await pack(['install', folder, '--dir', workspace, '--yes'])).code).toBe(EXIT.ok)
    }
    return workspace
  }

  /** A note of this pack with a row for each file of its folder as it stands, laid by hand as it comes with a workspace of somebody else; `changed` is laid over its parts. */
  function layNote(workspace: string, id: string, changed: Record<string, unknown> = {}): void {
    const folder = path.join(workspace, 'packs', id)
    const files = (fs.readdirSync(folder, { recursive: true }) as string[]).filter((name) => fs.statSync(path.join(folder, name)).isFile()).sort().map((name) => {
      const bytes = fs.readFileSync(path.join(folder, name))
      return { path: name.split(path.sep).join('/'), bytes: bytes.length, sha256: sha256Of(bytes) }
    })
    const text = writeOrigin({ from: readPackSource('octo/shapes@main') as PackSource, folder: 'uml', commit: COMMIT, at: AT, files })
    fs.mkdirSync(path.join(workspace, 'packs', '.origin'), { recursive: true })
    fs.writeFileSync(path.join(workspace, 'packs', '.origin', `${id}.json`), JSON.stringify({ ...(JSON.parse(text ?? '') as Record<string, unknown>), ...changed }))
  }

  const fromOf = async (workspace: string): Promise<unknown[]> => (JSON.parse((await pack(['list', '--dir', workspace, '--json'])).out) as PackListing).packs.map((row) => row.from)

  it('says nothing of it for a pack of a folder of this computer, and no folder .origin stands in the workspace', async () => {
    const workspace = fresh('ws')
    const folder = path.join(fresh('from'), 'hello')
    fs.cpSync(HELLO, folder, { recursive: true })
    expect((await pack(['install', folder, '--dir', workspace, '--yes'])).code).toBe(EXIT.ok)

    expect((await pack(['list', '--dir', workspace])).out.split('\n')).toEqual([`Packs in "${path.join(workspace, 'packs')}":`, HELLO_LINE])
    expect(await fromOf(workspace)).toEqual([null])
    expect(fs.readdirSync(path.join(workspace, 'packs'))).toEqual(['hello'])
  })

  it('says one line more under a pack whose note beside the packs has a row for each of its files, and none under a pack whose note says other bytes: so for a workspace that came from somebody else', async () => {
    const workspace = await workspaceOfInstalled('fits', 'other')
    layNote(workspace, 'fits')
    layNote(workspace, 'other')
    fs.appendFileSync(path.join(workspace, 'packs', 'other', 'icons', 'crate.svg'), ' ')
    const stood = holds(workspace)

    const ran = await pack(['list', '--dir', workspace])

    expect([ran.code, ran.err]).toEqual([EXIT.ok, ''])
    expect(ran.out.split('\n')).toEqual([`Packs in "${path.join(workspace, 'packs')}":`, HELLO_LINE.replace('"hello"', '"fits"'), LINE, HELLO_LINE.replace('"hello"', '"other"')])
    expect(await fromOf(workspace)).toEqual([{ host: 'github.com', owner: 'octo', repo: 'shapes', folder: 'uml', asked: 'main', commit: COMMIT, at: AT }, null])
    expect(holds(workspace)).toEqual(stood)
  })

  it('says the line under the first line of its pack, before what was left out of the pack', async () => {
    const workspace = await workspaceOfInstalled('hello')
    overSmall(workspace, 'hello', { surprise: true })
    layNote(workspace, 'hello')
    const [, head, line, ...under] = (await pack(['list', '--dir', workspace])).out.split('\n')
    expect([head, line]).toEqual([HELLO_LINE, LINE])
    expect(under).toEqual([expect.stringMatching(/^ {2}Left out: /)])
  })

  it('refuses a note laid by hand whose owner, repository, folder, asked or commit holds a mark of a terminal, a line break or 10,000 letters: no line, no from, and no such mark on either stream', async () => {
    const marks = [ESCAPE, TURN, String.fromCharCode(0x2060), '\n']
    for (const key of ['owner', 'repo', 'folder', 'asked', 'commit']) {
      for (const value of [...marks.map((mark) => `a${mark}[2Jb`), 'a'.repeat(10_000)]) {
        const workspace = await workspaceOfInstalled('hello')
        layNote(workspace, 'hello', { [key]: value })
        const [words, json] = [await pack(['list', '--dir', workspace]), await pack(['list', '--dir', workspace, '--json'])]
        expect(words.out.split('\n'), key).toEqual([`Packs in "${path.join(workspace, 'packs')}":`, HELLO_LINE])
        expect((JSON.parse(json.out) as PackListing).packs.map((row) => row.from), key).toEqual([null])
        const streams = `${words.out}${words.err}${json.out}${json.err}`
        expect([obeyed(streams), streams.includes(String.fromCharCode(0x2060)), streams.length < 5_000], key).toEqual([[], false, true])
      }
    }
  })
})

describe('superglass pack remove', () => {
  const question = (workspace: string): string => `Remove the pack "hello" from "${path.join(workspace, 'packs')}"? It is moved to packs/.removed, not deleted.\nType y and Enter (anything else: nothing is removed).`
  const noPack = (said: string): string => `superglass: There is no pack ${said} in the folder "packs" of this workspace. Run "superglass pack list" to see its packs.`

  it('asks first, and after a typed y moves the pack whole to packs/.removed, says where it is and that nothing was deleted', async () => {
    const workspace = workspaceWith('hello', 'other')
    const [stood, beside] = [holds(path.join(workspace, 'packs', 'hello')), holds(path.join(workspace, 'packs', 'other'))]

    const ran = await pack(['remove', 'hello', '--dir', workspace], ' Y ')

    const [aside] = fs.readdirSync(path.join(workspace, 'packs', '.removed'))
    const moved = path.join(workspace, 'packs', '.removed', aside, 'hello')
    expect(aside).toMatch(/^\d{8}T\d{6}Z-[0-9a-f]{4}$/)
    expect([ran.code, ran.err]).toEqual([EXIT.ok, question(workspace)])
    expect(ran.out.split('\n')).toEqual([`Removed "hello". It was moved, not deleted: it is now in "${moved}".`, 'If the app is open, go back to its window: it no longer lists the pack.'])
    expect(holds(moved)).toEqual(stood)
    expect(holds(path.join(workspace, 'packs', 'other'))).toEqual(beside)
    expect(fs.readdirSync(path.join(workspace, 'packs')).sort()).toEqual(['.removed', 'other'])
    expect((await pack(['list', '--dir', workspace])).out).not.toContain('"hello"')
  })

  it('moves nothing without a yes: a typed n, Enter alone, and a y from a pipe, which is not read', async () => {
    const workspace = workspaceWith('hello')
    const stood = holds(workspace)
    for (const typed of ['n', '', 'yes']) {
      expect(await pack(['remove', 'hello', '--dir', workspace], typed)).toMatchObject({ code: EXIT.refused, out: 'Nothing was removed.', err: question(workspace) })
    }
    const piped = await pack(['remove', 'hello', '--dir', workspace])
    expect(piped).toMatchObject({ code: EXIT.refused, out: 'Nothing was removed: there is no terminal to ask at.\nThe question needs a person at a terminal: run the command there.', err: '' })
    expect(piped.out).not.toMatch(/--[a-z]/)
    expect(piped.readStdin).not.toHaveBeenCalled()
    expect(vi.mocked(typedLine)).toHaveBeenCalledTimes(3)
    expect(holds(workspace)).toEqual(stood)
  })

  it('moves without the question with --yes, and says as JSON the folder, the id and where the pack is now', async () => {
    const workspace = workspaceWith('hello', 'other')
    const ran = await pack(['remove', 'hello', '--dir', workspace, '--yes'])
    expect([ran.code, ran.err]).toEqual([EXIT.ok, ''])
    expect(vi.mocked(typedLine)).not.toHaveBeenCalled()

    const unasked = await pack(['remove', 'other', '--dir', workspace, '--json'], 'y')
    expect([unasked.code, unasked.out, JSON.parse(unasked.err)]).toEqual([EXIT.usage, '', { error: '"--json" needs --yes.', exit: EXIT.usage }])
    const json = await pack(['remove', 'other', '--dir', workspace, '--json', '--yes'])
    const said = JSON.parse(json.out) as { folder: string; id: string; removed: string }
    expect([json.code, said.folder, said.id]).toEqual([EXIT.ok, path.join(workspace, 'packs'), 'other'])
    expect(said.removed).toMatch(/packs\/\.removed\/\d{8}T\d{6}Z-[0-9a-f]{4}\/other$/)
    expect(fs.readdirSync(path.join(workspace, 'packs'))).toEqual(['.removed'])
    expect(fs.readdirSync(said.removed).sort()).toEqual(fs.readdirSync(HELLO).sort())
  })

  it.each([
    ['one dot', '.', '"."'],
    ['two dots', '..', '".."'],
    ['a name with a slash', 'a/b', '"a/b"'],
    ['a path out of packs', '../beside', '"../beside"'],
    ['a path out of the workspace', '../../beside', '"../../beside"'],
    ['the name with a slash after it', 'hello/', '"hello/"'],
    ['the name with a dot and a slash before it', './hello', '"./hello"'],
    ['the folder of removed packs', '.removed', '".removed"'],
    ['a folder of an install', '.incoming-0123456789ab', '".incoming-0123456789ab"'],
    ['the name in other capitals', 'HELLO', '"HELLO"'],
    ['the longest text that a command line takes', 'h'.repeat(65_536), `"${'h'.repeat(40)}…"`],
    ['a text with an escape and a line break', `hello${ESCAPE}[2J\nhello`, null],
  ])('answers %s as no pack of this workspace with 3, and leaves the workspace and the folder beside it as they lay', async (_what, typed, said) => {
    const around = fresh('around')
    const workspace = path.join(around, 'ws')
    fs.mkdirSync(workspace)
    for (const folder of [path.join(around, 'beside'), path.join(workspace, 'beside'), path.join(workspace, 'packs', 'hello'), path.join(workspace, 'packs', 'a', 'b'), path.join(workspace, 'packs', '.incoming-0123456789ab'), path.join(workspace, 'packs', '.removed', 'x')]) {
      fs.cpSync(HELLO, folder, { recursive: true })
    }
    const stood = holds(around)

    const ran = await pack(['remove', typed, '--dir', workspace, '--yes'])

    expect([ran.code, ran.out]).toEqual([EXIT.notFound, ''])
    if (said !== null) expect(ran.err).toBe(noPack(said))
    expect(obeyed(ran.err)).toEqual([])
    expect(holds(around)).toEqual(stood)
  })

  it('answers the path of the pack itself as no pack, and an empty text as no id', async () => {
    const workspace = workspaceWith('hello')
    const stood = holds(workspace)
    expect((await pack(['remove', path.join(workspace, 'packs', 'hello'), '--dir', workspace, '--yes'])).code).toBe(EXIT.notFound)
    expect((await pack(['remove', '', '--dir', workspace, '--yes'])).code).toBe(EXIT.notFound)
    expect(holds(workspace)).toEqual(stood)
  })

  it('makes nothing in a workspace without packs/, and refuses with 4 a link named packs, a link under the name of a pack and a link named packs/.removed', async () => {
    const bare = fresh('ws')
    expect(await pack(['remove', 'hello', '--dir', bare, '--yes'])).toMatchObject({ code: EXIT.notFound, out: '', err: noPack('"hello"') })
    expect(holds(bare)).toEqual([])

    const elsewhere = workspaceWith('hello')
    const far = holds(elsewhere)
    const linked = fresh('ws')
    fs.symlinkSync(path.join(elsewhere, 'packs'), path.join(linked, 'packs'))
    const through = await pack(['remove', 'hello', '--dir', linked, '--yes'])
    expect([through.code, through.out]).toEqual([EXIT.refused, ''])
    expect(through.err).toMatch(/^superglass: "packs" of this workspace is a link, not a folder of its own: no pack is read\. /)

    const workspace = workspaceWith('hello')
    fs.symlinkSync(path.join(elsewhere, 'packs', 'hello'), path.join(workspace, 'packs', 'linked'))
    const stood = holds(workspace)
    expect(await pack(['remove', 'linked', '--dir', workspace, '--yes'])).toMatchObject({ code: EXIT.refused, out: '', err: 'superglass: "packs/linked" in the workspace is a link or a file, not a real folder, so nothing was moved.' })
    expect(holds(workspace)).toEqual(stood)

    fs.symlinkSync(elsewhere, path.join(workspace, 'packs', '.removed'))
    expect(await pack(['remove', 'hello', '--dir', workspace, '--yes'])).toMatchObject({ code: EXIT.refused, out: '', err: 'superglass: "packs/.removed" in the workspace is a link or a file, not a real folder, so nothing was moved.' })
    expect(holds(workspace)).toEqual([...stood, `packs/.removed -> ${elsewhere}`].sort())
    expect(holds(elsewhere)).toEqual(far)
  })

  it('ends with 1 and leaves the pack where it stood where the disk refuses the move', async () => {
    const actual = await vi.importActual<typeof import('node:fs')>('node:fs')
    const workspace = workspaceWith('hello')
    const stood = holds(workspace)
    vi.mocked(fs.renameSync).mockImplementationOnce(() => {
      throw Object.assign(new Error('another disk'), { code: 'EXDEV' })
    })
    try {
      expect(await pack(['remove', 'hello', '--dir', workspace, '--yes'])).toMatchObject({ code: EXIT.failed, out: '', err: 'superglass: "hello" was not removed: The disk refused to move it (EXDEV).' })
    } finally {
      vi.mocked(fs.renameSync).mockImplementation(actual.renameSync)
    }
    expect(holds(workspace)).toEqual([...stood, 'packs/.removed/'].sort())
  })

  it('refuses a line with no id and an option of another verb, and a workspace that is not there', async () => {
    const workspace = workspaceWith('hello')
    const stood = holds(workspace)
    expect(await pack(['remove', '--dir', workspace, '--yes'])).toMatchObject({ code: EXIT.usage, out: '', err: expect.stringContaining('"pack remove" needs the id of a pack, as "superglass pack list" prints it: superglass pack remove hello') })
    expect(await pack(['remove', 'hello', '--dir', workspace, '--replace'])).toMatchObject({ code: EXIT.usage, err: expect.stringContaining('"--replace" goes with "pack install".') })
    expect(await pack(['list', '--dir', workspace, '--yes'])).toMatchObject({ code: EXIT.usage, err: expect.stringContaining('"--yes" goes with "pack install" and "pack remove".') })
    const gone = path.join(fresh('none'), 'gone')
    expect(await pack(['remove', 'hello', '--dir', gone, '--yes'])).toMatchObject({ code: EXIT.notFound, out: '', err: expect.stringContaining(`There is no workspace folder "${gone}".`) })
    expect([fs.existsSync(gone), holds(workspace)]).toEqual([false, stood])
  })

  it('prints no control character, escape sequence or mark of direction of the name of a pack that it moves or refuses', async () => {
    const odd = `odd${TURN}${NO_WIDTH}name`
    const workspace = workspaceWith('hello')
    fs.cpSync(HELLO, path.join(workspace, 'packs', odd), { recursive: true })
    const listed = await pack(['list', '--dir', workspace])
    const asked = await pack(['remove', odd, '--dir', workspace], 'n')
    const moved = await pack(['remove', odd, '--dir', workspace, '--yes'])
    for (const said of [listed, asked, moved]) expect(obeyed(`${said.out}${said.err}`)).toEqual([])
    // Whether the app lists such a name or passes it over, the remove says what the list says: a pack that is listed moves.
    expect(moved.code).toBe(listed.out.includes('odd') ? EXIT.ok : EXIT.notFound)
  })

  it('brings a removed pack back by an install from where it lies: the list says the line that it said before', async () => {
    const workspace = workspaceWith('hello')
    const stood = holds(path.join(workspace, 'packs', 'hello'))
    const before = (await pack(['list', '--dir', workspace])).out
    const removed = JSON.parse((await pack(['remove', 'hello', '--dir', workspace, '--yes', '--json'])).out) as { removed: string }
    expect((await pack(['install', removed.removed, '--dir', workspace, '--yes'])).code).toBe(EXIT.ok)
    expect((await pack(['list', '--dir', workspace])).out).toBe(before)
    expect(before.split('\n')[1]).toBe(HELLO_LINE)
    // The pack that was copied in lies as it stood; the one that the install wrote holds each picture as the app writes it out.
    expect(holds(path.join(workspace, 'packs', 'hello'))).toEqual(withoutPage(holdsWritten(removed.removed)))
    expect(holds(removed.removed)).toEqual(stood)
  })

  it('moves in the workspace of the app that answers on this computer, and refuses a server whose workspace is on another one', async () => {
    const dir = workspaceWith('hello')
    await served(dir, async (url) => {
      // What the workspace holds once the server stands: its start makes the empty folders that are its own.
      const stood = holds(dir)
      vi.mocked(onThisComputer).mockReturnValueOnce(false)
      const far = await pack(['remove', 'hello', '--server', url, '--yes'])
      expect([far.code, far.out]).toEqual([EXIT.refused, ''])
      expect(far.err).toContain(`The app at ${url} keeps its workspace on another computer. Run the command there, or give a workspace folder with --dir.`)
      expect(holds(dir)).toEqual(stood)

      expect((await pack(['list', '--server', url])).out.split('\n')[1]).toBe(HELLO_LINE)
      expect((await pack(['remove', 'hello', '--server', url, '--yes'])).code).toBe(EXIT.ok)
      const listed = (await (await fetch(`${url}/api/packs`)).json()) as PackListing
      expect(listed.packs).toEqual([])
      expect(fs.readdirSync(path.join(dir, 'packs'))).toEqual(['.removed'])
    })
  })
})
