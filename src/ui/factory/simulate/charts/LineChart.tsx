import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent, RefObject } from 'react'
import { useRun } from '../../../../factory'
import type { Seconds } from '../../../../model/types'
import { Tooltip } from '../../../kit'
import type { Chart, Line, TimeAxis } from '../model/series'
import { largestOf, linearScale } from './scale'
import { markIn, namedTicks, sayValue, spread, valueTicks } from './ticks'

/**
 * One small chart of the Results dock (docs/design/ai-factory-simulate.md, 3.6 and 10.1): its title, one value
 * axis that starts at zero, a line for each `Line` with the same line of the compared run dashed in the same
 * colour, each line named at its end with its last value (there is no legend box), and under it the time axis:
 * the days or the hours, the nights shaded, a tick for every mark of the run. Pointing at the plot or at the time
 * axis asks for the rule; with the rule on the slice of a mark, the read-out says what the mark is.
 *
 * It is sized by its container and drawn in SVG, a pixel to a unit. Nothing in it animates but the playhead,
 * and the playhead is moved by `Playhead` alone: a tick of the clock renders nothing here.
 */

/** The plot before it has been measured, and where nothing can be (a test without a layout). */
const UNMEASURED = { width: 240, height: 96 }
/** Room above the top of the value axis and under its foot, so that a line at either end is drawn whole. */
const HEAD = 6
const FOOT = 1
/** The height of a name at the end of a line, and of a value at the rule. */
const NAME = 13
/** The height of the strip under the plot that holds the time axis. */
export const TIME_STRIP = 16
/** From this share of the plot's width on, the values at the rule are written to its left. */
const TURN = 0.55

/** What a chart says in place of its lines when it has none. */
const NO_LINES: Readonly<Record<Chart['id'], string>> = {
  waiting: 'Nothing waited in line in this run.',
  arrived: 'Nothing arrived in this run.',
  leadTime: 'Nothing finished in this run.',
  spent: 'Nothing was spent in this run.',
}

export interface LineChartProps {
  chart: Chart
  axis: TimeAxis
  /** The colour each line is drawn in, by the line's id. A line that is not named is drawn in the text colour. */
  colors: Readonly<Record<string, string>>
  /** The slice of the run the rule stands at, the same in every chart of the row; null when there is no rule. */
  rule: number | null
  /** Asks for the rule at a slice, or for none. `by` tells a rule that follows the pointer from one moved with the keys. */
  onRule: (slice: number | null, by: 'pointer' | 'keys') => void
  /** A click on the plot, or Enter: the playhead goes to this moment. */
  onSeek: (time: Seconds) => void
  /** A click on the name of a line that stands for a shape. */
  onName?: (line: Line) => void
  /** How a moment of the run is said: "Wed 14:20". */
  sayMoment: (time: Seconds) => string
  /** The chart that takes the keyboard when the dock is asked to. */
  first?: boolean
}

function lastOf(values: readonly number[]): number {
  return values.length > 0 ? values[values.length - 1] : 0
}

/**
 * What the compared run's line comes to, for the "was" at a line's end: that run's own word for it (`twinLast`,
 * made as `last` is, so that it is the number the card has), else the last value of the twin. Null with no twin.
 */
function wasOf(line: Line, unit: Chart['unit']): string | null {
  return line.twinLast ?? (line.twin ? sayValue(lastOf(line.twin), unit) : null)
}

/** The size of an element in whole px, kept up to date. */
function useSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState(UNMEASURED)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const box = el.getBoundingClientRect()
      const width = Math.round(box.width)
      const height = Math.round(box.height)
      if (width > 0 && height > 0) setSize((was) => (was.width === width && was.height === height ? was : { width, height }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  return size
}

/**
 * The playhead of a chart: one upright line. It reads the time through a subscription to the run's store and
 * is moved by a transform set on the element itself, so that the clock never makes React render. While the run
 * plays it glides from one published moment to the next (the stylesheet takes the glide away where less motion
 * is asked for: the line then moves by steps).
 */
export const Playhead = memo(function Playhead({ length, width }: { length: Seconds; width: number }) {
  const line = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = line.current
    if (!el) return
    const place = (time: Seconds, playing: boolean) => {
      const share = length > 0 && Number.isFinite(time) ? Math.min(1, Math.max(0, time / length)) : 0
      el.style.transform = `translateX(${(share * width).toFixed(2)}px)`
      el.classList.toggle('sim-dock-chart__playhead--gliding', playing)
    }
    const now = useRun.getState()
    place(now.time, now.playing)
    return useRun.subscribe((state, before) => {
      if (state.time !== before.time || state.playing !== before.playing) place(state.time, state.playing)
    })
  }, [length, width])
  return <div ref={line} className="sim-dock-chart__playhead" aria-hidden="true" />
})

/** A dash in a line's colour: what ties a name or a value to its line. */
function Dash({ color }: { color: string }) {
  return <span className="sim-dock-chart__dash" style={{ background: color }} aria-hidden="true" />
}

/**
 * What the number named at a line's end is of, in the chart whose lines end elsewhere. A lead-time line ends on
 * what finished last, and the number at its end is the lead time of the whole run, the card's number
 * (`Line.last`): the name says so, "Typical, whole run", with the number under it. At the rule a line is
 * called by its name alone, since the value there is the moment's.
 */
const NUMBER_OF: Partial<Record<Chart['id'], string>> = { leadTime: 'whole run' }

/**
 * What stands at the end of a line: a dash in its colour, its name and its last value. `under`: the value goes
 * on a second line with the compared run's last value after it ("146 was 211"), so that the name keeps its room.
 * `of`: what the value is of, where it is not the value the line ends at.
 */
function NameWords({ line, under, was, color, of }: { line: Line; under: boolean; was: string | null; color: string; of?: string }) {
  return (
    <>
      <span className="sim-dock-chart__name-row">
        <Dash color={color} />
        <span className="sim-dock-chart__name-text">
          {line.name}
          {of !== undefined && <span className="sim-dock-chart__name-of">, {of}</span>}
        </span>
        {!under && <span className="sim-dock-chart__name-value">{line.last}</span>}
      </span>
      {under && (
        <span className="sim-dock-chart__name-row sim-dock-chart__name-row--under">
          <span className="sim-dock-chart__name-value">{line.last}</span>
          {was !== null && <span className="sim-dock-chart__name-was">was {was}</span>}
        </span>
      )}
    </>
  )
}

export const LineChart = memo(function LineChart({ chart, axis, colors, rule, onRule, onSeek, onName, sayMoment, first }: LineChartProps) {
  const plot = useRef<HTMLDivElement>(null)
  /** The slice the pointer is at, while it is over the plot or the time axis: where its rule stands. */
  const pointed = useRef<number | null>(null)
  const { width, height } = useSize(plot)
  const [focused, setFocused] = useState(false)
  const { unit, lines } = chart
  const slices = lines.reduce((most, line) => Math.max(most, line.values.length), 0)
  // While two runs are compared a name takes two lines where the plot is tall enough for all of them; where it
  // is not, the names stay on one line and the compared run's values are read at the rule. A name that says what
  // its number is of takes two lines as well, so that it is no wider than a name with its value beside it.
  const numberOf = NUMBER_OF[chart.id]
  const under = (numberOf !== undefined || lines.some((line) => line.twin !== undefined)) && height >= lines.length * 2 * NAME
  const nameHeight = under ? 2 * NAME : NAME
  const colorOf = (line: Line) => colors[line.id] ?? 'currentColor'

  // Everything that depends on the values and the size alone: worked out once for both, not for every move of the rule.
  const drawn = useMemo(() => {
    const scale = linearScale(Math.max(largestOf(lines.flatMap((line) => [line.values, line.twin])), largestOf([chart.levels?.map((level) => level.value)])), unit)
    const yOf = (value: number) => HEAD + (1 - scale.share(value)) * Math.max(0, height - HEAD - FOOT)
    const pathOf = (values: readonly number[]) => {
      let d = ''
      for (let i = 0; i < values.length; i++) {
        d += `${i === 0 ? 'M' : 'L'}${(((i + 0.5) / values.length) * width).toFixed(1)} ${yOf(values[i]).toFixed(1)}`
      }
      return d
    }
    return {
      yOf,
      paths: lines.map((line) => ({ id: line.id, d: pathOf(line.values), twin: line.twin ? pathOf(line.twin) : null })),
      values: valueTicks(scale.top, unit, height).map((value) => ({ value, y: yOf(value), say: sayValue(value, unit) })),
      // The first line of a name stands level with the end of its line.
      ends: spread(
        lines.map((line) => yOf(lastOf(line.values)) - NAME / 2),
        nameHeight,
        height,
      ),
    }
  }, [chart, lines, unit, width, height, nameHeight])

  const xOf = (time: Seconds) => (axis.length > 0 ? Math.min(1, Math.max(0, time / axis.length)) * width : 0)
  const named = useMemo(() => new Set(namedTicks(axis.ticks, axis.length, width)), [axis, width])

  /** The middle of a slice, as a moment of the run. */
  const momentOf = (slice: number): Seconds => (slices > 0 ? ((slice + 0.5) / slices) * axis.length : 0)
  const sliceUnder = (e: { clientX: number; currentTarget: Element }): number | null => {
    const box = e.currentTarget.getBoundingClientRect()
    if (!(box.width > 0) || slices === 0) return null
    return Math.min(slices - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * slices)))
  }
  // The plot and the time axis under it are one place to point at: the same left edge and the same width.
  const point = (e: { clientX: number; currentTarget: Element }) => {
    pointed.current = sliceUnder(e)
    onRule(pointed.current, 'pointer')
  }
  const unpoint = () => {
    pointed.current = null
    onRule(null, 'pointer')
  }
  const click = (e: { clientX: number; currentTarget: Element }) => {
    // The playhead lands on the rule. A click is given in whole px where the pointer's moves are not, so the
    // slice worked out again from the click can be the one beside the rule: the pointer's own slice is taken.
    const slice = pointed.current ?? sliceUnder(e)
    if (slice !== null) onSeek(momentOf(Math.min(slice, slices - 1)))
  }

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || slices === 0) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      e.stopPropagation()
      // With no rule yet the keys start from the playhead.
      const { time } = useRun.getState()
      const from = rule ?? Math.min(slices - 1, Math.max(0, Math.floor((axis.length > 0 ? time / axis.length : 0) * slices)))
      onRule(Math.min(slices - 1, Math.max(0, from + (e.key === 'ArrowRight' ? 1 : -1))), 'keys')
    } else if (e.key === 'Enter' && rule !== null) {
      e.preventDefault()
      e.stopPropagation()
      onSeek(momentOf(rule))
    }
  }

  const onBlur = (e: FocusEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return
    setFocused(false)
    onRule(null, 'keys')
  }

  const at = rule !== null && rule < slices ? rule : null
  const ruleX = at === null ? 0 : ((at + 0.5) / slices) * width
  const valueAt = (line: Line, slice: number) => {
    const twin = line.twin?.[slice]
    return `${sayValue(line.values[slice] ?? 0, unit)}${twin === undefined ? '' : `, was ${sayValue(twin, unit)}`}`
  }
  const tags =
    at === null
      ? []
      : spread(
          lines.map((line) => drawn.yOf(line.values[at] ?? 0) - NAME / 2),
          NAME,
          height,
        )
  // What the run notes in the slice of the rule: said with the values, since a mark is too small to read by
  // itself, and with its own moment where that is not the rule's (a slice is wider than a moment).
  const mark = at === null ? undefined : markIn(axis.marks, axis.length, at, slices)
  const noted = !mark || at === null ? '' : sayMoment(mark.at) === sayMoment(momentOf(at)) ? `. ${mark.say}` : `. ${sayMoment(mark.at)}: ${mark.say}`
  const said =
    at === null || !focused ? '' : `${sayMoment(momentOf(at))}: ${lines.map((line) => `${line.name} ${valueAt(line, at)}`).join('; ')}${chart.more ? `; ${chart.more}` : ''}${noted}`

  return (
    <section
      className="sim-dock-chart"
      data-chart={chart.id}
      data-sim-dock-first={first ? '' : undefined}
      role="group"
      aria-roledescription="chart"
      aria-label={chart.more ? `${chart.title}, ${chart.more}` : chart.title}
      aria-keyshortcuts="ArrowLeft ArrowRight Enter"
      tabIndex={0}
      // One of the kit's controls as far as the keyboard goes: Esc hands it back to the stage (docs/ui-kit.md, 2).
      data-k-control=""
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        if (e.target === e.currentTarget) setFocused(true)
      }}
      onBlur={onBlur}
    >
      <h3 className="sim-dock-chart__title">
        {chart.title}
        {chart.more && <span className="sim-dock-chart__more">{chart.more}</span>}
      </h3>
      {lines.length === 0 ? (
        <p className="sim-dock-chart__none">{NO_LINES[chart.id]}</p>
      ) : (
        <div className="sim-dock-chart__frame">
          <div className="sim-dock-chart__values" aria-hidden="true">
            {/* The widest value, unseen, gives the column its width; the values themselves stand at their heights. */}
            <span className="sim-dock-chart__value sim-dock-chart__value--sizer">{drawn.values.reduce((widest, tick) => (tick.say.length > widest.length ? tick.say : widest), '')}</span>
            {drawn.values.map((tick) => (
              <span key={tick.value} className="sim-dock-chart__value" style={{ top: tick.y }}>
                {tick.say}
              </span>
            ))}
          </div>
          <div
            ref={plot}
            className="sim-dock-chart__plot"
            onPointerMove={point}
            onPointerLeave={unpoint}
            onClick={click}
          >
            <svg className="sim-dock-chart__svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
              {axis.nights.map(([from, to]) => (
                <rect key={from} className="sim-dock-chart__night" x={xOf(from)} y={0} width={Math.max(0, xOf(to) - xOf(from))} height={height} />
              ))}
              {drawn.values.map((tick) => (
                <line key={tick.value} className={tick.value === 0 ? 'sim-dock-chart__grid sim-dock-chart__grid--foot' : 'sim-dock-chart__grid'} x1={0} x2={width} y1={tick.y} y2={tick.y} />
              ))}
              {chart.levels?.map((level) => (
                <line key={`${level.value} ${level.say}`} className="sim-dock-chart__level" x1={0} x2={width} y1={drawn.yOf(level.value)} y2={drawn.yOf(level.value)} />
              ))}
              {drawn.paths.map(
                (path, i) => path.twin !== null && <path key={path.id} className="sim-dock-chart__line sim-dock-chart__line--twin" d={path.twin} stroke={colorOf(lines[i])} data-line={path.id} />,
              )}
              {drawn.paths.map((path, i) => (
                <path key={path.id} className="sim-dock-chart__line" d={path.d} stroke={colorOf(lines[i])} data-line={path.id} />
              ))}
              {at !== null && lines.map((line) => <circle key={line.id} className="sim-dock-chart__dot" cx={ruleX} cy={drawn.yOf(line.values[at] ?? 0)} r={2.5} fill={colorOf(line)} />)}
            </svg>
            {chart.levels?.map((level) => (
              <span key={`${level.value} ${level.say}`} className="sim-dock-chart__level-name" style={{ top: drawn.yOf(level.value) }}>
                {level.say}
              </span>
            ))}
            <Playhead length={axis.length} width={width} />
            {at !== null && (
              <>
                <div className="sim-dock-chart__rule" style={{ transform: `translateX(${ruleX.toFixed(1)}px)` }} />
                {lines.map((line, i) => (
                  <span
                    key={line.id}
                    className={ruleX > width * TURN ? 'sim-dock-chart__tag sim-dock-chart__tag--left' : 'sim-dock-chart__tag'}
                    style={{ left: ruleX, top: tags[i] }}
                  >
                    <Dash color={colorOf(line)} />
                    {valueAt(line, at)}
                  </span>
                ))}
              </>
            )}
          </div>
          <div className="sim-dock-chart__names">
            {/* The names once more, unseen and in a column, give the column its width; the seen ones stand at the ends of their lines. */}
            <div className="sim-dock-chart__names-sizer" aria-hidden="true">
              {lines.map((line) => (
                <span key={line.id} className="sim-dock-chart__name">
                  <NameWords line={line} under={under} was={wasOf(line, unit)} color={colorOf(line)} of={numberOf} />
                </span>
              ))}
            </div>
            {lines.map((line, i) => {
              const words = <NameWords line={line} under={under} was={wasOf(line, unit)} color={colorOf(line)} of={numberOf} />
              return line.at !== undefined && onName ? (
                <Tooltip key={line.id} content={`Select ${line.name}`} side="left">
                  <button
                    type="button"
                    className="sim-dock-chart__name sim-dock-chart__name--placed sim-dock-chart__name--shape"
                    style={{ top: drawn.ends[i] }}
                    // Tab goes from chart to chart; a name is for the pointer, and a click leaves the keyboard where it was.
                    tabIndex={-1}
                    data-k-control=""
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onName(line)}
                  >
                    {words}
                  </button>
                </Tooltip>
              ) : (
                <span key={line.id} className="sim-dock-chart__name sim-dock-chart__name--placed" style={{ top: drawn.ends[i] }}>
                  {words}
                </span>
              )
            })}
          </div>
          <svg
            className="sim-dock-chart__time"
            width={width}
            height={TIME_STRIP}
            viewBox={`0 0 ${width} ${TIME_STRIP}`}
            onPointerMove={point}
            onPointerLeave={unpoint}
            onClick={click}
          >
            {axis.ticks.map((tick, i) => (
              <g key={tick.at} aria-hidden="true">
                <line className="sim-dock-chart__tick" x1={xOf(tick.at)} x2={xOf(tick.at)} y1={0} y2={4} />
                {named.has(i) && (
                  <text className="sim-dock-chart__tick-name" x={xOf(tick.at) + 2} y={TIME_STRIP - 3}>
                    {tick.label}
                  </text>
                )}
              </g>
            ))}
            {axis.marks.map((mark) => (
              // Pointing at a mark puts the rule on its slice, and the line under the charts then says what it is.
              <path key={mark.at} className="sim-dock-chart__mark" role="img" aria-label={`${sayMoment(mark.at)}: ${mark.say}`} d={`M${(xOf(mark.at) - 3.5).toFixed(1)} 0h7l-3.5 5.5z`} />
            ))}
          </svg>
        </div>
      )}
      <p className="sim-dock-chart__said" role="status" aria-live="polite">
        {said}
      </p>
    </section>
  )
})
