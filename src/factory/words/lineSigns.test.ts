import { describe, expect, it } from 'vitest'
import { CONCEPT_DEFAULTS, FAMILY_DEFAULTS, OUTCOME_TONES, WORK_KINDS } from '../../model/factory'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { importsOf, loadedWith } from '../../testing/imports'
import { readFactory } from '../engine'
import type { FactoryGraph, Link } from '../engine'
import { factory, factoryDoc } from '../engine/testkit'
import { lineSigns, OUTCOME_SIGNS, outcomeSign } from './lineSigns'
import { linkSays, linkTags } from './setup'

/**
 * The sign of the outcome a hand-off asks for: the table row by row, and what a connector wears, on graphs the
 * engine reads from documents.
 */

/** A pipeline with two ways on, an agent that calls a model and uses a computer, and a note that only stands beside. */
function line(connectors: Parameters<typeof factory>[1]): FactoryGraph {
  return factory(
    [
      { id: 'ci', label: 'CI pipeline', outcomes: { passed: 0.8, failed: 0.2 } },
      { id: 'agent', label: 'Coding agent', by: 'agent' },
      { id: 'review', label: 'Review' },
      { id: 'model', label: 'Model' },
      { id: 'computer', label: 'Computer', workers: 4 },
    ],
    connectors,
  )
}

const connector = (graph: FactoryGraph, id: string): Link => graph.links.get(id)!

describe('the table: the drawing of an outcome, from its name alone', () => {
  it.each([
    [['done', 'passed', 'approved', 'kept', 'allowed'], 'check', 'good'],
    [['changed', 'objected'], 'undo-2', 'warn'],
    [['mixed'], 'split', 'warn'],
    [['dropped', 'skipped'], 'run:dash', 'plain'],
    [['risky'], 'triangle-alert', 'plain'],
    [['failed', 'rejected', 'denied'], 'run:cross', 'bad'],
    [['timedOut'], 'clock', 'bad'],
    [['gaveUp'], 'flag', 'bad'],
    [['turnedAway'], 'hand', 'bad'],
    [['crashed'], 'zap', 'bad'],
    [['overBudget'], 'coins', 'bad'],
  ] as const)('%j: the drawing "%s" in the tone "%s"', (names, glyph, tone) => {
    for (const name of names) expect(outcomeSign(name), name).toEqual({ glyph, tone })
  })

  it('every standard outcome has a row', () => {
    for (const name of Object.keys(OUTCOME_TONES)) expect(Object.hasOwn(OUTCOME_SIGNS, name), name).toBe(true)
  })

  it('any other name is a plain dot: the risk router’s "routine", a name a person typed, a name of the language itself', () => {
    for (const name of ['routine', 'escalated', 'needs_changes', 'constructor', 'toString', '']) expect(outcomeSign(name), name).toEqual({ glyph: 'run:dot', tone: 'plain' })
  })

  it('outcomes of two tones never share a drawing: no tone is told from another by its colour alone', () => {
    const tones = new Map<string, Set<string>>()
    for (const name of [...Object.keys(OUTCOME_SIGNS), 'routine']) {
      const { glyph, tone } = outcomeSign(name)
      tones.set(glyph, (tones.get(glyph) ?? new Set()).add(tone))
    }
    for (const [glyph, of] of tones) expect([...of], glyph).toHaveLength(1)
  })

  it('no two outcomes of one shape of the catalogue share a drawing: where its ways part, the signs differ', () => {
    let forks = 0
    for (const [id, row] of [...Object.entries(FAMILY_DEFAULTS), ...Object.entries(CONCEPT_DEFAULTS)]) {
      const names = Object.keys(row.outcomes ?? {})
      if (names.length < 2) continue
      forks++
      const drawings = names.map((name) => outcomeSign(name).glyph)
      expect(new Set(drawings).size, `${id}: ${names.join(', ')}`).toBe(names.length)
    }
    expect(forks).toBeGreaterThan(10)
  })
})

describe('lineSigns: what a connector wears', () => {
  it('a hand-off that asks for an outcome wears that outcome’s sign', () => {
    const graph = line([
      { id: 'green', from: 'ci', to: 'review', on: 'passed' },
      { id: 'red', from: 'ci', to: 'agent', on: 'failed' },
    ])
    expect(lineSigns(connector(graph, 'green'), graph)).toEqual({ when: { outcome: 'passed', glyph: 'check', tone: 'good', said: false } })
    expect(lineSigns(connector(graph, 'red'), graph)).toEqual({ when: { outcome: 'failed', glyph: 'run:cross', tone: 'bad', said: false } })
  })

  it('a text that says the word still has its sign, and the sign says that the word is written', () => {
    const graph = line([{ id: 'red', from: 'ci', to: 'agent', on: 'failed' }])
    expect(lineSigns({ ...connector(graph, 'red'), label: 'Failed.' }, graph)?.when).toEqual({ outcome: 'failed', glyph: 'run:cross', tone: 'bad', said: true })
    expect(lineSigns({ ...connector(graph, 'red'), label: 'fix it' }, graph)?.when?.said).toBe(false)
  })

  it('a name a person typed wears the plain dot', () => {
    const graph = line([{ id: 'own', from: 'ci', to: 'agent', on: 'escalated' }])
    expect(lineSigns(connector(graph, 'own'), graph)).toEqual({ when: { outcome: 'escalated', glyph: 'run:dot', tone: 'plain', said: false } })
  })

  it('"any way that has no connector of its own" wears none: it does not mean "always"', () => {
    const graph = line([{ id: 'on', from: 'ci', to: 'review' }])
    expect(lineSigns(connector(graph, 'on'), graph)).toBeUndefined()
  })

  it('a call, a use and a relation wear none, whatever is stored on them: the line’s own look says what they are', () => {
    const graph = line([
      { id: 'asks', from: 'agent', to: 'model', role: 'call', on: 'failed' },
      { id: 'holds', from: 'agent', to: 'computer', role: 'uses', on: 'failed' },
      { id: 'beside', from: 'agent', to: 'review', role: 'link', on: 'failed' },
    ])
    for (const id of ['asks', 'holds', 'beside']) expect(lineSigns(connector(graph, id), graph), id).toBeUndefined()
  })

  it.each([
    ['Agent platform 2027', agentPlatform],
    ['Ticket to merged pull request', ticketToPullRequest],
  ] as const)('every connector of "%s" answers: a hand-off that asks for an outcome has its sign, a connector that says nothing of itself none at all', (_name, sample) => {
    const graph = readFactory(sample())
    let worn = 0
    for (const link of graph.links.values()) {
      const signs = lineSigns(link, graph)
      const asks = link.role === 'flow' && link.on !== ''
      expect(signs?.when !== undefined, link.id).toBe(asks)
      if (linkSays(link, graph).length === 0) expect(signs, link.id).toBeUndefined()
      if (!signs?.when) continue
      worn++
      expect(signs.when, link.id).toMatchObject({ outcome: link.on, ...outcomeSign(link.on) })
    }
    expect(worn).toBeGreaterThan(0)
  })
})

describe('lineSigns: the kind of work a connector names, under the word that names it', () => {
  /** The tile of a built-in kind: its own drawing and colour, from the model's one list. */
  const tile = (id: string): { kind: string; glyph: string; color: string } => {
    const { glyph, color } = WORK_KINDS.find((kind) => kind.id === id)!
    return { kind: id, glyph, color }
  }
  const signsOf = (graph: FactoryGraph, id: string) => lineSigns(connector(graph, id), graph)
  const tagsOf = (graph: FactoryGraph, id: string): string[] => linkTags(connector(graph, id), graph).map((tag) => tag.text)

  it('a hand-off that was set to carry a kind: the kind’s tile under its name, which is the connector’s first tag', () => {
    const graph = line([{ id: 'asks', from: 'ci', to: 'review', carries: 'request' }])
    expect(signsOf(graph, 'asks')).toEqual({ carries: { ...tile('request'), glyph: 'message-square', words: 'request', tag: 0 } })
  })

  it('behind an outcome that is a tag the kind is the second tag; with the outcome said by the text it is the first', () => {
    const graph = line([{ id: 'red', from: 'ci', to: 'agent', on: 'failed', carries: 'task' }])
    expect(signsOf(graph, 'red')).toMatchObject({ when: { outcome: 'failed' }, carries: { ...tile('task'), words: 'task', tag: 1 } })
    expect(lineSigns({ ...connector(graph, 'red'), label: 'failed' }, graph)?.carries?.tag).toBe(0)
  })

  it('"Takes only": the words "only pull requests" over that kind’s tile; with "Carries" set too, both, each its own tag', () => {
    const graph = line([
      { id: 'gate', from: 'ci', to: 'review', only: 'pull-request' },
      { id: 'both', from: 'ci', to: 'agent', carries: 'request', only: 'pull-request' },
    ])
    expect(signsOf(graph, 'gate')).toEqual({ only: { ...tile('pull-request'), words: 'only pull requests', tag: 0 } })
    expect(signsOf(graph, 'both')).toEqual({ carries: { ...tile('request'), words: 'request', tag: 0 }, only: { ...tile('pull-request'), words: 'only pull requests', tag: 1 } })
  })

  it('an "only" behind an outcome and a kind is in neither tag, and is a sign all the same', () => {
    const graph = line([{ id: 'red', from: 'ci', to: 'agent', on: 'failed', carries: 'task', only: 'pull-request' }])
    expect(tagsOf(graph, 'red')).toEqual(['failed', 'task'])
    expect(signsOf(graph, 'red')?.only).toEqual({ ...tile('pull-request'), words: 'only pull requests', tag: null })
  })

  it('a call set to another kind than a call into that shape carries by itself: that kind’s tile', () => {
    const graph = line([{ id: 'tool', from: 'agent', to: 'model', role: 'call', carries: 'tool-call' }])
    expect(signsOf(graph, 'tool')).toEqual({ carries: { ...tile('tool-call'), words: 'tool call', tag: 0 } })
  })

  it('a call with the usual kind, set or not: no tile', () => {
    const graph = line([
      { id: 'usual', from: 'agent', to: 'model', role: 'call', carries: 'request' },
      { id: 'unset', from: 'agent', to: 'review', role: 'call' },
    ])
    expect(signsOf(graph, 'usual')).toBeUndefined()
    expect(signsOf(graph, 'unset')).toBeUndefined()
  })

  it('a call set to write: the word "writes" over the tile of what it writes; behind "×8" and "parks" it is in neither tag', () => {
    const graph = line([
      { id: 'keeps', from: 'agent', to: 'model', role: 'call', carries: 'memory' },
      { id: 'often', from: 'agent', to: 'review', role: 'call', carries: 'trace', times: 8, parks: true },
    ])
    expect(signsOf(graph, 'keeps')).toEqual({ carries: { ...tile('memory'), glyph: 'save', words: 'writes', tag: 0 } })
    expect(tagsOf(graph, 'often')).toEqual(['×8', 'parks'])
    expect(signsOf(graph, 'often')).toEqual({ carries: { ...tile('trace'), words: 'writes', tag: null } })
  })

  it('a kind of the document’s own wears its own drawing and colour; a drawing nobody has is handed on as it is (the stage draws the plain dot)', () => {
    const doc = factoryDoc(
      [{ id: 'desk' }, { id: 'clerk' }, { id: 'archive' }],
      [
        { id: 'files', from: 'desk', to: 'clerk', carries: 'tax' },
        { id: 'odd', from: 'clerk', to: 'archive', carries: 'odd' },
      ],
    )
    doc.factory = {
      scenarios: [],
      kinds: [
        { id: 'tax', name: 'tax form', color: '#c0ffee', glyph: 'landmark' },
        { id: 'odd', name: 'oddity', color: '#123456', glyph: 'no-such-drawing' },
      ],
      office: { from: 9, to: 17, weekends: false },
      kept: [],
    }
    const graph = readFactory(doc)
    expect(signsOf(graph, 'files')?.carries).toEqual({ kind: 'tax', glyph: 'landmark', color: '#c0ffee', words: 'tax form', tag: 0 })
    expect(signsOf(graph, 'odd')?.carries).toEqual({ kind: 'odd', glyph: 'no-such-drawing', color: '#123456', words: 'oddity', tag: 0 })
  })

  it('a kind nobody knows reads as a task, in its word and in its tile', () => {
    const graph = line([{ id: 'lost', from: 'ci', to: 'review', carries: 'gone' }])
    expect(signsOf(graph, 'lost')?.carries).toEqual({ ...tile('task'), kind: 'gone', words: 'task', tag: 0 })
  })

  it('each of those words is printed once: the tag that holds a sign’s words is the one the sign names', () => {
    const graph = line([
      { id: 'red', from: 'ci', to: 'agent', on: 'failed', carries: 'task', only: 'pull-request' },
      { id: 'both', from: 'ci', to: 'review', carries: 'request', only: 'pull-request' },
      { id: 'keeps', from: 'agent', to: 'model', role: 'call', carries: 'memory', times: 3 },
    ])
    for (const id of ['red', 'both', 'keeps']) {
      const signs = signsOf(graph, id)
      const tags = tagsOf(graph, id)
      for (const sign of [signs?.carries, signs?.only]) {
        if (!sign) continue
        if (sign.tag === null) expect(tags, `${id}: ${sign.words}`).not.toContain(sign.words)
        else expect(tags[sign.tag], `${id}: ${sign.words}`).toBe(sign.words)
      }
    }
  })

  it('a use and a relation name no kind, whatever is stored on them', () => {
    const graph = line([
      { id: 'holds', from: 'agent', to: 'computer', role: 'uses', carries: 'request', only: 'task' },
      { id: 'beside', from: 'agent', to: 'review', role: 'link', carries: 'request' },
    ])
    for (const id of ['holds', 'beside']) expect(signsOf(graph, id), id).toBeUndefined()
  })
})

describe('what the file loads', () => {
  const FILE = 'src/factory/words/lineSigns.ts'

  it('takes nothing of the engine but types: a page reads `outcomeSign` in the app’s first download', () => {
    const ofTheEngine = importsOf(FILE).filter(({ from }) => from.includes('engine'))
    expect(ofTheEngine.map(({ from }) => from)).toEqual(['../engine'])
    expect(ofTheEngine.every(({ runs }) => !runs)).toBe(true)
    expect(loadedWith(FILE).files.filter((file) => file.startsWith('src/factory/engine/'))).toEqual([])
  })
})
