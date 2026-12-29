import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { readOrigin } from '../../src/extend/packs/origin'
import { readPackSource } from '../../src/extend/packs/source'
import type { PackSource } from '../../src/extend/packs/source'
import { lookAt } from './look'
import type { LookedPack } from './look'
import { HELLO } from './testing/laid'
import { lies } from './testing/trees'
import { removePack, startInstall, WRITE_SAYS, writePack } from './write'
import type { CameFrom, Written } from './write'

/**
 * An install holds `packs/` open while it writes a pack, and with it `packs/.origin` and the folder in
 * `packs/.removed` that it moves things into: the pack, its note and what moves aside lie in the folders that were
 * opened. A pack lands, and a note is written, only while those folders still stand under their names.
 */

/** What a row does right before the numbered call that changes the disk or opens something, or right before each of them (`each`), and how many there were; `landed` is run once, right after the rename that lands a pack. `byPath`: the system does not name the files of an opened folder. */
const disk = vi.hoisted(() => ({ calls: 0, at: null as number | null, act: () => {}, each: null as (() => void) | null, landed: null as (() => void) | null, byPath: false }))
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs')>()
  const told = <A extends unknown[], R>(call: (...handed: A) => R) => (...handed: A): R => {
    disk.calls += 1
    disk.each?.()
    if (disk.calls === disk.at) disk.act()
    return call(...handed)
  }
  const renameSync = told((from: string, to: string): void => {
    real.renameSync(from, to)
    const { landed } = disk
    if (landed === null || !/\.incoming-[0-9a-f]{12}$/.test(from)) return
    disk.landed = null
    landed()
  })
  const lstatSync = (...handed: unknown[]): unknown => {
    if (disk.byPath && /^\/proc\/self\/fd\/\d+\/\.$/.test(String(handed[0])) && (handed[1] as { bigint?: boolean } | undefined)?.bigint === true) throw Object.assign(new Error('none'), { code: 'ENOENT' })
    return (real.lstatSync as (...all: unknown[]) => unknown)(...handed)
  }
  return {
    ...real,
    lstatSync,
    renameSync,
    openSync: told(real.openSync as (...handed: unknown[]) => number),
    mkdirSync: told(real.mkdirSync as (...handed: unknown[]) => unknown),
    writeFileSync: told(real.writeFileSync as (...handed: unknown[]) => void),
    unlinkSync: told(real.unlinkSync),
    rmdirSync: told(real.rmdirSync as (...handed: unknown[]) => void),
  }
})
const real = await vi.importActual<typeof import('node:fs')>('node:fs')

const NOW = new Date('2026-12-12T10:15:00.000Z')
const CAME: CameFrom = { from: readPackSource('octo/shapes@main') as PackSource, folder: 'packs/uml', commit: '1a2b3c4d'.repeat(5) }
const NOT_KEPT = { ok: true, moved: null, originNotKept: true }

let root: string
let made = 0

beforeAll(() => {
  root = real.mkdtempSync(path.join(tmpdir(), 'pack-held-'))
})

afterEach(() => {
  Object.assign(disk, { calls: 0, at: null, act: () => {}, each: null, landed: null, byPath: false })
})

afterAll(() => {
  real.rmSync(root, { recursive: true, force: true })
})

function fresh(name: string): string {
  const folder = path.join(root, `${name}-${(made += 1)}`)
  real.mkdirSync(folder)
  return folder
}

/** The example pack as a look shows it, under a name of its own. */
function hello(name: string): LookedPack {
  const folder = path.join(fresh('from'), 'hello')
  real.cpSync(HELLO, folder, { recursive: true })
  const small = path.join(folder, 'superglass-pack.json')
  real.writeFileSync(small, JSON.stringify({ ...(JSON.parse(real.readFileSync(small, 'utf8')) as object), name }))
  const look = lookAt(folder)
  if ('refused' in look) throw new Error(look.refused)
  return look.packs[0]
}

const install = (workspace: string, pack: LookedPack, replaces: string | null = null): Promise<Written> => writePack(startInstall(workspace), pack, replaces, NOW, CAME)
const originOf = (workspace: string): string => path.join(workspace, 'packs', '.origin')

/** A workspace where the pack stands with its note, and one pack was replaced before. */
async function standing(): Promise<string> {
  const workspace = fresh('ws')
  expect(await install(workspace, hello('First'))).toMatchObject({ ok: true })
  expect(await install(workspace, hello('Second'), 'hello')).toMatchObject({ ok: true })
  return workspace
}

/** Moves a folder of the workspace away and lays a link to a folder of another place under its name; answers where the folder lies now. */
function linkInPlaceOf(folder: string, to: string): string {
  const away = path.join(fresh('away'), 'kept')
  real.renameSync(folder, away)
  real.symlinkSync(to, folder)
  return away
}

/** Every name under a folder and the folder itself, each by its number and the moment it last changed: what was made there and taken away again shows too. */
const untouched = (folder: string): string[] => ['.', ...(real.readdirSync(folder, { recursive: true }) as string[]).sort()].map((name) => {
  const { ino, ctimeNs, mtimeNs } = real.lstatSync(path.join(folder, name), { bigint: true })
  return `${name} ${ino} ${ctimeNs} ${mtimeNs}`
})

/** What another place holds when a link to it takes the place of a folder: the names that the folder holds at that moment, or none. */
const OUTSIDE = ['the same names', 'no name'] as const

/** Runs a step on a new workspace once for each call that it makes, with a link in the place of a folder right before that call, and holds what the link leads to untouched. */
async function whicheverCall<T>(place: string, calls: number, step: (workspace: string) => Promise<T>, then: (answer: T) => void): Promise<void> {
  for (const holds of OUTSIDE) {
    for (let at = 1; at <= calls; at += 1) {
      const workspace = await standing()
      const folder = path.join(workspace, place)
      const outside = fresh('outside')
      let before: string[] | null = null
      Object.assign(disk, { calls: 0, at, act: () => {
        if (holds === 'the same names') real.cpSync(folder, outside, { recursive: true })
        before = untouched(outside)
        linkInPlaceOf(folder, outside)
      } })
      const answer = await step(workspace)
      disk.at = null
      if (before !== null) expect(untouched(outside), `${holds}, before call ${at} of ${calls}`).toEqual(before)
      then(answer)
    }
  }
}

/** Rows for a system that names the files of an opened folder; elsewhere they are named by the folder's path (../keptFolder.ts). */
const whereFoldersAreHeld = describe.skipIf(!real.existsSync('/proc/self/fd'))

whereFoldersAreHeld('an install keeps to the folders that it opened', () => {
  it.each(['packs', 'packs/.origin', 'packs/.removed'])('leaves everything outside of the workspace as it is, whichever call finds a link in the place of %s', async (place) => {
    const third = hello('Third')
    const counted = await standing()
    disk.calls = 0
    expect(await install(counted, third, 'hello')).toMatchObject({ ok: true })
    const { calls } = disk
    expect(calls).toBeGreaterThan(20)
    const answers = new Set<string>()
    await whicheverCall(place, calls, (workspace) => install(workspace, third, 'hello'), (answer) => {
      answers.add(answer.ok ? (answer.originNotKept ? 'without its note' : 'whole') : answer.said)
    })
    expect(answers.size).toBeGreaterThan(1)
  })

  it('leaves everything outside as it is where a pack is taken out while a link stands in the place of packs/.origin', async () => {
    const counted = await standing()
    disk.calls = 0
    expect(await removePack(counted, 'hello', async () => true, NOW)).toMatchObject({ ok: true })
    const { calls } = disk
    await whicheverCall('packs/.origin', calls, (workspace) => removePack(workspace, 'hello', async () => true, NOW), (answer) => {
      expect(answer).toMatchObject({ ok: true })
    })
  })

  it('lets every folder go at its end: after an install, a refused one and a removal the same files are open as before', async () => {
    const open = (): number => real.readdirSync('/proc/self/fd').length
    const workspace = await standing()
    const [third, fourth] = [hello('Third'), hello('Fourth')]
    const before = open()
    expect(await install(workspace, third, 'hello')).toMatchObject({ ok: true })
    expect(await install(workspace, fourth)).toEqual({ ok: false, said: WRITE_SAYS.moved })
    // The disk refuses the step that follows the move of the old note.
    disk.each = () => {
      if (real.existsSync(path.join(originOf(workspace), 'hello.json'))) return
      disk.each = null
      throw Object.assign(new Error('full'), { code: 'ENOSPC' })
    }
    expect(await install(workspace, fourth, 'hello')).toEqual({ ok: false, said: WRITE_SAYS.disk('ENOSPC') })
    expect(await removePack(workspace, 'hello', async () => true, NOW)).toMatchObject({ ok: true })
    expect(open()).toBe(before)
  })
})

describe.each([
  ['by the opened folder', false],
  ['by the path of the folder', true],
])('a pack lands, and its note is written, while its folders stand under their names, on a system that names files %s', (_named, byPath) => {
  it('lands nothing where a link stands in the place of packs/ before the pack lands', async () => {
    disk.byPath = byPath
    const workspace = fresh('ws')
    const outside = fresh('outside')
    // Once packs/.origin was made, right before it is opened.
    disk.each = () => {
      if (!real.existsSync(originOf(workspace))) return
      disk.each = null
      linkInPlaceOf(path.join(workspace, 'packs'), outside)
    }
    expect(await install(workspace, hello('First'))).toEqual({ ok: false, said: WRITE_SAYS.moved })
    expect(disk.each).toBeNull()
    expect(lies(outside)).toEqual([])
  })

  it.each(['packs', 'packs/.origin'])('lets the pack stand without its note where another folder stands in the place of %s once the pack landed', async (place) => {
    disk.byPath = byPath
    const workspace = fresh('ws')
    const outside = fresh('outside')
    let away = ''
    disk.landed = () => {
      away = linkInPlaceOf(path.join(workspace, place), outside)
    }
    expect(await install(workspace, hello('First'))).toEqual(NOT_KEPT)
    expect(lies(outside)).toEqual([])
    expect(lies(away).filter((name) => name.includes('hello.json'))).toEqual([])
    const packs = place === 'packs' ? away : path.join(workspace, 'packs')
    expect(real.existsSync(path.join(packs, 'hello', 'superglass-pack.json'))).toBe(true)
  })
})

describe('the folder of the notes', () => {
  it('is made before the pack lands, and taken away where the pack does not land', async () => {
    const workspace = fresh('ws')
    let stood: string[] = []
    disk.landed = () => {
      stood = real.readdirSync(path.join(workspace, 'packs')).sort()
    }
    expect(await install(workspace, hello('First'))).toEqual({ ok: true, moved: null })
    expect(stood).toEqual(['.origin', 'hello'])
    const read = readOrigin(real.readFileSync(path.join(originOf(workspace), 'hello.json'), 'utf8'))
    expect(read).toMatchObject({ ok: true, origin: CAME })

    const refused = fresh('ws')
    const pack = hello('First')
    // The name of the pack is taken once packs/.origin was made.
    disk.each = () => {
      if (!real.existsSync(originOf(refused))) return
      disk.each = null
      real.writeFileSync(path.join(refused, 'packs', 'hello'), 'in the way')
    }
    expect(await install(refused, pack)).toEqual({ ok: false, said: WRITE_SAYS.moved })
    expect(disk.each).toBeNull()
    expect(lies(path.join(refused, 'packs'))).toEqual(['hello 10'])
  })

  it('takes the note of a pack in a workspace that is reached through a link', async () => {
    const workspace = fresh('ws')
    const link = path.join(fresh('links'), 'ws')
    real.symlinkSync(workspace, link)
    expect(await install(link, hello('First'))).toEqual({ ok: true, moved: null })
    const again = await install(link, hello('Second'), 'hello')
    expect(again).toMatchObject({ ok: true })
    expect(again.ok && again.moved?.startsWith(path.join(link, 'packs', '.removed'))).toBe(true)
    expect(real.readdirSync(originOf(workspace))).toEqual(['hello.json'])
  })

  // A user who may do everything opens the folder all the same.
  it.skipIf(process.getuid?.() === 0)('may not be opened: no pack lands beside an old note there, and one with no old note lands without a note', async () => {
    const workspace = await standing()
    const alone = fresh('ws')
    real.mkdirSync(originOf(alone), { recursive: true })
    for (const folder of [workspace, alone]) real.chmodSync(originOf(folder), 0o300)
    try {
      const before = lies(path.join(workspace, 'packs', 'hello'))
      expect(await install(workspace, hello('Third'), 'hello')).toEqual({ ok: false, said: WRITE_SAYS.disk('EACCES') })
      expect(lies(path.join(workspace, 'packs', 'hello'))).toEqual(before)
      expect(await install(alone, hello('First'))).toEqual(NOT_KEPT)
    } finally {
      for (const folder of [workspace, alone]) real.chmodSync(originOf(folder), 0o700)
    }
  })
})
