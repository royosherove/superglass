// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { WHY_NO_PLACE, WHY_NOT } from '../../docTabs/words'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import type { ID } from '../../model/types'
import { recordToasts } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { goInsideByPress } from '../linked/goInside'
import { openPlaceOf } from './placeTabs'
import { useDocTabs } from './store'
import { insideByClick, openInTabOf } from './tabByClick'
import { freshPage, shapeWithDiagram } from './testkit'

// Going inside as it is, watched: the rows read what it was handed.
vi.mock('../linked/goInside', async (original) => {
  const real = await original<typeof import('../linked/goInside')>()
  return { ...real, goInsideByPress: vi.fn(real.goInsideByPress) }
})

/**
 * A click that goes inside a shape, with and without the key that asks for a tab of the diagram inside: what it
 * lays on the strip, what it hands to the going inside, and what it says where no tab can be laid.
 */

const went = vi.mocked(goInsideByPress)
const plain = vi.fn()
const ways = () => useDocTabs.getState().places.map((place) => place.way)
const insideNow = () => useDoc.getState().doc.openDiagramId ?? null
const rests = () => vi.waitFor(() => expect(useUI.getState().diagramTransition).toBeNull())

/** A click with the key that this machine's keyboard holds for "a tab as well": Ctrl here, as the pointer's own reading says. */
const withKey = () => new MouseEvent('click', { ctrlKey: true })
const noKey = () => new MouseEvent('click')

let toasts: ReturnType<typeof recordToasts>
let kiln: ID

beforeAll(() => {
  // Reduced motion: a diagram is opened without the animation, so the rows need no clock.
  window.matchMedia = ((query: string) => ({ matches: true, media: query })) as unknown as typeof window.matchMedia
})

beforeEach(() => {
  freshPage()
  toasts = recordToasts()
  kiln = shapeWithDiagram('Kiln')
  went.mockClear()
  plain.mockClear()
})

afterEach(() => {
  toasts.stop()
  useUI.setState({ diagramTransition: null })
  vi.restoreAllMocks()
})

describe('a click that goes inside a shape', () => {
  it.each([
    ['no key is held', noKey()],
    ['Shift is held', new MouseEvent('click', { shiftKey: true })],
    ['a key chose the row, so there is no click', undefined],
  ])('is the plain click while %s: no tab is laid', (_while, click) => {
    insideByClick(click, kiln, plain)
    expect([plain.mock.calls, went.mock.calls, ways()]).toEqual([[[]], [], []])
  })

  it('lays one tab with the way of its shape and goes inside without making a diagram, with the key held', async () => {
    const inside = useDoc.getState().doc.nodes[kiln].explodesTo
    insideByClick(withKey(), kiln, plain)
    await rests()
    expect([plain.mock.calls, went.mock.calls, ways()]).toEqual([[], [[kiln, { create: false }]], [[kiln]]])
    expect(insideNow()).toBe(inside)
    expect(toasts.all).toEqual([])
  })

  it('lays no second tab for a shape that has its tab', async () => {
    openPlaceOf(kiln)
    insideByClick(withKey(), kiln, plain)
    await rests()
    expect(ways()).toEqual([[kiln]])
    expect(went.mock.calls).toEqual([[kiln, { create: false }]])
  })

  it('says why and stays where the strip holds as many such tabs as it can', () => {
    const more = ['Rack one', 'Rack two', 'Rack three', 'Rack four'].map(shapeWithDiagram)
    for (const id of more) openPlaceOf(id)
    insideByClick(withKey(), kiln, plain)
    expect([toasts.messages(), went.mock.calls, plain.mock.calls, ways().length, insideNow()]).toEqual([[WHY_NO_PLACE.full], [], [], 4, null])
  })

  it('says why and stays on a Diagram shape that links to another drawing, and in a practice drawing', async () => {
    const { addNode, doc } = useDoc.getState()
    const linked = addNode({ layerId: doc.layers[0].id, label: 'Depot plan', concept: LINKED_DIAGRAM_CONCEPT })
    insideByClick(withKey(), linked, plain)
    const practice = await import('../../persistence/practice')
    vi.spyOn(practice, 'inPractice').mockReturnValue(true)
    insideByClick(withKey(), kiln, plain)
    expect([toasts.messages(), went.mock.calls, plain.mock.calls, ways()]).toEqual([[WHY_NO_PLACE.linked, WHY_NOT.practice], [], [], []])
  })

  it('does nothing while the stage is between two diagrams', () => {
    useUI.setState({ diagramTransition: { kind: 'explode', nodeId: kiln } as never })
    insideByClick(withKey(), kiln, plain)
    expect([toasts.all, went.mock.calls, plain.mock.calls, ways()]).toEqual([[], [], [], []])
  })
})

describe('what the command does for a shape', () => {
  it('is the tab and the going inside of the click with the key', async () => {
    await openInTabOf(kiln)
    await rests()
    expect([went.mock.calls, ways()]).toEqual([[[kiln, { create: false }]], [[kiln]]])
  })

  it('goes nowhere and makes no diagram for a shape with no diagram inside', async () => {
    const { addNode, doc } = useDoc.getState()
    const bare = addNode({ layerId: doc.layers[0].id, label: 'Glaze' })
    await openInTabOf(bare)
    expect([went.mock.calls, ways(), useDoc.getState().doc.nodes[bare].explodesTo]).toEqual([[], [], undefined])
  })
})
