// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toasts } from '../../commands/defs/testkit'
import { drawnAsFile, LATER_PHASE, wearNames } from '../../commands/phaseShownTestkit'
import { thereIn } from '../../model/phases'
import type { ID, NodeItem } from '../../model/types'
import { drawnRim } from '../../scene/inside/rimSource'
import { endMarksOf } from '../../scene/inside/markLayout'
import { useRim } from '../../scene/inside/rimState'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import type { MenuItem } from '../kit'
import { insideWhat, openShapeName } from '../lean/openDiagram'
import { LineEnds } from '../neighbours/LineEnds'
import { NeighbourMap } from '../neighbours/NeighbourMap'
import { atRest } from '../visited/testkit'
import { graphNow } from './graphDoor'
import { goOutside } from './goOutside'
import { holdsWords, readEnd } from './ends'
import { readingOptions } from './insideMenu'
import { OpenCrumbWords } from './OpenCrumbWords'
import { doc, goIn, IN, insidePage, OUT, way } from './outsideTestkit'
import { rimRows } from './rimMenu'
import { shapeThere } from './shapeThere'
import { useInsideHint, useRimDragHint } from './useInsideHint'
import { WaysList } from './WaysList'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/*
 * What the ways in and out of a diagram inside a shape call a shape: the name that the stage draws, or will draw
 * once a person goes to its diagram. A phase names the shapes of every diagram, a step of a told story those of
 * the open one.
 */

/** The name that each shape has from the later phase on: Client, Route and Store of the main diagram, Guardrail and Evaluator inside. */
const LATER: Readonly<Record<ID, string>> = { a: 'Customer', b: 'Switch', c: 'Vault', x: 'Gate', y: 'Judge' }

/** The phase is in hand, wherever the person is. */
const showLater = (): void => useUI.getState().holdPhase({ phase: LATER_PHASE.id, ...thereIn(doc(), LATER_PHASE.id, doc().openDiagramId ?? null) })

const labels = (items: readonly MenuItem[]): string[] => items.flatMap((item) => ('label' in item && typeof item.label === 'string' ? [item.label] : []))
const rim = () => drawnRim(doc(), true, useUI.getState().activeLayerId)

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  insidePage()
  useDoc.getState().apply((draft) => {
    draft.phases = [{ id: 'p-first', name: 'Today' }, LATER_PHASE]
    const nodes: Record<ID, NodeItem> = { ...draft.nodes, ...draft.diagrams?.g.nodes }
    for (const [id, label] of Object.entries(LATER)) nodes[id].later = [{ from: LATER_PHASE.id, label }]
    draft.edges.bc.target.inside = 'y'
  })
})
afterEach(() => {
  act(() => {
    drawnAsFile()
    useRim.setState({ drag: null, hovered: null })
  })
})

describe('inside a shape', () => {
  it('an arrow at the rim says the shape outside, and the shape its end is at, by the names of the phase shown, and stands where it stood', async () => {
    await goIn('c')
    const [before] = rim()
    expect([before.words, before.link, before.outside?.name]).toEqual(['called by Route', 'Route', 'Route'])
    showLater()
    const [arrow] = rim()
    expect([arrow.words, arrow.drawn, arrow.link, arrow.outside?.name]).toEqual(['called by Switch', 'called by Switch', 'Switch', 'Switch'])
    expect(arrow.goHint).toContain('Go to Switch')
    expect(arrow.hint).toContain('Goes in at Judge')
    expect([arrow.inner, arrow.outer, arrow.tie, arrow.said]).toEqual([before.inner, before.outer, before.tie, before.said])
    drawnAsFile()
    expect(rim()[0]).toEqual(before)
  })

  it('keeps the arrows it worked out for as long as the drawing, the phase and the step stay', async () => {
    await goIn('c')
    showLater()
    const drawn = rim()
    expect(rim()).toBe(drawn)
    wearNames({ y: 'Judge at noon' })
    expect(rim()).not.toBe(drawn)
    expect(rim()[0].hint).toContain('Goes in at Judge at noon')
  })

  it('the list of an arrow says every shape so, and a step of a story turns the names of the open diagram alone', async () => {
    await goIn('c')
    expect(labels(rimRows(IN.edgeId, IN.end))).toEqual(['Go to Route', 'Where the app chooses', 'Guardrail', 'Evaluator'])
    showLater()
    expect(labels(rimRows(IN.edgeId, IN.end))).toEqual(['Go to Switch', 'Where the app chooses', 'Gate', 'Judge'])
    wearNames({ x: 'Gate at noon', b: 'Switch at noon' })
    expect(labels(rimRows(IN.edgeId, IN.end))).toEqual(['Go to Switch', 'Where the app chooses', 'Gate at noon', 'Judge'])
    drawnAsFile()
    expect(labels(rimRows(IN.edgeId, IN.end))).toEqual(['Go to Route', 'Where the app chooses', 'Guardrail', 'Evaluator'])
  })

  it('the message of a going and the sentence for a screen reader name the shape by the name that is drawn where the person stands', async () => {
    await goIn('c')
    showLater()
    expect(goOutside(IN)).toBe(true)
    await atRest()
    expect(way()).toEqual([])
    expect(toasts().join(' ')).toContain('At Switch.')
    expect(document.querySelector('[data-testid="inside-left-status"]')?.textContent).toContain('At Switch, in')
    expect(shapeThere(doc(), doc().nodes.b).label).toBe('Switch')
  })
})

describe('what stands in the page is said anew where the phase or the step changes', () => {
  let page: ReturnType<typeof placeInPage>
  const text = (): string => page.host.textContent ?? ''
  const render = (part: React.ReactNode): void => act(() => page.root.render(part))
  beforeEach(() => {
    page = placeInPage()
  })
  afterEach(() => takeOutOfPage(page))

  it('the name of the open diagram in the breadcrumb: through which shape', async () => {
    await goIn('c')
    render(<OpenCrumbWords name="Inside Client" />)
    expect(text()).toBe('Inside Client, through Store. Rename this diagram')
    act(showLater)
    expect(text()).toBe('Inside Client, through Vault. Rename this diagram')
    act(drawnAsFile)
    expect(text()).toBe('Inside Client, through Store. Rename this diagram')
  })

  it('the sentence while an arrow is dragged over a shape that takes no part in a run', async () => {
    const Says = () => <output>{useRimDragHint()}</output>
    await goIn('c')
    useRim.setState({ drag: { edgeId: 'bc', end: 'target', refusedId: 'x' } as never })
    render(<Says />)
    expect(text()).toMatch(/^Guardrail takes no part in a run/)
    act(showLater)
    expect(text()).toMatch(/^Gate takes no part in a run/)
    act(() => wearNames({ x: 'Gate at noon' }))
    expect(text()).toMatch(/^Gate at noon takes no part in a run/)
  })

  it('the sentence of a selected connector, and the mark at its end: a shape inside, from the diagram above it', () => {
    const Says = () => <output>{useInsideHint()}</output>
    useUI.getState().select({ nodeIds: [], edgeIds: ['bc'] })
    render(<Says />)
    expect(text()).toBe('Goes in at Evaluator, inside Store.')
    act(showLater)
    expect(text()).toBe('Goes in at Judge, inside Vault.')
    expect(endMarksOf(doc(), true, shapeThere).map((mark) => mark.words)).toEqual(['Goes in at Judge, inside Vault.'])
    act(() => wearNames({ c: 'Vault at noon', y: 'Judge at noon' }))
    expect(text()).toBe('Goes in at Judge, inside Vault at noon.')
  })

  it('the list “Ways in and out” with its heading', async () => {
    await goIn('c')
    render(<WaysList through />)
    expect(text()).toContain('Ways in and out of Store')
    expect(text()).toContain('called by Route')
    act(showLater)
    expect(text()).toContain('Ways in and out of Vault')
    expect(text()).toContain('called by Switch')
    expect(text()).toContain('Goes in at Judge')
  })

  it('the small map calls a shape outside as the arrow at the rim does', async () => {
    await goIn('c')
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
    const inner = rim()[0].chosen ?? rim()[0].said
    render(<NeighbourMap shape={doc().nodes[inner!]} by="pointer" open />)
    const outside = () => [...document.querySelectorAll('[data-outside] .neighbours__name')].map((name) => name.textContent)
    expect(outside()).toEqual(['Route'])
    act(showLater)
    expect(outside()).toEqual(['Switch'])
    expect(rim()[0].outside?.name).toBe('Switch')
    vi.unstubAllGlobals()
  })

  it('the card of a connector calls the shape that it goes in at by the name of the phase', () => {
    render(<LineEnds connector="bc" by="pointer" />)
    expect(text()).toContain('Goes in at Evaluator')
    act(showLater)
    expect(text()).toContain('Goes in at Judge')
  })

  it('the line at the top, and the words on the way out, say the shape whose diagram is open by the name of the phase', async () => {
    await goIn('c')
    expect([insideWhat(doc()), openShapeName(doc())]).toEqual(['Inside Store', 'Store'])
    showLater()
    expect([insideWhat(doc()), openShapeName(doc())]).toEqual(['Inside Vault', 'Vault'])
  })
})

it('the shape that the app chooses is said by the name that is drawn', () => {
  useDoc.getState().apply((draft) => {
    delete draft.edges.bc.target.inside
  })
  const chosen = () => holdsWords(readEnd(doc(), 'bc', 'target', { ...readingOptions(), graph: graphNow() })!)
  expect(chosen()).toBe('Goes in where the app chooses: Guardrail')
  showLater()
  expect(chosen()).toBe('Goes in where the app chooses: Gate')
})

it('what is written is the shape of the drawing, whatever it is called', async () => {
  await goIn('a')
  showLater()
  const row = rimRows(OUT.edgeId, OUT.end).find((item) => 'label' in item && item.label === 'Gate')
  if (!row || !('onSelect' in row)) throw new Error('no such row')
  row.onSelect?.(undefined as never)
  expect(doc().trail?.[0].edges.ab.source.inside).toBe('x')
  expect(doc().nodes.x.label).toBe('Guardrail')
})
