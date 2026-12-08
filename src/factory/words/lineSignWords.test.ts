import { describe, expect, it } from 'vitest'
import { loadedWith } from '../../testing/imports'
import type { FactoryGraph } from '../engine'
import { factory, factoryDoc } from '../engine/testkit'
import { lineSigns, OUTCOME_SIGNS } from './lineSigns'
import type { LineSigns } from './lineSigns'
import { lineSentence, ringSentence, SIGNS_TITLE } from './lineSignWords'

/** A pipeline with ways on, and an agent that calls a memory. */
const SHAPES = [
  { id: 'ci', label: 'CI pipeline', outcomes: { passed: 0.8, failed: 0.2 } },
  { id: 'agent', label: 'Coding agent', by: 'agent' },
  { id: 'review', label: 'Review' },
  { id: 'memory', label: 'Memory' },
] as const

function line(connectors: Parameters<typeof factory>[1]): FactoryGraph {
  return factory(SHAPES, connectors)
}

/** What the connector of this id wears, on a graph the engine read. */
function worn(graph: FactoryGraph, id: string): LineSigns {
  return lineSigns(graph.links.get(id)!, graph) ?? {}
}

describe('the title', () => {
  it('is "Signs on connectors"', () => {
    expect(SIGNS_TITLE).toBe('Signs on connectors')
  })
})

describe('ringSentence: what an icon in a ring means', () => {
  it.each([
    ['passed', 'Taken when the shape it leaves ends as passed.'],
    ['failed', 'Taken when the shape it leaves ends as failed.'],
    ['changed', 'Taken when the shape it leaves ends as changed.'],
    ['gaveUp', 'Taken when the shape it leaves ends as gave up.'],
    ['timedOut', 'Taken when the shape it leaves ends as timed out.'],
    ['overBudget', 'Taken when the shape it leaves ends as over budget.'],
  ])('one outcome, said by its name after "ends as": %s', (outcome, sentence) => {
    expect(ringSentence([outcome])).toBe(sentence)
  })

  it('a name a person typed is said the same way, word by word', () => {
    expect(ringSentence(['escalated'])).toBe('Taken when the shape it leaves ends as escalated.')
    expect(ringSentence(['needs_changes'])).toBe('Taken when the shape it leaves ends as needs changes.')
  })

  it('outcomes that share a drawing share a sentence: two with "or", more with commas and one "or"', () => {
    expect(ringSentence(['passed', 'approved'])).toBe('Taken when the shape it leaves ends as passed or approved.')
    expect(ringSentence(['failed', 'rejected', 'denied'])).toBe('Taken when the shape it leaves ends as failed, rejected or denied.')
  })

  it('every outcome of the table has the one form: the words before its name and the full stop after it never change', () => {
    for (const name of Object.keys(OUTCOME_SIGNS)) expect(ringSentence([name]), name).toMatch(/^Taken when the shape it leaves ends as [a-z][a-z ]*\.$/)
  })
})

describe('lineSentence: everything the signs of one connector say, for its card', () => {
  it('names the shape the connector leaves and the outcome it asks for', () => {
    const graph = line([{ id: 'red', from: 'ci', to: 'agent', on: 'failed' }])
    expect(lineSentence(worn(graph, 'red'), 'CI pipeline', graph)).toBe('Taken when CI pipeline ends as failed.')
  })

  it('says what alone it takes and what it carries after that, each in the words of its row', () => {
    const graph = line([{ id: 'red', from: 'ci', to: 'agent', on: 'failed', only: 'pull-request', carries: 'request' }])
    expect(lineSentence(worn(graph, 'red'), 'CI pipeline', graph)).toBe('Taken when CI pipeline ends as failed. Takes only: pull request. Carries: request.')
  })

  it('a connector that only carries a kind says that alone', () => {
    const graph = line([{ id: 'on', from: 'ci', to: 'review', carries: 'request' }])
    expect(lineSentence(worn(graph, 'on'), 'CI pipeline', graph)).toBe('Carries: request.')
  })

  it('a call that was set to write says "Writes" and the kind it writes', () => {
    const graph = line([{ id: 'keeps', from: 'agent', to: 'memory', role: 'call', carries: 'memory' }])
    expect(worn(graph, 'keeps').carries?.words).toBe('writes')
    expect(lineSentence(worn(graph, 'keeps'), 'Coding agent', graph)).toBe('Writes: memory write.')
  })

  it('a kind of the document’s own is said by its name, asked of the document as of the graph', () => {
    const doc = factoryDoc(SHAPES, [{ id: 'files', from: 'ci', to: 'review', carries: 'tax' }])
    doc.factory = { scenarios: [], kinds: [{ id: 'tax', name: 'tax form', color: '#c0ffee', glyph: 'landmark' }], office: { from: 9, to: 17, weekends: false }, kept: [] }
    const signs: LineSigns = { carries: { kind: 'tax', glyph: 'landmark', color: '#c0ffee', words: 'tax form', tag: 0 } }
    expect(lineSentence(signs, 'CI pipeline', doc)).toBe('Carries: tax form.')
  })

  it('a connector that wears no sign says nothing', () => {
    const graph = line([{ id: 'plain', from: 'ci', to: 'review' }])
    expect(lineSentence(worn(graph, 'plain'), 'CI pipeline', graph)).toBe('')
  })
})

describe('what the file loads', () => {
  it('nothing of the engine: a card says these sentences in the app’s first download', () => {
    expect(loadedWith('src/factory/words/lineSignWords.ts').files.filter((file) => file.startsWith('src/factory/engine/'))).toEqual([])
  })
})
