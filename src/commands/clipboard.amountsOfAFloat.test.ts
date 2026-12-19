// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { seeded } from '../geometry/testing/sankeysByHand'
import { createDocument } from '../model/defaults'
import { sankeysOf } from '../model/sankey'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { pasteText } from './clipboard'
import { doc, resetApp } from './defs/testkit'

vi.mock('../scene/bridge', async (original) => ({
  ...(await original<typeof import('../scene/bridge')>()),
  stagePoint: vi.fn(() => null),
}))

/**
 * A table of amounts is anybody's: whatever a float can hold stands in it, what a paste or an agent lays of it
 * is a drawing of finite numbers that its own file reads back with nothing to put right.
 */

const AMOUNTS = ['5e-324', '1e-320', '3e-308', '1e-306', '1e-300', '1e-200', '0.5', '1', '12', '1e15', '1e300', '1.7e308']
const SEEDS = 500

/** A table of two to seven rows, its amounts by chance: every third table of one amount alone. */
function tableOf(seed: number): Array<[from: string, to: string, amount: string]> {
  const next = seeded(seed)
  const pick = (): string => AMOUNTS[Math.floor(next() * AMOUNTS.length)]
  const one = seed % 3 === 0 ? pick() : undefined
  return Array.from({ length: 2 + Math.floor(next() * 6) }, (_, at) => [`In ${at % 3}`, `Out ${Math.floor(next() * 3)}`, one ?? pick()])
}

/** Where a number of a drawing is no finite number: the first such place, by its path. */
function notFinite(value: unknown, path = 'drawing'): string | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? undefined : path
  if (value === null || typeof value !== 'object') return undefined
  for (const [key, inner] of Object.entries(value)) {
    const found = notFinite(inner, `${path}.${key}`)
    if (found) return found
  }
  return undefined
}

/** What does not hold of a drawing that a table was laid into; nothing where all holds. */
function faultOf(drawing: ArchDocument): string | undefined {
  return notFinite(drawing) ?? parseDocument(serializeDocument(drawing)).warnings[0]
}

describe('a table of amounts from the least to the most a float holds', () => {
  it(`pasted, leaves in each of ${SEEDS} seeded cases a drawing of finite numbers that reads back with nothing put right, and Undo takes it back`, () => {
    const bad: string[] = []
    let sankeys = 0
    for (let seed = 1; seed <= SEEDS; seed++) {
      resetApp(createDocument('Amounts'))
      const before = serializeDocument(doc())
      const rows = tableOf(seed)
      pasteText(rows.map((row) => row.join('\t')).join('\n'))
      sankeys += sankeysOf(doc()).length
      const fault = faultOf(doc())
      if (fault) bad.push(`${seed}: ${fault} of ${rows.map((row) => row[2]).join(' ')}`)
      while (useDoc.getState().past.length > 0) useDoc.getState().undo()
      if (serializeDocument(doc()) !== before) bad.push(`${seed}: not undone`)
    }
    expect(bad).toEqual([])
    expect(sankeys).toBeGreaterThan(SEEDS / 4)
  })

  it(`sent by an agent with setSankey, leaves in each of ${SEEDS} seeded cases a drawing of finite numbers that reads back with nothing put right`, () => {
    const bad: string[] = []
    let sankeys = 0
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rows = tableOf(seed).filter(([, , amount]) => Number(amount) <= 1e15)
      if (rows.length === 0) continue
      const { doc: made } = applyOps(createDocument('Amounts'), [{ op: 'setSankey', links: rows.map(([from, to, amount]) => ({ from, to, value: Number(amount) })) }])
      sankeys += sankeysOf(made).length
      const fault = faultOf(made)
      if (fault) bad.push(`${seed}: ${fault} of ${rows.map((row) => row[2]).join(' ')}`)
    }
    expect(bad).toEqual([])
    expect(sankeys).toBeGreaterThan(SEEDS / 2)
  })
})
