import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { FocusEvent, RefObject } from 'react'
import { baselineReader, engine, factoryGraph, formatClock, runReader, useRun } from '../../../../factory'
import type { FactoryGraph, Station } from '../../../../factory/engine/types'
import { PLAY_KEY } from '../../../../factory/words/playKey'
import { subDiagramsOf, trailOf } from '../../../../model/diagrams'
import { TONE_COLORS } from '../../../../model/factory'
import type { ArchDocument, DiagramContent, FactoryRun, ID, Seconds } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { EmptyState } from '../../../kit'
import { lineColor, toneColor } from '../charts/chartColor'
import { LineChart } from '../charts/LineChart'
import { markIn } from '../charts/ticks'
import { charts, timeAxis } from '../model/series'
import type { Chart, Line, TimeAxis } from '../model/series'
import { shapeName } from '../model/verdict'
import { selectStation } from '../session'

/**
 * The tab "Over time" of Results (docs/design/ai-factory-simulate.md, 3.6): four small charts side by side on
 * one time axis, for the run on the stage, with the run it is compared with as a dashed twin of every line.
 *
 * The lines are asked for once for each run that is ready and kept while the next one is being worked out.
 * What no new run comes for is read from the document as it is now: the name and the fill of the shape a line
 * stands for, and whether there is a factory to simulate at all. Nothing here reads the clock: the playhead of
 * each chart moves by itself (`Playhead`), so playing renders nothing in this file.
 */

const DAY = 86_400

const NO_RUN = `There is no run yet. Press ${PLAY_KEY} to play this scenario.`
const WORKING = 'Working it out…'

interface Drawn {
  run: FactoryRun
  /** The document the run is of: its lines go when another one comes onto the stage. */
  docId: ID
  /** The graph the run was worked out on. */
  graph: FactoryGraph
  charts: Chart[]
  /** Null for a run with nothing in it: there is nothing to draw. */
  axis: TimeAxis | null
}

/** What the document says now of what is drawn. */
interface Live {
  /** What to say in place of the charts; null when there is something to draw. */
  nothing: string | null
  /** For each line that stands for a shape: the line's id, the shape's fill ('' for none) and its name. */
  shapes: Array<[id: string, fill: string, name: string]>
}

/** The graph of the open inner diagram alone, kept for the document it was read from. */
let inner: { doc: ArchDocument; graph: FactoryGraph } | null = null

/**
 * The graph a run on the stage is worked out on, as the document is now: the whole document's, or the open
 * inner diagram's when the run is of that alone.
 */
function graphNow(doc: ArchDocument, alone: boolean): FactoryGraph {
  if (!alone || !doc.openDiagramId) return factoryGraph()
  if (inner === null || inner.doc !== doc) {
    try {
      inner = { doc, graph: engine.readFactory(doc, { root: doc.openDiagramId }) }
    } catch {
      return factoryGraph()
    }
  }
  return inner.graph
}

/**
 * Why there is nothing to draw over time, in the words the card has for it (3.8); null when there is. The
 * factory is read as it is now. `whole`: the run is of the factory as it is now, and not one that is being
 * worked out again.
 */
function nothingToDraw(run: FactoryRun, graph: FactoryGraph, whole: boolean): string | null {
  if (graph.stations.size === 0) return 'Nothing to simulate yet. Draw a factory, or open an example.'
  let takesPart = false
  for (const station of graph.stations.values()) if (station.role !== 'none') takesPart = true
  if (!takesPart) return 'Nothing here takes part in a run.'
  if (run.totals.started > 0 && run.ended > 0) return null
  // What a run of the factory as it was lacked is not said of the one that is on its way.
  if (!whole) return WORKING
  return run.totals.started > 0 ? 'This run takes no time, so there is nothing to draw over time.' : 'Nothing arrives in this scenario, so there is nothing to draw over time.'
}

/** The content of a diagram of the document, whichever diagram is open (`diagram` null: the main one). */
function contentOf(doc: ArchDocument, diagram: ID | null): DiagramContent | undefined {
  const trail = trailOf(doc)
  if (diagram === null) return trail.length === 0 ? doc : trail.find((frame) => frame.diagramId === null)
  if ((doc.openDiagramId ?? null) === diagram) return doc
  const inside = subDiagramsOf(doc)
  return trail.find((frame) => frame.diagramId === diagram) ?? (Object.hasOwn(inside, diagram) ? inside[diagram] : undefined)
}

/** The fill of the shape a station stands for; undefined when the shape cannot be found. */
function fillOf(doc: ArchDocument, station: Station | undefined): string | undefined {
  if (!station) return undefined
  const own = (content: DiagramContent | undefined) => (content && Object.hasOwn(content.nodes, station.nodeId) ? content.nodes[station.nodeId] : undefined)
  return (own(contentOf(doc, station.diagram)) ?? own(doc))?.style.fill
}

function watchTheme(changed: () => void): () => void {
  if (typeof MutationObserver === 'undefined') return () => {}
  const observer = new MutationObserver(changed)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  return () => observer.disconnect()
}

/** The dock's ground and its text colour as the theme has them now; empty where they cannot be read. */
function useGround(ref: RefObject<HTMLElement | null>): { ground: string; text: string } {
  const theme = useSyncExternalStore(
    watchTheme,
    () => document.documentElement.dataset.theme ?? '',
    () => '',
  )
  const [colors, setColors] = useState({ ground: '', text: '' })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const style = getComputedStyle(el)
    const ground = style.getPropertyValue('--bg-panel').trim()
    const text = style.getPropertyValue('--text').trim()
    setColors((was) => (was.ground === ground && was.text === text ? was : { ground, text }))
  }, [ref, theme])
  return colors
}

/** What the names under the charts are: the hours of the run, or its days. */
function namesUnder(axis: TimeAxis, sayMoment: (time: Seconds) => string): string | null {
  const labels = axis.ticks.filter((tick) => tick.at < axis.length).map((tick) => tick.label)
  if (labels.length === 0) return null
  if (labels[0].includes(':')) {
    // Hours of the clock: the run's own first and last moment, with their days once it runs past one.
    const [fromDay, from] = sayMoment(0).split(' ')
    const [toDay, to] = sayMoment(axis.length).split(' ')
    if (from === undefined || to === undefined) return 'The hours of the day.'
    return fromDay === toDay && axis.length < DAY ? `${from} to ${to}: the hours.` : `${fromDay} ${from} to ${toDay} ${to}: the hours.`
  }
  // Past a week the names of the days come round again: a first and a last would name one week of them.
  if (new Set(labels).size < labels.length) return 'The days of the week.'
  return labels.length === 1 ? `${labels[0]}: the day.` : `${labels[0]} to ${labels[labels.length - 1]}: the days.`
}

/** What stands under the charts, in one quiet line. */
function footWords(axis: TimeAxis, sayMoment: (time: Seconds) => string): string {
  const parts: string[] = []
  const names = namesUnder(axis, sayMoment)
  if (names !== null) parts.push(names)
  if (axis.nights.length > 0) parts.push('Shaded: outside office hours.')
  if (axis.marks.length > 0) parts.push('A mark under a chart: something the run notes; point at it.')
  parts.push('The upright line: the playhead. Click a chart to go to that moment.')
  return parts.join(' ')
}

/** What a mark says, as a sentence. */
function sentence(say: string): string {
  return /[.!?…]$/.test(say) ? say : `${say}.`
}

export function OverTime() {
  const root = useRef<HTMLDivElement>(null)
  const run = useRun((s) => s.run)
  const status = useRun((s) => s.status)
  const other = useRun((s) => s.comparing?.run ?? null)
  const alone = useRun((s) => s.alone)
  const docId = useDoc((s) => s.doc.id)
  const [rule, setRule] = useState<{ slice: number; by: 'pointer' | 'keys' } | null>(null)

  // Asked once for each run that is ready, and again when the record it is compared with is whole.
  const fresh = useMemo((): Drawn | null => {
    if (!run || status !== 'ready') return null
    const reader = runReader()
    if (!reader) return null
    const { doc } = useDoc.getState()
    const graph = graphNow(doc, alone)
    if (!(run.totals.started > 0) || !(run.ended > 0)) return { run, docId: doc.id, graph, charts: [], axis: null }
    const twin = other ? baselineReader() : null
    return { run, docId: doc.id, graph, charts: charts(run, reader, graph, other && twin ? { run: other, reader: twin } : null), axis: timeAxis(run, graph) }
  }, [run, status, other, alone])
  // While the next run is being worked out the last lines stay (3.8). They go when their run is dropped, and
  // with their document when another one comes onto the stage: its first run is not this factory's next one.
  const [last, setLast] = useState(fresh)
  const gone = !run || (last !== null && last.docId !== docId)
  if (fresh !== null) {
    if (fresh !== last) setLast(fresh)
  } else if (last !== null && gone) setLast(null)
  const drawn = fresh ?? (gone ? null : last)

  // What the document says of what is drawn, as one string. No new run comes for a shape that is renamed or
  // recoloured, or for a note added to an empty diagram, so the names, the fills and whether there is a factory
  // at all are read from the document as it is now; a shape that is only moved draws nothing again.
  const whole = status === 'ready'
  const said = useDoc(
    useCallback(
      (s: { doc: ArchDocument }) => {
        if (!drawn) return ''
        const graph = graphNow(s.doc, alone)
        const live: Live = { nothing: nothingToDraw(drawn.run, graph, whole), shapes: [] }
        for (const chart of drawn.charts) {
          for (const line of chart.lines) {
            if (line.at === undefined) continue
            // A shape that is gone since keeps the name and the fill it had.
            const station = graph.stations.get(line.at)
            live.shapes.push([line.id, fillOf(s.doc, station ?? drawn.graph.stations.get(line.at)) ?? '', station ? shapeName(graph, line.at) : line.name])
          }
        }
        return JSON.stringify(live)
      },
      [drawn, alone, whole],
    ),
  )
  const live = useMemo((): Live => (said === '' ? { nothing: null, shapes: [] } : (JSON.parse(said) as Live)), [said])

  // The charts as they are shown: each line of a shape under the name the shape has now.
  const shown = useMemo(() => {
    const names = new Map(live.shapes.map(([id, , name]) => [id, name]))
    return (drawn?.charts ?? []).map((chart) => {
      const lines = chart.lines.map((line) => {
        const name = line.at === undefined ? undefined : names.get(line.id)
        return name === undefined || name === line.name ? line : { ...line, name }
      })
      return lines.every((line, i) => line === chart.lines[i]) ? chart : { ...chart, lines }
    })
  }, [drawn, live])

  const { ground, text } = useGround(root)
  const colors = useMemo(() => {
    const ink = text || 'currentColor'
    const fills = new Map(live.shapes.map(([id, fill]) => [id, fill]))
    const out: Record<string, Record<string, string>> = {}
    for (const chart of drawn?.charts ?? []) {
      const byLine: Record<string, string> = {}
      for (const line of chart.lines) {
        byLine[line.id] = line.at !== undefined ? lineColor(fills.get(line.id) || undefined, ground, ink) : line.tone !== undefined ? toneColor(TONE_COLORS[line.tone], ground, ink) : ink
      }
      out[chart.id] = byLine
    }
    return out
  }, [drawn, live, ground, text])

  const onRule = useCallback((slice: number | null, by: 'pointer' | 'keys') => {
    setRule((was) => {
      // The pointer leaving takes the pointer's rule away, the keyboard leaving the keys': never each other's.
      if (slice === null) return was !== null && was.by === by ? null : was
      return was !== null && was.slice === slice && was.by === by ? was : { slice, by }
    })
  }, [])
  const onSeek = useCallback((time: Seconds) => useRun.getState().seek(time), [])
  const onName = useCallback((line: Line) => {
    if (line.at !== undefined) selectStation(line.at)
  }, [])
  const clock = drawn?.run ?? null
  const sayMoment = useCallback((time: Seconds) => (clock ? formatClock(clock, time) : ''), [clock])
  // The chart that takes the keyboard is brought into view. Where three charts fit, the fourth starts at the
  // very edge of the row, and a browser does not scroll sideways by itself for a box it counts as partly seen.
  const intoView = useCallback((e: FocusEvent<HTMLDivElement>) => {
    const row = e.currentTarget
    if (!(e.target instanceof HTMLElement) || e.target.parentElement !== row) return
    const chart = e.target.getBoundingClientRect()
    const within = row.getBoundingClientRect()
    // Not for a part of a px: three charts of a third each do not add up to the row to the last decimal.
    if (chart.left < within.left - 0.5) row.scrollLeft -= within.left - chart.left
    else if (chart.right > within.right + 0.5) row.scrollLeft += chart.right - within.right
  }, [])

  if (!drawn || live.nothing !== null || !drawn.axis) {
    const words = drawn ? (live.nothing ?? WORKING) : run ? WORKING : NO_RUN
    return (
      <div ref={root} className="sim-dock-charts">
        <div className="sim-dock-nothing" data-testid="sim-dock-nothing">
          <EmptyState title={words} />
        </div>
      </div>
    )
  }

  const { axis } = drawn
  const slices = shown.reduce((most, chart) => chart.lines.reduce((m, line) => Math.max(m, line.values.length), most), 0)
  const at = rule !== null && slices > 0 ? Math.min(rule.slice, slices - 1) : null
  const moment = at === null ? null : sayMoment(((at + 0.5) / slices) * axis.length)
  // With the rule on the slice of a mark the line says what the run notes there, and when: a slice is wider than a moment.
  const mark = at === null ? undefined : markIn(axis.marks, axis.length, at, slices)
  const noted = mark ? (sayMoment(mark.at) === moment ? `: ${sentence(mark.say)}` : `. ${sayMoment(mark.at)}: ${sentence(mark.say)}`) : '.'
  return (
    <>
      <div ref={root} className="sim-dock-charts" data-testid="sim-dock-charts" onFocus={intoView}>
        {shown.map((chart, i) => (
          <LineChart
            key={chart.id}
            chart={chart}
            axis={axis}
            colors={colors[chart.id] ?? {}}
            rule={rule?.slice ?? null}
            onRule={onRule}
            onSeek={onSeek}
            onName={onName}
            sayMoment={sayMoment}
            first={i === 0}
          />
        ))}
      </div>
      <p className="sim-dock-foot" data-testid="sim-dock-foot">
        {moment === null
          ? footWords(axis, sayMoment)
          : `${moment}${noted} ${rule?.by === 'keys' ? 'Enter moves the playhead there.' : 'Click to move the playhead there.'}`}
      </p>
    </>
  )
}
