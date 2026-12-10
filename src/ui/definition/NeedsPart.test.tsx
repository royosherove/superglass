// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CARD_SHAPE, loadMap } from '../../definition/map'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { MIXED_WORD } from '../factory/build/panel/fields'
import { choose, click, enter, entries, key, leave, mount, prepare, type, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { PART } from '../inspector/partNames'
import { PartBody } from '../inspector/PartBody'
import { partsShown } from '../inspector/shapeParts'
import type { PartSelection } from '../inspector/shapeParts'
import { ADD_MENU } from './NeedsPart'
import { forgetMap } from './useMap'
import { ADD, ADD_A_NEED, ANOTHER_NEED, DO_NOT_ADD, HOW_MANY, KEY_NAME, VALUE_NAME, WHO_DECIDES_MEANS, removeNeed } from './words'

/*
 * The fields of the part "What it needs" (./NeedsPart.tsx), mounted as a view mounts a part of what a shape has,
 * on the real document store and the map as it ships. The rule of what stands in which row is ./needs.test.ts's.
 */

vi.mock('../../definition/map', async (original) => {
  const real = await original<typeof import('../../definition/map')>()
  return { ...real, loadMap: vi.fn(real.loadMap) }
})

/** A merge gate and two durable stores, each a plain shape that says what it is and what its team is; a shape that says nothing; the card; and the pack's own shape of a merge gate, which says nothing yet. */
function drawing(): ArchDocument {
  const doc = createDocument('Slots')
  const layerId = doc.layers[0].id
  const slot = (id: string, is: string) => {
    doc.nodes[id] = { ...createNode({ id, layerId, label: id }), factory: { facts: { is, team: 'Platform' } } }
  }
  slot('gate', 'gate-merge')
  slot('store', 'durable-store')
  slot('second', 'durable-store')
  doc.nodes.plain = createNode({ id: 'plain', layerId, label: 'A box' })
  doc.nodes.card = { ...createNode({ id: 'card', layerId, label: 'Bike share' }), concept: CARD_SHAPE }
  doc.nodes.packed = { ...createNode({ id: 'packed', layerId, label: 'Merge gate' }), concept: 'abstract-gate-merge' }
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
/** The time of the map's one download. */
async function mapComes(): Promise<void> {
  await act(async () => {
    await vi.mocked(loadMap).mock.results.at(-1)?.value
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}
/** Draws the part for these shapes and lets the map come. */
async function show(...ids: ID[]): Promise<void> {
  host = mount(<Part ids={ids} />)
  await mapComes()
}

const labels = () => [...host.querySelectorAll('.k-field__label')].map((el) => el.textContent)
const fieldOf = (label: string) => {
  const found = [...host.querySelectorAll('.k-field')].find((each) => each.querySelector('.k-field__label')?.textContent === label)
  if (!found) throw new Error(`No row "${label}" among ${labels().join(', ')}`)
  return found
}
const text = (label: string) => fieldOf(label).querySelector<HTMLInputElement>('input')!
const list = (label: string) => fieldOf(label).querySelector<HTMLElement>('.k-select')!
const picked = (label: string) => list(label).textContent
const cross = (name: string) => host.querySelector<HTMLElement>(`button[aria-label="${removeNeed(name)}"]`)
const addButton = () => host.querySelector<HTMLButtonElement>(`[data-menu="${ADD_MENU}"]`)
/** The rows of the open list of "Add a need": each row's name and, beside it, how a value is stated. */
const listed = () => [...document.querySelectorAll('[role="menuitem"]')].map((row) => [row.querySelector('.k-menu__label')?.textContent, row.querySelector('.k-menu__note')?.textContent ?? ''])
const pickFromList = (name: string) => {
  click(addButton()!)
  click([...document.querySelectorAll('[role="menuitem"]')].find((row) => row.querySelector('.k-menu__label')?.textContent === name)!)
}
const byName = (name: string) => host.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!
const button = (words: string) => [...host.querySelectorAll('button')].find((each) => each.textContent === words)!

beforeEach(() => {
  prepare()
  forgetMap()
  vi.mocked(loadMap).mockClear()
  useDoc.getState().setDocument(drawing())
})
afterEach(unmountAll)

describe('the part "What it needs" is there for slots alone', () => {
  it('for a slot, and for several; not for a shape that says nothing, not for the card, not for a slot and a shape that is none together; in both interfaces', () => {
    for (const factory of [true, false]) {
      const has = (...ids: ID[]) => partsShown(selectionOf(ids, factory), doc()).includes(PART.needs)
      expect([has('gate'), has('store', 'second'), has('gate', 'store')], String(factory)).toEqual([true, true, true])
      expect([has('plain'), has('card'), has('store', 'plain')], String(factory)).toEqual([false, false, false])
    }
  })

  it('stands right under the explanation in the list of what a shape has', () => {
    expect(partsShown(selectionOf(['gate']), doc()).slice(0, 2)).toEqual([PART.explain, PART.needs])
    expect(partsShown(selectionOf(['gate'], false), doc()).slice(0, 2)).toEqual([PART.explain, PART.needs])
  })

  it('draws nothing for a shape that is no slot', async () => {
    await show('plain')
    expect(host.textContent).toBe('')
    expect(loadMap).not.toHaveBeenCalled()
  })
})

describe('the map', () => {
  it('is asked for when the part is first drawn, not before, and once for the page', async () => {
    expect(loadMap).not.toHaveBeenCalled()
    host = mount(<Part ids={['store']} />)
    mount(<Part ids={['gate']} />)
    expect(loadMap).toHaveBeenCalledTimes(1)
    await mapComes()
    mount(<Part ids={['second']} />)
    expect(loadMap).toHaveBeenCalledTimes(1)
  })

  it('until it has come the part shows what the slot says, under its keys, and no list; then the names, how a value is stated, the usual answer and the list', async () => {
    act(() => useDoc.getState().updateNodes(['gate'], () => ({ factory: { facts: { is: 'gate-merge', 'needs.mode': 'automated', 'needs.approver': 'a code owner' } } })))
    host = mount(<Part ids={['gate']} />)
    expect(labels()).toEqual(['mode', 'approver', HOW_MANY])
    expect([text('mode').value, text('approver').value, text('approver').placeholder]).toEqual(['automated', 'a code owner', ''])
    expect(addButton()).toBeNull()
    expect(picked(HOW_MANY)).toBe('Choose')
    await mapComes()
    expect(labels()).toEqual(['Who decides', 'Approver', HOW_MANY])
    expect([picked('Who decides'), text('Approver').placeholder, picked(HOW_MANY)]).toEqual(['A rule', 'a code owner or a group in the directory', 'One'])
    expect(addButton()?.textContent).toBe(ADD_A_NEED)
  })
})

describe('a need', () => {
  it('is added from the list, changed and taken off; the slot’s other facts stay, and each is one undo step', async () => {
    await show('store')
    expect(labels()).toEqual([HOW_MANY])
    pickFromList('Egress cost')
    // The row stands at once, the keyboard in its field, which says in grey how a value is stated; nothing is kept yet.
    expect(labels()).toEqual(['Egress cost', HOW_MANY])
    expect(document.activeElement).toBe(text('Egress cost'))
    expect(text('Egress cost').placeholder).toBe('none, or USD per GB')
    expect(facts('store')).toEqual({ is: 'durable-store', team: 'Platform' })
    const before = undoSteps()
    const keysBefore = Object.keys(doc().nodes.store)
    enter(text('Egress cost'), 'none')
    expect(facts('store')).toEqual({ is: 'durable-store', team: 'Platform', 'needs.egress-cost': 'none' })
    // The need is a fact among the shape's facts: the shape has no key that it had not before.
    expect(Object.keys(doc().nodes.store)).toEqual(keysBefore)
    expect(document.activeElement).toBe(text('Egress cost'))
    enter(text('Egress cost'), '0.01 USD per GB')
    expect(facts('store')).toEqual({ is: 'durable-store', team: 'Platform', 'needs.egress-cost': '0.01 USD per GB' })
    click(cross('Egress cost')!)
    expect(facts('store')).toEqual({ is: 'durable-store', team: 'Platform' })
    expect(labels()).toEqual([HOW_MANY])
    expect(undoSteps() - before).toBe(3)
  })

  it('that is picked and left with no value is given up; a row that is emptied takes its need off', async () => {
    await show('store')
    pickFromList('Retention')
    expect(cross('Retention')).toBeNull()
    leave(text('Retention'))
    expect(labels()).toEqual([HOW_MANY])
    expect(facts('store')).toEqual({ is: 'durable-store', team: 'Platform' })
    pickFromList('Retention')
    enter(text('Retention'), '30 days')
    enter(text('Retention'), '')
    expect(facts('store')).toEqual({ is: 'durable-store', team: 'Platform' })
  })

  it('the list of a merge gate: its own needs by name with how each is stated, then the shared ones that it does not list itself, last "Another need…"; a need that has its row is not in it', async () => {
    await show('gate')
    click(addButton()!)
    const rows = listed()
    expect(rows.slice(0, 5)).toEqual([
      ['When a person is asked', '[{ when: change-risk, at-least: medium }]'],
      ['Approver', 'a code owner or a group in the directory'],
      ['Approvers needed', 'a number of approvers; the author never counts'],
      ['Longest wait', 'hours or days before the wait escalates, then expires'],
      ['Audit trail', 'true or false'],
    ])
    expect(rows.slice(5, 8).map(([name]) => name)).toEqual(['Automatic rollback', 'Branching', 'Connection model'])
    expect(rows).toHaveLength(5 + 24 + 1)
    expect(rows.at(-1)).toEqual([ANOTHER_NEED, ''])
    key(document.activeElement!, 'Escape')
    pickFromList('Approver')
    enter(text('Approver'), 'a code owner')
    click(addButton()!)
    expect(listed().map(([name]) => name)).not.toContain('Approver')
  })

  it('whose key is typed by hand is kept in the file’s form and shown as written; one that the map names for the slot stands under its name; one that has a row already is refused', async () => {
    await show('store')
    pickFromList(ANOTHER_NEED)
    expect(document.activeElement).toBe(byName(KEY_NAME))
    expect(button(ADD).disabled).toBe(true)
    type(byName(KEY_NAME), 'Max object size')
    enter(byName(VALUE_NAME), '5 GB')
    expect(facts('store')).toEqual({ is: 'durable-store', team: 'Platform', 'needs.max-object-size': '5 GB' })
    expect(labels()).toEqual(['max-object-size', HOW_MANY])
    expect(text('max-object-size').placeholder).toBe('')
    // The row is gone, and the keyboard that was in it is on "Add a need".
    expect(document.activeElement).toBe(addButton())
    pickFromList(ANOTHER_NEED)
    type(byName(KEY_NAME), 'egress-cost')
    type(byName(VALUE_NAME), 'none')
    click(button(ADD))
    expect(labels()).toEqual(['max-object-size', 'Egress cost', HOW_MANY])
    pickFromList(ANOTHER_NEED)
    type(byName(KEY_NAME), 'Egress cost')
    type(byName(VALUE_NAME), 'some')
    expect([byName(KEY_NAME).getAttribute('aria-invalid'), button(ADD).disabled]).toEqual(['true', true])
    click(host.querySelector(`button[aria-label="${DO_NOT_ADD}"]`)!)
    expect(byName(KEY_NAME)).toBeNull()
    expect(facts('store')?.['needs.egress-cost']).toBe('none')
  })

  it('whose value is over 200 characters is kept as its first 200, as a fact is', async () => {
    await show('store')
    pickFromList('Egress cost')
    expect(text('Egress cost').maxLength).toBe(FACTORY_LIMITS.factValue)
    enter(text('Egress cost'), 'x'.repeat(250))
    expect(facts('store')?.['needs.egress-cost']).toBe('x'.repeat(FACTORY_LIMITS.factValue))
  })

  it('cannot be added to a slot that holds as many facts as a file keeps', async () => {
    const full = Object.fromEntries([['is', 'durable-store'], ...Array.from({ length: FACTORY_LIMITS.facts - 1 }, (_, at) => [`fact ${at}`, 'x'])])
    act(() => useDoc.getState().updateNodes(['store'], () => ({ factory: { facts: full } })))
    await show('store')
    expect(addButton()?.disabled).toBe(true)
    expect(list(HOW_MANY).hasAttribute('disabled')).toBe(true)
  })
})

describe('a shape of the pack that says nothing yet', () => {
  it('is its kind by its shape, and says what it is with the first thing said on it, in the same undo step; taking that back leaves it saying nothing', async () => {
    await show('packed')
    expect(labels()).toEqual(['Who decides', HOW_MANY])
    expect(facts('packed')).toBeUndefined()
    const before = undoSteps()
    choose(list('Who decides'), 'A rule')
    expect(facts('packed')).toEqual({ is: 'gate-merge', 'needs.mode': 'automated' })
    expect(undoSteps() - before).toBe(1)
    act(() => useDoc.getState().undo())
    expect(facts('packed')).toBeUndefined()
  })

  it('a shape that says what it is keeps what it says: nothing is written over it', async () => {
    act(() => useDoc.getState().updateNodes(['packed'], () => ({ factory: { facts: { is: 'gate-deploy' } } })))
    await show('packed')
    choose(list(HOW_MANY), 'Several side by side')
    expect(facts('packed')).toEqual({ is: 'gate-deploy', arity: 'set' })
  })
})

describe('how many', () => {
  it('shows the map’s usual answer for that kind of slot and keeps nothing; a pick is kept as the fact `arity`, and the other facts stay', async () => {
    await show('store')
    expect(picked(HOW_MANY)).toBe('One')
    expect(entries(list(HOW_MANY))).toEqual(['One', 'Fallbacks, tried in order', 'Several side by side', 'Split by share'])
    expect(facts('store')).toEqual({ is: 'durable-store', team: 'Platform' })
    choose(list(HOW_MANY), 'Several side by side')
    expect(facts('store')).toEqual({ is: 'durable-store', team: 'Platform', arity: 'set' })
    expect(picked(HOW_MANY)).toBe('Several side by side')
  })

  it('shows a word that is none of the four as written, as one more entry', async () => {
    act(() => useDoc.getState().updateNodes(['store'], () => ({ factory: { facts: { is: 'durable-store', arity: 'per-scope' } } })))
    await show('store')
    expect(picked(HOW_MANY)).toBe('per-scope')
    expect(entries(list(HOW_MANY)).at(-1)).toBe('per-scope')
  })
})

describe('a gate', () => {
  it('asks who decides in its first row, with what the answer means under it; a pick is kept as the fact `needs.mode`, and can be taken off', async () => {
    await show('gate')
    expect(labels()).toEqual(['Who decides', HOW_MANY])
    expect(fieldOf('Who decides').querySelector('.k-field__hint')?.textContent).toBe(WHO_DECIDES_MEANS)
    expect(picked('Who decides')).toBe('Choose')
    expect(entries(list('Who decides'))).toEqual(['A person', 'A person, on exception', 'A rule'])
    expect(cross('Who decides')).toBeNull()
    choose(list('Who decides'), 'A person')
    expect(facts('gate')).toEqual({ is: 'gate-merge', team: 'Platform', 'needs.mode': 'human-approves' })
    choose(list('Who decides'), 'A rule')
    expect(facts('gate')).toEqual({ is: 'gate-merge', team: 'Platform', 'needs.mode': 'automated' })
    click(cross('Who decides')!)
    expect(facts('gate')).toEqual({ is: 'gate-merge', team: 'Platform' })
  })

  it('with "A person, on exception" picked, the next row is "When a person is asked"; what is typed there is kept as the fact `needs.exception-rule`', async () => {
    await show('gate')
    choose(list('Who decides'), 'A person, on exception')
    expect(labels()).toEqual(['Who decides', 'When a person is asked', HOW_MANY])
    expect(text('When a person is asked').placeholder).toBe('[{ when: change-risk, at-least: medium }]')
    enter(text('When a person is asked'), '[{ when: change-size, above: 400 lines }]')
    expect(facts('gate')).toEqual({ is: 'gate-merge', team: 'Platform', 'needs.mode': 'human-on-exception', 'needs.exception-rule': '[{ when: change-size, above: 400 lines }]' })
    choose(list('Who decides'), 'A rule')
    expect(labels()).toEqual(['Who decides', 'When a person is asked', HOW_MANY])
  })

  it('a store has no such row', async () => {
    await show('store')
    expect(labels()).not.toContain('Who decides')
  })
})

describe('several slots', () => {
  it('read "Mixed" where their answers differ; what is typed or picked then is said to each of them', async () => {
    act(() => useDoc.getState().updateNodes(['store'], () => ({ factory: { facts: { is: 'durable-store', 'needs.egress-cost': 'none', arity: 'set' } } })))
    await show('store', 'second')
    expect([text('Egress cost').value, text('Egress cost').placeholder, picked(HOW_MANY)]).toEqual(['', MIXED_WORD, MIXED_WORD])
    // Left untouched, a field that reads "Mixed" changes nothing.
    act(() => text('Egress cost').focus())
    leave(text('Egress cost'))
    expect(facts('second')?.['needs.egress-cost']).toBeUndefined()
    enter(text('Egress cost'), '0.01 USD per GB')
    choose(list(HOW_MANY), 'Split by share')
    for (const id of ['store', 'second']) expect([facts(id)?.['needs.egress-cost'], facts(id)?.arity], id).toEqual(['0.01 USD per GB', 'split'])
  })
})
