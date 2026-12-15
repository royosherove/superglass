import { chmodSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { Workspace, WorkspaceError } from './workspace'

/*
 * An undo of a drawing in a workspace whose earlier state cannot be removed afterwards: the folder of the states
 * is made one that nothing can be removed from, and is put back after. Where the one who runs the rows may remove
 * from any folder (an administrator), or the system has no such folders, there is nothing to try.
 */

const NOTHING_HELD_BACK = process.platform === 'win32' || process.getuid?.() === 0
const STAYS = 'Its earlier state could not be removed (EACCES), so another undo goes no further back until it can be removed.'

let dir: string
let states: string
let workspace: Workspace
let events: string[]

const names = (doc: ArchDocument): string[] => Object.values(doc.nodes).map((node) => node.label)

/** The file of the drawing as it lies: what it holds and when it was written. */
const lies = (): [text: string, written: number] => {
  const file = path.join(dir, readdirSync(dir).find((name) => name.startsWith('line.')) ?? '')
  return [readFileSync(file, 'utf8'), statSync(file).mtimeMs]
}

const kept = (): string[] => readdirSync(states).sort()

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-undo-state-stays-'))
  states = path.join(dir, '.history', 'line')
  workspace = new Workspace(dir)
  await workspace.create({ id: 'line', document: createDocument('Line') })
  await workspace.applyOps('line', [{ op: 'addShape', id: 'a', label: 'First' }])
  await workspace.applyOps('line', [{ op: 'addShape', id: 'b', label: 'Second' }])
  events = []
  workspace.onChange((event) => events.push(`${event.kind} ${event.revision}`))
})

afterEach(async () => {
  chmodSync(states, 0o755)
  await rm(dir, { recursive: true, force: true })
})

describe.skipIf(NOTHING_HELD_BACK)('an undo of a drawing in a workspace whose earlier state cannot be removed', () => {
  it('is done at a new revision, tells who listens, and says that the state stays', async () => {
    const before = kept()
    expect(before).toHaveLength(2)
    chmodSync(states, 0o555)

    const undone = await workspace.undo('line')

    expect([names(undone.document), undone.revision, undone.remaining, undone.note]).toEqual([['First'], 4, 2, STAYS])
    expect(undone).not.toHaveProperty('unchanged')
    expect(events).toEqual(['updated 4'])
    expect((await workspace.get('line')).revision).toBe(4)
    expect(kept()).toEqual(before)
  })

  it('stores nothing when it is asked again while the state stays, and says why there is nothing to undo', async () => {
    chmodSync(states, 0o555)
    await workspace.undo('line')
    const [before, lay] = [kept(), lies()]

    for (let again = 0; again < 2; again++) {
      const refused = await workspace.undo('line').catch((error: unknown) => error)
      expect(refused).toBeInstanceOf(WorkspaceError)
      expect(refused).toMatchObject({
        code: 'invalid',
        message: 'There is nothing to undo for "line": it is already as its newest earlier state, and that state could not be removed (EACCES), so an undo goes no further back until it can be removed.',
      })
    }
    expect((await workspace.get('line')).revision).toBe(4)
    expect(events).toEqual(['updated 4'])
    expect(lies()).toEqual(lay)
    expect(kept()).toEqual(before)
  })

  it('removes the state once it can, at the same revision, and the undo after that goes one step further back', async () => {
    chmodSync(states, 0o555)
    await workspace.undo('line')
    const [before, lay] = [kept(), lies()]
    chmodSync(states, 0o755)

    const again = await workspace.undo('line')

    expect([names(again.document), again.revision, again.remaining, again.unchanged]).toEqual([['First'], 4, 1, true])
    expect(again.note).toBe('Nothing was changed: the drawing was already as its newest earlier state, which is now removed.')
    expect(events).toEqual(['updated 4'])
    expect(lies()).toEqual(lay)
    expect(kept()).toEqual(before.slice(0, -1))

    const further = await workspace.undo('line')
    expect([names(further.document), further.revision, further.remaining]).toEqual([[], 5, 0])
    expect(further).not.toHaveProperty('note')
    expect(events).toEqual(['updated 4', 'updated 5'])
  })
})
