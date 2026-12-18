// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEdge, createNode } from '../../model/defaults'
import { STATE_MAX_LENGTH } from '../../model/shapeState'
import type { NodeItem } from '../../model/types'
import { readWaitsFrom } from '../../scene/factory/waitSource'
import { useDoc } from '../../store/docStore'
import type { Box } from '../kit/placement'
import { closeCard, openCard } from './open'
import { STATE, stateSaid } from './stateWords'
import { card, explain, now, pointAt, rest, theCardOnAPage, walk } from './testing/cardOnPage'

vi.mock('../layerSign/box', () => ({ layerSignBox: (): Box | null => null }))
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))

/*
 * The state of a shape on its card, in a DOM without layout: which cards say it, where in the card, and what
 * they make of a state that a file or an agent wrote. How the line looks is seen in the running app.
 */

theCardOnAPage()

const open = () => document.querySelector<HTMLElement>('[role="dialog"]')
const parts = (of: Element | null | undefined) => [...(of?.children ?? [])].map((part) => part.className)
const stateOn = (of: Element | null | undefined) => of?.querySelector('.whatis__state')?.textContent ?? null
/** The shape `id` of the drawing wears `state`, as a file or an agent left it there. */
const wears = (id: string, state: string) => act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], state } } } })))

afterEach(() => act(() => closeCard()))

describe('the state of a shape on its card', () => {
  it('a drawing with no state: the card is as it was, with no line for a state', () => {
    pointAt('agent')
    rest()

    expect(parts(card())).toEqual(['whatis__name', 'whatis__kind', 'whatis__sentence'])
    expect(stateOn(card())).toBeNull()
  })

  it('says the state on a line of its own under what the shape is and over the person’s own words', () => {
    wears('agent', 'planned')
    explain(['agent'])

    pointAt('agent')
    rest()

    expect(stateOn(card())).toBe(`${STATE}: planned`)
    expect(parts(card())).toEqual(['whatis__name', 'whatis__kind', 'whatis__sentence', 'whatis__state', 'whatis__words'])
  })

  it('says it under the card of a wait, where that card speaks for the shape: the state alone, without the head', () => {
    wears('agent', 'planned')
    readWaitsFrom({ sign: (id) => (id === 'agent' ? ({} as never) : undefined) })

    pointAt('agent')
    rest()

    expect(parts(card())).toEqual(['whatis__state'])
    expect(stateOn(card())).toBe(`${STATE}: planned`)
  })

  it('says it right under the name of a plain box, which has no kind and no sentence', () => {
    wears('box', 'built')

    pointAt('box')
    rest()

    expect(parts(card()).slice(0, 2)).toEqual(['whatis__name', 'whatis__state'])
    expect(stateOn(card())).toBe(`${STATE}: built`)
  })

  it('says it in Basic as in AI factory', () => {
    wears('box', 'tested')
    now({ appMode: 'basic' })

    pointAt('box')
    rest()

    expect(stateOn(card())).toBe(`${STATE}: tested`)
  })

  it('says it on the card that keys bring', () => {
    wears('box', 'open')

    walk()
    rest()

    expect(card()?.dataset.by).toBe('keys')
    expect(stateOn(card())).toBe(`${STATE}: open`)
  })

  it('follows the drawing: a state that is set while the card shows is said, and one that is taken off is gone', () => {
    pointAt('agent')
    rest()

    wears('agent', 'closed')
    expect(stateOn(card())).toBe(`${STATE}: closed`)

    act(() =>
      useDoc.setState(({ doc }) => {
        const { state: _taken, ...agent } = doc.nodes.agent
        return { doc: { ...doc, nodes: { ...doc.nodes, agent } } }
      }),
    )
    expect(stateOn(card())).toBeNull()
  })

  it('writes a state that holds the marks of a tag as the text it is: no element comes of it', () => {
    const [less, greater] = [String.fromCodePoint(0x3c), String.fromCodePoint(0x3e)]
    const tagged = `${less}b${greater}bold${less}/b${greater}`
    wears('agent', tagged)

    pointAt('agent')
    rest()

    const line = card()?.querySelector('.whatis__state')
    expect(line?.textContent).toBe(`${STATE}: ${tagged}`)
    expect(line?.children).toHaveLength(0)
  })
})

describe('the state of a shape on the card that is open', () => {
  it('says the state under what the shape is', () => {
    wears('agent', 'planned')

    act(() => openCard({ node: 'agent' }, 'keys'))

    expect(parts(open()?.querySelector('.whatis-open__card')).slice(0, 4)).toEqual(['whatis__name', 'whatis__kind', 'whatis__sentence', 'whatis__state'])
    expect(stateOn(open())).toBe(`${STATE}: planned`)
  })

  it('has no such line for a shape with no state, and none for a connector', () => {
    act(() => openCard({ node: 'agent' }, 'keys'))
    expect(open()).not.toBeNull()
    expect(stateOn(open())).toBeNull()
    act(() => closeCard())

    wears('agent', 'planned')
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, edges: { wire: createEdge({ id: 'wire', source: 'agent', target: 'box', label: 'A line' }) } } })))
    act(() => openCard({ connector: 'wire' }, 'keys'))
    expect(open()).not.toBeNull()
    expect(stateOn(open())).toBeNull()
  })
})

describe('what the card says of a state', () => {
  /** A plain box that wears `state` as a drawing in hand holds it, cleaned by nobody. */
  const shaped = (state?: string): NodeItem => ({ ...createNode({ id: 'shape', layerId: 'l', kind: 'box', label: 'A box' }), ...(state === undefined ? {} : { state }) })
  const mark = (code: number) => String.fromCodePoint(code)

  it.each([
    ['a shape with no state', undefined, ''],
    ['a ready state', 'planned', `${STATE}: planned`],
    ['a word of a person’s own, as they wrote it', 'Needs Review', `${STATE}: Needs Review`],
    ['a state of two lines: one line', 'in\nreview', `${STATE}: in review`],
    ['a state with blanks around it', '  built \t', `${STATE}: built`],
    ['a state with a mark that turns the direction of the text after it', `pl${mark(0x202e)}anned`, `${STATE}: planned`],
    ['a state with a control character', `pl${mark(0x07)}anned`, `${STATE}: planned`],
    ['a state with a half of a pair of surrogates that stands without its other half', `pl${mark(0xd83d)}anned${mark(0xde00)}`, `${STATE}: planned`],
    ['an empty state', '', ''],
    ['a state of blanks alone', ' \n\t ', ''],
    ['a state of marks of no width alone', `${mark(0x200b)}${mark(0xfeff)}${mark(0x202e)}`, ''],
  ] as const)('%s', (_state, state, said) => {
    expect(stateSaid(shaped(state))).toBe(said)
  })

  it('cuts a state that is longer than a drawing keeps one at that bound, at a whole letter', () => {
    expect(stateSaid(shaped('x'.repeat(10_000)))).toBe(`${STATE}: ${'x'.repeat(STATE_MAX_LENGTH)}`)
    // A letter of two units that the bound would cut in two is left out whole.
    const twoUnits = mark(0x1f600)
    expect(stateSaid(shaped(`${'x'.repeat(STATE_MAX_LENGTH - 1)}${twoUnits}`))).toBe(`${STATE}: ${'x'.repeat(STATE_MAX_LENGTH - 1)}`)
    // The blank that a cut leaves at the end is not said.
    expect(stateSaid(shaped(`${'x'.repeat(STATE_MAX_LENGTH - 1)} and more`))).toBe(`${STATE}: ${'x'.repeat(STATE_MAX_LENGTH - 1)}`)
  })
})
