// @vitest-environment jsdom
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createEdge, createNode } from '../../model/defaults'
import { LINE_MEANINGS } from '../../model/lineMeaning'
import { reversedEdge } from '../../model/reverse'
import type { EdgeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { Box } from '../kit/placement'
import { trailNow } from '../neighbours/trail'
import { USUAL_STAY_MS } from '../whatIs/staysFor'
import { closeCard, useOpenCard } from '../whatIs/open'
import { card, explain, now, PLAIN_WORDS, rest, says, theCardOnAPage, wait, words } from '../whatIs/testing/cardOnPage'

const doors = vi.hoisted(() => ({ select: vi.fn(), reveal: vi.fn() }))
vi.mock('../../commands/context', async (original) => ({ ...(await original<typeof import('../../commands/context')>()), selectFromKeyboard: doors.select, revealNodes: doors.reveal }))
vi.mock('../layerSign/box', () => ({ layerSignBox: (): Box | null => null }))
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))

/*
 * The card of a connector in AI factory (a pointer that rests on a line is shown the line and the shapes it
 * joins, as a shape's card shows a shape), in a DOM without layout: that
 * every connector has one, its parts in their order, that it can be gone into, and what a press on an end does.
 * Basic's connector keeps the card it had (../whatIs/WhatIsCard.words.test.tsx).
 */

theCardOnAPage()

let pointerX = 500
/** The hand moves the pointer onto a connector, or off it: the scene says the connector where the pointer is on no shape. */
const pointAtConnector = (edgeId: string | null) => {
  act(() => void window.dispatchEvent(new MouseEvent('pointermove', { clientX: (pointerX += 10), clientY: 300 })))
  act(() => useUI.getState().setHovered({ nodeId: null, edgeId }))
}
/** The classes of the card's parts, in their order. */
const parts = () => [...(card()?.children ?? [])].map((part) => part.className)
/** The lines of what the connector says, each as what it is about and its words. */
const lines = () => [...(card()?.querySelectorAll<HTMLElement>(':scope > .line-says > .whatis__sentence') ?? [])].map((line) => [line.dataset.line, line.textContent])
/** The names on the two tiles, in their order. */
const ends = () => [...(card()?.querySelectorAll(':scope > .line-ends .neighbours__name') ?? [])].map((name) => name.textContent)
const tile = (name: string) => [...(card()?.querySelectorAll<HTMLElement>('.line-ends > button.neighbours__tile') ?? [])].find((one) => one.textContent?.includes(name))
const press = (target: Element | null | undefined) => act(() => void target?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))

beforeEach(() => {
  act(() =>
    useDoc.setState(({ doc }) => ({
      doc: {
        ...doc,
        nodes: {
          ...doc.nodes,
          far: createNode({ id: 'far', layerId: doc.layers[0].id, concept: 'ephemeral-agent', label: 'Review\nagent' }),
          wait: createNode({ id: 'wait', layerId: doc.layers[0].id, concept: 'ephemeral-agent', label: 'Wait for\ndocuments' }),
        },
        edges: {
          wire: createEdge({ id: 'wire', source: 'agent', target: 'far' }),
          named: createEdge({ id: 'named', source: 'agent', target: 'far', label: '\n hands over \nthe change' }),
          long: createEdge({ id: 'long', source: 'wait', target: 'far' }),
          toWords: createEdge({ id: 'toWords', source: 'agent', target: 'words' }),
        },
      },
    })),
  )
  for (const door of Object.values(doors)) door.mockClear()
  act(() => closeCard())
})

describe('the card of a connector in AI factory', () => {
  it('comes for a connector that shows no explanation, after the same rest as a shape’s: its name, what it is, and last its two ends', () => {
    pointAtConnector('wire')
    wait(449)
    expect(card()).toBeNull()

    wait(1)

    expect(says()).toEqual(['Coding agent to Review agent', 'A hand-off: the work travels on to Review agent.'])
    expect(parts()).toEqual(['whatis__name', 'line-says', 'line-ends'])
    expect(ends()).toEqual(['Coding agent', 'Review agent'])
  })

  it('says a person’s own words between what the connector is and its two ends', () => {
    explain([], ['wire'], PLAIN_WORDS)
    pointAtConnector('wire')
    rest()

    expect(parts()).toEqual(['whatis__name', 'line-says', 'whatis__words', 'line-ends'])
    expect(words()).toBe('Never merges alone.')
  })

  it('is headed by its own text where it has one, and by its two shapes named WHOLE where it has none: a name of two lines on one', () => {
    pointAtConnector('named')
    rest()
    expect(says()?.[0]).toBe('hands over')

    pointAtConnector(null)
    wait(USUAL_STAY_MS)
    pointAtConnector('long')
    rest()
    expect(says()?.[0]).toBe('Wait for documents to Review agent')
  })

  it('each line of what it says is a sentence of the card that says what it is about, in one element under the name', () => {
    pointAtConnector('wire')
    rest()

    expect(lines()).toEqual([['is', 'A hand-off: the work travels on to Review agent.']])
  })

  it('says that nothing travels to a shape that takes no part in a run, and no “Taken when” under it', () => {
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, edges: { ...doc.edges, toWords: { ...doc.edges.toWords, factory: { role: 'flow', on: 'failed' } } } } })))
    pointAtConnector('toWords')
    rest()

    expect(lines()).toEqual([['is', 'Some words takes no part in a run, so nothing travels here: in a run this is a relation.']])
  })

  it('has two tiles to press, so it is a card a person can go into: a group that takes the pointer, and stays a second after the pointer has left the connector', () => {
    pointAtConnector('wire')
    rest()

    expect([card()?.getAttribute('role'), card()?.getAttribute('aria-label'), card()?.hasAttribute('data-pressable')]).toEqual(['group', 'What Coding agent to Review agent is', true])

    pointAtConnector(null)
    wait(USUAL_STAY_MS - 1)
    expect(card()).not.toBeNull()
    wait(1)
    expect(card()).toBeNull()
  })

  it('stays when its explanation is taken off the connector: it still says what the connector is', () => {
    explain([], ['wire'], PLAIN_WORDS)
    pointAtConnector('wire')
    rest()

    act(() => useDoc.getState().explain([], ['wire'], null))

    expect(parts()).toEqual(['whatis__name', 'line-says', 'line-ends'])
  })

  it('goes when a shape at one of its ends leaves the drawing', () => {
    pointAtConnector('wire')
    rest()

    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).filter(([id]) => id !== 'far')) } })))

    expect(card()).toBeNull()
  })

  it('after “Reverse” the tiles change places and the sentence follows', () => {
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, edges: { ...doc.edges, wire: { ...doc.edges.wire, ...reversedEdge(doc.edges.wire) } } } })))
    pointAtConnector('wire')
    rest()

    expect(ends()).toEqual(['Review agent', 'Coding agent'])
    expect(says()).toEqual(['Review agent to Coding agent', 'A hand-off: the work travels on to Coding agent.'])
  })
})

describe('a press on an end of a connector, in its card', () => {
  it('takes that shape in hand and opens ITS card for the pointer, with an empty way back: no “Back to” the connector', () => {
    pointAtConnector('wire')
    rest()

    press(tile('Review agent'))

    expect(doors.select).toHaveBeenCalledWith(['far'])
    expect(useOpenCard.getState().item).toEqual({ node: 'far' })
    expect(useOpenCard.getState().by).toBe('pointer')
    expect(trailNow()).toEqual([])
  })

  it('opens the shape’s card at the corner of the card that was pressed', () => {
    pointAtConnector('wire')
    rest()
    const pressed = card()!
    pressed.getBoundingClientRect = () => ({ left: 300, top: 200, right: 624, bottom: 300, width: 324, height: 100, x: 300, y: 200, toJSON: () => ({}) })

    press(tile('Coding agent'))

    expect(useOpenCard.getState().item).toEqual({ node: 'agent' })
    expect(useOpenCard.getState().corner).toEqual({ left: 300, top: 200 })
  })

  it('in front of a room brings the shape into view and selects nothing', () => {
    now({ presenting: true })
    pointAtConnector('wire')
    rest()

    press(tile('Review agent'))

    expect(doors.select).not.toHaveBeenCalled()
    expect(doors.reveal).toHaveBeenCalledWith(['far'])
  })
})

describe('the card of a connector in Basic', () => {
  it('draws neither what the connector is nor its two ends: the name and the person’s words, as it was', () => {
    now({ appMode: 'basic' })
    explain([], ['wire'], PLAIN_WORDS)
    pointAtConnector('wire')
    rest()

    expect(parts()).toEqual(['whatis__name', 'whatis__words'])
    expect(card()?.getAttribute('role')).toBe('tooltip')
  })

  it('names the two shapes of an explained connector whole in its head too: one rule for a shape’s name on a card', () => {
    now({ appMode: 'basic' })
    explain([], ['long'], PLAIN_WORDS)
    pointAtConnector('long')
    rest()

    expect(says()).toEqual(['Wait for documents to Review agent', ''])
  })
})

describe('the line of the card that says what a connector means', () => {
  const WORD = LINE_MEANINGS[0]
  /** A connector of this file's own from the coding agent to the review agent, which says the word; `more` is what else it holds. */
  const sworn = (more: Partial<EdgeItem> = {}) =>
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, edges: { ...doc.edges, sworn: { ...createEdge({ id: 'sworn', source: 'agent', target: 'far' }), means: WORD, ...more } } } })))
  const means = () => lines().filter(([about]) => about === 'means')

  it('in AI factory is the first sentence under the name, who by name and whom, and the others follow as they did', () => {
    sworn({ factory: { role: 'flow' } })
    pointAtConnector('sworn')
    rest()

    expect(lines()).toEqual([
      ['means', 'Coding agent trusts Review agent.'],
      ['is', 'A hand-off: the work travels on to Review agent.'],
    ])
    expect(parts()).toEqual(['whatis__name', 'line-says', 'line-ends'])
  })

  it('names the two shapes the other way round after the connector is reversed', () => {
    sworn()
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, edges: { ...doc.edges, sworn: { ...doc.edges.sworn, ...reversedEdge(doc.edges.sworn) } } } })))
    pointAtConnector('sworn')
    rest()

    expect(means()).toEqual([['means', 'Review agent trusts Coding agent.']])
  })

  it('in Basic stands between the name and the words of the person on an explained connector, with no graph of a run asked', () => {
    now({ appMode: 'basic' })
    sworn()
    explain([], ['sworn'], PLAIN_WORDS)
    pointAtConnector('sworn')
    rest()

    expect(parts()).toEqual(['whatis__name', 'line-says', 'whatis__words'])
    expect(lines()).toEqual([['means', 'Coding agent trusts Review agent.']])
  })

  it('brings no card in Basic to a connector that shows no explanation', () => {
    now({ appMode: 'basic' })
    sworn()
    pointAtConnector('sworn')
    rest()

    expect(card()).toBeNull()
  })

  it('is drawn on a connector from a shape to itself and on a dotted one', () => {
    const round = createEdge({ id: 'sworn', source: 'far', target: 'far' })
    sworn({ source: round.source, target: round.target })
    pointAtConnector('sworn')
    rest()
    expect(means()).toEqual([['means', 'Review agent trusts Review agent.']])

    pointAtConnector(null)
    rest()
    sworn({ style: { ...round.style, dash: 'dotted' } })
    pointAtConnector('sworn')
    rest()
    expect(means()).toEqual([['means', 'Coding agent trusts Review agent.']])
  })

  it('is not said where a shape at an end of the connector is gone: no card comes to such a connector', () => {
    sworn({ target: createEdge({ id: 'sworn', source: 'agent', target: 'sold' }).target })
    pointAtConnector('sworn')
    rest()

    expect(card()).toBeNull()
  })

  it('is not drawn for a connector that says no word, or a word that the table does not know', () => {
    pointAtConnector('wire')
    rest()
    expect([means(), card()?.querySelector('[data-line="means"]')]).toEqual([[], null])

    sworn({ means: 'owes' as never })
    pointAtConnector('sworn')
    rest()
    expect([card() !== null, means()]).toEqual([true, []])
  })
})
