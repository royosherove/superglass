import { describe, expect, it } from 'vitest'
import { loadSample, SAMPLES } from '../samples'
import type { ArchDocument } from '../model/types'
import { checkReport } from './check'
import { metIn, planTidy, tidied } from './connectorTidy'
import { applyOps } from './ops'

/**
 * A tidy with nothing selected leaves no more meetings of connectors in which one is taken for the other
 * (./arrowsJoined.ts) than the drawing had, whatever crossings they would save.
 */

const tidy = (doc: ArchDocument): ArchDocument => tidied(doc, planTidy(doc, Object.keys(doc.edges), false))
const meetings = (doc: ArchDocument): string[] => (checkReport(doc).notes ?? []).filter(({ kind }) => kind === 'joined-in-words' || kind === 'joined-at-end').map(({ message }) => message)

describe('a tidy with nothing selected', () => {
  it('leaves no example with more meetings than it had', () => {
    const more = SAMPLES.flatMap(({ id }) => {
      const doc = loadSample(id)!
      const [before, after] = [metIn(doc), metIn(tidy(doc))]
      return after.joins > before.joins || after.crossings > before.crossings ? [{ id, before, after }] : []
    })
    expect(more).toEqual([])
  }, 120_000)

  it('keeps what the check asked for: a meeting that its operation led apart does not come back', () => {
    let doc = applyOps(loadSample('agent-platform-2027')!, [{ op: 'layout', force: true, direction: 'down' }]).doc
    for (let round = 0; round < 3; round++) {
      const send = meetings(doc).flatMap((message) => { const said = /Send (\{.*\}): it leads/.exec(message); return said ? [JSON.parse(said[1])] : [] })
      const cured = send.length > 0 ? applyOps(doc, send).doc : doc
      doc = tidy(cured)
      expect(metIn(doc).joins).toBeLessThanOrEqual(metIn(cured).joins)
    }
  }, 120_000)
})

describe('a layout of a drawing with curved connectors', () => {
  it.each([['event-pipeline', 'down'], ['data-flows', 'right'], ['six-threats-and-responses', 'right'], ['when-an-event-fails', 'down']] as const)('%s, %s: leads apart those that meet so', (id, direction) => {
    const doc = loadSample(id)!
    expect(Object.values(doc.edges).some(({ routing }) => routing === 'curved')).toBe(true)
    const after = applyOps(doc, [{ op: 'layout', force: true, direction }]).doc
    expect(metIn(after).joins).toBe(0)
    // Laid out once more it stays.
    expect(applyOps(after, [{ op: 'layout', force: true, direction }]).doc.edges).toEqual(after.edges)
  }, 120_000)
})
