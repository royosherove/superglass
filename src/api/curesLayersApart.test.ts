import { expect, it } from 'vitest'
import { bakeryStack } from '../model/testing/bakeryStack'
import { checkReport } from './check'
import { planCures } from './cures'
import { applyOps } from './ops'

it('a plan for a drawing with its layers laid apart judges each cure in the flat view, where its connectors can be told apart', () => {
  const doc = bakeryStack()
  const before = checkReport(doc).findings
  expect(new Set(before.map(({ kind }) => kind))).toEqual(new Set(['shared']))
  const { cures, operations } = planCures(doc)
  expect(cures.length).toBeGreaterThan(0)
  const cured = applyOps(doc, operations).doc
  expect(checkReport(cured).findings.length).toBeLessThan(before.length)
  expect(cured.nodes).toEqual(doc.nodes)
})
