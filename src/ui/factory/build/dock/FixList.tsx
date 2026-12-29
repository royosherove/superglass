import { ChevronDown, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, ReactNode, RefObject } from 'react'
import { createPortal } from 'react-dom'
import { drawingOfRun, graphOfRun, useRun } from '../../../../factory'
import { countFindings } from '../../../../factory/advice'
import type { Finding, Fix } from '../../../../factory/advice'
import { TONE_COLORS } from '../../../../model/factory'
import type { EdgeRef, NodeRef } from '../../../../model/types'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { Button, cx, EmptyState, isImeKey, Kbd, MenuButton, Tooltip } from '../../../kit'
import type { MenuItem } from '../../../kit'
import { runOr, useShellCommand } from '../../useShellCommand'
import { applyFix } from '../actions'
import { goToFinding } from '../goTo'
import { useBuild, useFindings } from '../store'
import {
  blockOf,
  emptyWords,
  endRow,
  findingKey,
  fixesShown,
  listRows,
  NAMES_AFTER,
  nameOfRef,
  namesWords,
  narrowWindow,
  nextRow,
  rowAfterChange,
  rowControls,
  stopsOf,
  whereWords,
} from './rows'
import type { DockRow, EmptyWords, FindingRow, GroupRow, RowControl } from './rows'
import './dock.css'

/**
 * The list "To fix" (docs/design/ai-factory-spec.md, 8.6): the findings in their groups, each a row with its
 * mark, its sentence and its fixes as buttons. A press on a row goes to the finding; a press on a fix applies
 * it. Both are the store engineer's functions: nothing here changes the document or the stage.
 *
 * The keyboard: the list is one stop for Tab and keeps the focus itself; what is in hand (a row, or one of its
 * buttons) is named by `aria-activedescendant` and wears the ring. Up and Down move between rows, Enter goes
 * to the finding, Right and Left move along the row's buttons, Enter or Space presses the one in hand, Esc
 * gives the keyboard back to the stage. Words that are cut short are whole in a tooltip: the pointer's by
 * hovering, the keyboard's for what it has in hand.
 */

/** What the keyboard has in hand: a row, and in it the row itself (0) or its nth control (1…). */
interface Hand {
  row: string
  cell: number
}

/** What was measured of a finding's row. */
interface Measure {
  /** How many of its fixes it shows as buttons. */
  shown: number
  /** Its sentence is cut short: it is whole in the tooltip. */
  cut: boolean
  /** The controls whose words are cut short, by their place in the row, joined by a space. */
  cutControls: string
}

/** What the list reads from the document: all of it words, so that a drag of a shape draws nothing again. */
interface DocFacts {
  /** For each finding, what its row says after its sentence. */
  where: string[]
  /** For each finding that is unfolded, the names of what it stands for. */
  names: Array<string[] | null>
  /** What the list says when nothing is to fix; null while something is. */
  empty: EmptyWords | null
}

const NOTHING_UNFOLDED: ReadonlySet<string> = new Set()
const NO_MEASURES: ReadonlyMap<string, Measure> = new Map()
const LIST_KEYS = new Set(['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End', 'Enter', ' ', 'Escape'])

/** The marks' colours are the core's tones (2.4), handed to the stylesheet. */
const TONES = { '--build-bad': TONE_COLORS.bad, '--build-warn': TONE_COLORS.warn } as CSSProperties

function cellId(uid: string, row: number, cell: number): string {
  return `${uid}row${row}cell${cell}`
}

function useDocFacts(findings: readonly Finding[], unfolded: ReadonlySet<string>, notListed: boolean): DocFacts {
  // The names are those that the findings say, of the drawing as of the phase in hand: another phase asks for them anew.
  useUI((ui) => ui.phaseHolds?.phase)
  const quiet = countFindings(findings).toFix === 0
  const json = useDoc((s) =>
    JSON.stringify({
      where: findings.map((finding) => whereWords(s.doc, finding)),
      names: findings.map((finding) =>
        finding.all.length > NAMES_AFTER && unfolded.has(findingKey(finding.id)) ? finding.all.map((ref) => nameOfRef(drawingOfRun(s.doc), ref)) : null,
      ),
      empty: quiet ? emptyWords(drawingOfRun(s.doc), graphOfRun(), notListed) : null,
    } satisfies DocFacts),
  )
  return useMemo(() => JSON.parse(json) as DocFacts, [json])
}

function px(length: string): number {
  return Number.parseFloat(length) || 0
}

/**
 * The words of an element: how wide they are when nothing cuts them, and how much room their box gives them,
 * in fractions of a px. The words are laid out whole whatever their box cuts off, so they are asked
 * themselves; a DOM that lays nothing out answers with the element's own two widths, which are whole numbers.
 */
function wordsIn(el: HTMLElement): { words: number; room: number } {
  const range = el.ownerDocument.createRange()
  if (typeof range.getBoundingClientRect !== 'function') return { words: el.scrollWidth, room: el.clientWidth }
  range.selectNodeContents(el)
  const style = getComputedStyle(el)
  const edges = px(style.paddingLeft) + px(style.paddingRight) + px(style.borderLeftWidth) + px(style.borderRightWidth)
  return { words: range.getBoundingClientRect().width, room: el.getBoundingClientRect().width - edges }
}

/** The words of an element at their full width, in whole px and never less than they are. */
function fullWidth(el: HTMLElement): number {
  // The scroll width is a whole number that may be a hair under: it only stands in where the words say less.
  return Math.ceil(Math.max(wordsIn(el).words, el.scrollWidth))
}

/** True when the words of an element are cut short, be it by a hair: that is all an ellipsis needs. */
function isCut(el: HTMLElement): boolean {
  const { words, room } = wordsIn(el)
  // Words set on two lines (a narrow window's sentence) are cut where they need a third: a px of rounding is no line.
  return words > room + 0.01 || el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1
}

/**
 * Reads one finding's row as it is laid out: how many fixes it shows (in a narrow window the first alone, else
 * as many as fit beside the sentence), and what is cut short.
 */
function measureRow(row: HTMLElement): Measure | null {
  const say = row.querySelector<HTMLElement>('.build-fix__say')
  const ruler = row.querySelector<HTMLElement>('.build-fix__ruler')
  if (!say || !ruler) return null
  const style = getComputedStyle(row)
  const where = row.querySelector<HTMLElement>('.build-fix__where')
  // Between the sentence and the words about where it is: the space those two have, not the row's.
  const before = where?.parentElement ? px(getComputedStyle(where.parentElement).columnGap) : 0
  // Every button at its full width, rounded up: a row that is a hair too narrow cuts its sentence.
  const fixes: number[] = []
  let more = 0
  let names = 0
  for (const el of ruler.children) {
    if (!(el instanceof HTMLElement)) continue
    const width = Math.ceil(el.getBoundingClientRect().width)
    if (el.dataset.ruler === 'more') more = width
    else if (el.dataset.ruler === 'names') names = width
    else fixes.push(width)
  }
  const shown = fixesShown(
    {
      room: row.getBoundingClientRect().right - px(style.paddingRight) - say.getBoundingClientRect().left,
      sentence: fullWidth(say) + (where ? Math.ceil(before) + fullWidth(where) : 0),
      fixes,
      more,
      names,
      gap: Math.ceil(px(style.columnGap)),
    },
    window.innerWidth,
  )
  const cutControls: number[] = []
  row.querySelectorAll<HTMLElement>('.build-fix__cell').forEach((cell, index) => {
    const words = cell.querySelector<HTMLElement>('.k-btn__label') ?? cell.querySelector<HTMLElement>('button')
    if (words && isCut(words)) cutControls.push(index)
  })
  return { shown, cut: isCut(say) || (where !== null && isCut(where)), cutControls: cutControls.join(' ') }
}

function sameMeasures(a: ReadonlyMap<string, Measure>, b: ReadonlyMap<string, Measure>): boolean {
  if (a.size !== b.size) return false
  for (const [key, value] of b) {
    const other = a.get(key)
    if (!other || other.shown !== value.shown || other.cut !== value.cut || other.cutControls !== value.cutControls) return false
  }
  return true
}

/** The keyboard was in the list when something was pressed there, and the press left it nowhere: back into the list. */
function keepKeyboard(list: HTMLElement | null): void {
  if (!list || !list.isConnected) return
  const active = document.activeElement
  if (active === null || active === document.body) list.focus({ preventScroll: true })
}

/** The whole of what a row says: its sentence, and where the finding is when the row says that too. */
function wholeOf(row: FindingRow): string {
  return row.where ? `${row.finding.say} (${row.where})` : row.finding.say
}

/** Between the tooltip and what it is about, as the kit's tooltips have it. */
const TIP_GAP = 6
/** Half of the widest a tooltip gets, and a little air: how near the window's sides its middle may come. */
const TIP_REACH = 148

/**
 * What the pointer gets by hovering, for the keyboard: the whole of the words that are cut short in what the
 * keyboard has in hand, as a tooltip above it. The kit's tooltip shows on hover and on real focus; the list
 * keeps the focus itself, so this one is told what is in hand. `anchor` is the id of the cell in hand; for a
 * row that is its sentence. Nothing is shown for a row that was scrolled out of the list's sight.
 */
function HandTip({ list, anchor, text }: { list: RefObject<HTMLDivElement | null>; anchor: string; text: string }) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const el = list.current
    const place = (): void => {
      const cell = document.getElementById(anchor)
      const about = cell?.querySelector<HTMLElement>('.build-fix__say') ?? cell
      if (!el || !about) return setAt(null)
      const box = about.getBoundingClientRect()
      const sight = el.getBoundingClientRect()
      if (box.bottom < sight.top || box.top > sight.bottom) return setAt(null)
      const middle = box.left + box.width / 2
      const left = Math.max(TIP_REACH, Math.min(window.innerWidth - TIP_REACH, middle))
      const top = box.top - TIP_GAP
      setAt((was) => (was && was.left === left && was.top === top ? was : { left, top }))
    }
    place()
    el?.addEventListener('scroll', place)
    window.addEventListener('resize', place)
    return () => {
      el?.removeEventListener('scroll', place)
      window.removeEventListener('resize', place)
    }
  }, [list, anchor, text])
  if (!at) return null
  return createPortal(
    // The row itself says all of it to a screen reader: this is for the eye.
    <div className="k-tooltip build-fix__tip" style={at} aria-hidden="true" data-testid="build-fix-tip">
      <span>{text}</span>
    </div>,
    document.body,
  )
}

function Mark({ level }: { level: Finding['level'] }) {
  return (
    <svg className="build-fix__mark" data-level={level} viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      {level === 'hint' ? <circle cx="6" cy="6" r="3.75" /> : <path d="M6 1.6 11 10.4H1Z" />}
    </svg>
  )
}

function menuItem(fix: Fix, index: number, onFix: (fix: Fix) => void): MenuItem {
  const id = `${index}:${fix.id}`
  if (fix.choices && fix.choices.length > 0) {
    return { id, label: fix.label, submenu: fix.choices.map((choice, at) => menuItem(choice, at, onFix)) }
  }
  return { id, label: fix.label, onSelect: () => onFix(fix) }
}

function GroupRowView({ row, index, uid, inHand, onToggle }: { row: GroupRow; index: number; uid: string; inHand: boolean; onToggle: () => void }) {
  const words = (
    <>
      {row.words} <span className="build-fix__count">{row.count}</span>
    </>
  )
  return (
    <div role="row" className="build-fix__group" data-row={index} data-group={row.level}>
      <span role="gridcell" id={cellId(uid, index, 0)} className="build-fix__heading" data-in-hand={inHand ? '' : undefined}>
        {row.folds ? (
          <button type="button" tabIndex={-1} className="build-fix__fold" aria-expanded={!row.folded} data-k-control="" onClick={onToggle}>
            {row.folded ? <ChevronRight aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
            <span>{words}</span>
          </button>
        ) : (
          words
        )}
      </span>
    </div>
  )
}

interface FindingRowProps {
  row: FindingRow
  index: number
  uid: string
  open: boolean
  /** The cell the keyboard has in hand in this row, or null. */
  cell: number | null
  measure: Measure | undefined
  /** The chord that applies the first fix of the open finding. */
  fixChord: string | undefined
  onGo: (finding: Finding) => void
  onFix: (finding: Finding, fix: Fix) => void
  onNames: (row: FindingRow) => void
}

function FindingRowView({ row, index, uid, open, cell, measure, fixChord, onGo, onFix, onNames }: FindingRowProps) {
  const { finding } = row
  const controls = rowControls(row, measure?.shown ?? Number.POSITIVE_INFINITY)
  const inHand = cell === null ? null : Math.min(cell, controls.length)
  const cut = new Set(measure?.cutControls ? measure.cutControls.split(' ').map(Number) : [])
  const whole = wholeOf(row)
  const apply = (fix: Fix) => onFix(finding, fix)

  const control = (item: RowControl, at: number): ReactNode => {
    const id = cellId(uid, index, at + 1)
    const hand = inHand === at + 1 ? '' : undefined
    if (item.type === 'more') {
      return (
        <span key="more" role="gridcell" id={id} className="build-fix__cell" data-in-hand={hand} data-control="more">
          <MenuButton
            label="More"
            size="sm"
            align="end"
            className="build-fix__btn build-fix__btn--menu"
            items={() => item.fixes.map((fix, order) => menuItem(fix, order, apply))}
          />
        </span>
      )
    }
    if (item.type === 'names') {
      return (
        <span key="names" role="gridcell" id={id} className="build-fix__cell" data-in-hand={hand} data-control="names">
          <Button size="sm" variant="ghost" tabIndex={-1} className="build-fix__btn" aria-expanded={item.unfolded} onClick={() => onNames(row)}>
            {namesWords(item.unfolded)}
          </Button>
        </span>
      )
    }
    const { fix, lead } = item
    const chord = lead && open ? fixChord : undefined
    const choices = fix.choices ?? []
    return (
      <Tooltip key={`${at}:${fix.id}`} content={cut.has(at) || chord ? fix.label : ''} shortcut={chord}>
        <span role="gridcell" id={id} className="build-fix__cell" data-in-hand={hand} data-control="fix" data-fix={fix.id}>
          {choices.length > 0 ? (
            <MenuButton
              label={fix.label}
              size="sm"
              className={cx('build-fix__btn build-fix__btn--menu', lead && 'build-fix__btn--lead')}
              items={() => choices.map((choice, order) => menuItem(choice, order, apply))}
            />
          ) : (
            <Button size="sm" tabIndex={-1} className={cx('build-fix__btn', lead && 'build-fix__btn--lead')} onClick={() => apply(fix)}>
              {fix.label}
            </Button>
          )}
        </span>
      </Tooltip>
    )
  }

  return (
    <div
      role="row"
      className="build-fix__row"
      data-row={index}
      data-finding-row={row.key}
      data-finding={finding.id}
      data-level={finding.level}
      data-open={open ? '' : undefined}
      data-in-hand={inHand === 0 ? '' : undefined}
      aria-current={open ? 'true' : undefined}
      onClick={(e) => {
        if (!(e.target instanceof Element) || !e.target.closest('.build-fix__controls')) onGo(finding)
      }}
    >
      <span role="gridcell" id={cellId(uid, index, 0)} className="build-fix__main">
        <Mark level={finding.level} />
        <Tooltip content={measure?.cut ? whole : ''}>
          <span className="build-fix__say" data-cut={measure?.cut ? '' : undefined}>
            {finding.say}
          </span>
        </Tooltip>
        {row.where && <span className="build-fix__where">{row.where}</span>}
      </span>
      <span className="build-fix__controls" role="presentation">
        {controls.map(control)}
      </span>
      {/* Every fix at its full width, never seen: what the row measures to know how many fit. Its words are in
          an attribute, so that they are on the page once. */}
      <span className="build-fix__ruler" aria-hidden="true">
        {finding.fixes.map((fix, at) => (
          <span key={at} data-ruler={fix.choices && fix.choices.length > 0 ? 'menu' : 'fix'} data-words={fix.label} />
        ))}
        <span data-ruler="more" data-words="More" />
        {row.unfolds && <span data-ruler="names" data-words={namesWords(row.unfolded)} />}
      </span>
    </div>
  )
}

interface EmptyRowProps {
  index: number
  uid: string
  inHand: boolean
  words: EmptyWords
  chord: string | undefined
  enabled: boolean
  onAct: () => void
}

function EmptyRowView({ index, uid, inHand, words, chord, enabled, onAct }: EmptyRowProps) {
  const hint =
    words.action === 'try' && words.invites && chord ? (
      <>
        {words.hint} Press <Kbd chord={chord} /> to try it.
      </>
    ) : (
      words.hint
    )
  return (
    <div role="row" className="build-fix__empty" data-row={index} data-empty={words.action}>
      <div role="gridcell" id={cellId(uid, index, 0)} data-in-hand={inHand ? '' : undefined}>
        <EmptyState
          title={words.title}
          hint={hint}
          action={
            <Button size="sm" tabIndex={-1} shortcut={chord} disabled={!enabled} onClick={onAct}>
              {words.action === 'try' ? 'Try it' : 'Examples'}
            </Button>
          }
        />
      </div>
    </div>
  )
}

/**
 * `children`: what stands above the findings and scrolls with them (the dock's lines that read the drawing),
 * as rows of the grid. The list is the scroller itself, so that taking the keyboard never scrolls it.
 * `notListed`: the dock says above the list that findings are not listed (`emptyWords`).
 */
export function FixList({ children, notListed = false }: { children?: ReactNode; notListed?: boolean }) {
  const findings = useFindings()
  const showIdeas = useBuild((s) => s.showIdeas)
  const open = useBuild((s) => s.openFinding)
  const fixCommand = useShellCommand('build.fix')
  const tryCommand = useShellCommand('run.toggle')
  const examplesCommand = useShellCommand('file.examples')
  const uid = useId()
  const list = useRef<HTMLDivElement>(null)
  const [unfolded, setUnfolded] = useState(NOTHING_UNFOLDED)
  const [hand, setHand] = useState<Hand | null>(null)
  /** The keyboard is in the list, and it is the keyboard that was used last: what is cut in its hand is shown whole. */
  const [byKeys, setByKeys] = useState(false)
  const [measures, setMeasures] = useState(NO_MEASURES)
  /** Counts what changes a row without changing the rows: the list's own width, the fonts arriving, a window grown narrow or wide. */
  const [laidOut, setLaidOut] = useState(0)

  const facts = useDocFacts(findings, unfolded, notListed)
  const rows = useMemo(() => {
    const where = new Map<Finding, string>()
    const names = new Map<NodeRef | EdgeRef, string>()
    findings.forEach((finding, index) => {
      where.set(finding, facts.where[index] ?? '')
      facts.names[index]?.forEach((name, at) => names.set(finding.all[at], name))
    })
    return listRows(findings, {
      showIdeas,
      unfolded,
      open,
      where: (finding) => where.get(finding) ?? '',
      nameOf: (ref) => names.get(ref) ?? '',
    })
  }, [findings, facts, showIdeas, unfolded, open])
  const stops = useMemo(() => stopsOf(rows), [rows])
  const stopsBefore = useRef(stops)
  const stopsNow = useRef(stops)
  /** The row that was unfolded last, until what it holds has been brought into view. */
  const unfoldedLast = useRef<string | null>(null)

  // The list changed under the keyboard: it is on the row that took the place of the one that went.
  useLayoutEffect(() => {
    if (hand !== null && !stops.includes(hand.row)) {
      const row = rowAfterChange(stopsBefore.current, rows, hand.row)
      setHand(row === null ? null : { row, cell: 0 })
    }
    stopsBefore.current = stops
    stopsNow.current = stops
  }, [hand, rows, stops])

  // The keyboard follows the finding that is opened, from wherever it was opened.
  useEffect(() => {
    if (open === null) return
    const key = findingKey(open)
    if (stopsNow.current.includes(key)) setHand((was) => (was?.row === key ? was : { row: key, cell: 0 }))
  }, [open])

  // The open row is in view when it opens, and again when the list changes around it.
  useEffect(() => {
    if (open === null) return
    list.current?.querySelector<HTMLElement>('[data-open]')?.scrollIntoView?.({ block: 'nearest' })
  }, [open, findings])

  // What the keyboard has in hand is in view.
  useEffect(() => {
    const el = list.current
    if (!el || hand === null || document.activeElement !== el) return
    el.querySelector<HTMLElement>('[data-in-hand]')?.closest<HTMLElement>('[data-row]')?.scrollIntoView?.({ block: 'nearest' })
  }, [hand])

  // What was just unfolded is in view: as much of it as fits under its own row, which stays.
  useEffect(() => {
    const key = unfoldedLast.current
    unfoldedLast.current = null
    const block = key === null ? null : blockOf(rows, key)
    const el = list.current
    if (!el || !block || block.to === block.from) return
    el.querySelector<HTMLElement>(`[data-row="${block.to}"]`)?.scrollIntoView?.({ block: 'nearest' })
    el.querySelector<HTMLElement>(`[data-row="${block.from}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }, [rows])

  // The widths change with the list's own width and when the fonts arrive. And what a row shows changes when
  // the window becomes a narrow one or stops being one, whatever that does to the list's width.
  useEffect(() => {
    const el = list.current
    if (!el) return
    const again = () => setLaidOut((count) => count + 1)
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined
    fonts?.addEventListener?.('loadingdone', again)
    let narrow = narrowWindow(window.innerWidth)
    const onWindow = () => {
      if (narrowWindow(window.innerWidth) === narrow) return
      narrow = !narrow
      again()
    }
    window.addEventListener('resize', onWindow)
    const stop = () => {
      fonts?.removeEventListener?.('loadingdone', again)
      window.removeEventListener('resize', onWindow)
    }
    if (typeof ResizeObserver === 'undefined') return stop
    let width = el.clientWidth
    // The dock is dragged taller and lower far more often than wider: only another width is news.
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return
      width = el.clientWidth
      again()
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      stop()
    }
  }, [])

  // Whenever the rows or their widths may have changed: how many fixes each row shows, measured on the row
  // itself (what is cut short is read from the row as it was drawn with that many, so this runs once more
  // after its own answer and then finds nothing new). And the buttons of the list are reached with the arrow
  // keys, so Tab passes them by (a kit menu button cannot be told so).
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    const next = new Map<string, Measure>()
    el.querySelectorAll<HTMLElement>('[data-finding-row]').forEach((row) => {
      const measure = measureRow(row)
      if (measure && row.dataset.findingRow) next.set(row.dataset.findingRow, measure)
    })
    setMeasures((was) => (sameMeasures(was, next) ? was : next))
    el.querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
      if (button.tabIndex !== -1) button.tabIndex = -1
    })
  }, [rows, measures, laidOut])

  const go = useCallback((finding: Finding) => {
    const el = list.current
    const inList = el !== null && document.activeElement === el
    setHand({ row: findingKey(finding.id), cell: 0 })
    void goToFinding(finding.id).finally(() => {
      if (inList) keepKeyboard(el)
    })
  }, [])

  const fix = useCallback((finding: Finding, chosen: Fix) => {
    const el = list.current
    const inList = el !== null && document.activeElement === el
    void applyFix(finding, chosen).finally(() => {
      if (inList) keepKeyboard(el)
    })
  }, [])

  const toggle = useCallback((key: string) => {
    unfoldedLast.current = key
    setUnfolded((was) => {
      const next = new Set(was)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }, [])

  const tryIt = useCallback(() => runOr('run.toggle', () => useRun.getState().toggle()), [])
  const openExamples = useCallback(() => runOr('file.examples', () => useUI.getState().openDialog('examples')), [])

  const handRow = hand === null ? undefined : rows.find((row) => row.key === hand.row)
  const handIndex = handRow ? rows.indexOf(handRow) : -1
  const controlsInHand = handRow?.type === 'finding' ? rowControls(handRow, measures.get(handRow.key)?.shown ?? Number.POSITIVE_INFINITY) : []
  const handCell = hand === null ? 0 : Math.min(hand.cell, controlsInHand.length)

  // What the keyboard has in hand, whole, when it is cut short: a row's sentence, or the words of a fix.
  let handTip = ''
  const handMeasure = handRow?.type === 'finding' ? measures.get(handRow.key) : undefined
  if (byKeys && handRow?.type === 'finding' && handMeasure) {
    const item = handCell > 0 ? controlsInHand[handCell - 1] : undefined
    if (handCell === 0) handTip = handMeasure.cut ? wholeOf(handRow) : ''
    else if (item?.type === 'fix' && handMeasure.cutControls.split(' ').includes(String(handCell - 1))) handTip = item.fix.label
  }

  const press = (row: DockRow, cell: number): void => {
    if (row.type === 'empty') {
      const command = facts.empty?.action === 'examples' ? examplesCommand : tryCommand
      if (!command.enabled) return
      if (facts.empty?.action === 'examples') openExamples()
      else tryIt()
    } else if (row.type === 'group') {
      if (row.folds) toggle(row.key)
    } else if (row.type === 'finding') {
      if (cell === 0) return go(row.finding)
      const item = controlsInHand[cell - 1]
      if (!item) return
      if (item.type === 'names') toggle(row.key)
      else if (item.type === 'fix' && !(item.fix.choices && item.fix.choices.length > 0)) fix(row.finding, item.fix)
      // A menu: opened as a key on its own button would open it, with its first entry in hand.
      else document.getElementById(cellId(uid, handIndex, cell))?.querySelector<HTMLButtonElement>('button')?.click()
    }
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    // The keys of a menu opened from one of the list's buttons are the menu's own.
    if (!(e.target instanceof Node) || !el.contains(e.target)) return
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || isImeKey(e.nativeEvent) || !LIST_KEYS.has(e.key)) return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') {
      // Back to the stage.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      return
    }
    setByKeys(true)
    // A button of the list that holds the keyboard itself (a menu's, after Esc closed its menu) hands it back.
    if (document.activeElement !== el) el.focus({ preventScroll: true })
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const row = nextRow(rows, handRow ? handRow.key : null, e.key === 'ArrowDown' ? 1 : -1)
      if (row !== null) setHand({ row, cell: 0 })
    } else if (e.key === 'Home' || e.key === 'End') {
      const row = endRow(rows, e.key === 'Home' ? 'first' : 'last')
      if (row !== null) setHand({ row, cell: 0 })
    } else if (!handRow) {
      const row = endRow(rows, 'first')
      if (row !== null) setHand({ row, cell: 0 })
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const by = e.key === 'ArrowRight' ? 1 : -1
      if (handRow.type === 'group' && handRow.folds) {
        // As in a tree: Right unfolds, Left folds.
        if (handRow.folded === by > 0) toggle(handRow.key)
      } else {
        setHand({ row: handRow.key, cell: Math.min(controlsInHand.length, Math.max(0, handCell + by)) })
      }
    } else {
      press(handRow, handCell)
    }
  }

  return (
    <div
      ref={list}
      className="build-fix"
      style={TONES}
      role="grid"
      aria-label="To fix"
      aria-activedescendant={handRow ? cellId(uid, handIndex, handCell) : undefined}
      tabIndex={0}
      data-build-fixlist=""
      data-k-control=""
      data-testid="build-fixlist"
      // A press in the list goes to a finding or applies a fix; it never moves the keyboard, which stays with
      // the stage, or in the list when it was there. It is the pointer's turn: the keyboard's tooltip goes.
      onMouseDown={(e) => {
        e.preventDefault()
        setByKeys(false)
      }}
      onKeyDownCapture={onKeyDown}
      onFocus={(e) => {
        if (e.target !== e.currentTarget) return
        setByKeys(e.currentTarget.matches(':focus-visible'))
        // The keyboard arrives: the open finding is in hand, or the first row.
        if (handRow) return
        const openRow = open === null ? undefined : rows.find((row) => row.key === findingKey(open))
        const row = openRow?.key ?? endRow(rows, 'first')
        if (row !== null) setHand({ row, cell: 0 })
      }}
      onBlur={(e) => {
        // The keyboard left the list (also into a menu of one of its buttons).
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setByKeys(false)
      }}
    >
      {handTip && <HandTip list={list} anchor={cellId(uid, handIndex, handCell)} text={handTip} />}
      {children}
      {rows.map((row, index) => {
        const inHand = row === handRow
        if (row.type === 'group') {
          return <GroupRowView key={row.key} row={row} index={index} uid={uid} inHand={inHand} onToggle={() => toggle(row.key)} />
        }
        if (row.type === 'name') {
          return (
            <div key={row.key} role="row" className="build-fix__name" data-row={index} onClick={() => go(row.finding)}>
              <span role="gridcell" id={cellId(uid, index, 0)}>
                {row.name}
              </span>
            </div>
          )
        }
        if (row.type === 'empty') {
          const words = facts.empty
          if (!words) return null
          const command = words.action === 'examples' ? examplesCommand : tryCommand
          return (
            <EmptyRowView
              key={row.key}
              index={index}
              uid={uid}
              inHand={inHand}
              words={words}
              chord={command.chord}
              enabled={command.enabled}
              onAct={words.action === 'examples' ? openExamples : tryIt}
            />
          )
        }
        return (
          <FindingRowView
            key={row.key}
            row={row}
            index={index}
            uid={uid}
            open={row.finding.id === open}
            cell={inHand ? handCell : null}
            measure={measures.get(row.key)}
            fixChord={fixCommand.chord}
            onGo={go}
            onFix={fix}
            onNames={(which) => toggle(which.key)}
          />
        )
      })}
    </div>
  )
}
