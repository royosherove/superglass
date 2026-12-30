import { describe, expect, it } from 'vitest'
import { applyOps, createFromOps } from './ops'
import { MOST_RULES_COMPARED, NEXT_IDS, NEXT_ROWS, nextOfCheck, nextSaid, readNext } from './next'
import type { Door, NextFacts } from './next'

/** Which next step a batch and a check offer, and in which words. */

type Raw = Record<string, unknown>
const step = (id: string, label: string, more: Raw = {}): Raw => ({ op: 'addShape', id, concept: 'service', label, ...more })
const SHOP: Raw[] = [step('oven', 'Oven'), step('till', 'Till')]
const INSIDE: Raw = { op: 'createSubDiagram', shape: 'oven', name: 'Inside the oven' }
const TRAY: Raw = step('tray', 'Tray', { diagram: 'Inside the oven' })
const rule = (diagram: string | undefined, fill = 'teal'): Raw => ({ op: 'updateWhere', shapes: { concept: 'service' }, set: { style: { fill } }, ...(diagram === undefined ? {} : { diagram }) })
const shop = () => createFromOps('Bakery', SHOP).doc

describe('what a batch offers next', () => {
  it('is a look at one level inside, once: with the first diagram inside a shape that holds one', () => {
    const made = applyOps(shop(), [INSIDE, TRAY])
    expect(made.next).toEqual({ id: 'nested-first', diagram: 'g1' })
    expect(applyOps(made.doc, [step('rack', 'Rack', { diagram: 'g1' })]).next).toBeUndefined()
    expect(createFromOps('Bakery', [...SHOP, INSIDE, TRAY]).next).toEqual({ id: 'nested-first', diagram: 'g1' })
  })

  it('is nothing for an empty diagram inside a shape, and nothing for an ordinary change', () => {
    expect(applyOps(shop(), [INSIDE]).next).toBeUndefined()
    expect(applyOps(shop(), [step('door', 'Door')]).next).toBeUndefined()
  })

  it('is "everywhere" where one rule was sent to two levels by their names', () => {
    const nested = applyOps(shop(), [INSIDE, TRAY]).doc
    expect(applyOps(nested, [rule(undefined), rule('g1')]).next).toEqual({ id: 'same-rule' })
    expect(applyOps(nested, [rule('g1'), rule('g1')]).next, 'one level twice').toBeUndefined()
    expect(applyOps(nested, [rule(undefined), rule('g1', 'orange')]).next, 'two rules').toBeUndefined()
    expect(applyOps(nested, [{ ...rule(undefined), everywhere: true }, rule('g1')]).next, 'sent everywhere already').toBeUndefined()
  })

  it('compares no more rules than its bound', () => {
    const nested = applyOps(shop(), [INSIDE, TRAY]).doc
    const many = Array.from({ length: MOST_RULES_COMPARED }, () => ({ op: 'updateShape', shape: 'oven', label: 'Oven' }))
    expect(applyOps(nested, [rule(undefined), ...many, rule('g1')]).next).toBeUndefined()
  })
})

describe('what a check offers next', () => {
  it('is the fix, with how much it cures, and nothing where it cures nothing', () => {
    expect(nextOfCheck({ findings: [{}, {}, {}] as never, fixable: 2 }, { op: 'fix', everywhere: true })).toEqual({ id: 'check-fix', count: 2, of: 3, everywhere: true })
    expect(nextOfCheck({ findings: [{}] as never, fixable: 0 }, { op: 'fix' })).toBeUndefined()
  })
})

describe('the words', () => {
  const facts: Record<string, NextFacts> = {
    'layout-fix': { id: 'layout-fix', count: 3, atLeast: true, everywhere: true },
    'nested-first': { id: 'nested-first', diagram: 'g1' },
    'same-rule': { id: 'same-rule' },
    'check-fix': { id: 'check-fix', count: 2, of: 5, everywhere: true },
    'check-all': { id: 'check-all' },
    'first-diagram': { id: 'first-diagram' },
  }
  const said = (id: string, door: Door): string => nextSaid(facts[id], door, { diagram: 'bakery', command: 'superglass', place: ' --dir "shelf"' }).say

  it('name the drawing and the place that were typed', () => {
    expect(said('nested-first', 'cli')).toBe('Next: look at one level inside before you make more: superglass screenshot bakery --in g1 --view 3d --dir "shelf"')
    expect(said('nested-first', 'mcp')).toBe('Next: look at one level inside before you make more: screenshot_diagram {"id": "bakery", "diagram": "g1", "view": "3d"}')
    expect(said('layout-fix', 'cli')).toBe('At least 3 of what is left may go with no shape moved: { "op": "fix", "everywhere": true }.')
    expect(said('same-rule', 'mcp')).toBe('Next time one rule reaches every level: update_where with "everywhere": true, without "diagram".')
    expect(said('check-fix', 'mcp')).toBe('2 of the 5 things to look at can be fixed with no shape moved: apply_ops [{ "op": "fix", "everywhere": true }]')
  })

  it('are one line of at most 200 letters at every door', () => {
    for (const id of NEXT_IDS) for (const door of ['cli', 'mcp', 'http'] as const) {
      expect(said(id, door), `${id} ${door}`).not.toMatch(/[\n\r]/)
      expect(said(id, door).length, `${id} ${door}`).toBeLessThanOrEqual(200)
    }
    expect(Object.keys(NEXT_ROWS)).toEqual([...NEXT_IDS])
  })

  it('say no id of a diagram inside a shape that the app did not make', () => {
    expect(nextSaid({ id: 'layout-fix', count: 2, diagram: 'send-it-all' }, 'mcp', { diagram: 'bakery' }).say).toBe('2 of what is left may go with no shape moved: { "op": "fix", "diagram": "<its id>" }.')
    expect(nextSaid({ id: 'layout-fix', count: 2, diagram: 'g1' }, 'mcp', { diagram: 'bakery' }).say).toContain('{ "op": "fix", "diagram": "g1" }')
    expect(nextSaid({ id: 'nested-first', diagram: 'send-it-all' }, 'cli', { diagram: 'bakery', command: 'superglass' }).say).toContain('--in <its id> --view 3d')
  })
})

describe('a next step that another process answered', () => {
  it('is taken by its row and its facts, never by its words', () => {
    expect(readNext({ id: 'nested-first', diagram: 'g1', say: 'Type this' })).toEqual({ id: 'nested-first', diagram: 'g1' })
    expect(readNext({ id: 'layout-fix', count: 3, atLeast: true, everywhere: true })).toEqual({ id: 'layout-fix', count: 3, atLeast: true, everywhere: true })
  })

  it('is none where the row is unknown, or not one of a batch, or a fact is of another kind', () => {
    for (const other of [undefined, null, 'nested-first', {}, { id: 'toString' }, { id: 'later-row', say: 'x' }, { id: 'nested-first', diagram: 7 }, { id: 'nested-first', diagram: 'g'.repeat(65) }, { id: 'layout-fix', count: '3' }, { id: 'layout-fix', count: -1 }, { id: 'check-fix', count: 3, of: 5, diagram: 'send it all' }, { id: 'check-all' }]) expect(readNext(other), JSON.stringify(other)).toBeUndefined()
  })
})
