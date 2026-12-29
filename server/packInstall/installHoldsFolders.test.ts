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
import type { CameFrom, Removed, Written } from './write'

/**
 * An install holds `packs/` open while it writes a pack, and with it the folder that it unpacks into with the
 * folders in it, `packs/.origin` and the folder in `packs/.removed` that it moves things into: the pack, its note
 * and what moves aside lie in the folders that were opened. A pack lands, and a note is written, only while those
 * folders still stand under their names. A removal holds `packs/` and the folder that takes the pack in the same way.
 */

/**
 * What a row does right before the numbered call that changes the disk or opens something, or right before each of
 * them (`each`, handed the path of the call), and how many there were; `landed` is run once, right after the rename
 * that lands a pack. `byPath`: the system does not name the files of an opened folder. `moves`: what the system
 * moves of the folders that an install unpacks into, `closed` for one that is not open and holds none that is.
 * `closes`: false for a system that answers an error once it closed a folder. `looks`: how often it was asked which
 * folder an opened one is, and `unseen` the one of these that it answers with an error. `renumbers`: the disk gives
 * the folder that lands another number as it is renamed, as some network disks do; `turned` is the number it had.
 */
const AS_IT_IS = vi.hoisted(() => ({ calls: 0, at: null as number | null, act: () => {}, each: null as ((file: string) => void) | null, landed: null as (() => void) | null, byPath: false, moves: 'any' as 'any' | 'closed' | 'none', closes: true, looks: 0, unseen: 0, renumbers: false, turned: null as bigint | null }))
const disk = vi.hoisted(() => ({ ...AS_IT_IS }))
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs')>()
  const told = <A extends unknown[], R>(call: (...handed: A) => R) => (...handed: A): R => {
    disk.calls += 1
    disk.each?.(String(handed[0]))
    if (disk.calls === disk.at) disk.act()
    return call(...handed)
  }
  const isOpen = (folder: string): boolean => {
    const lies = real.realpathSync(folder)
    return real.readdirSync('/proc/self/fd').some((handle) => {
      // The list was read through a folder that is closed by now.
      const open = real.existsSync(`/proc/self/fd/${handle}`) ? real.readlinkSync(`/proc/self/fd/${handle}`, { encoding: 'utf8' }) : ''
      return open === lies || open.startsWith(`${lies}/`)
    })
  }
  const renameSync = told((from: string, to: string): void => {
    const lands = /\.incoming-[0-9a-f]{12}$/.test(from)
    if (lands && (disk.moves === 'none' || (disk.moves === 'closed' && isOpen(from)))) throw Object.assign(new Error('in use'), { code: 'EBUSY' })
    real.renameSync(from, to)
    if (lands && disk.renumbers) disk.turned = real.lstatSync(to, { bigint: true }).ino
    const { landed } = disk
    if (landed === null || !lands) return
    disk.landed = null
    landed()
  })
  const lstatSync = (...handed: unknown[]): unknown => {
    if (/^\/proc\/self\/fd\/\d+\/\.$/.test(String(handed[0])) && (handed[1] as { bigint?: boolean } | undefined)?.bigint === true) {
      disk.looks += 1
      if (disk.byPath || disk.looks === disk.unseen) throw Object.assign(new Error('none'), { code: 'ENOENT' })
    }
    const seen = (real.lstatSync as (...all: unknown[]) => unknown)(...handed) as { ino: unknown } | undefined
    if (seen !== undefined && disk.turned !== null && seen.ino === disk.turned) seen.ino = disk.turned + 1n
    return seen
  }
  const closeSync = (handle: number): void => {
    const folder = real.fstatSync(handle).isDirectory()
    real.closeSync(handle)
    if (folder && !disk.closes) throw Object.assign(new Error('not closed'), { code: 'EIO' })
  }
  return {
    ...real,
    closeSync,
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
  Object.assign(disk, AS_IT_IS)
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
const takeOut = (workspace: string): Promise<Removed> => removePack(workspace, 'hello', async () => true, NOW)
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

/** The new folder that an install unpacks into, and the new one in `packs/.removed` that takes a pack; a name that none bears before it is made. */
const unpacksInto = (workspace: string): string => path.join('packs', real.readdirSync(path.join(workspace, 'packs')).find((name) => name.startsWith('.incoming-')) ?? '.incoming-')
const takesAside = (workspace: string): string => path.join('packs', '.removed', real.readdirSync(path.join(workspace, 'packs', '.removed')).toSorted()[1] ?? 'none')
const UNPACKED = ['the folder that it unpacks into', 'the icons in that folder', 'the shapes in that folder'] as const
const PLACES: Record<string, string | ((workspace: string) => string)> = {
  'packs': 'packs',
  'packs/.origin': 'packs/.origin',
  'packs/.removed': 'packs/.removed',
  'the new folder in packs/.removed': takesAside,
  [UNPACKED[0]]: unpacksInto,
  [UNPACKED[1]]: (workspace) => path.join(unpacksInto(workspace), 'icons'),
  [UNPACKED[2]]: (workspace) => path.join(unpacksInto(workspace), 'shapes'),
}
const placeIn = (workspace: string, place: string): string => {
  const named = PLACES[place]
  return path.join(workspace, typeof named === 'string' ? named : named(workspace))
}

/**
 * Runs a step on a new workspace once for each call that it makes, with a link in the place of a folder right before
 * that call where the folder stands by then, and holds what the link leads to untouched. `refused`: the disk refuses
 * that call too, so that the step is undone; what is taken away then can only be a name that lies there too.
 */
async function whicheverCall<T>(place: string, calls: number, step: (workspace: string) => Promise<T>, then: (answer: T) => void, refused = false): Promise<void> {
  for (const holds of refused ? OUTSIDE.slice(0, 1) : OUTSIDE) {
    for (let at = 1; at <= calls; at += 1) {
      const workspace = await standing()
      const outside = fresh('outside')
      let before: string[] | null = null
      Object.assign(disk, { calls: 0, at, act: () => {
        const folder = placeIn(workspace, place)
        if (!real.existsSync(folder)) return
        if (holds === 'the same names') real.cpSync(folder, outside, { recursive: true })
        before = untouched(outside)
        linkInPlaceOf(folder, outside)
        if (refused) throw Object.assign(new Error('full'), { code: 'ENOSPC' })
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
  it.each(Object.keys(PLACES))('leaves everything outside of the workspace as it is, whichever call finds a link in the place of %s', async (place) => {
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
    await whicheverCall(place, calls, (workspace) => install(workspace, third, 'hello'), () => {}, true)
  })

  it.each(UNPACKED)('takes away nothing of another place that a link in the place of %s leads to, on a system that names files by the path of the folder', async (place) => {
    const third = hello('Third')
    disk.byPath = true
    const counted = await standing()
    disk.calls = 0
    expect(await install(counted, third, 'hello')).toMatchObject({ ok: true })
    await whicheverCall(place, disk.calls, (workspace) => install(workspace, third, 'hello'), () => {}, true)
  })

  it.each(['packs', 'packs/.removed', 'the new folder in packs/.removed'])('says where the old pack lies only where it lies there: whichever call before the landing finds nothing in the place of %s', async (place) => {
    const third = hello('Third')
    const counted = await standing()
    let landing = 0
    Object.assign(disk, { calls: 0, landed: () => {
      landing = disk.calls
    } })
    expect(await install(counted, third, 'hello')).toMatchObject({ ok: true })
    expect(landing).toBeGreaterThan(20)
    const old = lies(path.join(counted, 'packs', '.removed')).length
    expect(old).toBeGreaterThan(0)
    for (let at = 1; at < landing; at += 1) {
      const workspace = await standing()
      const before = lies(path.join(workspace, 'packs', 'hello'))
      let away: string | null = null
      Object.assign(disk, { calls: 0, at, act: () => {
        const folder = placeIn(workspace, place)
        if (!real.existsSync(folder)) return
        away = path.join(fresh('away'), 'kept')
        real.renameSync(folder, away)
      } })
      const answer = await install(workspace, third, 'hello')
      disk.at = null
      if (answer.ok) expect(lies(answer.moved ?? ''), `before call ${at} of ${landing}`).toEqual(before)
      else expect(lies(place === 'packs' && away !== null ? path.join(away, 'hello') : path.join(workspace, 'packs', 'hello')), `before call ${at} of ${landing}`).toEqual(before)
    }
  })

  it.each(['packs', 'packs/.origin', 'packs/.removed', 'the new folder in packs/.removed'])('leaves everything outside as it is where a pack is taken out, whichever call finds a link in the place of %s', async (place) => {
    const counted = await standing()
    disk.calls = 0
    expect(await takeOut(counted)).toMatchObject({ ok: true })
    const { calls } = disk
    await whicheverCall(place, calls, takeOut, (answer) => {
      if (place === 'packs/.origin') expect(answer).toMatchObject({ ok: true })
    })
    await whicheverCall(place, calls, takeOut, () => {}, true)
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
    expect(await takeOut(workspace)).toMatchObject({ ok: true })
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

describe.each([
  ['by the opened folder', false],
  ['by the path of the folder', true],
])('a pack is taken out while the folders of the move stand under their names, on a system that names files %s', (_named, byPath) => {
  it.each(['packs', 'packs/.removed', 'the new folder in packs/.removed'])('lies where the answer says, or stays: whichever call before the move finds nothing in the place of %s', async (place) => {
    disk.byPath = byPath
    const counted = await standing()
    let move = 0
    Object.assign(disk, { calls: 0, each: (file: string) => {
      if (path.basename(file) === 'hello') move = disk.calls
    } })
    expect(await takeOut(counted)).toMatchObject({ ok: true })
    disk.each = null
    expect(move).toBeGreaterThan(3)
    for (let at = 1; at < move; at += 1) {
      const workspace = await standing()
      const before = lies(path.join(workspace, 'packs', 'hello'))
      let stays = path.join(workspace, 'packs')
      Object.assign(disk, { calls: 0, at, act: () => {
        const folder = placeIn(workspace, place)
        if (!real.existsSync(folder)) return
        const away = path.join(fresh('away'), 'kept')
        real.renameSync(folder, away)
        if (place === 'packs') stays = away
      } })
      const answer = await takeOut(workspace)
      disk.at = null
      expect(lies(answer.ok ? answer.moved : path.join(stays, 'hello')), `before call ${at} of ${move}`).toEqual(before)
    }
  })
})

describe('the folder that an install unpacks into', () => {
  it.each([
    ['another folder stands in its place', unpacksInto],
    ['another folder stands in the place of its icons', (workspace: string) => path.join(unpacksInto(workspace), 'icons')],
  ])('does not land where %s, and nothing of that folder is taken away', async (_named, placeOf) => {
    const workspace = fresh('ws')
    let mine = ''
    // Once packs/.origin was made: the pack is written by then.
    disk.each = () => {
      if (!real.existsSync(originOf(workspace))) return
      disk.each = null
      const place = path.join(workspace, placeOf(workspace))
      const away = path.join(fresh('away'), 'kept')
      real.renameSync(place, away)
      real.cpSync(away, place, { recursive: true })
      mine = place
    }
    expect(await install(workspace, hello('First'))).toEqual({ ok: false, said: WRITE_SAYS.moved })
    expect(lies(mine).length).toBeGreaterThan(0)
    expect(real.existsSync(path.join(workspace, 'packs', 'hello'))).toBe(false)
  })

  it('keeps a file that stood under a name before the pack wrote it', async () => {
    const workspace = fresh('ws')
    disk.each = (file) => {
      if (!/(\.incoming-[0-9a-f]+|\/fd\/\d+)\/superglass-pack\.json$/.test(file) || real.existsSync(file)) return
      disk.each = null
      real.writeFileSync(file, 'mine')
    }
    expect(await install(workspace, hello('First'))).toEqual({ ok: false, said: WRITE_SAYS.disk('EEXIST') })
    expect(lies(path.join(workspace, 'packs'))).toEqual([expect.stringMatching(/^\.incoming-[0-9a-f]+\/$/), expect.stringMatching(/\/superglass-pack\.json 4$/)])
  })
})

describe('the pack that stands once the folder moved', () => {
  /** Right before the folder is moved under the name of the pack: another folder takes its place, and what is moved is that one. */
  const swapAtTheMove = (workspace: string, lay: (place: string) => void): void => {
    disk.each = (file) => {
      if (!/\.incoming-[0-9a-f]{12}$/.test(file) || !real.existsSync(path.join(file, 'shapes')) || !real.existsSync(originOf(workspace))) return
      disk.each = null
      const place = path.join(workspace, unpacksInto(workspace))
      real.renameSync(place, path.join(fresh('away'), 'kept'))
      lay(place)
    }
  }
  const another = (place: string): void => {
    real.mkdirSync(place)
    real.writeFileSync(path.join(place, 'mine.txt'), 'mine')
  }

  it.each([
    ['another folder', another, ['hello/', 'hello/mine.txt 4']],
    ['a link', (place: string) => real.symlinkSync(fresh('outside'), place), [expect.stringMatching(/^hello\b/)]],
  ])('is not said to be installed where %s was moved there, and nothing of it is taken away', async (_named, lay, left) => {
    const workspace = fresh('ws')
    swapAtTheMove(workspace, lay)
    expect(await install(workspace, hello('First'))).toEqual({ ok: false, said: WRITE_SAYS.moved })
    expect(disk.each).toBeNull()
    expect(lies(path.join(workspace, 'packs')).filter((name) => !name.startsWith('.'))).toEqual(left)
    // No note says of it where a pack came from.
    expect(real.readdirSync(originOf(workspace))).toEqual([])
  })

  it('is said to be installed on a disk that gives a folder another number at the move', async () => {
    const workspace = fresh('ws')
    disk.renumbers = true
    expect(await install(workspace, hello('First'))).toMatchObject({ ok: true })
    expect(disk.turned).not.toBeNull()
  })

  it('is told from another folder on such a disk too', async () => {
    const workspace = fresh('ws')
    disk.renumbers = true
    swapAtTheMove(workspace, another)
    expect(await install(workspace, hello('First'))).toEqual({ ok: false, said: WRITE_SAYS.moved })
    expect(disk.turned).not.toBeNull()
  })

  it('is said to be another, with the place where the old pack lies, which nobody tried to put back', async () => {
    const workspace = await standing()
    const before = lies(path.join(workspace, 'packs', 'hello'))
    swapAtTheMove(workspace, another)
    const written = await install(workspace, hello('Third'), 'hello')
    expect(written.ok).toBe(false)
    const asides = real.readdirSync(path.join(workspace, 'packs', '.removed')).map((name) => path.join(workspace, 'packs', '.removed', name, 'hello'))
    const told = asides.find((lie) => !written.ok && written.said === `${WRITE_SAYS.moved} The old pack is in "${lie}".`)
    expect(told, JSON.stringify(written)).toBeDefined()
    expect(lies(told!)).toEqual(before)
    expect(lies(path.join(workspace, 'packs', 'hello'))).toEqual(['mine.txt 4'])
  })
})

whereFoldersAreHeld('what an install wrote', () => {
  it('is taken away where the pack does not land, whichever look at an opened folder the system answers with an error', async () => {
    const pack = hello('First')
    const counted = fresh('ws')
    disk.looks = 0
    expect(await install(counted, pack)).toMatchObject({ ok: true })
    const { looks } = disk
    expect(looks).toBeGreaterThan(4)
    for (let unseen = 1; unseen <= looks; unseen += 1) {
      const workspace = fresh('ws')
      Object.assign(disk, { looks: 0, unseen, each: () => {
        if (!real.existsSync(originOf(workspace))) return
        disk.each = null
        real.writeFileSync(path.join(workspace, 'packs', 'hello'), 'in the way')
      } })
      expect(await install(workspace, pack)).toEqual({ ok: false, said: WRITE_SAYS.moved })
      expect(lies(path.join(workspace, 'packs')), `look ${unseen} of ${looks}`).toEqual(['hello 10'])
    }
  })
})

whereFoldersAreHeld('on a system that moves no open folder', () => {
  it('lands the pack all the same: its folder is let go right before the move', async () => {
    const usual = await standing()
    const workspace = await standing()
    const third = hello('Third')
    expect(await install(usual, third, 'hello')).toMatchObject({ ok: true })
    disk.moves = 'closed'
    expect(await install(workspace, third, 'hello')).toMatchObject({ ok: true })
    const packs = (of: string): string[] => lies(path.join(of, 'packs')).filter((name) => !name.startsWith('.removed'))
    expect(packs(workspace)).toEqual(packs(usual))
  })

  it('takes away what it wrote where the folder cannot move then either', async () => {
    const workspace = await standing()
    const before = lies(path.join(workspace, 'packs'))
    disk.moves = 'none'
    expect(await install(workspace, hello('Third'), 'hello')).toEqual({ ok: false, said: WRITE_SAYS.inUse })
    expect(lies(path.join(workspace, 'packs'))).toEqual(before)
  })

  it('lands nothing where another folder came to stand in its place between two tries', async () => {
    const workspace = await standing()
    const before = lies(path.join(workspace, 'packs', 'hello'))
    disk.moves = 'closed'
    const third = hello('Third')
    const written = install(workspace, third, 'hello')
    // The first try was made by now, and the next one waits.
    expect(real.existsSync(path.join(workspace, 'packs', 'hello'))).toBe(false)
    const place = path.join(workspace, unpacksInto(workspace))
    real.renameSync(place, path.join(fresh('away'), 'kept'))
    real.mkdirSync(place)
    expect(await written).toEqual({ ok: false, said: WRITE_SAYS.moved })
    expect(lies(path.join(workspace, 'packs', 'hello'))).toEqual(before)
  })
})

describe('what an install and a removal say is what they did', () => {
  /** Runs an act right before the folder that was just made in `packs/.removed` is opened. */
  const beforeTheNewFolderOpens = (act: () => void): void => {
    disk.each = (file) => {
      if (!/^\d{8}T\d{6}Z-[0-9a-f]{4}$/.test(path.basename(file)) || !real.existsSync(file) || real.readdirSync(file).length > 0) return
      disk.each = null
      act()
    }
  }
  /** The disk refuses to open that folder. */
  const refusesTheNewFolder = (): void => beforeTheNewFolderOpens(() => {
    throw Object.assign(new Error('too many'), { code: 'EMFILE' })
  })

  it('moves no pack into a folder that stands no more under its name', async () => {
    const workspace = await standing()
    const moved: string[] = []
    beforeTheNewFolderOpens(() => {
      real.renameSync(path.join(workspace, 'packs', '.removed'), path.join(fresh('away'), 'kept'))
      disk.each = (file) => {
        if (path.basename(file) === 'hello') moved.push(file)
      }
    })
    expect(await install(workspace, hello('Third'), 'hello')).toEqual({ ok: false, said: WRITE_SAYS.moved })
    expect(moved).toEqual([])
  })

  it('leaves no empty folder in packs/.removed where the one that it made there cannot be opened', async () => {
    const workspace = await standing()
    const before = lies(path.join(workspace, 'packs'))
    refusesTheNewFolder()
    expect(await install(workspace, hello('Third'), 'hello')).toEqual({ ok: false, said: WRITE_SAYS.disk('EMFILE') })
    expect(disk.each).toBeNull()
    refusesTheNewFolder()
    expect(await takeOut(workspace)).toEqual({ ok: false, why: 'failed', said: WRITE_SAYS.diskKept('EMFILE') })
    expect(disk.each).toBeNull()
    expect(lies(path.join(workspace, 'packs'))).toEqual(before)
  })

  it('is told where the system answers an error to the close of a folder: every folder is closed all the same', async () => {
    const workspace = await standing()
    const third = hello('Third')
    const open = (): number => (real.existsSync('/proc/self/fd') ? real.readdirSync('/proc/self/fd').length : 0)
    const before = open()
    disk.landed = () => {
      disk.closes = false
    }
    const answer = await install(workspace, third, 'hello')
    expect(answer).toMatchObject({ ok: true })
    expect(answer.ok && real.existsSync(answer.moved ?? '')).toBe(true)
    disk.closes = true
    const taken = await removePack(workspace, 'hello', async () => {
      disk.closes = false
      return true
    }, NOW)
    expect(taken).toMatchObject({ ok: true })
    expect(taken.ok && real.existsSync(taken.moved)).toBe(true)
    expect(open()).toBe(before)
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
