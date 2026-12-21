import { beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { engine, factoryGraph, openScenario, useRun } from '../factory'
import { bottleneckDocument, triedRows } from '../factory/bottleneck'
import { resultsText, verdict } from '../factory/simulate'
import { constraintOf } from '../factory/waits'
import { createDocument } from '../model/defaults'
import type { WhatIf } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { exportDiagram, exportText } from './index'

/*
 * The exports "The results" and "The bottleneck" as Markdown with their real writers, on a drawing whose names
 * hold signs that a reader of Markdown reads as more than letters: each file is one fenced block of plain text
 * around what `resultsText` or `bottleneckDocument` says of the run. index.test.ts has the routing with the
 * writers stood in for; index.bottleneck.test.ts has which part of a scenario the bottleneck is made of.
 */

const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
const ticks = (count: number): string => sign(96).repeat(count)

/** Words that a reader of Markdown would read as markup, a link and a picture, and a name on three lines. */
const READ_AS_MORE = {
  element: `${sign(60)}details open${sign(62)}`,
  link: '[the cone chart](https://example.com/cones)',
  picture: '![a jug](//example.com/jug.png)',
}
const ON_THREE_LINES = `Wedging${sign(13, 10)}bench${sign(10)}${READ_AS_MORE.element}`
const MARKET_DAY = `Market day ${READ_AS_MORE.element} ${READ_AS_MORE.link}`
const SECOND_KILN = `Twice ${READ_AS_MORE.picture} ${ticks(3)}`

/** The lengths of the run of backticks in the kiln's label: the shortest fence, and around the 255 of a byte. */
const RUNS = [3, 255, 256, 300]

/** A pottery whose labels, kind of work, scenario and what-if hold those words; its load sends pots through one kiln. */
const pottery = (run: number): unknown[] => [
  { op: 'setWorkKind', id: 'pot', name: `pot ${READ_AS_MORE.picture}` },
  { op: 'addShape', concept: 'new-ticket', label: ON_THREE_LINES },
  { op: 'addShape', concept: 'reviewer', label: `Kiln ${ticks(run)} ${READ_AS_MORE.link}` },
  { op: 'addShape', concept: 'pull-request', label: `Glaze rack ${READ_AS_MORE.picture}` },
  { op: 'connect', from: 'n1', to: 'n2', factory: { carries: 'pot' } },
  { op: 'connect', from: 'n2', to: 'n3' },
  { op: 'setScenario', scenario: MARKET_DAY, load: 'stream', starts: [{ at: 'n1', count: 3, kind: 'pot' }] },
  { op: 'setScenario', scenario: MARKET_DAY, addWhatIf: { name: SECOND_KILN, changes: [{ shape: 'n2', set: { workers: 2 } }] } },
]

/** A text that ends in no line break, in one block of plain text behind a fence of `fence` backticks. */
const inBlock = (text: string, fence: number): string => `${ticks(fence)}text\n${text}\n${ticks(fence)}\n`

/** The lines of a text that are, after their blanks, backticks alone. */
const backticksAlone = (text: string): string[] => text.split('\n').filter((line) => /^[ \t]*`+[ \t]*$/.test(line))

/** The longest run of backticks in a text. */
const longestRun = (text: string): number => Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length))

/** The load of the scenario in hand, worked out as the export works it out with no run on the stage. */
function load(whatIf: WhatIf | null) {
  const graph = factoryGraph()
  const run = engine.simulate(graph, openScenario(), whatIf ? { part: 'load', whatIf: whatIf.id } : { part: 'load' })
  const reader = engine.readRun(run, graph)
  return { run, graph, reader, constraint: constraintOf(run, graph, reader, verdict(run, graph, reader)) }
}

/** What `resultsText` says of the load, with the what-if on the stage beside the same load without it. */
function resultsSaid(whatIf: WhatIf | null): string {
  const { run, graph, reader, constraint } = load(whatIf)
  return resultsText(run, graph, reader, { was: whatIf ? load(null).run : null, whatIf, doc: useDoc.getState().doc, constraint })
}

/** What `bottleneckDocument` says of the load with no what-if. */
function bottleneckSaid(): string {
  const { run, graph, reader } = load(null)
  const scenario = openScenario()
  return bottleneckDocument(run, graph, reader, verdict(run, graph, reader, null), { doc: useDoc.getState().doc, scenario, trials: triedRows(scenario, useRun.getState().tried, undefined, graph) })
}

/** The what-if of the scenario in hand. */
function secondKiln(): WhatIf {
  const whatIf = openScenario().whatIfs?.[0]
  if (!whatIf) throw new Error('The scenario has no what-if')
  return whatIf
}

/** Opens the pottery whose kiln's label holds a run of `run` backticks, with nothing on the stage. */
function open(run: number): void {
  useDoc.getState().setDocument(applyOps(createDocument('Pottery'), pottery(run)).doc)
  useUI.getState().setScenario(null)
  useRun.getState().setWhatIf(null)
  useRun.getState().follow(null)
}

describe('exportDiagram and exportText, the results and the bottleneck as Markdown files', () => {
  beforeEach(() => {
    useUI.getState().setAppMode('factory')
    useUI.getState().setFactoryView('simulate')
  })

  it.each(RUNS)('writes the results in one block behind a fence one longer than a run of %i backticks in a label, to the letter', async (run) => {
    open(run)
    const text = resultsSaid(null)
    for (const words of [READ_AS_MORE.element, READ_AS_MORE.link, ticks(run)]) expect(text, words).toContain(words)
    expect(longestRun(text)).toBe(run)
    // The writer's text ends in no line break: the block adds the one before its closing line.
    expect(text.endsWith('\n')).toBe(false)
    expect(exportText('results') === inBlock(text, run + 1), 'the file is the block around the text of the writer').toBe(true)
    const { blob, filename } = await exportDiagram('md', { what: 'results' })
    expect((await blob.text()) === inBlock(text, run + 1), 'the saved file is the same block').toBe(true)
    expect({ named: filename.endsWith(' - results.md'), type: blob.type }).toEqual({ named: true, type: 'text/markdown;charset=utf-8' })
  })

  it.each(RUNS)('writes the results of a what-if in one block, its name as it was typed, beside a run of %i backticks', (run) => {
    open(run)
    const whatIf = secondKiln()
    useRun.getState().setWhatIf(whatIf.id)
    const text = resultsSaid(whatIf)
    for (const words of [`What if: ${SECOND_KILN}`, READ_AS_MORE.picture, ticks(run)]) expect(text, words).toContain(words)
    expect(longestRun(text)).toBe(run)
    expect(exportText('results') === inBlock(text, run + 1), 'the file is the block around the text of the writer').toBe(true)
  })

  it.each(RUNS)('writes the bottleneck in one block behind a fence one longer than a run of %i backticks in a label, to the letter', async (run) => {
    open(run)
    const text = bottleneckSaid()
    for (const words of [READ_AS_MORE.element, READ_AS_MORE.link, ticks(run)]) expect(text, words).toContain(words)
    expect(longestRun(text)).toBe(run)
    expect(text.endsWith('\n')).toBe(false)
    expect(exportText('bottleneck') === inBlock(text, run + 1), 'the file is the block around the text of the writer').toBe(true)
    const { blob, filename } = await exportDiagram('md', { what: 'bottleneck' })
    expect((await blob.text()) === inBlock(text, run + 1), 'the saved file is the same block').toBe(true)
    expect({ named: filename.endsWith(' - bottleneck.md'), type: blob.type }).toEqual({ named: true, type: 'text/markdown;charset=utf-8' })
  })

  it('holds no line of backticks alone between the two fences, also where a name stands on three lines', () => {
    for (const run of RUNS) {
      open(run)
      expect(backticksAlone(resultsSaid(null)), `the results, ${run}`).toEqual([])
      expect(backticksAlone(bottleneckSaid()), `the bottleneck, ${run}`).toEqual([])
      const whatIf = secondKiln()
      useRun.getState().setWhatIf(whatIf.id)
      expect(backticksAlone(resultsSaid(whatIf)), `the results of a what-if, ${run}`).toEqual([])
    }
  })
})
