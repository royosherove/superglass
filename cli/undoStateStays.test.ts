import { chmodSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/*
 * An undo of a file by its path whose earlier state cannot be removed afterwards: the folder of the states is
 * made one that nothing can be removed from, and is put back after. Where the one who runs the rows may remove
 * from any folder (an administrator), or the system has no such folders, there is nothing to try.
 */

const NOTHING_HELD_BACK = process.platform === 'win32' || process.getuid?.() === 0

let root: string
let file: string
let states: string

/** Runs the command in this process, in a folder of the row's own: its exit and what it wrote. */
async function superglass(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: path.join(root, 'home') }
  return { code: await run(args, io), out: out.join('\n'), err: err.join('\n') }
}

/** Adds a shape of that name to the file. */
async function add(id: string, label: string): Promise<void> {
  const ops = path.join(root, `${id}.ops.json`)
  writeFileSync(ops, JSON.stringify([{ op: 'addShape', id, label }]))
  expect((await superglass('apply', file, ops)).code).toBe(EXIT.ok)
}

const names = (): string[] => Object.values((JSON.parse(readFileSync(file, 'utf8')) as { nodes: Record<string, { label: string }> }).nodes).map((node) => node.label)

/** The file as it lies: what it holds and when it was written. */
const lies = (): [text: string, written: number] => [readFileSync(file, 'utf8'), statSync(file).mtimeMs]

const kept = (): string[] => readdirSync(states).sort()

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-undo-state-stays-'))
  file = path.join(root, 'line.superglass.json')
  states = path.join(root, '.history', 'line')
  expect((await superglass('new', 'Line', '--file', file)).code).toBe(EXIT.ok)
  await add('a', 'First')
  await add('b', 'Second')
})

afterEach(async () => {
  chmodSync(states, 0o755)
  await rm(root, { recursive: true, force: true })
})

describe.skipIf(NOTHING_HELD_BACK)('an undo of a file by its path whose earlier state cannot be removed', () => {
  it('is done, and says that the state stays', async () => {
    const before = kept()
    expect(before).toHaveLength(2)
    chmodSync(states, 0o555)

    const undone = await superglass('undo', file)

    expect([undone.code, undone.err]).toEqual([EXIT.ok, ''])
    expect(undone.out).toBe('Took back the last change to line.superglass.json: 1 layer, 1 shape, 0 connectors. Its earlier state could not be removed (EACCES), so another undo goes no further back until it can be removed.')
    expect(names()).toEqual(['First'])
    expect(kept()).toEqual(before)
  })

  it('says so in the answer as JSON too', async () => {
    chmodSync(states, 0o555)

    const undone = await superglass('undo', file, '--json')

    expect(undone.code).toBe(EXIT.ok)
    expect(JSON.parse(undone.out)).toMatchObject({ summary: { shapes: 1 }, note: 'Its earlier state could not be removed (EACCES), so another undo goes no further back until it can be removed.' })
    expect(JSON.parse(undone.out)).not.toHaveProperty('unchanged')
  })

  it('changes nothing when it is asked again while the state stays, and says why there is nothing to undo', async () => {
    chmodSync(states, 0o555)
    expect((await superglass('undo', file)).code).toBe(EXIT.ok)
    const [before, lay] = [kept(), lies()]

    for (const again of [await superglass('undo', file), await superglass('undo', file)]) {
      expect([again.code, again.out]).toEqual([EXIT.refused, ''])
      expect(again.err).toBe(
        'superglass: There is nothing to undo for line.superglass.json: it is already as its newest earlier state, and that state could not be removed (EACCES), so an undo goes no further back until it can be removed.',
      )
    }
    expect(lies()).toEqual(lay)
    expect(kept()).toEqual(before)
  })

  it('removes the state once it can, with the file as it is, and the undo after that goes one step further back', async () => {
    chmodSync(states, 0o555)
    expect((await superglass('undo', file)).code).toBe(EXIT.ok)
    const [before, lay] = [kept(), lies()]
    chmodSync(states, 0o755)

    const again = await superglass('undo', file)

    expect([again.code, again.err]).toEqual([EXIT.ok, ''])
    expect(again.out).toBe('line.superglass.json: 1 layer, 1 shape, 0 connectors. Nothing was changed: the drawing was already as its newest earlier state, which is now removed.')
    expect(lies()).toEqual(lay)
    expect(kept()).toEqual(before.slice(0, -1))

    const further = await superglass('undo', file)
    expect(further.out).toBe('Took back the last change to line.superglass.json: 1 layer, 0 shapes, 0 connectors')
    expect(names()).toEqual([])
    expect(kept()).toEqual([])
  })
})

describe('an undo of a file by its path whose earlier state is removed', () => {
  it('says nothing more than that it took the change back', async () => {
    const undone = await superglass('undo', file, '--json')
    expect(JSON.parse(undone.out)).not.toHaveProperty('note')
    expect(kept()).toHaveLength(1)
  })
})
