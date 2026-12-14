// @vitest-environment jsdom
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createEdge, createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { Box } from '../kit/placement'
import { HOVER_DELAY } from '../kit/Tooltip'
import { USUAL_STAY_MS } from './staysFor'
import { AGENT, BOX, card, explain, now, onWindow, PLAIN_WORDS, pointAt, rest, says, theCardOnAPage, wait, walk, words } from './testing/cardOnPage'

vi.mock('../layerSign/box', () => ({ layerSignBox: (): Box | null => null }))
// The maker of the small picture is src/ui/diagramPicture's own to test: here a row draws its empty plate.
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))

/*
 * The card of an item that shows an explanation (an explanation written for an item comes up beside it
 * while the pointer rests on the item), in a DOM without layout: where the person's own words
 * stand in the card, that a link in them is pressed, and the card of a connector. When the card comes is
 * `whatIsFor` (when.test.ts); how large the words are in front of a room is measured in the running app.
 */

theCardOnAPage()

const WORDS = 'Never merges. The runbook (wiki.example.com)'

describe('the card of a shape that shows an explanation', () => {
  it('says the person’s own words under what the shape is: its name, its kind, the kind’s sentence, then the words', () => {
    explain(['agent'])

    pointAt('agent')
    rest()

    expect(says()).toEqual(AGENT)
    expect(words()).toBe(WORDS)
    expect([...(card()?.children ?? [])].map((part) => part.className)).toEqual(['whatis__name', 'whatis__kind', 'whatis__sentence', 'whatis__words'])
  })

  it('shows no words for a shape that shows no explanation: the card is what it was', () => {
    pointAt('agent')
    rest()

    expect(says()).toEqual(AGENT)
    expect(words()).toBeNull()
  })

  it('keeps the marks of the words, and a link is a link: it opens a new tab and says where it goes', () => {
    explain(['agent'])

    pointAt('agent')
    rest()

    expect(card()?.querySelector('.whatis__words strong')?.textContent).toBe('Never')
    const link = card()?.querySelector<HTMLAnchorElement>('.whatis__words a')
    expect(link?.textContent).toBe('The runbook')
    expect([link?.getAttribute('href'), link?.target, link?.rel]).toEqual(['https://wiki.example.com/run', '_blank', 'noopener noreferrer'])
  })

  it('a card whose words hold a link takes the pointer: a group named after its shape, which the pointer can go onto', () => {
    explain(['agent'])

    pointAt('agent')
    rest()

    expect(card()?.getAttribute('role')).toBe('group')
    expect(card()?.getAttribute('aria-label')).toBe('What Coding agent is')
    expect(card()?.hasAttribute('data-pressable')).toBe(true)
  })

  it('a click on the link is the link’s alone: it does not let the card go', () => {
    explain(['agent'])
    pointAt('agent')
    rest()
    const link = card()?.querySelector('a')
    // The page would follow the link: a test's page has nowhere to go.
    link?.addEventListener('click', (click) => click.preventDefault())

    for (const type of ['pointerdown', 'pointerup', 'click']) act(() => void link?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true })))

    expect(says()).toEqual(AGENT)
  })

  it('stands under a shape the card of a wait speaks for without its head: the kind’s sentence is said once, and the person’s words still show', () => {
    explain(['agent'], [], PLAIN_WORDS)
    now({ waitCard: { node: 'agent' } })

    pointAt('agent')
    rest()

    expect(card()?.querySelector('.whatis__name, .whatis__kind, .whatis__sentence')).toBeNull()
    expect(words()).toBe('Never merges alone.')
  })

  it('a card of words with nothing to press takes no pointer: it is a tooltip the pointer goes through', () => {
    explain(['agent'], [], PLAIN_WORDS)

    pointAt('agent')
    rest()

    expect(words()).toBe('Never merges alone.')
    expect(card()?.getAttribute('role')).toBe('tooltip')
    expect(card()?.hasAttribute('data-pressable')).toBe(false)
  })

  it('stands between what the shape is and the row of the diagram inside it', () => {
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: { ...doc.nodes, agent: { ...doc.nodes.agent, explodesTo: 'inside' } }, diagrams: { inside: newSubDiagram('Inside', 'inside') } } })))
    explain(['agent'])

    pointAt('agent')
    rest()

    expect([...(card()?.children ?? [])].map((part) => part.className)).toEqual(['whatis__name', 'whatis__kind', 'whatis__sentence', 'whatis__words', 'whatis__inside'])
  })

  it('shows the words under the shape a walk by keys arrived at', () => {
    explain(['box'])

    walk()
    rest()

    expect(says()).toEqual(BOX)
    expect(card()?.dataset.by).toBe('keys')
    expect(words()).toBe(WORDS)
  })

  it('loses the words when the explanation is taken off, and stays for what the shape is', () => {
    explain(['agent'])
    pointAt('agent')
    rest()

    act(() => useDoc.getState().explain(['agent'], [], null))

    expect(says()).toEqual(AGENT)
    expect(words()).toBeNull()
  })

  it('is marked for an audience while someone presents, and not at rest: the sheet makes the words a caption’s size by that mark', () => {
    explain(['agent'])
    pointAt('agent')
    rest()
    expect(card()?.hasAttribute('data-audience')).toBe(false)

    now({ presenting: true })

    expect(card()?.hasAttribute('data-audience')).toBe(true)
  })
})

describe('the card of a connector that shows an explanation', () => {
  let pointerX = 500
  /** The hand moves the pointer onto a connector, or off it: the scene says the connector where the pointer is on no shape. */
  const pointAtConnector = (edgeId: string | null) => {
    act(() => void window.dispatchEvent(new MouseEvent('pointermove', { clientX: (pointerX += 10), clientY: 300 })))
    act(() => useUI.getState().setHovered({ nodeId: null, edgeId }))
  }

  beforeEach(() => {
    act(() =>
      useDoc.setState(({ doc }) => ({
        doc: {
          ...doc,
          nodes: { ...doc.nodes, far: createNode({ id: 'far', layerId: doc.layers[0].id, kind: 'box', label: 'Review agent' }) },
          edges: {
            wire: createEdge({ id: 'wire', source: 'agent', target: 'far' }),
            named: createEdge({ id: 'named', source: 'agent', target: 'box', label: '\n hands over \nthe change' }),
            plain: createEdge({ id: 'plain', source: 'box', target: 'far' }),
          },
        },
      })),
    )
    explain([], ['wire', 'named'])
  })

  it('comes when the pointer has rested on the connector, headed by the two shapes it joins, with the words', () => {
    pointAtConnector('wire')
    wait(HOVER_DELAY - 1)
    expect(says()).toBeNull()

    wait(1)

    // In AI factory the name is followed by what the connector is (src/ui/lineCard): the runtime reads this drawing.
    expect(says()).toEqual(['Coding agent to Review agent', 'A hand-off: the work travels on to Review agent.'])
    expect(words()).toBe(WORDS)
    expect(card()?.dataset.by).toBe('pointer')
  })

  it('with a link in its words it is a card a person can go into, as a shape’s is: a group that takes the pointer and stays a second after the pointer has left the connector', () => {
    pointAtConnector('wire')
    rest()

    expect(card()?.getAttribute('role')).toBe('group')
    expect(card()?.getAttribute('aria-label')).toBe('What Coding agent to Review agent is')
    expect(card()?.hasAttribute('data-pressable')).toBe(true)

    pointAtConnector(null)
    wait(USUAL_STAY_MS - 1)
    expect(says()).toEqual(['Coding agent to Review agent', 'A hand-off: the work travels on to Review agent.'])
    wait(1)
    expect(says()).toBeNull()
  })

  it('in Basic, with nothing to press in its words it is a tooltip the pointer goes through, and goes as the pointer leaves the connector', () => {
    now({ appMode: 'basic' })
    explain([], ['wire', 'named'], PLAIN_WORDS)
    pointAtConnector('wire')
    rest()
    expect(card()?.getAttribute('role')).toBe('tooltip')

    pointAtConnector(null)
    expect(says()).toBeNull()
  })

  it('is headed by the connector’s own text where it has one: its first line', () => {
    pointAtConnector('named')
    rest()

    expect(says()?.[0]).toBe('hands over')
  })

  it('does not come in Basic for a connector that shows no explanation', () => {
    now({ appMode: 'basic' })
    pointAtConnector('plain')
    rest()

    expect(says()).toBeNull()
  })

  it('is in Basic too', () => {
    now({ appMode: 'basic' })

    pointAtConnector('wire')
    rest()

    expect(words()).toBe(WORDS)
  })

  it('goes a second after the pointer has left the connector, and a shape’s card comes after its own rest', () => {
    pointAtConnector('wire')
    rest()

    pointAtConnector(null)
    wait(USUAL_STAY_MS)
    expect(says()).toBeNull()

    pointAt('agent')
    rest()
    expect(says()).toEqual(AGENT)
  })

  it.each(['keydown', 'pointerdown', 'wheel'])('goes at a %s and stays away until the hand has taken the pointer off the connector', (type) => {
    pointAtConnector('wire')
    rest()

    onWindow(new Event(type))
    expect(says()).toBeNull()
    wait(HOVER_DELAY * 3)
    expect(says()).toBeNull()

    pointAtConnector(null)
    pointAtConnector('wire')
    rest()
    expect(words()).toBe(WORDS)
  })

  it('does not come for a connector that the drawing brings under a pointer at rest; a move of the hand brings it', () => {
    act(() => useUI.getState().setHovered({ nodeId: null, edgeId: 'wire' }))
    rest()
    expect(says()).toBeNull()

    pointAtConnector('wire')
    rest()
    expect(words()).toBe(WORDS)
  })

  it('stays while the card of a wait is up for the connector: the person’s words show beside what the wait says', () => {
    pointAtConnector('wire')
    rest()

    now({ waitCard: { edge: 'wire' } })

    expect(words()).toBe(WORDS)
  })

  it('goes in Basic when its explanation is taken off the connector', () => {
    now({ appMode: 'basic' })
    pointAtConnector('wire')
    rest()

    act(() => useDoc.getState().explain([], ['wire'], null))

    expect(says()).toBeNull()
  })
})
