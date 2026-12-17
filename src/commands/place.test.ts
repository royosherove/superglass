// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { shapesNamed } from '../api/testing/large'
import { CLASSIC_THEME, defaultShapeTheme } from '../art/registry'
import { conceptById, DEFAULT_EDGE_STYLE } from '../model/defaults'
import { LINK_ROLE_STYLE } from '../model/factory'
import { footprintBounds, rectsIntersect } from '../model/geometry'
import type { NodeItem } from '../model/types'
import { LIMITS } from '../model/validate'
import { bridge, stagePoint } from '../scene/bridge'
import { standInStage } from '../scene/overlay/testing/fakeStage'
import { nameRoom } from '../scene/nodes/labelLayout'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { PlacingSpec } from '../store/uiStore'
import { CONNECT_GAP, SIBLING_GAP } from './connected'
import { registerAllCommands } from './defs'
import { doc, node, press, resetApp, select, toasts, ui } from './defs/testkit'
import { dropArmedShape, isArmed, letGoToDropAlone, shapeTheNextJoins, shapeToJoin } from './place'
import { installHotkeys } from './registry'

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())
// The real one answers null without a scene, as this does until a test says where the pointer is.
// A picture's proportions are read by the browser, which no test here has: the armed picture lands in the usual slab.
vi.mock('./images', async (original) => ({
  ...(await original<typeof import('./images')>()),
  footprintOfPicture: vi.fn(async () => null),
}))
vi.mock('../scene/bridge', async (original) => ({
  ...(await original<typeof import('../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))

/**
 * "The next shape joins the one in hand": what Enter does with an armed shape in the AI factory interface, on the
 * commands' small document (three shapes a, b, c in a row on the base layer, one shape m on the layer above).
 */

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
  // `resetApp` leaves "show only" as the test before set it: every test here begins with every shape on the stage.
  useUI.setState({ shownNodeIds: null, shownBy: null })
  vi.mocked(stagePoint).mockReset().mockReturnValue(null)
})

/** Half a step of the document's grid, to which a new shape's middle is snapped. */
const HALF_STEP = 10

const steps = () => useDoc.getState().past.length
const shapes = () => Object.keys(doc().nodes).length
const connectors = () => Object.keys(doc().edges).length
/** The connectors that end at the given shape. */
const into = (id: string) => Object.values(doc().edges).filter((edge) => edge.target.nodeId === id)
/** The one shape that is selected: after a drop, the shape that was dropped. */
const dropped = () => node(ui().selection.nodeIds[0])

/**
 * How far the shape stands clear of c on c's right: c is 120 wide at x = 480, so its edge is at 540. One gap,
 * give or take the half step by which the grid moves the new shape's middle.
 */
function clearOfC(shape: NodeItem): number {
  return shape.position.x - shape.size.width / 2 - 540
}

/** Arms a shape as the list and the rail do, with whatever is selected left selected. */
function arm(spec: PlacingSpec): void {
  ui().startPlacing(spec)
}

/** The pointer rests over the stage, at this spot of the layer. */
function pointerRestsAt(x: number, z: number): void {
  standInStage()
  bridge.camera = null
  bridge.pointer.overStage = true
  vi.mocked(stagePoint).mockReturnValue({ x, y: 0, z })
}

describe('an armed picture dropped on a drawing that holds as many shapes as its file may', () => {
  it('is not laid: nothing is selected and the picture stays in hand', async () => {
    resetApp(shapesNamed(LIMITS.nodes, 'a'))
    useUI.setState({ activeLayerId: doc().layers[0].id, toasts: [] })
    arm({ imageSrc: 'data:image/png;base64,AAAA' })

    expect(dropArmedShape()).toBe(true)
    await vi.waitFor(() => expect(ui().toasts).toHaveLength(1))

    expect(Object.keys(doc().nodes)).toHaveLength(LIMITS.nodes)
    expect(ui().selection.nodeIds).toEqual([])
    expect(ui().tool).toBe('place')
  })
})

describe('Enter with a shape armed and one shape selected, in AI factory', () => {
  it('puts what was picked beside the selected shape, joined to it, and opens its name', () => {
    select(['c'])
    arm({ concept: 'queue' })
    press('Enter')
    const queue = dropped()
    // What was picked, never a copy of the cylinder it follows.
    expect(queue).toMatchObject({ concept: 'queue', kind: conceptById('queue')!.kind, label: 'Queue', layerId: 'base' })
    // To the right of c at one gap, level with it.
    expect(queue.position.z).toBe(0)
    expect(Math.abs(clearOfC(queue) - CONNECT_GAP)).toBeLessThanOrEqual(HALF_STEP)
    expect(into(queue.id)).toHaveLength(1)
    expect(into(queue.id)[0]).toMatchObject({ source: { nodeId: 'c', side: 'e' }, target: { nodeId: queue.id, side: 'w' } })
    expect(ui()).toMatchObject({ tool: 'select', placing: null, editing: { type: 'node', id: queue.id } })
  })

  it('makes the connector as a command makes one in AI factory: the look of what it is in a run, in the colour of the one that arrives', () => {
    // b is reached by the dashed, curved, blue connector from a.
    select(['b'])
    arm({ concept: 'ci-pipeline' })
    press('Enter')
    const [connector] = into(dropped().id)
    expect(connector.routing).toBe('curved')
    expect(connector.style).toEqual({ ...DEFAULT_EDGE_STYLE, ...LINK_ROLE_STYLE.flow, color: '#2f5fd0' })
  })

  it('is one undo step for the shape and its connector, and one redo brings both back', () => {
    select(['c'])
    arm({ kind: 'diamond' })
    const before = { steps: steps(), shapes: shapes(), connectors: connectors() }
    press('Enter')
    expect(steps()).toBe(before.steps + 1)
    useDoc.getState().undo()
    expect([shapes(), connectors()]).toEqual([before.shapes, before.connectors])
    useDoc.getState().redo()
    expect([shapes(), connectors()]).toEqual([before.shapes + 1, before.connectors + 1])
  })

  it('goes on from the shape it has just made, so that a line grows to the right', () => {
    select(['c'])
    arm({ concept: 'queue' })
    press('Enter')
    const first = dropped()
    ui().setEditing(null)
    arm({ concept: 'reviewer' })
    press('Enter')
    const second = dropped()
    expect(into(second.id)[0].source.nodeId).toBe(first.id)
    expect(second.position.z).toBe(first.position.z)
    expect(second.position.x).toBeGreaterThan(first.position.x + first.size.width / 2)
  })

  it('fans a second shape after the same one out down the screen', () => {
    select(['c'])
    arm({ kind: 'box' })
    press('Enter')
    const first = dropped()
    ui().setEditing(null)
    select(['c'])
    arm({ kind: 'box' })
    press('Enter')
    const second = dropped()
    expect(second.position).toEqual({ x: first.position.x, z: first.size.depth + SIBLING_GAP })
    expect(into(second.id)[0].source.nodeId).toBe('c')
  })

  it('joins wherever the pointer rests: a pointer over the stage does not say where', () => {
    pointerRestsAt(-400, 300)
    select(['c'])
    arm({ kind: 'box' })
    press('Enter')
    expect(dropped().position.z).toBe(0)
    expect(Math.abs(clearOfC(dropped()) - CONNECT_GAP)).toBeLessThanOrEqual(HALF_STEP)
    expect(into(dropped().id)).toHaveLength(1)
  })

  it('keeps the new shape on the stage while only some shapes are shown', () => {
    ui().showOnly(['a', 'b', 'c'])
    select(['c'])
    arm({ kind: 'box' })
    press('Enter')
    expect(ui().shownNodeIds).toContain(dropped().id)
  })
})

describe('a second shape picked after the same one fans out down the screen', () => {
  // The theme a new diagram starts with draws a concept as a picture, with its name under it.
  beforeEach(() => useDoc.getState().setShapeTheme(defaultShapeTheme()))

  /** Picks a shape after c, gives it a name and says what stands there. */
  function pickedAfterC(concept: string, name: string): NodeItem {
    ui().setEditing(null)
    select(['c'])
    arm({ concept })
    press('Enter')
    useDoc.getState().updateNode(dropped().id, { label: name })
    return dropped()
  }

  it.each([
    ['of one line', 'Triage agent'],
    ['of four lines', 'Triage agent for every incoming customer request of the day'],
  ])('and stands clear of the name of the one over it: a name %s', (_, name) => {
    const first = pickedAfterC('triage-agent', name)
    const second = pickedAfterC('agent', 'Coding agent')
    const nameEnds = first.position.z + nameRoom(first)!.bottom
    expect(second.position.x).toBe(first.position.x)
    expect(second.position.z - second.size.depth / 2).toBeGreaterThan(nameEnds)
    expect(into(second.id)[0].source.nodeId).toBe('c')
  })

  it('keeps the place it always had under a name of one line', () => {
    const first = pickedAfterC('triage-agent', 'Triage agent')
    const second = pickedAfterC('agent', 'Coding agent')
    // An agent is 110 deep: that and the gap between siblings, rounded up to the grid's step of 20.
    expect(second.size.depth + SIBLING_GAP).toBe(150)
    expect(second.position.z - first.position.z).toBe(160)
  })
})

describe('the layer in hand is another than the selected shape’s', () => {
  beforeEach(() => {
    select(['c'])
    ui().setActiveLayer('mid')
    arm({ concept: 'reviewer' })
  })

  it('puts the new shape on the layer in hand, beside its source in plan and never over it, with a connector across the layers', () => {
    useUI.setState({ viewMode: '3d' })
    press('Enter')
    const reviewer = dropped()
    expect(reviewer).toMatchObject({ concept: 'reviewer', layerId: 'mid' })
    expect(reviewer.position.z).toBe(0)
    expect(Math.abs(clearOfC(reviewer) - CONNECT_GAP)).toBeLessThanOrEqual(HALF_STEP)
    expect(into(reviewer.id)[0]).toMatchObject({ source: { nodeId: 'c', side: 'e' }, target: { nodeId: reviewer.id, side: 'w' } })
    expect(ui().activeLayerId).toBe('mid')
  })

  it.each(['2d', '3d'] as const)('steps clear of a shape of any layer that is shown, so that the flat view shows both: added in %s', (viewMode) => {
    useUI.setState({ viewMode })
    // A shape of the base layer stands where the new one would go on the layer above it: the next in c's line.
    useDoc.getState().addNode({ id: 'next', layerId: 'base', x: 700, z: 0 })
    press('Enter')
    const reviewer = dropped()
    expect(reviewer.layerId).toBe('mid')
    expect(reviewer.position.z).toBeGreaterThan(0)
    const apart = Math.abs(reviewer.position.z - node('next').position.z) >= (reviewer.size.depth + node('next').size.depth) / 2
    expect(apart).toBe(true)
  })

  it('makes the same drawing whichever view it is added in', () => {
    useDoc.getState().addNode({ id: 'next', layerId: 'base', x: 700, z: 0 })
    press('Enter')
    const flat = dropped().position
    ui().setEditing(null)
    useDoc.getState().undo()
    useUI.setState({ viewMode: '3d' })
    select(['c'])
    ui().setActiveLayer('mid')
    arm({ concept: 'reviewer' })
    press('Enter')
    expect(dropped().position).toEqual(flat)
  })
})

describe('a concept that the diagram’s own shape theme draws as a sticky note', () => {
  /** Arms the concept Spec with c in hand, in the given theme, and says what Enter is asked to do and does. */
  function specAfterC(theme: string): { kind: string; joinAsked: boolean; connectorsMade: number } {
    useDoc.getState().setShapeTheme(theme)
    select(['c'])
    arm({ concept: 'spec' })
    const before = connectors()
    const joinAsked = shapeToJoin() !== null
    press('Enter')
    return { kind: dropped().kind, joinAsked, connectorsMade: connectors() - before }
  }

  it('is not joined to the shape in hand, and is not said to be: the classic theme', () => {
    expect(specAfterC(CLASSIC_THEME)).toEqual({ kind: 'note', joinAsked: false, connectorsMade: 0 })
  })

  it('is joined where the theme draws it as a picture: the theme a new diagram starts with', () => {
    expect(specAfterC(defaultShapeTheme())).toEqual({ kind: 'art', joinAsked: true, connectorsMade: 1 })
  })

  describe('dropped on its own where the middle of the stage is taken', () => {
    // Only a stands mid-stage; a queue is 190 wide as the classic theme draws it and 150 as a new diagram's does.
    beforeEach(() => {
      useDoc.getState().removeNodes(['b', 'c'])
      useDoc.getState().setShapeTheme(CLASSIC_THEME)
    })

    it('finds room for the shape that lands: one step of its own breadth to the right', () => {
      arm({ concept: 'queue' })
      press('Enter')
      expect(dropped()).toMatchObject({ kind: 'pipe', size: { width: 190 }, position: { x: 240, z: 0 } })
    })

    it('in Basic finds room as it always did, for the shape as a new diagram’s theme draws it', () => {
      useUI.setState({ appMode: 'basic' })
      arm({ concept: 'queue' })
      press('Enter')
      expect(dropped()).toMatchObject({ kind: 'pipe', size: { width: 190 }, position: { x: 200, z: 0 } })
    })
  })
})

describe('Enter drops the armed shape on its own, as it always did', () => {
  /** Drops with Enter and says whether a connector came with the shape. */
  function dropsAlone(): boolean {
    const before = { shapes: shapes(), connectors: connectors() }
    press('Enter')
    expect(shapes()).toBe(before.shapes + 1)
    return connectors() === before.connectors
  }

  it('with nothing selected', () => {
    arm({ concept: 'queue' })
    expect(shapeToJoin()).toBeNull()
    expect(dropsAlone()).toBe(true)
  })

  it('with several shapes selected, and with a connector selected', () => {
    select(['a', 'b'])
    arm({ concept: 'queue' })
    expect(dropsAlone()).toBe(true)
    ui().setEditing(null)
    select([], ['ab'])
    arm({ concept: 'queue' })
    expect(dropsAlone()).toBe(true)
    ui().setEditing(null)
    select(['c'], ['ab'])
    arm({ concept: 'queue' })
    expect(dropsAlone()).toBe(true)
  })

  it.each(['zone', 'text', 'note'] as const)('when what is armed is a %s', (kind) => {
    select(['c'])
    arm({ kind })
    expect(shapeToJoin()).toBeNull()
    expect(dropsAlone()).toBe(true)
  })

  it('when what is armed is a picture', () => {
    select(['c'])
    arm({ imageSrc: 'data:image/png;base64,AAAA' })
    expect(shapeToJoin()).toBeNull()
    arm({ kind: 'image', imageSrc: 'data:image/png;base64,AAAA' })
    expect(shapeToJoin()).toBeNull()
  })

  it('when the selected shape is scenery itself: a zone, a text or a sticky note', () => {
    for (const kind of ['zone', 'text', 'note'] as const) {
      const id = useDoc.getState().addNode({ kind, layerId: 'top', x: 0, z: 0 })
      select([id])
      arm({ concept: 'queue' })
      expect(shapeToJoin(), kind).toBeNull()
    }
  })

  it('when the shape is armed to stay', () => {
    select(['c'])
    arm({ kind: 'box', keep: true })
    expect(shapeToJoin()).toBeNull()
    expect(dropsAlone()).toBe(true)
    expect(isArmed()).toBe(true)
  })

  it('in Basic, whatever is selected', () => {
    useUI.setState({ appMode: 'basic' })
    select(['c'])
    arm({ concept: 'queue' })
    expect(shapeToJoin()).toBeNull()
    expect(dropsAlone()).toBe(true)
    // Where there is room near the middle of the stage, not beside the selected shape.
    expect(dropped().position.x).toBeLessThan(node('c').position.x)
  })
})

describe('a shape dropped on its own in 3D, on an empty layer over shapes of the layers under it', () => {
  // Mid-stage, where a lone drop goes first, a stands on the base layer and m on the one above it.
  beforeEach(() => {
    useUI.setState({ viewMode: '3d' })
    ui().setActiveLayer('top')
    arm({ concept: 'queue' })
  })

  /** The shapes that were there and that the dropped one lies on in plan. */
  function liesOn(): string[] {
    const mine = footprintBounds(dropped())
    return ['a', 'b', 'c', 'm'].filter((id) => rectsIntersect(mine, footprintBounds(node(id))))
  }

  it('in AI factory stands clear of the shapes of every layer that is shown, so that the flat view shows each', () => {
    press('Enter')
    expect(dropped().layerId).toBe('top')
    expect(liesOn()).toEqual([])
  })

  it('in AI factory is not kept away by a layer that is hidden', () => {
    useDoc.getState().updateLayer('base', { visible: false })
    useDoc.getState().updateLayer('mid', { visible: false })
    press('Enter')
    expect(dropped().position).toEqual({ x: 0, z: 0 })
  })

  it('in Basic lands mid-stage, over them, as it always did', () => {
    useUI.setState({ appMode: 'basic' })
    press('Enter')
    expect(dropped().position).toEqual({ x: 0, z: 0 })
    expect(liesOn()).toEqual(['a', 'm'])
  })
})

describe('a layer in hand that cannot take a shape', () => {
  it.each([
    ['hidden', { visible: false }, /^Mid is hidden\. Show it/],
    ['locked', { locked: true }, /^Mid is locked\. Unlock it/],
  ] as const)('says so with the toast it always had and adds nothing: %s', (_, patch, sentence) => {
    select(['c'])
    useUI.setState({ activeLayerId: 'mid' })
    useDoc.getState().updateLayer('mid', patch)
    select(['c'])
    arm({ concept: 'queue' })
    const before = { shapes: shapes(), connectors: connectors() }
    expect(dropArmedShape()).toBe(false)
    expect([shapes(), connectors()]).toEqual([before.shapes, before.connectors])
    expect(toasts().at(-1)).toMatch(sentence)
  })

  it.each([
    ['hidden', { visible: false }],
    ['locked', { locked: true }],
  ] as const)('promises no join that Enter would refuse, at rest or armed, and Esc puts the tool down at once: %s', (_, patch) => {
    useUI.setState({ activeLayerId: 'mid' })
    select(['c'])
    expect(shapeTheNextJoins()?.id).toBe('c')
    useDoc.getState().updateLayer('mid', patch)
    // Build's sentence at rest follows this one answer (ui/factory/build/index.ts).
    expect(shapeTheNextJoins()).toBeNull()
    arm({ concept: 'queue' })
    // The bar's sentence follows this one answer (ui/chrome/useStatus.ts).
    expect(shapeToJoin()).toBeNull()
    expect(toasts()).toEqual([])
    press('Escape')
    expect(isArmed()).toBe(false)
    expect(ui().selection.nodeIds).toEqual(['c'])
  })
})

describe('Esc while Enter would join', () => {
  it('first lets go of the selected shape and keeps the armed one; Enter then drops it on its own; a second Esc puts the tool down', () => {
    select(['c'])
    arm({ concept: 'queue' })
    press('Escape')
    expect(ui().selection.nodeIds).toEqual([])
    expect(isArmed()).toBe(true)
    expect(ui().placing).toEqual({ concept: 'queue' })

    const before = connectors()
    press('Enter')
    expect(dropped().concept).toBe('queue')
    expect(connectors()).toBe(before)
    expect(isArmed()).toBe(false)

    ui().setEditing(null)
    select(['c'])
    arm({ concept: 'queue' })
    press('Escape')
    press('Escape')
    expect(isArmed()).toBe(false)
    expect(ui().tool).toBe('select')
  })

  it('is what it always was where Enter would not join: one press puts the tool down and the selection stays', () => {
    const cases: Array<() => void> = [
      () => (select(['a', 'b']), arm({ concept: 'queue' })),
      () => (select(['c']), arm({ kind: 'zone' })),
      () => (select(['c']), arm({ kind: 'box', keep: true })),
      () => (useUI.setState({ appMode: 'basic' }), select(['c']), arm({ concept: 'queue' })),
    ]
    for (const given of cases) {
      given()
      const selected = ui().selection.nodeIds
      expect(letGoToDropAlone()).toBe(false)
      press('Escape')
      expect(isArmed()).toBe(false)
      expect(ui().selection.nodeIds).toEqual(selected)
    }
  })
})
