// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../../factory/runStore'
import type { Flowing } from '../../hoverFlow/flowing'
import { DOTS_UP_TO, isLargeDrawing } from '../../hoverFlow/large'
import { createLayer, createNode } from '../../model/defaults'
import { drawing, wire } from '../../model/testing/drawing'
import type { ArchDocument, EdgeItem, ID } from '../../model/types'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { connectorsCounted, hubOfTwelve } from '../../scene/hoverFlow/testing'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { closeCard, openCard } from '../whatIs/open'
import { pageFlow } from './flowPlace'
import { LineEnds } from './LineEnds'
import { NeighbourMap } from './NeighbourMap'
import type { NeighbourMapProps } from './NeighbourMap'
import { openInside, through } from './testing/insideDiagram'
import { theLine } from './testing/line'
import { idOf, onTheStageOfAiFactory } from './testing/stage'
import { useHoverFlow } from './useHoverFlow'

/*
 * For which shape the page shows the way of the connectors, what the map of a card wears for it and which way
 * each of its strokes wears, on a page without layout. What the mark looks like is the sheet's (./flow.css.test.ts) and is seen in the running app.
 */

let host: HTMLDivElement
let root: Root
/** Whether the system asks for less motion, as the page's media query answers it. */
let lessMotion: boolean
/** Every answer the place gave its listeners since the test began. */
let told: (Flowing | null)[]
let stopHearing: () => void

const box = () => host.querySelector<HTMLElement>('.neighbours')
const worn = () => box()?.getAttribute('data-flow') ?? null

type Shown = Partial<NeighbourMapProps> & { by: NeighbourMapProps['by'] }

/** The map of a shape of the drawing, in a stand-in for its card: a card of its own for each hand and shape. */
const card = (shape: ID, props: Shown) =>
  createElement('div', { className: 'whatis', key: `${props.by}:${shape}` }, createElement(NeighbourMap, { most: 368, ...props, shape: useDoc.getState().doc.nodes[shape] } as NeighbourMapProps))
const show = (shape: ID, props: Shown) => act(() => root.render(card(shape, props)))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  lessMotion = false
  vi.stubGlobal('matchMedia', () => ({ matches: lessMotion, addEventListener: () => {}, removeEventListener: () => {} }))
  useDoc.setState({ doc: theLine() })
  useUI.setState({ appMode: 'factory', exporting: false, presenting: false, focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, selection: { nodeIds: [], edgeIds: [] } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  told = []
  stopHearing = pageFlow.onFlowing(() => told.push(pageFlow.flowingNow()))
})

afterEach(() => {
  stopHearing()
  act(() => closeCard())
  act(() => root.unmount())
  host.remove()
  useRun.setState({ playing: false })
  useSim.setState({ playing: false })
  pageFlow.tellPlaying(false)
  pageFlow.tellLessMotion(false)
  pageFlow.tellLarge(false)
  vi.unstubAllGlobals()
})

describe('which shape the page shows the way for', () => {
  it('answers nothing while no card is up', () => {
    expect(pageFlow.flowingNow()).toBeNull()
  })

  it('answers the shape of a card that the pointer brought, and the map’s box wears travel', () => {
    show('agent', { by: 'pointer' })

    expect(pageFlow.flowingNow()).toMatchObject({ of: { shape: 'agent' }, travel: true })
    expect(worn()).toBe('travel')
  })

  it('answers the same for a card that keys brought', () => {
    show('agent', { by: 'keys' })

    expect(pageFlow.flowingNow()).toMatchObject({ of: { shape: 'agent' }, travel: true })
    expect(worn()).toBe('travel')
  })

  it('keeps its moment and tells no listener while the same map is drawn five times', () => {
    show('agent', { by: 'pointer' })
    const first = pageFlow.flowingNow()
    told = []

    for (let again = 0; again < 4; again++) show('agent', { by: 'pointer' })

    expect(pageFlow.flowingNow()).toBe(first)
    expect(told).toEqual([])
  })

  it('takes a new moment for the card of another shape', () => {
    show('agent', { by: 'pointer' })
    const first = pageFlow.flowingNow()

    show('pr', { by: 'pointer' })

    expect(pageFlow.flowingNow()).toMatchObject({ of: { shape: 'pr' } })
    expect(pageFlow.flowingNow()?.since).toBeGreaterThan(first!.since)
  })

  it('answers nothing once the card has gone', () => {
    show('agent', { by: 'pointer' })

    act(() => root.render(null))

    expect(pageFlow.flowingNow()).toBeNull()
  })

  it('wears nothing while a run plays, and travel again once the run is paused', () => {
    show('agent', { by: 'pointer' })

    act(() => useRun.setState({ playing: true }))
    expect(pageFlow.flowingNow()).toBeNull()
    expect(worn()).toBeNull()

    act(() => useRun.setState({ playing: false }))
    expect(worn()).toBe('travel')
  })

  it('wears still where less motion is asked', () => {
    lessMotion = true

    show('agent', { by: 'pointer' })

    expect(pageFlow.flowingNow()).toMatchObject({ of: { shape: 'agent' }, travel: false })
    expect(worn()).toBe('still')
  })

  it('while a capture runs a card tells nothing, whatever turns, and what a film told stands; when it ends the card tells all of its own again', () => {
    lessMotion = true
    show('agent', { by: 'pointer' })
    act(() => useUI.setState({ exporting: true }))
    expect([pageFlow.flowingNow(), worn()]).toEqual([null, null])

    pageFlow.tellLessMotion(false)
    pageFlow.tellShown({ shape: 'from-the-film' })
    act(() => useRun.setState({ playing: true }))
    act(() => useDoc.setState({ doc: { ...useDoc.getState().doc } }))
    expect(pageFlow.flowingNow()).toMatchObject({ of: { shape: 'from-the-film' }, travel: true })

    pageFlow.tellShown(null)
    act(() => useRun.setState({ playing: false }))
    act(() => useUI.setState({ exporting: false }))
    expect(pageFlow.flowingNow()).toMatchObject({ of: { shape: 'agent' }, travel: false })
    expect(worn()).toBe('still')
  })

  it('in Basic the map tells its shape and wears travel, as in AI factory', () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    show('agent', { by: 'pointer' })

    expect(pageFlow.flowingNow()).toMatchObject({ of: { shape: 'agent' }, travel: true })
    expect(worn()).toBe('travel')
  })

  it('in Basic nothing is worn while the data flow plays, and the map wears travel from a new moment once it is paused or stopped', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
    act(() => useUI.setState({ appMode: 'basic' }))
    show('agent', { by: 'pointer' })
    expect(pageFlow.flowingNow()).toMatchObject({ since: 1000 })

    act(() => useSim.setState({ playing: true }))
    expect(pageFlow.flowingNow()).toBeNull()
    expect(worn()).toBeNull()

    now.mockReturnValue(5000)
    act(() => useSim.setState({ playing: false }))
    expect(pageFlow.flowingNow()).toMatchObject({ of: { shape: 'agent' }, since: 5000 })
    expect(worn()).toBe('travel')
    now.mockRestore()
  })

  it('hears the run in AI factory and the data flow in Basic, and never the other', () => {
    act(() => useSim.setState({ playing: true }))
    show('agent', { by: 'pointer' })
    expect(worn()).toBe('travel')

    act(() => {
      useSim.setState({ playing: false })
      useRun.setState({ playing: true })
      useUI.setState({ appMode: 'basic' })
    })
    expect(worn()).toBe('travel')
  })

  it.each(['pointer', 'keys'] as const)('tells nothing and wears nothing in the card that is open, whichever hand opened it (%s)', (by) => {
    act(() => openCard({ node: 'agent' }, by))

    show('agent', { by, open: true })

    expect(box()).not.toBeNull()
    expect(told).toEqual([])
    expect(worn()).toBeNull()
  })

  it('tells nothing for a shape that has no map', () => {
    show('reviewer', { by: 'pointer' })

    expect(box()).toBeNull()
    expect(told).toEqual([])
  })

  it('tells the shape of a map that is folded to its one line', () => {
    show('agent', { by: 'pointer', folded: true })

    expect(box()?.hasAttribute('data-folded')).toBe(true)
    expect(pageFlow.flowingNow()).toMatchObject({ of: { shape: 'agent' } })
    expect(worn()).toBe('travel')
  })

  it('never answers for a card that comes while a run plays', () => {
    useRun.setState({ playing: true })

    show('agent', { by: 'pointer' })

    expect(box()).not.toBeNull()
    expect(told).toEqual([])
  })

  it('never answers that something travels for a card that comes where less motion is asked', () => {
    lessMotion = true

    show('agent', { by: 'pointer' })

    expect(told.map((answer) => answer?.travel)).toEqual([false])
  })

  it.each([
    ['AI factory', 'factory'],
    ['Basic', 'basic'],
  ] as const)('in %s the map wears still on a drawing of one connector more than the dots move on', (_name, appMode) => {
    act(() => useUI.setState({ appMode }))
    act(() => useDoc.setState({ doc: hubOfTwelve(DOTS_UP_TO + 1) }))

    show('hub', { by: 'pointer' })

    expect(pageFlow.flowingNow()).toMatchObject({ of: { shape: 'hub' }, travel: false })
    expect(worn()).toBe('still')
  })

  it('the map wears travel on a drawing of as many connectors as the dots move on', () => {
    act(() => useDoc.setState({ doc: hubOfTwelve(DOTS_UP_TO) }))

    show('hub', { by: 'pointer' })

    expect(worn()).toBe('travel')
  })

  it('never answers that something travels for a card that comes on a drawing of one connector more', () => {
    act(() => useDoc.setState({ doc: hubOfTwelve(DOTS_UP_TO + 1) }))

    show('hub', { by: 'pointer' })

    expect(told.map((answer) => answer?.travel)).toEqual([false])
  })

  it('a connector added while the card is up turns travel to still, and its undo turns it back, each told once', () => {
    act(() => useDoc.setState({ doc: hubOfTwelve(DOTS_UP_TO) }))
    show('hub', { by: 'pointer' })

    act(() => void useDoc.getState().addEdge({ source: 'other0', target: 'other1' }))
    const added = worn()
    act(() => useDoc.getState().undo())

    expect([added, worn()]).toEqual(['still', 'travel'])
    expect(told.map((answer) => answer?.travel)).toEqual([true, false, true])
  })

  it('where less motion is asked the map of a drawing that is large no longer still wears still', () => {
    lessMotion = true
    act(() => useDoc.setState({ doc: hubOfTwelve(DOTS_UP_TO + 1) }))
    show('hub', { by: 'pointer' })

    act(() => useDoc.setState({ doc: hubOfTwelve(DOTS_UP_TO) }))

    expect(told.map((answer) => answer?.travel)).toEqual([false])
    expect(worn()).toBe('still')
  })

  it('answers for the pointer’s card that comes in the step in which the open card closes', () => {
    act(() => openCard({ node: 'agent' }, 'pointer'))
    show('agent', { by: 'pointer', open: true })

    act(() => {
      closeCard()
      root.render(card('pr', { by: 'pointer' }))
    })

    expect(pageFlow.flowingNow()).toMatchObject({ of: { shape: 'pr' } })
    expect(worn()).toBe('travel')
  })
})

/** The way the stroke beside the neighbour called `name` wears; null where it wears none. */
const wayBeside = (name: string) =>
  [...host.querySelectorAll('.neighbours__tiles > li')]
    .find((row) => row.querySelector('.neighbours__name')?.textContent === name)
    ?.querySelector('.neighbours__stroke')
    ?.getAttribute('data-way') ?? null
/** The way the stroke of the row "and N more" wears. */
const wayOfTheRest = () => host.querySelector('.neighbours__more')?.closest('li')?.querySelector('.neighbours__stroke')?.getAttribute('data-way') ?? null
const waysDrawn = () => [...host.querySelectorAll('.neighbours .neighbours__stroke')].map((stroke) => stroke.getAttribute('data-way'))

/**
 * A drawing around "hub" with one connector of each kind: a hand-off from "feeds" and one to "takes", a call
 * to "asked", a use of "tool", a relation with "peer", arrows at both ends to "pair", an arrow at the start
 * alone to "back", a use and a hand-off to "twice", and a hand-off to "unseen" on a layer whose eye is closed.
 */
function oneOfEachKind(): ArchDocument {
  const doc = drawing(['feeds', 'hub', 'takes', 'asked', 'tool', 'peer', 'pair', 'back', 'twice'], [
    wire('in', 'feeds', 'hub'),
    wire('out', 'hub', 'takes'),
    wire('call', 'hub', 'asked', '', { role: 'call' }),
    wire('use', 'hub', 'tool', '', { role: 'uses' }),
    wire('relation', 'hub', 'peer', '', { role: 'link' }),
    wire('bothEnds', 'hub', 'pair', '', undefined, { arrowStart: 'arrow', arrowEnd: 'arrow' }),
    wire('startAlone', 'hub', 'back', '', undefined, { arrowStart: 'arrow', arrowEnd: 'none' }),
    wire('twiceUse', 'hub', 'twice', '', { role: 'uses' }),
    wire('twiceHandOff', 'hub', 'twice'),
    wire('toUnseen', 'hub', 'unseen'),
  ])
  doc.layers.push({ ...createLayer('Closed', 1, 'closed'), visible: false })
  doc.nodes.unseen = createNode({ id: 'unseen', layerId: 'closed', kind: 'box', label: 'unseen', x: 0, z: 200 })
  return doc
}

/** "hub" hands off to "a", "b" and "c" and is joined to "d" and "e" by `more`, which are no hand-offs: on a card of four rows a side those two stand behind the row for the rest. */
const withBehind = (more: readonly EdgeItem[]) => drawing(['hub', 'a', 'b', 'c', 'd', 'e'], [wire('a', 'hub', 'a'), wire('b', 'hub', 'b'), wire('c', 'hub', 'c'), ...more])

describe('the way a stroke of the map wears', () => {
  onTheStageOfAiFactory()

  /** The map of "hub" with every neighbour in a row of its own. */
  const showHub = () => {
    act(() => useDoc.setState({ doc: oneOfEachKind() }))
    show('hub', { by: 'pointer', open: true })
  }

  it('one way for a hand-off that comes in and for one that goes out', () => {
    showHub()

    expect([wayBeside('feeds'), wayBeside('takes')]).toEqual(['one', 'one'])
  })

  it('one way for a call', () => {
    showHub()

    expect(wayBeside('asked')).toBe('one')
  })

  it('none for a use and none for a relation', () => {
    showHub()

    expect([wayBeside('tool'), wayBeside('peer')]).toEqual([null, null])
  })

  it('both ways for arrows at both ends', () => {
    showHub()

    expect(wayBeside('pair')).toBe('both')
  })

  it('none for an arrow at the start alone', () => {
    showHub()

    expect(wayBeside('back')).toBeNull()
  })

  it('one way for a neighbour joined by a use and a hand-off', () => {
    showHub()

    expect(wayBeside('twice')).toBe('one')
  })

  it('none for a neighbour on a layer whose eye is closed', () => {
    showHub()

    expect(host.querySelectorAll('.neighbours__tiles > li')).toHaveLength(9)
    expect(wayBeside('unseen')).toBeNull()
  })

  it('the row for the rest wears a way where a neighbour behind it carries and is on the stage, and none where none does', () => {
    const rest = (more: readonly EdgeItem[], closed: ArchDocument['layers'] = []) => {
      const doc = withBehind(more)
      doc.layers.push(...closed)
      for (const layer of closed) doc.nodes.e.layerId = layer.id
      act(() => useDoc.setState({ doc }))
      show('hub', { by: 'pointer' })
      return wayOfTheRest()
    }

    expect(rest([wire('d', 'hub', 'd', '', { role: 'uses' }), wire('e', 'hub', 'e', '', { role: 'call' })])).toBe('one')
    expect(host.querySelector('.neighbours__more')?.textContent).toBe('and 2 more')
    expect(rest([wire('d', 'hub', 'd', '', { role: 'uses' }), wire('e', 'hub', 'e', '', { role: 'uses' })])).toBeNull()
    expect(rest([wire('d', 'hub', 'd', '', { role: 'uses' }), wire('e', 'hub', 'e', '', { role: 'call' })], [{ ...createLayer('Closed', 1, 'closed'), visible: false }])).toBeNull()
  })

  it('none for a shape outside the open diagram, and none in a connector’s card', () => {
    act(() => useDoc.setState({ doc: openInside(['entry', 'near'], [wire('e', 'near', 'entry')], ['far'], [through('w', 'far', 'door', 'target', 'entry')]) }))
    show('entry', { by: 'pointer' })

    expect(host.querySelector('[data-outside]')?.closest('li')?.querySelector('.neighbours__stroke')?.hasAttribute('data-way')).toBe(false)
    expect(wayBeside('near')).toBe('one')

    act(() => useDoc.setState({ doc: oneOfEachKind() }))
    act(() => root.render(createElement('div', { className: 'whatis' }, createElement(LineEnds, { connector: 'out', by: 'pointer' }))))

    expect(host.querySelector('.line-ends .neighbours__stroke')?.hasAttribute('data-way')).toBe(false)
  })

  it('a stroke that wears a way has the children it had', () => {
    showHub()

    const stroke = [...host.querySelectorAll('.neighbours__tiles > li')].find((row) => row.querySelector('.neighbours__name')?.textContent === 'takes')?.querySelector('.neighbours__stroke')
    expect(stroke?.getAttribute('data-way')).toBe('one')
    // Its line and the arrow at its end.
    expect([...(stroke?.children ?? [])].map((child) => child.tagName)).toEqual(['path', 'path'])
  })

  it('in Agent platform 2027 no stroke of Cloud computers wears a way, and every stroke of Lead agent wears one way', () => {
    act(() => useDoc.setState({ doc: agentPlatform() }))

    show(idOf('Cloud computers'), { by: 'pointer' })
    expect(waysDrawn()).toEqual([null, null, null, null])

    show(idOf('Lead agent'), { by: 'pointer' })
    expect(waysDrawn()).toEqual(['one', 'one', 'one', 'one', 'one'])
  })
})

describe('what the hook of the map costs on a large drawing', () => {
  it('the question whether a drawing is large walks its connectors once and reads none of them', () => {
    const { doc, count } = connectorsCounted(hubOfTwelve(5000))

    isLargeDrawing(doc)

    expect(count).toEqual({ walks: 1, read: 0 })
  })

  /** The hook alone, as the map of a card calls it. */
  const Told = ({ shape }: { shape: ID }) => (useHoverFlow('shape', shape), null)

  /** How often the connectors are walked, and how many are read, for one change of the store that leaves them as they are while the hook is up. */
  function aChangeCosts(drawn: ArchDocument) {
    const { doc, count } = connectorsCounted(drawn)
    act(() => useDoc.setState({ doc }))
    act(() => root.render(createElement(Told, { shape: 'hub' })))
    expect(pageFlow.flowingNow()).toMatchObject({ of: { shape: 'hub' } })
    const before = { ...count }
    act(() => useDoc.setState({ doc: { ...doc } }))
    return { walks: count.walks - before.walks, read: count.read - before.read }
  }

  it('a change of the store while a card is up walks the connectors as often among 5,000 as among twelve, and reads each of the others three times at the most', () => {
    const few = aChangeCosts(hubOfTwelve())
    act(() => root.render(null))
    const many = aChangeCosts(hubOfTwelve(5000))

    expect(few.walks).toBeGreaterThan(0)
    expect(many.walks).toBe(few.walks)
    expect((many.read - few.read) / (5000 - 12)).toBeLessThanOrEqual(3)
  })
})
