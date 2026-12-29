import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerBuiltInKinds } from '../src/extend/builtInKinds'
import { kinds, workOf } from '../src/extend/kinds'
import type { ShelfAnswer } from '../src/extend/shelf'
import costs from '../src/extend/view/examples/costs.superglass-ext.json'
import { TECH } from '../src/name.mjs'
import { ExtensionShelf } from './extensions'

/**
 * A step of the shelf that writes, keeps or takes out holds its folders open: every file of it lies in the folder
 * that was opened, and one that stands no more under its name by the move is not written to. What it reads lies
 * there too: the state before it is one of the workspace. The trade of these rows is a rope walk.
 */

/** What a row does right before the numbered call that changes the disk, or right before each call of any kind (`each`, by its number), and how many of those that change it there were; `says` turns what a look at a file answers. */
const disk = vi.hoisted(() => ({ calls: 0, at: null as number | null, act: () => {}, each: null as ((call: number) => void) | null, all: 0, looks: 0, says: null as ((of: import('node:fs').Stats, by: 'path' | 'open file') => void) | null }))
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs')>()
  const anyCall = (): void => {
    disk.all += 1
    disk.each?.(disk.all)
  }
  const before = (): void => {
    anyCall()
    disk.calls += 1
    if (disk.calls !== disk.at) return
    disk.at = null
    disk.act()
  }
  const told = <A extends unknown[], R>(call: (...handed: A) => R) => (...handed: A): R => {
    before()
    return call(...handed)
  }
  const changed = { openSync: told(real.openSync as (...handed: unknown[]) => number), mkdirSync: told(real.mkdirSync as (...handed: unknown[]) => unknown), writeFileSync: told(real.writeFileSync as (...handed: unknown[]) => void), renameSync: told(real.renameSync), rmSync: told(real.rmSync), rmdirSync: told(real.rmdirSync as (...handed: unknown[]) => void) }
  const seen = <A extends unknown[], R>(call: (...handed: A) => R) => (...handed: A): R => {
    anyCall()
    return call(...handed)
  }
  const turned = (by: 'path' | 'open file', look: (...handed: unknown[]) => unknown) => (...handed: unknown[]): unknown => {
    const of = look(...handed) as import('node:fs').Stats | undefined
    if (of !== undefined && typeof of.ino === 'number' && of.isFile()) disk.says?.(of, by)
    return of
  }
  const looks = { fstatSync: turned('open file', real.fstatSync as (...handed: unknown[]) => unknown), statSync: seen(turned('path', real.statSync as (...handed: unknown[]) => unknown)), lstatSync: seen(turned('path', real.lstatSync as (...handed: unknown[]) => unknown)), existsSync: seen(real.existsSync), readdirSync: seen(real.readdirSync as (...handed: unknown[]) => unknown), readFileSync: seen(real.readFileSync as (...handed: unknown[]) => unknown), closeSync: seen(real.closeSync) }
  return { ...real, ...changed, ...looks, default: { ...real, ...changed, ...looks } }
})
const real = await vi.importActual<typeof import('node:fs')>('node:fs')

const ID = 'x-strands-by-rope'
/** An ending of an extension's file that is read and no longer written. */
const OTHER_ENDING = TECH.extension.read.find((end) => end !== TECH.extension.written) as string
const strands = (about: string): Record<string, unknown> => ({ ...costs, id: ID, name: 'Strands by rope', about })
const PLACES = ['extensions', 'extensions/.history', `extensions/.history/${ID}`] as const

/** Each step that changes what the shelf keeps. */
const STEPS: readonly (readonly [string, (shelf: ExtensionShelf) => ShelfAnswer])[] = [
  ['a change', (shelf) => shelf.put(strands('Fourth.'), 'person', { accept: true })],
  ['a switch', (shelf) => shelf.setState(ID, { on: false }, 'person')],
  ['a removal', (shelf) => shelf.remove(ID, 'person')],
  ['a put back', (shelf) => shelf.putBack(ID)],
]

let root: string
let made = 0

beforeAll(async () => {
  root = real.mkdtempSync(path.join(tmpdir(), 'rope-shelf-'))
  registerBuiltInKinds()
  await Promise.all(kinds().map((kind) => workOf(kind.id)))
})

afterEach(() => {
  Object.assign(disk, { calls: 0, at: null, act: () => {}, each: null, all: 0, says: null })
})

afterAll(() => {
  real.rmSync(root, { recursive: true, force: true })
})

const fresh = (name: string): string => {
  const folder = path.join(root, `${name}-${(made += 1)}`)
  real.mkdirSync(folder)
  return folder
}
/** Every name under a folder with what its file holds. */
const lies = (folder: string): string[] => (real.readdirSync(folder, { recursive: true }) as string[]).sort().map((name) => (real.lstatSync(path.join(folder, name)).isFile() ? `${name}: ${real.readFileSync(path.join(folder, name), 'utf8')}` : name))

/** A workspace where the view was added and changed twice. */
function walk(): string {
  const workspace = fresh('workspace')
  const shelf = new ExtensionShelf(workspace)
  for (const about of ['First.', 'Second.', 'Third.']) expect(shelf.put(strands(about), 'person', { accept: true })).toMatchObject({ ok: true })
  return workspace
}

it('what another program writes right after a step is what the shelf shows, and it is kept before the next change', () => {
  const workspace = between()
  const file = path.join(workspace, 'extensions', `${ID}${TECH.extension.written}`)
  const shelf = new ExtensionShelf(workspace)
  disk.each = () => {
    if (!real.readFileSync(file, 'utf8').includes('Fourth.')) return
    disk.each = null
    real.writeFileSync(`${file}.new`, real.readFileSync(file, 'utf8').replace('Fourth.', 'Of another program.'))
    real.renameSync(`${file}.new`, file)
  }
  expect(shelf.put(strands('Fourth.'), 'person', { accept: true })).toMatchObject({ ok: true })
  expect(disk.each).toBeNull()
  expect(shelf.read(ID)?.about).toBe('Of another program.')
  expect(shelf.put(strands('Fifth.'), 'person', { accept: true })).toMatchObject({ ok: true })
  expect(held(workspace)).toContain('behind Of another program. on')
})

/** Rows for a system that names the files of an opened folder; elsewhere the files of a step are named by the folder's path. */
const whereFoldersAreHeld = describe.skipIf(!fs.existsSync('/proc/self/fd'))

whereFoldersAreHeld('a step keeps to the folders that it opened', () => {
  describe.each(PLACES)('%s', (place) => {
    it.each(STEPS)('%s leaves everything outside of the workspace as it is, from its first call to its last', (_what, step) => {
      const counted = walk()
      const shelf = new ExtensionShelf(counted)
      disk.calls = 0
      expect(step(shelf)).toMatchObject({ ok: true })
      const calls = disk.calls
      expect(calls).toBeGreaterThan(3)
      let refused = 0
      for (let at = 1; at <= calls; at += 1) {
        const workspace = walk()
        const opened = new ExtensionShelf(workspace)
        const [outside, aside, inside] = [fresh('outside'), path.join(fresh('aside'), 'kept'), path.join(workspace, place)]
        // What lies there bears the names that the step would write or take out.
        real.cpSync(inside, outside, { recursive: true })
        const before = lies(outside)
        Object.assign(disk, { calls: 0, at, act: () => {
          real.renameSync(inside, aside)
          real.symlinkSync(outside, inside)
        } })
        const answer = step(opened)
        disk.at = null
        expect(lies(outside), `before call ${at} of ${calls}`).toEqual(before)
        expect(lies(aside).filter((name) => name.includes('.tmp')), `before call ${at} of ${calls}`).toEqual([])
        if (!answer.ok) refused += 1
      }
      expect(refused).toBeGreaterThan(0)
    })
  })
})

/** A workspace where the view holds its second state, with the first behind it and the third ahead. */
function between(): string {
  const workspace = walk()
  expect(new ExtensionShelf(workspace).putBack(ID)).toMatchObject({ ok: true, extension: { about: 'Second.' } })
  return workspace
}

/** The sentences of the states that lie in a workspace, each with where it lies and whether it is on. */
const held = (workspace: string): string[] =>
  (real.readdirSync(workspace, { recursive: true }) as string[])
    .filter((name) => name.endsWith('.json'))
    .map((name) => {
      const { about, on } = JSON.parse(real.readFileSync(path.join(workspace, name), 'utf8')) as { about: string; on: boolean }
      return `${name.includes('.history') ? (name.endsWith('.ahead.json') ? 'ahead' : 'behind') : 'now'} ${about} ${on ? 'on' : 'off'}`
    })
    .sort()

/** What a disk may say of a file that nobody touched. */
const SAID: readonly (readonly [string, NonNullable<typeof disk.says>])[] = [
  ['the same at each look', () => {}],
  ['another device by the path than by the open file', (of, by) => { if (by === 'path') of.dev += 7 }],
  ['another number at each look', (of) => { of.ino = disk.looks += 1 }],
  ['another time at each look', (of) => { of.mtimeMs += disk.looks += 1 }],
]

describe.each(SAID)('a step stands on the state that the workspace holds, on a disk that says %s', (_said, says) => {
  it.each([...STEPS, ['a newer brought back', (shelf: ExtensionShelf) => shelf.putNewer(ID)] as const])('%s is done where nobody else wrote', (_what, step) => {
    const shelf = new ExtensionShelf(between())
    disk.says = says
    expect(step(shelf)).toMatchObject({ ok: true })
  })

  it.each([...STEPS, ['a newer brought back', (shelf: ExtensionShelf) => shelf.putNewer(ID)] as const])('%s is refused where the file is another one at the write than at the read, and what was read stays kept', (what, step) => {
    const workspace = between()
    disk.says = says
    const file = path.join(workspace, 'extensions', `${ID}.superglass-ext.json`)
    const shelf = new ExtensionShelf(workspace)
    let written = false
    // The state before is kept in a file of its own before the step writes: then another program writes the view.
    disk.each = () => {
      if (written || real.readdirSync(path.join(workspace, 'extensions/.history', ID)).length < 3) return
      real.writeFileSync(`${file}.new`, real.readFileSync(file, 'utf8').replace('Second.', 'Of another program.'))
      real.renameSync(`${file}.new`, file)
      written = true
    }
    expect(step(shelf)).toEqual({ ok: false, status: 409, error: `The file of "${ID}" in "extensions" was changed by something else in the same moment, so nothing was changed here. Send this again.` })
    disk.each = null
    // The copy may be the only one of what the other program wrote over.
    expect(held(workspace)).toEqual(['ahead Third. on', 'behind First. on', 'now Of another program. on', `${what === 'a put back' ? 'ahead' : 'behind'} Second. on`].sort())
  })
})

describe.each([
  ['a put back', 'First.', 'behind', (shelf: ExtensionShelf) => shelf.putBack(ID)],
  ['a newer brought back', 'Third.', 'ahead', (shelf: ExtensionShelf) => shelf.putNewer(ID)],
] as const)('the state that %s brought', (_what, brought, pile, step) => {
  it.each(SAID)('leaves its pile where the file still holds it, on a disk that says %s', (_said, says) => {
    const workspace = between()
    disk.says = says
    expect(step(new ExtensionShelf(workspace))).toMatchObject({ ok: true })
    expect(held(workspace).filter((state) => state.includes(brought))).toEqual([`now ${brought} on`])
  })

  it.each<[string, (file: string) => void]>([
    ['holds what another program wrote', (file) => {
      real.writeFileSync(`${file}.new`, real.readFileSync(file, 'utf8').replace(brought, 'Of another program.'))
      real.renameSync(`${file}.new`, file)
    }],
    ['is gone', (file) => real.renameSync(file, path.join(fresh('aside'), 'kept'))],
    ['cannot be read', (file) => real.chmodSync(file, 0o000)],
    ['is one of two', (file) => real.copyFileSync(file, file.replace(TECH.extension.written, OTHER_ENDING))],
  ])('stays on its pile where the file %s right after the step wrote it', (_now, change) => {
    const workspace = between()
    const file = path.join(workspace, 'extensions', `${ID}${TECH.extension.written}`)
    disk.each = () => {
      if (!real.readFileSync(file, 'utf8').includes(brought)) return
      disk.each = null
      change(file)
    }
    expect(step(new ExtensionShelf(workspace))).toMatchObject({ ok: true, extension: { about: brought } })
    expect(disk.each).toBeNull()
    if (real.existsSync(file)) real.chmodSync(file, 0o644)
    expect(held(workspace)).toContain(`${pile} ${brought} on`)
  })
})

it.each([...STEPS, ['a newer brought back', (shelf: ExtensionShelf) => shelf.putNewer(ID)] as const])('%s says that the file is not there, or is another one by now, where it goes at any call of the step', (_what, step) => {
  const counted = new ExtensionShelf(between())
  disk.all = 0
  expect(step(counted)).toMatchObject({ ok: true })
  const calls = disk.all
  const said = new Set<string>()
  for (let at = 1; at <= calls; at += 1) {
    const workspace = between()
    const file = path.join(workspace, 'extensions', `${ID}.superglass-ext.json`)
    const shelf = new ExtensionShelf(workspace)
    Object.assign(disk, { all: 0, each: (call: number) => {
      if (call === at && real.existsSync(file)) real.renameSync(file, path.join(fresh('aside'), 'kept'))
    } })
    const answer = step(shelf)
    disk.each = null
    said.add(answer.ok ? 'done' : answer.error)
  }
  said.delete('done')
  said.delete(`There is no extension "${ID}". Extensions: none.`)
  expect([...said]).toEqual([`The file of "${ID}" in "extensions" was changed by something else in the same moment, so nothing was changed here. Send this again.`])
})

describe('a step stands on one state of the workspace', () => {
  const steps = [...STEPS, ['a newer brought back', (shelf: ExtensionShelf) => shelf.putNewer(ID)] as const]

  whereFoldersAreHeld.each(PLACES)('while a link stands for one moment in the place of %s', (place) => {
    it.each(steps)('%s is done of that state or not at all', (what, step) => {
      const undisturbed = between()
      const shelf = new ExtensionShelf(undisturbed)
      disk.all = 0
      expect(step(shelf)).toMatchObject({ ok: true })
      const calls = disk.all
      const after = held(undisturbed)
      expect(calls).toBeGreaterThan(20)
      let refused = 0
      for (const names of ['the same names', 'no name'] as const) {
        for (let at = 1; at <= calls; at += 1) {
          const workspace = between()
          const [outside, aside, inside] = [fresh('outside'), path.join(fresh('aside'), 'kept'), path.join(workspace, place)]
          if (names === 'the same names') {
            real.cpSync(inside, outside, { recursive: true })
            for (const name of real.readdirSync(outside, { recursive: true }) as string[]) {
              const file = path.join(outside, name)
              if (real.statSync(file).isFile()) real.writeFileSync(file, real.readFileSync(file, 'utf8').replace(/(First|Second|Third)\./, 'Outside.'))
            }
          }
          const before = [held(workspace), lies(outside)]
          const opened = new ExtensionShelf(workspace)
          Object.assign(disk, { all: 0, each: (call: number) => {
            if (call === at) {
              real.renameSync(inside, aside)
              real.symlinkSync(outside, inside)
            } else if (call === at + 1) {
              real.unlinkSync(inside)
              real.renameSync(aside, inside)
            }
          } })
          const answer = step(opened)
          disk.each = null
          if (disk.all === at) {
            real.unlinkSync(inside)
            real.renameSync(aside, inside)
          }
          const row = `${names}, call ${at} of ${calls}`
          expect(lies(outside), row).toEqual(before[1])
          if (answer.ok) expect(held(workspace).filter((state) => state.startsWith('now')), row).toEqual(after.filter((state) => state.startsWith('now')))
          else expect(held(workspace), row).toEqual(before[0])
          expect(held(workspace).join(), row).not.toContain('Outside.')
          if (answer.ok) expect(held(workspace), row).toContain(`${what === 'a put back' ? 'ahead' : 'behind'} Second. on`)
          if (!answer.ok) refused += 1
        }
      }
      expect(refused).toBeGreaterThan(0)
    })
  })
})
