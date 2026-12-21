import { beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { engine, factoryGraph, openScenario, useRun } from '../factory'
import { traceText } from '../factory/observe'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { exportDiagram, exportText } from './index'

/*
 * The export "The trace" with its real writer, on a drawing whose words hold signs that a reader of Markdown
 * reads as more than letters: the file is one fenced block of plain text around what `traceText` says of the run.
 * index.test.ts has the routing with the writer stood in for.
 */

const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
const ticks = (count: number): string => sign(96).repeat(count)

/** Words that a reader of Markdown would read as markup, a link, a picture, an entity, emphasis, a struck word and a table. */
const READ_AS_MORE = {
  element: `${sign(60)}blink${sign(62)}`,
  link: '[the stave gauge](https://example.com/gauge)',
  picture: '![a hoop](https://example.com/hoop.png)',
  entity: `${sign(38)}reg;`,
  starred: `${sign(42)}charred${sign(42)}`,
  scored: `${sign(95)}toasted${sign(95)}`,
  struck: `${sign(126).repeat(2)}leaky${sign(126).repeat(2)}`,
  barred: `oak ${sign(124)} ash`,
  five: `a ${ticks(5)} b`,
}

/** What the first piece of work is called: its sentence and its row begin with three backticks. */
const FIRST_CASK = `${ticks(3)} ${READ_AS_MORE.link}`

/** A cooperage whose labels, kind of work and scenario hold those words; its load sends many casks. */
const COOPERAGE: unknown[] = [
  { op: 'setWorkKind', id: 'cask', name: `cask ${READ_AS_MORE.picture}` },
  { op: 'addShape', concept: 'new-ticket', label: `Stave yard ${READ_AS_MORE.element} ${READ_AS_MORE.starred}` },
  { op: 'addShape', concept: 'reviewer', label: `Hoop fire ${READ_AS_MORE.five} ${READ_AS_MORE.barred}` },
  { op: 'addShape', concept: 'pull-request', label: `Cellar ${READ_AS_MORE.entity} ${READ_AS_MORE.struck}` },
  { op: 'connect', from: 'n1', to: 'n2', label: READ_AS_MORE.link, factory: { carries: 'cask' } },
  { op: 'connect', from: 'n2', to: 'n3' },
  { op: 'setScenario', scenario: `Harvest ${READ_AS_MORE.scored}`, load: 'stream', starts: [{ at: 'n1', count: 3, kind: 'cask', label: FIRST_CASK }] },
]

/** A text in one block of plain text behind a fence of `fence` backticks. */
const inBlock = (text: string, fence: number): string => `${ticks(fence)}text\n${text}${ticks(fence)}\n`

/** The lines of a text that are, after their blanks, backticks alone. */
const backticksAlone = (text: string): string[] => text.split('\n').filter((line) => /^[ \t]*`+[ \t]*$/.test(line))

/** What the writer says of a part of the scenario in hand, worked out as the export works it out with no run on the stage. */
function said(part: 'lead' | 'load', work: 'all' | 'first'): string {
  const graph = factoryGraph()
  const run = engine.simulate(graph, openScenario(), { part })
  const reader = engine.readRun(run, graph)
  return traceText(run, graph, reader, work === 'all' ? null : reader.cases()[0].case)
}

describe('exportDiagram and exportText, the trace as a Markdown file', () => {
  beforeEach(() => {
    useUI.getState().setAppMode('factory')
    useUI.getState().setFactoryView('observe')
    useDoc.getState().setDocument(applyOps(createDocument('Cooperage'), COOPERAGE).doc)
    useUI.getState().setScenario(null)
    useRun.getState().setWhatIf(null)
    useRun.getState().follow(null)
  })

  it('writes the run of one piece of work in one block fenced by six backticks, to the letter', async () => {
    useRun.getState().setPart('lead')
    const text = said('lead', 'first')
    // The sentence of the run begins with the name of its piece of work, and the text ends in a line break.
    expect(text.startsWith(`${FIRST_CASK}: `)).toBe(true)
    expect(text.endsWith('\n')).toBe(true)
    // Five backticks in a label that a visit names: the fence is one longer.
    expect(exportText('trace')).toBe(inBlock(text, 6))
    const { blob, filename } = await exportDiagram('md', { what: 'trace' })
    expect(await blob.text()).toBe(inBlock(text, 6))
    expect({ filename, type: blob.type }).toEqual({ filename: `Cooperage - ${openScenario().name} - trace.md`, type: 'text/markdown;charset=utf-8' })
  })

  it('writes the list of all work of the load in one block fenced by six backticks, with every word as it was typed', () => {
    useRun.getState().setPart('load')
    const text = said('load', 'all')
    for (const words of [READ_AS_MORE.picture, READ_AS_MORE.entity, READ_AS_MORE.struck, READ_AS_MORE.five, READ_AS_MORE.barred, `- ${FIRST_CASK}: `]) expect(text, words).toContain(words)
    expect(exportText('trace')).toBe(inBlock(text, 6))
  })

  it('writes the trace of the piece of work that is followed in one block, visit by visit', () => {
    useRun.getState().setPart('load')
    const graph = factoryGraph()
    const first = engine.readRun(engine.simulate(graph, openScenario(), { part: 'load' }), graph).cases()[0].case
    useRun.getState().follow(first, { camera: false })
    const text = said('load', 'first')
    for (const words of [READ_AS_MORE.element, READ_AS_MORE.starred, READ_AS_MORE.five, READ_AS_MORE.barred, READ_AS_MORE.link]) expect(text, words).toContain(words)
    expect(exportText('trace')).toBe(inBlock(text, 6))
  })

  it('holds no line of backticks alone between the two fences: a line that begins with them goes on with the name', () => {
    for (const [part, work] of [['lead', 'first'], ['load', 'all'], ['load', 'first']] as const) {
      const text = said(part, work)
      expect(backticksAlone(text), `${part}, ${work}`).toEqual([])
    }
    expect(said('lead', 'first').split('\n').filter((line) => line.startsWith(ticks(3)))).toEqual([expect.stringMatching(/^`{3} \[the stave gauge\]\(https:\/\/example\.com\/gauge\): \S/)])
  })
})
