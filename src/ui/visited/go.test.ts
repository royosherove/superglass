// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toasts, ui } from '../../commands/defs/testkit'
import type { FakeCamera } from '../../commands/defs/testkit'
import { holdSelection, isHoldingSelection } from '../../commands/hold'
import { flattenToRoot, trailOf } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import type { RecentRow } from '../../persistence/recentList'
import { closeDiagram, openDiagramOf } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { goToDiagramAt, goToItems, outlook, press } from './go'
import { whose } from './keeper'
import { useVisited } from './store'
import { drawingWithADiagramInside, atRest, freshPage, places, visitByHand } from './testkit'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * The rows of File, Recent diagrams, the drawing each puts on the stage when it is chosen, the rows that were
 * chosen, and which drawings are examples nobody changed, as each test sets them.
 */
const file = vi.hoisted(() => ({ rows: [] as RecentRow[], holds: new Map<string, ArchDocument>(), chosen: [] as string[], examples: new Set<string>() }))
vi.mock('../../persistence/recentList', () => ({
  recentRows: () => file.rows,
  openRecentRow: async (row: RecentRow) => {
    file.chosen.push(row.key)
    const drawing = file.holds.get(row.key)
    if (drawing) useDoc.getState().setDocument(drawing)
  },
}))
vi.mock('../../persistence/builtInExample', () => ({ isExample: (doc: ArchDocument) => file.examples.has(doc.id) }))

const doc = () => useDoc.getState().doc
const selected = () => [...ui().selection.nodeIds, ...ui().selection.edgeIds]
const way = () => trailOf(doc()).map((frame) => frame.viaNodeId)
const says = () => [outlook('back').says, outlook('forward').says]
const lit = () => [outlook('back').lit, outlook('forward').lit]

async function go(by: 'back' | 'forward'): Promise<void> {
  press(by)
  await atRest()
}

/** A person goes into the diagram inside a shape, or out of the open one. */
async function travel(inThrough?: string): Promise<void> {
  if (inThrough) await openDiagramOf(inThrough, { create: false })
  else await closeDiagram()
  await atRest()
}

let camera: FakeCamera

beforeEach(() => {
  file.rows = []
  file.holds.clear()
  file.chosen = []
  file.examples.clear()
  camera = freshPage()
})

describe("the everyday case", () => {
  it('a new session: both greyed; one place: both greyed; a second lights “Go back”; back lights “Go forward”', async () => {
    expect([lit(), says()]).toEqual([
      [false, false],
      ['Nowhere to go back to yet', 'Nothing to go forward to until you go back'],
    ])
    await visitByHand(['a'])
    expect([lit(), says()]).toEqual([
      [false, false],
      ['This is the first place you visited', 'Nothing to go forward to until you go back'],
    ])
    await visitByHand(['b'])
    expect([lit(), says()]).toEqual([
      [true, false],
      ['Go back to “Client”', 'Nothing to go forward to until you go back'],
    ])
    await go('back')
    expect(selected()).toEqual(['a'])
    expect([lit(), says()]).toEqual([
      [false, true],
      ['This is the first place you visited', 'Go forward to “Route”'],
    ])
    await go('forward')
    expect(selected()).toEqual(['b'])
    expect(places()).toEqual({ list: ['a', 'b'], at: 1 })
  })

  it('a new place after going back drops what was forward', async () => {
    await visitByHand(['a'])
    await visitByHand(['b'])
    await go('back')
    await visitByHand(['c'])
    expect(places()).toEqual({ list: ['a', 'c'], at: 1 })
    expect(lit()).toEqual([true, false])
  })

  it('beyond the letter: one place visited and then nothing highlighted, “Go back” is lit and goes to that place', async () => {
    await visitByHand(['a'])
    useUI.getState().clearSelection()
    expect([outlook('back').lit, outlook('back').says]).toEqual([true, 'Go back to “Client”'])
    await go('back')
    expect(selected()).toEqual(['a'])
    expect(places()).toEqual({ list: ['a'], at: 0 })
  })
})

describe('going to a place', () => {
  it('lights a place of the open diagram within the press itself, with no task between', async () => {
    await visitByHand(['a'])
    await visitByHand(['b'])
    press('back')
    expect(selected()).toEqual(['a'])
    await atRest()
    expect(places()).toEqual({ list: ['a', 'b'], at: 0 })
  })

  it('puts the layer of the shape in hand and brings it into view by the least move', async () => {
    await visitByHand(['m'])
    await visitByHand(['b'])
    camera.calls.length = 0
    await go('back')
    expect(ui().activeLayerId).toBe('mid')
    expect(camera.calls).toContainEqual(['fit', ['m'], { least: true }])
  })

  it('back into a diagram that is opened as it was left, the place is lit where it stands: the view is not moved a second time', async () => {
    await visitByHand(['b'])
    await travel('c')
    await visitByHand(['x'])
    await travel()
    camera.calls.length = 0
    await go('back')
    expect([way(), selected()]).toEqual([['c'], ['x']])
    expect(camera.calls).not.toContainEqual(['fit', ['x'], { least: true }])
  })

  it('a door that finds a shape in a diagram the arrows have been back into brings that shape into view, as it always did', async () => {
    await visitByHand(['b'])
    await travel('c')
    await visitByHand(['x'])
    await travel()
    await go('back')
    await travel()
    camera.calls.length = 0
    expect(goToItems({ way: ['c'], nodeIds: ['x'], edgeIds: [] })).toBe(true)
    await atRest()
    expect([way(), selected()]).toEqual([['c'], ['x']])
    expect(camera.calls).toContainEqual(['fit', ['x'], { least: true }])
  })

  it('a connector is lit and brought into view by its two ends', async () => {
    await visitByHand([], ['ab'])
    await visitByHand(['c'])
    camera.calls.length = 0
    await go('back')
    expect(selected()).toEqual(['ab'])
    expect(camera.calls).toContainEqual(['fit', ['a', 'b'], { least: true }])
  })

  it('several selected together are all lit again', async () => {
    await visitByHand(['a', 'b'], ['ab'])
    await visitByHand(['c'])
    await go('back')
    expect(selected()).toEqual(['a', 'b', 'ab'])
  })

  it("under the keyboard's hold the place is lit ALONE, and the hold ends as at a click", async () => {
    await visitByHand(['a'])
    await visitByHand(['b'])
    holdSelection()
    await go('back')
    expect(selected()).toEqual(['a'])
    expect(isHoldingSelection()).toBe(false)
  })

  it('goes into another diagram by the way the person took, and out again in one move', async () => {
    await visitByHand(['b'])
    await travel('c')
    await visitByHand(['x'])
    await visitByHand(['y'])
    await travel()
    await travel()
    // Out through `c`: the stage lit the shape the diagram was left through, and that is a visit.
    expect(places()).toEqual({ list: ['b', 'c/x', 'c/y', 'c'], at: 3 })
    await go('back')
    expect([way(), selected()]).toEqual([['c'], ['y']])
    expect(outlook('back').says).toBe('Go back to “Guardrail”')
    await go('back')
    await go('back')
    expect([way(), selected()]).toEqual([[], ['b']])
    expect(outlook('forward').says).toBe('Go forward to “Guardrail” in “Inside Client”')
    await go('forward')
    expect([way(), selected()]).toEqual([['c'], ['x']])
  })

  it('inside a diagram just entered, with nothing highlighted, “Go back” travels out to the place highlighted last', async () => {
    await visitByHand(['a'])
    await travel('a')
    expect(selected()).toEqual([])
    expect(outlook('back').says).toBe('Go back to “Client” in “Test diagram”')
    await go('back')
    expect([way(), selected()]).toEqual([[], ['a']])
    expect(places()).toEqual({ list: ['a'], at: 0 })
  })

  it('quick presses all count: four presses are four places, with ONE travel out', async () => {
    await visitByHand(['a'])
    await visitByHand(['b'])
    await visitByHand(['c'])
    await travel('c')
    await visitByHand(['x'])
    await visitByHand(['y'])
    let travels = 0
    const stop = useUI.subscribe((state, prev) => {
      if (state.diagramTransition !== null && prev.diagramTransition === null) travels++
    })
    for (let index = 0; index < 4; index++) press('back')
    await atRest()
    stop()
    expect([way(), selected(), travels]).toEqual([[], ['a'], 1])
    expect(places().at).toBe(0)
  })

  it("pressed twice while a diagram the person opened has not come to rest: the stage rests first, then goes to the place asked last", async () => {
    await visitByHand(['a'])
    await visitByHand(['b'])
    await visitByHand(['c'])
    const coming = openDiagramOf('c', { create: false })
    // With no motion the diagram is on the stage at once, nothing lit: the first press asks for `c` itself, the second for `b`.
    press('back')
    expect(selected()).toEqual([])
    press('back')
    await coming
    await atRest()
    expect([way(), selected()]).toEqual([[], ['b']])
    expect(places()).toEqual({ list: ['a', 'b', 'c'], at: 1 })
  })

  it('writes nothing to the drawing and adds no Undo step, after twenty goings across two diagrams', async () => {
    await visitByHand(['a'])
    await travel('a')
    await visitByHand(['x'])
    await visitByHand([], ['xy'])
    await travel()
    await go('back')
    await go('back')
    await go('back')
    const before = { drawing: structuredClone(flattenToRoot(doc())), past: useDoc.getState().past.length, dirty: useDoc.getState().dirty }
    for (let index = 0; index < 10; index++) {
      await go('forward')
      await go('forward')
      await go('back')
      await go('back')
    }
    expect([way(), selected()]).toEqual([[], ['a']])
    expect({ drawing: flattenToRoot(doc()), past: useDoc.getState().past.length, dirty: useDoc.getState().dirty }).toEqual(before)
  })
})

describe('a place that is gone', () => {
  it('is passed over and said, once for that press; it stays in the list and Undo makes it a place again', async () => {
    await visitByHand(['a'])
    await visitByHand(['b'])
    await visitByHand(['c'])
    await visitByHand(['a'])
    useDoc.getState().removeNodes(['a'])
    await atRest()
    await go('back')
    expect(selected()).toEqual(['c'])
    expect(toasts()).toEqual(['Passed over “Client”: it is no longer in this drawing.'])
    await go('back')
    expect(selected()).toEqual(['b'])
    expect(toasts()).toHaveLength(1)
    expect([outlook('back').lit, outlook('back').says]).toEqual([false, '“Client” is no longer in this drawing'])
    useDoc.getState().undo()
    await atRest()
    expect(outlook('back').says).toBe('Go back to “Client”')
    await go('back')
    expect(selected()).toEqual(['a'])
    expect(places()).toEqual({ list: ['a', 'b', 'c', 'a'], at: 0 })
  })

  it('a shape on a layer that is then hidden is passed over with its own sentence, and never selected', async () => {
    await visitByHand(['a'])
    await visitByHand(['m'])
    await visitByHand(['b'])
    useDoc.getState().updateLayer('mid', { visible: false })
    await go('back')
    expect(selected()).toEqual(['a'])
    expect(toasts()).toEqual(['Passed over “Cache”: it is on a hidden layer.'])
  })

  it('a shape on a layer that is then dimmed is passed over as dimmed: it stands on the stage', async () => {
    await visitByHand(['a'])
    await visitByHand(['m'])
    await visitByHand(['b'])
    useUI.getState().setFocusLayers(['base'])
    expect(outlook('back').says).toBe('Go back to “Client”')
    await go('back')
    expect(selected()).toEqual(['a'])
    expect(toasts()).toEqual(['Passed over “Cache”: it is on a dimmed layer.'])
    await visitByHand(['b'])
    useUI.getState().setFocusLayers(['top'])
    expect([outlook('back').lit, outlook('back').says]).toEqual([false, 'The 2 places before are on a dimmed layer'])
  })

  it('a place of a diagram inside whose layer is hidden there is passed over from outside without a travel: a lit arrow names what it can highlight', async () => {
    await visitByHand(['b'])
    await travel('a')
    await visitByHand(['x'])
    useDoc.getState().updateLayer(doc().groundLayerId, { visible: false })
    await travel()
    expect(places().list).toEqual(['b', 'a/x', 'a'])
    expect([outlook('back').lit, outlook('back').says]).toEqual([true, 'Go back to “Route”'])
    await go('back')
    expect([way(), selected()]).toEqual([[], ['b']])
    expect(toasts()).toEqual(['Passed over “Guardrail”: it is on a hidden layer.'])
    expect([outlook('forward').lit, outlook('forward').says]).toEqual([true, 'Go forward to “Client”'])
  })

  it('what is known on arrival alone (a dimming the window keeps for that diagram) is said of the place the stage stands at, never as passed over', async () => {
    await visitByHand(['b'])
    await travel('a')
    await visitByHand(['x'])
    await travel()
    await visitByHand(['b'])
    const inside = flattenToRoot(doc()).diagrams!.g.groundLayerId
    const dimsInside = useUI.subscribe((state) => {
      if (trailOf(doc()).length > 0 && state.focusLayerIds.length === 0) useUI.getState().setFocusLayers([`not ${inside}`])
    })
    await go('back')
    await go('back')
    dimsInside()
    expect([way(), selected()]).toEqual([['a'], []])
    expect(toasts()).toEqual(['“Guardrail” is on a dimmed layer.'])
  })

  it('a place inside a diagram is passed over once the shape it was entered through is deleted, though another shape opens that diagram', async () => {
    await travel('a')
    await visitByHand(['x'])
    await travel()
    await visitByHand(['b'])
    useDoc.getState().removeNodes(['a'])
    await atRest()
    // Two places: the shape the diagram was left through, and the one inside it.
    expect([outlook('back').lit, outlook('back').says]).toEqual([false, 'Right now you cannot go to the 2 places before'])
  })

  it('several passed over in one press are counted', async () => {
    await visitByHand(['m'])
    await visitByHand(['a'])
    await visitByHand(['b'])
    await visitByHand(['c'])
    useDoc.getState().removeNodes(['a', 'b'])
    await atRest()
    await go('back')
    expect(selected()).toEqual(['m'])
    expect(toasts()).toEqual(['Passed over 2 places that are no longer in this drawing.'])
  })
})

const OTHER = 'd_other'

/** Another drawing comes onto the stage by the person's own hand, with the same shapes under another id. */
function open(id: string, name: string): ArchDocument {
  useDoc.getState().setDocument({ ...drawingWithADiagramInside(), id, name })
  return doc()
}

/** File, Recent diagrams gets a row that puts `drawing` back on the stage (as `comes`, where it comes back as another copy). */
function listed(drawing: ArchDocument, from: 'kept' | 'file' = 'kept', comes: ArchDocument = drawing): RecentRow {
  const row: RecentRow = { key: `${from}:${drawing.id}`, slot: 1, name: drawing.name, detail: '', opens: from === 'kept' ? { from, id: drawing.id } : { from, id: drawing.id, place: 'a.json', kept: false } }
  file.holds.set(row.key, comes)
  return row
}

describe('another drawing', () => {
  /** `a` visited in the first drawing; then another drawing on the stage and `b` visited there. The first has its row. */
  async function twoDrawings(): Promise<ArchDocument> {
    const first = doc()
    await visitByHand(['a'])
    open(OTHER, 'Agent platform 2027')
    // The drawing that left is put away, and has its row, only after the new one stands: the rows are asked a task later.
    file.rows = [listed(first)]
    await atRest()
    await visitByHand(['b'])
    return first
  }

  it('the arrow is lit and names the drawing; a press opens it by its row of File, Recent diagrams and lights the place, with no message of its own', async () => {
    const first = await twoDrawings()
    expect([outlook('back').lit, outlook('back').says]).toEqual([true, 'Go back to “Client” in “Test diagram”'])
    await go('back')
    expect(file.chosen).toEqual([`kept:${first.id}`])
    expect([doc().id, selected()]).toEqual([first.id, ['a']])
    expect(toasts()).toEqual([])
    expect(places()).toEqual({ list: ['a', 'b'], at: 0 })
  })

  it('and forward again into the drawing that was left for it', async () => {
    const first = await twoDrawings()
    // As File's list has it once the first drawing is back on the stage: the one that was left for it has its row.
    file.rows = [listed(first), listed(doc())]
    await go('back')
    expect(outlook('forward').says).toBe('Go forward to “Route” in “Agent platform 2027”')
    await go('forward')
    expect([doc().id, selected()]).toEqual([OTHER, ['b']])
  })

  it('a place inside a diagram of the other drawing: the drawing is opened, then the stage goes in through the shape the person went through', async () => {
    const first = doc()
    await travel('c')
    await visitByHand(['x'])
    open(OTHER, 'Agent platform 2027')
    file.rows = [listed(first)]
    await atRest()
    await visitByHand(['b'])
    expect(outlook('back').says).toBe('Go back to “Guardrail” in “Test diagram”')
    await go('back')
    expect([doc().id, way(), selected()]).toEqual([first.id, ['c'], ['x']])
  })

  it('with nothing highlighted in the drawing that is open, “Go back” goes to the place highlighted last, in the drawing that was left', async () => {
    const first = doc()
    await visitByHand(['a'])
    await visitByHand(['b'])
    open(OTHER, 'Agent platform 2027')
    file.rows = [listed(first)]
    await atRest()
    expect(outlook('back').says).toBe('Go back to “Route” in “Test diagram”')
    await go('back')
    expect([doc().id, selected()]).toEqual([first.id, ['b']])
    expect(places()).toEqual({ list: ['a', 'b'], at: 1 })
  })

  it('where a kept copy with unkept work and its file both open the drawing, the kept copy is opened: the file is without that work', async () => {
    const first = await twoDrawings()
    file.rows = [listed(first, 'file'), listed(first, 'kept'), listed(first, 'file')]
    await go('back')
    expect(file.chosen).toEqual([`kept:${first.id}`])
  })

  it('an example nobody changed that comes back as a new copy: the place is the new copy\'s, and is lit', async () => {
    file.examples = new Set([doc().id, 'd_again'])
    const first = await twoDrawings()
    file.rows = [listed(first, 'kept', { ...first, id: 'd_again' })]
    await go('back')
    expect([doc().id, selected()]).toEqual(['d_again', ['a']])
  })

  it('where the drawing does not come (the app says why) nothing is lit, and the next press tries again', async () => {
    const first = await twoDrawings()
    file.holds.clear()
    await go('back')
    expect([doc().id, selected(), useVisited.getState().going]).toEqual([OTHER, ['b'], false])
    expect(outlook('back').says).toBe('Go back to “Client” in “Test diagram”')
    file.rows = [listed(first)]
    await go('back')
    expect([doc().id, selected()]).toEqual([first.id, ['a']])
  })

  it('where no row opens it any more, the place is passed over and the arrow says so', async () => {
    await visitByHand(['a'])
    open(OTHER, 'Agent platform 2027')
    await visitByHand(['b'])
    expect([outlook('back').lit, outlook('back').says]).toEqual([false, '“Client” is in a drawing that can no longer be opened from File, Recent diagrams'])
  })

  it('a drawing that dropped off File, Recent diagrams since the arrow was drawn is passed over at the press, and said', async () => {
    await visitByHand(['m'])
    const first = await twoDrawings()
    const other = doc()
    open(first.id, first.name)
    file.rows = [listed(other)]
    await atRest()
    await visitByHand(['c'])
    expect(outlook('back').says).toBe('Go back to “Route” in “Agent platform 2027”')
    file.rows = []
    await go('back')
    expect(toasts()).toEqual(['Passed over “Route”: it is in a drawing that can no longer be opened from File, Recent diagrams.'])
    expect([doc().id, selected(), file.chosen]).toEqual([first.id, ['a'], []])
  })

  it('once that drawing is on the stage again by any road its places are there again', async () => {
    const first = doc()
    await visitByHand(['a'])
    await visitByHand(['b'])
    open(OTHER, 'Agent platform 2027')
    useDoc.getState().setDocument(first)
    await atRest()
    expect(outlook('back').says).toBe('Go back to “Client”')
    await go('back')
    expect(selected()).toEqual(['a'])
    expect(file.chosen).toEqual([])
  })

  it('an example nobody changed, opened anew under another id, is the same drawing: its places are the new copy\'s', async () => {
    file.examples = new Set([doc().id, 'd_again'])
    await visitByHand(['a'])
    await visitByHand(['b'])
    open('d_again', 'Test diagram')
    await atRest()
    expect(outlook('back').says).toBe('Go back to “Client”')
    await go('back')
    expect(selected()).toEqual(['a'])
  })

  it('an example opened anew and left again with nothing visited in the new copy: the arrow says its name still', async () => {
    file.examples = new Set([doc().id, 'd_again'])
    await visitByHand(['a'])
    const again = open('d_again', 'Test diagram')
    await atRest()
    open(OTHER, 'Agent platform 2027')
    file.rows = [listed(again)]
    await atRest()
    await visitByHand(['b'])
    expect(outlook('back').says).toBe('Go back to “Client” in “Test diagram”')
  })
})

describe('going to items that a person found in any diagram of the drawing', () => {
  const INSIDE = { way: ['c'], nodeIds: ['x'], edgeIds: [] }

  it('in the open diagram: lit at once, ONE place more, and one “Go back” returns to where the person was', async () => {
    await visitByHand(['a'])
    expect(goToItems({ way: [], nodeIds: ['m'], edgeIds: [] })).toBe(true)
    expect(selected()).toEqual(['m'])
    await atRest()
    expect(places()).toEqual({ list: ['a', 'm'], at: 1 })
    await go('back')
    expect(selected()).toEqual(['a'])
  })

  it('in a diagram inside a shape: the stage goes in by the way, the items are lit alone, and nothing on the way is a place', async () => {
    await visitByHand(['a'])
    expect(goToItems(INSIDE)).toBe(true)
    // The place is taken at once: the arrows follow before the stage has arrived.
    expect(places()).toEqual({ list: ['a', 'c/x'], at: 1 })
    await atRest()
    expect([way(), selected(), places()]).toEqual([['c'], ['x'], { list: ['a', 'c/x'], at: 1 }])
    await go('back')
    expect([way(), selected(), places()]).toEqual([[], ['a'], { list: ['a', 'c/x'], at: 0 }])
  })

  it('out of a diagram to the top one: what the stage highlights on the way is the going’s own, and no place', async () => {
    await travel('a')
    await visitByHand(['y'])
    const hands = new Set<string>()
    const stop = useUI.subscribe((state, prev) => {
      if (state.selection !== prev.selection) hands.add(whose())
    })
    expect(goToItems({ way: [], nodeIds: ['b'], edgeIds: ['bc'] })).toBe(true)
    await atRest()
    stop()
    expect([...hands]).toEqual(['arrows'])
    expect([way(), selected(), places()]).toEqual([[], ['b', 'bc'], { list: ['a/y', 'b/bc'], at: 1 }])
  })

  it('two findings in one turn: the stage goes to the one found last, and both are places', async () => {
    goToItems(INSIDE)
    goToItems({ way: [], nodeIds: ['b'], edgeIds: [] })
    await atRest()
    expect([way(), selected(), places()]).toEqual([[], ['b'], { list: ['c/x', 'b'], at: 1 }])
  })

  it('under the keyboard’s hold the items are lit alone, and the hold ends', async () => {
    await visitByHand(['a'])
    holdSelection()
    goToItems({ way: [], nodeIds: ['b'], edgeIds: [] })
    expect([selected(), isHoldingSelection()]).toEqual([['b'], false])
  })

  it.each([
    ['a way that opens no diagram', { way: ['b'], nodeIds: ['x'], edgeIds: [] }],
    ['items that the diagram does not hold', { way: ['c'], nodeIds: ['a'], edgeIds: [] }],
  ])('%s: nothing happens', async (_, items) => {
    await visitByHand(['a'])
    expect(goToItems(items)).toBe(false)
    await atRest()
    expect([way(), selected(), places()]).toEqual([[], ['a'], { list: ['a'], at: 0 }])
  })

  it('in front of a room nothing is highlighted and no place is made', async () => {
    await visitByHand(['a'])
    useUI.setState({ presenting: true })
    expect(goToItems(INSIDE)).toBe(false)
    await atRest()
    expect([way(), places()]).toEqual([[], { list: ['a'], at: 0 }])
  })
})

describe('a lit arrow never names a place it then cannot highlight: every cause, wherever the place lies, back and forward', () => {
  const WHERES = ['the open diagram', 'a diagram that is not open', 'another drawing', 'a diagram of another drawing'] as const
  const STANDS = ['between two places', 'before every other place', 'after every other place'] as const
  type Where = (typeof WHERES)[number]
  type Stands = (typeof STANDS)[number]

  const inside = (where: Where): boolean => where === 'a diagram that is not open' || where === 'a diagram of another drawing'
  const far = (where: Where): boolean => where === 'another drawing' || where === 'a diagram of another drawing'

  /** What becomes of the place, and what the app then says of it: `far` of a place in a drawing that is not open. */
  const CAUSES: Record<string, { make: (id: string) => void; says: (far: boolean) => string }> = {
    deleted: { make: (id) => useDoc.getState().removeNodes([id]), says: (far) => (far ? 'is no longer where you visited it' : 'is no longer in this drawing') },
    'on a hidden layer': { make: (id) => useDoc.getState().updateLayer(doc().nodes[id].layerId, { visible: false }), says: () => 'is on a hidden layer' },
    'on a dimmed layer': {
      make: (id) => useUI.getState().setFocusLayers([doc().layers.find((layer) => layer.id !== doc().nodes[id].layerId)?.id ?? useDoc.getState().addLayer()]),
      says: () => 'is on a dimmed layer',
    },
    'on a locked layer': { make: (id) => useDoc.getState().updateLayer(doc().nodes[id].layerId, { locked: true }), says: () => 'is not shown or cannot be selected right now' },
  }

  /** The stage as a press must leave it where it lands nowhere. */
  const stage = () => ({ drawing: doc().id, way: way(), selected: selected(), rowsChosen: [...file.chosen], said: toasts().length })

  const cases = WHERES.flatMap((where) => Object.keys(CAUSES).flatMap((cause) => STANDS.map((stands) => ({ where, cause, stands }))))

  it.each(cases)('$cause in $where, $stands', async ({ where, cause, stands }: { where: Where; cause: string; stands: Stands }) => {
    const target = inside(where) ? 'x' : 'm'
    const name = inside(where) ? '“Guardrail”' : '“Cache”'
    const why = CAUSES[cause].says(far(where))
    const home = doc()
    if (stands !== 'before every other place') await visitByHand(['b'])
    if (far(where)) {
      open(OTHER, 'Agent platform 2027')
      file.rows = [listed(home)]
      await atRest()
    }
    if (inside(where)) await travel('c')
    await visitByHand([target])
    CAUSES[cause].make(target)
    await atRest()

    if (stands === 'after every other place') {
      // The arrows themselves leave the place: it is the last of the list, and the press says what became of it in the drawing on the stage.
      file.rows = [listed(home), listed(doc())]
      const said = toasts().length
      await go('back')
      expect([doc().id, way(), selected(), toasts().slice(said)]).toEqual([home.id, [], ['b'], [`Passed over ${name}: it ${CAUSES[cause].says(false)}.`]])
      expect([outlook('forward').lit, outlook('forward').says]).toEqual([false, `${name} ${why}`])
      const before = stage()
      await go('forward')
      expect(stage()).toEqual(before)
      return
    }

    // The person leaves the place by hand: out of the diagram (the shape it was left through is lit), or by File into the first drawing.
    if (far(where)) {
      file.rows = [listed(doc())]
      useDoc.getState().setDocument(home)
      await atRest()
      await visitByHand(['a'])
    } else if (inside(where)) await travel()
    else await visitByHand(['a'])
    const from = selected()

    if (stands === 'before every other place') {
      expect([outlook('back').lit, outlook('back').says]).toEqual([false, `${name} ${why}`])
      const before = stage()
      await go('back')
      expect(stage()).toEqual(before)
      return
    }

    useUI.setState({ toasts: [] })
    expect([outlook('back').lit, outlook('back').says]).toEqual([true, 'Go back to “Route”'])
    await go('back')
    expect([selected(), toasts()]).toEqual([['b'], [`Passed over ${name}: it ${why}.`]])
    expect(outlook('forward').lit).toBe(true)
    expect(outlook('forward').says).not.toContain(name)
    useUI.setState({ toasts: [] })
    await go('forward')
    expect([selected(), toasts()]).toEqual([from, [`Passed over ${name}: it ${why}.`]])
    // Neither press went to the drawing the place lies in.
    expect([doc().id, file.chosen]).toEqual([home.id, []])
  })

  it.each(['the open drawing', 'another drawing'] as const)('in a diagram that was removed from its shape, in %s: passed over as no longer where it was visited', async (where) => {
    const home = doc()
    await visitByHand(['b'])
    if (where === 'another drawing') open(OTHER, 'Agent platform 2027')
    await travel('c')
    await visitByHand(['x'])
    await travel()
    useDoc.getState().updateNode('c', { explodesTo: undefined })
    if (where === 'another drawing') {
      // The shape the diagram was left through is a place of that drawing too: it is deleted, so that nothing there can be gone to.
      useDoc.getState().removeNodes(['c'])
      file.rows = [listed(doc())]
      useDoc.getState().setDocument(home)
      await atRest()
      await visitByHand(['a'])
      expect([outlook('back').lit, outlook('back').says]).toEqual([true, 'Go back to “Route”'])
      await go('back')
      expect([selected(), toasts(), file.chosen]).toEqual([['b'], ['Passed over 2 places that are no longer where you visited them.'], []])
      return
    }
    expect([outlook('back').lit, outlook('back').says]).toEqual([true, 'Go back to “Route”'])
    await go('back')
    expect([selected(), toasts()]).toEqual([['b'], ['Passed over “Guardrail”: it is no longer where you visited it.']])
  })

  it('what is dimmed in the drawing that is left does not follow the arrows into another: the place they name is highlighted', async () => {
    const home = doc()
    await visitByHand(['m'])
    open(OTHER, 'Agent platform 2027')
    file.rows = [listed(home)]
    await atRest()
    await visitByHand(['b'])
    // The two drawings call their layers by the same ids: without the arrows' care “Cache” would arrive dimmed.
    useUI.getState().setFocusLayers(['base'])
    expect([outlook('back').lit, outlook('back').says]).toEqual([true, 'Go back to “Cache” in “Test diagram”'])
    await go('back')
    expect([doc().id, selected(), ui().focusLayerIds, toasts()]).toEqual([home.id, ['m'], [], []])
  })

  it('and a drawing comes back by the arrows dimmed as it was left: what was dimmed there is passed over, what was in focus is gone to', async () => {
    const home = doc()
    await visitByHand(['m'])
    await visitByHand(['a'])
    useUI.getState().setFocusLayers(['base'])
    open(OTHER, 'Agent platform 2027')
    file.rows = [listed(home)]
    await atRest()
    useUI.getState().setFocusLayers([])
    await visitByHand(['b'])
    expect(outlook('back').says).toBe('Go back to “Client” in “Test diagram”')
    await go('back')
    expect([doc().id, selected(), ui().focusLayerIds]).toEqual([home.id, ['a'], ['base']])
    expect([outlook('back').lit, outlook('back').says]).toEqual([false, '“Cache” is on a dimmed layer'])
  })
})

describe('going to a diagram by a door that leaves no place visited', () => {
  it('moves nothing and leaves what is lit where the stage shows the diagram already', async () => {
    await travel('a')
    ui().select({ nodeIds: ['x'], edgeIds: [] })
    const shown = doc()
    expect(await goToDiagramAt(['a'], () => true)).toBe(true)
    expect([doc() === shown, selected()]).toEqual([true, ['x']])
  })

  it('asks before it looks at the stage: at a no it answers false, where the stage shows the diagram too', async () => {
    await travel('a')
    expect(await goToDiagramAt(['a'], () => false)).toBe(false)
    expect(way()).toEqual(['a'])
  })
})
