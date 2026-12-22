import type { CSSProperties, ReactElement, ReactNode, WheelEvent } from 'react'
import { PLATE } from './plateLook'

/**
 * The list that hangs under a word of a reader's bar (./readerBar.tsx) while it is open: the layers
 * (./layerTicks.tsx), the saved views (./viewsOfTheBar.tsx) and the names found (./nameFinder.tsx) are all
 * drawn with it. It has a bound of its own and its rows move inside it, under the wheel too
 * (`movedByTheWheel`); a head stays in sight over them and a foot under them. Under a word that stands at the
 * left of a bar that has folded, the list is moved in from the left edge of the screen (`movedIn`).
 * A name in a row is what a stranger wrote: it is said as text on one line, cut where it is long.
 */

/** The height of a row of the list, in px. */
const ROW = 34

/** Under its word, from the right edge of the word leftwards: the words stand in the right half of the bar. */
const LIST: CSSProperties = {
  ...PLATE,
  position: 'absolute',
  top: 'calc(100% + 6px)',
  right: 0,
  boxSizing: 'border-box',
  width: 'max-content',
  minWidth: '100%',
  maxWidth: 'min(280px, 100vw - 24px)',
  maxHeight: 'min(420px, 100vh - 64px)',
  display: 'flex',
  flexDirection: 'column',
  padding: '2px',
}
/** The rows move inside the list where they are more than it has room for. */
const ROWS: CSSProperties = { flex: '0 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto', overscrollBehavior: 'contain', touchAction: 'pan-y' }
/** A row that can be pressed. */
export const ROW_LOOK: CSSProperties = { appearance: 'none', flex: 'none', display: 'flex', alignItems: 'center', gap: '8px', height: `${ROW}px`, margin: 0, padding: '0 8px', border: 0, borderRadius: '6px', font: 'inherit', color: 'inherit', background: 'transparent', textAlign: 'start', cursor: 'pointer' }
/** A name is one line, cut where the list has no more room for it. */
const NAME: CSSProperties = { flex: '0 1 auto', minWidth: 0, lineHeight: '20px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }

/** A line that is said to a reader who hears the page, and not drawn. */
export const HEARD_ONLY: CSSProperties = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }

/** What a wheel counts in, as a browser says it (`deltaMode`), beyond px: lines and pages. */
const LINES = 1
const PAGES = 2

/**
 * Where a wheel moves a list that stands at `at` px from its top: by as many px as the wheel counts, by a row
 * for each line, and by the height of its room less a row for each page. No further than the ends of the
 * list, however large the number.
 */
export function movedByTheWheel(at: number, { deltaY, deltaMode }: Pick<WheelEvent, 'deltaY' | 'deltaMode'>, { clientHeight, scrollHeight }: Pick<HTMLElement, 'clientHeight' | 'scrollHeight'>): number {
  const each = deltaMode === PAGES ? clientHeight - ROW : deltaMode === LINES ? ROW : 1
  return Math.min(Math.max(at + deltaY * each, 0), Math.max(scrollHeight - clientHeight, 0))
}

/** The frame keeps every wheel from its page (./guestManners.ts), so no browser moves a list under one: the list moves itself. */
function moveByTheWheel(wheel: WheelEvent<HTMLElement>): void {
  const rows = wheel.currentTarget
  rows.scrollTop = movedByTheWheel(rows.scrollTop, wheel, rows)
}

/** A name as a row says it. */
export const nameInARow = (name: string): ReactElement => <bdi style={NAME}>{name}</bdi>

/**
 * The open list of the word `of`, with a foot under its rows and a head over them where it has one; `role`
 * says what the rows are together, where they are not controls of their own kind. It stands over the stage and
 * yields to no card (./card/whatStands.ts finds it by its mark).
 */
export function listUnder(of: string, rows: ReactNode, foot?: ReactNode, role?: 'list', head?: ReactNode): ReactElement {
  return (
    // Measured at every picture of the list: what it holds decides how wide it is.
    <div ref={(laid) => movedIn(laid)} data-open-list={of} style={LIST}>
      {head}
      <div role={role} style={ROWS} onWheel={moveByTheWheel}>
        {rows}
      </div>
      {foot}
    </div>
  )
}

/** The least room between an open list and the left edge of the screen, in px. */
const AT_THE_EDGE = 8

/**
 * A list hangs from the right edge of its word leftwards, so under a word at the left of a bar that has folded
 * it would lie past the left edge of the screen: it is moved in.
 */
function movedIn(laid: HTMLElement | null): void {
  if (!laid) return
  laid.style.transform = ''
  const { left, width } = laid.getBoundingClientRect()
  if (width > 0 && left < AT_THE_EDGE) laid.style.transform = `translateX(${AT_THE_EDGE - left}px)`
}
