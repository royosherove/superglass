import { expect } from 'vitest'
import { applyOps } from '../api/ops'
import { createDocument } from '../model/defaults'
import type { ArchDocument, CameraPose } from '../model/types'
import { advanceFlow, flowEngine, snapshotFlow, useSim } from '../sim/simStore'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { Take } from './take'
import { lookingOf } from './takeLooking'
import type { LookRest } from './takeLooking'

/** What the rows of a replay stand on: a drawing, a take of it, and everything of a person that a replay must leave as it was. */

export const poseAt = (x: number): CameraPose => ({ position: [x, 40, 0], target: [x, 0, 0], projection: 'orthographic', zoom: 1 })
export const HOME = poseAt(70)
export const said = (doc: ArchDocument): string => JSON.stringify(doc)
export const onStage = (): ArchDocument => useDoc.getState().doc

/** A drawing at the press, in which the crane sends to the dock, and two states that it came to: a shape moved, then a shape more. */
function states(): { press: ArchDocument; moved: ArchDocument; more: ArchDocument } {
  const press = applyOps(createDocument('Depot'), [
    { op: 'addShape', id: 'crane', kind: 'box', label: 'Crane', flow: { role: 'source', rate: 6 } },
    { op: 'addShape', id: 'dock', kind: 'box', label: 'Dock', position: { x: 300, z: 0 } },
    { op: 'connect', from: 'Crane', to: 'Dock' },
  ]).doc
  const moved = applyOps(press, [{ op: 'updateShape', shape: 'crane', position: { x: 12, z: 3 } }]).doc
  const more = applyOps(moved, [{ op: 'addShape', id: 'gate', kind: 'box', label: 'Gate' }]).doc
  return { press, moved, more }
}

/** The rest of looking of the person before Play: theirs again after every replay. */
const PERSON = { theme: 'dark', names: true, phaseAt: null, phaseHolds: null, shownNodeIds: null, shownBy: null, focusLayerIds: ['quay'], scenarioId: null } as const

/** The rest of looking as the take of the rows holds it: at the press, from 120 and from 180. */
export const SEEN: Record<'press' | 'phase' | 'focus', LookRest> = {
  press: { phaseAt: null, phaseHolds: null, shownNodeIds: null, shownBy: null, focusLayerIds: [] },
  phase: { phaseAt: 'spring', phaseHolds: { phase: 'spring', shapes: ['crane'], gone: [] }, shownNodeIds: ['crane'], shownBy: 'phase', focusLayerIds: [] },
  focus: { phaseAt: 'spring', phaseHolds: { phase: 'spring', shapes: ['crane'], gone: [] }, shownNodeIds: ['crane'], shownBy: 'phase', focusLayerIds: ['yard'] },
}

/**
 * A take of 300 ms: the move at 100, a phase in hand at 120, a pose at 150, 3D and a layer in focus at 180, the
 * shape more at 200. It was made in the light theme with readable names off.
 */
function takeOf({ press, moved, more }: ReturnType<typeof states>): Take {
  return {
    drawing: press,
    pose: poseAt(0),
    head: { theme: 'light', names: false },
    look: { flat: true, projection: 'perspective', rest: SEEN.press },
    states: [
      { ms: 100, is: moved },
      { ms: 200, is: more },
    ],
    poses: [{ ms: 150, is: poseAt(4) }],
    looks: [
      { ms: 120, is: { flat: true, projection: 'perspective', rest: SEEN.phase } },
      { ms: 180, is: { flat: false, projection: 'orthographic', rest: SEEN.focus } },
    ],
    length: 300,
    full: false,
  }
}

/** The data flow of the person: whether it plays, and its run as the simulation hands it out (the connectors apart: they are read anew from the drawing). */
export function flowNow() {
  return { playing: useSim.getState().playing, run: { ...snapshotFlow(), topology: null } }
}

/** Everything of a person in the stores that a replay must leave as it was. */
export function personNow() {
  const { doc, past, future, dirty } = useDoc.getState()
  const ui = useUI.getState()
  const { viewMode, projection, selection, exporting } = ui
  return { doc, steps: past.length, top: past[past.length - 1], redo: future.length, dirty, viewMode, projection, selection, exporting, looking: lookingOf(ui), flow: flowNow() }
}

/** `now` is as `before`, held to the very objects; a row may have read more of the person into both. */
export function expectSame<Person extends ReturnType<typeof personNow>>(before: Person, now: Person): void {
  expect(now.doc).toBe(before.doc)
  expect(now.top).toBe(before.top)
  expect(now.selection).toBe(before.selection)
  expect({ ...now, doc: 0, top: 0, selection: 0 }).toEqual({ ...before, doc: 0, top: 0, selection: 0 })
  for (const [field, value] of Object.entries(before.looking)) expect(now.looking[field as keyof typeof now.looking], field).toBe(value)
}

/** A frame of the stage's clock of the flow, in seconds. */
export const FLOW_FRAME = 0.05

/** The flow of the person plays and has packets on its way: a run of their own, which no replay may spend. */
function personFlows(): void {
  useSim.getState().stop()
  useSim.getState().play()
  for (let frame = 0; frame < 30; frame += 1) advanceFlow(FLOW_FRAME, true)
  if (flowEngine.inFlight === 0) throw new Error('the flow of the person holds no packet')
}

/**
 * The drawing of a person on the stage: after two steps of theirs, so with unsaved changes, or just opened. Their
 * data flow plays, with packets on the way. The take is of that drawing and holds nothing of the flow.
 */
export function personOnStage(work: 'changed' | 'just opened'): Take {
  const all = states()
  useDoc.getState().setDocument(all.more)
  if (work === 'changed') {
    useDoc.getState().apply((draft) => void (draft.nodes.dock.position.x += 5))
    useDoc.getState().apply((draft) => void (draft.nodes.dock.position.z += 5))
  }
  useUI.setState({ ...PERSON, focusLayerIds: [...PERSON.focusLayerIds], selection: { nodeIds: ['gate'], edgeIds: [] } })
  personFlows()
  return takeOf(all)
}
