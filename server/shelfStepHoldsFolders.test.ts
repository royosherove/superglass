import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerBuiltInKinds } from '../src/extend/builtInKinds'
import { kinds, workOf } from '../src/extend/kinds'
import type { ShelfAnswer } from '../src/extend/shelf'
import costs from '../src/extend/view/examples/costs.superglass-ext.json'
import { ExtensionShelf } from './extensions'

/**
 * A step of the shelf that writes, keeps or takes out holds its folders open: every file of it lies in the folder
 * that was opened, and one that stands no more under its name by the move is not written to. The trade of these
 * rows is a rope walk.
 */

/** What a row does right before the numbered call that changes the disk, and how many of those there were. */
const disk = vi.hoisted(() => ({ calls: 0, at: null as number | null, act: () => {} }))
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs')>()
  const before = (): void => {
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
  return { ...real, ...changed, default: { ...real, ...changed } }
})
const real = await vi.importActual<typeof import('node:fs')>('node:fs')

const ID = 'x-strands-by-rope'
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
  Object.assign(disk, { calls: 0, at: null, act: () => {} })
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

// Where the system names the files of an opened folder; elsewhere the files of a step are named by the folder's path.
describe.skipIf(!fs.existsSync('/proc/self/fd'))('a step keeps to the folders that it opened', () => {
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
