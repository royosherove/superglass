// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { splitDefs } from '../../commands/meta'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { peekedNow } from '../../peek/peeked'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { registerInsideGraph } from '../inside/graphDoor'
import { HOVER_DELAY } from '../kit/Tooltip'
import { whatIsCommands } from '../whatIs/commands'
import { closeCard, useOpenCard } from '../whatIs/open'
import { besideTheMap } from './map'
import { NeighbourMap } from './NeighbourMap'
import { OUTSIDE_GO, OUTSIDE_THIS } from './peek'
import type { NeighbourMapProps } from './NeighbourMap'
import { openInside, through } from './testing/insideDiagram'
import { handInTheGraph, idOf } from './testing/stage'
import { wire } from '../../model/testing/drawing'

const doors = vi.hoisted(() => ({ select: vi.fn(), reveal: vi.fn(), goOutside: vi.fn(() => true) }))
vi.mock('../inside/goOutside', async (original) => ({ ...(await original<typeof import('../inside/goOutside')>()), goOutside: doors.goOutside }))
vi.mock('../../commands/context', async (original) => ({ ...(await original<typeof import('../../commands/context')>()), selectFromKeyboard: doors.select, revealNodes: doors.reveal }))

/*
 * The small map of a shape's neighbours on a page without layout: what it draws for which hand, what is a
 * button, what a press does. It stands in a stand-in for the card (`.whatis`). How large it is and where its
 * strokes run is seen in the running app.
 */

/** A card of 368 px at the most: Build at 1280 x 720, four rows a side. */
const BUILD = 368
/** A card of 100 px at the most: no row fits. */
const NO_ROOM = 100

let host: HTMLDivElement
let root: Root

const map = () => host.querySelector<HTMLElement>('.neighbours')
const tiles = (side: 'in' | 'out') => [...host.querySelectorAll<HTMLElement>(`.neighbours__tiles[data-side='${side}'] .neighbours__tile`)]
const tile = (name: string) => [...host.querySelectorAll<HTMLElement>('.neighbours__tile')].find((one) => one.querySelector('.neighbours__name')?.textContent === name)
const heads = () => [...host.querySelectorAll('.neighbours__head')].map((head) => head.textContent)
const texts = (selector: string) => [...host.querySelectorAll(selector)].map((one) => one.textContent)
const press = (target: Element | null | undefined) => act(() => void target?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))

/**
 * A drawing of two layers: "Coding agent" on "The line" between "New ticket" and "Pull request", with
 * "Reviewer" on "People" (joined both ways) and "LLM gateway" on the line (a call).
 */
function theLine(): ArchDocument {
  const doc = createDocument()
  const line = doc.layers[0]
  line.name = 'The line'
  const people = createLayer('People', 1, 'people')
  doc.layers.push(people)
  const box = (id: ID, label: string, layerId: ID, x: number) => (doc.nodes[id] = createNode({ id, layerId, kind: 'box', label, x, z: 0 }))
  box('ticket', 'New ticket', line.id, 0)
  box('agent', 'Coding agent', line.id, 200)
  box('pr', 'Pull request', line.id, 400)
  box('gateway', 'LLM gateway', line.id, 600)
  box('reviewer', 'Reviewer', people.id, 400)
  for (const edge of [
    wire('start', 'ticket', 'agent'),
    wire('ship', 'agent', 'pr'),
    wire('back', 'reviewer', 'agent', 'changed', { on: 'changed' }),
    wire('quit', 'agent', 'reviewer', 'gave up', { on: 'gaveUp' }, { color: '#ff6b63', dash: 'dashed' }),
    wire('ask', 'agent', 'gateway', '', { role: 'call' }, { arrowEnd: 'dot' }),
  ]) {
    doc.edges[edge.id] = edge
  }
  return doc
}

/** The map of a shape of the drawing, in a stand-in for its card. */
function show(shape: ID, props: Partial<NeighbourMapProps> & { by: NeighbourMapProps['by'] }, more = false): void {
  const node = useDoc.getState().doc.nodes[shape]
  act(() =>
    root.render(
      createElement(
        'div',
        { className: 'whatis' },
        more ? createElement('span', { className: 'whatis__more' }, 'More') : null,
        createElement(NeighbourMap, { most: BUILD, ...props, shape: node } as NeighbourMapProps),
      ),
    ),
  )
}

const COMMANDS = splitDefs([...whatIsCommands(), { id: FIND_A_COMMAND, title: 'Find a command', group: 'Help', keys: ['/'], run: () => {} }])

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  registerCommands(COMMANDS)
  useDoc.setState({ doc: theLine() })
  useUI.setState({ appMode: 'factory', presenting: false, focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, selection: { nodeIds: [], edgeIds: [] } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  for (const door of [doors.select, doors.reveal, doors.goOutside]) door.mockClear()
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  act(() => closeCard())
  unregisterCommands(COMMANDS.map((command) => command.id))
  registerInsideGraph(null)
  useUI.setState({ appMode: 'factory', presenting: false, focusLayerIds: [], shownNodeIds: null, layerCutId: null })
  useDoc.setState({ doc: createDocument() })
})

describe('the map on the card the pointer brought', () => {
  it('counts each side over it and names the shape itself in the middle', () => {
    show('agent', { by: 'pointer' })

    expect(heads()).toEqual(['Comes in · 2', 'Goes out · 3'])
    expect(host.querySelector('.neighbours__self-name')?.textContent).toBe('Coding agent')
    expect(map()?.getAttribute('aria-label')).toBe('What comes in and what goes out')
  })

  it('lists what comes in on one side and what goes out on the other, the usual way first', () => {
    show('agent', { by: 'pointer' })

    expect(tiles('in').map((one) => one.querySelector('.neighbours__name')?.textContent)).toEqual(['New ticket', 'Reviewer'])
    expect(tiles('out').map((one) => one.querySelector('.neighbours__name')?.textContent)).toEqual(['Pull request', 'Reviewer', 'LLM gateway'])
  })

  it('makes every tile a button, called by its neighbour, what its line says and its layer where that is another', () => {
    show('agent', { by: 'pointer' })

    expect(tiles('in').concat(tiles('out')).map((one) => [one.tagName, one.getAttribute('aria-label')])).toEqual([
      ['BUTTON', 'New ticket. Go to it.'],
      ['BUTTON', 'Reviewer, changed, on the layer “People”. Go to it.'],
      ['BUTTON', 'Pull request. Go to it.'],
      ['BUTTON', 'Reviewer, gave up, on the layer “People”. Go to it.'],
      ['BUTTON', 'LLM gateway, calls. Go to it.'],
    ])
  })

  it('marks on the drawing the neighbour whose tile the hand moves onto, and ends its box with the one line for what the drawing cannot show', () => {
    show('agent', { by: 'pointer' })
    const handTo = (on: Element | null | undefined, x: number) => act(() => void on?.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: x, clientY: 0 })))

    handTo(map(), 0)
    const before = peekedNow()
    handTo(tile('Pull request'), 20)

    expect(before).toBeNull()
    expect(peekedNow()?.shape).toBe(tile('Pull request')?.dataset.shape)
    expect(map()?.lastElementChild?.getAttribute('role')).toBe('status')
    expect(map()?.lastElementChild?.textContent).toBe('')
  })

  it('lights the tile of the neighbour that it is handed, as a hand on it does, and no other; without one it lights none', () => {
    const lit = () => [...host.querySelectorAll<HTMLElement>('[data-lit]')].map((one) => one.dataset.shape)
    show('agent', { by: 'pointer' })
    expect(lit()).toEqual([])
    const gateway = tile('LLM gateway')!.dataset.shape!
    show('agent', { by: 'pointer', lit: gateway })
    expect(lit()).toEqual([gateway])
    show('agent', { by: 'pointer', lit: null })
    expect(lit()).toEqual([])
  })

  it('says under a name what the line says, in the tone of the outcome it waits for, and nothing under a plain hand-off', () => {
    show('agent', { by: 'pointer' })

    expect(tiles('out').map((one) => one.querySelector('.neighbours__says')?.textContent ?? null)).toEqual([null, 'gave up', 'calls'])
    expect(tiles('out')[1].querySelector('.neighbours__says > span')?.getAttribute('data-tone')).toBe('bad')
    expect(tiles('in')[1].querySelector('.neighbours__says > span')?.getAttribute('data-tone')).toBe('warn')
  })

  it('marks a neighbour on another layer than the shape with that layer’s colour, and none on its own', () => {
    show('agent', { by: 'pointer' })

    const people = useDoc.getState().doc.layers[1].color
    expect(tiles('out')[1].hasAttribute('data-layer')).toBe(true)
    expect(tiles('out')[1].style.getPropertyValue('--neighbours-layer')).toBe(people)
    expect(tiles('out')[0].hasAttribute('data-layer')).toBe(false)
  })

  it('draws a row’s stroke as its first connector is drawn: its own colour, its dashes, the heads it has', () => {
    show('agent', { by: 'pointer' })
    const strokes = [...host.querySelectorAll<SVGElement>(`.neighbours__tiles[data-side='out'] .neighbours__stroke`)]

    expect(strokes.map((stroke) => stroke.getAttribute('data-dash'))).toEqual(['solid', 'dashed', 'solid'])
    expect(strokes.map((stroke) => stroke.style.color)).toEqual(['', 'rgb(255, 107, 99)', ''])
    // An arrow at the end; a dot at the end; no head at any start.
    expect(strokes.map((stroke) => stroke.querySelectorAll('path:not(.neighbours__line)').length)).toEqual([1, 1, 0])
    expect(strokes.map((stroke) => stroke.querySelectorAll('circle').length)).toEqual([0, 0, 1])
  })

  it('draws a bar for a bar, at the end where the connector has it', () => {
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, edges: { ...doc.edges, ship: { ...doc.edges.ship, style: { ...doc.edges.ship.style, arrowStart: 'bar', arrowEnd: 'none' } } } } })))
    show('agent', { by: 'pointer' })

    const heads = [...(host.querySelector(`.neighbours__tiles[data-side='out'] li:first-child .neighbours__stroke`)?.querySelectorAll('path:not(.neighbours__line)') ?? [])]
    expect(heads.map((head) => head.getAttribute('d'))).toEqual(['M0.5 1V7'])
  })

  it('draws no head where a person drew none, and the side stays the one the connector’s ends give', () => {
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, edges: { ...doc.edges, ship: { ...doc.edges.ship, style: { ...doc.edges.ship.style, arrowEnd: 'none' } } } } })))
    show('agent', { by: 'pointer' })

    const stroke = host.querySelector(`.neighbours__tiles[data-side='out'] li:first-child .neighbours__stroke`)
    expect(stroke?.children).toHaveLength(1)
    expect(tiles('out')[0].querySelector('.neighbours__name')?.textContent).toBe('Pull request')
  })

  it('says no keys’ way: its tiles are pressed', () => {
    show('agent', { by: 'pointer' })

    expect(host.querySelector('.neighbours__keys')).toBeNull()
  })

  it('draws nothing for a shape that no connector joins to another shape', () => {
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, edges: {} } })))
    show('agent', { by: 'pointer' })

    expect(map()).toBeNull()
  })
})

describe('a press on a tile', () => {
  it('takes the neighbour in hand by the one door, then opens its card for the hand that pressed', () => {
    const openAtTheDoor = vi.fn()
    doors.select.mockImplementationOnce(() => openAtTheDoor(useOpenCard.getState().item))
    show('agent', { by: 'pointer' })

    press(tile('Pull request'))

    expect(doors.select).toHaveBeenCalledExactlyOnceWith(['pr'])
    expect(openAtTheDoor).toHaveBeenCalledExactlyOnceWith(null)
    expect(useOpenCard.getState()).toMatchObject({ item: { node: 'pr' }, by: 'pointer' })
  })

  it('selects nothing in front of a room: the neighbour is brought into view and its card opens', () => {
    act(() => useUI.setState({ presenting: true }))
    show('agent', { by: 'pointer' })

    press(tile('Pull request'))

    expect(doors.select).not.toHaveBeenCalled()
    expect(doors.reveal).toHaveBeenCalledExactlyOnceWith(['pr'])
    expect(useOpenCard.getState()).toMatchObject({ item: { node: 'pr' } })
  })

  it('goes to a sticky note that is joined to the shape as to any neighbour: it is a tile, and its card opens', () => {
    act(() =>
      useDoc.setState(({ doc }) => ({
        doc: { ...doc, nodes: { ...doc.nodes, memo: createNode({ id: 'memo', layerId: doc.layers[0].id, kind: 'note', label: 'Ask legal first' }) }, edges: { ...doc.edges, see: wire('see', 'agent', 'memo') } },
      })),
    )
    show('agent', { by: 'pointer' })

    expect(tile('Ask legal first')?.tagName).toBe('BUTTON')
    press(tile('Ask legal first'))

    expect(doors.select).toHaveBeenCalledExactlyOnceWith(['memo'])
    expect(useOpenCard.getState()).toMatchObject({ item: { node: 'memo' } })
  })
})

describe('the map on the card that keys brought', () => {
  it('is to read: no tile is a button, and each still says its neighbour and what its line says', () => {
    show('agent', { by: 'keys' })

    expect(host.querySelectorAll('button')).toHaveLength(0)
    expect(tile('Reviewer')?.getAttribute('aria-label')).toBe('Reviewer, changed, on the layer “People”.')
    press(tile('Pull request'))
    expect(doors.select).not.toHaveBeenCalled()
  })

  it('says the keys’ way to a neighbour in its last line: the command and the list’s key, each read from its command', () => {
    show('agent', { by: 'keys' })

    const last = host.querySelector('.whatis')?.lastElementChild

    expect(last?.className).toBe('neighbours__keys')
    expect(last?.textContent).toBe('To go to one: “What is this shape?” in “Find a command” /')
    expect(map()?.style.getPropertyValue('--neighbours-beside')).toBe(`${besideTheMap({ presenting: false, beside: ['keys'] })}em`)
  })
})

describe('a neighbour that cannot be taken in hand', () => {
  const hide = (patch: { visible?: boolean; locked?: boolean }) => act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, layers: doc.layers.map((layer) => (layer.id === 'people' ? { ...layer, ...patch } : layer)) } })))

  it('is a dashed tile where its layer is hidden, and says where it is: the crossed eye and the layer’s name; while building it is a button that says what a press does', () => {
    hide({ visible: false })
    show('agent', { by: 'pointer' })
    const reviewer = tiles('out')[1]

    expect(reviewer.tagName).toBe('BUTTON')
    expect(reviewer.hasAttribute('data-not-shown')).toBe(true)
    expect(reviewer.querySelector('.neighbours__where')?.textContent).toBe('People')
    expect(reviewer.querySelector('.neighbours__where > svg')?.classList.contains('lucide-eye-off')).toBe(true)
    expect(reviewer.getAttribute('aria-label')).toBe('Reviewer is on the hidden layer “People”. Show its layer and go to it.')
  })

  it('is no button in front of a room where it is not shown, nor on a card that keys brought: it says where it is, and no more', () => {
    hide({ visible: false })
    act(() => useUI.setState({ presenting: true }))
    show('agent', { by: 'pointer' })
    expect(tiles('out').map((one) => one.tagName)).toEqual(['BUTTON', 'SPAN', 'BUTTON'])

    act(() => useUI.setState({ presenting: false }))
    show('agent', { by: 'keys' })

    expect(tiles('out')[1].tagName).toBe('SPAN')
    expect(tiles('out')[1].getAttribute('aria-label')).toBe('Reviewer is on the hidden layer “People”.')
  })

  it('is still counted, and is a button like the tiles within reach beside it', () => {
    hide({ visible: false })
    show('agent', { by: 'pointer' })

    expect(heads()).toEqual(['Comes in · 2', 'Goes out · 3'])
    expect(tiles('out').map((one) => one.tagName)).toEqual(['BUTTON', 'BUTTON', 'BUTTON'])
  })

  it('is a WHOLE tile where its layer is locked, with the lock and the layer’s name: a button that says a press looks at it, in front of a room too', () => {
    hide({ locked: true })
    show('agent', { by: 'pointer' })
    const reviewer = tiles('out')[1]

    expect(reviewer.tagName).toBe('BUTTON')
    expect(reviewer.getAttribute('aria-label')).toBe('Reviewer is on the locked layer “People”. Look at it.')
    act(() => useUI.setState({ presenting: true }))
    expect(tiles('out')[1].tagName).toBe('BUTTON')
    expect(reviewer.hasAttribute('data-not-shown')).toBe(false)
    expect(reviewer.querySelector('.neighbours__where')?.textContent).toBe('People')
    expect(reviewer.querySelector('.neighbours__where > svg')?.classList.contains('lucide-lock')).toBe(true)
  })

  it('is a dashed tile that says “Not showing now” where “show only” has left it out of a locked layer: what is not on the stage is said before the lock', () => {
    hide({ locked: true })
    act(() => useUI.setState({ shownNodeIds: ['ticket', 'agent', 'pr', 'gateway'] }))
    show('agent', { by: 'pointer' })
    const reviewer = tiles('out')[1]

    expect(reviewer.tagName).toBe('BUTTON')
    expect(reviewer.hasAttribute('data-not-shown')).toBe(true)
    expect(reviewer.querySelector('.neighbours__where')?.textContent).toBe('Not showing now')
    expect(reviewer.getAttribute('aria-label')).toBe('Reviewer is not showing now. Show it and go to it.')
  })

  it('promises no step in its name where a press will show nothing (above “Show this layer and those beneath”), and follows the interface as that changes', () => {
    const label = () => tiles('out')[1].getAttribute('aria-label')
    hide({ visible: false })
    show('agent', { by: 'pointer' })
    expect(label()).toBe('Reviewer is on the hidden layer “People”. Show its layer and go to it.')

    act(() => useUI.setState({ layerCutId: useDoc.getState().doc.layers[0].id }))

    expect(tiles('out')[1].tagName).toBe('BUTTON')
    expect(label()).toBe('Reviewer is on the hidden layer “People”.')
  })

  it('is a whole tile with the words of “Select a shape by its name…” where other layers are kept bright, and follows the interface as that changes', () => {
    show('agent', { by: 'pointer' })
    expect(tiles('out')[1].tagName).toBe('BUTTON')

    act(() => useUI.setState({ focusLayerIds: [useDoc.getState().doc.layers[0].id] }))

    expect(tiles('out')[1].tagName).toBe('BUTTON')
    expect(tiles('out')[1].hasAttribute('data-not-shown')).toBe(false)
    expect(tiles('out')[1].querySelector('.neighbours__where')?.textContent).toBe('On a dimmed layer')
    expect(tiles('out')[1].getAttribute('aria-label')).toBe('Reviewer is on the dimmed layer “People”. Look at it.')
  })
})

describe('more neighbours than rows, and no room', () => {
  /** "Coding agent" with five more shapes it hands work to. */
  const five = () =>
    act(() =>
      useDoc.setState(({ doc }) => {
        const more = Array.from({ length: 5 }, (_, at) => createNode({ id: `m${at}`, layerId: doc.layers[0].id, kind: 'box', label: `Step ${at}`, x: 800 + at * 200, z: 0 }))
        return { doc: { ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(more.map((node) => [node.id, node])) }, edges: { ...doc.edges, ...Object.fromEntries(more.map((node) => [`to-${node.id}`, wire(`to-${node.id}`, 'agent', node.id)])) } } }
      }),
    )

  it('lists three of eight in four rows and a row for the rest, which opens the card of the same shape', () => {
    five()
    show('agent', { by: 'pointer' })

    expect(heads()[1]).toBe('Goes out · 8')
    expect(tiles('out')).toHaveLength(3)
    const rest = host.querySelector('.neighbours__more')
    expect([rest?.tagName, rest?.textContent]).toEqual(['BUTTON', 'and 5 more'])

    press(rest)
    expect(useOpenCard.getState()).toMatchObject({ item: { node: 'agent' }, by: 'pointer' })
    expect(doors.select).not.toHaveBeenCalled()
  })

  it('says how many behind the row for the rest are not shown', () => {
    five()
    act(() => useUI.setState({ shownNodeIds: ['agent', 'ticket', 'pr', 'reviewer', 'gateway', 'm0', 'm1'] }))
    show('agent', { by: 'pointer' })

    expect(texts('.neighbours__more')).toEqual(['and 5 more · 3 not shown'])
  })

  it('lists every neighbour in the card that is open, each a button, whoever opened it', () => {
    five()
    show('agent', { by: 'keys', open: true })

    expect(tiles('out')).toHaveLength(8)
    expect(tiles('out').every((one) => one.tagName === 'BUTTON')).toBe(true)
    expect(host.querySelector('.neighbours__more')).toBeNull()
    expect(host.querySelector('.neighbours__keys')).toBeNull()
    expect(map()?.hasAttribute('data-open')).toBe(true)
  })

  it('folds to one line that is one button where no row fits, and a press opens the card of the same shape', () => {
    show('agent', { by: 'pointer', most: NO_ROOM })

    expect(host.querySelector('.neighbours__sides')).toBeNull()
    // The one line is never cut: the sheet takes the height it leaves the card off a map that says so.
    expect([map()?.hasAttribute('data-folded'), map()?.style.getPropertyValue('--neighbours-beside')]).toEqual([true, ''])
    const line = host.querySelector('.neighbours__fold')
    expect([line?.tagName, line?.textContent]).toEqual(['BUTTON', '2 come in · 3 go out'])

    press(line)
    expect(useOpenCard.getState()).toMatchObject({ item: { node: 'agent' }, by: 'pointer' })
  })

  it('folds under a wait’s card, whatever room there is', () => {
    show('agent', { by: 'pointer', folded: true })

    expect(texts('.neighbours__fold')).toEqual(['2 come in · 3 go out'])
  })

  it('is one line to read on a card that keys brought, with the keys’ way under it', () => {
    show('agent', { by: 'keys', folded: true })

    expect(host.querySelector('.neighbours__fold')?.tagName).toBe('SPAN')
    expect(host.querySelector('.neighbours__keys')).not.toBeNull()
  })

  it('gives fewer rows beside a person’s words, and tells its sheet how much of the card’s height stands beside it', () => {
    five()
    act(() => useDoc.getState().explain(['agent'], [], { id: 'x_words', blocks: [{ block: 'text', runs: [{ text: 'Never merges alone.' }] }] }))
    show('agent', { by: 'pointer' })

    expect(tiles('out')).toHaveLength(2)
    expect(texts('.neighbours__more')).toEqual(['and 6 more'])
    expect(map()?.style.getPropertyValue('--neighbours-beside')).toBe(`${besideTheMap({ presenting: false, beside: ['words'] })}em`)
  })

  describe('on a card that gave way in height', () => {
    /*
     * A page that measures, as the build the look used measured the card that Tab brings to a hub at 1280 x 720:
     * the card holds 92 px beside its map; the map is 23 px as its one line, else 26 px (its hairline, the line
     * over its sides, the air) over its rows; a row is 22 px, 36 px where its tile says what its line says; the
     * shape itself is 59 px.
     */
    const BESIDE = 92
    const rowHigh = (row: Element): number => (row.querySelector('.neighbours__says') ? 36 : 22)
    const sideHigh = (side: Element): number => [...side.children].reduce((sum, row) => sum + rowHigh(row), 0)
    const mapHigh = (drawn: Element): number => (drawn.hasAttribute('data-folded') ? 23 : 26 + Math.max(59, ...[...drawn.querySelectorAll('.neighbours__tiles')].map(sideHigh)))
    function high(part: Element): number {
      if (part.classList.contains('neighbours')) return mapHigh(part)
      return part.classList.contains('whatis') ? BESIDE + mapHigh(part.querySelector('.neighbours')!) : 0
    }
    let measures: Array<{ mockRestore: () => void }>

    beforeEach(() => {
      const says = function (this: Element): number {
        return high(this)
      }
      measures = [
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(says),
        vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(says),
        vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(says),
      ]
    })

    afterEach(() => measures.forEach((measure) => measure.mockRestore()))

    it('draws as many rows as the card holds by what its parts measure, where the count from the parts at their tallest gives none', () => {
      // The look's own figure: the card that Tab brought to “Coding agent” may be 207 px high. Two rows a side take 85 px of the 115 the map may have, three would take 120.
      show('agent', { by: 'keys', most: 207 })

      expect(host.querySelector('.neighbours__fold')).toBeNull()
      expect([tiles('in').length, tiles('out').length, texts('.neighbours__more')]).toEqual([2, 1, ['and 2 more']])
      // The map's own box may be as high as the card leaves it by the page's measure.
      expect(map()?.style.getPropertyValue('--neighbours-beside')).toBe(`${BESIDE}px`)
    })

    it('stays its one line where the card does not hold its least map, two rows a side: 85 px where the map may have 58', () => {
      show('agent', { by: 'keys', most: 150 })

      expect(host.querySelector('.neighbours__sides')).toBeNull()
      expect(texts('.neighbours__fold')).toEqual(['2 come in · 3 go out'])
    })

    it('is drawn as counted on a card that did not give way: nothing is tried there', () => {
      show('agent', { by: 'pointer', most: undefined })

      expect(tiles('out')).toHaveLength(3)
      expect(map()?.style.getPropertyValue('--neighbours-beside')).toBe(`${besideTheMap({ presenting: false, beside: [] })}em`)
    })
  })
})

describe('a neighbour’s name that the page has cut', () => {
  const nameOf = (neighbour: string): Element => tile(neighbour)!.querySelector('.neighbours__name')!
  /** The kit's tooltips on the page: they stand beside the card, not in it. */
  const tips = () => [...document.querySelectorAll('.k-tooltip')].map((tip) => tip.textContent)

  /** The pointer comes onto `part` and rests there for as long as a tooltip of the kit waits. */
  function restOn(part: Element): void {
    const enter = new MouseEvent('pointerover', { bubbles: true })
    Object.defineProperty(enter, 'pointerType', { value: 'mouse' })
    act(() => void part.dispatchEvent(enter))
    act(() => void vi.advanceTimersByTime(HOVER_DELAY))
  }

  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('is said whole by the kit’s tooltip to a pointer that rests on it', () => {
    show('agent', { by: 'pointer' })
    // A page with no layout cuts nothing: here it says the name stands on more lines than the tile shows.
    Object.defineProperties(nameOf('Pull request'), { scrollHeight: { value: 48 }, clientHeight: { value: 32 } })

    restOn(nameOf('Pull request'))

    expect(tips()).toEqual(['Pull request'])
  })

  it('brings no tooltip where the name is whole: the tile says it', () => {
    show('agent', { by: 'pointer' })

    restOn(nameOf('Pull request'))

    expect(tips()).toEqual([])
  })
})

describe('the keyboard in the card that is open', () => {
  /** What the map brought into view, and how. A page with no layout scrolls nothing and has no such method. */
  let brought: { part: Element; how: unknown }[]

  beforeEach(() => {
    brought = []
    Element.prototype.scrollIntoView = function (this: Element, how?: boolean | ScrollIntoViewOptions) {
      brought.push({ part: this, how })
    }
  })

  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('brings the tile that takes the keyboard into the map’s own box, by the least move: Tab’s round begins again without scrolling', () => {
    show('agent', { by: 'keys', open: true })

    act(() => tile('LLM gateway')?.focus())

    expect(brought).toEqual([{ part: tile('LLM gateway'), how: { block: 'nearest' } }])
  })

  it('brings nothing into view on a card that came to a hand: its map does not scroll', () => {
    show('agent', { by: 'pointer' })

    act(() => tile('LLM gateway')?.focus())

    expect(document.activeElement).toBe(tile('LLM gateway'))
    expect(brought).toEqual([])
  })
})

describe('inside a diagram', () => {
  /** The diagram inside "CI" is open: "Checkout" in it is where the connector from "Source control" goes in. */
  function insideCi(): void {
    const above = createDocument()
    above.nodes = {
      ci: { ...createNode({ id: 'ci', layerId: above.layers[0].id, kind: 'box', label: 'CI' }), explodesTo: 'g_ci' },
      source: createNode({ id: 'source', layerId: above.layers[0].id, kind: 'box', label: 'Source control' }),
    }
    const into = wire('into', 'source', 'ci')
    above.edges = { into: { ...into, target: { ...into.target, inside: 'checkout' } } }
    const open = createDocument()
    open.nodes = {
      checkout: createNode({ id: 'checkout', layerId: open.layers[0].id, kind: 'box', label: 'Checkout' }),
      tests: createNode({ id: 'tests', layerId: open.layers[0].id, kind: 'box', label: 'Run tests', x: 200, z: 0 }),
    }
    open.edges = { next: wire('next', 'checkout', 'tests') }
    const inside = { id: 'g_ci', name: 'Inside CI', layers: open.layers, groundLayerId: open.groundLayerId, nodes: open.nodes, edges: open.edges, views: [] }
    act(() => useDoc.setState({ doc: { ...open, diagrams: { g_ci: inside }, openDiagramId: 'g_ci', trail: [{ diagramId: null, viaNodeId: 'ci', layers: above.layers, groundLayerId: above.groundLayerId, nodes: above.nodes, edges: above.edges, views: [] }] } }))
  }

  /** The tiles of the shapes outside on a side, by their names. */
  const outsideTiles = (side: 'in' | 'out') => [...host.querySelectorAll<HTMLElement>(`.neighbours__tiles[data-side='${side}'] [data-outside]`)]
  const outsideNames = (side: 'in' | 'out') => outsideTiles(side).map((one) => one.querySelector('.neighbours__name')?.textContent)
  /** The rows of a side as a person reads them down: a neighbour's name, the line that counts the shapes outside, a shape outside (slim where it is). */
  const rowsOf = (side: 'in' | 'out') =>
    [...host.querySelectorAll<HTMLElement>(`.neighbours__tiles[data-side='${side}'] > li`)].map((row) => {
      const outside = row.querySelector('[data-outside]')
      if (outside) return `${outside.hasAttribute('data-slim') ? 'slim' : 'outside'}: ${outside.querySelector('.neighbours__name')?.textContent}`
      return row.querySelector('.neighbours__name, .neighbours__subhead, .neighbours__more')?.textContent
    })
  /** The diagram inside "door" open, with `inside` neighbours that lead to "entry" and `outside` shapes of the diagram above that lead in at it. */
  function leadingToEntry(inside: number, outside: number): void {
    const within = Array.from({ length: inside }, (_, at) => `n${at}`)
    const above = Array.from({ length: outside }, (_, at) => `o${at}`)
    const doc = openInside(['entry', ...within], within.map((id) => wire(`e_${id}`, id, 'entry')), above, above.map((id) => through(`w_${id}`, id, 'door', 'target', 'entry')))
    act(() => useDoc.setState({ doc }))
  }

  it('shows the shape outside that the doorway leads from as a tile under a line that counts it: no line of words, never “Nothing comes in”', () => {
    insideCi()
    show('checkout', { by: 'pointer' })

    expect(heads()).toEqual(['From outside · 1', 'Goes out · 1'])
    expect(outsideNames('in')).toEqual(['Source control'])
    expect(outsideTiles('in')[0].getAttribute('aria-label')).toBe(`Source control, outside this diagram, in “${useDoc.getState().doc.name}”. Leave and go to it.`)
    expect(host.querySelector('.neighbours__outside')).toBeNull()
    expect(map()?.querySelector('.neighbours__sides')?.getAttribute('data-joined')).toBe('in out')
  })

  it('leaves the diagram by the one door at a press: the connector and its end at the doorway, the card’s shape, and the pointer’s press', () => {
    insideCi()
    show('checkout', { by: 'pointer' })

    act(() => void outsideTiles('in')[0].dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: 30, clientY: 40 })))

    expect(doors.goOutside).toHaveBeenCalledTimes(1)
    expect(doors.goOutside.mock.calls[0]).toMatchObject([{ edgeId: 'into', end: 'target' }, 'checkout', { clientX: 30, clientY: 40 }])
  })

  it('hands the door no press of the pointer where a key pressed the tile', () => {
    insideCi()
    show('checkout', { open: true, by: 'keys' })

    press(outsideTiles('in')[0])

    expect(doors.goOutside.mock.calls[0]).toEqual([{ edgeId: 'into', end: 'target' }, 'checkout', undefined])
  })

  it('is never taken for a neighbour: it wears no mark of a shape of this diagram, so the keyboard’s first way out and the peek pass it by', () => {
    insideCi()
    show('checkout', { open: true, by: 'keys' })

    expect(outsideTiles('in')[0].hasAttribute('data-shape')).toBe(false)
    expect([...host.querySelectorAll('button[data-shape]')].map((one) => one.querySelector('.neighbours__name')?.textContent)).toEqual(['Run tests'])
  })

  it('stands last on its side, after every neighbour inside, under its own line: beside two neighbours one shape outside has a tile', () => {
    leadingToEntry(2, 1)
    show('entry', { by: 'pointer' })

    expect(heads()).toEqual(['Comes in · 2', 'Nothing goes out within “Inside”'])
    expect(rowsOf('in')).toEqual(['n0', 'n1', 'From outside · 1', 'outside: o0'])
  })

  it('takes no row from a neighbour inside: on a full side the first shape outside is a slim tile under the line that counts them', () => {
    leadingToEntry(3, 1)
    show('entry', { by: 'pointer' })

    expect(rowsOf('in')).toEqual(['n0', 'n1', 'n2', 'From outside · 1', 'slim: o0'])
    expect(host.querySelector('.neighbours__subhead')?.tagName).toBe('SPAN')
  })

  it('keeps the side’s own last row as it is where the neighbours inside are more than its rows', () => {
    leadingToEntry(5, 2)
    show('entry', { by: 'pointer' })

    expect(rowsOf('in')).toEqual(['n0', 'n1', 'and 3 more', 'From outside · 2', 'slim: o0'])
  })

  it('counts every shape outside in its line, which is a button that opens the card whole where some have no tile', () => {
    leadingToEntry(0, 5)
    show('entry', { by: 'pointer' })

    const line = host.querySelector<HTMLElement>('.neighbours__subhead')
    expect(outsideNames('in')).toEqual(['o0', 'o1', 'o2'])
    expect([line?.tagName, line?.textContent, line?.getAttribute('aria-label')]).toEqual(['BUTTON', 'From outside · 5', '5 shapes outside lead here. Show them all.'])
    press(line)
    expect(useOpenCard.getState()).toMatchObject({ item: { node: 'entry' }, by: 'pointer' })
  })

  it('lists every shape outside in the card that is open', () => {
    leadingToEntry(4, 5)
    show('entry', { open: true, by: 'pointer' })

    expect(outsideNames('in')).toEqual(['o0', 'o1', 'o2', 'o3', 'o4'])
    expect(host.querySelector('.neighbours__subhead')?.tagName).toBe('SPAN')
  })

  it('folds to today’s one line where no row fits: the shape outside is named there', () => {
    insideCi()
    show('checkout', { by: 'pointer', most: NO_ROOM })

    expect(host.querySelector('.neighbours__fold')?.textContent).toBe('From outside: Source control · 1 goes out')
  })

  it('is to read in front of a room: no press leaves, no arrow promises a going', () => {
    insideCi()
    act(() => useUI.setState({ presenting: true }))
    show('checkout', { by: 'pointer' })

    const outside = outsideTiles('in')[0]
    press(outside)

    expect([outside.getAttribute('aria-disabled'), outside.querySelector('svg.lucide')]).toEqual(['true', null])
    expect(doors.goOutside).not.toHaveBeenCalled()
  })

  it('is no button on a card that keys brought', () => {
    insideCi()
    show('checkout', { by: 'keys' })

    expect(outsideTiles('in')[0].tagName).toBe('SPAN')
  })

  /** The line at the map's foot. */
  const foot = () => host.querySelector('.peek-says')?.textContent
  /** The keyboard goes to `to` (nowhere: it leaves the map), and the page has said where it is. */
  const keyboardTo = (to: HTMLElement | null) => act(async () => (to ? to.focus() : (document.activeElement as HTMLElement).blur()))

  it('says at the map’s foot that the shape is outside and that a click goes there, for as long as the keyboard is on its tile', async () => {
    insideCi()
    show('checkout', { open: true, by: 'keys' })

    await keyboardTo(outsideTiles('in')[0])
    expect(foot()).toBe(OUTSIDE_GO)

    await keyboardTo(tile('Run tests') ?? null)
    expect(foot()).toBe('')

    await keyboardTo(outsideTiles('in')[0])
    await keyboardTo(null)
    expect(foot()).toBe('')
  })

  it('says only that the shape is outside in front of a room, where no click goes', async () => {
    insideCi()
    act(() => useUI.setState({ presenting: true }))
    show('checkout', { by: 'pointer' })

    await keyboardTo(outsideTiles('in')[0])

    expect(foot()).toBe(OUTSIDE_THIS)
  })

  it('is a place on the card that is no tile: a neighbour the pointer came from is marked no longer', () => {
    insideCi()
    show('checkout', { by: 'pointer' })
    const handTo = (on: Element | null | undefined, x: number) => act(() => void on?.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: x, clientY: 0 })))

    handTo(map()?.querySelector('.neighbours__self'), 0)
    handTo(tile('Run tests'), 40)
    expect(peekedNow()?.shape).toBe('tests')

    handTo(outsideTiles('in')[0], 80)
    expect(peekedNow()).toBeNull()
  })

  it('names the open diagram on a side that has no neighbour', () => {
    insideCi()
    show('tests', { by: 'pointer' })

    expect(heads()).toEqual(['Comes in · 1', 'Nothing goes out within “Inside CI”'])
  })

  it('shows the shape outside at the shape the stage’s rim arrow points at, where the connector’s end names no shape: never “Nothing comes in”', () => {
    // The stage hands the runtime's graph in while it is mounted: here the test does.
    handInTheGraph()
    act(() => useDoc.getState().setDocument(loadSample('ai-software-factory')!))
    act(() => useDoc.getState().enterDiagram(idOf('CI pipeline')))
    show(idOf('PR event'), { by: 'pointer' })

    expect(outsideNames('in')).toEqual(['Source control'])
    expect(heads()).toEqual(['From outside · 1', 'Goes out · 3'])
  })
})

describe('Basic', () => {
  it('has the same map', () => {
    act(() => useUI.setState({ appMode: 'basic' }))
    show('agent', { by: 'pointer' })

    expect(heads()).toEqual(['Comes in · 2', 'Goes out · 3'])
  })
})
