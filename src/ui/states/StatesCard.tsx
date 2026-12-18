import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { FORM_GRID, FORMS, PLATE_RADIUS } from '../../cornerMark/forms'
import type { FormName } from '../../cornerMark/forms'
import type { StatesKey } from '../../cornerMark/key'
import { INK_DARK, INK_LIGHT } from '../../model/colors'
import { usePartOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { LEGEND_GAP, LEGEND_LINE } from '../factory/legendContent'
import { cardRoom, keyWithRoom } from './room'
import type { StageBox } from './room'
import { pressRow } from './press'
import { formData, markOfRow, rowOn, sameKey, statesOnStage } from './rows'
import { moreSaid, rowSaid, STATES_TITLE } from './words'
import './states.css'

/**
 * The card "States": the key to the marks that the shapes of the stage wear at their bottom left. One row a
 * state: its mark, the word and how many shapes have it (./rows.ts, ./words.ts). It stands at the bottom left
 * of the stage, above the row of the playback bar, only while a shape that the stage draws has a state: a
 * drawing with no state mounts nothing. It counts the shapes as the stage draws them: while a story is told, a
 * shape counts under the state that the steps told so far give it.
 *
 * A row is a button: a press shows only the shapes of that state (./press.ts), a press on another row those
 * of that one, and a press on the row that is on, or Escape, shows everything again. Which row is on is read
 * from what a person shows alone, so the row is on for whoever shows exactly those shapes and off whenever
 * everything shows again. While a row is on the card keeps a row for every state that is there, so that
 * another can be pressed; any other part that is shown alone it counts as the stage draws it.
 *
 * It says that it floats on the stage (`data-stage-bar`), so whatever keeps off the cards of the stage keeps
 * off it: the names of the shapes, the bar over a selection, and the legend, which stands on top of it.
 *
 * Its lower edge never moves. Where the card of the open view reaches far down its column (a low window), the
 * card shows the rows that have room under it, with the legend's title line kept above them, and counts the
 * other states in its last line; where not even one row and that line have room it is away, and back when
 * they have (./room.ts).
 */

/**
 * The card of the open view (src/ui/factory/StageCard.tsx): it stands at the top of this card's column and is the
 * one thing this card ends under. It reads nothing of the stage itself, and whatever does read the bars of the
 * stage for its own place keeps off this card by itself: so no two of them answer each other.
 */
const VIEW_CARD = '[data-testid="stage-card"]'
/** The legend, where the open view has one: the line of its title is kept free above the card. */
const LEGEND = '.factory-legend'

const MIDDLE = FORM_GRID / 2

/** The mark of a row as a shape wears it on the stage: the light plate and the form in ink, in the same two tones on every theme. */
function Mark({ form }: { form: FormName }) {
  return (
    <svg className="states-card__mark" viewBox={`0 0 ${FORM_GRID} ${FORM_GRID}`} aria-hidden="true" data-form={form}>
      <circle className="states-card__plate" cx={MIDDLE} cy={MIDDLE} r={PLATE_RADIUS} fill={INK_LIGHT} />
      <path className="states-card__form" d={formData(FORMS[form])} fill={INK_DARK} />
    </svg>
  )
}

/**
 * The key of the stage and the word of the row that is on (null: none). The key is the same object for as
 * long as it says the same: a shape that is moved, a run that plays or a step of a story that turns no state
 * draws nothing here again.
 */
function useStatesOnStage(): { states: StatesKey; on: string | null } {
  const shownNodeIds = useUI((ui) => ui.shownNodeIds)
  const alone = useUI((ui) => (ui.shownBy === 'person' ? ui.shownNodeIds : null))
  const there = useUI((ui) => ui.phaseHolds?.shapes ?? null)
  const on = usePartOnStage((drawn) => rowOn(drawn, alone, there)?.word ?? null)
  const last = useRef<StatesKey | null>(null)
  const states = usePartOnStage((drawn) => {
    const next = statesOnStage(drawn, on === null ? shownNodeIds : there)
    if (!last.current || !sameKey(last.current, next)) last.current = next
    return last.current
  })
  return { states, on }
}

/** The box of an element on the stage. */
function boxIn(stage: DOMRect, el: Element): StageBox {
  const box = el.getBoundingClientRect()
  return { left: box.left - stage.left, top: box.top - stage.top, right: box.right - stage.left, bottom: box.bottom - stage.top }
}

/**
 * How many lines the card has room for under its title: measured before the first paint, and again whenever
 * the stage or the card of the open view changes its size, and when anything comes onto the stage or goes.
 * Every line while nothing is measured (a page that lays nothing out).
 */
function useLines(card: RefObject<HTMLElement | null>): number {
  const [lines, setLines] = useState(Number.POSITIVE_INFINITY)
  useLayoutEffect(() => {
    const el = card.current
    const overlay = el?.parentElement
    if (!el || !overlay) return
    const watched = new Set<Element>()
    let resize: ResizeObserver | null = null
    // How high a line is, and what the card is taller than its lines (its title, its padding and its hairlines): as last laid out, for while the card is away.
    let line = 0
    let round = 0

    const measure = () => {
      const stage = overlay.getBoundingClientRect()
      if (stage.height === 0) return
      const own = boxIn(stage, el)
      const list = el.querySelector('[role="list"]')
      if (list?.firstElementChild) {
        line = list.firstElementChild.getBoundingClientRect().height
        round = own.bottom - own.top - list.getBoundingClientRect().height
      }
      if (line === 0) return
      const others = [...overlay.querySelectorAll(VIEW_CARD)]
      if (resize) {
        for (const other of [overlay, ...others]) {
          if (watched.has(other)) continue
          watched.add(other)
          resize.observe(other)
        }
        for (const other of [...watched]) {
          if (other.isConnected) continue
          watched.delete(other)
          resize.unobserve(other)
        }
      }
      const kept = overlay.querySelector(LEGEND) ? LEGEND_LINE + LEGEND_GAP : 0
      const room = cardRoom(own.bottom, own.left, others.map((other) => boxIn(stage, other)), kept)
      setLines(Math.floor((room - round) / line))
    }

    // Whatever comes onto the stage or leaves it: measured once, in the next frame, however many came and went.
    let frame = 0
    const soon = () => {
      if (frame !== 0 || typeof requestAnimationFrame !== 'function') return
      frame = requestAnimationFrame(() => {
        frame = 0
        measure()
      })
    }
    if (typeof ResizeObserver !== 'undefined') resize = new ResizeObserver(measure)
    const comings = typeof MutationObserver !== 'undefined' ? new MutationObserver(soon) : null
    comings?.observe(overlay, { childList: true, subtree: true })
    measure()
    return () => {
      if (frame !== 0) cancelAnimationFrame(frame)
      resize?.disconnect()
      comings?.disconnect()
    }
  }, [card])
  return lines
}

/** The card of a key that has a row. While the stage has no room for it, it is in the page with nothing in it and no size, so that it knows when the room is back. */
function Card({ states, on }: { states: StatesKey; on: string | null }) {
  const card = useRef<HTMLDivElement>(null)
  const shown = keyWithRoom(states, useLines(card))
  const title = useId()
  if (!shown) return <div ref={card} className="states-card" data-away="" />
  const { rows, more } = shown
  return (
    <div ref={card} className="states-card" data-stage-bar="" data-testid="states-card">
      <p className="states-card__title" id={title}>
        {STATES_TITLE}
      </p>
      <div className="states-card__rows" role="list" aria-labelledby={title}>
        {rows.map((row) => {
          const form = markOfRow(row)
          return (
            <div key={row.word} className="states-card__row" role="listitem">
              <button type="button" className="states-card__press" aria-pressed={row.word === on} aria-label={rowSaid(row)} onClick={() => pressRow(row, row.word === on)}>
                {form && <Mark form={form} />}
                <span className="states-card__word">{row.word}</span>
                <span className="states-card__count">{row.count}</span>
              </button>
            </div>
          )
        })}
        {more > 0 && (
          <div className="states-card__more" role="listitem">
            {moreSaid(more)}
          </div>
        )}
      </div>
    </div>
  )
}

export function StatesCard() {
  const { states, on } = useStatesOnStage()
  return states.rows.length === 0 ? null : <Card states={states} on={on} />
}
