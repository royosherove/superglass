// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, toasts, ui } from '../../commands/defs/testkit'
import { runCommand } from '../../commands/registry'
import { factoryGraph, useRun } from '../../factory'
import { simulate } from '../../factory/engine'
import { hasLoad, scenariosOf } from '../../model/factory'
import type { FactoryRun, RunSpan, Scenario, StationId } from '../../model/types'
import { loadSample } from '../../samples'
import { stageMarks } from '../../scene/factory/stageMarks'
import { syncFlowTopology } from '../../sim/runtime'
import { carriedMarks } from '../../workMark/carried'
import type { Drawn } from '../../workMark/carried'
import { markedStations } from '../../workMark/marked'
import { MARK_SOURCES } from './ids'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * The one press on the drawing the app opens with, "Agent platform 2027", walked through EVERY scenario:
 * "Give every source its own colour" marks five shapes, and one of them, "Task board",
 * stands in the middle of the way of work that starts at another, "Partner". Each piece of work wears one mark
 * from the first marked shape it leaves to its end, and the legend names only shapes that work started at.
 */

/** Where a picture draws an item during one span of the record. */
const drawnIn = (span: RunSpan): Drawn => (span.kind === 'move' ? { link: span.at, back: span.back ?? false } : { shape: span.at })

/** One run of a scenario as the stage plays it: its story of one piece of work, or all its work. */
interface Played {
  name: string
  run: FactoryRun
}

/** Every run the views can put on the stage for this drawing: each scenario's story, and its stream where it has one. */
function everyRun(): Played[] {
  const graph = factoryGraph()
  return scenariosOf(doc()).flatMap((scenario: Scenario) =>
    (hasLoad(scenario) ? (['lead', 'load'] as const) : (['lead'] as const)).map((part) => ({ name: `${scenario.name} (${part})`, run: simulate(graph, scenario, { part }) })),
  )
}

/** The shape a span of the record leaves from where it is a hop, as a run knows shapes; undefined otherwise. */
function leftBy(span: RunSpan): StationId | undefined {
  if (span.kind !== 'move' || span.via !== undefined) return undefined
  const way = factoryGraph().links.get(span.at)
  return way === undefined ? undefined : span.back ? way.to : way.from
}

/** What the legend names for a run on the stage: the shapes its marks come from, by name. */
function legendOf(run: FactoryRun): string[] {
  useRun.setState({ run, status: 'ready' })
  const names = stageMarks().map((mark) => mark.name.replace(/\s+/g, ' ').trim())
  useRun.setState({ run: null, status: 'none' })
  return names
}

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp(loadSample('agent-platform-2027')!)
  runCommand(MARK_SOURCES)
})

describe('after "Give every source its own colour" on the drawing the app opens with', () => {
  it('marks the five shapes where its ten scenarios send their work in', () => {
    expect(toasts().at(-1)).toMatch(/^Marked 5 sources of 10 scenarios, each with its own colour\./)
    expect(
      Object.values(doc().nodes)
        .filter((node) => node.mark)
        .map((node) => node.label.replace(/\s+/g, ' ').trim())
        .sort(),
    ).toEqual(['Mail stream', 'Monitor', 'Month-end', 'Partner', 'Task board'])
  })

  it('in every scenario each piece of work wears one mark from the first marked shape it leaves to its end', () => {
    const graph = factoryGraph()
    const marked = new Set(markedStations(doc(), graph.stations).keys())
    const runs = everyRun()
    expect(runs.length).toBeGreaterThanOrEqual(10)
    const changed: string[] = []
    let followed = 0
    for (const { name, run } of runs) {
      const marks = carriedMarks(run, graph, marked)
      /** What each item wears where the record has come to, and whether it has left a marked shape. */
      const worn = new Map<number, StationId | null>()
      for (const span of run.spans) {
        if (span.via !== undefined) continue
        const before = worn.get(span.item) ?? null
        const now = marks.at(span.item, span.start, drawnIn(span))
        const from = leftBy(span)
        // The first marked shape it leaves: from that hop on it wears that shape's mark.
        if (before === null && from !== undefined && marked.has(from) && now !== from && run.items[span.item].parent === null) {
          changed.push(`${name}: item ${span.item} left ${from} wearing ${now}`)
        }
        if (before !== null && now !== before) changed.push(`${name}: item ${span.item} wore ${before}, then ${now} at ${span.at}`)
        if (before === null && now !== null) followed++
        worn.set(span.item, now)
      }
    }
    expect(changed.slice(0, 8)).toEqual([])
    expect(followed).toBeGreaterThan(50)
  })

  it('the legend names only shapes that work of the run started at: "from Partner" and never "from Task board" for Partner’s work', () => {
    const lines = everyRun().map(({ name, run }) => {
      const roots = new Set(run.items.filter((item) => item.parent === null).map((item) => item.id))
      const started = new Set<string>()
      const seen = new Set<number>()
      for (const span of run.spans) {
        if (span.via !== undefined || !roots.has(span.item) || seen.has(span.item)) continue
        seen.add(span.item)
        const at = leftBy(span) ?? span.at
        started.add((factoryGraph().stations.get(at)?.label ?? at).replace(/\s+/g, ' ').trim())
      }
      return { name, legend: legendOf(run), started: [...started] }
    })
    for (const { name, legend, started } of lines) expect(legend.filter((shape) => !started.includes(shape)), name).toEqual([])
    const weekend = lines.find(({ name }) => name === 'An approval that waits over a weekend (lead)')
    expect(weekend?.legend).toEqual(['Partner'])
  })
})

describe('after "Give every source its own colour" in Basic', () => {
  it('the marked shapes are the ones that send data on their own and no other: the block above the bar names only shapes data starts at', () => {
    resetApp(loadSample('event-pipeline')!)
    ui().setAppMode('basic')
    runCommand(MARK_SOURCES)
    const marked = Object.values(doc().nodes).flatMap((node) => (node.mark ? [node.id] : []))
    expect(marked.length).toBeGreaterThan(1)
    expect(marked.sort()).toEqual([...syncFlowTopology().sources].sort())
  })
})
