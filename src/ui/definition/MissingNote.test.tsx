// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { loadMap } from '../../definition/map'
import type { DefinitionMap } from '../../definition/map'
import { REFUSED, leftOutSaid } from '../../definition/said'
import { writeDefinition } from '../../definition/write'
import { createDocument } from '../../model/defaults'
import { contentOf } from '../../model/diagrams'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { choose, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { PART } from '../inspector/partNames'
import type { PartView } from '../inspector/partNames'
import { PartBody } from '../inspector/PartBody'
import { MOST_SENTENCES } from './MissingNote'
import { NeedsBody } from './NeedsPart'
import { forgetMap } from './useMap'
import { NOT_IN_THE_FILE, andMore } from './words'
import { writtenNow } from './writtenNow'

/*
 * The note under the rows of the part "What it needs" (./MissingNote.tsx), mounted as a view mounts the part, on
 * the real document store, the map as it ships and the writer itself: what it shows is held against the answer
 * of the writer, and the askings of the writer are counted.
 */

vi.mock('../../definition/map', async (original) => {
  const real = await original<typeof import('../../definition/map')>()
  return { ...real, loadMap: vi.fn(real.loadMap) }
})
vi.mock('../../definition/write', async (original) => {
  const real = await original<typeof import('../../definition/write')>()
  return { ...real, writeDefinition: vi.fn(real.writeDefinition) }
})

type Facts = Record<string, string>
let step = 0
const shape = (id: string, concept: string, label: string, facts: Facts = {}): object => ({ op: 'addShape', id, concept, label, position: { x: 300 * step++, z: 0 }, factory: { facts } })
const slot = (id: string, label: string, facts: Facts = {}): object => shape(id, 'abstract-slot', label, facts)
const store = (id: string, label: string, needs: readonly string[] = []): object => slot(id, label, { is: 'durable-store', ...Object.fromEntries(needs.map((need) => [`needs.${need}`, 'plenty'])) })
const gate = (id: string, label: string): object => slot(id, label, { is: 'gate-merge' })

/** A paper mill: a vat that states three needs which a store cannot have, a press with seven, a reel with none, a station that leads into a gate at which nobody decides yet, a card and a standing check that each leave a thing out, and a plain box. */
const MILL: readonly object[] = [
  shape('card', 'abstract-definition', 'Paper mill', { revision: 'soon' }),
  slot('pulp', 'Pulping', { is: 'station-intake' }),
  gate('cut', 'Cutting gate'),
  store('vat', 'Vat', ['tint', 'gloss', 'weight']),
  store('press', 'Press', ['one', 'two', 'three', 'four', 'five', 'six', 'seven']),
  store('reel', 'Reel'),
  { op: 'addShape', id: 'box', label: 'A crate', position: { x: 0, z: 900 } },
  { op: 'addShape', id: 'watch', label: 'Felt watch', position: { x: 300, z: 900 }, factory: { facts: { check: 'evidence-fresh' } } },
  { op: 'connect', from: 'pulp', to: 'cut' },
]
/** Twenty-seven gates at which nobody decides. */
const GATES = Array.from({ length: 27 }, (_, at) => `gate${at + 1}`)
const MANY_GATES: readonly object[] = GATES.map((id, at) => gate(id, `Gate ${at + 1}`))

const doc = (): ArchDocument => useDoc.getState().doc
const lays = (ops: readonly object[]): void => useDoc.getState().setDocument(applyOps(createDocument('Mill'), ops).doc)

let map: DefinitionMap
beforeAll(async () => {
  map = await loadMap()
})

/** What the writer says of the drawing as it stands: every sentence, and those about these slots. */
function written(): { leftOut: readonly string[]; leftOutAbout: readonly (string | null)[] } {
  const out = writtenNow(doc(), map)
  if ('refused' in out) throw new Error(out.refused)
  return out
}
const about = (...ids: ID[]): string[] => written().leftOut.filter((_, place) => ids.includes(written().leftOutAbout[place] ?? ''))

/** The part for these shapes in one view, drawn again whenever the drawing changes, as a view draws it. */
function Part({ ids, view }: { ids: ID[]; view: PartView }) {
  useDoc((s) => s.doc)
  return <PartBody part={PART.needs} view={view} selection={{ nodes: ids.map((id) => doc().nodes[id]), ids, factory: true, together: false }} />
}

let host: HTMLElement
async function mapComes(): Promise<void> {
  await act(async () => {
    await vi.mocked(loadMap).mock.results.at(-1)?.value
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}
/** Draws the part for these shapes in the right bar and lets the map come. */
async function show(...ids: ID[]): Promise<void> {
  host = mount(<Part ids={ids} view="bar" />)
  await mapComes()
}

const note = () => host.querySelector('[data-left-out]')
const lead = () => note()?.querySelector('p')?.textContent
const sentences = () => [...host.querySelectorAll('[data-left-out] li')].map((each) => each.textContent)
const rest = () => note()?.querySelector('ul + p')?.textContent
const rows = () => [...host.querySelectorAll('.k-field__label')].map((each) => each.textContent)
const askings = () => vi.mocked(writeDefinition).mock.calls.length

beforeEach(() => {
  prepare()
  forgetMap()
  vi.mocked(loadMap).mockClear()
  lays(MILL)
  vi.mocked(writeDefinition).mockClear()
})
afterEach(unmountAll)

describe('under the rows of a selected slot', () => {
  it('a slot with three sentences shows the line of lead, the three to the letter of the writer in its order, and no count', async () => {
    const said = about('vat')
    expect(said).toHaveLength(3)
    await show('vat')
    expect(lead()).toBe(NOT_IN_THE_FILE)
    expect(NOT_IN_THE_FILE).toBe('Not in the definition file:')
    expect(sentences()).toEqual(said)
    expect(sentences()[0]).toMatch(/^"Vat" needs "tint", which is no need of /)
    expect(rest()).toBeUndefined()
  })

  it('stands after the last row of the part, as a list that is named by its line of lead, and takes no key', async () => {
    await show('vat')
    const part = host.querySelector(`[data-part="${PART.needs}"]`)
    expect(part?.lastElementChild).toBe(note())
    const list = note()?.querySelector('ul')
    expect(list?.getAttribute('aria-labelledby')).toBe(note()?.querySelector('p')?.id)
    expect(note()?.querySelectorAll('button, a, input, select, [tabindex]')).toHaveLength(0)
  })

  it('a slot with seven sentences shows all seven and no count', async () => {
    const said = about('press')
    expect(said).toHaveLength(7)
    await show('press')
    expect(sentences()).toEqual(said)
    expect(rest()).toBeUndefined()
  })

  it(`slots with 27 sentences show the first ${MOST_SENTENCES} and count the rest`, async () => {
    lays(MANY_GATES)
    const said = about(...GATES)
    expect(said).toHaveLength(27)
    await show(...GATES)
    expect(MOST_SENTENCES).toBe(24)
    expect(sentences()).toEqual(said.slice(0, 24))
    expect(rest()).toBe('and 3 more')
    expect(andMore(123456)).toBe('and 123,456 more')
  })

  it('a slot with no sentence has the children that its rows alone have: no line of lead and no element more', async () => {
    expect(about('reel')).toEqual([])
    await show('reel')
    const part = host.querySelector(`[data-part="${PART.needs}"]`)!
    const alone = mount(<NeedsBody nodes={[doc().nodes.reel]} />)
    await mapComes()
    const shapeOf = (parent: Element) => [...parent.children].map((child) => `${child.tagName} ${child.className}`)
    expect(shapeOf(part)).toEqual(shapeOf(alone))
    expect(shapeOf(part).length).toBeGreaterThan(0)
    expect(note()).toBeNull()
    expect(host.textContent).not.toContain(NOT_IN_THE_FILE)
  })

  it('two selected slots with one sentence each show both, each once', async () => {
    lays(MANY_GATES)
    await show('gate3', 'gate5')
    expect(sentences()).toEqual(['"Gate 3" does not say who decides.', '"Gate 5" does not say who decides.'])
  })

  it('a slot beside a neighbour that has a sentence shows nothing of the neighbour', async () => {
    await show('reel')
    expect(note()).toBeNull()
    unmountAll()
    await show('vat')
    expect(sentences().join(' ')).not.toContain('Press')
  })

  it('a sentence about the card or about a standing check stands under no slot', async () => {
    const { leftOut, leftOutAbout } = written()
    const aboutNone = leftOut.filter((_, place) => leftOutAbout[place] === null)
    expect(aboutNone.some((sentence) => sentence.startsWith('"Paper mill"'))).toBe(true)
    expect(aboutNone.some((sentence) => sentence.startsWith('"Felt watch"'))).toBe(true)
    await show('pulp', 'cut', 'vat', 'press', 'reel')
    expect(sentences()).toEqual(leftOut.filter((_, place) => leftOutAbout[place] !== null))
    for (const sentence of aboutNone) expect(sentences()).not.toContain(sentence)
  })

  it('the first sentence under the slot that leads the list is the sentence that the message of a save says', async () => {
    const { leftOut, leftOutAbout } = written()
    expect(leftOutAbout[0]).toBe('cut')
    await show('cut')
    expect(sentences()[0]).toBe(leftOut[0])
    expect(leftOutSaid(leftOut)).toBe(`${leftOut.length} things are not in the file, the first: ${sentences()[0]}`)
  })

  it('a slot of a diagram inside a shape is never laid the sentence of a slot of the main diagram', async () => {
    const inside = applyOps(createDocument('Inside'), [store('vat', 'Vat inside')]).doc
    const main = doc()
    const reel = { ...main.nodes.reel, explodesTo: 'within' }
    useDoc.getState().setDocument({ ...main, nodes: { ...main.nodes, reel }, diagrams: { within: { id: 'within', name: 'Inside', ...contentOf(inside) } } })
    expect(useDoc.getState().enterDiagram('reel')).toBe(true)
    expect(doc().nodes.vat.label).toBe('Vat inside')
    await show('vat')
    expect(rows().length).toBeGreaterThan(0)
    expect(note()).toBeNull()
  })
})

describe('a change that cures a sentence', () => {
  it('made through a control of the part takes the sentence away in the same step, and Undo brings it back', async () => {
    await show('cut')
    expect(sentences()).toEqual(['"Cutting gate" does not say who decides.'])
    choose(host.querySelector('.k-select')!, 'A person')
    expect(doc().nodes.cut.factory?.facts?.['needs.mode']).toBe('human-approves')
    expect(note()).toBeNull()
    expect(undoSteps()).toBe(1)
    act(() => useDoc.getState().undo())
    expect(sentences()).toEqual(['"Cutting gate" does not say who decides.'])
  })
})

describe('where there is nothing to say', () => {
  it('while the map has not come the rows stand and no note', async () => {
    vi.mocked(loadMap).mockReturnValueOnce(new Promise(() => undefined))
    host = mount(<Part ids={['vat']} view="bar" />)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(rows()).toContain('How many products')
    expect(note()).toBeNull()
    expect(askings()).toBe(0)
  })

  it('where the writer refuses the drawing the rows stand and no note', async () => {
    vi.mocked(writeDefinition).mockReturnValueOnce({ refused: REFUSED.tooManySlots(5001) })
    await show('vat')
    expect(rows()).toContain('How many products')
    expect(note()).toBeNull()
  })

  it('where the writer throws the rows stand, no note, and nothing is said to the console', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.mocked(writeDefinition).mockImplementationOnce(() => {
      throw new Error('made up')
    })
    await show('vat')
    expect(rows()).toContain('How many products')
    expect(note()).toBeNull()
    expect(said).not.toHaveBeenCalled()
  })
})

describe('the writer is asked', () => {
  it('once for one state of the drawing, however many views and slots show', async () => {
    host = mount(
      <>
        <Part ids={['vat', 'press']} view="bar" />
        <Part ids={['vat', 'press']} view="dialog" />
        <Part ids={['cut']} view="bar" />
      </>,
    )
    await mapComes()
    expect(host.querySelectorAll('[data-left-out]')).toHaveLength(3)
    expect(askings()).toBe(1)
  })

  it('not at all where no slot is selected', async () => {
    await show('box')
    expect(host.querySelector(`[data-part="${PART.needs}"]`)).toBeNull()
    expect(askings()).toBe(0)
  })

  it('not while a gesture is open, and once when it ends', async () => {
    await show('cut')
    expect(askings()).toBe(1)
    act(() => useDoc.getState().begin())
    act(() => useDoc.getState().updateNodes(['cut'], () => ({ label: 'Trimming gate' })))
    act(() => useDoc.getState().updateNodes(['cut'], () => ({ label: 'Slitting gate' })))
    expect(askings()).toBe(1)
    expect(sentences()).toEqual(['"Cutting gate" does not say who decides.'])
    act(() => useDoc.getState().commit())
    expect(askings()).toBe(2)
    expect(sentences()).toEqual(['"Slitting gate" does not say who decides.'])
  })
})
