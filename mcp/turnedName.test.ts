import { renameSync } from 'node:fs'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { IMPORT_WORDS } from '../src/api/traces'
import { box, drawn } from '../src/drawio/testing/file'
import { drawioSource, fileSource, FROM_DRAWIO, FROM_FILE, importSource } from './server'

/**
 * A name, or a folder above it, that is turned into a link while a tool reads the file at a path: `fileSource`
 * ("fromFile"), `drawioSource` ("fromDrawio") and `importSource` ("import" of run_scenario). The row makes the
 * turn itself, once, right before one asking of the disk, and tries every such moment of a reading in turn. The
 * link leads to a file that ends otherwise: whenever the turn comes, that file is not read.
 */

/** What the rows hold of the disk: every asking of it as a moment, in its order, and the turn that is made right before one of them. */
const disk = vi.hoisted(() => ({ moments: [] as string[], turnBefore: -1, turn: (): void => {} }))

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  type Asked = (...all: unknown[]) => Promise<unknown>
  const moment = (what: string): void => {
    if (disk.moments.push(what) - 1 === disk.turnBefore) disk.turn()
  }
  const asked = (what: 'stat' | 'lstat' | 'realpath'): Asked => (...all) => {
    moment(what)
    return (real[what] as Asked)(...all)
  }
  const open: Asked = async (...all) => {
    moment('open')
    const handle = (await (real.open as Asked)(...all)) as { read: Asked; stat: Asked }
    const [read, stat] = [handle.read.bind(handle), handle.stat.bind(handle)]
    handle.read = (...some) => {
      moment('a read of the open file')
      return read(...some)
    }
    handle.stat = (...some) => {
      moment('the open file asked what it is')
      return stat(...some)
    }
    return handle
  }
  const stood = { ...real, stat: asked('stat'), lstat: asked('lstat'), realpath: asked('realpath'), open }
  return { ...stood, default: stood }
})

let dir: string
let cases = 0

/** What a row writes under the name that is asked for, and behind the link: a drawing of one shape and one of two, a trace and another. */
const DRAWINGS = { held: drawn(box('a', 'Alpha', 0, 0)), behind: drawn(box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0)) }
const TRACES = { held: '{"held":1}', behind: '{"behind":2}' }

/** A door, with what it answers of the file that was asked for and of the one behind the link, and the sentence of its ending. */
interface Door {
  key: string
  ending: string
  name: string
  holds: { held: string; behind: string }
  /** What the door says of the file at the path: the first line of what it made, the text that it read, or its refusal. */
  read: (file: string) => Promise<string>
  answers: { held: string; behind: string }
}

const firstLine = (reading: Promise<{ lines: string[] }>): Promise<string> => reading.then((made) => made.lines[0], (error: Error) => error.message)
const READ = (shapes: string): string => `Read “plan.drawio”: 1 page, ${shapes}, 0 connectors.`
const DRAWING_ANSWERS = { held: READ('1 shape'), behind: READ('2 shapes') }

const DOORS: Door[] = [
  { key: 'fromFile', ending: FROM_FILE.ending(), name: 'plan.drawio', holds: DRAWINGS, read: (file) => firstLine(fileSource(dir, file, dir)), answers: DRAWING_ANSWERS },
  { key: 'fromDrawio', ending: FROM_DRAWIO.ending, name: 'plan.drawio', holds: DRAWINGS, read: (file) => firstLine(drawioSource(dir, file, dir)), answers: DRAWING_ANSWERS },
  { key: 'import', ending: IMPORT_WORDS.ending, name: 'run.json', holds: TRACES, read: (file) => importSource(dir, { path: file }, dir).then((read) => read.text, (error: Error) => error.message), answers: TRACES },
]

/** Where a turn is made: at the name itself, or at the folder above it. */
type Turned = 'the name' | 'a folder above it'

/**
 * A folder of one case: the file that is asked for at `asked`, and beside it the link that takes its place at the
 * turn, which leads to a file of another ending. Where a folder is turned, the folder that takes its place holds
 * that link under the name that is asked for.
 */
async function laid(folder: string, door: Door, turned: Turned): Promise<{ asked: string; turn: () => void }> {
  const root = path.join(dir, folder)
  await mkdir(path.join(root, 'in'), { recursive: true })
  await writeFile(path.join(root, 'other.bin'), door.holds.behind)
  const asked = path.join(root, 'in', door.name)
  await writeFile(asked, door.holds.held)
  const [stands, waits] = turned === 'the name' ? [asked, path.join(root, 'in', 'waits.lnk')] : [path.join(root, 'in'), path.join(root, 'waits.lnk')]
  if (turned === 'the name') await symlink(path.join(root, 'other.bin'), waits)
  else {
    await mkdir(path.join(root, 'second'))
    await symlink(path.join(root, 'other.bin'), path.join(root, 'second', door.name))
    await symlink(path.join(root, 'second'), waits)
  }
  return {
    asked,
    turn: () => {
      renameSync(stands, `${stands}.was`)
      renameSync(waits, stands)
    },
  }
}

/** What a door says of the file where the turn is made right before the moment of that number: no turn at -1. */
async function readWithATurn(door: Door, turned: Turned, before: number): Promise<{ said: string; asked: string; moments: string[] }> {
  const { asked, turn } = await laid(`case-${(cases += 1)}`, door, turned)
  Object.assign(disk, { moments: [], turnBefore: before, turn })
  const said = await door.read(asked)
  return { said, asked, moments: disk.moments }
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-turned-'))
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe.each(DOORS)('a file at a path of "$key" while its name is turned into a link to a file of another ending', (door) => {
  it.each<Turned>(['the name', 'a folder above it'])('is read or refused, and the file behind the link is never read, at whichever asking of the disk %s is turned', async (turned) => {
    const whole = await readWithATurn(door, turned, -1)
    expect(whole.said).toBe(door.answers.held)
    expect(whole.moments.length).toBeGreaterThanOrEqual(6)
    const readThrough: string[] = []
    for (let before = 0; before < whole.moments.length; before += 1) {
      const { said, asked } = await readWithATurn(door, turned, before)
      if (said === door.answers.behind) readThrough.push(`before ${whole.moments[before]} (${before})`)
      else expect([door.answers.held, door.ending, IMPORT_WORDS.noFile(asked)], `before ${whole.moments[before]} (${before})`).toContain(said)
    }
    expect(readThrough).toEqual([])
  })

  it('a link that stands before the reading begins is refused in the sentence of the ending', async () => {
    expect((await readWithATurn(door, 'the name', 0)).said).toBe(door.ending)
    expect((await readWithATurn(door, 'a folder above it', 0)).said).toBe(door.ending)
  })

  it('is opened once: what tells the file and what is read of it come from the one open file', async () => {
    const { moments } = await readWithATurn(door, 'the name', -1)
    expect(moments.filter((moment) => moment === 'open')).toEqual(['open'])
  })
})
