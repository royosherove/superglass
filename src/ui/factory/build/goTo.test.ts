import { OrthographicCamera } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAdvice, useRun } from '../../../factory'
import { adviseFactory } from '../../../factory/advice'
import type { Finding } from '../../../factory/advice'
import { gapsDoc, lineToFinishDoc } from '../../../factory/advice/testkit'
import { createScenario } from '../../../model/factory'
import { selectedByGoing } from '../../../commands/selectedByGoing'
import type { ArchDocument, ID } from '../../../model/types'
import { bridge } from '../../../scene/bridge'
import type { CameraApi } from '../../../scene/bridge'
import { standInStage } from '../../../scene/overlay/testing/fakeStage'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { goToFinding, goToFindingAt, inView, leaveFinding, showDiagram, stepFinding, steppedFindings } from './goTo'
import { findings, useBuild } from './store'

/**
 * Going to a finding (docs/design/ai-factory-spec.md, 8.7), on "A line to finish": the loop round Coding agent,
 * Pull request, CI pipeline and Reviewer (a row at one shape that involves four), failed work with no way on at
 * CI pipeline, and no way in to Staging and Production (one row that stands for two shapes).
 */
/**
 * The one list is the runtime's (5.2): before each test the advice is handed to it as the view's `index.ts` hands
 * it when it loads, once the test's document is on the stage, and taken out again after it. So the list of each
 * test is made from its own drawing: the runtime keeps a list for as long as it says the same.
 */
let stopAdvice = (): void => {}

const doc = (): ArchDocument => useDoc.getState().doc
const open = (): string | null => useBuild.getState().openFinding
const selection = (): { nodeIds: ID[]; edgeIds: ID[] } => useUI.getState().selection
const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

const LOOP_SHAPES = ['n_agent', 'n_pull_request', 'n_ci', 'n_reviewer']

/** The row of the list with that code: ids are the advice's own. */
function row(code: string): Finding {
  const found = findings().find((one) => one.code === code)
  if (!found) throw new Error(`The list has no row ${code}`)
  return found
}
const loop = (): string => row('loopWithoutLimit').id
const noWayOn = (): string => row('badEndsHere').id
const noWayIn = (): string => row('unreached').id

let fit: ReturnType<typeof vi.fn<CameraApi['fit']>>
let zoomBy: ReturnType<typeof vi.fn<CameraApi['zoomBy']>>
let setPose: ReturnType<typeof vi.fn<CameraApi['setPose']>>
/** The stand-in camera: what its zoom read-out says, in percent, and where framing something would end. */
let zoom = 100
let fitsAt = 42

/**
 * Gives Coding agent a diagram inside: Planning hands work to Unit tests, and nothing leads to a Staging that
 * hands on to Production, so the list has a row inside it.
 */
function withInside(): { inner: ID; staging: ID } {
  const inner = useDoc.getState().createSubDiagram('n_agent')
  if (!inner) throw new Error('No diagram inside Coding agent')
  useDoc.getState().enterDiagram('n_agent')
  const layerId = doc().layers[0].id
  const plan = useDoc.getState().addNode({ concept: 'planning', layerId, x: 0, z: 0 })
  const tests = useDoc.getState().addNode({ concept: 'unit-tests', layerId, x: 240, z: 0 })
  const staging = useDoc.getState().addNode({ concept: 'staging', layerId, x: 0, z: 240 })
  const production = useDoc.getState().addNode({ concept: 'production', layerId, x: 240, z: 240 })
  useDoc.getState().addEdge({ source: plan, target: tests })
  useDoc.getState().addEdge({ source: staging, target: production })
  useDoc.getState().exitDiagram()
  return { inner, staging }
}

/**
 * A stage of 1000 by 1000 pixels seen from straight above, showing `across` units of the drawing round its
 * middle: what tells whether a shape is in view. Taken down again by `afterEach`.
 */
function stageShows(across: number): void {
  const half = across / 2
  const eye = new OrthographicCamera(-half, half, half, -half, 1, 5000)
  eye.position.set(0, 1000, 0)
  eye.up.set(0, 0, -1)
  eye.lookAt(0, 0, 0)
  eye.updateMatrixWorld()
  eye.updateProjectionMatrix()
  const stage = { left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000 }
  standInStage({ camera: eye, gl: { domElement: { getBoundingClientRect: () => stage } } })
}

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, scenarioId: null, activeLayerId: 'line', toasts: [] })
  useDoc.getState().setDocument(lineToFinishDoc())
  stopAdvice = registerAdvice(adviseFactory)
  useBuild.setState({ showIdeas: false, openFinding: null, lastEdge: null })
  zoom = 100
  fitsAt = 42
  fit = vi.fn<CameraApi['fit']>(() => void (zoom = fitsAt))
  zoomBy = vi.fn<CameraApi['zoomBy']>((factor) => void (zoom *= factor))
  setPose = vi.fn<CameraApi['setPose']>(() => Promise.resolve())
  // What going to a finding and opening a diagram ask of the camera.
  bridge.camera = { fit, zoomBy, setPose, getZoomPercent: () => zoom, getPose: () => ({ position: [0, 0, 0], target: [0, 0, 0], zoom: zoom / 100 }) } as unknown as CameraApi
})

afterEach(() => {
  stopAdvice()
  bridge.camera = null
  bridge.store = null
})

describe('going to a finding', () => {
  it('selects what it is about, makes its layer the active one, frames what is involved and opens it', async () => {
    const above = useDoc.getState().addLayer({ name: 'Above' })
    useUI.getState().setActiveLayer(above)
    expect(await goToFinding(loop())).toBe(true)
    expect(selection()).toEqual({ nodeIds: ['n_agent'], edgeIds: [] })
    expect(useUI.getState().activeLayerId).toBe('line')
    expect(fit).toHaveBeenCalledTimes(1)
    expect(fit.mock.calls[0][0]).toEqual(LOOP_SHAPES)
    expect(open()).toBe(loop())
  })

  it('makes no run: Build is about the factory', async () => {
    expect(useRun.getState().run).toBeNull()
    await goToFinding(loop())
    stepFinding(1)
    stepFinding(-1)
    expect(open()).toBe(loop())
    expect(useRun.getState().run).toBeNull()
    expect(useRun.getState().status).toBe('none')
  })

  it('is done before it returns when the finding is in the diagram on the stage', () => {
    void goToFinding(loop())
    expect(open()).toBe(loop())
    expect(selection().nodeIds).toEqual(['n_agent'])
  })

  it('selects every shape of a row that stands for several', async () => {
    await goToFinding(noWayIn())
    expect(selection()).toEqual({ nodeIds: ['n_staging', 'n_production'], edgeIds: [] })
    expect(fit.mock.calls[0][0]).toEqual(['n_staging', 'n_production'])
    expect(open()).toBe(noWayIn())
  })

  it('is a going to what it selects, until the selection is made anew', async () => {
    await goToFinding(loop())
    expect(selectedByGoing(selection())).toBe(true)
    useUI.getState().select({ nodeIds: ['n_agent'] })
    expect(selectedByGoing(selection())).toBe(false)
  })

  it('frames a way whole, and goes no nearer than 100% to a shape or two, or than the person already was', async () => {
    // The loop fits at 42%: it is framed as it fits, gently, from where the camera stood.
    await goToFinding(loop())
    expect(fit).toHaveBeenLastCalledWith(LOOP_SHAPES, { padding: 0.2, animate: false })
    expect(zoomBy).not.toHaveBeenCalled()
    expect(setPose.mock.calls.map(([pose, opts]) => [pose.zoom, opts])).toEqual([
      [1, { animate: false }],
      [0.42, undefined],
    ])
    // Staging and Production alone would fill the stage at 263%: they are gone to at 100%.
    fitsAt = 263
    await goToFinding(noWayIn())
    expect(fit).toHaveBeenLastCalledWith(['n_staging', 'n_production'], { padding: 0.2, animate: false })
    expect(zoomBy).toHaveBeenLastCalledWith(100 / 263, { animate: false })
    expect(zoom).toBeCloseTo(100)
    // Nearer than that when the person was nearer: from 150% it ends at 150%.
    zoom = 150
    await goToFinding(loop())
    expect(zoomBy).toHaveBeenLastCalledWith(150 / 263, { animate: false })
    expect(zoom).toBeCloseTo(150)
  })

  it('leaves the camera alone when everything it involves is in view: the next click lands where it was aimed', async () => {
    // The stage shows 2000 units across: the whole line, from New ticket to Production.
    stageShows(2000)
    for (const id of LOOP_SHAPES) expect(inView(doc(), id), id).toBe(true)
    await goToFinding(loop())
    expect(open()).toBe(loop())
    expect(selection().nodeIds).toEqual(['n_agent'])
    expect(fit).not.toHaveBeenCalled()
    expect(setPose).not.toHaveBeenCalled()
    await goToFinding(noWayIn())
    await goToFinding(noWayOn())
    expect(fit).not.toHaveBeenCalled()
  })

  it('frames it when one of the shapes it involves is off the stage, or under the playback bar at its foot', async () => {
    // 1000 units across: Coding agent, 600 to the west of the middle, is off the stage.
    stageShows(1000)
    expect(inView(doc(), 'n_agent')).toBe(false)
    await goToFinding(loop())
    expect(fit).toHaveBeenCalledTimes(1)
    expect(fit).toHaveBeenLastCalledWith(LOOP_SHAPES, { padding: 0.2, animate: false })

    // 2000 units across, and Reviewer dragged to the south: on the stage, 60 pixels from its lower edge, where
    // the playback bar and the toasts stand.
    stageShows(2000)
    useDoc.getState().updateNode('n_reviewer', { position: { x: 120, z: 880 } })
    expect(inView(doc(), 'n_reviewer')).toBe(false)
    await goToFinding(loop())
    expect(fit).toHaveBeenCalledTimes(2)
    // Clear of the foot, 150 pixels up: in view again.
    useDoc.getState().updateNode('n_reviewer', { position: { x: 120, z: 700 } })
    expect(inView(doc(), 'n_reviewer')).toBe(true)
    await goToFinding(loop())
    expect(fit).toHaveBeenCalledTimes(2)
  })

  it('is false for a finding that is not in the list, and changes nothing', async () => {
    useUI.getState().select({ nodeIds: ['n_new_ticket'] })
    expect(await goToFinding('loopWithoutLimit:gone')).toBe(false)
    expect(open()).toBeNull()
    expect(selection().nodeIds).toEqual(['n_new_ticket'])
    expect(fit).not.toHaveBeenCalled()
  })

  it('says which layer to show when the finding is on a hidden layer: it is the active one, stays hidden, and nothing on it is selected', async () => {
    const above = useDoc.getState().addLayer({ name: 'Above' })
    const note = useDoc.getState().addNode({ kind: 'text', label: 'A note', x: 0, z: 0, layerId: above })
    useDoc.getState().updateLayer('line', { visible: false })
    useUI.getState().setActiveLayer(above)
    useUI.getState().select({ nodeIds: [note] })
    expect(await goToFinding(loop())).toBe(true)
    expect(said()).toEqual(['Show the layer The line to see it.'])
    expect(doc().layers.find((layer) => layer.id === 'line')?.visible).toBe(false)
    // The layer's own keys now show it.
    expect(useUI.getState().activeLayerId).toBe('line')
    // It is open, so that its fix can be applied; what cannot be seen is not selected or framed.
    expect(open()).toBe(loop())
    expect(selection()).toEqual({ nodeIds: [], edgeIds: [] })
    expect(fit).not.toHaveBeenCalled()
  })

  it('opens the diagram inside a shape for a finding that is in it, and comes back out for one of the main diagram', async () => {
    const outside = noWayIn()
    const { inner, staging } = withInside()
    const inside = findings().find((one) => 'node' in one.at && one.at.diagram === inner)
    if (!inside) throw new Error('The advice says nothing inside Coding agent')
    expect(await goToFinding(inside.id)).toBe(true)
    expect(doc().openDiagramId).toBe(inner)
    expect(selection().nodeIds).toContain(staging)
    expect(selection().edgeIds).toEqual([])
    expect(open()).toBe(inside.id)
    expect(fit).toHaveBeenLastCalledWith(expect.arrayContaining([staging]), expect.anything())

    expect(await goToFinding(outside)).toBe(true)
    expect(doc().openDiagramId ?? null).toBeNull()
    expect(selection().nodeIds).toEqual(['n_staging', 'n_production'])
    expect(open()).toBe(outside)
  })

  it('opens a finding about a step of a scenario and selects nothing', async () => {
    const scenarioId = useDoc.getState().addScenario(
      createScenario({
        name: 'Told',
        steps: [
          { id: 's1', hops: [{ edge: 'e_new_ticket_to_agent' }], say: '' },
          { id: 's2', hops: [{ edge: 'gone' }], say: '' },
        ],
      }),
    )
    useUI.getState().setScenario(scenarioId)
    const step = findings().find((one) => 'scenario' in one.at)
    if (!step) throw new Error('The advice says nothing about the step')
    useUI.getState().select({ nodeIds: ['n_new_ticket'] })
    expect(await goToFinding(step.id)).toBe(true)
    expect(selection()).toEqual({ nodeIds: [], edgeIds: [] })
    expect(open()).toBe(step.id)
    expect(fit).not.toHaveBeenCalled()
  })

  it('closes it again', async () => {
    await goToFinding(loop())
    leaveFinding()
    expect(open()).toBeNull()
    // The selection is the person's: closing a finding leaves it.
    expect(selection().nodeIds).toEqual(['n_agent'])
  })
})

describe('putting a diagram on the stage', () => {
  it('goes in through the shape that leads to it, and is true at once for the one that is open', async () => {
    const { inner } = withInside()
    expect(await showDiagram(null)).toBe(true)
    expect(await showDiagram(inner)).toBe(true)
    expect(doc().openDiagramId).toBe(inner)
    expect(await showDiagram(inner)).toBe(true)
    expect(await showDiagram(null)).toBe(true)
    expect(doc().openDiagramId ?? null).toBeNull()
  })

  it('is false for a diagram no shape leads to', async () => {
    expect(await showDiagram('nowhere')).toBe(false)
    expect(doc().openDiagramId ?? null).toBeNull()
  })
})

describe('stepping through the list', () => {
  it('goes forward in the order of the list, the loop first, and round at the end', () => {
    expect(steppedFindings().map((one) => one.code)).toEqual(['loopWithoutLimit', 'badEndsHere', 'unreached'])
    stepFinding(1)
    expect(open()).toBe(loop())
    expect(selection().nodeIds).toEqual(['n_agent'])
    stepFinding(1)
    expect(open()).toBe(noWayOn())
    expect(selection().nodeIds).toEqual(['n_ci'])
    stepFinding(1)
    expect(open()).toBe(noWayIn())
    expect(selection().nodeIds).toEqual(['n_staging', 'n_production'])
    stepFinding(1)
    expect(open()).toBe(loop())
  })

  it('goes backward, and round at the start', () => {
    stepFinding(-1)
    expect(open()).toBe(noWayIn())
    stepFinding(-1)
    expect(open()).toBe(noWayOn())
    stepFinding(-1)
    expect(open()).toBe(loop())
    stepFinding(-1)
    expect(open()).toBe(noWayIn())
  })

  it('goes through the ideas too while they are shown, and without them while they are not', () => {
    useDoc.getState().setDocument(gapsDoc())
    const all = findings().map((one) => one.id)
    const ideas = findings().filter((one) => one.level === 'hint').map((one) => one.id)
    expect(ideas.length).toBeGreaterThan(0)
    expect(steppedFindings().map((one) => one.id)).toEqual(all.filter((id) => !ideas.includes(id)))
    useBuild.getState().setShowIdeas(true)
    const seen: Array<string | null> = []
    for (let press = 0; press <= all.length; press++) {
      stepFinding(1)
      seen.push(open())
    }
    expect(seen).toEqual([...all, all[0]])
    useBuild.getState().setShowIdeas(false)
    // The open finding is an idea that is not stepped through any more: the step starts over.
    useBuild.getState().setOpenFinding(ideas[ideas.length - 1])
    stepFinding(1)
    expect(open()).toBe(steppedFindings()[0].id)
  })

  it('does nothing when there is nothing to go to', () => {
    useDoc.getState().newDocument('Empty')
    expect(steppedFindings()).toEqual([])
    stepFinding(1)
    stepFinding(-1)
    expect(open()).toBeNull()
  })
})

describe('going to the finding at a shape', () => {
  it('goes to Build when another view is open, then to the first finding at that shape', async () => {
    useUI.getState().setFactoryView('simulate')
    expect(await goToFindingAt({ node: 'n_production' })).toBe(true)
    expect(useUI.getState().factoryView).toBe('build')
    expect(open()).toBe(noWayIn())
    expect(selection().nodeIds).toEqual(['n_staging', 'n_production'])
  })

  it('prefers the finding that is at the shape to one it is only on the way of', async () => {
    // CI pipeline is in the loop, and has a finding of its own.
    expect(await goToFindingAt({ node: 'n_ci' })).toBe(true)
    expect(open()).toBe(noWayOn())
    // Pull request has none of its own: the one it is involved in.
    expect(await goToFindingAt({ node: 'n_pull_request' })).toBe(true)
    expect(open()).toBe(loop())
  })

  it('shows the ideas when an idea is what there is at the shape', async () => {
    useDoc.getState().setDocument(gapsDoc())
    const idea = findings().find((one) => one.level === 'hint' && one.all.some((ref) => 'node' in ref && ref.node === 'monitoring'))
    if (!idea) throw new Error('The factory with gaps has no idea about Monitoring')
    expect(useBuild.getState().showIdeas).toBe(false)
    expect(await goToFindingAt({ node: 'monitoring' })).toBe(true)
    expect(open()).toBe(idea.id)
    expect(useBuild.getState().showIdeas).toBe(true)
  })

  it('is false for a shape with nothing to fix, and in Basic', async () => {
    expect(await goToFindingAt({ node: 'n_new_ticket' })).toBe(false)
    expect(open()).toBeNull()
    useUI.setState({ appMode: 'basic', factoryView: 'story' })
    expect(await goToFindingAt({ node: 'n_ci' })).toBe(false)
    expect(useUI.getState().factoryView).toBe('story')
  })
})
