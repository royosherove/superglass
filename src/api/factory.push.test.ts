import { beforeAll, describe, expect, it } from 'vitest'
import { readFactory, readRun, simulate } from '../factory/engine'
import type { FactoryGraph } from '../factory/engine'
import { pushSentence, verdict, verdictText } from '../factory/simulate'
import { flattenToRoot } from '../model/diagrams'
import { scenariosOf } from '../model/factory'
import type { ArchDocument, Scenario, WhatIf } from '../model/types'
import { loadSample } from '../samples'
import { pushWords } from '../ui/factory/bottleneck/card/model'
import { runScenario } from './factory'

/*
 * What a run answers about the bottleneck while the what-if of "Send more work until it no longer keeps up" is the run's
 * (ai-factory-toc.md, T8.2), on the example that ships with one, "A
 * ticket becomes a merged pull request" with "Twice the tickets". The sentence has one writer, `cardSentence` of
 * src/factory/bottleneck, which holds its own tests; held here is what the API does with it: the data says it
 * whole, and the text of the same run says the same thing, once.
 */

const TICKET = 'A ticket becomes a merged pull request'
const TWICE = 'Twice the tickets'

describe('a run made with the what-if of the push', () => {
  let doc: ArchDocument
  let graph: FactoryGraph
  let scenario: Scenario
  let twice: WhatIf

  beforeAll(() => {
    const sample = loadSample('ticket-to-pull-request')
    if (!sample) throw new Error('The example "A ticket becomes a merged pull request" is not among the examples.')
    doc = flattenToRoot(sample)
    graph = readFactory(doc)
    const found = scenariosOf(doc).find((one) => one.name === TICKET)
    if (!found) throw new Error(`The example has no scenario "${TICKET}"`)
    scenario = found
    const whatIf = (scenario.whatIfs ?? []).find((one) => one.name === TWICE)
    if (!whatIf) throw new Error(`The scenario has no what-if "${TWICE}"`)
    twice = whatIf
  })

  it('answers what the push came to as data, in Simulate’s sentence, whole; the card’s line is the end of it', () => {
    expect(twice.play).toBe('push')
    const report = runScenario(doc, { scenario: TICKET, part: 'load', whatIf: TWICE })
    const run = simulate(graph, scenario, { part: 'load', whatIf: twice.id })
    const reader = readRun(run, graph)
    const said = pushSentence(run, graph, 2, reader)
    expect(said).not.toBe('')
    expect(report.bottleneck?.say).toBe(said)
    // The card says the verdict above it and leaves it out of this line: what it says there ends the sentence.
    const onCard = pushWords({ run, graph, reader, scenario, whatIf: twice, verdict: verdictText(verdict(run, graph, reader, simulate(graph, scenario, { part: 'load' }))) })
    expect(onCard).not.toBe('')
    expect(said.endsWith(onCard)).toBe(true)
    // Another what-if of the same scenario is said as before: against the run with no what-if.
    const other = runScenario(doc, { scenario: TICKET, part: 'load', whatIf: 'A second reviewer' })
    expect(other.bottleneck?.say).not.toBe(said)
    expect(other.bottleneck?.say ?? '').not.toMatch(/first shape to fill up|is absorbed/)
  })

  it('says the same in the text of that run: the verdict above, then the rest of the sentence with the shape named, each once', () => {
    for (const more of [{}, { plays: true, at: 'worst' as const }]) {
      const report = runScenario(doc, { scenario: TICKET, part: 'load', whatIf: TWICE, ...more })
      const said = report.bottleneck?.say ?? ''
      const at = report.bottleneck?.at
      // The data: the verdict's sentence, then what the push came to at that shape.
      const end = ' It is the first shape to fill up.'
      expect(said.endsWith(end)).toBe(true)
      const first = said.slice(0, -end.length)
      expect(first).toBe(`Falls behind at ${at}: 40 a day arrive there, 31 a day leave.`)
      // The text: the verdict stands above the block, and the block begins with the rest, naming the shape.
      const lines = report.text.split('\n')
      const block = lines.indexOf(`${at} is the first shape to fill up.`)
      expect(block).toBeGreaterThan(-1)
      expect(lines.slice(0, block).filter((line) => line.startsWith(first))).toHaveLength(1)
      // One fact once in one text: neither half is said a second time.
      expect(report.text.split(first)).toHaveLength(2)
      expect(report.text.split('first shape to fill up')).toHaveLength(2)
      // Where the bottleneck is against the run with no what-if is said on the what-if's own row, not as a line of the block.
      expect(lines.some((line) => line.startsWith('There was no bottleneck before'))).toBe(false)
      expect(lines.some((line) => /Twice the tickets: .*There was no bottleneck before: now Reviewer holds the factory back\./.test(line))).toBe(true)
    }
  })
})
