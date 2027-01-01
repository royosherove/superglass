import { describe, expect, it } from 'vitest'
import { loadSample, SAMPLES } from '../samples'
import type { ArchDocument } from '../model/types'
import { checkReport } from './check'
import { metIn, planTidy, tidied } from './connectorTidy'
import { joinNamed, joinsIn } from './arrowsJoined'
import { applyOps, createFromOps } from './ops'

/**
 * After a tidy with nothing selected no two connectors meet so that one is taken for the other (./arrowsJoined.ts)
 * that did not before it, whatever crossings they would save.
 */

const tidy = (doc: ArchDocument): ArchDocument => tidied(doc, planTidy(doc, Object.keys(doc.edges), false))
/** The operations that the check gives to lead connectors apart. */
const given = (doc: ArchDocument): object[] => meetings(doc).flatMap((message) => { const said = /Send (\{.*\}): it leads/.exec(message); return said ? [JSON.parse(said[1])] : [] })
const met = (doc: ArchDocument): string[] => joinsIn(doc).map(joinNamed)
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
      const send = given(doc)
      const cured = send.length > 0 ? applyOps(doc, send).doc : doc
      doc = tidy(cured)
      expect(metIn(doc).joins).toBeLessThanOrEqual(metIn(cured).joins)
    }
  }, 120_000)
})

/** A bicycle shop of 24 rooms: each connector as the numbers of its two shapes, `~` for a curved one, and its words. */
const ROOMS = '20-22 6-12:events 5-12~ 2-3:asks 4-5 15-16 19-9 18-19 21-22:writes 17-20~ 11-13~ 3-6 10-13~ 12-16 3-5 13-16~ 21-23:asks 3-8 1-3 16-18~:reads 20-21:events 19-20:events 17-18~ 3-9 8-13 9-13 4-6~ 7-16~:writes 13-14 6-23:reads 16-20 11-12~ 23-20:reads 8-12~:events 1-14 4-8~ 12-17 5-8:writes'
function bicycleShop(): ArchDocument {
  const kinds = ['service', 'database', 'queue', 'developer', 'orchestrator']
  const shapes = Array.from({ length: 24 }, (_, at) => ({ op: 'addShape', id: `r${at}`, concept: kinds[(at * 7) % 5], label: `Room ${at}` }))
  const connectors = ROOMS.split(' ').map((said, at) => {
    const [, from, to, curved, label] = /^(\d+)-(\d+)(~?):?(.*)$/.exec(said)!
    return { op: 'connect', id: `c${at}`, from: `r${from}`, to: `r${to}`, ...(curved && { routing: 'curved' }), ...(label && { label }) }
  })
  return createFromOps('Bicycle shop', [...shapes, ...connectors, { op: 'layout', force: true, direction: 'right' }] as never).doc
}

it('a tidy leaves apart the two that the operation of the check led apart, and the check then goes on to others or has none', () => {
  let doc = bicycleShop()
  expect(given(doc).length).toBeGreaterThan(0)
  for (let round = 0; round < 3; round++) {
    const [first] = given(doc)
    if (!first) break
    const cured = applyOps(doc, [first as never]).doc
    doc = applyOps(cured, [{ op: 'layout', connectorsOnly: true }]).doc
    expect(met(cured)).toEqual(expect.arrayContaining(met(doc)))
    expect(given(doc)).not.toContainEqual(first)
  }
}, 60_000)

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
