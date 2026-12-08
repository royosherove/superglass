import type { CasePage, CaseRow } from '../../factory/case'
import { inkFor, isHexColor, mix, parseHex, toHex } from '../../model/colors'
import { TONE_COLORS } from '../../model/factory'
import type { Color } from '../../model/types'
import { wrapText } from '../text'
import type { TextMeasurer } from '../text'

/**
 * Where everything of the business case goes on its page: ONE layout on 960 x 540, read by the PDF page, the
 * slide and the picture in the dialog, so that the three show the same page. It reads from the back of a room:
 * the figures of the two columns are 34 px high, the row names 20, the lines under "What this rests on" 14 (and
 * smaller only where nine lines of them would otherwise leave the page). Pure: the measurer is handed in.
 */
export const CASE_PAGE = { width: 960, height: 540 } as const

/** The sizes the page is read at. */
export const CASE_SIZES = { figure: 34, name: 20, line: 14, title: 24 } as const

/** One line of words: where its left end (or, of a line set to the right, its right end) stands on its baseline. */
export interface CaseLine {
  /** What it is, for whoever finds a line of the page: "title", "figure", "line"… */
  part: 'title' | 'stamp' | 'about' | 'head' | 'from' | 'name' | 'figure' | 'beside' | 'change' | 'restsOn' | 'line' | 'foot'
  text: string
  x: number
  baseline: number
  size: number
  bold: boolean
  color: Color
  /** True where `x` is the line's right end. */
  right?: true
}

export interface CaseLayout {
  background: Color
  lines: CaseLine[]
  /** Thin rules across the page, from side to side. */
  rules: Array<{ x1: number; x2: number; y: number; color: Color }>
}

export interface CaseInks {
  background: Color
  ink: Color
  muted: Color
  good: Color
  bad: Color
}

const DEFAULT_BACKGROUND: Color = '#0f172a'

/** The page's colours by the export's own rule: the drawing's background, the ink that reads on it, a quieter one, and the two tones of a change. */
export function caseInks(background: unknown): CaseInks {
  const page = typeof background === 'string' && isHexColor(background) ? toHex(parseHex(background)) : DEFAULT_BACKGROUND
  const ink = inkFor(page)
  return { background: page, ink, muted: mix(ink, page, 0.38), good: mix(TONE_COLORS.good, ink, 0.3), bad: mix(TONE_COLORS.bad, ink, 0.3) }
}

const SIDE = 36
const RIGHT = CASE_PAGE.width - SIDE
/** Where the three columns after the names begin. */
const COLUMNS = { today: 290, factory: 456, change: 764 } as const
const GAP = 8
const ROW_PITCH = 43
/** What a row takes more where its change stands under it: the note stays clear of the next row's figure. */
const NOTE_ROOM = 12
/** How far under a row's baseline such a note stands: under the row's own figures, a "$" too. */
const NOTE_DROP = 18
const LINE_PITCH = 16
/** The lowest baseline a line under "What this rests on" may stand on: the foot is under it. */
const LAST_LINE = 512
const FOOT_BASELINE = 528
/** The sizes tried for the lines under "What this rests on", the first that lets them all stand on the page. */
const LINE_SIZES = [CASE_SIZES.line, 13, 12, 11, 10] as const
const BULLET = '- '

/** A row: its name, today's figure, the factory's figures with the words beside them, and the change at the right, or under the row where it has no room there. */
function rowLines(row: CaseRow, baseline: number, inks: CaseInks, measure: TextMeasurer): CaseLine[] {
  const out: CaseLine[] = [{ part: 'name', text: row.name, x: SIDE, baseline, size: CASE_SIZES.name, bold: false, color: inks.ink }]
  out.push({ part: 'figure', text: row.today ?? '–', x: COLUMNS.today, baseline, size: CASE_SIZES.figure, bold: true, color: row.today === null ? inks.muted : inks.ink })
  let x: number = COLUMNS.factory
  for (const part of row.factory) {
    const size = part.figure ? CASE_SIZES.figure : CASE_SIZES.line
    out.push({ part: part.figure ? 'figure' : 'beside', text: part.text, x, baseline, size, bold: part.figure, color: part.figure ? inks.ink : inks.muted })
    x += measure(part.text, size, part.figure, false) + GAP
  }
  if (row.change === null) return out
  const color = row.better === null ? inks.muted : row.better ? inks.good : inks.bad
  const size = 15
  const beside = wrapText(row.change, RIGHT - COLUMNS.change, size, true, { measure })
  if (x <= COLUMNS.change && beside.length <= 2) {
    const first = beside.length === 2 ? baseline - 17 : baseline
    beside.forEach((text, i) => out.push({ part: 'change', text, x: COLUMNS.change, baseline: first + i * 17, size, bold: true, color }))
  } else {
    out.push({ part: 'change', text: row.change, x: COLUMNS.factory, baseline: baseline + NOTE_DROP, size: 12, bold: true, color })
  }
  return out
}

/** The lines under "What this rests on", wrapped at the first size at which they all stand over the foot. */
function restLines(lines: readonly string[], first: number, inks: CaseInks, measure: TextMeasurer): CaseLine[] {
  const indent = measure(BULLET, CASE_SIZES.line, false, false)
  for (const size of LINE_SIZES) {
    const pitch = Math.round((LINE_PITCH * size) / CASE_SIZES.line)
    const out: CaseLine[] = []
    let baseline = first
    for (const line of lines) {
      wrapText(line, RIGHT - SIDE - indent, size, false, { measure }).forEach((text, i) => {
        if (i === 0) out.push({ part: 'line', text: BULLET.trim(), x: SIDE, baseline, size, bold: false, color: inks.muted })
        out.push({ part: 'line', text, x: SIDE + indent, baseline, size, bold: false, color: inks.ink })
        baseline += pitch
      })
    }
    if (baseline - pitch <= LAST_LINE || size === LINE_SIZES[LINE_SIZES.length - 1]) return out
  }
  return []
}

export function caseLayout(page: CasePage, inks: CaseInks, measure: TextMeasurer): CaseLayout {
  const lines: CaseLine[] = [
    { part: 'title', text: page.title, x: SIDE, baseline: 42, size: CASE_SIZES.title, bold: true, color: inks.ink },
    { part: 'stamp', text: page.stamp, x: RIGHT, baseline: 42, size: 15, bold: false, color: inks.muted, right: true },
    { part: 'about', text: page.about, x: SIDE, baseline: 63, size: 15, bold: false, color: inks.muted },
  ]
  for (const [column, x] of [[page.today, COLUMNS.today], [page.factory, COLUMNS.factory]] as const) {
    lines.push({ part: 'head', text: column.head, x, baseline: 90, size: 15, bold: true, color: inks.ink })
    lines.push({ part: 'from', text: column.from, x, baseline: 106, size: 13, bold: false, color: inks.muted })
  }
  let baseline = 146
  for (const row of page.rows) {
    const placed = rowLines(row, baseline, inks, measure)
    lines.push(...placed)
    baseline += ROW_PITCH + (placed.some((line) => line.part === 'change' && line.baseline > baseline) ? NOTE_ROOM : 0)
  }
  const rule = baseline - ROW_PITCH + 20
  lines.push({ part: 'restsOn', text: page.restsOn, x: SIDE, baseline: rule + 20, size: 15, bold: true, color: inks.ink })
  lines.push(...restLines(page.lines, rule + 39, inks, measure))
  lines.push({ part: 'foot', text: page.foot, x: RIGHT, baseline: FOOT_BASELINE, size: 11, bold: false, color: inks.muted, right: true })
  return { background: inks.background, lines, rules: [116, rule].map((y) => ({ x1: SIDE, x2: RIGHT, y, color: inks.muted })) }
}
