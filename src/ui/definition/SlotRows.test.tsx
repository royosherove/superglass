// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CARD_SHAPE, PART as MAP_PART, loadMap } from '../../definition/map'
import type { DefinitionMap } from '../../definition/map'
import { isCard, isSlot } from '../../definition/words'
import { createDocument, createNode } from '../../model/defaults'
import { contentOf } from '../../model/diagrams'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { choose, click, enter, entries, key, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { PART } from '../inspector/partNames'
import { PartBody } from '../inspector/PartBody'
import { partsShown } from '../inspector/shapeParts'
import type { PartSelection } from '../inspector/shapeParts'
import { SAMPLES, loadSample } from '../../samples'
import { FOR_EACH_ANSWERS } from './answers'
import { holdsCard } from './needs'
import { NeedsBody } from './NeedsPart'
import { forgetMap } from './useMap'
import { ADD, FOR_EACH, HOW_MANY, IT_IS, LESS, MORE, NAME_IN_THE_FILE, REMOVE_IT_IS, noRoomToSay, removeWord } from './words'
import { writtenNow } from './writtenNow'

/*
 * The row in which a slot says what it is, and the rarer rows of a slot behind one word (./SlotRows.tsx, drawn
 * by ./NeedsPart.tsx where ./needs.ts puts them), mounted as a view mounts a part of what a shape has, on the
 * real document store and the map as it ships.
 */

vi.mock('../../definition/map', async (original) => {
  const real = await original<typeof import('../../definition/map')>()
  return { ...real, loadMap: vi.fn(real.loadMap) }
})

vi.mock('../../definition/words', async (original) => {
  const real = await original<typeof import('../../definition/words')>()
  return { ...real, isCard: vi.fn(real.isCard) }
})

/** The shape of the pack that stands for no thing yet. */
const PLAIN_SLOT = 'abstract-slot'

/**
 * A pottery: three plain Slots of the pack and its Merge gate, which say nothing, a shelf that is a slot by what it
 * says, a stool that is no slot, and a zone; with the card of a definition, or without.
 */
function pottery(card = true): ArchDocument {
  const doc = createDocument('Pottery')
  const layerId = doc.layers[0].id
  const shape = (id: string, label: string, more: Partial<NodeItem> = {}) => {
    doc.nodes[id] = { ...createNode({ id, layerId, label }), ...more }
  }
  shape('zone', 'Yard', { kind: 'zone' })
  shape('wheel', 'Throwing wheel', { concept: PLAIN_SLOT })
  shape('kiln', 'Kiln', { concept: PLAIN_SLOT })
  shape('bench', 'Glaze bench', { concept: PLAIN_SLOT })
  shape('shelf', 'Drying shelf', { factory: { facts: { is: 'durable-store' } } })
  shape('stool', 'Stool')
  shape('merge', 'Merge gate', { concept: 'abstract-gate-merge' })
  if (card) shape('card', 'Pottery', { concept: CARD_SHAPE })
  return doc
}

const doc = (): ArchDocument => useDoc.getState().doc
const facts = (id: ID) => doc().nodes[id].factory?.facts
const selectionOf = (ids: ID[], factory = true): PartSelection => ({ nodes: ids.map((id) => doc().nodes[id]), ids, factory, together: false })

/** The part for these shapes, drawn again whenever the drawing changes, as a view draws it. */
function Part({ ids }: { ids: ID[] }) {
  useDoc((s) => s.doc)
  return <PartBody part={PART.needs} selection={selectionOf(ids)} />
}

let host: HTMLElement
let map: DefinitionMap
/** The time of the map's one download. */
async function mapComes(): Promise<void> {
  await act(async () => {
    await vi.mocked(loadMap).mock.results.at(-1)?.value
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}
/** Draws the part for these shapes, as for shapes that were just selected, and lets the map come. */
async function show(...ids: ID[]): Promise<void> {
  unmountAll()
  host = mount(<Part ids={ids} />)
  await mapComes()
}

const labels = () => [...host.querySelectorAll('.k-field__label')].map((el) => el.textContent)
const fieldOf = (label: string) => [...host.querySelectorAll('.k-field')].find((each) => each.querySelector('.k-field__label')?.textContent === label)!
const text = (label: string) => fieldOf(label).querySelector<HTMLInputElement>('input')!
const list = (label: string) => fieldOf(label).querySelector<HTMLButtonElement>('.k-select')!
const picked = (label: string) => list(label).textContent
/** Everything in the part that a person can press or type in. */
const controls = () => host.querySelectorAll('button, input').length
const more = () => host.querySelector<HTMLButtonElement>('button[aria-expanded]:not(.k-select):not([aria-haspopup])')!
const chips = (label: string) => [...fieldOf(label).querySelectorAll('.bf-chip > span')].map((each) => each.textContent)
/** Adds an axis from the list of the row's "Add". */
const addAxis = (word: string) => {
  click([...fieldOf(FOR_EACH).querySelectorAll('button')].find((each) => each.textContent === ADD)!)
  click([...document.querySelectorAll('[role="menuitem"]')].find((row) => row.querySelector('.k-menu__label')?.textContent === word)!)
}
/** Says these facts on a shape, as an agent or a file would. */
const lay = (id: ID, said: Record<string, string>) => act(() => useDoc.getState().updateNodes([id], () => ({ factory: { facts: said } })))
/** The definition file of the drawing as it stands. */
const file = () => {
  const written = writtenNow(doc(), map)
  if ('refused' in written) throw new Error('no file')
  return written
}

beforeEach(async () => {
  prepare()
  forgetMap()
  vi.mocked(loadMap).mockClear()
  useDoc.getState().setDocument(pottery())
  map = await loadMap()
})
afterEach(unmountAll)

describe('a shape that is no slot', () => {
  it('has no part beside the card, alone or with a slot, as on a drawing with no card: in both interfaces and both views', () => {
    for (const card of [true, false]) {
      useDoc.getState().setDocument(pottery(card))
      for (const factory of [true, false]) {
        for (const view of ['bar', 'dialog'] as const) {
          const has = (...ids: ID[]) => partsShown(selectionOf(ids, factory), doc(), view).includes(PART.needs)
          expect([has('stool'), has('stool', 'wheel'), has('zone'), has('wheel'), has('shelf')], `${card} ${factory} ${view}`).toEqual([false, false, false, true, true])
        }
      }
    }
  })

  it('has no part on any example, and a slot has it on each', () => {
    const seen = { slots: 0, others: 0, held: 0 }
    for (const { id } of SAMPLES) {
      const example = loadSample(id)
      if (example === null) throw new Error(`No example ${id}`)
      if (holdsCard(example)) seen.held++
      for (const node of Object.values(example.nodes)) {
        seen[isSlot(node) ? 'slots' : 'others']++
        for (const view of ['bar', 'dialog'] as const) {
          expect(partsShown({ nodes: [node], ids: [node.id], factory: true, together: false }, example, view).includes(PART.needs), `${id} ${node.id} ${view}`).toBe(isSlot(node))
        }
      }
    }
    expect([seen.slots, seen.others, seen.held].every((count) => count > 0)).toBe(true)
  })
})

describe('the row of what a slot is', () => {
  it('stands first on the plain Slot that says nothing, with nothing picked', async () => {
    await show('wheel')
    expect(labels()).toEqual([IT_IS, HOW_MANY])
    expect(picked(IT_IS)).toBe('Choose')
  })

  it('walks the shapes for the card once, however often the store changes and leaves them as they are', async () => {
    /** A walk asks the first shape of the drawing, which is not selected, whether it is the card. */
    const walks = () => vi.mocked(isCard).mock.calls.filter(([shape]) => shape.id === 'zone').length
    vi.mocked(isCard).mockClear()
    // The rows alone: the note under them asks the writer, which walks the shapes for the file.
    host = mount(<NeedsBody nodes={[doc().nodes.wheel]} />)
    await mapComes()
    expect(walks()).toBe(1)
    for (let change = 0; change < 200; change++) act(() => useDoc.setState({ doc: { ...doc(), name: `Pottery ${change}` } }))
    expect(doc().name).toBe('Pottery 199')
    expect(walks()).toBe(1)
    expect(labels()).toEqual([IT_IS, HOW_MANY])
  })

  it('a slot of a diagram inside a shape has no such row, with the card on the main diagram', async () => {
    const inside = createDocument('Inside')
    inside.nodes.lid = { ...createNode({ id: 'lid', layerId: inside.layers[0].id, label: 'Lid' }), concept: PLAIN_SLOT }
    const main = doc()
    useDoc.getState().setDocument({ ...main, nodes: { ...main.nodes, kiln: { ...main.nodes.kiln, explodesTo: 'within' } }, diagrams: { within: { id: 'within', name: 'Inside', ...contentOf(inside) } } })
    expect(useDoc.getState().enterDiagram('kiln')).toBe(true)
    await show('lid')
    expect(labels()).toEqual([HOW_MANY])
    click(more())
    expect(labels()).toEqual([HOW_MANY, NAME_IN_THE_FILE, FOR_EACH])
  })
})

describe('the list of what a slot is', () => {
  it('holds every entry of the map once under its name: by part in the order of a definition, from A to Z inside a part', async () => {
    await show('wheel')
    const parts: string[] = Object.values(MAP_PART)
    const letters = (name: string) => name.toLowerCase()
    const ruled = Object.values(map.is)
      .map((entry) => ({ name: entry.name, part: parts.indexOf(entry.part) }))
      .sort((a, b) => a.part - b.part || (letters(a.name) < letters(b.name) ? -1 : letters(a.name) > letters(b.name) ? 1 : 0))
      .map((entry) => entry.name)
    const shown = entries(list(IT_IS))
    expect(shown).toHaveLength(Object.keys(map.is).length)
    expect(shown).toEqual(ruled)
    expect(map.is[Object.keys(map.is)[0]].part).not.toBe(MAP_PART.station)
    expect(map.is[Object.keys(map.is).find((is) => map.is[is].name === shown[0])!].part).toBe(MAP_PART.station)
  })

  it('a pick says one fact to three slots in one undo step: the file writes each with no sentence of what it is, and one undo gives the drawing back', async () => {
    const before = doc()
    await show('wheel', 'kiln', 'bench')
    const steps = undoSteps()
    choose(list(IT_IS), 'Durable store')
    expect(undoSteps()).toBe(steps + 1)
    expect(['wheel', 'kiln', 'bench'].map((id) => facts(id))).toEqual([{ is: 'durable-store' }, { is: 'durable-store' }, { is: 'durable-store' }])
    const written = file()
    expect(written.text.match(/is: durable-store/g)).toHaveLength(4)
    for (const name of ['throwing-wheel', 'kiln', 'glaze-bench']) expect(written.text).toContain(`${name}:`)
    expect(written.leftOutAbout.filter((about) => about !== null && ['wheel', 'kiln', 'bench'].includes(about))).toEqual([])
    act(() => useDoc.getState().undo())
    expect(doc().nodes).toEqual(before.nodes)
  })

  it('after a pick the row keeps its place and the keyboard; selected anew the row stands behind the word', async () => {
    await show('wheel')
    const closed = list(IT_IS)
    act(() => closed.focus())
    choose(closed, 'Durable store')
    expect(labels()).toEqual([IT_IS, HOW_MANY])
    expect(list(IT_IS)).toBe(closed)
    expect(document.activeElement).toBe(closed)
    expect(picked(IT_IS)).toBe('Durable store')
    expect(host.querySelector(`[title="Durable store"]`)).not.toBeNull()
    // The next letter is heard by the closed list: it picks the next name that begins with it.
    const steps = undoSteps()
    key(closed, 'r')
    expect(map.is[facts('wheel')!.is].name).toMatch(/^r/i)
    expect(undoSteps()).toBe(steps + 1)
    expect(document.activeElement).toBe(list(IT_IS))
    await show('wheel')
    expect(labels()).toEqual([HOW_MANY])
    expect(more().textContent).toBe(MORE)
  })

  it('the cross takes the fact back in one undo step, and nothing is picked again', async () => {
    await show('wheel')
    choose(list(IT_IS), 'Durable store')
    const steps = undoSteps()
    click(host.querySelector(`button[aria-label="${REMOVE_IT_IS}"]`)!)
    expect(undoSteps()).toBe(steps + 1)
    expect(facts('wheel')).toBeUndefined()
    expect(labels()).toEqual([IT_IS, HOW_MANY])
    expect(picked(IT_IS)).toBe('Choose')
    expect(host.querySelector(`button[aria-label="${REMOVE_IT_IS}"]`)).toBeNull()
  })

  it('rests on a slot that has as many facts as a shape keeps and says none of what it is: a note says why and nothing is written', async () => {
    const full = Object.fromEntries(Array.from({ length: FACTORY_LIMITS.facts }, (_, at) => [`glaze-${at}`, 'ash']))
    lay('wheel', full)
    await show('wheel')
    const steps = undoSteps()
    expect(list(IT_IS).disabled).toBe(true)
    expect(host.textContent).toContain(noRoomToSay(1, FACTORY_LIMITS.facts))
    click(list(IT_IS))
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(0)
    expect(undoSteps()).toBe(steps)
    expect(facts('wheel')).toEqual(full)
  })

  it('a shape of the pack that stands for one thing has no such row, behind the word neither, until it says the fact', async () => {
    await show('merge')
    click(more())
    expect(labels()).not.toContain(IT_IS)
    lay('merge', { is: 'gate-merge' })
    expect(labels().slice(-3)).toEqual([IT_IS, NAME_IN_THE_FILE, FOR_EACH])
  })

  it('on a drawing with no card no slot has the row: the plain Slot neither, behind the word neither', async () => {
    useDoc.getState().setDocument(pottery(false))
    await show('wheel')
    expect(labels()).toEqual([HOW_MANY])
    click(more())
    expect(labels()).toEqual([HOW_MANY, NAME_IN_THE_FILE, FOR_EACH])
  })
})

describe('a slot that says what it is', () => {
  it('has the rows of a drawing with no card to the letter, and one control more: the closed word', async () => {
    useDoc.getState().setDocument(pottery(false))
    await show('shelf')
    const [rows, pressed] = [labels(), controls()]
    useDoc.getState().setDocument(pottery())
    await show('shelf')
    expect(rows).toEqual([HOW_MANY])
    expect(labels()).toEqual(rows)
    expect(controls()).toBe(pressed)
    expect(controls()).toBe(3)
    expect([more().textContent, more().getAttribute('aria-expanded')]).toEqual([MORE, 'false'])
    // The word stands under the last row and over the note of what the file leaves out.
    lay('shelf', { is: 'durable-store', 'needs.never-heard-of': 'x' })
    const left = host.querySelector('[data-left-out]')!
    expect(more().compareDocumentPosition(left) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(fieldOf(HOW_MANY).compareDocumentPosition(more()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('the word opens its rows in their order and closes them again; one slot alone has a name in the file', async () => {
    await show('shelf')
    click(more())
    expect([more().textContent, more().getAttribute('aria-expanded')]).toEqual([LESS, 'true'])
    expect(labels()).toEqual([HOW_MANY, IT_IS, NAME_IN_THE_FILE, FOR_EACH])
    expect(text(NAME_IN_THE_FILE).placeholder).toBe('drying-shelf')
    click(more())
    expect(labels()).toEqual([HOW_MANY])
    lay('wheel', { is: 'durable-store' })
    await show('shelf', 'wheel')
    click(more())
    expect(labels()).toEqual([HOW_MANY, IT_IS, FOR_EACH])
  })

  it('comes with its rows open where it says for each of which or its name in the file, and not for what it is alone', async () => {
    lay('shelf', { is: 'durable-store', per: '[region]' })
    await show('shelf')
    expect(more().getAttribute('aria-expanded')).toBe('true')
    expect(chips(FOR_EACH)).toEqual([FOR_EACH_ANSWERS.region])
    lay('shelf', { is: 'durable-store', key: 'bisque' })
    await show('shelf')
    expect(more().getAttribute('aria-expanded')).toBe('true')
    lay('shelf', { is: 'durable-store' })
    await show('shelf')
    expect(more().getAttribute('aria-expanded')).toBe('false')
  })

  it('each row writes its fact as the file reads it, the file says the picks with no sentence of its own, and an emptied row takes its fact off', async () => {
    lay('card', { 'scopes.environment.dev': '{}', 'scopes.lane.main': '{}' })
    await show('shelf')
    const sentences = file().leftOut
    click(more())
    enter(text(NAME_IN_THE_FILE), 'Bisque Shelf 2')
    addAxis(FOR_EACH_ANSWERS.environment)
    addAxis(FOR_EACH_ANSWERS.lane)
    expect(facts('shelf')).toEqual({ is: 'durable-store', key: 'bisque-shelf-2', per: '[environment, lane]' })
    expect(chips(FOR_EACH)).toEqual([FOR_EACH_ANSWERS.environment, FOR_EACH_ANSWERS.lane])
    expect(file().text).toContain('bisque-shelf-2:')
    expect(file().text).toContain('per: [environment, lane]')
    expect(file().leftOut).toEqual(sentences)
    // The rows stay open while their last fact goes.
    enter(text(NAME_IN_THE_FILE), '')
    click(host.querySelector(`button[aria-label="${removeWord(FOR_EACH_ANSWERS.lane)}"]`)!)
    click(host.querySelector(`button[aria-label="${removeWord(FOR_EACH_ANSWERS.environment)}"]`)!)
    expect(facts('shelf')).toEqual({ is: 'durable-store' })
    expect(labels()).toEqual([HOW_MANY, IT_IS, NAME_IN_THE_FILE, FOR_EACH])
  })
})

describe('what was written by hand or laid by an agent shows as written', () => {
  it('a word that the map does not name is one more entry of the list; one bare axis and axes between commas are said one by one; what is no list, and a name with capitals and blanks, show as text', async () => {
    lay('shelf', { is: 'kiln-of-ours', per: 'tenant', key: 'Bisque Shelf' })
    await show('shelf')
    expect(picked(IT_IS)).toBe('kiln-of-ours')
    expect(entries(list(IT_IS)).filter((name) => name === 'kiln-of-ours')).toHaveLength(1)
    expect(chips(FOR_EACH)).toEqual([FOR_EACH_ANSWERS.tenant])
    expect(text(NAME_IN_THE_FILE).value).toBe('Bisque Shelf')
    lay('shelf', { is: 'open-station', per: 'environment, region' })
    expect(picked(IT_IS)).toBe('open-station')
    expect(chips(FOR_EACH)).toEqual([FOR_EACH_ANSWERS.environment, FOR_EACH_ANSWERS.region])
    lay('shelf', { is: 'external-service', per: '{ a: b }' })
    expect(picked(IT_IS)).toBe('external-service')
    expect(text(FOR_EACH).value).toBe('{ a: b }')
  })

  it('to select such shapes, open the rows, close them and select another changes nothing: no undo step and the same drawing', async () => {
    lay('shelf', { is: 'kiln-of-ours', per: 'tenant, [', key: 'Bisque Shelf' })
    lay('wheel', { is: 'open-station', per: 'moon' })
    const [before, steps] = [doc(), undoSteps()]
    for (const id of ['shelf', 'wheel', 'kiln']) {
      await show(id)
      for (const field of host.querySelectorAll<HTMLElement>('input, button')) act(() => (field.focus(), field.blur()))
      click(more())
      click(more())
    }
    expect(undoSteps()).toBe(steps)
    expect(doc()).toBe(before)
  })
})
