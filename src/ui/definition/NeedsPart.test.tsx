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
import { ADD, ADD_A_NEED, ANOTHER_NEED, DO_NOT_ADD, HOW_MANY, KEY_NAME, MORE_NEEDS, NO, TIME_WORDS, VALUE_NAME, WHO_DECIDES_MEANS, YES, fullSays, removeNeed } from './words'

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
const listRow = (name: string) => [...document.querySelectorAll('[role="menuitem"]')].find((row) => row.querySelector('.k-menu__label')?.textContent === name)
/** Picks a need from the list of "Add a need": one of the slot's own, or one behind "More needs". */
const pickFromList = (name: string) => {
  click(addButton()!)
  if (!listRow(name)) click(listRow(MORE_NEEDS)!)
  click(listRow(name)!)
}
/** What is on the clipboard goes into the field as a paste does: the event alone, since nothing here has a clipboard. */
function paste(field: HTMLInputElement, pasted: string): void {
  act(() => {
    field.focus()
    field.select()
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => pasted } })
    field.dispatchEvent(event)
  })
}
/** A key that types a letter, as the field hears it: whether the field let it through. */
function typed(field: HTMLInputElement, letter: string): boolean {
  const event = new KeyboardEvent('keydown', { key: letter, bubbles: true, cancelable: true })
  act(() => {
    field.dispatchEvent(event)
  })
  return !event.defaultPrevented
}
/** The words that stand beside a count's field, and the one that is pressed. */
const beside = (label: string) => [...fieldOf(label).querySelectorAll<HTMLElement>('[role="radio"]')]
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
    expect(text('Egress cost').placeholder).toBe('such as 0.1 USD per GB, or none')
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
    pickFromList('Data residency')
    expect(cross('Data residency')).toBeNull()
    leave(text('Data residency'))
    expect(labels()).toEqual([HOW_MANY])
    expect(facts('store')).toEqual({ is: 'durable-store', team: 'Platform' })
    pickFromList('Data residency')
    enter(text('Data residency'), 'eu')
    enter(text('Data residency'), '')
    expect(facts('store')).toEqual({ is: 'durable-store', team: 'Platform' })
  })

  it('that is picked while the keyboard is in the field of another need gets its row, the keyboard in its field', async () => {
    await show('store')
    pickFromList('Egress cost')
    enter(text('Egress cost'), 'none')
    expect(document.activeElement).toBe(text('Egress cost'))
    pickFromList('Retention')
    expect(labels()).toEqual(['Egress cost', 'Retention', HOW_MANY])
    expect(document.activeElement).toBe(text('Retention'))
  })

  it('the list of a merge gate: its own needs by name with how each is stated, then "More needs", last "Type a need…"; "More needs" opens what the gate is made of and what any slot can be asked for, from A to Z; a need that has its row is not in it', async () => {
    await show('gate')
    click(addButton()!)
    const short = [
      ['When a person is asked', 'such as [{ when: change-risk, at-least: medium }] (a list of named conditions)'],
      ['Approver', 'a code owner or a group in the directory'],
      ['Approvers needed', 'a number of approvers; the author never counts'],
      ['Longest wait', 'such as 8 h: hours or days (d) before the wait escalates, then expires'],
      ['Audit trail', 'true or false'],
      [MORE_NEEDS, ''],
      [ANOTHER_NEED, ''],
    ]
    expect(listed()).toEqual(short)
    click(listRow(MORE_NEEDS)!)
    const more = listed().slice(short.length)
    expect(more.slice(0, 3).map(([name]) => name)).toEqual(['Actor attribution', 'Agent access', 'API contract'])
    // Each says beside its name how a value is stated, as the gate's own needs do.
    expect(more.filter(([, stated]) => stated === '')).toEqual([])
    const names = more.map(([name]) => name!.toLowerCase())
    expect(names).toEqual([...names].sort())
    expect(names).toEqual(expect.arrayContaining(['licence', 'review model', 'merge controls']))
    expect(names.filter((name) => short.some(([own]) => own.toLowerCase() === name))).toEqual([])
    click(listRow('Licence')!)
    expect(labels()).toEqual(['Who decides', 'Licence', HOW_MANY])
    expect(document.activeElement).toBe(list('Licence'))
    choose(list('Licence'), 'copyleft')
    expect(facts('gate')).toEqual({ is: 'gate-merge', team: 'Platform', 'needs.licence': 'copyleft' })
    click(addButton()!)
    click(listRow(MORE_NEEDS)!)
    expect(listed().map(([name]) => name)).not.toContain('Licence')
    click(listRow('Review model')!)
    expect(labels()).toEqual(['Who decides', 'Licence', 'Review model', HOW_MANY])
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

  it('typed by hand has the grey word "Name" in its first field, which a screen reader calls "Name of the need"', async () => {
    await show('store')
    pickFromList(ANOTHER_NEED)
    expect([byName('Name of the need')?.placeholder, KEY_NAME]).toEqual(['Name', 'Name of the need'])
  })

  it('typed by hand, with both fields filled, is added when the keyboard leaves its row, and the keyboard stays where it went; between its two fields, and with a field empty, nothing is added and the row stays', async () => {
    await show('store')
    pickFromList(ANOTHER_NEED)
    type(byName(KEY_NAME), 'Max object size')
    type(byName(VALUE_NAME), '5 GB')
    act(() => byName(KEY_NAME).focus())
    expect(facts('store')).toEqual({ is: 'durable-store', team: 'Platform' })
    act(() => list(HOW_MANY).focus())
    expect(facts('store')).toEqual({ is: 'durable-store', team: 'Platform', 'needs.max-object-size': '5 GB' })
    expect([byName(KEY_NAME), document.activeElement]).toEqual([null, list(HOW_MANY)])
    pickFromList(ANOTHER_NEED)
    type(byName(KEY_NAME), 'Object lock')
    act(() => list(HOW_MANY).focus())
    expect(byName(KEY_NAME)?.value).toBe('Object lock')
    expect(Object.keys(facts('store') ?? {})).toEqual(['is', 'team', 'needs.max-object-size'])
  })

  it('typed by hand is not added by a press on "Do not add this need", though both fields are filled: also where a pressed button leaves the keyboard nowhere', async () => {
    await show('store')
    pickFromList(ANOTHER_NEED)
    type(byName(KEY_NAME), 'Max object size')
    type(byName(VALUE_NAME), '5 GB')
    const doNot = host.querySelector(`button[aria-label="${DO_NOT_ADD}"]`)!
    act(() => {
      doNot.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    })
    leave(byName(VALUE_NAME))
    act(() => {
      doNot.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    })
    click(doNot)
    expect([byName(KEY_NAME), facts('store')]).toEqual([null, { is: 'durable-store', team: 'Platform' }])
  })

  it('whose value is over 200 characters is kept as its first 200, as a fact is', async () => {
    await show('store')
    pickFromList('Data residency')
    expect(text('Data residency').maxLength).toBe(FACTORY_LIMITS.factValue)
    enter(text('Data residency'), 'x'.repeat(250))
    expect(facts('store')?.['needs.data-residency']).toBe('x'.repeat(FACTORY_LIMITS.factValue))
  })

  it('cannot be added to a slot that holds as many facts as a file keeps', async () => {
    const full = Object.fromEntries([['is', 'durable-store'], ...Array.from({ length: FACTORY_LIMITS.facts - 1 }, (_, at) => [`fact ${at}`, 'x'])])
    act(() => useDoc.getState().updateNodes(['store'], () => ({ factory: { facts: full } })))
    await show('store')
    expect(addButton()?.disabled).toBe(true)
    expect(list(HOW_MANY).hasAttribute('disabled')).toBe(true)
  })

  it('under a greyed "Add a need" the part says why, for one shape and for several; where a need can be added it says nothing', async () => {
    const full = Object.fromEntries([['is', 'durable-store'], ...Array.from({ length: FACTORY_LIMITS.facts - 1 }, (_, at) => [`fact ${at}`, 'x'])])
    const says = () => host.querySelector('.bf-note')?.textContent
    await show('store')
    expect(says()).toBeUndefined()
    act(() => useDoc.getState().updateNodes(['store'], () => ({ factory: { facts: full } })))
    expect(says()).toBe(`This shape has no room for a need: a shape can have ${FACTORY_LIMITS.facts} facts. Remove one first.`)
    expect(says()).toBe(fullSays(1, FACTORY_LIMITS.facts))
    unmountAll()
    act(() => useDoc.getState().updateNodes(['second'], () => ({ factory: { facts: full } })))
    await show('store', 'second')
    expect(says()).toBe(`Each of these shapes has no room for a need: a shape can have ${FACTORY_LIMITS.facts} facts. Remove one first.`)
  })

  it('a shape of the pack that has not said what it is is full with one fact fewer: the first need would say what it is as well', async () => {
    const others = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, at) => [`fact ${at}`, 'x']))
    act(() => useDoc.getState().updateNodes(['packed'], () => ({ factory: { facts: others(FACTORY_LIMITS.facts - 1) } })))
    await show('packed')
    expect([addButton()?.disabled, list('Who decides').hasAttribute('disabled')]).toEqual([true, true])
    act(() => useDoc.getState().updateNodes(['packed'], () => ({ factory: { facts: others(FACTORY_LIMITS.facts - 2) } })))
    expect([addButton()?.disabled, list('Who decides').hasAttribute('disabled')]).toEqual([false, false])
    choose(list('Who decides'), 'A rule')
    expect(Object.keys(facts('packed') ?? {})).toHaveLength(FACTORY_LIMITS.facts)
    expect([facts('packed')?.is, facts('packed')?.['needs.mode']]).toEqual(['gate-merge', 'automated'])
  })
})

describe('a need is entered by its kind', () => {
  it('a flag is picked as "Yes" or "No" and kept as true or false; just picked from the list it has the keyboard and reads "Choose"', async () => {
    await show('gate')
    pickFromList('Audit trail')
    expect(document.activeElement).toBe(list('Audit trail'))
    expect(picked('Audit trail')).toBe('Choose')
    expect(entries(list('Audit trail'))).toEqual([YES, NO])
    expect(facts('gate')).toEqual({ is: 'gate-merge', team: 'Platform' })
    choose(list('Audit trail'), YES)
    expect(facts('gate')).toEqual({ is: 'gate-merge', team: 'Platform', 'needs.audit-trail': 'true' })
    expect(picked('Audit trail')).toBe(YES)
    choose(list('Audit trail'), NO)
    expect(facts('gate')?.['needs.audit-trail']).toBe('false')
    click(cross('Audit trail')!)
    expect(labels()).toEqual(['Who decides', HOW_MANY])
  })

  it('a flag or a word that was just picked from the list and is left with nothing picked is given up', async () => {
    await show('gate')
    pickFromList('Audit trail')
    leave(list('Audit trail'))
    expect(labels()).toEqual(['Who decides', HOW_MANY])
    expect(facts('gate')).toEqual({ is: 'gate-merge', team: 'Platform' })
  })

  it('a word is picked from the list that the map closes for it at that place, each word as a file writes it', async () => {
    await show('store')
    pickFromList('Backup isolation')
    expect(document.activeElement).toBe(list('Backup isolation'))
    expect(entries(list('Backup isolation'))).toEqual(['same-account', 'cross-account', 'cross-region', 'other-provider', 'offline'])
    choose(list('Backup isolation'), 'cross-region')
    expect(facts('store')).toEqual({ is: 'durable-store', team: 'Platform', 'needs.copy-isolation': 'cross-region' })
    expect(picked('Backup isolation')).toBe('cross-region')
  })

  it('a count is a field for a whole number, kept bare; empty, it says in grey how a value is stated; a word typed there is not taken', async () => {
    await show('gate')
    pickFromList('Approvers needed')
    const field = text('Approvers needed')
    expect(document.activeElement).toBe(field)
    expect([field.getAttribute('role'), field.placeholder]).toEqual(['spinbutton', 'a number of approvers; the author never counts'])
    enter(field, '2')
    expect(facts('gate')).toEqual({ is: 'gate-merge', team: 'Platform', 'needs.quorum': '2' })
    enter(field, 'two')
    expect([facts('gate')?.['needs.quorum'], field.value]).toEqual(['2', '2'])
    // Left empty with nothing typed, a count that was just picked is given up like any other need.
    click(cross('Approvers needed')!)
    pickFromList('Approvers needed')
    leave(text('Approvers needed'))
    expect(labels()).toEqual(['Who decides', HOW_MANY])
  })

  it('a count takes no comma and no point from the keys: it has no fraction', async () => {
    await show('gate')
    pickFromList('Approvers needed')
    expect([',', '.', '7'].map((letter) => typed(text('Approvers needed'), letter))).toEqual([false, false, true])
  })

  it.each([
    ['10,000', '10000'],
    ['1 000 000', '1000000'],
    ['12\u2009500', '12500'],
    ['42', '42'],
  ])('a pasted count %s is taken as its digits', async (pasted, kept) => {
    await show('gate')
    pickFromList('Approvers needed')
    paste(text('Approvers needed'), pasted)
    key(text('Approvers needed'), 'Enter')
    expect(facts('gate')?.['needs.quorum']).toBe(kept)
  })

  it.each(['10.5', '1,5', 'ten', '1,0000', '1234567890123456'])('a pasted %s is no count and is not taken: the field shows what stood', async (pasted) => {
    await show('gate')
    pickFromList('Approvers needed')
    enter(text('Approvers needed'), '7')
    paste(text('Approvers needed'), pasted)
    key(text('Approvers needed'), 'Enter')
    expect([facts('gate')?.['needs.quorum'], text('Approvers needed').value]).toEqual(['7', '7'])
  })

  it('a count that may be a word has the word beside its field: pressed, the word is kept and the field is empty; a number typed takes its place', async () => {
    act(() => useDoc.getState().updateNodes(['second'], () => ({ factory: { facts: { is: 'ci-build' } } })))
    await show('second')
    pickFromList('Concurrency')
    expect(beside('Concurrency').map((word) => [word.textContent, word.getAttribute('aria-checked')])).toEqual([['unlimited', 'false']])
    click(beside('Concurrency')[0])
    expect(facts('second')).toEqual({ is: 'ci-build', 'needs.concurrency': 'unlimited' })
    expect([beside('Concurrency')[0].getAttribute('aria-checked'), text('Concurrency').value]).toEqual(['true', ''])
    enter(text('Concurrency'), '4')
    expect(facts('second')).toEqual({ is: 'ci-build', 'needs.concurrency': '4' })
    expect(beside('Concurrency')[0].getAttribute('aria-checked')).toBe('false')
    // A count with no such word has none beside it.
    unmountAll()
    await show('gate')
    pickFromList('Approvers needed')
    expect(beside('Approvers needed')).toEqual([])
  })

  it('a value that is none of the list’s shows as written, as one more entry; a count that is no bare whole number shows as written in a text field; nothing is kept anew until a person picks or types', async () => {
    const written = { is: 'gate-merge', 'needs.audit-trail': 'yes', 'needs.quorum': '10,000' }
    act(() => useDoc.getState().updateNodes(['gate'], () => ({ factory: { facts: written } })))
    await show('gate')
    expect(picked('Audit trail')).toBe('yes')
    expect(entries(list('Audit trail'))).toEqual([YES, NO, 'yes'])
    expect([text('Approvers needed').value, text('Approvers needed').getAttribute('role')]).toEqual(['10,000', null])
    expect(facts('gate')).toEqual(written)
    // Typed over, the field is not replaced under the keyboard; once it is left, the count has its number field.
    enter(text('Approvers needed'), '3')
    expect([facts('gate')?.['needs.quorum'], text('Approvers needed').getAttribute('role'), document.activeElement]).toEqual(['3', null, text('Approvers needed')])
    leave(text('Approvers needed'))
    expect([text('Approvers needed').value, text('Approvers needed').getAttribute('role')]).toEqual(['3', 'spinbutton'])
  })

  it('an amount is a field for its number and, beside it, the list of its units: just picked it has the keyboard, says in grey how a value is stated, and the list reads the unit of the map’s example; a number typed is kept with that unit, a unit picked is kept with the number', async () => {
    await show('gate')
    pickFromList('Longest wait')
    const field = text('Longest wait')
    expect(document.activeElement).toBe(field)
    expect([field.value, field.placeholder, picked('Longest wait')]).toEqual(['', 'such as 8 h: hours or days (d) before the wait escalates, then expires', TIME_WORDS.h])
    expect(entries(list('Longest wait'))).toEqual(Object.values(TIME_WORDS))
    const before = undoSteps()
    enter(field, '30')
    expect([facts('gate')?.['needs.max-wait'], field.value, document.activeElement]).toEqual(['30 h', '30', field])
    choose(list('Longest wait'), TIME_WORDS.min)
    expect([facts('gate')?.['needs.max-wait'], text('Longest wait').value, picked('Longest wait')]).toEqual(['30 min', '30', TIME_WORDS.min])
    expect(undoSteps() - before).toBe(2)
    // Emptied, the field takes no need off and shows what stood: the cross does. Just picked and left with nothing said, the row is given up.
    enter(text('Longest wait'), '')
    expect([facts('gate')?.['needs.max-wait'], text('Longest wait').value]).toEqual(['30 min', '30'])
    click(cross('Longest wait')!)
    pickFromList('Longest wait')
    leave(text('Longest wait'))
    expect(labels()).toEqual(['Who decides', HOW_MANY])
  })

  it('an amount typed whole into the number’s field is kept as a file writes it, and the list follows; what is no amount of the need is not taken and the field shows what stood: by Enter and by leaving the field', async () => {
    act(() => useDoc.getState().updateNodes(['gate'], () => ({ factory: { facts: { is: 'gate-merge', 'needs.max-wait': '30 h' } } })))
    await show('gate')
    const field = text('Longest wait')
    const shown = () => [facts('gate')?.['needs.max-wait'], field.value, picked('Longest wait')]
    enter(field, '45 min')
    expect(shown()).toEqual(['45 min', '45', TIME_WORDS.min])
    enter(field, '0.5 h')
    expect(shown()).toEqual(['0.5 h', '0.5', TIME_WORDS.h])
    type(field, '8 hours')
    leave(field)
    expect(shown()).toEqual(['8 h', '8', TIME_WORDS.h])
    // Beside "hours", 30 min is thirty minutes, never 30 h.
    type(field, '30 min')
    leave(field)
    expect(shown()).toEqual(['30 min', '30', TIME_WORDS.min])
    for (const refused of ['1,000', 'half an hour', '30 GB', '1e3']) {
      enter(field, refused)
      expect(shown(), refused).toEqual(['30 min', '30', TIME_WORDS.min])
      type(field, refused)
      leave(field)
      expect(shown(), refused).toEqual(['30 min', '30', TIME_WORDS.min])
    }
  })

  it('a unit picked while no number is said says nothing: the row stays and keeps the unit for the number that comes', async () => {
    await show('gate')
    pickFromList('Longest wait')
    const before = undoSteps()
    choose(list('Longest wait'), TIME_WORDS.d)
    expect([facts('gate')?.['needs.max-wait'], labels(), picked('Longest wait'), undoSteps() - before]).toEqual([undefined, ['Who decides', 'Longest wait', HOW_MANY], TIME_WORDS.d, 0])
    enter(text('Longest wait'), '3')
    expect(facts('gate')?.['needs.max-wait']).toBe('3 d')
  })

  it('an amount that takes one unit alone has no list: the unit stands in words after the number; a word that may stand in the number’s place stands beside: pressed, the word is kept and the field is empty; a number typed takes its place', async () => {
    await show('store')
    pickFromList('Egress cost')
    const field = text('Egress cost')
    expect(fieldOf('Egress cost').querySelector('.k-select')).toBeNull()
    expect(document.getElementById(field.getAttribute('aria-describedby') ?? '')?.textContent).toBe('USD per GB')
    expect(beside('Egress cost').map((word) => [word.textContent, word.getAttribute('aria-checked')])).toEqual([['none', 'false']])
    enter(field, '0.1')
    expect(facts('store')?.['needs.egress-cost']).toBe('0.1 USD per GB')
    click(beside('Egress cost')[0])
    expect([facts('store')?.['needs.egress-cost'], beside('Egress cost')[0].getAttribute('aria-checked'), text('Egress cost').value]).toEqual(['none', 'true', ''])
    enter(text('Egress cost'), '2')
    expect([facts('store')?.['needs.egress-cost'], beside('Egress cost')[0].getAttribute('aria-checked')]).toEqual(['2 USD per GB', 'false'])
  })

  it('an amount that a slot says, however it is spelled, shows as its number and its unit and nothing is kept anew; what is no amount shows as written in a text field, until an amount is typed there and the field is left', async () => {
    act(() => useDoc.getState().updateNodes(['gate'], () => ({ factory: { facts: { is: 'gate-merge', 'needs.max-wait': '8 hours' } } })))
    const before = undoSteps()
    await show('gate')
    expect([text('Longest wait').value, picked('Longest wait'), facts('gate')?.['needs.max-wait'], undoSteps() - before]).toEqual(['8', TIME_WORDS.h, '8 hours', 0])
    unmountAll()
    act(() => useDoc.getState().updateNodes(['gate'], () => ({ factory: { facts: { is: 'gate-merge', 'needs.max-wait': 'half an hour' } } })))
    await show('gate')
    expect([text('Longest wait').value, fieldOf('Longest wait').querySelector('.k-select')]).toEqual(['half an hour', null])
    enter(text('Longest wait'), '30 min')
    expect([facts('gate')?.['needs.max-wait'], fieldOf('Longest wait').querySelector('.k-select'), document.activeElement]).toEqual(['30 min', null, text('Longest wait')])
    leave(text('Longest wait'))
    expect([text('Longest wait').value, picked('Longest wait')]).toEqual(['30', TIME_WORDS.min])
  })

  it('several slots whose amounts differ read "Mixed" in the number’s field: left untouched nothing is said; a unit picked keeps each slot’s own number, a number typed is said to each with the unit of the list, each in one undo step', async () => {
    act(() => useDoc.getState().updateNodes(['gate'], () => ({ factory: { facts: { is: 'gate-merge', 'needs.max-wait': '8 h' } } })))
    act(() => useDoc.getState().updateNodes(['second'], () => ({ factory: { facts: { is: 'gate-merge', 'needs.max-wait': '30 h' } } })))
    await show('gate', 'second')
    const waits = () => ['gate', 'second'].map((id) => facts(id)?.['needs.max-wait'])
    expect([text('Longest wait').value, text('Longest wait').placeholder, picked('Longest wait')]).toEqual(['', MIXED_WORD, TIME_WORDS.h])
    act(() => text('Longest wait').focus())
    leave(text('Longest wait'))
    expect(waits()).toEqual(['8 h', '30 h'])
    const before = undoSteps()
    choose(list('Longest wait'), TIME_WORDS.d)
    expect([waits(), undoSteps() - before]).toEqual([['8 d', '30 d'], 1])
    enter(text('Longest wait'), '5')
    expect([waits(), undoSteps() - before]).toEqual([['5 d', '5 d'], 2])
  })

  it('a list, a text and a gate’s conditions are typed as text, as is a word for which the map closes no list', async () => {
    act(() => useDoc.getState().updateNodes(['gate'], () => ({ factory: { facts: { is: 'gate-merge', 'needs.approver': 'a code owner', 'needs.exception-rule': '[{ when: change-risk, at-least: medium }]' } } })))
    act(() => useDoc.getState().updateNodes(['store'], () => ({ factory: { facts: { is: 'durable-store', 'needs.api-compat': '[s3]' } } })))
    act(() => useDoc.getState().updateNodes(['second'], () => ({ factory: { facts: { is: 'work-tracking', 'needs.exit-path': 'json' } } })))
    for (const [id, names] of [
      ['gate', ['Approver', 'When a person is asked']],
      ['store', ['API contract']],
      ['second', ['Exit path']],
    ] as const) {
      unmountAll()
      await show(id)
      for (const name of names) expect([name, fieldOf(name).querySelector('.k-select'), text(name).getAttribute('role'), text(name).maxLength]).toEqual([name, null, null, FACTORY_LIMITS.factValue])
    }
  })

  it('several slots that differ read "Mixed" in a flag’s list and in a count’s field; a pick or a number is said to each', async () => {
    act(() => useDoc.getState().updateNodes(['gate'], () => ({ factory: { facts: { is: 'gate-merge', 'needs.audit-trail': 'true', 'needs.quorum': '2' } } })))
    act(() => useDoc.getState().updateNodes(['second'], () => ({ factory: { facts: { is: 'gate-merge', 'needs.audit-trail': 'false', 'needs.quorum': '3' } } })))
    await show('gate', 'second')
    expect([picked('Audit trail'), text('Approvers needed').value, text('Approvers needed').placeholder]).toEqual([MIXED_WORD, '', MIXED_WORD])
    choose(list('Audit trail'), NO)
    enter(text('Approvers needed'), '4')
    for (const id of ['gate', 'second']) expect([facts(id)?.['needs.audit-trail'], facts(id)?.['needs.quorum']], id).toEqual(['false', '4'])
  })

  it('no text field of a value puts a capital on a first letter or checks the spelling', async () => {
    await show('store')
    pickFromList('Egress cost')
    expect([text('Egress cost').getAttribute('autocapitalize'), text('Egress cost').getAttribute('spellcheck')]).toEqual(['off', 'false'])
    enter(text('Egress cost'), 'none')
    pickFromList(ANOTHER_NEED)
    for (const field of [byName(KEY_NAME), byName(VALUE_NAME)]) expect([field.getAttribute('autocapitalize'), field.getAttribute('spellcheck')]).toEqual(['off', 'false'])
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
    expect(text('When a person is asked').placeholder).toBe('such as [{ when: change-risk, at-least: medium }] (a list of named conditions)')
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
  it('a gate and a store together have no row for who decides, though the gate says it; what the gate says stays', async () => {
    act(() => useDoc.getState().updateNodes(['gate'], () => ({ factory: { facts: { is: 'gate-merge', 'needs.mode': 'automated' } } })))
    await show('gate', 'store')
    expect(labels()).toEqual([HOW_MANY])
    click(addButton()!)
    expect(listed().map(([name]) => name)).toEqual([MORE_NEEDS, ANOTHER_NEED])
    expect(facts('gate')).toEqual({ is: 'gate-merge', 'needs.mode': 'automated' })
  })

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
