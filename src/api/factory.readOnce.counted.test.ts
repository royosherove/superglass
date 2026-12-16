import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { scenariosOf } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { factoryReport, scenarioList } from './factory'
import type { FactoryAsked } from './asked'
import { describeScenario } from './factoryText'
import { applyOps } from './ops'

// Every asking of the engine's reading is watched where the engine makes it, so a reading through any door counts; the reading itself is the real one.
const readings = vi.hoisted(() => ({ made: 0 }))
vi.mock('../factory/engine/graph', async (importOriginal) => {
  const real = await importOriginal<typeof import('../factory/engine/graph')>()
  const readFactory: typeof real.readFactory = (...given) => {
    readings.made++
    return real.readFactory(...given)
  }
  return { ...real, readFactory }
})

const STORIES = ['One', 'Two', 'Three', 'Four', 'Five']

/** A small drawing with five stories of its own, each told in two steps. */
function drawing(): ArchDocument {
  return applyOps(createDocument('Five stories'), [
    { op: 'addShape', label: 'Asker' },
    { op: 'addShape', concept: 'agent', label: 'Worker' },
    { op: 'addShape', concept: 'rag-db', label: 'Docs' },
    { op: 'connect', from: 'Asker', to: 'Worker' },
    { op: 'connect', from: 'Worker', to: 'Docs' },
    ...STORIES.map((scenario) => ({ op: 'setScenario', scenario, steps: [{ hop: 'Asker -> Worker', say: 'It asks.' }, { hop: 'Worker -> Docs', say: 'It reads.' }] })),
  ]).doc
}

/** How many times one asking has the engine read a drawing as a factory. */
function readingsOf(ask: () => unknown): number {
  readings.made = 0
  ask()
  return readings.made
}

describe('how often a report and a list of stories read their drawing as a factory', () => {
  const doc = drawing()
  const report = (asked: FactoryAsked) => readingsOf(() => factoryReport(doc, asked))

  beforeEach(() => {
    readings.made = 0
  })

  it('a report reads its drawing once: whole, its findings alone, its stories alone, and one story', () => {
    expect({ whole: report({}), findings: report({ only: 'findings' }), stories: report({ only: 'scenarios' }), oneStory: report({ scenario: STORIES[2] }) }).toEqual({ whole: 1, findings: 1, stories: 1, oneStory: 1 })
  })

  it('the list of stories reads its drawing once', () => {
    expect(readingsOf(() => scenarioList(doc))).toBe(1)
  })

  it('the list and a report say each story as the story is said alone', () => {
    const alone = scenariosOf(doc).map((scenario) => describeScenario(doc, scenario))
    expect(alone).toHaveLength(STORIES.length + 1)
    expect(scenarioList(doc).scenarios.map((scenario) => scenario.text)).toEqual(alone)
    expect(factoryReport(doc, { only: 'scenarios' }).scenarios?.map((scenario) => scenario.text)).toEqual(alone)
  })
})
