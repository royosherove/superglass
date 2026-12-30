import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { applyOps, createFromOps } from './ops'
import { PACKETS_SHOW } from './packetsShow'
import { MOST_WARNINGS_LISTED } from './strictBatch'

/** `strict`: a batch for a bakery that would leave a warning is refused whole, and what a layout leaves is none. */

type Raw = Record<string, unknown>

const step = (id: string, label: string): Raw => ({ op: 'addShape', id, concept: 'service', label })
const BAKERY: Raw[] = [step('order', 'Order'), step('bake', 'Bake'), step('shop', 'Shop'), step('door', 'Door'), { op: 'connect', from: 'order', to: 'bake' }, { op: 'connect', from: 'shop', to: 'door' }]
/** A story whose second step starts where the work has not come. */
const JUMP: Raw = { op: 'setScenario', scenario: 'One loaf', steps: [{ hop: 'Order -> Bake' }, { hop: 'Shop -> Door' }] }
const bakery = (): ArchDocument => createFromOps('Bakery', BAKERY).doc

const refusal = (run: () => unknown): { message: string; index?: number } => {
  try {
    run()
  } catch (error) {
    return { message: (error as Error).message, index: (error as { index?: number }).index }
  }
  return { message: 'not refused' }
}

describe('a batch that accepts no warning', () => {
  it('is refused for a story step that cannot happen, with the operation that wrote the story', () => {
    const doc = bakery()
    const before = serializeDocument(doc)
    const [warning] = applyOps(doc, [step('till', 'Till'), JUMP]).warnings
    const refused = refusal(() => applyOps(doc, [step('till', 'Till'), JUMP], { strict: true }))
    expect(warning).toMatch(/^Scenario "One loaf": Step 2 cannot happen/)
    expect(refused).toEqual({ message: `ops[1] (setScenario): ${warning} This is a warning, and "strict" accepts none.`, index: 1 })
    expect(serializeDocument(doc)).toBe(before)
  })

  it('lists every warning, each with its operation, and points at the first', () => {
    const ops = [step('till', 'Till'), step('till2', 'Till'), JUMP]
    const { warnings } = applyOps(bakery(), ops)
    expect(warnings).toHaveLength(2)
    const refused = refusal(() => applyOps(bakery(), ops, { strict: true }))
    expect(refused.index).toBe(1)
    expect(refused.message.split('\n')).toEqual(['ops[1] (addShape): "strict" accepts no warning, and this batch would leave 2:', `- ${warnings[0]}`, `- ops[2] (setScenario): ${warnings[1]}`])
  })

  it('lists the first warnings of many and counts the rest', () => {
    const many = Array.from({ length: MOST_WARNINGS_LISTED + 3 }, (_, at) => [step(`loaf${at}`, `Loaf ${at}`), step(`again${at}`, `Loaf ${at}`)]).flat()
    const lines = refusal(() => applyOps(bakery(), many, { strict: true })).message.split('\n')
    expect(lines).toHaveLength(MOST_WARNINGS_LISTED + 2)
    expect(lines.at(-1)).toBe('- and 3 more.')
  })

  it('applies a batch with no warning as it is applied without the word', () => {
    const ops = [step('till', 'Till'), { op: 'connect', from: 'door', to: 'till' }]
    const doc = bakery()
    expect(applyOps(doc, ops, { strict: true })).toEqual(applyOps(doc, ops))
  })

  it('does not count what a layout or a fix says that it left', () => {
    const locked = [{ op: 'updateShape', shape: 'order', locked: true }, { op: 'layout', force: true }, { op: 'fix' }]
    const { warnings } = applyOps(bakery(), locked)
    expect(warnings.some((line) => line.startsWith('ops[1] (layout): left 1 locked shape'))).toBe(true)
    expect(refusal(() => applyOps(bakery(), locked, { strict: true })).message).toBe('not refused')
  })

  it('does not count a line that tells where the data flow and moving dashes show, and counts dashes that stand still', () => {
    const flows = [{ op: 'updateConnector', connector: 'e1', flow: { enabled: true, speed: 2 } }]
    expect(applyOps(bakery(), flows).warnings).toEqual([PACKETS_SHOW])
    expect(refusal(() => applyOps(bakery(), flows, { strict: true })).message).toBe('not refused')
    const march = (dash: string): Raw[] => [{ op: 'updateConnector', connector: 'e1', style: { dash, animate: 'march' } }]
    expect(applyOps(bakery(), march('dashed')).warnings).toHaveLength(1)
    expect(refusal(() => applyOps(bakery(), march('dashed'), { strict: true })).message).toBe('not refused')
    expect(refusal(() => applyOps(bakery(), march('solid'), { strict: true })).message).toContain('stands still')
  })

  it('holds for a new drawing too', () => {
    expect(refusal(() => createFromOps('Bakery', [...BAKERY, JUMP], { strict: true })).message).toMatch(/^ops\[6\] \(setScenario\): Scenario "One loaf"/)
    expect(applyOps(createDocument('Empty'), [], { strict: true }).warnings).toEqual([])
  })
})
