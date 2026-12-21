import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { runScenario, withKeptRun } from './factory'
import type { RunReport } from './factory'
import { describeFactory } from './factoryText'
import { applyOps } from './ops'

/*
 * The factory as text says every word of a drawing on one line, among words of its own. So no line of it begins
 * with a backtick, whatever line breaks and runs of backticks the labels, the facts, the kinds of work and the
 * names of the scenarios hold.
 */

const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
const ticks = (count: number): string => sign(96).repeat(count)
const BREAK = sign(10)
/** A run alone on a line between two words. */
const between = (before: string, run: number, after: string): string => `${before}${BREAK}${ticks(run)}${BREAK}${after}`

/** The lengths of the runs: a short fence, and around the 255 that a length kept in one byte ends at. */
const RUNS = [3, 255, 256, 300]

/** Every mark that some reader takes for the end of a line. */
const LINE_END = new RegExp(`[${[10, 11, 12, 13, 0x85, 0x2028, 0x2029].map((code) => sign(code)).join('')}]`)

/**
 * A bindery. A label takes every run (10,000 letters at the most); a fact and the name of a scenario take 200
 * letters and the name of a kind of work 60, so each holds the longest run that fits.
 */
const BINDERY: unknown[] = [
  { op: 'setWorkKind', id: 'signature', name: between('sheet', 3, 'folded') },
  { op: 'setWorkKind', id: 'cover', name: ticks(60) },
  { op: 'addShape', id: 'desk', concept: 'new-ticket', label: between('Order desk', 3, 'open') },
  { op: 'addShape', id: 'sorter', concept: 'reviewer', label: between('Sorter', 300, 'by size'), factory: { facts: { glue: between('hide', 3, 'warm'), thread: ticks(200) } } },
  { op: 'addShape', id: 'press', concept: 'agent', label: `Press${BREAK}${ticks(255)}` },
  { op: 'addShape', id: 'bench', concept: 'agent', label: `${ticks(256)}${BREAK}Sewing bench` },
  ...RUNS.map((run) => ({ op: 'addShape', id: `shelf${run}`, concept: 'pull-request', label: ticks(run) })),
  { op: 'connect', from: 'desk', to: 'sorter', factory: { carries: 'signature' } },
  // Two hand-offs with shares: each is said as a share of what leaves the shape, by the shape's label.
  { op: 'connect', from: 'sorter', to: 'press', factory: { share: 30 } },
  { op: 'connect', from: 'sorter', to: 'bench', label: `${ticks(3)}${BREAK}thin`, factory: { share: 70 } },
  ...RUNS.map((run, at) => ({ op: 'connect', from: at % 2 === 0 ? 'press' : 'bench', to: `shelf${run}` })),
  { op: 'setScenario', scenario: between('Rush', 180, 'order'), about: `${ticks(3)}${BREAK}before noon` },
  { op: 'setScenario', scenario: ticks(200) },
]

/** The bindery with a run of its first scenario kept. */
function bindery(): ArchDocument {
  const drawn = applyOps(createDocument('Bindery'), BINDERY).doc
  const rush = drawn.factory!.scenarios[0]
  return withKeptRun(drawn, (runScenario(drawn, { scenario: rush.id, keep: 'Before' }) as RunReport).kept!)
}

/** The lines of a text that begin, after their blanks and tabs, with a backtick. */
const beginWithBacktick = (text: string): string[] => text.split(LINE_END).filter((line) => /^[ \t]*`/.test(line))

describe('describeFactory, where the words of a drawing hold line breaks and runs of backticks', () => {
  const doc = bindery()

  it('reads a drawing whose labels keep their line breaks and says every run', () => {
    expect(doc.nodes.sorter.label).toBe(between('Sorter', 300, 'by size'))
    // A label keeps its line breaks in the drawing; the name of a scenario is stored on one line.
    expect(doc.factory!.scenarios.map((scenario) => scenario.name)).toEqual([`Rush ${ticks(180)} order`, ticks(200)])
    expect(doc.factory!.kept.map((run) => run.scenarioName)).toEqual([`Rush ${ticks(180)} order`])
    const said = describeFactory(doc)
    for (const run of RUNS) expect(said, `a run of ${run}`).toContain(` "${ticks(run)}" `)
    expect(said).toContain(`30% of what leaves Sorter ${ticks(300)} by size`)
    expect(said).toContain(`sheet ${ticks(3)} folded (signature), ${ticks(60)} (cover)`)
    expect(said).toContain(`a run of "Rush ${ticks(180)} order"`)
  })

  it('begins no line with a backtick, whole and of one scenario', () => {
    expect(beginWithBacktick(describeFactory(doc))).toEqual([])
    for (const scenario of doc.factory!.scenarios) expect(beginWithBacktick(describeFactory(doc, { scenario }))).toEqual([])
  })
})
