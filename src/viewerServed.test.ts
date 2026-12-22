import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, constants, mkdirSync, mkdtempSync, openSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createServer as createRawServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { BLOCK_CONTRACT, VIEWER_ADDRESS, VIEWER_BASE, VIEWER_FILE } from './embed/block/blockAddress.mjs'
import { VIEWER_BUDGET } from './embed/build/stageText'
import { CODES, commitsBetween, rootLine, ROOT_LINE_BOUND, said, shown, VIEWER_BOUND, type Ask } from '../scripts/viewer-served.mjs'

/** The script starts git by spawnSync: the real one, which a row may hand a made answer for one call. */
vi.mock('node:child_process', async (actual) => {
  const real = await actual<typeof import('node:child_process')>()
  return { ...real, spawnSync: vi.fn(real.spawnSync) }
})

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const VIEWER_PATH = `${BLOCK_CONTRACT}/${VIEWER_FILE}`
const mark = (code: number) => String.fromCharCode(code)

/** The names of the made site: no repository, ref or commit of this project. */
const REPOSITORY = 'lantern-works/glassbox'
const REF = 'refs/heads/harbour'
const UNKNOWN = '5b'.repeat(20)
const VIEWER = 'made viewer, first bytes'
const OTHER_VIEWER = 'made viewer, other bytes'

/** The sentence of the line at the root, taken out of the workflow that writes it, with a name in each of its places. */
function written(names: { title?: string; path?: string; ref?: string; commit: string }): string {
  const sentence = /printf '(<!doctype html>[^']*)\\n'/.exec(readFileSync(join(ROOT, '.github/workflows/pages.yml'), 'utf8'))?.[1]
  if (!sentence) throw new Error('The Pages workflow no longer writes the line at the root with printf.')
  const filled = [names.title ?? REPOSITORY, REPOSITORY, names.path ?? VIEWER_PATH, names.ref ?? REF, names.commit]
  return `${sentence.replace(/%s/g, () => filled.shift() ?? '')}\n`
}

const scratch = (name: string) => mkdtempSync(join(tmpdir(), `viewer-served-${name}-`))

function git(folder: string, ...command: string[]): string {
  const identity = ['-c', 'user.name=Ada', '-c', `user.email=ada${mark(64)}example.invalid`, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null']
  return execFileSync('git', [...identity, ...command], { cwd: folder, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, GIT_CEILING_DIRECTORIES: tmpdir() } }).trim()
}

/** A made repository of three commits in a row and one commit that stands apart from them; HEAD is the third. */
function madeRepository(): { folder: string; commits: string[]; apart: string } {
  const folder = scratch('repository')
  git(folder, 'init', '-q')
  const commit = (subject: string) => (git(folder, 'commit', '-q', '--allow-empty', '-m', subject), git(folder, 'rev-parse', 'HEAD'))
  const commits = ['first', 'second', 'third'].map(commit)
  git(folder, 'checkout', '-q', '--orphan', 'apart')
  const apart = commit('apart')
  git(folder, 'checkout', '-q', '--detach', commits[2])
  return { folder, commits, apart }
}

/** A folder laid as the workflow lays the site: the line at the root and the viewer under its path. */
function laid(index: string | null, viewer: string | null = VIEWER): string {
  const folder = scratch('site')
  if (index !== null) writeFileSync(join(folder, 'index.html'), index)
  mkdirSync(join(folder, BLOCK_CONTRACT))
  if (viewer !== null) writeFileSync(join(folder, VIEWER_PATH), viewer)
  return folder
}

function builtFile(bytes: string): string {
  const file = join(scratch('built'), VIEWER_FILE)
  writeFileSync(file, bytes)
  return file
}

const sha256 = (bytes: string) => createHash('sha256').update(bytes).digest('hex')

const BUILT_NOT_READ = 'The built file cannot be read as a viewer: it does not stand, it is no plain file, or it is longer than a served viewer may be.'

/** A named pipe that nothing writes to. As its row ends a writer opens it once, so that a reader left waiting on it ends with the row. */
function madePipe(file: string): void {
  execFileSync('mkfifo', [file])
  onTestFinished(() => closeSync(openSync(file, constants.O_RDWR | constants.O_NONBLOCK)))
}

/** What may stand at the name of a file and is no plain file: each is laid at the name that it is handed. */
const NOT_PLAIN: Array<[string, (file: string) => void]> = [
  ['a named pipe', madePipe],
  ['a link to a device', (file) => symlinkSync('/dev/null', file)],
  ['a folder', (file) => mkdirSync(file)],
]

/** The end of each of the four answers: the commit of the checkout that the site was held against, by its first twelve letters. */
const held = (head: string) => `Held against the commit ${head.slice(0, 12)} of this checkout.`

/** What every answer but NOT THERE says before that: what the site serves. */
const served = (commit: string, bytes = VIEWER) => `Served: ${VIEWER_PATH}, ${bytes.length} bytes, sha256 ${sha256(bytes)}, built at ${REF} from the commit ${commit}.`

/** What the script says, held to one line of printable ASCII whatever it read. */
async function saidPlain(args: string[], checkout: string, ask?: Ask): Promise<{ line: string; code: number }> {
  const answered = await said(args, checkout, ask)
  expect(answered.line).toMatch(/^[\x20-\x7e]+$/)
  return answered
}

describe('the line at the root of a site that serves the viewer', () => {
  const commit = '0c'.repeat(20)

  it('is read as the Pages workflow writes it: the ref and the commit that the viewer was built at', () => {
    expect(rootLine(written({ commit }))).toEqual({ ref: REF, commit })
  })

  it.each([
    ['a commit of 39 letters', { commit: commit.slice(1) }],
    ['a commit of 41 letters', { commit: `${commit}0` }],
    ['a capital letter in the commit', { commit: `C${commit.slice(1)}` }],
    ['a commit that begins with a dash', { commit: `-${commit.slice(1)}` }],
    ['a ref with a blank in it', { commit, ref: 'refs/heads/har bour' }],
    ['an escape mark in the ref', { commit, ref: `refs/heads/${mark(27)}[2J` }],
    ['a line break in the ref', { commit, ref: `refs/heads/har${mark(10)}bour` }],
    ['a ref of ten thousand letters', { commit, ref: 'r'.repeat(10_000) }],
    ['another repository in the title than in the sentence', { commit, title: 'lantern-works/other' }],
    ['a path that is not the viewer', { commit, path: `${BLOCK_CONTRACT}/other.js` }],
  ])('is refused with %s', (_what, names) => {
    expect(rootLine(written(names))).toBeNull()
  })

  it('is refused with a second paragraph after it, and without its line break', () => {
    expect(rootLine(`${written({ commit })}<p>More.</p>\n`)).toBeNull()
    expect(rootLine(written({ commit }).trimEnd())).toBeNull()
  })
})

describe('what is shown of a text that a site sent', () => {
  it('keeps letters, digits, dot, dash, underscore and slash, and shows every other mark as a question mark', () => {
    expect(shown(`refs/tags/v1.2_3-rc ${mark(27)}[2J${mark(10)}${mark(233)}`)).toBe('refs/tags/v1.2_3-rc???2J??')
  })

  it('has a bound of length', () => {
    expect(shown('r'.repeat(10_000)).length).toBeLessThan(300)
  })
})

describe('the count of commits between the commit that a site names and the commit of a checkout', () => {
  const { folder, commits, apart } = madeRepository()
  const [first, , third] = commits

  it('counts the commits after an ancestor, and nought for the commit itself', () => {
    expect(commitsBetween(folder, first, third)).toBe(2)
    expect(commitsBetween(folder, third, third)).toBe(0)
  })

  it('counts nothing for a commit that the checkout does not hold or that is no ancestor, and says which', () => {
    expect(commitsBetween(folder, UNKNOWN, third)).toBe('is not known in this checkout')
    expect(commitsBetween(folder, apart, third)).toBe('is no ancestor of the commit of this checkout')
    expect(commitsBetween(folder, third, first)).toBe('is no ancestor of the commit of this checkout')
  })

  it.each([`-${first.slice(1)}`, '--all', first.slice(1), first.toUpperCase(), `${first}^`])('hands git nothing but a commit of 40 small hexadecimal letters: %s is refused', (text) => {
    expect(() => commitsBetween(folder, text, third)).toThrow(TypeError)
    expect(() => commitsBetween(folder, third, text)).toThrow(TypeError)
  })
})

describe('what the script says of a laid folder, held against a checkout', () => {
  const { folder: checkout, commits } = madeRepository()
  const [first, , third] = commits

  it('THE SAME, code 0: the served viewer has the bytes of the built file and the line names the commit of the checkout', async () => {
    const { line, code } = await saidPlain([laid(written({ commit: third })), '--built', builtFile(VIEWER)], checkout)
    expect(code).toBe(CODES.same)
    expect(line).toBe(`THE SAME: the built file here has the same bytes, and the commit named is the commit of this checkout. ${served(third)} ${held(third)}`)
  })

  it('THE SAME: with commits between, it says how many changed nothing of the viewer', async () => {
    const { line, code } = await saidPlain([laid(written({ commit: first })), '--built', builtFile(VIEWER)], checkout)
    expect(code).toBe(CODES.same)
    expect(line).toBe(`THE SAME: the built file here has the same bytes: the 2 commits since changed nothing of the viewer. ${served(first)} ${held(third)}`)
  })

  it('THE SAME all the same where the commit named is not known in the checkout: it says so and counts nothing', async () => {
    const { line, code } = await saidPlain([laid(written({ commit: UNKNOWN })), '--built', builtFile(VIEWER)], checkout)
    expect(code).toBe(CODES.same)
    expect(line).toBe(`THE SAME: the built file here has the same bytes; the commit named is not known in this checkout, so no commits are counted. ${served(UNKNOWN)} ${held(third)}`)
  })

  it('THE SAME by the line of the site, and says that no bytes were compared, where no built file stands and the line names the commit of the checkout', async () => {
    const { line, code } = await saidPlain([laid(written({ commit: third }))], checkout)
    expect(code).toBe(CODES.same)
    expect(line).toBe(`THE SAME: by the line of the site, which names the commit of this checkout; no built file stands here to compare. ${served(third)} ${held(third)}`)
  })

  it('OLDER, code 1: the bytes differ and the commit named is an ancestor: it says by how many commits', async () => {
    const { line, code } = await saidPlain([laid(written({ commit: first })), '--built', builtFile(OTHER_VIEWER)], checkout)
    expect(code).toBe(CODES.older)
    expect(line).toBe(`OLDER: by 2 commits, and the built file here has other bytes. ${served(first)} ${held(third)}`)
  })

  it('OLDER where no built file stands and the commit named is an ancestor', async () => {
    const { line, code } = await saidPlain([laid(written({ commit: first }))], checkout)
    expect(code).toBe(CODES.older)
    expect(line).toBe(`OLDER: by 2 commits, by the line of the site; no built file stands here to compare. ${served(first)} ${held(third)}`)
  })

  it('NOT THE SAME, code 2: the bytes differ and the commit named is not known in the checkout', async () => {
    const { line, code } = await saidPlain([laid(written({ commit: UNKNOWN })), '--built', builtFile(OTHER_VIEWER)], checkout)
    expect(code).toBe(CODES.notTheSame)
    expect(line).toBe(`NOT THE SAME: the built file here has other bytes and the commit named is not known in this checkout, so no commits are counted. ${served(UNKNOWN)} ${held(third)}`)
  })

  it('NOT THE SAME where the line names the commit of the checkout and the built file has other bytes', async () => {
    const { line, code } = await saidPlain([laid(written({ commit: third })), '--built', builtFile(OTHER_VIEWER)], checkout)
    expect(code).toBe(CODES.notTheSame)
    expect(line).toBe(`NOT THE SAME: the commit named is the commit of this checkout, and the built file here has other bytes: it may be the build of another commit. ${served(third)} ${held(third)}`)
  })

  it('NOT THE SAME where no built file stands and the commit named is not known in the checkout', async () => {
    const { line, code } = await saidPlain([laid(written({ commit: UNKNOWN }))], checkout)
    expect(code).toBe(CODES.notTheSame)
    expect(line).toBe(`NOT THE SAME: no built file stands here and the commit named is not known in this checkout: build the viewer here to hold its bytes against the site. ${served(UNKNOWN)} ${held(third)}`)
  })

  it.each([
    ['no line at the root', () => laid(null), `NOT THERE: index.html cannot be read (ENOENT). ${held(third)}`],
    ['a line at the root that the workflow does not write', () => laid('<p>Another page.</p>\n'), `NOT THERE: index.html is not the line that the Pages workflow writes. ${held(third)}`],
    ['a line at the root past its bound', () => laid('p'.repeat(ROOT_LINE_BOUND + 1)), `NOT THERE: index.html is longer than ${ROOT_LINE_BOUND} bytes. ${held(third)}`],
    ['no viewer', () => laid(written({ commit: UNKNOWN }), null), `NOT THERE: ${VIEWER_PATH} cannot be read (ENOENT). The line at the root names ${REF} and the commit ${UNKNOWN}. ${held(third)}`],
  ])('NOT THERE, code 3, with %s', async (_what, site, expected) => {
    expect(await saidPlain([site(), '--built', builtFile(VIEWER)], checkout)).toEqual({ line: expected, code: CODES.notThere })
  })

  it.each(NOT_PLAIN)('NOT THERE, code 3, where the line at the root is %s: it is not opened', async (_what, lay) => {
    const folder = laid(null)
    lay(join(folder, 'index.html'))
    expect(await saidPlain([folder, '--built', builtFile(VIEWER)], checkout)).toEqual({ line: `NOT THERE: index.html is no plain file. ${held(third)}`, code: CODES.notThere })
  })

  it.each(NOT_PLAIN)('NOT THERE, code 3, where the viewer is %s: it is not opened', async (_what, lay) => {
    const folder = laid(written({ commit: UNKNOWN }), null)
    lay(join(folder, VIEWER_PATH))
    expect(await saidPlain([folder, '--built', builtFile(VIEWER)], checkout)).toEqual({
      line: `NOT THERE: ${VIEWER_PATH} is no plain file. The line at the root names ${REF} and the commit ${UNKNOWN}. ${held(third)}`,
      code: CODES.notThere,
    })
  })

  it.each(NOT_PLAIN)('says in code 4 that the built file cannot be read where it is %s: it is not opened', async (_what, lay) => {
    const file = join(scratch('not-plain'), VIEWER_FILE)
    lay(file)
    expect(await saidPlain([laid(written({ commit: third })), '--built', file], checkout)).toEqual({ line: BUILT_NOT_READ, code: CODES.usedWrongly })
  })

  it('NOT THERE, code 3, where a link leads the line at the root or the viewer out of the folder: nothing of the file outside is read or shown', async () => {
    const outside = laid(written({ commit: third }))
    const byIndex = laid(null)
    symlinkSync(join(outside, 'index.html'), join(byIndex, 'index.html'))
    expect(await saidPlain([byIndex, '--built', builtFile(VIEWER)], checkout)).toEqual({ line: `NOT THERE: index.html is reached by a link that leaves the folder. ${held(third)}`, code: CODES.notThere })
    const byFolder = scratch('site')
    writeFileSync(join(byFolder, 'index.html'), written({ commit: third }))
    symlinkSync(join(outside, BLOCK_CONTRACT), join(byFolder, BLOCK_CONTRACT))
    expect(await saidPlain([byFolder, '--built', builtFile(VIEWER)], checkout)).toEqual({
      line: `NOT THERE: ${VIEWER_PATH} is reached by a link that leaves the folder. The line at the root names ${REF} and the commit ${third}. ${held(third)}`,
      code: CODES.notThere,
    })
  })

  it('reads a file that a link reaches inside the folder, and a folder that is itself a link', async () => {
    const folder = laid(null)
    writeFileSync(join(folder, 'line.html'), written({ commit: third }))
    symlinkSync('line.html', join(folder, 'index.html'))
    const linked = join(scratch('linked'), 'site')
    symlinkSync(folder, linked)
    expect((await saidPlain([linked, '--built', builtFile(VIEWER)], checkout)).code).toBe(CODES.same)
  })

  it('holds the built file of the checkout where no option names another', async () => {
    const { folder } = madeRepository()
    mkdirSync(join(folder, 'dist', BLOCK_CONTRACT), { recursive: true })
    writeFileSync(join(folder, 'dist', VIEWER_PATH), VIEWER)
    const { line } = await saidPlain([laid(written({ commit: UNKNOWN }))], folder)
    expect(line).toMatch(/^THE SAME: the built file here has the same bytes; /)
  })

  it.each([
    ['no argument', []],
    ['two places', ['one', 'two']],
    ['an option that it does not know', ['--other']],
    ['two places, one of them the public one', ['--public', 'one']],
    ['the option of the built file without a file', ['one', '--built']],
  ])('with %s it says how it is used, in code 4, that a built file is held as it stands, and what it says without one', async (_what, args) => {
    const { line, code } = await said(args, checkout)
    expect(code).toBe(CODES.usedWrongly)
    expect(line).toContain('node scripts/viewer-served.mjs')
    expect(line).toContain('held as it stands, whatever commit built it')
    expect(line).toContain('Where no built file stands, THE SAME and OLDER are what the line of the site says of its own commit: no bytes are compared.')
  })

  afterEach(() => vi.unstubAllEnvs())

  it('reads a built file to the bound of a served viewer: a longer one is said in code 4', async () => {
    const file = join(scratch('long'), VIEWER_FILE)
    writeFileSync(file, Buffer.alloc(VIEWER_BOUND + 1))
    expect(await saidPlain([laid(written({ commit: third })), '--built', file], checkout)).toEqual({ line: BUILT_NOT_READ, code: CODES.usedWrongly })
  })

  it('says in code 4 that a built file that an option names does not stand, and that a folder is no checkout', async () => {
    // The folder of the row may stand inside a checkout: git looks no higher than the folder of the scratch files.
    vi.stubEnv('GIT_CEILING_DIRECTORIES', tmpdir())
    const site = laid(written({ commit: third }))
    expect(await saidPlain([site, '--built', join(scratch('none'), VIEWER_FILE)], checkout)).toEqual({ line: BUILT_NOT_READ, code: CODES.usedWrongly })
    expect(await saidPlain([site], scratch('no-checkout'))).toEqual({ line: 'This folder is no checkout of a repository with a commit: nothing to hold the site against.', code: CODES.usedWrongly })
  })

  it('reads the checkout that it is handed, whatever repository GIT_DIR and GIT_WORK_TREE of the shell name', async () => {
    const { folder: other } = madeRepository()
    vi.stubEnv('GIT_DIR', join(other, '.git'))
    vi.stubEnv('GIT_WORK_TREE', other)
    const { line, code } = await saidPlain([laid(written({ commit: third })), '--built', builtFile(VIEWER)], checkout)
    expect(code).toBe(CODES.same)
    expect(line).toBe(`THE SAME: the built file here has the same bytes, and the commit named is the commit of this checkout. ${served(third)} ${held(third)}`)
  })

  it('gives each call of git a bound of time, and says in code 4 that git did not answer within it', async () => {
    vi.mocked(spawnSync).mockReturnValueOnce({ error: Object.assign(new Error('late'), { code: 'ETIMEDOUT' }), status: null } as never)
    const { line, code } = await saidPlain([laid(written({ commit: third }))], checkout)
    expect(code).toBe(CODES.usedWrongly)
    const [, seconds] = /^git does not answer within (\d+) seconds: nothing is held against the site\.$/.exec(line) ?? []
    expect(vi.mocked(spawnSync).mock.lastCall?.[2]).toMatchObject({ timeout: Number(seconds) * 1000 })
  })

  it('gives each answer a code of its own, nought for THE SAME alone', () => {
    expect(CODES).toEqual({ same: 0, older: 1, notTheSame: 2, notThere: 3, usedWrongly: 4 })
  })

  it('reads the viewer to a bound that stands over the budget of the written file', () => {
    expect(VIEWER_BOUND).toBeGreaterThan(VIEWER_BUDGET.written)
    expect(VIEWER_BOUND).toBeLessThan(2 * VIEWER_BUDGET.written)
  })
})

/** A made server on 127.0.0.1 at a port that the system gives. It ends with its row. Its address has a folder, as the address of the pages of a repository has. */
async function madeServer(answer: (path: string, response: ServerResponse, request: IncomingMessage) => void): Promise<string> {
  const server = createServer((request, response) => answer(request.url ?? '', response, request))
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening))
  onTestFinished(() => {
    server.closeAllConnections()
    server.close()
  })
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/site`
}

/** A made server that answers with the very bytes that a row hands it, so that a header may lie. It says when the one who asked has let a connection go. */
async function rawServer(answer: (path: string) => string, letGo: () => void = () => undefined): Promise<string> {
  const server = createRawServer((socket) => {
    socket.on('error', () => undefined)
    socket.once('close', letGo)
    socket.once('data', (asked) => socket.end(answer(/^GET (\S+)/.exec(asked.toString('latin1'))?.[1] ?? '')))
  })
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening))
  onTestFinished(() => void server.close())
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/site`
}

const raw = (body: string, length: number) => `HTTP/1.1 200 OK\r\ncontent-length: ${length}\r\nconnection: close\r\n\r\n${body}`

/** The answers of a site that serves the line at its root and the viewer: any other path is not found. */
const site =
  (index: string, viewer = VIEWER) =>
  (path: string, response: ServerResponse): void => {
    const body = { '/site/index.html': index, [`/site/${VIEWER_PATH}`]: viewer }[path]
    response.writeHead(body === undefined ? 404 : 200).end(body)
  }

/** A body with no end: it is written for as long as the one who asked reads, and its bytes are counted. */
function endless(response: ServerResponse, sent: { bytes: number }): void {
  const chunk = Buffer.alloc(65_536, 'v')
  const more = (failed?: Error | null): void => {
    if (failed || response.destroyed) return
    sent.bytes += chunk.length
    response.write(chunk, more)
  }
  response.writeHead(200)
  more()
}

describe('what the script says of an address, asked at a made server on this machine', () => {
  const { folder: checkout, commits } = madeRepository()
  const [first, , third] = commits
  const built = builtFile(VIEWER)
  const names = (commit: string) => `The line at the root names ${REF} and the commit ${commit}.`

  it.each([
    ['THE SAME', () => site(written({ commit: third })), `THE SAME: the built file here has the same bytes, and the commit named is the commit of this checkout. ${served(third)} ${held(third)}`, CODES.same],
    ['OLDER', () => site(written({ commit: first }), OTHER_VIEWER), `OLDER: by 2 commits, and the built file here has other bytes. ${served(first, OTHER_VIEWER)} ${held(third)}`, CODES.older],
    ['NOT THE SAME', () => site(written({ commit: UNKNOWN }), OTHER_VIEWER), `NOT THE SAME: the built file here has other bytes and the commit named is not known in this checkout, so no commits are counted. ${served(UNKNOWN, OTHER_VIEWER)} ${held(third)}`, CODES.notTheSame],
    ['NOT THERE, with no line at the root', () => (_path: string, response: ServerResponse) => site(written({ commit: third }))('/nothing', response), `NOT THERE: index.html answers 404. ${held(third)}`, CODES.notThere],
    ['NOT THERE, with no viewer', () => (path: string, response: ServerResponse) => site(written({ commit: third }))(path.replace(VIEWER_FILE, 'gone'), response), `NOT THERE: ${VIEWER_PATH} answers 404. ${names(third)} ${held(third)}`, CODES.notThere],
  ])('%s, as of a laid folder', async (_what, answers, line, code) => {
    expect(await saidPlain([await madeServer(answers()), '--built', built], checkout)).toEqual({ line, code })
  })

  it('asks the line at the root by its name and the viewer under its path, each unpacked, and nothing else', async () => {
    const asked: Array<[string, string | undefined]> = []
    const base = await madeServer((path, response, request) => {
      asked.push([path, request.headers['accept-encoding']])
      site(written({ commit: third }))(path, response)
    })
    await saidPlain([`${base}/`, '--built', built], checkout)
    expect(asked).toEqual([
      ['/site/index.html', 'identity'],
      [`/site/${VIEWER_PATH}`, 'identity'],
    ])
  })

  it('follows no redirect: a 302 to another host is NOT THERE, and the other host is never asked', async () => {
    let askedElsewhere = 0
    const elsewhere = await madeServer((path, response) => {
      askedElsewhere += 1
      site(written({ commit: third }))(path, response)
    })
    const base = await madeServer((path, response) => void response.writeHead(302, { location: elsewhere.replace('127.0.0.1', 'localhost') + path.slice('/site'.length) }).end())
    expect(await saidPlain([base, '--built', built], checkout)).toEqual({ line: `NOT THERE: index.html answers with a redirect (302), which is not followed. ${held(third)}`, code: CODES.notThere })
    expect(askedElsewhere).toBe(0)
  })

  it('reads a line at the root with no end to its bound and no further', async () => {
    const sent = { bytes: 0 }
    const base = await madeServer((_path, response) => endless(response, sent))
    expect(await saidPlain([base, '--built', built], checkout)).toEqual({ line: `NOT THERE: index.html is longer than ${ROOT_LINE_BOUND} bytes. ${held(third)}`, code: CODES.notThere })
    expect(sent.bytes).toBeLessThan(VIEWER_BOUND)
  })

  it('reads a viewer with no end to its bound and no further', async () => {
    const sent = { bytes: 0 }
    const base = await madeServer((path, response) => (path.endsWith(VIEWER_FILE) ? endless(response, sent) : site(written({ commit: third }))(path, response)))
    expect(await saidPlain([base, '--built', built], checkout)).toEqual({ line: `NOT THERE: ${VIEWER_PATH} is longer than ${VIEWER_BOUND} bytes. ${names(third)} ${held(third)}`, code: CODES.notThere })
    expect(sent.bytes).toBeGreaterThan(VIEWER_BOUND)
    expect(sent.bytes).toBeLessThan(2 * VIEWER_BOUND)
  })

  it('counts the bytes that it reads, not the length that a header says: a viewer that ends before its said length is NOT THERE', async () => {
    const index = written({ commit: third })
    const base = await rawServer((path) => (path.endsWith(VIEWER_FILE) ? raw(VIEWER, 1_000_000) : raw(index, index.length)))
    const { line, code } = await saidPlain([base, '--built', built], checkout)
    expect(code).toBe(CODES.notThere)
    expect(line).toMatch(new RegExp(`^NOT THERE: ${VIEWER_PATH} cannot be read \\([A-Z_]+\\)\\. The line at the root names `))
  })

  it('NOT THERE in one line for an answer that never settles: a 101, which is let go without a word, ends when the time of the asking is over', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    onTestFinished(() => void vi.useRealTimers())
    let letGo = (): void => undefined
    const gone = new Promise<void>((done) => (letGo = done))
    const base = await rawServer(() => 'HTTP/1.1 101 Switching Protocols\r\nconnection: upgrade\r\nupgrade: made\r\n\r\n', () => letGo())
    const answering = saidPlain([base, '--built', built], checkout)
    await gone
    vi.runAllTimers()
    expect(await answering).toEqual({ line: `NOT THERE: index.html does not answer whole within 20 seconds. ${held(third)}`, code: CODES.notThere })
  })

  it('refuses an answer that comes packed: nothing is unpacked', async () => {
    const base = await madeServer((_path, response) => void response.writeHead(200, { 'content-encoding': 'gzip' }).end(written({ commit: third })))
    expect(await saidPlain([base, '--built', built], checkout)).toEqual({ line: `NOT THERE: index.html comes packed though it was asked unpacked. ${held(third)}`, code: CODES.notThere })
  })

  it.each([
    ['an escape mark and a line break in the ref', { commit: third, ref: `refs/heads/${mark(27)}[2J${mark(10)}harbour` }],
    ['a commit that begins with a dash', { commit: `-${third.slice(1)}` }],
    ['a ref of ten thousand letters', { commit: third, ref: 'r'.repeat(10_000) }],
  ])('prints nothing of a line at the root with %s', async (_what, lineNames) => {
    const base = await madeServer(site(written(lineNames)))
    const { line, code } = await saidPlain([base, '--built', built], checkout)
    expect(code).toBe(CODES.notThere)
    expect(line).toMatch(/^NOT THERE: index\.html is (?:not the line that the Pages workflow writes|longer than \d+ bytes)\. Held against the commit [0-9a-f]{12} of this checkout\.$/)
  })
})

describe('the addresses that the script asks, by the function that it is handed', () => {
  const { folder: checkout, commits } = madeRepository()
  const index = written({ commit: commits[2] })
  /** Answers every asking with a made site and keeps what was asked. */
  const handed = (asked: string[]) => async (address: string) => {
    asked.push(address)
    return [Buffer.from(address.endsWith('/index.html') ? index : VIEWER)]
  }

  it('--public asks the line at the root of the site that serves the viewer, by its name, and the address of the viewer, and nothing else', async () => {
    const asked: string[] = []
    const { code } = await saidPlain(['--public', '--built', builtFile(VIEWER)], checkout, handed(asked))
    expect(asked).toEqual([`${VIEWER_BASE}/index.html`, VIEWER_ADDRESS])
    expect(code).toBe(CODES.same)
  })

  it('asks plain http of this machine alone', async () => {
    const asked: string[] = []
    await saidPlain(['http://localhost:8/site'], checkout, handed(asked))
    await saidPlain(['http://127.0.0.1:8/site'], checkout, handed(asked))
    expect(asked.filter((address) => address.endsWith('/index.html'))).toEqual(['http://localhost:8/site/index.html', 'http://127.0.0.1:8/site/index.html'])
  })

  it.each([
    ['plain http of another machine', 'http://pages.example.invalid/site'],
    ['a name and a password', `https://name:word${mark(64)}pages.example.invalid/site`],
    ['a query', 'https://pages.example.invalid/site?one=1'],
    ['an empty query', 'https://pages.example.invalid/site?'],
    ['a fragment', 'https://pages.example.invalid/site#part'],
    ['another scheme', 'ftp://pages.example.invalid/site'],
    ['no host', 'https://'],
  ])('refuses an address with %s, in code 4, and asks nothing', async (_what, address) => {
    const asked: string[] = []
    expect(await saidPlain([address], checkout, handed(asked))).toEqual({
      line: 'The address is refused: https alone, or http for 127.0.0.1 and localhost, with no name and password, no query and no fragment.',
      code: CODES.usedWrongly,
    })
    expect(asked).toEqual([])
  })
})
