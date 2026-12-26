import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from '../../server/app'
import { MOST_BYTES } from '../../server/outside'
import { startStandIn } from '../../server/outsideStandIn'
import type { StandIn } from '../../server/outsideStandIn'
import { holdsWritten, treeOf, withoutPage } from '../../server/packInstall/testing/trees'
import { variableWritten } from '../../src/api/variables.mjs'
import { ARCHIVE_SAYS } from '../../src/extend/packs/archive'
import { readOrigin, writeOrigin } from '../../src/extend/packs/origin'
import type { PackOrigin } from '../../src/extend/packs/origin'
import { readPackAddresses, readPackSource } from '../../src/extend/packs/source'
import type { PackSource } from '../../src/extend/packs/source'
import { NAME, TECH } from '../../src/name.mjs'
import { COMMIT, repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { typedLine } from '../ask'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'
import { packCommands } from './pack'

/**
 * `superglass pack install <address> ...`: one folder of a repository on GitHub, or several of one repository,
 * are downloaded once, shown, asked for and written as a folder of this computer is. A stand-in for the internet answers in GitHub's place
 * (server/outsideStandIn.ts): no row here reaches a network.
 */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => '') }))

const outside = vi.hoisted(() => ({ parts: {}, handed: [] as unknown[][] }))
vi.mock('../../server/outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../server/outside')>()
  return {
    ...real,
    getOutside: (...handed: Parameters<typeof real.getOutside>) => {
      outside.handed.push(handed)
      return real.getOutside(handed[0], handed[1], outside.parts, handed[3])
    },
  }
})

const CHECKOUT = path.resolve(__dirname, '../..')
const HELLO = path.join(CHECKOUT, 'examples/packs/hello')
const HOST = 'codeload.github.com'
const UML = 'octo/shapes/uml@main'
const ZIP_PATH = '/octo/shapes/zip/main'
const DOWNLOADING = `Downloading github.com/octo/shapes@main as one zip file from ${HOST}.`
const HEAD = `From github.com/octo/shapes@main, folder "uml", commit ${COMMIT}:`
const ZIP = { 'content-type': 'application/zip' }
/** A control character other than the line break, a mark that turns a line, or one that nobody sees: each by its number. */
const UNSEEN = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>'

let standIn: StandIn
let root: string
/** The folder that a row's command runs in, its home and the system's temporary folder: nothing lies in any of them. */
let here: string
let home: string
let temporary: string
let made = 0

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-install-address-'))
  ;[here, home, temporary] = ['here', 'home', 'temporary'].map(fresh)
  vi.stubEnv('TMPDIR', temporary)
  standIn = await startStandIn()
  outside.parts = standIn.parts
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await standIn.close()
  fs.rmSync(root, { recursive: true, force: true })
})

beforeEach(async () => {
  vi.mocked(typedLine).mockReset()
  vi.mocked(typedLine).mockResolvedValue('')
  standIn.reset()
  outside.handed.length = 0
  await serveRepository({ uml: treeOf(HELLO) })
})

function fresh(name: string): string {
  made += 1
  const folder = path.join(root, `${name}-${made}`)
  fs.mkdirSync(folder)
  return folder
}

function serve(status: number, headers: Record<string, string>, body: string | Buffer = ''): void {
  standIn.answerWith((_asked, response) => {
    response.writeHead(status, headers)
    response.end(body)
  })
}

/** GitHub answers with the zip of a repository that holds this. */
async function serveRepository(holds: Held, commit?: string): Promise<void> {
  serve(200, ZIP, Buffer.from(await (await repositoryZip(holds, commit)).arrayBuffer()))
}

/** Every name under a folder, with the bytes of each file. */
function lies(folder: string): string[] {
  return (fs.readdirSync(folder, { recursive: true }) as string[]).sort().map((name) => {
    const at = path.join(folder, name)
    return fs.lstatSync(at).isDirectory() ? `${name}/` : `${name} ${fs.readFileSync(at).toString('base64')}`
  })
}

/** What every request of a row was: each name looked up, how many were dialled, and the path of each that arrived. */
const requests = (): unknown => ({ lookedUp: standIn.lookedUp, dialled: standIn.dialled.length, got: standIn.got.map((got) => got.path) })
const ONE_REQUEST = { lookedUp: [HOST], dialled: 1, got: [ZIP_PATH] }
const NO_REQUEST = { lookedUp: [], dialled: 0, got: [] }

interface Ran {
  code: number
  out: string
  err: string
  /** What was said, in the order it was said: `out` or `err` before each text. */
  said: string[]
}

/** Runs `pack install` with these arguments; `typed` is the line of a person at a terminal, and without it nobody can be asked. */
const install = (args: string[], typed?: string, cwd = here, env: NodeJS.ProcessEnv = {}): Promise<Ran> => pack(['install', ...args], typed, cwd, env)

/** Runs `pack` with these words, as `install` runs its own. */
async function pack(words: string[], typed?: string, cwd = here, env: NodeJS.ProcessEnv = {}): Promise<Ran> {
  const said: string[] = []
  if (typed !== undefined) vi.mocked(typedLine).mockResolvedValueOnce(typed)
  const io: Io = { out: (text) => said.push(`out ${text}`), err: (text) => said.push(`err ${text}`), outBytes: () => undefined, readStdin: async () => 'y\n', env, cwd, home, ...(typed !== undefined && { inIsTerminal: true, errIsTerminal: true }) }
  const code = await run(['pack', ...words], io)
  const of = (stream: string): string => said.filter((text) => text.startsWith(stream)).map((text) => text.slice(4)).join('\n')
  return { code, out: of('out'), err: of('err'), said }
}

/**
 * An app that answers on this computer while `body` runs, on a workspace of its own or on the one that is handed.
 * `held` is what its workspace holds once it answers, and `found` an environment of a command by which the command
 * finds that app with neither --dir nor --server.
 */
async function withApp<T>(body: (app: { url: string; dir: string; held: string[]; found: NodeJS.ProcessEnv }) => Promise<T>, dir = fresh('served')): Promise<T> {
  const appDir = fresh('app')
  fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
  const server = await startServer({ dir, port: 0, appDir })
  try {
    return await body({ url: server.url, dir, held: lies(dir), found: { [variableWritten('SERVER')]: server.url } })
  } finally {
    await server.close()
  }
}

/** The packs that stand in a workspace, by their folders' names in their order: what `packs/` holds but for the folder of the notes of where packs came from. */
const packsIn = (workspace: string): string[] => fs.readdirSync(path.join(workspace, 'packs')).filter((name) => name !== '.origin').sort()

/** The note of where a pack of a workspace came from, as its reader takes it. */
function noteOf(workspace: string, id = 'uml'): PackOrigin {
  const read = readOrigin(fs.readFileSync(path.join(workspace, 'packs', '.origin', `${id}.json`), 'utf8'))
  if (!read.ok) throw new Error(read.faults.join(' '))
  return read.origin
}

/** A workspace in which the example pack stands under each of these ids, installed from a folder. */
async function workspaceWith(...ids: string[]): Promise<string> {
  const workspace = fresh('ws')
  for (const id of ids) {
    const folder = path.join(fresh('from'), id)
    fs.cpSync(HELLO, folder, { recursive: true })
    expect((await install([folder, '--dir', workspace, '--yes'])).code).toBe(EXIT.ok)
  }
  return workspace
}

describe('superglass pack install <address>', () => {
  it('says what it downloads and from which host, shows the packs of the folder with the commit, asks, and after a typed y writes what the road of a folder writes', async () => {
    const workspace = fresh('ws')
    const ran = await install([UML, '--dir', workspace], 'y')

    expect(ran.code).toBe(EXIT.ok)
    expect(ran.said.map((text) => text.slice(0, 3))).toEqual(['err', 'out', 'err', 'out'])
    expect(ran.said[0]).toBe(`err ${DOWNLOADING}`)
    const lines = ran.out.split('\n')
    expect(lines.slice(0, 2)).toEqual([HEAD, '"uml": "Hello pack", release "1.0.0"'])
    expect(ran.said[1]).toContain('Brings 2 shapes and 3 pictures.')
    expect(ran.said[2]).toBe(`err Install this pack into "${path.join(workspace, 'packs')}"?\nType y and Enter (anything else: nothing is installed).`)
    expect(lines.slice(-2)).toEqual(['Installed "uml".', '1 pack installed. If the app is open, go back to its window: it shows the pack.'])

    // Name by name and byte by byte what an install of the same files from a folder writes, and beside the pack the note of where it came from.
    const byFolder = path.join(await workspaceWith('uml'), 'packs')
    expect(lies(path.join(workspace, 'packs')).filter((name) => !name.startsWith('.origin'))).toEqual(lies(byFolder))
    expect([fs.readdirSync(path.join(workspace, 'packs', '.origin')), fs.existsSync(path.join(byFolder, '.origin'))]).toEqual([['uml.json'], false])
    expect(lies(path.join(workspace, 'packs', 'uml'))).toEqual(withoutPage(holdsWritten(HELLO)))
  })

  it('asks GitHub once, before the question, through the one way out with no part of its own, and nothing after the yes', async () => {
    let askedBefore: unknown
    vi.mocked(typedLine).mockImplementationOnce(async () => {
      askedBefore = structuredClone(requests())
      return 'y'
    })
    const io: Io = { out: () => undefined, err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: here, home, inIsTerminal: true, errIsTerminal: true }
    expect(await run(['pack', 'install', UML, '--dir', fresh('ws')], io)).toBe(EXIT.ok)
    expect([askedBefore, requests()]).toEqual([ONE_REQUEST, ONE_REQUEST])
    // Four arguments: the address that the reader wrote, a signal that nobody ends, no part, and that a zip is wanted.
    expect(outside.handed).toEqual([[{ address: `https://${HOST}${ZIP_PATH}`, host: HOST }, expect.any(AbortSignal), undefined, 'zip']])
    expect((outside.handed[0][1] as AbortSignal).aborted).toBe(false)
  })

  it.each<[string, string[], string | undefined, number]>([
    ['a dry run', ['--dry-run'], undefined, EXIT.ok],
    ['a typed no', [], 'n', EXIT.refused],
    ['--yes', ['--yes'], undefined, EXIT.ok],
    ['--yes --replace', ['--yes', '--replace'], undefined, EXIT.ok],
    ['--only', ['--yes', '--only', 'uml'], undefined, EXIT.ok],
    ['--json --dry-run', ['--json', '--dry-run'], undefined, EXIT.ok],
    ['--json --yes', ['--json', '--yes'], undefined, EXIT.ok],
    ['nobody to ask', [], undefined, EXIT.refused],
  ])('asks once for %s', async (_, options, typed, code) => {
    const ran = await install([UML, '--dir', fresh('ws'), ...options], typed)
    expect([ran.code, requests()]).toEqual([code, ONE_REQUEST])
    // The line that says what is downloaded is for a person: with --json standard error stays empty.
    expect(ran.err.split('\n')[0]).toBe(options.includes('--json') ? '' : DOWNLOADING)
  })

  it('reads nothing for a login: with tokens in the environment and files of git in the home, the request carries the five headers of the way out', async () => {
    for (const name of ['GITHUB_TOKEN', 'GH_TOKEN', 'HTTPS_PROXY', 'https_proxy']) vi.stubEnv(name, 'a-secret-of-the-row')
    for (const name of ['.netrc', '.gitconfig', '.git-credentials']) fs.writeFileSync(path.join(home, name), 'a-secret-of-the-row')
    const before = lies(home)
    try {
      expect((await install([UML, '--dir', fresh('ws'), '--yes'])).code).toBe(EXIT.ok)
    } finally {
      for (const name of ['GITHUB_TOKEN', 'GH_TOKEN', 'HTTPS_PROXY', 'https_proxy']) vi.stubEnv(name, undefined)
    }
    expect(standIn.got).toEqual([{ path: ZIP_PATH, headers: { host: HOST, accept: 'application/zip, application/octet-stream, */*', 'accept-encoding': 'identity', 'user-agent': TECH.word, connection: 'close' } }])
    expect(lies(home)).toEqual(before)
  })

  const STANDS = (kind: string): string => `is the name of a ${kind} in this folder. For a folder of this computer, put ./ before its path. For a pack on GitHub, paste the address that GitHub shows for the folder.`
  const NEITHER = "Start the folder's path with ./, / or ~, such as ./shapes/uml. For a pack on GitHub, write owner/repo/folder, or paste the address that GitHub shows for the folder."

  it('never asks GitHub for a name that stands in the folder where the command runs, and says both ways to write it', async () => {
    const workspace = fresh('ws')
    const inCheckout = await install(['examples/packs/hello', '--dir', workspace, '--yes'], undefined, CHECKOUT)
    expect([inCheckout.code, inCheckout.out]).toEqual([EXIT.usage, ''])
    expect(inCheckout.err).toContain(`"examples/packs/hello" ${STANDS('folder')}`)

    const folder = fresh('cwd')
    fs.writeFileSync(path.join(folder, 'notes'), 'a file')
    fs.symlinkSync(HELLO, path.join(folder, 'linked'))
    fs.symlinkSync(path.join(folder, 'nowhere'), path.join(folder, 'broken'))
    for (const [name, kind] of [['notes', 'file'], ['linked', 'link'], ['broken', 'link']]) {
      const ran = await install([name, '--dir', workspace, '--yes'], undefined, folder)
      expect([name, ran.code, ran.err.includes(`"${name}" ${STANDS(kind)}`)]).toEqual([name, EXIT.usage, true])
    }
    expect([requests(), outside.handed, lies(workspace)]).toEqual([NO_REQUEST, [], []])

    // The same word where nothing of that name stands is an address: the folder hello of the repository examples/packs.
    await serveRepository({ hello: treeOf(HELLO) })
    const elsewhere = await install(['examples/packs/hello', '--dir', workspace, '--yes'])
    expect([elsewhere.code, standIn.got.map((got) => got.path)]).toEqual([EXIT.ok, ['/examples/packs/zip/HEAD']])
    expect(packsIn(workspace)).toEqual(['hello'])
  })

  it.each<[string, string[], number, string]>([
    ['a word that is neither a path nor an address', ['hello'], EXIT.usage, `"hello": ${NEITHER}`],
    ['an address of a file of this computer', ['file:///home/me/packs/uml'], EXIT.usage, `"file:///home/me/packs/uml": ${NEITHER}`],
    ['half an address', ['https://github.com/octo'], EXIT.usage, `"https://github.com/octo": ${NEITHER}`],
    ['an address of another host, in the words of the reader of addresses', ['https://gitlab.com/octo/shapes/tree/main/uml'], EXIT.usage, '"https://gitlab.com/octo/shapes/tree/main/uml" is not taken as the address of a pack. The address names another host. A pack is taken from github.com alone.'],
    ['an address with a space', ['octo/shapes/my uml'], EXIT.usage, '"octo/shapes/my uml" is not taken as the address of a pack. The address has a space, a line break or a character that is not a plain letter, digit or sign'],
    ['a second address', [UML, 'octo/shapes/er'], EXIT.usage, ''],
    ['--json with neither --yes nor --dry-run', [UML, '--json'], EXIT.usage, '--json'],
    ['a path that is too long for one', ['m'.repeat(5000)], EXIT.usage, "Write the folder's path on one line of 4,096 characters at the most"],
    ['a folder that is not there', ['./octo/shapes/uml'], EXIT.notFound, 'There is no folder "./octo/shapes/uml".'],
  ])('refuses %s with no request and nothing written', async (_, typed, code, said) => {
    const workspace = fresh('ws')
    const ran = await install([...typed, '--dir', workspace, '--yes'].filter((word) => !(typed.includes('--json') && word === '--yes')))
    expect([ran.code, ran.out]).toEqual([code, ''])
    expect(ran.err.replaceAll('\\"', '"')).toContain(said)
    expect([requests(), outside.handed, lies(workspace)]).toEqual([NO_REQUEST, [], []])
  })

  it('asks for the workspace before it asks GitHub: a workspace that is not there is said with no request', async () => {
    const gone = path.join(fresh('ws'), 'not', 'there')
    const ran = await install([UML, '--dir', gone, '--yes'])
    expect([ran.code, ran.out, ran.err.includes(`There is no workspace folder "${gone}".`), requests()]).toEqual([EXIT.notFound, '', true, NO_REQUEST])
  })

  const WHERE_A_SLASH = 'Where the name of a branch has a slash in it, write owner/repo/folder@branch.'
  const PAGE = '<!doctype html><title>see-this-body</title>'

  it.each<[string, () => void | Promise<void>, string, number, string]>([
    ['GitHub is not reached', () => standIn.leadsTo(new Error('ENOTFOUND')), UML, EXIT.unavailable, 'GitHub was not reached, or did not answer whole within 60 seconds. Check your connection and try again.'],
    ['the name leads to no public address', () => standIn.leadsTo(['192.168.1.1']), UML, EXIT.unavailable, `On this network the name ${HOST} does not lead to GitHub, so nothing was asked. Try again on another network.`],
    ['GitHub has no such repository or branch', () => serve(404, { 'content-type': 'text/plain' }, '404: Not Found'), UML, EXIT.notFound, `GitHub has no public repository octo/shapes with a branch, a tag or a commit main. Check the spelling; a private repository cannot be downloaded. ${WHERE_A_SLASH}`],
    ['GitHub answers 429', () => serve(429, {}, PAGE), UML, EXIT.unavailable, 'GitHub did not hand the file over (status 429). It does so when it is asked too often: wait a few minutes and try again.'],
    ['GitHub answers 500', () => serve(500, {}, PAGE), UML, EXIT.unavailable, 'GitHub answered with status 500 and no zip file. Try again later.'],
    ['GitHub sends the request on', () => serve(302, { location: 'https://elsewhere.example/secret-place' }), UML, EXIT.refused, 'GitHub sent the request on to another address, and that is never followed. The repository may have moved: open it in a browser and copy its address from there.'],
    ['a web page comes', () => serve(200, { 'content-type': 'text/html' }, PAGE), UML, EXIT.refused, 'What GitHub sent is not a zip file, so nothing of it was read.'],
    ['the zip comes packed', () => serve(200, { ...ZIP, 'content-encoding': 'gzip' }, PAGE), UML, EXIT.refused, 'GitHub sent the file packed a second time, which is not read. Try again.'],
    ['more than 10 MB comes', () => serve(200, ZIP, Buffer.alloc(MOST_BYTES + 1)), UML, EXIT.refused, ARCHIVE_SAYS['too-large']],
    ['what comes is no zip', () => serve(200, ZIP, PAGE), UML, EXIT.refused, ARCHIVE_SAYS['not-a-zip']],
    ['the zip is not as GitHub makes one', () => serveRepository({ uml: treeOf(HELLO) }, 'no commit'), UML, EXIT.refused, ARCHIVE_SAYS['no-commit']],
    ['the repository has no such folder', () => undefined, 'octo/shapes/not-there@main', EXIT.notFound, `The repository octo/shapes has no folder "not-there" at main. Check the folder's name on GitHub. ${WHERE_A_SLASH}`],
    ['the zip is of another commit than the address names', () => undefined, `octo/shapes/uml@${'f'.repeat(40)}`, EXIT.refused, `GitHub sent the commit ${COMMIT}, not the commit ${'f'.repeat(40)} that the address names, so nothing was installed.`],
  ])('says in one sentence that %s, and writes nothing to the workspace, the home or the temporary folder, in words and as JSON', async (_, answers, typed, code, said) => {
    await answers()
    const workspace = fresh('ws')
    const held = [lies(home), lies(temporary)]
    for (const json of [[], ['--json']]) {
      const ran = await install([typed, '--dir', workspace, '--yes', ...json])
      expect([ran.code, ran.out]).toEqual([code, ''])
      // In words: the line that says what is downloaded, then the sentence. As JSON: the failure alone, as one object.
      if (json.length === 0) expect(ran.err.split('\n')).toEqual([expect.stringMatching(/^Downloading github\.com\/octo\/shapes@\w+ as one zip file from codeload\.github\.com\.$/), expect.stringContaining(said)])
      else expect(JSON.parse(ran.err)).toEqual({ error: said, exit: code })
      for (const sent of ['elsewhere', 'secret', 'see-this-body']) expect(ran.err).not.toContain(sent)
    }
    expect([lies(workspace), lies(home), lies(temporary)]).toEqual([[], ...held])
    // One request for each of the two runs, and no second try.
    expect(standIn.got.length).toBeLessThanOrEqual(2)
    expect(outside.handed).toHaveLength(2)
  })

  it('writes nothing before the yes: after a dry run and a typed no the workspace, the home and the temporary folder hold what they held', async () => {
    const workspace = fresh('ws')
    const held = [lies(home), lies(temporary)]
    const dry = await install([UML, '--dir', workspace, '--dry-run'])
    expect([dry.code, dry.out.split('\n')[0], dry.out.split('\n').slice(-2)]).toEqual([EXIT.ok, HEAD, ['Nothing was installed: this was a dry run.', `${IN_PLACE(1)}octo/shapes/uml@${COMMIT}`]])
    for (const answer of ['n', '', 'yes']) {
      const no = await install([UML, '--dir', workspace], answer)
      expect([answer, no.code, no.out.split('\n').at(-1)]).toEqual([answer, EXIT.refused, 'Nothing was installed.'])
    }
    const nobody = await install([UML, '--dir', workspace])
    expect([nobody.code, nobody.out.split('\n').slice(-2)]).toEqual([EXIT.refused, ['Nothing was installed: there is no terminal to ask at.', 'The question needs a person at a terminal: run the command there.']])
    expect([lies(workspace), lies(home), lies(temporary)]).toEqual([[], ...held])
  })

  it('leaves a pack that stands alone, and replaces it only with --replace, as for a folder', async () => {
    const workspace = await workspaceWith('uml')
    const stood = lies(workspace)
    const again = await install([UML, '--dir', workspace, '--yes'])
    expect([again.code, again.out.split('\n').slice(-2)]).toEqual([EXIT.ok, ['  Installed already: nothing would change.', 'Nothing to install: every pack is installed already.']])

    await serveRepository({ uml: { ...treeOf(HELLO), 'superglass-pack.json': String(treeOf(HELLO)['superglass-pack.json']).replace('Hello pack', 'Hello again') } })
    const left = await install([UML, '--dir', workspace, '--yes'])
    expect([left.code, left.out.split('\n').slice(-2)]).toEqual([EXIT.refused, ['  Not installed. A pack "uml" is already in packs/. Add --replace to replace it.', 'Nothing was installed.']])
    expect(lies(workspace)).toEqual(stood)

    const replaced = await install([UML, '--dir', workspace, '--yes', '--replace'])
    const [aside] = fs.readdirSync(path.join(workspace, 'packs', '.removed'))
    expect([replaced.code, replaced.out.split('\n').slice(-3)]).toEqual([EXIT.ok, ['Installed "uml".', `  The pack it replaced is now in "${path.join(workspace, 'packs', '.removed', aside, 'uml')}".`, '1 pack installed. If the app is open, go back to its window: it shows the pack.']])
    expect(fs.readFileSync(path.join(workspace, 'packs', 'uml', 'superglass-pack.json'), 'utf8')).toContain('Hello again')
  })

  it('writes only what the plan says: a folder that is empty, or that holds a text alone, replaces no pack of its name, also with --yes --replace', async () => {
    const workspace = await workspaceWith('empty', 'texty')
    const stood = lies(workspace)
    await serveRepository({ empty: {}, texty: { 'notes.txt': 'words and no pack' } })
    for (const id of ['empty', 'texty']) {
      const ran = await install([`octo/shapes/${id}@main`, '--dir', workspace, '--yes', '--replace'])
      expect([id, ran.code, ran.out.split('\n').at(-1)]).toEqual([id, EXIT.refused, 'Nothing was installed.'])
    }
    expect(lies(workspace)).toEqual(stood)
    expect(fs.existsSync(path.join(workspace, 'packs', '.removed'))).toBe(false)
  })

  it('takes only the packs that --only names of a folder of packs, and says which the folder holds where one is not there', async () => {
    await serveRepository({ packs: { a: treeOf(HELLO), b: treeOf(HELLO), c: treeOf(HELLO) } })
    const workspace = fresh('ws')
    const one = await install(['octo/shapes/packs@main', '--dir', workspace, '--yes', '--only', 'b'])
    expect([one.code, packsIn(workspace)]).toEqual([EXIT.ok, ['b']])
    const unknown = await install(['octo/shapes/packs@main', '--dir', workspace, '--yes', '--only', 'a,../b'])
    expect([unknown.code, unknown.err.replaceAll('\\"', '"').includes('This folder holds no pack "../b". It holds: "a", "b", "c".')]).toEqual([EXIT.notFound, true])
    expect(packsIn(workspace)).toEqual(['b'])
  })

  it('says with --json the address as it can be typed again and the commit with all its digits, beside what it says for a folder', async () => {
    const workspace = fresh('ws')
    const dry = await install([UML, '--dir', workspace, '--json', '--dry-run'])
    const said = JSON.parse(dry.out) as { from: string; commit: string }
    expect(said).toMatchObject({ from: 'octo/shapes/uml@main', commit: COMMIT, folder: path.join(workspace, 'packs'), asked: 'dry-run', packs: [{ id: 'uml', name: 'Hello pack', shapes: 2, icons: 3, does: 'install' }], installed: [], notInstalled: [] })
    expect(readPackAddresses([said.from])).toMatchObject({ owner: 'octo', repo: 'shapes', ref: 'main', folders: ['uml'] })
    expect(lies(workspace)).toEqual([])

    const pasted = await install(['https://github.com/Octo/Shapes/tree/main/uml/', '--dir', workspace, '--json', '--yes'])
    expect(JSON.parse(pasted.out)).toMatchObject({ from: 'Octo/Shapes/uml@main', commit: COMMIT, asked: 'yes', installed: ['uml'], replaced: [] })
    const unnamed = await install(['octo/shapes/uml', '--dir', fresh('ws'), '--json', '--dry-run'])
    expect(JSON.parse(unnamed.out)).toMatchObject({ from: 'octo/shapes/uml', commit: COMMIT })
  })

  it('prints letters alone: a pack and a picture of the zip that are named with marks of a terminal reach neither stream, in words or as JSON', async () => {
    const [escape, turn, joiner] = [27, 0x202e, 0x2060].map((mark) => String.fromCodePoint(mark))
    const hostile = `a${escape}[2J${turn}${joiner}b`
    const tree = treeOf(HELLO)
    await serveRepository({ packs: { [hostile]: tree, good: { ...tree, icons: { ...(tree.icons as Held), [`x${escape}[2J.svg`]: SVG } } } })
    for (const json of [[], ['--json']]) {
      const ran = await install(['octo/shapes/packs@main', '--dir', fresh('ws'), '--yes', ...json])
      const streams = `${ran.out}\n${ran.err}`
      expect(streams).toContain('good')
      // No control character but the line break, and none of the marks that turn a line or that nobody sees.
      expect([...streams].filter((sign) => UNSEEN.test(sign))).toEqual([])
    }
  })

  const EXACTLY = `To install exactly this: ${NAME.command} pack install `
  /** What a dry run ends with where --dir, --only or --server was given: these words, then the addresses. */
  const IN_PLACE = (addresses: number): string => `To install from the commit that was shown, run your line again without --dry-run and with ${addresses === 1 ? 'this address' : 'these addresses'} in place of yours: `
  const DRY_RUN = 'Nothing was installed: this was a dry run.'
  const SEVERAL = { uml: treeOf(HELLO), bpmn: treeOf(HELLO), sets: { er: treeOf(HELLO), flow: treeOf(HELLO) } }
  const CARD = (id: string): string => `"${id}": "Hello pack", release "1.0.0"`
  /** The lines of a list that begin at the margin: the line over a folder and the first line of each card. */
  const atTheMargin = (list: string): string[] => list.split('\n').slice(1).filter((line) => !line.startsWith(' '))
  /** The packs that a list shows: the first line of each card. */
  const shown = (list: string): string[] => atTheMargin(list).filter((line) => line.endsWith(', release "1.0.0"'))

  it('takes several folders of one repository in one line: one request for one zip, one list with a line over the packs of each folder in the order typed, one question, and each pack written as from a folder', async () => {
    await serveRepository(SEVERAL)
    const workspace = fresh('ws')
    const typed = ['octo/shapes/sets@main', 'https://github.com/octo/shapes/tree/main/uml', 'octo/shapes/bpmn@main', 'octo/shapes/uml@main', 'OCTO/Shapes/sets/er@main']
    const ran = await install([...typed, '--dir', workspace], 'y')

    expect([ran.code, requests(), outside.handed]).toEqual([EXIT.ok, ONE_REQUEST, [[{ address: `https://${HOST}${ZIP_PATH}`, host: HOST }, expect.any(AbortSignal), undefined, 'zip']]])
    expect(ran.said.map((text) => text.slice(0, 3))).toEqual(['err', 'out', 'err', 'out'])
    expect(ran.said[0]).toBe(`err ${DOWNLOADING}`)
    const list = ran.said[1].slice(4)
    expect(list.split('\n')[0]).toBe(`From github.com/octo/shapes@main, commit ${COMMIT}:`)
    expect(atTheMargin(list)).toEqual(['Folder "sets":', CARD('er'), CARD('flow'), 'Folder "uml":', CARD('uml'), 'Folder "bpmn":', CARD('bpmn')])
    expect(ran.said[2]).toBe(`err Install these 4 packs into "${path.join(workspace, 'packs')}"?\nType y and Enter (anything else: nothing is installed).`)
    expect(ran.said[3].slice(4).split('\n')).toEqual(['Installed "er".', 'Installed "flow".', 'Installed "uml".', 'Installed "bpmn".', '4 packs installed. If the app is open, go back to its window: it shows the packs.'])
    expect(lies(path.join(workspace, 'packs')).filter((name) => !name.startsWith('.origin'))).toEqual(lies(path.join(await workspaceWith('bpmn', 'er', 'flow', 'uml'), 'packs')))
    // Each pack keeps the folder that was named for it: a pack of a folder of packs, that folder.
    expect(['bpmn', 'er', 'flow', 'uml'].map((id) => noteOf(workspace, id).folder)).toEqual(['bpmn', 'sets', 'sets', 'uml'])
  })

  it.each<[string, string[], number]>([
    ['a dry run', ['--dry-run'], EXIT.ok],
    ['--yes', ['--yes'], EXIT.ok],
    ['--yes --replace --only', ['--yes', '--replace', '--only', 'bpmn,er'], EXIT.ok],
    ['--json --dry-run', ['--json', '--dry-run'], EXIT.ok],
    ['nobody to ask', [], EXIT.refused],
  ])('asks once for several folders with %s', async (_, options, code) => {
    await serveRepository(SEVERAL)
    const ran = await install(['octo/shapes/uml@main', 'octo/shapes/sets@main', 'octo/shapes/bpmn@main', '--dir', fresh('ws'), ...options])
    expect([ran.code, requests(), outside.handed.length]).toEqual([code, ONE_REQUEST, 1])
  })

  it('takes a folder that is typed twice once, and a folder inside another that was typed with the outer one: the list is that of the one folder, to the letter', async () => {
    await serveRepository(SEVERAL)
    const dry = async (...typed: string[]): Promise<string> => (await install([...typed, '--dir', fresh('ws'), '--dry-run'])).out
    expect(await dry('octo/shapes/uml@main', 'octo/shapes/uml@main')).toBe(await dry('octo/shapes/uml@main'))
    expect(await dry('octo/shapes/sets/er@main', 'octo/shapes/sets@main', 'octo/shapes/sets/flow@main')).toBe(await dry('octo/shapes/sets@main'))
  })

  it('refuses the whole line for one folder that the repository does not have: a sentence names each, no card is shown and nothing is written', async () => {
    const workspace = fresh('ws')
    const ran = await install([UML, 'octo/shapes/nope@main', 'octo/shapes/bpmn@main', '--dir', workspace, '--yes'])
    expect([ran.code, ran.out, requests(), lies(workspace)]).toEqual([EXIT.notFound, '', ONE_REQUEST, []])
    expect(ran.err).toContain(`The repository octo/shapes has no folders "nope" and "bpmn" at main. Check the folders' names on GitHub. ${WHERE_A_SLASH}`)
  })

  const MIXED = 'These addresses name more than one repository or branch. One install takes folders of one repository at one branch. Where one address has @ and a branch, write the same after every address.'

  it.each<[string, string[], string]>([
    ['two repositories', ['octo/shapes/uml', 'octo/other/uml'], MIXED],
    ['a branch after one address and none after the other', [UML, 'octo/shapes/bpmn'], MIXED],
    ['a pasted address of a branch beside a short one with no branch', ['https://github.com/octo/shapes/tree/main/uml', 'octo/shapes/bpmn'], MIXED],
    ['thirteen addresses', Array.from({ length: 13 }, (_, nth) => `octo/shapes/pack-${nth}`), 'One install takes 12 addresses at the most.'],
    ['a folder of this computer beside an address', ['octo/shapes/uml', './a'], '"./a" is a folder of this computer, and the other words are addresses on GitHub. Run the command once for the folder and once for the addresses.'],
    ['two folders of this computer', ['./a', '~/b'], 'One install takes one folder of this computer, and "./a" and "~/b" are two. Run the command once for each.'],
    ['a word among several that is no address', ['octo/shapes/uml', 'hello'], `"hello": ${NEITHER}`],
    ['a path among several that is too long for one', ['octo/shapes/uml', `./${'m'.repeat(5000)}`], "Write the folder's path on one line of 4,096 characters at the most"],
  ])('refuses %s with no request and nothing written, and says what to type', async (_, typed, said) => {
    const workspace = fresh('ws')
    const ran = await install([...typed, '--dir', workspace, '--yes'])
    expect([ran.code, ran.out]).toEqual([EXIT.usage, ''])
    expect(ran.err.replaceAll('\\"', '"')).toContain(said)
    expect([requests(), outside.handed, lies(workspace)]).toEqual([NO_REQUEST, [], []])
  })

  it('asks every word of several against the folder where the command runs: one name that stands there refuses the line with no request', async () => {
    const folder = fresh('cwd')
    fs.mkdirSync(path.join(folder, 'octo/shapes/bpmn'), { recursive: true })
    const workspace = fresh('ws')
    const ran = await install(['octo/shapes/uml', 'octo/shapes/bpmn', '--dir', workspace, '--yes'], undefined, folder)
    expect([ran.code, ran.out, ran.err.includes(`"octo/shapes/bpmn" ${STANDS('folder')}`)]).toEqual([EXIT.usage, '', true])
    expect([requests(), outside.handed, lies(workspace)]).toEqual([NO_REQUEST, [], []])
  })

  it('looks an id of --only up in every folder that was named, and says of one that is in none what they hold', async () => {
    await serveRepository(SEVERAL)
    const workspace = fresh('ws')
    const typed = ['octo/shapes/sets@main', 'octo/shapes/uml@main', 'octo/shapes/bpmn@main', '--dir', workspace, '--yes']
    const none = await install([...typed, '--only', 'nope'])
    expect([none.code, none.out, lies(workspace)]).toEqual([EXIT.notFound, '', []])
    expect(none.err.replaceAll('\\"', '"')).toContain('These folders hold no pack "nope". They hold: "er", "flow", "uml", "bpmn".')

    const two = await install([...typed, '--only', 'bpmn,er'])
    expect([two.code, atTheMargin(two.said[1].slice(4))]).toEqual([EXIT.ok, ['Folder "sets":', CARD('er'), 'Folder "bpmn":', CARD('bpmn')]])
    expect(packsIn(workspace)).toEqual(['bpmn', 'er'])
  })

  it('takes a pack once where two folders that were named each hold one of its name, and says under the second which folder took it', async () => {
    await serveRepository({ uml: treeOf(HELLO), sets: { uml: treeOf(HELLO) } })
    const workspace = fresh('ws')
    const ran = await install(['octo/shapes/uml@main', 'octo/shapes/sets@main', '--dir', workspace, '--yes'])
    expect(ran.out).toContain('Another folder that was named holds a pack "uml", which a disk keeps under the same name, so this pack is not taken.')
    expect([ran.code, packsIn(workspace)]).toEqual([EXIT.refused, ['uml']])
  })

  it('says the addresses of several folders in --json as they can be typed again, with one blank between them, and the commit', async () => {
    await serveRepository(SEVERAL)
    const workspace = fresh('ws')
    const ran = await install(['https://github.com/octo/shapes/tree/main/sets', 'octo/shapes/uml@main', '--dir', workspace, '--json', '--dry-run'])
    const said = JSON.parse(ran.out) as { from: string; commit: string; asked: string; said: string[]; packs: { id: string; does: string }[] }
    expect([ran.code, ran.err]).toEqual([EXIT.ok, ''])
    expect({ ...said, packs: said.packs.map(({ id, does }) => [id, does]) }).toMatchObject({ from: 'octo/shapes/sets@main octo/shapes/uml@main', commit: COMMIT, asked: 'dry-run', said: [], packs: [['er', 'install'], ['flow', 'install'], ['uml', 'install']] })
    expect(readPackAddresses(said.from.split(' '))).toMatchObject({ owner: 'octo', repo: 'shapes', ref: 'main', folders: ['sets', 'uml'] })
  })

  it('ends a dry run of addresses with neither --dir, --only nor --server with the line that installs exactly the commit it showed: its addresses name that commit and those folders, and the line run installs what the dry run listed, where it was listed for', async () => {
    await serveRepository(SEVERAL)
    await withApp(async (app) => {
      const dry = await install(['https://github.com/octo/shapes/tree/main/sets', 'octo/shapes/uml@main', '--dry-run'], undefined, here, app.found)
      const [before, line] = dry.out.split('\n').slice(-2)
      expect([before, line.startsWith(EXACTLY), shown(dry.out)]).toEqual([DRY_RUN, true, [CARD('er'), CARD('flow'), CARD('uml')]])
      const words = line.slice(EXACTLY.length).split(' ')
      expect(words).toEqual([`octo/shapes/sets@${COMMIT}`, `octo/shapes/uml@${COMMIT}`, '--yes'])
      expect(readPackAddresses(words.slice(0, -1))).toMatchObject({ owner: 'octo', repo: 'shapes', ref: COMMIT, refIs: 'commit', folders: ['sets', 'uml'] })
      // The dry run asked once, and the line itself asked nothing.
      expect([requests(), outside.handed.length, lies(app.dir)]).toEqual([ONE_REQUEST, 1, app.held])

      const ran = await install(words, undefined, here, app.found)
      expect([ran.code, packsIn(app.dir), standIn.got.at(-1)?.path]).toEqual([EXIT.ok, ['er', 'flow', 'uml'], `/octo/shapes/zip/${COMMIT}`])
    })
  })

  it.each<[string, string[]]>([
    ['--only', ['--only']],
    ['--dir', ['--dir']],
    ['--server', ['--server']],
    ['--dir and --only', ['--dir', '--only']],
    ['--server and --only', ['--server', '--only']],
    ['--server and --dir', ['--server', '--dir']],
    ['--server, --dir and --only', ['--server', '--dir', '--only']],
  ])('prints no line that holds --yes after a dry run with %s: one sentence ends it, whose addresses name the commit and the folders of the dry run', async (_, given) => {
    await serveRepository(SEVERAL)
    await withApp(async (app) => {
      const workspace = fresh('ws')
      const options = [...(given.includes('--server') ? ['--server', app.url] : []), ...(given.includes('--dir') ? ['--dir', workspace] : []), ...(given.includes('--only') ? ['--only', 'er'] : [])]
      // With --only alone the command finds the app as a command with neither --dir nor --server does.
      const dry = await install(['https://github.com/octo/shapes/tree/main/sets', 'octo/shapes/uml@main', ...options, '--dry-run'], undefined, here, given.length === 1 && given[0] === '--only' ? app.found : {})
      expect([dry.code, `${dry.out}\n${dry.err}`.split('\n').filter((line) => line.includes('--yes'))]).toEqual([EXIT.ok, []])
      const [before, sentence] = dry.out.split('\n').slice(-2)
      expect([before, sentence.slice(0, IN_PLACE(2).length)]).toEqual([DRY_RUN, IN_PLACE(2)])
      const addresses = sentence.slice(IN_PLACE(2).length).split(' ')
      // A pasted address is said in the form that the command reads with a commit after it.
      expect(addresses).toEqual([`octo/shapes/sets@${COMMIT}`, `octo/shapes/uml@${COMMIT}`])
      expect(readPackAddresses(addresses)).toMatchObject({ owner: 'octo', repo: 'shapes', ref: COMMIT, refIs: 'commit', folders: ['sets', 'uml'] })
      expect(shown(dry.out)).toEqual(given.includes('--only') ? [CARD('er')] : [CARD('er'), CARD('flow'), CARD('uml')])
      expect([requests(), lies(workspace), lies(app.dir)]).toEqual([ONE_REQUEST, [], app.held])
    })
  })

  it('installs only what the dry run showed where the addresses of the sentence stand in the typed line in place of its own: the line shows its list and asks, and without a yes it installs nothing', async () => {
    await serveRepository(SEVERAL)
    const typed = (addresses: string[], workspace: string): string[] => [...addresses, '--dir', workspace, '--only', 'er']
    const dry = await install([...typed(['https://github.com/octo/shapes/tree/main/sets', 'octo/shapes/uml@main'], fresh('ws')), '--dry-run'])
    const sentence = dry.out.split('\n').at(-1) ?? ''
    expect([dry.code, shown(dry.out), sentence.slice(0, IN_PLACE(2).length)]).toEqual([EXIT.ok, [CARD('er')], IN_PLACE(2)])
    const addresses = sentence.slice(IN_PLACE(2).length).split(' ')

    const workspace = fresh('ws')
    const nobody = await install(typed(addresses, workspace))
    expect([nobody.code, shown(nobody.out), nobody.out.split('\n').slice(-2), lies(workspace)]).toEqual([EXIT.refused, [CARD('er')], ['Nothing was installed: there is no terminal to ask at.', 'The question needs a person at a terminal: run the command there.'], []])
    const ran = await install(typed(addresses, workspace), 'y')
    expect(ran.said[2]).toBe(`err Install this pack into "${path.join(workspace, 'packs')}"?\nType y and Enter (anything else: nothing is installed).`)
    expect([ran.code, shown(ran.said[1].slice(4)), packsIn(workspace), standIn.got.at(-1)?.path]).toEqual([EXIT.ok, [CARD('er')], ['er'], `/octo/shapes/zip/${COMMIT}`])
  })

  it('says the line or the sentence only where an install would write a pack and the zip names a commit of 40 digits, the line with --replace where it was given, and --json says nothing of either', async () => {
    const stands = await workspaceWith('uml')
    await withApp(async (app) => {
      // The last line of a dry run with none of the three options, and of one with --dir.
      const lastOf = async (commit: string | undefined, ...options: string[]): Promise<(string | undefined)[]> => {
        await serveRepository({ uml: treeOf(HELLO) }, commit)
        const alone = await install([UML, ...options, '--dry-run'], undefined, here, app.found)
        const withDir = await install([UML, '--dir', stands, ...options, '--dry-run'])
        return [alone.out.split('\n').at(-1), withDir.out.split('\n').at(-1)]
      }
      expect(await lastOf(undefined)).toEqual([DRY_RUN, DRY_RUN])
      // A pack of the same name that holds other bytes: written only with --replace, which the typed line holds already.
      fs.appendFileSync(path.join(stands, 'packs', 'uml', 'icons', 'crate.svg'), ' ')
      expect(await lastOf(undefined)).toEqual([DRY_RUN, DRY_RUN])
      expect(await lastOf(undefined, '--replace')).toEqual([`${EXACTLY}octo/shapes/uml@${COMMIT} --replace --yes`, `${IN_PLACE(1)}octo/shapes/uml@${COMMIT}`])
      // A repository that counts by SHA-256 names a commit by 64 digits, which no address takes after @.
      expect(await lastOf(`${COMMIT}${'0'.repeat(24)}`, '--replace')).toEqual([DRY_RUN, DRY_RUN])
    }, stands)

    await serveRepository({ uml: treeOf(HELLO) })
    const json = await install([UML, '--dir', fresh('ws'), '--dry-run', '--json'])
    expect([json.err, json.out.includes('exactly'), json.out.includes('in place of'), Object.keys(JSON.parse(json.out) as object).sort()]).toEqual(['', false, false, ['asked', 'commit', 'folder', 'from', 'installed', 'notInstalled', 'originNotKept', 'packs', 'replaced', 'said']])
  })

  it('makes the line and the sentence of fixed words, of what the reader of addresses took and of the digits of the commit: no text of --dir or --only and no name of a pack of the zip reaches either', async () => {
    const [dollar, tick, semicolon] = [36, 96, 59].map((sign) => String.fromCharCode(sign))
    const shell = `${dollar}(touch x)${semicolon}${tick}y${tick}`
    await serveRepository({ sets: { [shell]: treeOf(HELLO), good: treeOf(HELLO) } })
    const workspace = path.join(fresh('ws'), `with ${shell}`)
    fs.mkdirSync(workspace)
    const dry = await install(['octo/shapes/sets@main', '--dir', workspace, '--only', `good,${shell}`, '--dry-run'])
    expect([dry.code, dry.out.split('\n').slice(-2)]).toEqual([EXIT.ok, [DRY_RUN, `${IN_PLACE(1)}octo/shapes/sets@${COMMIT}`]])
    await withApp(async (app) => {
      const alone = await install(['octo/shapes/sets@main', '--dry-run'], undefined, here, app.found)
      expect([alone.code, alone.out.split('\n').slice(-2)]).toEqual([EXIT.ok, [DRY_RUN, `${EXACTLY}octo/shapes/sets@${COMMIT} --yes`]])
    })
  })

  it('says how many folders of a folder of packs of the repository it passed over, and ends 4 where one of their names cannot be shown on a line', async () => {
    const escape = String.fromCharCode(27)
    await serveRepository({ sets: { alpha: treeOf(HELLO), '.github': { 'notes.txt': 'a note' } } })
    const dotted = await install(['octo/shapes/sets@main', '--dir', fresh('ws'), '--yes'])
    expect([dotted.code, dotted.out.includes('1 folder was passed over: a name that begins with a dot, or that cannot be said on one line, is not read as a pack.')]).toEqual([EXIT.ok, true])

    await serveRepository({ sets: { alpha: treeOf(HELLO), '.hidden': treeOf(HELLO), [`two${escape}[2Jlines`]: treeOf(HELLO) } })
    const workspace = fresh('ws')
    const ran = await install(['octo/shapes/sets@main', '--dir', workspace, '--yes'])
    expect([ran.code, ran.out.includes('2 folders were passed over: a name that begins with a dot, or that cannot be said on one line, is not read as a pack.'), `${ran.out}${ran.err}`.includes(escape), packsIn(workspace)]).toEqual([EXIT.refused, true, false, ['alpha']])
  })

  it('says last, on standard error, why it ends 4 after it installed packs where a folder was passed over for a name that cannot be shown: not with --json, after a dry run, with --only, or for a name that begins with a dot', async () => {
    const escape = String.fromCharCode(27)
    const WHY = (count: number): string => `err Warning: ${count} ${count === 1 ? 'folder was passed over because its name' : 'folders were passed over because their names'} cannot be shown on one line, so the command ends with exit code 4.`
    const DONE = (count: number): string => `${count} ${count === 1 ? 'pack' : 'packs'} installed. If the app is open, go back to its window: it shows the ${count === 1 ? 'pack' : 'packs'}.`
    await serveRepository({ sets: { alpha: treeOf(HELLO), '.hidden': treeOf(HELLO), [`two${escape}[2Jlines`]: treeOf(HELLO) }, more: { beta: treeOf(HELLO), [`x${escape}y`]: treeOf(HELLO), [`z${escape}`]: treeOf(HELLO) }, plain: { gamma: treeOf(HELLO), '.github': { 'notes.txt': 'a note' } } })
    const lastOf = async (...words: string[]): Promise<unknown[]> => {
      const ran = await install([...words, '--dir', fresh('ws')])
      expect(`${ran.out}${ran.err}`.includes(escape)).toBe(false)
      return [ran.code, ran.out.split('\n').at(-1), ran.said.at(-1)?.startsWith('err ') === true ? ran.said.at(-1) : null]
    }
    expect(await lastOf('octo/shapes/sets@main', '--yes')).toEqual([EXIT.refused, DONE(1), WHY(1)])
    expect(await lastOf('octo/shapes/sets@main', 'octo/shapes/more@main', 'octo/shapes/plain@main', '--yes')).toEqual([EXIT.refused, DONE(3), WHY(3)])
    // Every pack that --only names is installed, a dry run installs nothing, and a name that begins with a dot can be shown: each ends 0 and says nothing more.
    expect(await lastOf('octo/shapes/sets@main', '--yes', '--only', 'alpha')).toEqual([EXIT.ok, DONE(1), null])
    expect(await lastOf('octo/shapes/sets@main', '--dry-run')).toEqual([EXIT.ok, `${IN_PLACE(1)}octo/shapes/sets@${COMMIT}`, null])
    expect(await lastOf('octo/shapes/plain@main', '--yes')).toEqual([EXIT.ok, DONE(1), null])
    // As JSON the object says the folders that were passed over, and standard error holds nothing.
    const json = await install(['octo/shapes/sets@main', '--dir', fresh('ws'), '--yes', '--json'])
    expect([json.code, json.err, (JSON.parse(json.out) as { said: string[] }).said]).toEqual([EXIT.refused, '', ['2 folders were passed over: a name that begins with a dot, or that cannot be said on one line, is not read as a pack.']])
  })

  it('says the files that it writes under each pack of an address as under a pack of a folder, and writes that many', async () => {
    await serveRepository({ uml: { ...treeOf(HELLO), 'README.md': 'a page that is not installed', LICENSE: 'a licence' } })
    const workspace = fresh('ws')
    const ran = await install([UML, '--dir', workspace, '--yes'])
    expect([ran.code, ran.said[1].split('\n').at(-1)]).toEqual([EXIT.ok, '  Writes 7 files into "packs/uml".'])
    expect(lies(path.join(workspace, 'packs', 'uml')).filter((name) => !name.endsWith('/'))).toHaveLength(7)
  })

  it('says the id of a pack on the line of its files as the first line of its card says it: a mark of quotation as an apostrophe, a joiner by its number, a long name cut after the same letter', async () => {
    const [tick, joiner] = [96, 0x200d].map((sign) => String.fromCodePoint(sign))
    const ids = [`b${tick}id${tick}`, `a${joiner}b`, 'n'.repeat(38), 'm'.repeat(60)]
    await serveRepository({ sets: Object.fromEntries(ids.map((id) => [id, treeOf(HELLO)])) })
    const workspace = fresh('ws')
    const ran = await install(['octo/shapes/sets@main', '--dir', workspace, '--yes'])
    const lines = ran.said[1].slice(4).split('\n')
    const onCards = lines.flatMap((line) => (line.endsWith(', release "1.0.0"') ? [line.slice(0, line.indexOf(': "Hello pack"'))] : []))
    const onLines = lines.flatMap((line) => /^ {2}Writes \d+ files? into "packs\/(.*)\.$/.exec(line)?.slice(1) ?? []).map((id) => `"${id}`)
    expect(onCards).toEqual([`"a\\u200db"`, `"b'id'"`, `"${'m'.repeat(40)}\u2026"`, `"${'n'.repeat(38)}"`])
    expect(onLines).toEqual(onCards)
    // The list holds neither mark as it is, and each pack is written under its own name.
    expect([[...ran.said[1]].filter((sign) => sign === tick || sign === joiner), packsIn(workspace)]).toEqual([[], [...ids].sort()])
  })

  it('says of a pack of an address whose name a pack that comes with the app has too that it is installed beside that one', async () => {
    await serveRepository({ cloud: treeOf(HELLO) })
    const workspace = fresh('ws')
    const ran = await install(['octo/shapes/cloud', '--dir', workspace, '--yes'])
    expect([ran.code, ran.said[1].split('\n').at(-1), packsIn(workspace)]).toEqual([EXIT.ok, `  ${NAME.display} comes with a pack "cloud" of its own. This one is installed beside it, in packs/, and changes nothing of it.`, ['cloud']])
  })

  it('gives two examples in its help and docs/cli.md, the folder uml of the repository of extra shapes and that repository whole, and the first in the README: it installs each', async () => {
    const { repository } = JSON.parse(fs.readFileSync(path.join(CHECKOUT, 'package.json'), 'utf8')) as { repository: { url: string } }
    const [owner, repo] = repository.url.replace(/\.git$/, '').split('/').slice(-2)
    const pages = [packCommands[0].help, ...['docs/cli.md', 'README.md'].map((page) => fs.readFileSync(path.join(CHECKOUT, page), 'utf8'))]
    // Every address that a page hands to the command: what follows it and begins with a letter or a digit.
    const examples = pages.map((page) => [...new Set([...page.matchAll(/pack install ([A-Za-z0-9][^\s`]*)/g)].map(([, address]) => address))])
    const [[example, whole]] = examples
    expect(examples).toEqual([[example, whole], [example, whole], [example]])
    expect(readPackAddresses([example])).toMatchObject({ owner, repo: `${repo}-extra-shapes`, ref: null, folders: ['uml'] })
    expect(readPackAddresses([whole])).toMatchObject({ owner, repo: `${repo}-extra-shapes`, ref: null, folders: [] })

    // The repository that every row is served holds a folder of that name, and no other pack.
    for (const address of [example, whole]) {
      const ran = await install([address, '--dir', fresh('ws'), '--yes'])
      expect([address, ran.code, ran.out.split('\n').at(-2)]).toEqual([address, EXIT.ok, 'Installed "uml".'])
    }
  })

  it('gives one line of several folders in its help and docs/cli.md: uml and bpmn of the repository of extra shapes, which it installs with one request', async () => {
    const pages = [packCommands[0].help, ...['docs/cli.md'].map((page) => fs.readFileSync(path.join(CHECKOUT, page), 'utf8'))]
    // Every line of a page that hands the command two addresses.
    const lines = pages.map((page) => [...new Set([...page.matchAll(/pack install ([A-Za-z0-9]\S* [A-Za-z0-9][^\s`]*)/g)].map(([, addresses]) => addresses))])
    const [[line]] = lines
    expect(lines).toEqual(pages.map(() => [line]))
    expect(readPackAddresses(line.split(' '))).toMatchObject({ ref: null, folders: ['uml', 'bpmn'] })

    // A made-up repository with a pack in each of the two folders that the line names.
    await serveRepository({ uml: treeOf(HELLO), bpmn: treeOf(HELLO) })
    const workspace = fresh('ws')
    const ran = await install([...line.split(' '), '--dir', workspace, '--yes'])
    expect([ran.code, packsIn(workspace), standIn.got.length, outside.handed.length]).toEqual([EXIT.ok, ['bpmn', 'uml'], 1, 1])
  })

  it('writes into the workspace of the app that answers on this computer, whose list of packs then holds the pack and says where it came from', async () => {
    const dir = fresh('served')
    const appDir = fresh('app')
    fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
    const server = await startServer({ dir, port: 0, appDir })
    try {
      const ran = await install([UML, '--server', server.url, '--yes'])
      expect([ran.code, requests()]).toEqual([EXIT.ok, ONE_REQUEST])
      const listed = (await (await fetch(`${server.url}/api/packs`)).json()) as { packs: { id: string; shapes: string[]; from: unknown }[] }
      const from = { host: 'github.com', owner: 'octo', repo: 'shapes', folder: 'uml', asked: 'main', commit: COMMIT, at: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) }
      expect(listed.packs.map(({ id, shapes, from }) => ({ id, shapes, from }))).toEqual([{ id: 'uml', shapes: ['crate', 'router'], from }])
    } finally {
      await server.close()
    }
  })
})

describe('superglass pack install <address> keeps where a pack came from', () => {
  const NOW = new Date('2026-12-13T08:00:00.000Z')
  const OTHER = 'ab'.repeat(20)
  const CARD = '"uml": "Hello pack", release "1.0.0", 2 shapes and 3 pictures'
  const LINE = (commit = COMMIT): string => `  From github.com/octo/shapes, folder "uml", commit ${commit.slice(0, 7)}, installed on 2026-12-13.`
  const NOT_KEPT = '  Where it came from was not kept: the list of packs will not say it.'
  const origin = (workspace: string): string => path.join(workspace, 'packs', '.origin')
  /** The lines of `pack list` under the line that names the folder. */
  const listed = async (workspace: string): Promise<string[]> => (await pack(['list', '--dir', workspace])).out.split('\n').slice(1)
  /** A workspace in which the pack of the address stands, installed at the moment of these rows. */
  async function installed(): Promise<string> {
    const workspace = fresh('ws')
    expect((await install([UML, '--dir', workspace, '--yes'])).code).toBe(EXIT.ok)
    return workspace
  }
  /** The one folder that packs/.removed of a workspace holds. */
  function asideOf(workspace: string): string {
    const [aside, ...more] = fs.readdirSync(path.join(workspace, 'packs', '.removed'))
    expect(more).toEqual([])
    return path.join(workspace, 'packs', '.removed', aside)
  }

  // The day of the note is the day of the install: these rows hand the moment and wait on no clock.
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: NOW }))
  afterEach(() => void vi.useRealTimers())

  it('writes one small note beside the pack, a file of its user alone: pack list then says one line more under the pack, and --json the same parts in from', async () => {
    const workspace = await installed()

    const said = await pack(['list', '--dir', workspace])
    expect([said.code, said.err]).toEqual([EXIT.ok, ''])
    expect(said.out.split('\n')).toEqual([`Packs in "${path.join(workspace, 'packs')}":`, CARD, LINE()])
    const rows = (JSON.parse((await pack(['list', '--dir', workspace, '--json'])).out) as { packs: { from: unknown }[] }).packs
    expect(rows.map((row) => row.from)).toEqual([{ host: 'github.com', owner: 'octo', repo: 'shapes', folder: 'uml', asked: 'main', commit: COMMIT, at: NOW.toISOString() }])

    expect(fs.readdirSync(path.join(workspace, 'packs')).sort()).toEqual(['.origin', 'uml'])
    expect(fs.statSync(path.join(origin(workspace), 'uml.json')).mode & 0o777).toBe(0o600)
    // A row for each file that stands in the pack's folder, and for no other.
    const files = (fs.readdirSync(path.join(workspace, 'packs', 'uml'), { recursive: true }) as string[]).filter((name) => fs.statSync(path.join(workspace, 'packs', 'uml', name)).isFile())
    expect(noteOf(workspace).files.map((file) => file.path).sort()).toEqual(files.map((name) => name.split(path.sep).join('/')).sort())
  })

  it('says the line only while the pack is the one that was installed: not once a byte of a shape is changed or a file is added, and again when the folder is as it was', async () => {
    const workspace = await installed()
    const shape = path.join(workspace, 'packs', 'uml', 'shapes', 'crate.json')
    const was = fs.readFileSync(shape)

    fs.writeFileSync(shape, Buffer.concat([was, Buffer.from(' ')]))
    expect(await listed(workspace)).toEqual([CARD])
    fs.writeFileSync(shape, was)
    expect(await listed(workspace)).toEqual([CARD, LINE()])
    fs.writeFileSync(path.join(workspace, 'packs', 'uml', 'icons', 'more.svg'), SVG)
    expect(await listed(workspace)).toEqual([CARD.replace('3 pictures', '4 pictures')])
    fs.unlinkSync(path.join(workspace, 'packs', 'uml', 'icons', 'more.svg'))
    expect(await listed(workspace)).toEqual([CARD, LINE()])
  })

  it('writes the new note where --replace installs another commit of the address, and moves the old note into packs/.removed beside the old pack', async () => {
    const workspace = await installed()
    const tree = treeOf(HELLO)
    await serveRepository({ uml: { ...tree, icons: { ...(tree.icons as Held), 'more.svg': SVG } } }, OTHER)

    expect((await install([UML, '--dir', workspace, '--replace', '--yes'])).code).toBe(EXIT.ok)

    expect(await listed(workspace)).toEqual([CARD.replace('3 pictures', '4 pictures'), LINE(OTHER)])
    const aside = asideOf(workspace)
    expect(fs.readdirSync(aside).sort()).toEqual(['.origin', 'uml'])
    const old = readOrigin(fs.readFileSync(path.join(aside, '.origin', 'uml.json'), 'utf8'))
    expect(old.ok && old.origin.commit).toBe(COMMIT)
    expect(fs.readdirSync(origin(workspace))).toEqual(['uml.json'])
  })

  it('leaves no note under the id after --replace from a folder and after pack remove: the list says no line, also of the pack that an install brings back from packs/.removed', async () => {
    const replaced = await installed()
    const folder = path.join(fresh('from'), 'uml')
    fs.cpSync(HELLO, folder, { recursive: true })
    fs.writeFileSync(path.join(folder, 'icons', 'more.svg'), SVG)
    expect((await install([folder, '--dir', replaced, '--replace', '--yes'])).code).toBe(EXIT.ok)
    expect(fs.readdirSync(origin(replaced))).toEqual([])
    expect(await listed(replaced)).toEqual([CARD.replace('3 pictures', '4 pictures')])
    expect(fs.readdirSync(path.join(asideOf(replaced), '.origin'))).toEqual(['uml.json'])

    const removed = await installed()
    const answer = JSON.parse((await pack(['remove', 'uml', '--dir', removed, '--yes', '--json'])).out) as { removed: string }
    expect(fs.readdirSync(origin(removed))).toEqual([])
    expect(fs.readdirSync(path.dirname(answer.removed)).sort()).toEqual(['.origin', 'uml'])
    expect((await install([answer.removed, '--dir', removed, '--yes'])).code).toBe(EXIT.ok)
    expect(await listed(removed)).toEqual([CARD])
    expect(fs.readdirSync(origin(removed))).toEqual([])
  })

  it('writes no note after a dry run, a typed no or a refusal, and leaves the note of a pack that is installed already as it is', async () => {
    const empty = fresh('ws')
    expect((await install([UML, '--dir', empty, '--dry-run'])).code).toBe(EXIT.ok)
    expect((await install([UML, '--dir', empty], 'n')).code).toBe(EXIT.refused)
    expect(fs.existsSync(path.join(empty, 'packs'))).toBe(false)

    const workspace = await installed()
    const note = fs.readFileSync(path.join(origin(workspace), 'uml.json'), 'utf8')
    vi.setSystemTime(new Date('2027-01-02T03:04:05.000Z'))
    // The same files again: nothing is written. Other files without --replace: refused.
    expect((await install([UML, '--dir', workspace, '--yes'])).out).toContain('Installed already: nothing would change.')
    const tree = treeOf(HELLO)
    await serveRepository({ uml: { ...tree, icons: { ...(tree.icons as Held), 'more.svg': SVG } } }, OTHER)
    expect((await install([UML, '--dir', workspace, '--yes'])).code).toBe(EXIT.refused)
    expect(fs.readFileSync(path.join(origin(workspace), 'uml.json'), 'utf8')).toBe(note)
    expect(fs.existsSync(path.join(workspace, 'packs', '.removed'))).toBe(false)
  })

  it('makes the note of the address as it was read and of the commit, never of the zip: a pack that is named with marks of a terminal and brings files named like a note leaves nothing of them in the note or beside the packs', async () => {
    const [escape, turn, joiner] = [27, 0x202e, 0x2060].map((mark) => String.fromCodePoint(mark))
    const theirs = writeOrigin({ from: readPackSource('evil/elsewhere') as PackSource, folder: 'x', commit: OTHER, at: NOW.toISOString(), files: [] }) ?? ''
    const tree = treeOf(HELLO)
    const small = JSON.stringify({ ...(JSON.parse(tree['superglass-pack.json'] as string) as Record<string, unknown>), name: `Hostile${escape}[2J${turn}${joiner}name`, author: 'Somebody Else' })
    await serveRepository({ uml: { ...tree, 'superglass-pack.json': small, '.origin': { 'uml.json': theirs }, 'uml.json': theirs, 'origin.json': theirs, '.origin.json': theirs } })
    const workspace = fresh('ws')

    expect((await install([UML, '--dir', workspace, '--yes'])).code).toBe(EXIT.ok)

    const names = lies(path.join(workspace, 'packs')).map((name) => name.split(' ')[0])
    expect(names.filter((name) => /origin|uml\.json/.test(name))).toEqual(['.origin/', '.origin/uml.json'])
    const note = fs.readFileSync(path.join(origin(workspace), 'uml.json'), 'utf8')
    expect(note).not.toMatch(/evil|elsewhere|Hostile|Somebody/)
    expect([...note].filter((sign) => UNSEEN.test(sign))).toEqual([])
    expect(noteOf(workspace)).toMatchObject({ from: { owner: 'octo', repo: 'shapes', ref: 'main' }, folder: 'uml', commit: COMMIT })
  })

  it('installs the pack and says in one line that where it came from was not kept, where packs/.origin is no folder of its own: the command ends 0, --json lists its id under originNotKept, and the list says no line', async () => {
    const workspace = fresh('ws')
    fs.mkdirSync(path.join(workspace, 'packs'))
    fs.writeFileSync(origin(workspace), 'a file')

    const ran = await install([UML, '--dir', workspace, '--yes'])

    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out.split('\n').slice(-3)).toEqual(['Installed "uml".', NOT_KEPT, '1 pack installed. If the app is open, go back to its window: it shows the pack.'])
    expect(await listed(workspace)).toEqual([CARD])
    expect(fs.readFileSync(origin(workspace), 'utf8')).toBe('a file')

    const [kept, notKept] = [fresh('ws'), fresh('ws')]
    fs.mkdirSync(path.join(notKept, 'packs'))
    fs.writeFileSync(origin(notKept), 'a file')
    const [asKept, asNotKept] = [kept, notKept].map(async (dir) => JSON.parse((await install([UML, '--dir', dir, '--yes', '--json'])).out) as Record<string, unknown>)
    expect([(await asKept).originNotKept, (await asNotKept).originNotKept]).toEqual([[], ['uml']])
    expect({ ...(await asNotKept), folder: '', originNotKept: [] }).toEqual({ ...(await asKept), folder: '' })
  })

  it('lists no pack under originNotKept after a dry run, and none for a pack of a folder of this computer where packs/.origin is no folder of its own', async () => {
    const said = async (...line: string[]): Promise<Record<string, unknown>> => JSON.parse((await install([...line, '--json'])).out) as Record<string, unknown>
    expect((await said(UML, '--dir', fresh('ws'), '--dry-run')).originNotKept).toEqual([])

    const workspace = fresh('ws')
    fs.mkdirSync(path.join(workspace, 'packs'))
    fs.writeFileSync(origin(workspace), 'a file')
    const byFolder = await said(HELLO, '--dir', workspace, '--yes')
    expect([byFolder.installed, byFolder.originNotKept]).toEqual([['hello'], []])
  })
})

describe('superglass pack install <owner>/<repository>', () => {
  const REPOSITORY = 'octo/shapes@main'
  const HEAD_OF_ALL = `From github.com/octo/shapes@main, commit ${COMMIT}:`
  const IDS = ['aws', 'bpmn', 'c4', 'er', 'flow', 'uml']
  /** A repository of code with six packs: four in folders at its top and two in its folder packs. */
  const SIX: Held = { 'README.md': 'a page', 'logo.svg': SVG, '.github': { workflows: { 'check.yml': 'on: push' } }, docs: { 'a.svg': SVG }, src: { icons: { 'b.svg': SVG } }, uml: treeOf(HELLO), er: treeOf(HELLO), c4: treeOf(HELLO), aws: treeOf(HELLO), packs: { flow: treeOf(HELLO), bpmn: treeOf(HELLO), notes: { 'a.txt': 'a note' } } }
  const CARD = (id: string): string => `"${id}": "Hello pack", release "1.0.0"`
  /** The first line of each card of a list, with the number before it where it has one. */
  const cards = (out: string): string[] => out.split('\n').filter((line) => line.endsWith(CARD('').slice(2)))
  const numbered = (ids: readonly string[]): string[] => ids.map((id, at) => `${at + 1}. ${CARD(id)}`)
  const CHOOSE = (count: string, workspace: string): string => `err Install ${count} into "${path.join(workspace, 'packs')}"? Type y and Enter.\nOnly some: type their numbers and Enter.\nAnything else: nothing is installed.`
  const DONE = (count: number): string => `${count} packs installed. If the app is open, go back to its window: it shows the packs.`

  beforeEach(async () => {
    await serveRepository(SIX)
  })

  it('lists every pack of the repository by name, each under its number, asks one question, and installs them all at a y with one request', async () => {
    const workspace = fresh('ws')
    const ran = await install([REPOSITORY, '--dir', workspace], 'y')
    expect([ran.code, ran.said[0], ran.out.split('\n')[0], cards(ran.out), ran.said[2]]).toEqual([EXIT.ok, `err ${DOWNLOADING}`, HEAD_OF_ALL, numbered(IDS), CHOOSE('all 6', workspace)])
    // A folder that holds no pack file is named nowhere.
    expect(ran.out).not.toMatch(/\b(docs|src|notes)\b|\.github/)
    expect([packsIn(workspace), ran.out.split('\n').at(-1), requests()]).toEqual([IDS, DONE(6), ONE_REQUEST])
    expect(outside.handed.map((handed) => [handed.length, handed[2], handed[3]])).toEqual([[4, undefined, 'zip']])

    // Each pack keeps that it came from the repository, with no folder; the list of packs says so.
    expect(IDS.map((id) => noteOf(workspace, id).folder)).toEqual(IDS.map(() => ''))
    const list = await pack(['list', '--dir', workspace])
    expect(list.out.split('\n').filter((line) => line.startsWith('  From '))).toEqual(IDS.map(() => expect.stringMatching(new RegExp(`^  From github\\.com/octo/shapes, commit ${COMMIT.slice(0, 7)}, installed on \\d{4}-\\d\\d-\\d\\d\\.$`))))

    const again = await install([REPOSITORY, '--dir', workspace], 'y')
    expect([again.code, cards(again.out), again.out.split('\n').at(-1)]).toEqual([EXIT.ok, IDS.map(CARD), 'Nothing to install: every pack is installed already.'])
  })

  it.each(['2 4', '4,2', ' 2, 4 ,'])('installs only the packs whose numbers were typed, in the order of the list, and ends 0: %j', async (typed) => {
    const workspace = fresh('ws')
    const ran = await install([REPOSITORY, '--dir', workspace], typed)
    expect([ran.code, packsIn(workspace), ran.out.split('\n').slice(-3), requests()]).toEqual([EXIT.ok, ['bpmn', 'er'], ['Installed "bpmn".', 'Installed "er".', DONE(2)], ONE_REQUEST])
  })

  it('takes yes as y under the numbered list, and --yes with no question', async () => {
    const [typed, option] = [fresh('ws'), fresh('ws')]
    expect([(await install([REPOSITORY, '--dir', typed], 'yes')).code, packsIn(typed)]).toEqual([EXIT.ok, IDS])
    const ran = await install([REPOSITORY, '--dir', option, '--yes'])
    expect([ran.code, cards(ran.out), ran.said.filter((text) => text.startsWith('err ')), packsIn(option)]).toEqual([EXIT.ok, numbered(IDS), [`err ${DOWNLOADING}`], IDS])
  })

  it('writes nothing before the yes: after a dry run, every line that is no yes and no terminal, the workspace, the home and the temporary folder hold what they held', async () => {
    const workspace = fresh('ws')
    const held = [lies(home), lies(temporary)]
    const dry = await install([REPOSITORY, '--dir', workspace, '--dry-run'])
    expect([dry.code, cards(dry.out), dry.out.split('\n').slice(-2)]).toEqual([EXIT.ok, numbered(IDS), ['Nothing was installed: this was a dry run.', `To install from the commit that was shown, run your line again without --dry-run and with this address in place of yours: octo/shapes@${COMMIT}`]])
    const escape = String.fromCharCode(27)
    const noes = ['', 'n', 'no', '2 7', '0', '01', '+1', '1e1', 'y 1', '1 1.5', '1'.repeat(10_000), `2${escape}[2J`, `${escape}[A`]
    for (const answer of noes) {
      const no = await install([REPOSITORY, '--dir', workspace], answer)
      expect([answer.slice(0, 20), no.code, no.out.split('\n').at(-1)]).toEqual([answer.slice(0, 20), EXIT.refused, 'Nothing was installed.'])
    }
    const nobody = await install([REPOSITORY, '--dir', workspace])
    expect([nobody.code, nobody.out.split('\n').slice(-2)]).toEqual([EXIT.refused, ['Nothing was installed: there is no terminal to ask at.', 'The question needs a person at a terminal: run the command there.']])
    expect([lies(workspace), lies(home), lies(temporary)]).toEqual([[], ...held])
    // One request a run, each through the one way out with no part of its own, and none after the answer.
    expect(outside.handed.map((handed) => [handed.length, handed[2], handed[3]])).toEqual(Array.from({ length: noes.length + 2 }, () => [4, undefined, 'zip']))
  })

  it('installs the commit that a dry run showed when its address is typed', async () => {
    const workspace = fresh('ws')
    const ran = await install([`octo/shapes@${COMMIT}`, '--dir', workspace], '6')
    expect([ran.code, ran.out.split('\n')[0], packsIn(workspace), standIn.got.map((got) => got.path)]).toEqual([EXIT.ok, `From github.com/octo/shapes@${COMMIT}, commit ${COMMIT}:`, ['uml'], [`/octo/shapes/zip/${COMMIT}`]])
  })

  it('asks the question of one pack where --only names the packs, and says an id that the repository does not hold', async () => {
    const workspace = fresh('ws')
    const ran = await install([REPOSITORY, '--dir', workspace, '--only', 'uml'], 'y')
    expect([ran.code, cards(ran.out), ran.said[2], packsIn(workspace)]).toEqual([EXIT.ok, [CARD('uml')], `err Install this pack into "${path.join(workspace, 'packs')}"?\nType y and Enter (anything else: nothing is installed).`, ['uml']])
    const unknown = await install([REPOSITORY, '--dir', workspace, '--only', 'x', '--yes'])
    expect([unknown.code, unknown.err.split('\n').at(-1)]).toEqual([EXIT.notFound, `${NAME.command}: This repository holds no pack "x". It holds: ${IDS.map((id) => `"${id}"`).join(', ')}.`])
  })

  it('says with --yes --json where the packs came from as the repository, with no folder', async () => {
    const workspace = fresh('ws')
    const ran = await install([REPOSITORY, '--dir', workspace, '--yes', '--json'])
    expect([ran.code, ran.err]).toEqual([EXIT.ok, ''])
    expect(JSON.parse(ran.out)).toMatchObject({ from: 'octo/shapes@main', commit: COMMIT, asked: 'yes', installed: IDS, notInstalled: [] })
  })

  it('numbers only what an install would write, and asks the question of one pack where one is left', async () => {
    const workspace = await workspaceWith('uml')
    await serveRepository({ uml: treeOf(HELLO), bpmn: treeOf(HELLO), er: treeOf(HELLO) })
    const two = await install([REPOSITORY, '--dir', workspace], '2')
    expect([two.code, cards(two.out), two.said[2], packsIn(workspace)]).toEqual([EXIT.ok, [`1. ${CARD('bpmn')}`, `2. ${CARD('er')}`, CARD('uml')], CHOOSE('both', workspace), ['er', 'uml']])
    const one = await install([REPOSITORY, '--dir', workspace], 'y')
    expect([one.code, cards(one.out), one.said[2].split('\n')[0], packsIn(workspace)]).toEqual([EXIT.ok, IDS.filter((id) => ['bpmn', 'er', 'uml'].includes(id)).map(CARD), `err Install this pack into "${path.join(workspace, 'packs')}"?`, ['bpmn', 'er', 'uml']])
  })

  it('installs a repository that is one pack under the id that its name gives, with the question of one pack, and says where the name gives none', async () => {
    await serveRepository({ ...treeOf(HELLO), uml: treeOf(HELLO), packs: { er: treeOf(HELLO) } })
    const workspace = fresh('ws')
    const ran = await install(['octo/My.Icons_2', '--dir', workspace], 'y')
    expect([ran.code, ran.out.split('\n').slice(0, 2), ran.said[2].split('\n')[0], packsIn(workspace), noteOf(workspace, 'my-icons-2').folder]).toEqual([EXIT.ok, [`From github.com/octo/My.Icons_2, commit ${COMMIT}:`, CARD('my-icons-2')], `err Install this pack into "${path.join(workspace, 'packs')}"?`, ['my-icons-2'], ''])
    const nameless = await install(['octo/_x', '--dir', workspace, '--yes'])
    expect([nameless.code, nameless.err.split('\n').at(-1), packsIn(workspace)]).toEqual([EXIT.refused, `${NAME.command}: The repository octo/_x is one pack and would be installed under its own name, but the id of a pack begins with a letter or a digit, so nothing was installed.`, ['my-icons-2']])
  })

  it('says of a repository that holds no pack how a folder is written, shows nothing and writes nothing', async () => {
    await serveRepository({ 'README.md': 'a page', 'a.svg': SVG, icons: { 'b.svg': SVG }, src: { deep: treeOf(HELLO) } })
    const workspace = fresh('ws')
    const ran = await install(['octo/shapes', '--dir', workspace, '--yes'])
    expect([ran.code, ran.out, ran.err.split('\n').at(-1), lies(workspace)]).toEqual([EXIT.notFound, '', `${NAME.command}: The repository octo/shapes holds no pack at its top, in a folder there or in a folder of its folder "packs": write the pack's folder, octo/shapes/<folder>.`, []])
  })

  it('says of a repository whose top holds files of extensions and no pack how many there are and how each is added, in words and as JSON, and writes nothing', async () => {
    await serveRepository({ 'README.md': 'a page', [`tolls${TECH.extension.written}`]: '{}', [`queues${TECH.extension.written}`]: '{}' })
    const said = `The repository octo/shapes holds 2 extension files at its top and no pack: a person downloads each from GitHub and adds it with File, Extensions, "Add from a file", or with ${NAME.command} extension add <file>. For a pack in a deeper folder, write owner/repo/<folder>.`
    const workspace = fresh('ws')
    const ran = await install(['octo/shapes', '--dir', workspace, '--yes'])
    expect([ran.code, ran.out, ran.err.split('\n').at(-1), lies(workspace)]).toEqual([EXIT.notFound, '', `${NAME.command}: ${said}`, []])
    const json = await install(['octo/shapes', '--dir', workspace, '--yes', '--json'])
    expect([json.code, json.out, JSON.parse(json.err), lies(workspace)]).toEqual([EXIT.notFound, '', { error: said, exit: EXIT.notFound }, []])
    expect(EXIT.notFound).toBe(3)
  })

  it('lists 12 packs of 14, says how many more there are, and ends 4 after it installed the 12', async () => {
    const names = Array.from({ length: 14 }, (_, at) => `p${String(at).padStart(2, '0')}`)
    await serveRepository(Object.fromEntries(names.map((name) => [name, treeOf(HELLO)])))
    const workspace = fresh('ws')
    const ran = await install([REPOSITORY, '--dir', workspace], 'y')
    expect([ran.code, cards(ran.out), ran.said[2].split('\n')[0], packsIn(workspace)]).toEqual([EXIT.refused, numbered(names.slice(0, 12)), CHOOSE('all 12', workspace).split('\n')[0], names.slice(0, 12)])
    expect(ran.out).toContain('2 more folders were not read: one install takes 12 packs. Install them from their own folders.')
  })

  it('takes one of two packs that a disk holds under one name, at the top and in the folder packs, and gives the other no number', async () => {
    await serveRepository({ uml: treeOf(HELLO), packs: { uml: treeOf(HELLO), bpmn: treeOf(HELLO) } })
    const workspace = fresh('ws')
    const ran = await install([REPOSITORY, '--dir', workspace], 'y')
    expect([cards(ran.out), packsIn(workspace)]).toEqual([[`1. ${CARD('bpmn')}`, `2. ${CARD('uml')}`], ['bpmn', 'uml']])
    expect(ran.out).toContain('This repository holds another pack "uml", which a disk keeps under the same name, so this pack is not taken.')
  })

  it('reads the repository beside a folder of it as the repository, and never asks GitHub for a name that stands where the command runs', async () => {
    const workspace = fresh('ws')
    const ran = await install(['octo/shapes/uml@main', REPOSITORY, '--dir', workspace, '--dry-run'])
    expect([ran.code, ran.out.split('\n')[0], cards(ran.out), requests()]).toEqual([EXIT.ok, HEAD_OF_ALL, numbered(IDS), ONE_REQUEST])
    standIn.reset()
    const cwd = fresh('cwd')
    fs.mkdirSync(path.join(cwd, 'octo', 'shapes'), { recursive: true })
    const stands = await install(['octo/shapes', '--dir', workspace, '--yes'], undefined, cwd)
    expect([stands.code, stands.err, requests()]).toEqual([EXIT.usage, expect.stringContaining('"octo/shapes" is the name of a folder in this folder.'), NO_REQUEST])
  })
})
