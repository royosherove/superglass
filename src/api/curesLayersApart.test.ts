import { expect, it } from 'vitest'
import { bakeryStack, joinIn } from '../model/testing/bakeryStack'
import { checkReport } from './check'
import { planCures } from './cures'
import { applyOps } from './ops'

it('a plan for a drawing with its layers laid apart judges each cure in the flat view, where its connectors can be told apart', () => {
  const doc = bakeryStack()
  // Two connectors that run straight down the page, through the shape of the layer in between.
  for (const nth of [3, 4]) {
    joinIn(doc, `Shop${nth}`, `Stores${nth}`)
    doc.edges[`Shop${nth}-Stores${nth}`].routing = 'straight'
  }
  const before = checkReport(doc).findings
  expect(new Set(before.map(({ kind }) => kind))).toEqual(new Set(['through']))
  const { cures, operations } = planCures(doc)
  expect(cures.length).toBeGreaterThan(0)
  const cured = applyOps(doc, operations).doc
  expect(checkReport(cured).findings.length).toBeLessThan(before.length)
  expect(cured.nodes).toEqual(doc.nodes)
})
