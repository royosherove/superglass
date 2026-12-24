import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { keepTake } from '../server/recordings'
import type { ListedTake } from '../server/recordings'
import { KEPT_BY_A_SERVER, recordingsListed } from '../server/recordingsOfDrawing'
import { SAYS } from '../server/recordingsRoute'
import { exportOptions } from './commands/output'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * `export --what recording`: the list of the recordings that a server keeps of a drawing, run in-process
 * against a server of these cases on a workspace of their own, in which five recordings are kept.
 */

/**
 * How many servers were started: by these cases, and by a command that starts one for an export. Where the cases
 * name a folder with no app, the server that a command starts for one export is given that folder, so that a
 * case holds the same on a checkout whose app is built and on one whose app is not.
 */
const servers = vi.hoisted(() => ({ started: 0, noApp: '' }))

vi.mock('../server', async (importOriginal) => {
  const real = await importOriginal<typeof import('../server')>()
  const startServer: typeof real.startServer = (asked = {}) => {
    servers.started += 1
    const forOneExport = servers.noApp !== '' && asked.watch === false
    return real.startServer(forOneExport ? { ...asked, appDir: servers.noApp } : asked)
  }
  return { ...real, startServer }
})

let root: string
let dir: string
let running: RunningServer

async function command(args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** The list asked of the server of these cases, with what stands beside it. */
const listed = (...beside: string[]): ReturnType<typeof command> => command(['export', 'canal-basin', '--what', 'recording', '--format', 'md', '--out', '-', ...beside, '--server', running.url])

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'recording-list-command-'))
  dir = path.join(root, 'ws')
  const appDir = path.join(root, 'app')
  await mkdir(dir)
  await mkdir(appDir)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir, port: 0, appDir, agents: false })
  expect((await command(['new', 'Canal basin', '--server', running.url])).code).toBe(EXIT.ok)
  for (const [name, second] of [['Canal basin', 1], ['Canal basin', 2], ['Canal basin', 3], ['Tow path', 4], ['Tow path', 5]] as const) {
    keepTake(dir, new Uint8Array(2048), { name, made: `2026-05-17T09:30:0${second}.000Z`, ms: 2500 })
  }
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('export --what recording', () => {
  it('prints the list of the drawing’s recordings as the server writes it', async () => {
    const list = await listed()
    expect(list.code).toBe(EXIT.ok)
    expect(list.out).toBe(recordingsListed(dir, 'Canal basin'))
    expect(list.out.split('\n').filter((line) => line.startsWith('- '))).toHaveLength(3)
    expect(list.out).toContain('2 more recordings are kept under other names of a drawing.')
  })

  it('refuses an option beside it by its flag', async () => {
    const ofARun = await listed('--scenario', 'A busy day')
    expect(ofARun.code).toBe(EXIT.refused)
    expect(ofARun.err).toContain('The list of kept recordings is of the drawing, not of a run: leave --scenario out.')
    const other = await listed('--phase', 'Next year')
    expect(other.code).toBe(EXIT.refused)
    expect(other.err).toContain('The list of kept recordings takes no option: leave --phase out.')
    expect(ofARun.out + other.out).toBe('')
  })

  it('has the list and the kinds of a film: any other format is refused in the sentence of the table before the server is asked', async () => {
    const picture = await command(['export', 'canal-basin', '--what', 'recording', '--format', 'png', '--out', '-', '--server', running.url])
    expect(picture.code).toBe(EXIT.usage)
    expect(picture.err).toContain('--what recording: A kept recording is exported as md, mp4, gif or webm, not as png.')
  })

  it('is refused on a folder with no server: nothing is kept there, and the sentence says how a server is started', async () => {
    const alone = await command(['export', 'canal-basin', '--what', 'recording', '--format', 'md', '--out', '-', '--dir', dir])
    expect(alone.code).toBe(EXIT.refused)
    expect(alone.err).toContain(KEPT_BY_A_SERVER)
    expect(alone.out).toBe('')
  })

  it('is said in the help: the list and the film in the entry, its line of md and an example of each', async () => {
    const help = (await command(['export', '--help'])).out
    expect(help).toContain('--what recording                 the recordings that the server keeps of the drawing, the one made last')
    expect(help).toContain('document or recording: written directly, no browser needed')
    expect(help).toContain('export ticket-line --what recording --format md --out -')
    expect(help).toMatch(/export ticket-line --what recording --option take=[0-9a-f]{32} --out \S+\.mp4/)
    // The room of the block of --what: no line of the entry is longer than the longest that stood there.
    const lines = help.split('\n')
    const entry = lines.slice(lines.findIndex((line) => line.startsWith('  --what recording')), lines.findIndex((line) => line.startsWith('  --what open-factory')))
    expect(entry).toHaveLength(5)
    expect(Math.max(...entry.map((line) => line.length))).toBeLessThanOrEqual(109)
    for (const said of ['mp4', 'gif', 'webm', '--option take=<name>']) expect(entry.join('\n')).toContain(said)
  })
})

describe('export --what recording as a film, asked of a server whose app is not built', () => {
  let bare: RunningServer
  let kept: ListedTake
  let wrote: string

  /** A film of the drawing asked of that server, with what stands beside it. */
  const film = (kind: string, ...beside: string[]): ReturnType<typeof command> => command(['export', 'lock-gates', '--what', 'recording', '--out', path.join(wrote, `film.${kind}`), ...beside, '--server', bare.url])

  beforeAll(async () => {
    const [folder, noApp] = [path.join(root, 'ws-film'), path.join(root, 'no-app')]
    wrote = path.join(root, 'wrote')
    for (const made of [folder, noApp, wrote]) await mkdir(made)
    servers.noApp = noApp
    bare = await startServer({ dir: folder, port: 0, appDir: noApp, agents: false })
    expect((await command(['new', 'Lock gates', '--server', bare.url])).code).toBe(EXIT.ok)
    const listed = keepTake(folder, new Uint8Array(2048), { name: 'Lock gates', made: '2026-08-09T07:11:00.000Z', ms: 2500 })
    if (typeof listed === 'string') throw new Error(`The recording was not kept: ${listed}.`)
    kept = listed
  })

  afterAll(async () => {
    servers.noApp = ''
    await bare.close()
  })

  it.each(['mp4', 'gif', 'webm'])('reaches the server with its kind and the name of a recording, and passes every check there: %s', async (kind) => {
    const asked = await film(kind, '--option', `take=${kept.take}`)
    expect(asked.code).not.toBe(EXIT.ok)
    expect(asked.err).toContain(`A ${kind} export is rendered by the web app, which has not been built yet.`)
  })

  it('is refused in the sentence of the server where take is no name of a recording', async () => {
    const asked = await film('webm', '--option', 'take=the-last-one')
    expect(asked.code).toBe(EXIT.refused)
    expect(asked.err).toContain('--option take must be the name that the list of kept recordings gives a recording.')
    expect(asked.err).not.toContain('options.take')
  })

  it.each([
    ['all digits', '70412958316027495831604729158362'],
    ['digits around one e', '5129e038471625093847162509384716'],
    ['digits after noughts', '00412958316027495831604729158362'],
  ])('takes a name of %s as a name: no recording of that name is kept', async (_letters, name) => {
    const asked = await film('webm', '--option', `take=${name}`)
    expect(asked.err).toContain(SAYS['no-take'])
    expect(asked.code).toBe(EXIT.notFound)
  })

  it('is refused on a folder with no server in the sentence that says how one is started, and no server is started for it', async () => {
    const before = servers.started
    const alone = await command(['export', 'canal-basin', '--what', 'recording', '--out', path.join(wrote, 'alone.webm'), '--dir', dir])
    expect(alone.code).toBe(EXIT.refused)
    expect(alone.err).toContain(KEPT_BY_A_SERVER)
    expect(servers.started).toBe(before)
  })

  it('leaves every other export on a folder with no server as it was: a server is started for the one export', async () => {
    const before = servers.started
    const clip = await command(['export', 'canal-basin', '--out', path.join(wrote, 'clip.webm'), '--dir', dir])
    expect(clip.code).not.toBe(EXIT.ok)
    expect(servers.started).toBe(before + 1)
  })
})

describe('the options of an export, where --option names a recording', () => {
  /** What the command hands on for these words of --option. */
  const handedOn = (option: string[], command = 'export'): Record<string, unknown> => exportOptions({ values: { option }, positionals: [] }, command)

  it.each(['70412958316027495831604729158362', '5129e038471625093847162509384716', '00412958316027495831604729158362', '7', '1e999', '-0'])('hands a name on as the letters that were typed: %s', (name) => {
    expect(handedOn([`take=${name}`])).toEqual({ take: name })
  })

  it('hands on the last name of several', () => {
    expect(handedOn(['take=11', 'take.of=1', 'take=22'])).toEqual({ take: '22' })
    expect(handedOn([' take =33'])).toEqual({ take: '33' })
  })

  it('leaves a name inside quotes as it is read, without the quotes', () => {
    expect(handedOn(['take="70412958316027495831604729158362"'])).toEqual({ take: '70412958316027495831604729158362' })
  })

  it.each([
    ['take=true', true],
    ['take=null', null],
    ['take=[7]', [7]],
    ['take={"name":7}', { name: 7 }],
  ])('leaves a take that reads as no number what it reads as: %s', (option, read) => {
    expect(handedOn([option])).toEqual({ take: read })
  })

  it('reads every other key as before, and a take of the command screenshot too', () => {
    expect(handedOn(['duration=4', 'perLayer=false', 'viewport.width=1200', 'quality=0.9'])).toEqual({ duration: 4, perLayer: false, viewport: { width: 1200 }, quality: 0.9 })
    expect(handedOn(['take=7', 'width=800'], 'screenshot')).toEqual({ take: 7, width: 800 })
  })
})
