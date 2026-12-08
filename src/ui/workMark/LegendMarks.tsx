import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { Color } from '../../model/types'
import type { StageMark } from '../../scene/factory/stageMarks'
import { FROM, fromShape, groupsCounted, LEGEND_GROUPS, LEGEND_MARKS, marksCounted, moreMarks, shapeNamed } from '../../workMark/words'
import { cx, Tooltip } from '../kit'
import { MarkTile } from './MarkTile'
import { MARK_ROW_HEIGHT, marksShown } from './marksRoom'
import './legendMarks.css'

/** Kept free between the last mark of a row and the count of the rest, in px. */
const BEFORE_COUNT = 8

/**
 * One mark as the legend says it: its tile, "from" and the shape it comes from. `close`: the name alone, where
 * the marks stand in rows that begin with the one word "from"; the line still says all of it to who cannot see it.
 */
function MarkLine({ mark, close, unseen }: { mark: StageMark; close?: boolean; unseen?: boolean }) {
  return (
    <span
      className="factory-legend__kind"
      role="listitem"
      data-mark={mark.id}
      data-unseen={unseen ? '' : undefined}
      aria-hidden={unseen || undefined}
      aria-label={close ? fromShape(mark.name) : undefined}
    >
      <MarkTile mark={mark} />
      <span className="factory-legend__kind-name">{close ? shapeNamed(mark.name) : fromShape(mark.name)}</span>
    </span>
  )
}

/**
 * The legend's lines for marks, under the kinds of work: each mark as its tile (its colour, in its form, with
 * its glyph), and the shape it comes from ("from Month-end"), so that a colour explains itself to a person who
 * did not set it. Drawn with the legend's own lines and names (ui/factory/legend.css).
 */
export function LegendMarks({ marks }: { marks: readonly StageMark[] }) {
  return (
    <div className="factory-legend__kinds" role="list" aria-label={LEGEND_MARKS} data-testid="legend-marks">
      {marks.map((mark) => (
        <MarkLine key={mark.id} mark={mark} />
      ))}
    </div>
  )
}

/**
 * What the legend says in place of lines it has no room for, one rule for everything it folds:
 * how many there are, with the whole list one pointing or one Tab away, each on a line of its
 * own (`all`). `named`: what the count stands for, in words, for who cannot see the list.
 */
function Counted({ says, named, all, testid }: { says: string; named: string; all: ReactNode; testid: string }) {
  return (
    <Tooltip content={<span className="legend-marks__all">{all}</span>} side="top">
      <span className="legend-marks__count" role="listitem" tabIndex={0} data-testid={testid} aria-label={`${says}: ${named}`}>
        {says}
      </span>
    </Tooltip>
  )
}

/**
 * The count of the marks that are not drawn: its list is every mark, as the legend says it where it has the
 * room. `counted`: the marks the count stands for.
 */
function MarksCount({ marks, counted, says }: { marks: readonly StageMark[]; counted: readonly StageMark[]; says: string }) {
  const all = marks.map((mark) => (
    <span key={mark.id} className="legend-marks__one">
      <MarkTile mark={mark} />
      {fromShape(mark.name)}
    </span>
  ))
  return <Counted says={says} named={counted.map((mark) => fromShape(mark.name)).join(', ')} all={all} testid="legend-marks-count" />
}

/**
 * The marks where the card holds more than its room: side by side in `rows` rows of
 * their own, outside what scrolls, each whole or not drawn; the rest is counted at the end of the last row
 * ("and 5 more"), and the count says the whole list. A mark's line is never cut by the card and never hidden
 * unsaid: the block of what work waits for gives way before it (Legend.tsx). The word "from" stands once,
 * before the first: said with every name it would take the room of one mark in three.
 */
export function CloseMarks({ marks, rows, width }: { marks: readonly StageMark[]; rows: number; width: number }) {
  const list = useRef<HTMLDivElement>(null)
  const count = useRef<HTMLSpanElement>(null)
  /** What the answer depends on: asked again when the marks, their rows or the card's width are others. */
  const fit = `${rows}|${width}|${marks.map((mark) => `${mark.id}:${mark.name}`).join(',')}`
  const [found, setFound] = useState<{ fit: string; shown: number } | null>(null)
  const shown = found !== null && found.fit === fit ? found.shown : marks.length
  const rest = marks.length - shown

  // Every mark is laid out, seen or not, so one look at where each stands says how many are whole in the rows.
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    const boxes = [...el.querySelectorAll<HTMLElement>('[data-mark]')].map((line) => ({ top: line.offsetTop, right: line.offsetLeft + line.offsetWidth }))
    const now = marksShown(boxes, rows, el.clientWidth, (count.current?.offsetWidth ?? 0) + BEFORE_COUNT)
    // Never more than was found for these marks: the count grows a digit wider, and must not come and go.
    if (now < shown) setFound({ fit, shown: now })
  }, [fit, rows, shown])

  return (
    <div
      ref={list}
      className="factory-legend__kinds legend-marks--close"
      role="list"
      aria-label={LEGEND_MARKS}
      data-testid="legend-marks"
      data-rows={rows}
      style={{ maxHeight: rows * MARK_ROW_HEIGHT }}
    >
      <span className="legend-marks__from" aria-hidden="true">
        {`${FROM} `}
      </span>
      {marks.map((mark, index) => (
        <MarkLine key={mark.id} mark={mark} close unseen={index >= shown} />
      ))}
      <span ref={count} className="legend-marks__rest" style={{ top: (rows - 1) * MARK_ROW_HEIGHT }} data-unseen={rest > 0 ? undefined : ''}>
        {rest > 0 ? (
          <MarksCount marks={marks} counted={marks.slice(shown)} says={moreMarks(rest)} />
        ) : (
          // Laid out and never seen while every mark is drawn: the widest the count can be, to keep its room free.
          // Its words are the stylesheet's to print, so that the page does not hold a count that is not said.
          <span className="legend-marks__count legend-marks__twin" data-says={moreMarks(marks.length)} aria-hidden="true" />
        )}
      </span>
    </div>
  )
}

/**
 * The marks on the title's line, where the room has no row for them at all (a view's card leaves the legend its
 * title's line and the block of what work waits for): how many there are, and the whole list in its tooltip.
 */
export function TopMarks({ marks }: { marks: readonly StageMark[] }) {
  return (
    <span className="legend-marks__top" role="list" aria-label={LEGEND_MARKS} data-testid="legend-marks-top">
      <MarksCount marks={marks} counted={marks} says={marksCounted(marks.length)} />
    </span>
  )
}

/** A group of a lens as the count of its folded list names it: its ring's colour (null: it has none) and what its line says. */
export interface FoldedGroup {
  id: string
  color: Color | null
  says: string
}

/**
 * The groups of the lens on the title's line, where the marks' rows leave the lens's list no whole line:
 * how many the list holds, and the list in the count's tooltip, as the marks' own count
 * does. The ring before each group is the legend's own (`factory-legend__swatch` of ui/factory/legend.css).
 * `also`: what the lens says under its groups (its sentences, what it found): the list held them, so the count
 * lists them after the groups, each on a line of its own. Figures of a run are not lost with the list's room.
 */
export function TopGroups({ groups, also }: { groups: readonly FoldedGroup[]; also: readonly string[] }) {
  const listed = groups.map((group) => (
    <span key={group.id} className="legend-marks__one">
      <span
        className={cx('factory-legend__swatch', group.color === null && 'factory-legend__swatch--none')}
        style={group.color === null ? undefined : ({ '--swatch': group.color } as CSSProperties)}
        aria-hidden="true"
      />
      {group.says}
    </span>
  ))
  const said = also.map((line, index) => <span key={`also:${index}`}>{line}</span>)
  return (
    <span className="legend-marks__top" role="list" aria-label={LEGEND_GROUPS} data-testid="legend-groups-top">
      {/* In the name the parts are joined by "; ": a sentence gives its full stop up to it. */}
      <Counted
        says={groupsCounted(groups.length)}
        named={[...groups.map((group) => group.says), ...also.map((line) => line.replace(/\.$/, ''))].join('; ')}
        all={[...listed, ...said]}
        testid="legend-groups-count"
      />
    </span>
  )
}
