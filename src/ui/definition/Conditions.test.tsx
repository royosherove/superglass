// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadMap } from '../../definition/map'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { setFact } from '../factory/build/panel/shapeRows'
import { choose, click, enter, entries, leave, mount, prepare, undoSteps, unmountAll } from '../factory/build/panel/testkit'
import { PART } from '../inspector/partNames'
import { PartBody } from '../inspector/PartBody'
import { CONDITIONS_MENU } from './Conditions'
import { AS_WRITTEN } from './conditionWords'
import { forgetMap } from './useMap'
import { ADD, ADD_A_CONDITION, HOW_MANY, NOT_A_LIST, REMOVE_CONDITION, fullSays, removeWord, tooLongSays } from './words'

/*
 * The conditions of a gate under "When a person is asked", a row each (./Conditions.tsx), mounted as a view
 * mounts the part "What it needs", on the real document store and the map as it ships. The gates are those of
 * a made-up paper mill. The rule of the rows is ./gateConditions.test.ts's.
 */

vi.mock('../../definition/map', async (original) => {
  const real = await original<typeof import('../../definition/map')>()
  return { ...real, loadMap: vi.fn(real.loadMap) }
})

vi.mock('../factory/build/panel/shapeRows', async (original) => {
  const real = await original<typeof import('../factory/build/panel/shapeRows')>()
  return { ...real, setFact: vi.fn(real.setFact) }
})

const RULE = 'needs.exception-rule'
const ASKED = 'When a person is asked'
const ON_EXCEPTION = { 'needs.mode': 'human-on-exception' }

/** A gate of each kind whose rule is a list of conditions, each with a person asked on exception; and a store. */
function drawing(): ArchDocument {
  const doc = createDocument('Paper mill')
  const layerId = doc.layers[0].id
  const slot = (id: string, facts: Record<string, string>) => {
    doc.nodes[id] = { ...createNode({ id, layerId, label: id }), factory: { facts } }
  }
  for (const id of ['spec', 'merge', 'deploy', 'production-action', 'binding-change']) slot(id, { is: `gate-${id}`, ...ON_EXCEPTION })
  slot('ruled', { is: 'gate-merge', 'needs.mode': 'automated' })
  slot('store', { is: 'durable-store' })
  return doc
}

const doc = (): ArchDocument => useDoc.getState().doc
/** The facts of a gate's rule, in the order said. */
const rule = (id: ID) => Object.entries(doc().nodes[id].factory?.facts ?? {}).filter(([fact]) => fact.startsWith(RULE))

function Part({ ids }: { ids: ID[] }) {
  useDoc((s) => s.doc)
  return <PartBody part={PART.needs} selection={{ nodes: ids.map((id) => doc().nodes[id]), ids, factory: true, together: false }} />
}

let host: HTMLElement
async function show(...ids: ID[]): Promise<void> {
  host = mount(<Part ids={ids} />)
  await act(async () => {
    await vi.mocked(loadMap).mock.results.at(-1)?.value
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}
const lay = (id: ID, facts: Record<string, string>) => act(() => useDoc.getState().updateNodes([id], (node) => ({ factory: { facts: { ...node.factory?.facts, ...facts } } })))

const labels = () => [...host.querySelectorAll('.k-field__label')].map((el) => el.textContent)
const rows = () => [...host.querySelectorAll<HTMLElement>('[data-condition]')]
/** What each row says: its words, and what its value shows. */
const said = () => rows().map((row) => [row.querySelector('[data-condition-says]')?.textContent ?? '', row.querySelector('input')?.value ?? row.querySelector('.k-select')?.textContent ?? ''])
const field = (at: number) => rows()[at].querySelector<HTMLInputElement>('input')!
const crosses = () => [...host.querySelectorAll<HTMLButtonElement>(`button[aria-label="${REMOVE_CONDITION}"]`)]
const adds = () => host.querySelector<HTMLButtonElement>(`[data-menu="${CONDITIONS_MENU}"]`)!
const listed = () => [...document.querySelectorAll('[role="menuitem"]')].map((row) => [row.querySelector('.k-menu__label')?.textContent, row.querySelector('.k-menu__note')?.textContent ?? ''])
const add = (words: string) => {
  click(adds())
  click([...document.querySelectorAll('[role="menuitem"]')].find((row) => row.querySelector('.k-menu__label')?.textContent === words)!)
}
/** What is said under the rows of the conditions. */
const notes = () => [...([...host.querySelectorAll('.k-field')].find((each) => each.querySelector('.k-field__label')?.textContent === ASKED)?.querySelectorAll('.bf-note') ?? [])].map((note) => note.textContent)
/** Does it, and says how many undo steps it made. */
const steps = (act: () => void): number => {
  const before = undoSteps()
  act()
  return undoSteps() - before
}

beforeEach(() => {
  prepare()
  forgetMap()
  vi.mocked(loadMap).mockClear()
  useDoc.getState().setDocument(drawing())
})
afterEach(unmountAll)

describe('the rows under "When a person is asked"', () => {
  it('one change of a row is said a fact once to all the selected gates: three calls of the store for 400 gates, every gate with the facts of one alone, and one Undo for all', async () => {
    const three = ['{ when: change-risk, at-least: medium }', '{ when: widens-agent-rights }', '{ when: other, about: "the felt" }']
    const ids = Array.from({ length: 400 }, (_, at) => `reel-${at}`)
    const mill = createDocument('Paper mill')
    for (const id of ids) mill.nodes[id] = { ...createNode({ id, layerId: mill.layers[0].id, label: id }), factory: { facts: { is: 'gate-merge', ...ON_EXCEPTION, ...Object.fromEntries(three.map((text, at) => [`${RULE}.${at + 1}`, text])) } } }
    act(() => useDoc.getState().setDocument(mill))
    await show(...ids)
    const rules = () => ids.map((id) => JSON.stringify(rule(id)))
    const before = rules()
    vi.mocked(setFact).mockClear()
    expect(steps(() => click(crosses()[0]))).toBe(1)
    expect(vi.mocked(setFact).mock.calls.map(([to, fact]) => [to.length, fact])).toEqual([[400, `${RULE}.3`], [400, `${RULE}.1`], [400, `${RULE}.2`]])
    expect([...new Set(rules())]).toEqual([JSON.stringify([[`${RULE}.1`, three[1]], [`${RULE}.2`, three[2]]])])
    act(() => useDoc.getState().undo())
    expect(rules()).toEqual(before)
  })

  it('a gate that says its conditions in one fact draws a row each; the first change says a fact each and takes the one fact off, in one undo step, and Undo gives it back to the letter', async () => {
    const one = '[{ when: change-risk, at-least: medium }, {when: widens-agent-rights}]'
    lay('merge', { [RULE]: one })
    await show('merge')
    expect(labels()).toEqual(['Who decides', ASKED, HOW_MANY])
    expect(said()).toEqual([['The risk of the change is at least', 'medium'], ['Agents get wider rights', '']])
    expect(entries(rows()[0].querySelector('.k-select')!)).toEqual(['low', 'medium', 'high'])
    expect(steps(() => choose(rows()[0].querySelector('.k-select')!, 'high'))).toBe(1)
    expect(rule('merge')).toEqual([[`${RULE}.1`, '{ when: change-risk, at-least: high }'], [`${RULE}.2`, '{ when: widens-agent-rights }']])
    act(() => useDoc.getState().undo())
    expect(rule('merge')).toEqual([[RULE, one]])
    expect(said()).toEqual([['The risk of the change is at least', 'medium'], ['Agents get wider rights', '']])
  })

  it('"Add a condition" lists what the form reads at the gate, each by its words and with no note; a condition without a value is a fact at once and leaves the list', async () => {
    await show('merge')
    expect(said()).toEqual([])
    click(adds())
    expect(listed()).toEqual([['The risk of the change is at least', ''], ['The change touches', ''], ['The change is larger than', ''], ['The service is of tier', ''], ['Agents get wider rights', ''], ['Another reason', '']])
    click(adds())
    expect(steps(() => add('Agents get wider rights'))).toBe(1)
    expect(rule('merge')).toEqual([[`${RULE}.1`, '{ when: widens-agent-rights }']])
    expect(document.activeElement).toBe(crosses()[0])
    click(adds())
    expect(listed().map(([words]) => words)).toEqual(['The risk of the change is at least', 'The change touches', 'The change is larger than', 'The service is of tier', 'Another reason'])
  })

  it('a condition that takes a value is a row without a fact until the value is handed over, with the keyboard in its value: lines at a merge gate', async () => {
    await show('merge')
    expect(steps(() => add('The change is larger than'))).toBe(0)
    expect([said(), rule('merge')]).toEqual([[['The change is larger than', '']], []])
    expect(document.activeElement).toBe(field(0))
    expect(rows()[0].textContent).toContain('lines')
    expect(steps(() => enter(field(0), 'many'))).toBe(0)
    expect(steps(() => enter(field(0), '400'))).toBe(1)
    expect(rule('merge')).toEqual([[`${RULE}.1`, '{ when: change-size, above: 400 lines }']])
    expect(steps(() => click(crosses()[0]))).toBe(1)
    expect([rule('merge'), said()]).toEqual([[], []])
    expect(document.activeElement).toBe(adds())
  })

  it('a level that was just added is picked from its list, and the row stays while the list is open; a row that was added and is left with no value goes, and no fact is said', async () => {
    await show('merge')
    add('The risk of the change is at least')
    const level = () => rows()[0].querySelector<HTMLElement>('.k-select')!
    expect(steps(() => choose(level(), 'high'))).toBe(1)
    expect([rule('merge'), said()]).toEqual([[[`${RULE}.1`, '{ when: change-risk, at-least: high }']], [['The risk of the change is at least', 'high']]])
    add('Another reason')
    expect(rows()).toHaveLength(2)
    expect(steps(() => leave(field(1)))).toBe(0)
    expect([rows().length, rule('merge').length]).toEqual([1, 1])
    add('Another reason')
    expect(steps(() => click(crosses()[1]))).toBe(0)
    expect([rows().length, rule('merge').length]).toEqual([1, 1])
  })

  it('a count is a whole number, an amount of data a number with its unit, a sentence and a list are typed; a list that reads as none is not taken and that is said under its row', async () => {
    await show('production-action')
    add('The same act was tried more often than')
    enter(field(0), '3')
    expect(rule('production-action')).toEqual([[`${RULE}.1`, '{ when: attempts, above: 3 }']])
    unmountAll()

    await show('binding-change')
    add('More data must be copied than')
    expect(entries(rows()[0].querySelector('.k-select')!)).toEqual(['MB', 'GB', 'TB'])
    enter(field(0), '1.5')
    expect(steps(() => choose(rows()[0].querySelector('.k-select')!, 'TB'))).toBe(1)
    expect(rule('binding-change')).toEqual([[`${RULE}.1`, '{ when: data-size, above: 1.5 TB }']])
    add('Another reason')
    enter(field(1), 'The felt was changed on a night shift')
    add('The slot keeps data of the kind')
    enter(field(2), '[[ledgers]]')
    expect([rule('binding-change').length, notes()]).toEqual([2, [NOT_A_LIST]])
    add('The slot keeps data of the kind')
    enter(field(2), 'ledgers, recipes')
    expect(rule('binding-change')).toEqual([
      [`${RULE}.1`, '{ when: data-size, above: 1.5 TB }'],
      [`${RULE}.2`, '{ when: other, about: "The felt was changed on a night shift" }'],
      [`${RULE}.3`, '{ when: holds, any-of: [ledgers, recipes] }'],
    ])
    expect(notes()).toEqual([])
    expect(said()).toEqual([['More data must be copied than', '1.5'], ['Another reason', 'The felt was changed on a night shift'], ['The slot keeps data of the kind', '[ledgers, recipes]']])
  })

  it('a list of names and the kinds of a move are said word by word: a name is typed, a move is picked from the form’s words; the cross of the last word takes the condition off', async () => {
    const chips = (at: number) => [...rows()[at].querySelectorAll('.bf-chip > span')].map((each) => each.textContent)
    const addWord = (at: number) => [...rows()[at].querySelectorAll('button')].find((each) => each.textContent === ADD)!
    const chipCross = (at: number, word: string) => rows()[at].querySelector<HTMLButtonElement>(`button[aria-label="${removeWord(word)}"]`)!
    await show('merge')
    expect(steps(() => add('The change touches'))).toBe(0)
    expect(document.activeElement).toBe(field(0))
    expect(steps(() => enter(field(0), 'pulper, wet end'))).toBe(1)
    expect([rule('merge'), chips(0)]).toEqual([[[`${RULE}.1`, '{ when: touches, areas: [pulper, "wet end"] }']], ['pulper', 'wet end']])
    enter(field(0), '[[dryer]]')
    expect([rule('merge').length, notes()]).toEqual([1, [NOT_A_LIST]])
    expect(steps(() => click(chipCross(0, 'pulper')))).toBe(1)
    expect(rule('merge')).toEqual([[`${RULE}.1`, '{ when: touches, areas: ["wet end"] }']])
    expect(steps(() => click(chipCross(0, 'wet end')))).toBe(1)
    expect([rule('merge'), rows().length]).toEqual([[], 0])
    unmountAll()

    await show('binding-change')
    add('The move is one of')
    click(addWord(0))
    expect(listed().map(([word]) => word)).toEqual(['replace', 'reorder', 'add-form', 'remove-form', 'shift-share', 're-pin', 'reconcile', 're-verify', 'change-mode', 'roll-back', 'retire'])
    click([...document.querySelectorAll('[role="menuitem"]')].find((row) => row.textContent === 'retire')!)
    click(addWord(0))
    click([...document.querySelectorAll('[role="menuitem"]')].find((row) => row.textContent === 'replace')!)
    expect([rule('binding-change'), chips(0)]).toEqual([[[`${RULE}.1`, '{ when: move-is, any-of: [retire, replace] }']], ['retire', 'replace']])
  })

  it('a condition that the form does not read at the gate is a row as written under the words that name it, and a change of another row keeps it to the letter', async () => {
    lay('merge', { [`${RULE}.1`]: '{when: attempts,  above: 3}', [`${RULE}.2`]: '{ when: change-risk, at-least: low }' })
    await show('merge')
    expect(rows()[0].querySelector<HTMLInputElement>(`input[aria-label="${AS_WRITTEN}"]`)?.value).toBe('{when: attempts,  above: 3}')
    expect(said()).toEqual([[AS_WRITTEN, '{when: attempts,  above: 3}'], ['The risk of the change is at least', 'low']])
    choose(rows()[1].querySelector('.k-select')!, 'high')
    expect(rule('merge')).toEqual([[`${RULE}.1`, '{when: attempts,  above: 3}'], [`${RULE}.2`, '{ when: change-risk, at-least: high }']])
  })

  it('after a cross the keyboard stands on the cross that took its place, else on "Add a condition"; the others are numbered anew in one undo step', async () => {
    lay('merge', { [`${RULE}.1`]: '{ when: change-risk, at-least: low }', [`${RULE}.2`]: '{ when: widens-agent-rights }', [`${RULE}.3`]: '{ when: other, about: kept }' })
    await show('merge')
    expect(steps(() => click(crosses()[0]))).toBe(1)
    expect(rule('merge')).toEqual([[`${RULE}.1`, '{ when: widens-agent-rights }'], [`${RULE}.2`, '{ when: other, about: kept }']])
    expect(document.activeElement).toBe(crosses()[0])
    click(crosses()[1])
    expect(document.activeElement).toBe(adds())
    expect(rule('merge')).toEqual([[`${RULE}.1`, '{ when: widens-agent-rights }']])
  })

  it('a gate with no room for one fact more greys "Add a condition" and says why; a sentence that would make its fact longer than a value holds is not taken, and that is said', async () => {
    await show('merge')
    add('Another reason')
    const room = FACTORY_LIMITS.factValue - '{ when: other, about: "" }'.length
    expect(steps(() => enter(field(0), `a ${'r'.repeat(room - 1)}`))).toBe(0)
    expect([rule('merge'), notes()]).toEqual([[], [tooLongSays(FACTORY_LIMITS.factValue, FACTORY_LIMITS.factValue + 1)]])
    unmountAll()
    lay('deploy', Object.fromEntries(Array.from({ length: FACTORY_LIMITS.facts - 2 }, (_, at) => [`note-${at}`, 'kept'])))
    await show('deploy')
    expect([adds().disabled, notes()]).toEqual([true, [fullSays(1, FACTORY_LIMITS.facts)]])
  })
})

describe('where the conditions are no rows the part is as it was', () => {
  it('a gate at which a rule decides, a store, and a gate beside a store have no row of a condition and no "Add a condition"', async () => {
    for (const [ids, names] of [
      [['ruled'], ['Who decides', HOW_MANY]],
      [['store'], [HOW_MANY]],
      [['merge', 'store'], [HOW_MANY]],
    ] as const) {
      await show(...ids)
      expect([labels(), rows().length, host.querySelector(`[data-menu="${CONDITIONS_MENU}"]`), host.textContent?.includes(ADD_A_CONDITION)], ids.join()).toEqual([names, 0, null, false])
      unmountAll()
    }
  })

  it('one fact that reads as no list of conditions is the text field of before, with the cross of its need', async () => {
    lay('merge', { [RULE]: 'tier 1' })
    await show('merge')
    expect([rows().length, host.querySelector(`[data-menu="${CONDITIONS_MENU}"]`)]).toEqual([0, null])
    const asked = [...host.querySelectorAll('.k-field')].find((each) => each.querySelector('.k-field__label')?.textContent === ASKED)!
    expect([asked.querySelector('input')?.value, asked.querySelector('button')?.getAttribute('aria-label')]).toEqual(['tier 1', `Remove the need ${ASKED}`])
  })
})
