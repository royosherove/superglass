// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { DID, refusedBecause } from '../api/view'
import type { UiAction } from '../api/view'
import { createDocument } from '../model/defaults'
import type { ArchDocument, CameraPose } from '../model/types'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { beginTake } from './recorder'
import { takeOfScript } from './takeScripted'
import type { ScriptStage, TakeScript } from './takeScripted'

/**
 * The driver of a script on a stage that goes into the diagram inside a shape and comes out of it, by counts:
 * the recorder is the one of the app on a camera that stands still, the acting goes in and out by the store,
 * and the stage rests whenever it is asked. No row waits: a pause passes at once.
 */

const STANDS: CameraPose = { position: [0, 55, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }

/** A glassworks: a kiln with a diagram inside it, where one crucible stands, and a bench beside the kiln. */
const GLASSWORKS: ArchDocument = applyOps(createDocument('Glassworks'), [
  { op: 'addShape', id: 'kiln', kind: 'box', label: 'Kiln' },
  { op: 'addShape', id: 'bench', kind: 'box', label: 'Bench' },
  { op: 'createSubDiagram', shape: 'kiln', name: 'Inside the kiln' },
  { op: 'addShape', id: 'crucible', kind: 'box', label: 'Crucible', diagram: 'g1' },
]).doc

/** Goes into the diagram inside a shape, or out of the one that is open, as the store does it: whether the stage went. */
function went(action: UiAction): boolean {
  if (action.type === 'openDiagram') return useDoc.getState().enterDiagram(action.shape)
  return action.type === 'closeDiagram' && useDoc.getState().exitDiagram() !== null
}

const STAGE: ScriptStage = {
  begin: beginTake,
  act: (actions) => Promise.resolve((actions as UiAction[]).map((action) => ({ did: went(action) ? DID.done : refusedBecause('the stage did not go there') }))),
  atRest: () => true,
  pause: () => Promise.resolve(),
}

function laid(): void {
  useDoc.getState().setDocument(GLASSWORKS)
  useUI.setState({ appMode: 'basic', record: false, presenting: false, exporting: false, viewMode: '3d', projection: 'perspective' })
}

beforeEach(() => {
  bridge.camera = { getPose: () => STANDS } as CameraApi
  laid()
})

afterEach(() => {
  bridge.camera = null
})

describe('a script that goes into the diagram inside a shape and comes out, acted on a count', () => {
  it('notes a state at the going in that says the diagram inside and one at the coming out that says the main diagram, and the same take when it is acted twice', async () => {
    const script: TakeScript = { ticks: 60, steps: [{ tick: 10, actions: [{ type: 'openDiagram', shape: 'kiln' }] }, { tick: 40, actions: [{ type: 'closeDiagram' }] }] }
    const first = await takeOfScript(script, STAGE)
    laid()
    const second = await takeOfScript(script, STAGE)
    expect(first.states.map(({ is }) => [is.openDiagramId ?? null, Object.keys(is.nodes)])).toEqual([
      ['g1', ['crucible']],
      [null, ['kiln', 'bench']],
    ])
    expect(first.states[0].ms).toBeLessThan(first.states[1].ms)
    expect(second).toEqual(first)
  })
})
