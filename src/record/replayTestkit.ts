import { expect } from 'vitest'
import { applyOps } from '../api/ops'
import { createDocument } from '../model/defaults'
import type { ArchDocument, CameraPose } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { Take } from './take'

/** What the rows of a replay stand on: a drawing, a take of it, and everything of a person that a replay must leave as it was. */

export const poseAt = (x: number): CameraPose => ({ position: [x, 40, 0], target: [x, 0, 0], projection: 'orthographic', zoom: 1 })
export const HOME = poseAt(70)
export const said = (doc: ArchDocument): string => JSON.stringify(doc)
export const onStage = (): ArchDocument => useDoc.getState().doc

/** A drawing at the press, and two states that it came to: a shape moved, then a shape more. */
function states(): { press: ArchDocument; moved: ArchDocument; more: ArchDocument } {
  const press = applyOps(createDocument('Depot'), [
    { op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' },
    { op: 'addShape', id: 'dock', kind: 'box', label: 'Dock' },
  ]).doc
  const moved = applyOps(press, [{ op: 'updateShape', shape: 'crane', position: { x: 12, z: 3 } }]).doc
  const more = applyOps(moved, [{ op: 'addShape', id: 'gate', kind: 'box', label: 'Gate' }]).doc
  return { press, moved, more }
}

/** A take of 300 ms: the move at 100, a pose at 150, 3D at 180, the shape more at 200. */
function takeOf({ press, moved, more }: ReturnType<typeof states>): Take {
  return {
    drawing: press,
    pose: poseAt(0),
    look: { flat: true, projection: 'perspective' },
    states: [
      { ms: 100, is: moved },
      { ms: 200, is: more },
    ],
    poses: [{ ms: 150, is: poseAt(4) }],
    looks: [{ ms: 180, is: { flat: false, projection: 'orthographic' } }],
    length: 300,
    full: false,
  }
}

/** Everything of a person in the two stores that a replay must leave as it was. */
export function personNow() {
  const { doc, past, future, dirty } = useDoc.getState()
  const { viewMode, projection, selection, exporting } = useUI.getState()
  return { doc, steps: past.length, top: past[past.length - 1], redo: future.length, dirty, viewMode, projection, selection, exporting }
}

/** `now` is as `before`, held to the very objects; a row may have read more of the person into both. */
export function expectSame<Person extends ReturnType<typeof personNow>>(before: Person, now: Person): void {
  expect(now.doc).toBe(before.doc)
  expect(now.top).toBe(before.top)
  expect(now.selection).toBe(before.selection)
  expect({ ...now, doc: 0, top: 0, selection: 0 }).toEqual({ ...before, doc: 0, top: 0, selection: 0 })
}

/** The drawing of a person on the stage: after two steps of theirs, so with unsaved changes, or just opened. The take is of that drawing. */
export function personOnStage(work: 'changed' | 'just opened'): Take {
  const all = states()
  useDoc.getState().setDocument(all.more)
  if (work === 'changed') {
    useDoc.getState().apply((draft) => void (draft.nodes.dock.position.x += 5))
    useDoc.getState().apply((draft) => void (draft.nodes.dock.position.z += 5))
  }
  useUI.setState({ selection: { nodeIds: ['gate'], edgeIds: [] } })
  return takeOf(all)
}
