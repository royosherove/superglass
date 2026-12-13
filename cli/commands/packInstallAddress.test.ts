import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from '../../server/app'
import { MOST_BYTES } from '../../server/outside'
import { startStandIn } from '../../server/outsideStandIn'
import type { StandIn } from '../../server/outsideStandIn'
import { treeOf } from '../../server/packInstall/testing/trees'
import { ARCHIVE_SAYS } from '../../src/extend/packs/archive'
import { readPackAddresses } from '../../src/extend/packs/source'
import { TECH } from '../../src/name.mjs'
import { COMMIT, repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { typedLine } from '../ask'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'
import { packCommands } from './pack'

/**
 * `superglass pack install <address>`: one folder of a repository on GitHub is downloaded once, shown, asked for
 * and written as a folder of this computer is. A stand-in for the internet answers in GitHub's place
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
async function install(args: string[], typed?: string, cwd = here): Promise<Ran> {
  const said: string[] = []
  if (typed !== undefined) vi.mocked(typedLine).mockResolvedValueOnce(typed)
  const io: Io = { out: (text) => said.push(`out ${text}`), err: (text) => said.push(`err ${text}`), outBytes: () => undefined, readStdin: async () => 'y\n', env: {}, cwd, home, ...(typed !== undefined && { inIsTerminal: true, errIsTerminal: true }) }
  const code = await run(['pack', 'install', ...args], io)
  const of = (stream: string): string => said.filter((text) => text.startsWith(stream)).map((text) => text.slice(4)).join('\n')
  return { code, out: of('out'), err: of('err'), said }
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

    // Name by name and byte by byte what an install of the same files from a folder writes.
    expect(lies(path.join(workspace, 'packs'))).toEqual(lies(path.join(await workspaceWith('uml'), 'packs')))
    expect(lies(path.join(workspace, 'packs', 'uml'))).toEqual(lies(HELLO))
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
  const NO_FOLDER = (written: string): string => `This address names a repository and no folder in it. Add the pack's folder: ${written}, or paste the address that GitHub shows for the folder.`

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
    expect(fs.readdirSync(path.join(workspace, 'packs'))).toEqual(['hello'])
  })

  it.each<[string, string[], number, string]>([
    ['a word that is neither a path nor an address', ['hello'], EXIT.usage, `"hello": ${NEITHER}`],
    ['an address of a file of this computer', ['file:///home/me/packs/uml'], EXIT.usage, `"file:///home/me/packs/uml": ${NEITHER}`],
    ['half an address', ['https://github.com/octo'], EXIT.usage, `"https://github.com/octo": ${NEITHER}`],
    ['an address of another host, in the words of the reader of addresses', ['https://gitlab.com/octo/shapes/tree/main/uml'], EXIT.usage, '"https://gitlab.com/octo/shapes/tree/main/uml" is not taken as the address of a pack. The address names another host. A pack is taken from github.com alone.'],
    ['an address with a space', ['octo/shapes/my uml'], EXIT.usage, '"octo/shapes/my uml" is not taken as the address of a pack. The address has a space, a line break or a character that is not a plain letter, digit or sign'],
    ['a repository with no folder', ['octo/shapes'], EXIT.usage, NO_FOLDER('octo/shapes/<folder>')],
    ['a repository at a branch with no folder', ['https://github.com/octo/shapes/tree/main'], EXIT.usage, NO_FOLDER('octo/shapes/<folder>@main')],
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
    expect([dry.code, dry.out.split('\n')[0], dry.out.split('\n').at(-1)]).toEqual([EXIT.ok, HEAD, 'Nothing was installed: this was a dry run.'])
    for (const answer of ['n', '', 'yes']) {
      const no = await install([UML, '--dir', workspace], answer)
      expect([answer, no.code, no.out.split('\n').at(-1)]).toEqual([answer, EXIT.refused, 'Nothing was installed.'])
    }
    const nobody = await install([UML, '--dir', workspace])
    expect([nobody.code, nobody.out.split('\n').slice(-2)]).toEqual([EXIT.refused, ['Nothing was installed: there is no terminal to ask at.', 'Run it again with --yes to install without the question.']])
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
    expect([one.code, fs.readdirSync(path.join(workspace, 'packs'))]).toEqual([EXIT.ok, ['b']])
    const unknown = await install(['octo/shapes/packs@main', '--dir', workspace, '--yes', '--only', 'a,../b'])
    expect([unknown.code, unknown.err.replaceAll('\\"', '"').includes('This folder holds no pack "../b". It holds: "a", "b", "c".')]).toEqual([EXIT.notFound, true])
    expect(fs.readdirSync(path.join(workspace, 'packs'))).toEqual(['b'])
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

  it('gives one example in its help, docs/cli.md, the README and the changelog: the folder uml of the repository of extra shapes, which it installs', async () => {
    const { repository } = JSON.parse(fs.readFileSync(path.join(CHECKOUT, 'package.json'), 'utf8')) as { repository: { url: string } }
    const [owner, repo] = repository.url.replace(/\.git$/, '').split('/').slice(-2)
    const pages = [packCommands[0].help, ...['docs/cli.md', 'README.md', 'docs/changelog.md'].map((page) => fs.readFileSync(path.join(CHECKOUT, page), 'utf8'))]
    // Every address that a page hands to the command: what follows it and begins with a letter or a digit.
    const examples = pages.map((page) => [...new Set([...page.matchAll(/pack install ([A-Za-z0-9][^\s`]*)/g)].map(([, address]) => address))])
    const [[example]] = examples
    expect(examples).toEqual(pages.map(() => [example]))
    expect(readPackAddresses([example])).toMatchObject({ owner, repo: `${repo}-extra-shapes`, ref: null, folders: ['uml'] })

    const shapes = path.join(CHECKOUT, 'examples/extra-shapes')
    await serveRepository(treeOf(shapes))
    const workspace = fresh('ws')
    const ran = await install([example, '--dir', workspace, '--yes'])
    expect([ran.code, ran.out.split('\n').at(-2)]).toEqual([EXIT.ok, 'Installed "uml".'])
    const fromFolder = fresh('ws')
    expect((await install(['./uml', '--dir', fromFolder, '--yes'], undefined, shapes)).code).toBe(EXIT.ok)
    expect(lies(path.join(workspace, 'packs'))).toEqual(lies(path.join(fromFolder, 'packs')))
  })

  it('writes into the workspace of the app that answers on this computer, whose list of packs then holds the pack, and says nothing of where it came from', async () => {
    const dir = fresh('served')
    const appDir = fresh('app')
    fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
    const server = await startServer({ dir, port: 0, appDir })
    try {
      const ran = await install([UML, '--server', server.url, '--yes'])
      expect([ran.code, requests()]).toEqual([EXIT.ok, ONE_REQUEST])
      const listed = (await (await fetch(`${server.url}/api/packs`)).json()) as { packs: { id: string; shapes: string[]; from: unknown }[] }
      expect(listed.packs.map(({ id, shapes, from }) => ({ id, shapes, from }))).toEqual([{ id: 'uml', shapes: ['crate', 'router'], from: null }])
    } finally {
      await server.close()
    }
  })
})
