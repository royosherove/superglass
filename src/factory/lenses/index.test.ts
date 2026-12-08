import { describe, expect, it } from 'vitest'
import type { ArchDocument, Seconds, StationId } from '../../model/types'
import type { FactoryLens } from '../../store/uiStore'
import { readFactory } from '../engine'
import type { FactoryGraph, RunReader, Station } from '../engine'
import { factoryDoc } from '../engine/testkit'
import type { Badge } from '../stage'
import { LENSES, lensBadge, readLens } from './index'
import type { LensGroup, LensInfo, LensReading } from './index'

/**
 * The contract of the lenses (docs/design/ai-factory-spec.md, 2.7 and 6.1): the names, the signatures and the
 * list. What a lens reads is tested beside the code that reads it.
 */

/** Every id of the store's union, once: a missing or an extra key does not compile. In the order of 2.7. */
const EVERY_LENS: Record<FactoryLens, { name: string; needsRun: boolean }> = {
  none: { name: 'Nothing', needsRun: false },
  setup: { name: 'Numbers', needsRun: false },
  by: { name: 'Who does the work', needsRun: false },
  memory: { name: 'Memory and context', needsRun: false },
  unattended: { name: 'What runs by itself', needsRun: false },
  record: { name: 'What leaves a record', needsRun: false },
  people: { name: 'People', needsRun: false },
  waiting: { name: 'Waiting', needsRun: true },
  load: { name: 'How busy', needsRun: true },
  cost: { name: 'Cost', needsRun: true },
  time: { name: 'Time', needsRun: true },
  outcomes: { name: 'Outcomes', needsRun: true },
  teams: { name: 'Teams', needsRun: false },
}

/** The signatures of 6.1: an export that takes or gives anything else does not compile. */
const read: (lens: FactoryLens, doc: ArchDocument, graph: FactoryGraph, run: RunReader | null, scope: StationId) => LensReading | null = readLens
const badge: (lens: FactoryLens, station: Station, run: RunReader | null, until: Seconds) => Badge | null = lensBadge
const list: readonly LensInfo[] = LENSES

describe('the lenses: the list', () => {
  it('has the lenses of 2.7, in that order, under the names of its table', () => {
    expect(list.map((lens) => lens.id)).toEqual(Object.keys(EVERY_LENS))
    expect(list.map((lens) => ({ name: lens.name, needsRun: lens.needsRun }))).toEqual(Object.values(EVERY_LENS))
  })

  it('says of each in one line what is on the shapes', () => {
    for (const lens of list) {
      expect(lens.about.length, lens.id).toBeGreaterThan(0)
      expect(lens.about, lens.id).not.toMatch(/\n/)
    }
  })

  it('needs a run for these five only', () => {
    expect(list.filter((lens) => lens.needsRun).map((lens) => lens.id)).toEqual(['waiting', 'load', 'cost', 'time', 'outcomes'])
  })
})

describe('the lenses: what they read', () => {
  const doc = factoryDoc(
    [
      { id: 'chat', role: 'source', by: 'system', every: 600 },
      { id: 'agent', by: 'agent', takes: 60 },
    ],
    [{ id: 'e1', from: 'chat', to: 'agent' }],
  )
  const graph = readFactory(doc)

  it('reads nothing for a lens that only prints on shapes', () => {
    for (const lens of ['none', 'setup', 'waiting', 'load', 'cost', 'time', 'outcomes'] as const) expect(read(lens, doc, graph, null, ''), lens).toBeNull()
  })

  it('gives a reading whose groups name shapes of the diagram on the stage, or none', () => {
    const ids = new Set(Object.keys(doc.nodes))
    for (const lens of list) {
      const reading = read(lens.id, doc, graph, null, '')
      if (!reading) continue
      expect(reading.lens).toBe(lens.id)
      const groups: LensGroup[] = reading.groups
      for (const group of groups) for (const node of group.nodes) expect(ids.has(node), `${lens.id}: ${node}`).toBe(true)
    }
  })

  it('prints nothing beside the ring where there is no run', () => {
    const agent = graph.stations.get('agent')
    expect(agent).toBeDefined()
    if (agent) for (const lens of list) expect(badge(lens.id, agent, null, 0), lens.id).toBeNull()
  })
})
