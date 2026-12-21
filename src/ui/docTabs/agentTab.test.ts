// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID, refusedBecause } from '../../api/view'
import { MAX_PLACE_TABS } from '../../docTabs/places'
import { WHY_NO_PLACE, WHY_NOT } from '../../docTabs/words'
import { FREE_HAND } from '../../remote/hand'
import { applyAndTell, INNER_TAB_SAID, innerTabsBy } from '../../remote/uiActions'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { tabForAgent } from './agentTab'
import { useDocTabs } from './store'
import { freshPage, shapeWithDiagram } from './testkit'

/*
 * An agent's view action that opens the diagram inside a shape and asks a tab for it, on a page as the start
 * of the app sets it up: the tab is the one that a person's command gives, the stage goes inside, and where no
 * tab can be given nothing of the action is done.
 */

const store = () => useDoc.getState()
const places = () => useDocTabs.getState().places
const inTab = (shape: string) => ({ type: 'openDiagram', shape, tab: true })
const did = async (...actions: object[]): Promise<string[]> => (await applyAndTell(actions, FREE_HAND)).map((told) => told.did)
const asked = vi.fn(() => Promise.reject(new TypeError('no server in this row')))

beforeAll(() => {
  // Reduced motion: a diagram is opened and left without the animation, so the rows need no clock.
  window.matchMedia = ((query: string) => ({ matches: true, media: query })) as unknown as typeof window.matchMedia
})

beforeEach(() => {
  freshPage()
  innerTabsBy(tabForAgent)
  asked.mockClear()
})

afterEach(() => {
  useUI.setState({ presenting: false })
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the door that gives a diagram inside a shape its tab for an agent', () => {
  it('says that a tab was laid, then that it stood already, and the stage stays where it is', () => {
    const shape = shapeWithDiagram('Proofing')
    expect(tabForAgent(shape)).toBe('opened')
    expect(tabForAgent(shape)).toBe('there')
    expect(places()).toHaveLength(1)
    expect(store().doc.openDiagramId ?? null).toBeNull()
  })

  it('says why there is none in the sentence of the greyed row of the command, with its full stop', async () => {
    const shapes = Array.from({ length: MAX_PLACE_TABS + 1 }, (_, n) => shapeWithDiagram(`Loaf ${n + 1}`))
    for (const shape of shapes.slice(0, MAX_PLACE_TABS)) tabForAgent(shape)
    expect(tabForAgent(shapes[MAX_PLACE_TABS])).toEqual({ why: `${WHY_NO_PLACE.full}.` })
    const practice = await import('../../persistence/practice')
    vi.spyOn(practice, 'inPractice').mockReturnValue(true)
    expect(tabForAgent(shapes[0])).toEqual({ why: `${WHY_NOT.practice}.` })
  })
})

describe('an action that opens the diagram inside a shape in a tab, on a page', () => {
  it('lays one place more and takes the stage inside', async () => {
    const shape = shapeWithDiagram('Proofing')
    expect(await did(inTab(shape))).toEqual([INNER_TAB_SAID.opened])
    expect(places().map((place) => [place.diagram, place.way])).toEqual([[store().doc.openDiagramId, [shape]]])
  })

  it('says at a second asking that the tab is there already, and the count of places stays', async () => {
    const shape = shapeWithDiagram('Proofing')
    await did(inTab(shape))
    store().exitDiagram()
    expect(await did(inTab(shape))).toEqual([INNER_TAB_SAID.there])
    expect(places()).toHaveLength(1)
    expect(store().doc.openDiagramId).toBe(places()[0].diagram)
  })

  it('is refused at a fifth by the sentence of the full strip, and the stage stays outside', async () => {
    const shapes = Array.from({ length: MAX_PLACE_TABS + 1 }, (_, n) => shapeWithDiagram(`Loaf ${n + 1}`))
    for (const shape of shapes.slice(0, MAX_PLACE_TABS)) tabForAgent(shape)
    expect(await did(inTab(shapes[MAX_PLACE_TABS]))).toEqual([refusedBecause(`${WHY_NO_PLACE.full}.`)])
    expect(places()).toHaveLength(MAX_PLACE_TABS)
    expect(store().doc.openDiagramId ?? null).toBeNull()
  })

  it('is refused in a practice drawing, which has no tabs', async () => {
    const shape = shapeWithDiagram('Proofing')
    const practice = await import('../../persistence/practice')
    vi.spyOn(practice, 'inPractice').mockReturnValue(true)
    expect(await did(inTab(shape))).toEqual([refusedBecause(`${WHY_NOT.practice}.`)])
    expect(places()).toEqual([])
    expect(store().doc.openDiagramId ?? null).toBeNull()
  })

  it('adds no step of Undo, leaves what is to save as it was, writes nothing into the drawing and asks no server', async () => {
    const shape = shapeWithDiagram('Proofing')
    const before = { steps: store().past.length, redo: store().future.length, dirty: store().dirty, shapes: JSON.stringify(store().doc.nodes), inside: JSON.stringify(store().doc.diagrams) }
    vi.stubGlobal('fetch', asked)
    await did(inTab(shape))
    store().exitDiagram()
    expect({ steps: store().past.length, redo: store().future.length, dirty: store().dirty, shapes: JSON.stringify(store().doc.nodes), inside: JSON.stringify(store().doc.diagrams) }).toEqual(before)
    expect(asked).not.toHaveBeenCalled()
  })

  it('leaves the actions after a refused opening to a stage that stayed outside: a shape of the diagram inside is not found there', async () => {
    const shapes = Array.from({ length: MAX_PLACE_TABS + 1 }, (_, n) => shapeWithDiagram(`Loaf ${n + 1}`))
    for (const shape of shapes.slice(0, MAX_PLACE_TABS)) tabForAgent(shape)
    const last = shapes[MAX_PLACE_TABS]
    const inner = Object.keys(store().doc.diagrams![store().doc.nodes[last].explodesTo!].nodes)[0]
    const said = await did(inTab(last), { type: 'select', shapes: [inner] })
    expect(said[0]).toBe(refusedBecause(`${WHY_NO_PLACE.full}.`))
    expect(said[1]).toBe(DID.nothing)
    expect(useUI.getState().selection.nodeIds).toEqual([])
  })
})
