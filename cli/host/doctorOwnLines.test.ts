import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Report } from './checks'
import { answersBy, arch3d, farServer } from './testing'
import { TRIAL_WAIT_SECONDS } from './tryAgent'
import { doctorWords } from './words'

/** `superglass doctor` pointed at a server that answers anything: every text of an answer stands inside the line of its own check. */

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-doctor-own-lines-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

const char = (...codes: number[]): string => String.fromCodePoint(...codes)

const FIRST = { id: 'drafter', name: 'Drafting agent' }
const SECOND = { id: 'sketcher', name: 'Sketching agent' }
const FAR_FOLDER = '/srv/superglass/no-such-folder-here'

/** A line that would read as a check of its own, were it to begin a line. */
const FORGED = 'ok   Forged agent answers'
/** A line break, that line, an escape mark with a colour, a tab and a mark that turns the direction of writing. */
const HOSTILE = `Plain${char(10)}${FORGED}${char(27)}[32m${char(9)}${char(8238)}words`
/** What is left of it on one line. */
const HELD = `Plain${FORGED}[32mwords`
const HONEST = 'Plain words'

interface Answers {
  health?: object
  list?: object
  first?: object
  second?: object
}

interface Looked {
  url: string
  code: number
  out: string
  err: string
  json: string
  report: Report
  posts: number
}

/** `doctor --try-agent` as lines and as JSON, against a stand-in server whose answers are the honest ones but for `over`. The stand-in says that the agent answers, and starts none. */
async function looked(over: Answers = {}, connect?: object): Promise<Looked> {
  const far = await farServer(
    answersBy({
      'GET /api/health': { ok: true, name: 'arch3d', api: 1, workspace: FAR_FOLDER, diagrams: 7, app: true, ...over.health },
      'GET /api/agent/harnesses': { default: FIRST.id, trial: true, harnesses: [{ ...FIRST, installed: true, ...over.first }, { ...SECOND, installed: true, ...over.second }], ...over.list },
      [`POST /api/agent/harnesses/${FIRST.id}/trial`]: { harness: FIRST.id, kind: 'answers' },
      ...(connect ? { 'GET /api/connect': connect } : {}),
    }),
  )
  try {
    const lines = await arch3d(root, ['doctor', '--server', far.url, '--try-agent'])
    const json = await arch3d(root, ['doctor', '--server', far.url, '--try-agent', '--json'])
    return { url: far.url, code: lines.code, out: lines.out, err: lines.err, json: json.out, report: json.json() as Report, posts: far.asked.filter((request) => request.startsWith('POST ')).length }
  } finally {
    await far.close()
  }
}

/** A mark that nobody sees or that a terminal obeys, by its number: a control but the line break, or a mark of direction. */
const hidden = (code: number): boolean =>
  (code < 32 && code !== 10) || (code >= 127 && code <= 159) || code === 0x61c || code === 0x200e || code === 0x200f || (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069)
const hiddenIn = (text: string): number[] => Array.from(text, (letter) => letter.codePointAt(0) ?? 0).filter(hidden)

/** The lines of the checks, each without its mark of five letters. */
const things = (out: string): string[] => out.split('\n').slice(0, -2)
const says = (report: Report, id: string): string | undefined => report.checks.find((check) => check.id === id)?.says

/** Every place of the two answers that a line of the report says, with a text laid into it. */
const PLACES: ReadonlyArray<[string, (text: string) => Answers]> = [
  ['the name of the first agent', (name) => ({ first: { name } })],
  ['the name of a second agent', (name) => ({ second: { name } })],
  ['the note of an installed agent', (note) => ({ first: { note } })],
  ['the note of an agent that is not installed', (note) => ({ second: { installed: false, note } })],
  ['the note of an agent that nobody is signed in to', (note) => ({ second: { signedOut: true, note } })],
  ['the version of an agent', (version) => ({ first: { version } })],
  ['the sentence about the file of agents', (configError) => ({ list: { configError } })],
  ['the name of the place where the server runs', (placeName) => ({ list: { place: 'hosted', placeName } })],
  ['the workspace', (workspace) => ({ health: { workspace } })],
  ['the count of diagrams', (diagrams) => ({ health: { diagrams } })],
  ['the address that people sign in at', (url) => ({ health: { front: { url, seen: 'signed-in' } } })],
]

describe('a text of the server in the report of doctor', () => {
  it.each(PLACES)('stands inside the line of its own check: %s', async (_, lay) => {
    const [hostile, honest] = [await looked(lay(HOSTILE)), await looked(lay(HONEST))]
    const checks = hostile.report.checks
    // As many lines as checks and two more, each the line of its own check behind its mark.
    expect(hostile.out.split('\n')).toHaveLength(checks.length + 2)
    for (const thing of things(hostile.out)) expect(thing).toMatch(/^(ok {3}|no {3}|\? {4})\S/)
    expect(things(hostile.out).map((thing) => thing.slice(5))).toEqual(checks.map((check) => check.says))
    expect(hostile.out.split('\n').filter((line) => line.startsWith(FORGED))).toEqual([])
    // The streams hold a line break between the lines alone, and no mark that nobody sees.
    expect(hostile.err.split('\n')).toHaveLength(1)
    expect([hiddenIn(hostile.out), hiddenIn(hostile.err), hiddenIn(hostile.json)]).toEqual([[], [], []])
    expect([...checks.map((check) => check.says), hostile.report.reach].filter((said) => said.includes(char(10)))).toEqual([])
    // The same checks with the same marks, the same exit and the same trial as with honest words in that place.
    expect(checks.map(({ id, status }) => [id, status])).toEqual(honest.report.checks.map(({ id, status }) => [id, status]))
    expect([hostile.code, hostile.report.exit, hostile.report.trial]).toEqual([honest.code, honest.report.exit, honest.report.trial])
    expect(hostile.posts).toBe(2)
  })

  it('says the name of the first agent the same in its own line, in the sentence before the trial and in the line of the trial', async () => {
    const { report, err, url } = await looked({ first: { name: HOSTILE } })
    expect(says(report, `agent:${FIRST.id}`)).toBe(`Agent: ${HELD} is installed. The chat starts with this one; one agent is enough.`)
    expect(err).toBe(doctorWords.trialBefore(HELD, url, TRIAL_WAIT_SECONDS))
    expect(says(report, 'trial')).toBe(doctorWords.trialAnswers(HELD))
  })

  it('says a count of diagrams that is no whole number of nought or more as not known', async () => {
    for (const diagrams of [[7], '7', -1, 2.5, null]) expect(says((await looked({ health: { diagrams } })).report, 'workspace')).toBe(`Workspace: ${FAR_FOLDER} (how many diagrams is not known)`)
    expect(says((await looked({ health: { diagrams: 0 } })).report, 'workspace')).toBe(`Workspace: ${FAR_FOLDER} (0 diagrams)`)
  })

  it('says an address to sign in at that is no text as one that the server does not name', async () => {
    const { report, out } = await looked({ health: { front: { url: [HOSTILE], seen: 'signed-in' } } })
    expect(says(report, 'address')).toBe('People sign in at an address that this server does not name')
    expect(out.split('\n').at(-1)).toMatch(/^Reached from: a browser, by whoever signs in at an address that this server does not name; /)
  })
})

describe('an honest text of the server in the report of doctor', () => {
  it('says a name, a version and a note to the letter: an accent, a hyphen, another script, the two joiners and an emoji with its mark', async () => {
    const name = `Atelier d${char(233)}j${char(224)}-vu ${char(0x4e2d, 0x6587)} ${char(0x915, 0x94d, 8205, 0x937)} a${char(8204)}b ${char(0x2764, 65039)}`
    const note = `Install it (atelier.example), then run "atelier login" ${char(0x2764, 65039)}.`
    const { report, out, err, url } = await looked({ first: { name, version: '2.1.0 (build 7)', note }, second: { name, installed: false, note } })
    expect(says(report, `agent:${FIRST.id}`)).toBe(`Agent: ${name} is installed, version 2.1.0 (build 7). The chat starts with this one; one agent is enough. ${note}`)
    expect(says(report, `agent:${SECOND.id}`)).toBe(`Agent: ${name} is not installed. ${note}`)
    expect(things(out)).toContain(`ok   ${name} answers`)
    expect(err).toBe(doctorWords.trialBefore(name, url, TRIAL_WAIT_SECONDS))
  })

  it('says a workspace with blanks and accents whole, as long as a path may be', async () => {
    const workspace = `/srv/${`dossier d${char(233)}j${char(224)} vu/`.repeat(256)}`.slice(0, 4096)
    expect(Array.from(workspace)).toHaveLength(4096)
    expect(says((await looked({ health: { workspace } })).report, 'workspace')).toBe(`Workspace: ${workspace} (7 diagrams)`)
  })

  /** A folder of the row that a server names as its workspace: it is found as of this computer, and its line says the name as `said`. */
  async function foundHere(folder: string, said: string): Promise<void> {
    const workspace = path.join(root, folder)
    await mkdir(workspace)
    const { report } = await looked({ health: { workspace } }, { reach: 'local', open: [] })
    expect(report.here).toBe(true)
    expect(says(report, 'workspace')).toBe(`Workspace: ${path.join(root, said)} (7 diagrams)`)
    expect(says(report, 'writable')).toBe(doctorWords.writable)
    expect(says(report, 'tabs')).toBe(doctorWords.openTabs(0))
  }

  it('finds a workspace of this computer with a blank and an accent in its name, and says the name to the letter', async () => {
    const folder = `dossier d${char(233)}j${char(224)} vu`
    await foundHere(folder, folder)
  })

  // Windows names no folder with a tab.
  it.skipIf(process.platform === 'win32')('finds a workspace of this computer with a tab in its name, and says the name without the tab', async () => {
    await foundHere(`with${char(9)}tab`, 'withtab')
  })
})
