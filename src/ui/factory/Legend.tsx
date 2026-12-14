import { ChevronRight, ChevronUp, Eye, EyeOff, TriangleAlert } from 'lucide-react'
import { createElement, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode, RefObject } from 'react'
import { flushSync } from 'react-dom'
import { create } from 'zustand'
import { commandUnavailable } from '../../commands/meta'
import { lensReading, stageWaits, useRun } from '../../factory'
import { LENSES } from '../../factory/lenses'
import { formatCount } from '../../factory/words'
import { glyphNodes } from '../../glyphs'
import { inkFor } from '../../model/colors'
import { TONE_COLORS } from '../../model/factory'
import type { FactoryRun } from '../../model/types'
import { markNodes } from '../../scene/factory/marks'
import { WORK_RING_COLOR } from '../../scene/nodes/ring'
import { stageMarks } from '../../scene/factory/stageMarks'
import { signsShown } from '../../scene/factory/waitSource'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { cx, IconButton, MenuButton, Tooltip } from '../kit'
import type { MenuItem } from '../kit'
import { CloseMarks, LegendMarks, TopGroups, TopMarks } from '../workMark/LegendMarks'
import { listFitsWithMarks, marksRows } from '../workMark/marksRoom'
import { kindsAbove, LEGEND_AT_WORK, LEGEND_AT_WORK_ABOUT, LEGEND_SENTENCE, LEGEND_SENTENCE_SNUG, LEGEND_WAITS_ABOUT, LEGEND_WAITS_NAME, legendBrief, legendHasRoom, legendOf, legendRoom, legendSignsLine, legendWaits, legendWaitsDue, litAfter, waitsBrief, waitsFold, waitsNamed, waitsNameRows, waitsNamesFit, waitsRowFits, waitsRows, waitsSnug } from './legendContent'
import type { LegendContent, LegendName, LegendSign, LegendWaits, StageBox } from './legendContent'
import { openFinding } from './shell'
import { HIDE_WAIT_SIGNS, SHOW_WAIT_SIGNS, underShapesShow } from './shellWords'
import { runOr, shellCommand, useShellCommand } from './useShellCommand'
import './legend.css'

/**
 * The legend of the AI factory interface: the one shared card at the bottom left of the stage, above the
 * playback bar's row, at most 240 px wide, the same in every view (docs/design/ai-factory-spec.md, 2.2 and
 * 2.7). It names the open view's lens and its groups, says what the lens reads from the drawing and, while a
 * run is on the stage, lists the kinds of work in it: the one legend of kinds.
 *
 * - The title is a menu of the lenses, each row its command (`factory.lens.<id>`); the mark beside it
 *   keeps the title's line alone, for this session.
 * - A group's line is a button: a click lights that group alone, with Shift it is added or taken out, a click
 *   on the only lit group lights all again (`useRun.setLensGroups`: the stage follows the store). The lines are
 *   one stop for Tab; ↑ and ↓ move between them, Space and Enter toggle, Esc gives the keyboard back.
 * - What the lens found is a line with a mark; where advice holds the finding that says the same, the line
 *   is a button that opens it in Build (`openFinding`).
 * - The kinds of the run stand under a rule, also where the lens lists nothing above it (the lenses that
 *   only print on shapes). With the lens Nothing they follow the title on its line.
 * - The mark that unfolds points another way than the title's own mark, which opens the menu.
 * - Once the open board (this diagram in this view) has shown a sign or a ring in the run on it, under everything else: the block of what work
 *   waits for (ai-factory-toc.md, T2.5). Its first line, the signs that have been on
 *   that board in this run as the stage draws them, with an eye at its end that turns them off and on
 *   (`factory.waits`; turned off, the line names all three); under it each glyph that is on the stage with its word, how many signs and ties
 *   are shown when some are left out, and the cause in one sentence. Where the stage has no
 *   room for the whole block (a view's card unfolded on the same edge of a small window), the block is one
 *   line: the sentence. Where that room is less than the sentence's two rows want with the block's air and
 *   still holds a line of the lens (`waitsSnug`), the block is drawn close, so that the two rows fit and the
 *   sentence is whole. Where it has no room for a line of the lens at all but for one row under the title's
 *   (`waitsRowFits`), that row is the block's: the sentence, without how many wait where it says so, and the
 *   eye. Where the card with its block holds more than its room, the kinds of work stand on the title's line
 *   (T3.2), each whole or counted ("+2"), and nothing of them is drawn cut under the lens.
 *
 * The app mounts it in the stage's overlay, in AI factory and while the interface is shown (src/App.tsx). Its
 * root carries `data-stage-bar`, as the open view's card does (StageCard.tsx), so that the selection toolbar
 * keeps off it. It lies on nothing else that floats on the stage: it measures what is there and, past the
 * room that leaves, scrolls inside itself (`legendRoom`). Where that room holds no line under the title's
 * (`legendHasRoom`), it keeps the title's line alone and its mark says why, until there is room again; while a
 * run is on the stage the eye of the block stands on that line then.
 */

/** Whether the card shows its title's line alone. Kept while the page is: the card comes and goes with the interface. */
const useLegend = create<{ folded: boolean }>()(() => ({ folded: false }))

/** The other things that float in the stage's overlay, as the selection toolbar finds them (useFollowSelection.ts). */
const OTHER_BARS = '[role="toolbar"], [data-stage-bar]'
/** The selection toolbar goes with the selection and keeps off the card itself: it is not something to keep off. */
const SELECTION_BAR = '[data-testid="selection-toolbar"]'
/** The view cube keeps the top right corner of the 3D view: its centre 68 px in, 60 px across, turned (ViewCube.tsx). */
const VIEW_CUBE = 120
/** A floating surface of the kit fades and scales in within 160 ms (`--dur`): after that it has its size. */
const SETTLE_MS = 250
/** What the fold mark says where the stage leaves no room for a line under the title's. */
const NO_ROOM = 'No room here for the rest of the legend'

function boxIn(stage: DOMRect, el: Element): StageBox {
  const box = el.getBoundingClientRect()
  return { left: box.left - stage.left, top: box.top - stage.top, right: box.right - stage.left, bottom: box.bottom - stage.top }
}

/**
 * Gives the card the room the stage has for it (`legendRoom`): its width, its height and how far above the
 * stage's lower edge it stands, as custom properties the stylesheet reads. Measured before the first paint,
 * and again whenever the stage or anything that floats on it changes its size, comes or goes, or is given
 * another place. The card's own size is not part of it: its room is what the others leave.
 *
 * Answers whether that room is too little for a line under the title's (`legendHasRoom`), and how tall and how
 * wide the room is (0 until it is measured): what the card draws then is its own to decide, and changes nothing
 * about the room.
 */
function useRoom(card: RefObject<HTMLElement | null>, spatial: boolean): { tight: boolean; room: number; width: number } {
  const [measured, setMeasured] = useState({ tight: false, room: 0, width: 0 })
  useLayoutEffect(() => {
    const el = card.current
    const overlay = el?.parentElement
    if (!el || !overlay) return
    const watched = new Set<Element>()
    const placed = new Set<Element>()
    let resize: ResizeObserver | null = null
    let moves: MutationObserver | null = null

    const measure = (first = false) => {
      const stage = overlay.getBoundingClientRect()
      if (stage.width === 0 || stage.height === 0) return
      const others = [...overlay.querySelectorAll(OTHER_BARS)].filter((other) => other !== el && !el.contains(other) && !other.closest(SELECTION_BAR))
      if (resize) {
        for (const other of [overlay, ...overlay.children, ...others]) {
          if (other === el || watched.has(other)) continue
          watched.add(other)
          resize.observe(other)
        }
        for (const other of [...watched]) {
          if (other.isConnected) continue
          watched.delete(other)
          resize.unobserve(other)
        }
      }
      if (moves) {
        // A card that is placed by measurement (the welcome card) moves without changing its size: its own
        // `style` says so. Not the selection's bar, which moves with every frame of the camera.
        for (const child of overlay.children) {
          if (child === el || placed.has(child) || child.matches(SELECTION_BAR)) continue
          placed.add(child)
          moves.observe(child, { attributes: true, attributeFilter: ['style'] })
        }
        for (const child of [...placed]) if (!child.isConnected) placed.delete(child)
      }
      // Where the stylesheet puts the card, without what was measured last time.
      el.style.removeProperty('--legend-bottom')
      const style = getComputedStyle(el)
      const at = { left: Number.parseFloat(style.left) || 0, bottom: Number.parseFloat(style.bottom) || 0 }
      const boxes = others.map((other) => boxIn(stage, other))
      if (spatial) boxes.push({ left: stage.width - VIEW_CUBE, top: 0, right: stage.width, bottom: VIEW_CUBE })
      const room = legendRoom({ width: stage.width, height: stage.height }, at, boxes)
      el.style.setProperty('--legend-width', `${room.width}px`)
      el.style.setProperty('--legend-room', `${room.height}px`)
      if (room.bottom > at.bottom) el.style.setProperty('--legend-bottom', `${room.bottom}px`)
      // Drawn before this frame is painted, as the room itself is: told by an observer, the card would
      // otherwise show the strip it has no room for until the frame after.
      const next = { tight: !legendHasRoom(room.height), room: room.height, width: room.width }
      const say = () => setMeasured((was) => (was.tight === next.tight && was.room === next.room && was.width === next.width ? was : next))
      if (first) say()
      else flushSync(say)
    }

    // Whatever comes onto the stage or leaves it, however deep (the breadcrumb of an inner diagram, a second row
    // of view controls): measured once, in the next frame, however many elements came and went; and once more
    // when what came has grown to its size (a floating bar scales in, and is measured smaller until it has).
    let frame = 0
    let settled = 0
    const soon = () => {
      if (typeof requestAnimationFrame !== 'function') return
      globalThis.clearTimeout(settled)
      settled = globalThis.setTimeout(() => measure(), SETTLE_MS) as unknown as number
      if (frame !== 0) return
      frame = requestAnimationFrame(() => {
        frame = 0
        measure()
      })
    }
    if (typeof ResizeObserver !== 'undefined') resize = new ResizeObserver(() => measure())
    const comings = typeof MutationObserver !== 'undefined' ? new MutationObserver(soon) : null
    comings?.observe(overlay, { childList: true, subtree: true })
    if (typeof MutationObserver !== 'undefined') moves = new MutationObserver(soon)
    // The first measuring is inside React's own work, which draws what it sets before the paint by itself.
    measure(true)
    return () => {
      if (frame !== 0) cancelAnimationFrame(frame)
      globalThis.clearTimeout(settled)
      resize?.disconnect()
      comings?.disconnect()
      moves?.disconnect()
    }
  }, [card, spatial])
  return measured
}

/** The rows of what the lens lists: a group's line, a sentence of the lens, a thing it found. */
const LIST_ROWS = '.factory-legend__line, .factory-legend__says, .factory-legend__found'

/** What the lens lists does not stand whole in its box: `none`: not one whole row of it; `some`: its first rows only. */
type ListFit = 'none' | 'some'

/**
 * How what the lens lists stands in its own box (null: every row of it whole): read from the list as it is drawn
 * (its box and its rows, no constant), because what stands under the list takes what it takes (in a room of 92 px
 * beside Simulate's card the block with its sentence leaves 18 px for rows of 24; on "AI software factory" 64 px
 * for eight lines). A box that holds some of the rows is given the height of its whole rows: where the list
 * rests no row is cut through its letters. Told before the frame is painted; `none` is held for as long as
 * `room`, everything the list's box follows from, is the same: a list that is not drawn cannot be read again.
 */
function useListFit(card: RefObject<HTMLElement | null>, room: string): ListFit | null {
  const [found, setFound] = useState<{ room: string; fit: ListFit } | null>(null)
  useLayoutEffect(() => {
    const el = card.current
    const list = el?.querySelector<HTMLElement>('.factory-legend__body')
    if (!el || !list) return
    const measure = (): ListFit | null => {
      // Asked of the box the card gives the list, not of the one it was cut to the last time.
      list.style.removeProperty('max-height')
      // A list with no group's line has no count on the title's line to speak for it: it stays as it is.
      const rows = list.querySelector('.factory-legend__line') ? [...list.querySelectorAll<HTMLElement>(LIST_ROWS)] : []
      const ends = rows.map((row) => row.offsetTop - list.offsetTop + row.offsetHeight)
      // An offset is a whole number of pixels: a row that ends on a part of one is said up to a pixel longer than it is.
      const cut = ends.findIndex((end) => end > list.clientHeight + 1)
      if (cut > 0) list.style.maxHeight = `${ends[cut - 1]}px`
      return cut < 0 ? null : cut === 0 ? 'none' : 'some'
    }
    const say = (fit: ListFit | null) => setFound((was) => (fit === null ? null : was?.room === room && was.fit === fit ? was : { room, fit }))
    say(measure())
    if (typeof ResizeObserver === 'undefined') return
    // What stands under the list (the block of what work waits for) finds its height after this, and the list's
    // box with it, without the card being drawn again: asked again whenever the card or the list changes its size.
    const watch = new ResizeObserver(() => flushSync(() => say(measure())))
    watch.observe(el)
    watch.observe(list)
    return () => watch.disconnect()
  })
  return found?.room === room ? found.fit : null
}

/** The kind's tile: its colour, and its glyph in the ink that reads on it, as the stage draws a piece of work. */
function KindTile({ color, glyph }: { color: string; glyph: string }) {
  const nodes = glyphNodes(glyph) ?? glyphNodes('square-check') ?? []
  return (
    <span className="factory-legend__tile" style={{ '--kind': color, '--kind-ink': inkFor(color) } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
        {nodes.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
      </svg>
    </span>
  )
}

/**
 * The kinds of work of the run: their tiles and names. `inline`: they follow the title on its line. Where the
 * stage leaves them no room to stand whole, they are not drawn here but on the title's line (`TopKinds`).
 */
function Kinds({ kinds, inline }: { kinds: LegendContent['kinds']; inline: boolean }) {
  return (
    <div className={cx('factory-legend__kinds', inline && 'factory-legend__kinds--inline')} role="list" aria-label="Kinds of work in this run" data-testid="legend-kinds">
      {kinds.map((kind) => (
        <span key={kind.id} className="factory-legend__kind" role="listitem" data-kind={kind.id}>
          <KindTile color={kind.color} glyph={kind.glyph} />
          <span className="factory-legend__kind-name">{kind.name}</span>
        </span>
      ))}
    </div>
  )
}

/**
 * The kinds of work on the title's line, after the title (ai-factory-toc.md, T3.2 draws them there): where the
 * stage leaves the card no room to list them under the lens (a view's card unfolded on the same edge of a
 * small window, and the block of what work waits for under the title). One row, never more, so that the
 * card's height does not depend on them: each kind's tile with its name while all of them fit the line; else
 * the tiles alone, each named for who points at it and for who cannot see it; and where the line is too short
 * for every tile, as many as are whole and a mark that counts the rest ("+2") and names them the same way. No
 * kind is cut and none is left out without that mark. `fit`: what the line's width depends on; the names and
 * the tiles are tried again when it is another.
 */
function TopKinds({ kinds, fit }: { kinds: LegendContent['kinds']; fit: string }) {
  const line = useRef<HTMLDivElement>(null)
  /** What the line was found to hold at this `fit`: the tiles alone, and how many of them. */
  const [found, setFound] = useState<{ fit: string; tiles: boolean; count: number } | null>(null)
  const now = found !== null && found.fit === fit ? found : { fit, tiles: false, count: kinds.length }
  const tiles = now.tiles
  const count = Math.min(now.count, kinds.length)
  /** Counted up when the line is given another width (the card under it grew or shrank): asked again then. */
  const [box, setBox] = useState(0)
  useLayoutEffect(() => {
    const el = line.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => setBox((n) => n + 1))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  // What is drawn must lie inside the line. The names give way to the tiles, then the tiles one at a time to
  // the mark that counts them: six kinds at the most, so it is soon settled.
  useLayoutEffect(() => {
    const el = line.current
    if (el && el.scrollWidth > el.clientWidth + 0.5 && (!tiles || count > 0)) setFound({ fit, tiles: true, count: tiles ? count - 1 : kinds.length })
  }, [fit, tiles, count, kinds.length, box])
  const drawn = tiles ? kinds.slice(0, count) : kinds
  const rest = kinds.slice(drawn.length)
  const others = rest.map((kind) => kind.name).join(', ')
  return (
    <div
      ref={line}
      className="factory-legend__kinds factory-legend__kinds--top"
      role="list"
      aria-label="Kinds of work in this run"
      data-testid="legend-kinds-top"
      data-tiles={tiles ? '' : undefined}
    >
      {drawn.map((kind) => {
        const one = (
          <span key={kind.id} className="factory-legend__kind" role="listitem" data-kind={kind.id} aria-label={tiles ? kind.name : undefined}>
            <KindTile color={kind.color} glyph={kind.glyph} />
            {!tiles && <span className="factory-legend__kind-name">{kind.name}</span>}
          </span>
        )
        return tiles ? (
          <Tooltip key={kind.id} content={kind.name} side="top">
            {one}
          </Tooltip>
        ) : (
          one
        )
      })}
      {rest.length > 0 && (
        <Tooltip content={others} side="top">
          <span className="factory-legend__kinds-more" role="listitem" data-more={rest.length} aria-label={`${rest.length} more: ${others}`}>
            +{rest.length}
          </span>
        </Tooltip>
      )}
    </div>
  )
}

/**
 * The rows of the title's menu: the lenses in their order, each its command with its tick; a lens whose
 * command cannot run now is greyed and says why. Last, the command that steps through them, with its key.
 */
function lensRows(): MenuItem[] {
  const ui = useUI.getState()
  const current = ui.lens[ui.factoryView]
  const rows: MenuItem[] = LENSES.map((lens) => {
    const id = `factory.lens.${lens.id}`
    const command = shellCommand(id)
    const off = command.registered && !command.enabled
    return {
      id: lens.id,
      label: lens.name,
      description: off ? commandUnavailable(id) : undefined,
      checked: command.checked ?? current === lens.id,
      disabled: off,
      onSelect: () => runOr(id, () => useUI.getState().setLens(lens.id)),
    }
  })
  const next = shellCommand('factory.lens.next')
  if (next.title !== undefined) {
    rows.push({ type: 'separator' }, { id: 'next', label: underShapesShow(next.title), shortcut: next.chord, disabled: !next.enabled, onSelect: () => runOr('factory.lens.next', () => {}) })
  }
  return rows
}

/**
 * A group's name says how many when the group's own count stands in it as a number of things, or when it says
 * that there are none ("Read by 6 shapes", "Written by nothing": the lenses' own words): then the count is not
 * said twice. A number that a person wrote into a name is the name's: "Team 7", of three shapes, has its count.
 */
function saysHowMany(group: { name: string; count: number }): boolean {
  const words = group.name.split(/\s+/)
  if (group.count === 0) return words.some((word) => word.toLowerCase() === 'nothing')
  const at = words.indexOf(formatCount(group.count))
  return at >= 0 && at < words.length - 1
}

/** A group as its line says it to who cannot see the line: its name, and how many it holds unless the name says so. */
function groupSaid(group: { name: string; count: number }): string {
  return saysHowMany(group) ? group.name : `${group.name}, ${group.count}`
}

/* ------------------------------------------------------------------ what work waits for */

/** How often the block asks the stage again while a run is on it: four times a second, as the stage reads the waits (T2.1). */
const ASK_EVERY = 250

/**
 * What the stage says of the signs on it, and how many of them the scene drew where some gave way, as one
 * word: another one when the block has another thing to draw.
 */
function waitsKey(): string {
  const waits = stageWaits()
  const signs = signsShown()
  return `${waits.any ? 1 : 0}|${seenKey()}|${waits.causes.join(',')}|${waits.shown ?? ''}|${waits.says ?? ''}|${signs ? `${signs.shown}/${signs.of}` : ''}`
}

/** What the stage has shown of the run on it, as one word: another one when the legend lists one thing more. */
function seenKey(): string {
  return stageWaits().seen.join(',')
}

/**
 * The stage keeps no list of who wants to know that its signs changed (they change with the playhead, which is
 * not state), and the scene none of how many it drew (that changes with the camera), so the block asks: with
 * every change of the run's store and four times a second meanwhile.
 */
function watchWaits(listener: () => void): () => void {
  const timer = globalThis.setInterval(listener, ASK_EVERY)
  const stop = useRun.subscribe(listener)
  return () => {
    globalThis.clearInterval(timer)
    stop()
  }
}

/** With no run on the stage the stage has nothing to show, and is not asked. */
function watchNothing(): () => void {
  return () => {}
}

/**
 * Words of the drawing of the block that is laid out unseen, for its height alone: they take the room the same
 * words take, and are no text of the page (the stylesheet draws them), so that whoever reads the card's text reads
 * what it lists and nothing that may yet come.
 */
function Unsaid({ words }: { words: string }) {
  return <span className="factory-legend__unsaid" data-words={words} />
}

/** The words as the page says them, or as the unseen drawing takes their room (`Unsaid`). */
function wordsOf(words: string, unseen?: boolean): ReactNode {
  return unseen ? <Unsaid words={words} /> : words
}

/**
 * One of the three signs as the stage draws it: "waits" a disc with a dotted rim and
 * its glyph, "holds work up" a disc filled with ink and the glyph knocked out of it, "waits for" the chevrons
 * that point toward what holds the work up, ending in a bar. In the card's ink: form, never a colour.
 */
function SignSample({ sign }: { sign: LegendSign }) {
  if (sign.sign === 'tie') {
    return (
      <svg className="factory-legend__sample factory-legend__sample--tie" viewBox="0 0 28 12" aria-hidden="true">
        <path d="M2 2l4 4-4 4M9 2l4 4-4 4M16 2l4 4-4 4M26 1v10" />
      </svg>
    )
  }
  const nodes = sign.glyph === null ? [] : (markNodes(sign.glyph) ?? [])
  return (
    <svg className={cx('factory-legend__sample', `factory-legend__sample--${sign.sign}`)} viewBox="0 0 24 24" aria-hidden="true">
      <circle className="factory-legend__disc" cx="12" cy="12" r={sign.sign === 'holds' ? 12 : 10.6} />
      <g className="factory-legend__glyph" transform="translate(5.4 5.4) scale(0.55)">
        {nodes.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
      </g>
    </svg>
  )
}

/**
 * The first line: the signs that have been on the stage in this run, each with its words (all three while they
 * are turned off). Its tooltip says what the block is about (T2.5).
 * `short`: the names alone, without the owner's words in brackets: what the block keeps where the stage leaves
 * it one line and it has no sentence to say. `words`: the three names in one row, "waits · holds work up ·
 * waits for", without their samples, which a row of the card has no room for beside them: what it keeps where
 * the stage leaves it one row. Where the line is short its tooltip also says the line whole, so that the
 * owner's "blocked" and "blocking" are one pointing away. `work`: the line ends with what the ring round a shape
 * says (`AtWork`); with no sign listed yet it is the line. `unseen`: the line of the drawing that is laid out for
 * its height alone, whose words are no text of the page (`Unsaid`).
 */
function Signs({ signs, short, words, work, unseen, testid }: { signs: LegendWaits['signs']; short?: boolean; words?: boolean; work?: boolean; unseen?: boolean; testid?: string }) {
  const about =
    signs.length === 0 ? (
      LEGEND_AT_WORK_ABOUT
    ) : work ? (
      <>
        {LEGEND_WAITS_ABOUT}
        <br />
        {LEGEND_AT_WORK_ABOUT}
      </>
    ) : short || words ? (
      <>
        {LEGEND_WAITS_ABOUT}
        <br />
        {legendSignsLine(signs)}
      </>
    ) : (
      LEGEND_WAITS_ABOUT
    )
  if (words) {
    return (
      <Tooltip content={about} side="right">
        <p className="factory-legend__signs-words" data-testid={testid}>
          {legendSignsLine(signs, true)}
        </p>
      </Tooltip>
    )
  }
  return (
    <Tooltip content={about} side="right">
      <div className="factory-legend__signs" role="list" aria-label={signs.length > 0 ? LEGEND_WAITS_NAME : undefined} data-testid={testid}>
        {signs.map((sign) => (
          <span key={sign.sign} className="factory-legend__sign" role="listitem" data-sign={sign.sign}>
            <SignSample sign={sign} />
            <span className="factory-legend__sign-words">{wordsOf(short || sign.also === null ? sign.name : `${sign.name} (${sign.also})`, unseen)}</span>
          </span>
        ))}
        {work && <AtWork unseen={unseen} testid={testid && 'legend-work'} />}
      </div>
    </Tooltip>
  )
}

/**
 * The end of the first line: the ring a shape wears while it is working on something, as the stage draws it (its
 * green between two hairlines of ink), and what it says; the line's tooltip says it whole. It is no sign of
 * waiting work: the eye of the block neither dims it nor turns the ring off.
 *
 * It is listed from the first ring a shape wore in this run until the run goes, like a sign
 * (earlier it stood only where the last sign's row had room for it): the last thing of
 * the line, in the row of the last sign where that has room and in a row of its own where it has none. With all
 * three signs listed it stands where it stood, after "waits for"; a line of fewer signs is never more rows.
 */
function AtWork({ unseen, testid }: { unseen?: boolean; testid?: string }) {
  return (
    <span className="factory-legend__sign" role="listitem" data-work="" data-testid={testid}>
      <svg className="factory-legend__sample" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="4.5" y="6.5" width="15" height="11" rx="3.5" strokeWidth="6.5" />
        <rect x="4.5" y="6.5" width="15" height="11" rx="3.5" stroke={WORK_RING_COLOR} strokeWidth="3.5" />
      </svg>
      <span className="factory-legend__sign-words">{wordsOf(LEGEND_AT_WORK, unseen)}</span>
    </span>
  )
}

/**
 * Whether the words of a line are cut by its box (three dots at its end): a line that is cut is given a place
 * in the Tab order, so that the keyboard reaches the tooltip that says it whole (the kit shows a tooltip at
 * once to the keyboard, and to a finger that rests on it). `fit`: what the answer depends on, the words and
 * the width they are given. Answers the ref for the line, and whether it is cut.
 */
function useCut(fit: string): [RefObject<HTMLParagraphElement | null>, boolean] {
  const line = useRef<HTMLParagraphElement>(null)
  const [cut, setCut] = useState(false)
  useLayoutEffect(() => {
    const el = line.current
    if (el && el.scrollWidth > el.clientWidth + 0.5 !== cut) setCut(!cut)
  }, [fit, cut])
  return [line, cut]
}

/** The eye at the end of the block: it turns the signs off and on (`factory.waits`) and shows that command's chord. */
function WaitsEye({ on }: { on: boolean }) {
  const command = useShellCommand('factory.waits')
  return (
    <IconButton
      className="factory-legend__eye"
      size="sm"
      icon={on ? <Eye /> : <EyeOff />}
      label={on ? HIDE_WAIT_SIGNS : SHOW_WAIT_SIGNS}
      shortcut={command.chord}
      aria-pressed={on}
      data-eye=""
      onClick={() => runOr('factory.waits', () => useUI.getState().setWaits(!useUI.getState().waits))}
    />
  )
}

/**
 * The block as one row, under the title's line and nothing else: what is kept of it where the stage leaves the
 * legend no room for a line of the lens (`waitsRowFits`). The sentence (it is never folded
 * away), said without how many wait where it has such a clause (`legendBrief`), so that the row keeps who sets
 * the pace and why before it cuts anything with three dots; its tooltip says it whole, to the pointer, to a
 * finger that rests on it and, where the row cuts it, to the keyboard (`useCut`). With no sentence the three
 * signs by their names. And the eye, so that the signs can still be turned on again from here. No row while the
 * block lists no sign: the row is theirs and their eye's.
 */
function WaitsRow({ run, width }: { run: FactoryRun; width: number }) {
  const on = useUI((s) => s.waits)
  useSyncExternalStore(watchWaits, waitsKey, waitsKey)
  const waits = legendWaits(run, on, stageWaits(), signsShown())
  const brief = legendBrief(waits?.says)
  const [words, cut] = useCut(`${width}|${brief ?? waits?.says ?? ''}`)
  if (!waits || waits.signs.length === 0) return null
  return (
    <div className="factory-legend__waits factory-legend__waits--row" data-testid="legend-waits" data-on={waits.on ? '' : undefined} data-row="">
      {waits.says !== null ? (
        <Tooltip content={waits.says} side="right">
          <p ref={words} className="factory-legend__waits-says" data-testid="legend-waits-says" data-brief={brief === null ? undefined : ''} tabIndex={cut ? 0 : undefined}>
            {brief ?? waits.says}
          </p>
        </Tooltip>
      ) : (
        <Signs signs={waits.signs} words testid="legend-signs" />
      )}
      <WaitsEye on={waits.on} />
    </div>
  )
}

/**
 * The names that the block's short form keeps over its sentence, as one word: none, or those first seen that fit
 * the rows the room leaves (`waitsNameRows`, `waitsNamed`). They are measured on the short form that is laid out
 * unseen with every name (`line`), so that the answer does not change with what is shown. `left`: the room less the
 * card with the sentence whole and no name over it. Null: nothing is measured, or no name stands over a sentence in
 * this room, and the line is drawn as it is listed.
 */
function namesKept(line: HTMLElement | null, seen: readonly LegendName[], left: number): string | null {
  const all = line?.querySelector<HTMLElement>('.factory-legend__signs')
  const one = all?.querySelector<HTMLElement>('.factory-legend__sign')
  if (!all || !one) return null
  const gaps = getComputedStyle(all)
  const rows = waitsNameRows(left, one.offsetHeight, Number.parseFloat(gaps.rowGap) || 0)
  if (rows === null) return null
  const wide = (name: LegendName): number => all.querySelector<HTMLElement>(name === 'work' ? '[data-work]' : `[data-sign="${name}"]`)?.offsetWidth ?? 0
  const widths = { waits: wide('waits'), holds: wide('holds'), tie: wide('tie'), work: wide('work') }
  return waitsNamed(seen, widths, all.clientWidth, Number.parseFloat(gaps.columnGap) || 0, rows).join(',')
}

/**
 * The block of what work waits for (T2.5), under everything else of the card and outside what scrolls, so that
 * its eye and its sentence are never scrolled away.
 *
 * Drawn as it is listed now, whole or short, and once more with all that it may come to list while its run is on
 * the stage (`legendWaitsDue`), laid out at the same width, unseen and out of reach. The card reckons its room by
 * the second (`waitsFold`): where the whole block may come to need more than the stage
 * leaves it, the block is in its short form from the run's first drawing, and while the playhead moves it never
 * unfolds, so that no sign's coming folds it and nothing it has named goes. The short form is the line of the signs
 * that have been on the stage, by their names alone, with "at work" at its end; under it the sentence where the
 * stage has one (the sentence is never folded away), and how many signs and ties are shown where
 * some are left out and the room has a row for it. In a room that does not hold that line over the sentence's two
 * rows (`waitsNamesFit`) the rows are the sentence's, and the line stands only while no sentence is said.
 * In a room that holds it the line has the rows that the room leaves over the whole sentence,
 * and keeps in them the names first seen (`namesKept`): a name never takes a row from the
 * sentence, and a sign that finds no place is not named until the room grows. The eye stands at the end of either
 * form, once the block lists a sign. A sentence of more rows than the room has with no name over it keeps the rows
 * that fit (`waitsRows`), is said in them without how many wait (`legendBrief`), and says itself whole to who
 * points at it or comes to it with the keyboard.
 *
 * What gives way to what, where the room is short, in this order: what the lens lists (it scrolls); the names
 * of the kinds of work (they go onto the title's line, `kindsAbove`, and their place under the lens is given
 * up); how many signs and ties are shown (`waitsBrief`); the names over the sentence, those seen last before
 * those seen first (`waitsNamed`); last the rows of the sentence (`waitsRows`). The
 * marks of the run give way to none of these: where the card holds more than its
 * room they stand whole in rows of their own (`oneRow`), and this block is one row: its sentence on the row
 * that fits, or the signs by their names.
 *
 * While the block has nothing to list (no sign and no ring has been on the stage in this
 * run) it is laid out with no height and still asked, so that the card learns from it whether it will hold more
 * than its room, as it does once a sign is listed. With the ring's "at work" alone its one line is the whole of it,
 * in either form.
 */
function WaitsBlock({
  card,
  room,
  drawn,
  run,
  squeezed,
  squeeze,
  oneRow,
}: {
  card: RefObject<HTMLElement | null>
  room: { room: number; width: number }
  drawn: string
  run: FactoryRun
  /** The kinds of work stand on the title's line (`kindsAbove`): what this block told the card last. */
  squeezed: boolean
  /** Told when the card holds more than its room (`kindsAbove`): the kinds then go onto the title's line. */
  squeeze: (squeezed: boolean) => void
  /** The marks of the run stand in rows of their own above this block: as one line it is one row, never two. */
  oneRow: boolean
}) {
  const on = useUI((s) => s.waits)
  const said = useSyncExternalStore(watchWaits, waitsKey, waitsKey)
  /** The run whose block is in its short form (`waitsFold`). */
  const [foldedFor, setFoldedFor] = useState<FactoryRun | null>(null)
  // Another run begins whole, and the one that went is not held on to.
  if (foldedFor !== null && foldedFor !== run) setFoldedFor(null)
  const fold = foldedFor === run
  const playing = useRun((s) => s.playing)
  /** In its short form, without how many signs and ties are shown: the room has no row for it (`waitsBrief`). */
  const [brief, setBrief] = useState(false)
  /** In its short form, the rows the sentence keeps where all of them do not fit the room (`waitsRows`); null: all of them. */
  const [rows, setRows] = useState<number | null>(null)
  /** In its short form, the names that stand over the sentence, as one word (`namesKept`); null: all that are listed. */
  const [named, setNamed] = useState<string | null>(null)
  /** The block as it shows. */
  const block = useRef<HTMLDivElement>(null)
  /** The block whole with all that it may come to list (`legendWaitsDue`), laid out unseen: what the fold is reckoned by. */
  const most = useRef<HTMLDivElement>(null)
  /** The same in the short form, while the block is folded: what the kinds of work are reckoned by. */
  const mostLine = useRef<HTMLDivElement>(null)
  /** What the answers below were last worked out for: the room, what the card lists and whether the signs are shown. */
  const asked = useRef<string | null>(null)
  /** Asked afresh, and the count not yet tried in its row: it is tried there before it is left out again. */
  const fresh = useRef(false)
  const waits = legendWaits(run, on, stageWaits(), signsShown())
  /** The block says its sentence: something waits on the stage now. */
  const speaks = waits !== null && waits.says !== null
  const tells = speaks && waits.shown !== null
  /** The short form shows once a sign is listed: the ring's "at work" alone is one line as it is. */
  const asLine = fold && waits !== null && waits.signs.length > 0

  // Whenever the card may have another height (its room, what the lens lists, what the block says, the fold
  // itself): whether the whole block, as it may come to be, fits the room the stage leaves the card. What the
  // card would be with it is worked out from the one that is laid out unseen.
  useLayoutEffect(() => {
    const el = card.current
    if (!el || !most.current) return
    // Another room, another lens or other kinds, the signs turned off or on: asked afresh, with everything in
    // its place (the kinds under the lens, the count said). What gave way before is not kept: it changed what
    // is measured here, and only a card that holds everything says what does not fit.
    const key = `${room.room}|${room.width}|${on ? 1 : 0}|${drawn}`
    if (asked.current !== key) {
      asked.current = key
      fresh.current = true
      if (squeezed) {
        squeeze(false)
        return
      }
    }
    const body = el.querySelector('.factory-legend__body')
    const scrolled = Math.max(0, el.scrollHeight - el.clientHeight) + (body ? Math.max(0, body.scrollHeight - body.clientHeight) : 0)
    const now = el.offsetHeight + scrolled
    // The one that is not shown has no height of its own (it must not make the card scroll): what it holds has.
    const tall = (one: HTMLElement | null): number => (one ? Math.max(one.offsetHeight, one.scrollHeight) : 0)
    const listed = tall(block.current)
    const next = waitsFold(fold, room.room, now - listed + tall(most.current), playing)
    if (next !== fold) {
      setFoldedFor(next ? run : null)
      return
    }
    // What the block may still come to list, in the form it is drawn in, beyond what it lists now.
    const more = Math.max(0, tall(fold ? mostLine.current : most.current) - listed)
    // The card still holds more than its room: the kinds of work go onto the title's line (T3.2), which is one
    // row whatever stands on it, and their place under the title is given up. Kept until the card is asked
    // afresh (above): with the kinds gone the card would say that they fit.
    // The block is reckoned with what it may still come to list (its rows come
    // with the signs), and while it says no sentence as the two rows that a sentence will make of it at the
    // least, drawn or not: the kinds stand from the first where the last row will find them, and do not go to
    // the title's line as it comes.
    const twoRows = waitsSnug(room.room) || oneRow ? LEGEND_SENTENCE_SNUG : LEGEND_SENTENCE
    const owed = Math.max(more, speaks ? 0 : twoRows - (most.current.parentElement?.offsetHeight ?? 0))
    const over = room.room > 0 ? Math.max(scrolled, now + owed - room.room) : scrolled
    if (!squeezed && kindsAbove(over)) {
      squeeze(true)
      return
    }
    // In its short form: the room is counted without what the lens lists, which gives way before anything of the
    // line does; and the line by what stands round the sentence in it, not by its height now, which is the eye's
    // while the sentence has one row. The names over the sentence are not of that: they give way before a row of
    // it does.
    const line = asLine ? block.current : null
    const row = (line && Number.parseFloat(getComputedStyle(line).lineHeight)) || 17
    const words = line?.querySelector<HTMLElement>('.factory-legend__waits-says') ?? null
    const said = line?.querySelector<HTMLElement>('.factory-legend__waits-said') ?? null
    // The sentence whole, laid out unseen at the width of the one that shows: its rows are counted from it, so
    // that the count does not change with what is shown in its place (the sentence without how many wait).
    const twin = line?.querySelector<HTMLElement>('.factory-legend__waits-twin') ?? null
    // What the lens lists gives way to nothing but its own padding, which no room takes from it.
    const lists = body ? getComputedStyle(body) : null
    const given = body && lists ? Math.max(0, body.clientHeight - (Number.parseFloat(lists.paddingTop) || 0) - (Number.parseFloat(lists.paddingBottom) || 0)) : 0
    const rest = el.scrollHeight + (el.offsetHeight - el.clientHeight) - (line?.offsetHeight ?? 0) - given
    const round = words && said ? said.offsetHeight - words.clientHeight - (said.querySelector<HTMLElement>('.factory-legend__signs')?.offsetHeight ?? 0) : 0
    // The names have the rows that the room leaves over the whole sentence, those first seen first. How many are
    // shown gives way before a row of names does, so the room is counted without its row.
    const count = said?.querySelector<HTMLElement>('.factory-legend__waits-shown')?.offsetHeight ?? 0
    const stand = words && twin ? namesKept(mostLine.current, stageWaits().seen, room.room - (rest + round - count) - twin.scrollHeight) : null
    if (stand !== named) {
      setNamed(stand)
      return
    }
    // With signs or ties left out: how many are shown is said under the sentence where a row more fits.
    const short = line && tells ? waitsBrief(fresh.current ? false : brief, room.room, el.offsetHeight, scrolled, row) : false
    fresh.current = false
    if (short !== brief) {
      setBrief(short)
      return
    }
    // Still taller than its room with no name over the sentence: the sentence keeps the rows that fit.
    const fits = words && twin ? waitsRows(room.room, rest + round, twin.scrollHeight, row) : null
    if (fits !== rows) setRows(fits)
  }, [card, room.room, room.width, drawn, said, on, run, playing, fold, asLine, brief, tells, rows, named, squeezed, squeeze, oneRow, speaks])

  // The block goes (the run ends, the room is one row's): nothing is squeezed by it any more.
  useLayoutEffect(() => () => squeeze(false), [squeeze])

  const due = legendWaitsDue(on, waits)
  /**
   * The sentence of `one`. In the unseen drawing (`shows` false) it only takes its room: its own rows, or while
   * none is said the two rows that one will take. `keeps`: the rows it keeps where all of them do not fit. It is
   * then said without how many wait where it has that clause (`legendBrief`), so that the rows keep who sets the
   * pace and why before anything is cut with three dots, and its tooltip says it whole.
   */
  const sentence = (one: LegendWaits, shows: boolean, keeps: number | null = null) => {
    if (!shows) {
      return (
        <p className="factory-legend__waits-says">
          {one.says === null ? (
            <>
              <br />
              <br />
            </>
          ) : (
            <Unsaid words={one.says} />
          )}
        </p>
      )
    }
    if (one.says === null) return null
    const brief = keeps === null ? null : legendBrief(one.says)
    const words = (
      <p
        className="factory-legend__waits-says"
        data-testid="legend-waits-says"
        data-rows={keeps ?? undefined}
        data-brief={brief === null ? undefined : ''}
        style={keeps === null ? undefined : ({ '--waits-rows': keeps } as CSSProperties)}
        // Cut to the rows that fit: the keyboard reaches the tooltip that says it whole.
        tabIndex={keeps === null ? undefined : 0}
      >
        {brief ?? one.says}
      </p>
    )
    return keeps === null ? (
      words
    ) : (
      <Tooltip content={one.says} side="right">
        {words}
      </Tooltip>
    )
  }
  /** `shows`: the drawing a person sees and reaches; the unseen one carries no name for a test and is out of reach. */
  const wholeOf = (one: LegendWaits, shows: boolean) => (
    <>
      <div className="factory-legend__waits-first">
        <Signs signs={one.signs} work={one.work} unseen={!shows} testid={shows ? 'legend-signs' : undefined} />
        {one.signs.length > 0 && <WaitsEye on={one.on} />}
      </div>
      {one.causes.length > 0 && (
        <div className="factory-legend__causes" role="list" aria-label="Why work waits, by its glyph" data-testid={shows ? 'legend-causes' : undefined}>
          {one.causes.map((cause) => (
            <span key={cause.cause} className="factory-legend__cause" role="listitem" data-cause={cause.cause}>
              <svg className="factory-legend__cause-glyph" viewBox="0 0 24 24" aria-hidden="true">
                {(markNodes(cause.glyph) ?? []).map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
              </svg>
              <span>{wordsOf(cause.word, !shows)}</span>
            </span>
          ))}
        </div>
      )}
      {one.shown !== null && (
        <p className="factory-legend__waits-shown" data-testid={shows ? 'legend-waits-shown' : undefined}>
          {wordsOf(one.shown, !shows)}
        </p>
      )}
      {sentence(one, shows)}
    </>
  )
  const lineOf = (one: LegendWaits, shows: boolean) => {
    // The line of the signs stands over the sentence where the room holds it over the sentence's two rows
    // (`waitsNamesFit`), with the ring's "at work" at its end; in a smaller room it stands only while no sentence
    // is said. Beside the marks of the run the block is one row: the signs by their names in words.
    const over = !oneRow && waitsNamesFit(room.room)
    // Over a sentence the line keeps the names that the room leaves rows for: one that finds no place is not drawn.
    const kept = shows && one.says !== null && named !== null ? named.split(',') : null
    const keeps = (name: LegendName) => kept === null || kept.includes(name)
    const signs = one.signs.filter((sign) => keeps(sign.sign))
    const work = over && one.work && keeps('work')
    const names = <Signs signs={signs} short={!oneRow} words={oneRow} work={work} unseen={!shows} testid={shows ? 'legend-signs' : undefined} />
    return (
      <>
        {one.says === null && shows ? (
          names
        ) : (
          <div className="factory-legend__waits-said">
            {over && (signs.length > 0 || work) && names}
            {sentence(one, shows, rows)}
            {shows && <span className="factory-legend__waits-twin" data-says={one.says} aria-hidden="true" />}
            {one.shown !== null && !brief && (
              <p className="factory-legend__waits-shown" data-testid={shows ? 'legend-waits-shown' : undefined}>
                {wordsOf(one.shown, !shows)}
              </p>
            )}
          </div>
        )}
        <WaitsEye on={one.on} />
      </>
    )
  }

  return (
    <div className="factory-legend__waits" data-testid={waits ? 'legend-waits' : undefined} data-none={waits ? undefined : ''} data-on={waits?.on ? '' : undefined} data-fold={fold ? '' : undefined}>
      {waits && (
        <div ref={block} className={asLine ? 'factory-legend__waits-line' : 'factory-legend__waits-whole'}>
          {asLine ? lineOf(waits, true) : wholeOf(waits, true)}
        </div>
      )}
      <div ref={most} className="factory-legend__waits-whole" data-unseen="" aria-hidden="true" inert>
        {wholeOf(due, false)}
      </div>
      {fold && (
        <div ref={mostLine} className="factory-legend__waits-line" data-unseen="" aria-hidden="true" inert>
          {lineOf(due, false)}
        </div>
      )}
    </div>
  )
}

export function Legend() {
  const lens = useUI((s) => s.lens[s.factoryView])
  const spatial = useUI((s) => s.viewMode === '3d')
  const doc = useDoc((s) => s.doc)
  const run = useRun((s) => s.run)
  const lit = useRun((s) => s.lensGroups)
  // Drawn again, too, when another view opens, when the run's state changes and as its record grows: the
  // reading is asked of the stores as they stand, and a run that is being worked out is one record that grows.
  const view = useUI((s) => s.factoryView)
  useRun((s) => s.status)
  useRun((s) => (s.run ? s.run.items.length : 0))
  const advice = useRun((s) => s.advice)
  const folded = useLegend((s) => s.folded)
  const waitsOn = useUI((s) => s.waits)
  // And when the stage first shows a sign or a ring in this run: the block of what work waits for comes with it.
  useSyncExternalStore(run ? watchWaits : watchNothing, seenKey, seenKey)
  const waits = legendWaits(run, waitsOn, stageWaits())
  /** The line the keyboard was on last: where Tab comes back to. */
  const [current, setCurrent] = useState<string | null>(null)
  /** When Space was last let go on a line: the click a browser makes of it then is not a second press. */
  const spaceUp = useRef(Number.NEGATIVE_INFINITY)
  const card = useRef<HTMLElement>(null)
  const { tight, ...room } = useRoom(card, spatial)
  /** With the block of what work waits for the card holds more than its room (`kindsAbove`): told by the block. */
  const [squeezed, setSqueezed] = useState(false)

  // Read again when the lens, the view, the document, the run or the lit groups change (2.7): whenever the card
  // is drawn. It costs little: the kinds of a record are counted once, and after that only what is new in it.
  const content = legendOf(lens, lensReading(), lit, doc, run)
  // The marks that work of this run carries, each with the shape it comes from: their lines stand under the kinds.
  const marks = stageMarks()

  const lines = content.groups.filter((group) => group.count > 0)
  const alone = content.groups.some((group) => !group.lit) ? content.groups.filter((group) => group.lit).map((group) => group.id) : []
  const stop = lines.some((group) => group.id === current) ? current : (lines[0]?.id ?? null)
  const lensLists = content.groups.length > 0 || content.says.length > 0 || content.found.length > 0
  const listed = lensLists || marks.length > 0
  // Under the title's line: what the lens lists and, under a rule, the kinds of the run (2.7). The lens
  // Nothing has no such part: the kinds follow its title on that line.
  const under = listed || (lens !== 'none' && content.kinds.length > 0)
  // And, once the stage has shown a sign or a ring in this run, the block of what work waits for (T2.5).
  const more = under || content.kinds.length > 0 || waits !== null
  // The view Phases fits the drawing into the stage under its window and keeps the legend's title clear of it,
  // not its list (on main the phases' card stood in the legend's column and left it this one line).
  const titleOnly = view === 'phases'
  // No room for a line under the title's: the title's line alone, whatever the fold says, and the mark says why.
  const short = (tight || titleOnly) && more
  const shown = more && !folded && !short
  // No room for a line of the lens, but for the block as one row: its sentence and its eye stay.
  const row = short && !titleOnly && !folded && run !== null && waitsRowFits(room.room)
  // With a run, a room with no whole line for what the lens lists between the title's line and the block of what
  // work waits for (Simulate's card leaves 74 px in a window of 1280 by 720: 13 px of a list) would show a strip
  // that names nothing: the list is not drawn, and its parts stand where they stand in a card that holds more
  // than its room. A room that is not measured (0) keeps the list.
  // And a room that passes that bound may still leave the list less than one of its own rows, or fewer rows
  // than it has: seen in the list.
  const fit = useListFit(card, `${room.room}|${room.width}|${lens}|${waitsOn}|${folded}|${marks.length}|${content.groups.length}`)
  const strip = shown && run !== null && room.room > 0 && (!listFitsWithMarks(room.room, 0) || fit === 'none')
  const close = squeezed || strip
  // No room for the kinds of work to stand whole where they would (the block as one row; or, with the block,
  // the card holds more than its room): they stand on the title's line, as T3.2 draws them, each whole or
  // counted, and their place under the lens (with the lens Nothing: their rows after the title) is given up.
  const above = run !== null && content.kinds.length > 0 && (row || (shown && close))
  // The card holds more than its room and work of the run carries marks: their lines leave what scrolls and
  // stand whole in the rows the room has for them, the rest counted; with no row at all, and where the card
  // keeps its title's line alone, they are counted on that line.
  const marksClose = shown && close && marks.length > 0
  const markRows = marksClose ? marksRows(room.room) : 0
  const marksAbove = marks.length > 0 && !folded && (short || (marksClose && markRows === 0))
  // What the lens lists is drawn while it has a line of its own, or the kinds stand under it; above the marks'
  // rows only where the room has a whole line for it (each mark takes a row at the most): never a strip.
  const lists =
    shown && under && !strip && (marksClose ? (lensLists || (content.kinds.length > 0 && !above)) && listFitsWithMarks(room.room, Math.min(markRows, marks.length)) : listed || !above)
  // What is not whole in sight is said, as the marks' own count is: where
  // the list is not drawn, where its box holds some of its rows only, and where the card keeps its title's line
  // alone for want of room, the title's line says how many groups the lens lists, and the count's tooltip
  // lists them with what the lens says under them.
  const groupsAbove = content.groups.length > 0 && (short ? !folded : fit === 'some' || ((marksClose || strip) && !lists))
  // No room even for that row (a view's card leaves the legend its title's line alone): the eye stands on the
  // title's line for as long as the block has a line of signs (one has been on the stage in this run, or they
  // are turned off), so that the signs can still be turned off and on from the legend (T2.5). Not where a
  // person folded the card to its title: that fold takes the block with it.
  const eyeAbove = short && !row && !folded && waits !== null && waits.signs.length > 0
  // A line of the lens has room and the sentence's two rows have not, with the air the block has (64 to 73 px:
  // under Bottleneck's card with its dock open, beside Simulate's short card with a what-if): the block is drawn
  // close, and the two rows fit. From the room alone, which the card's own height never changes.
  // And where the marks stand in rows of their own: the block gives its air to them.
  const snug = shown && run !== null && (waitsSnug(room.room) || markRows > 0)

  const toggle = (group: string, add: boolean) => useRun.getState().setLensGroups(litAfter(alone, group, add))

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, group: string) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === ' ' || e.key === 'Enter') {
      // Also with Shift, which the kit leaves to the hotkeys: here it adds the group.
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) toggle(group, e.shiftKey)
      return
    }
    if (e.shiftKey) return
    const at = lines.findIndex((line) => line.id === group)
    const to =
      e.key === 'ArrowDown'
        ? (at + 1) % lines.length
        : e.key === 'ArrowUp'
          ? (at - 1 + lines.length) % lines.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? lines.length - 1
              : -1
    if (to < 0) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button[data-group]')[to]?.focus()
  }

  const onClick = (e: MouseEvent<HTMLButtonElement>, group: string) => {
    // The press was the key's (handled when it went down): a browser that still clicks when Space is let go says it twice.
    if (e.detail === 0 && Math.abs(e.timeStamp - spaceUp.current) < 50) return
    toggle(group, e.shiftKey)
  }

  return (
    <section
      ref={card}
      className="factory-legend"
      aria-label="Legend"
      data-stage-bar=""
      data-testid="legend"
      data-lens={lens}
      data-folded={folded ? '' : undefined}
      data-tight={short ? '' : undefined}
      data-run={(shown || row) && run ? '' : undefined}
      data-waits={shown && waits ? '' : undefined}
      data-snug={snug ? '' : undefined}
      style={{ '--legend-warn': TONE_COLORS.warn } as CSSProperties}
    >
      <div className="factory-legend__top" data-kinds={above ? '' : undefined}>
        <div className="factory-legend__flow">
          <MenuButton className="factory-legend__title" size="sm" label={content.title} items={lensRows} />
          {shown && !under && !above && <Kinds kinds={content.kinds} inline />}
        </div>
        {above && <TopKinds kinds={content.kinds} fit={`${room.width}|${waitsOn ? 1 : 0}|${content.title}|${content.kinds.map((kind) => `${kind.id}:${kind.name}`).join(',')}`} />}
        {groupsAbove && (
          <TopGroups
            groups={content.groups.map((group) => ({ id: group.id, color: group.color, says: groupSaid(group) }))}
            also={[...content.says, ...content.found.map((found) => found.say)]}
          />
        )}
        {marksAbove && <TopMarks marks={marks} />}
        {eyeAbove && <WaitsEye on={waitsOn} />}
        {more && (
          <IconButton
            className="factory-legend__fold"
            size="sm"
            // Unfolding points to the side, as a closed section of the kit does: never down, which is the title's menu.
            icon={shown ? <ChevronUp /> : <ChevronRight />}
            label={short ? NO_ROOM : folded ? 'Show the whole legend' : 'Show the title only'}
            aria-expanded={shown}
            // Greyed and still reached by the pointer and the keyboard, so that its reason can be read.
            aria-disabled={short || undefined}
            onClick={() => {
              if (!short) useLegend.setState({ folded: !folded })
            }}
          />
        )}
      </div>
      {lists && (
        <div className="factory-legend__body">
          {content.groups.length > 0 && (
            <div className="factory-legend__groups" role="group" aria-label="Groups of the lens">
              {content.groups.map((group) => {
                const words = (
                  <>
                    <span
                      className={cx('factory-legend__swatch', group.color === null && 'factory-legend__swatch--none')}
                      style={group.color === null ? undefined : ({ '--swatch': group.color } as CSSProperties)}
                      aria-hidden="true"
                    />
                    <span className="factory-legend__name">{group.name}</span>
                    {!saysHowMany(group) && <span className="factory-legend__count">{group.count}</span>}
                  </>
                )
                // A group with nothing in it is listed, so that a lens always has the same lines: there is nothing to light.
                if (group.count <= 0) {
                  return (
                    <div key={group.id} className="factory-legend__line is-empty" data-group={group.id}>
                      {words}
                    </div>
                  )
                }
                const pressed = alone.includes(group.id)
                const only = pressed && alone.length === 1
                return (
                  <Tooltip
                    key={group.id}
                    content={only ? 'Light everything again' : pressed ? 'Light only these. With Shift, take them out' : 'Light only these. With Shift, add them'}
                    side="right"
                  >
                    <button
                      type="button"
                      className={cx('factory-legend__line', !group.lit && 'is-back')}
                      data-k-control=""
                      data-group={group.id}
                      aria-label={groupSaid(group)}
                      aria-pressed={pressed}
                      tabIndex={group.id === stop ? 0 : -1}
                      onFocus={() => setCurrent(group.id)}
                      onClick={(e) => onClick(e, group.id)}
                      onKeyDown={(e) => onKeyDown(e, group.id)}
                      onKeyUp={(e) => {
                        if (e.key === ' ') spaceUp.current = e.timeStamp
                      }}
                    >
                      {words}
                    </button>
                  </Tooltip>
                )
              })}
            </div>
          )}
          {content.says.map((sentence) => (
            <p key={sentence} className="factory-legend__says">
              {sentence}
            </p>
          ))}
          {content.found.map((found, index) => {
            const finding = found.finding
            const words = (
              <>
                <TriangleAlert className="factory-legend__mark" aria-hidden="true" />
                <span className="factory-legend__found-words">{found.say}</span>
              </>
            )
            // A button only where advice holds the finding that says the same: then there is somewhere to go (6.1).
            return finding !== undefined && advice.some((one) => one.id === finding) ? (
              <Tooltip key={`${index}:${found.say}`} content="See it in Build" side="right">
                <button type="button" className="factory-legend__found" data-k-control="" data-finding={finding} onClick={() => openFinding(finding)}>
                  {words}
                </button>
              </Tooltip>
            ) : (
              <p key={`${index}:${found.say}`} className="factory-legend__found" data-found="">
                {words}
              </p>
            )
          })}
          {content.kinds.length > 0 && !above && (
            <>
              <hr className="factory-legend__rule" />
              <Kinds kinds={content.kinds} inline={false} />
            </>
          )}
          {marks.length > 0 && !marksClose && (
            <>
              <hr className="factory-legend__rule" />
              <LegendMarks marks={marks} />
            </>
          )}
        </div>
      )}
      {markRows > 0 && <CloseMarks marks={marks} rows={markRows} width={room.width} />}
      {shown && run && (
        <WaitsBlock card={card} room={room} drawn={JSON.stringify([content, marks])} run={run} squeezed={squeezed} squeeze={setSqueezed} oneRow={markRows > 0} />
      )}
      {row && run && <WaitsRow run={run} width={room.width} />}
    </section>
  )
}
