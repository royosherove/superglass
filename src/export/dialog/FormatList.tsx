import { Box, Braces, Clapperboard, Code, FileImage, FileText, Film, Image, PenTool, Presentation, Repeat, ScrollText } from 'lucide-react'
import { useId, useRef } from 'react'
import type { ComponentType, KeyboardEvent } from 'react'
import { cx } from '../../ui/kit'
import type { ExportFormat } from '../index'
import { formatGroups, formatList } from './formats'
import type { WindowEntry } from './formats'

type Glyph = ComponentType<{ size?: number; strokeWidth?: number; className?: string; 'aria-hidden'?: boolean }>

const ICONS: Partial<Record<ExportFormat, Glyph>> = {
  png: Image,
  jpeg: FileImage,
  svg: PenTool,
  pptx: Presentation,
  pdf: FileText,
  mp4: Film,
  webm: Clapperboard,
  gif: Repeat,
  glb: Box,
  json: Braces,
  md: ScrollText,
}

/** The key of the row that is no format, among the rows of the list. */
const NO_FORMAT = 'no format'

/** A row at the foot of the list, in a group of its own, that is no format: it has no tick box and exports nothing. */
export interface RowUnderFormats {
  group: string
  name: string
  about: string
  /** In hand in the place of a format: no format is the one in hand while it is. */
  inHand: boolean
  /** A press on the row, or the keyboard, takes it in hand. */
  onTake: () => void
  /** A double press on the row: what it does in the place of an export. */
  onDouble: () => void
}

export interface FormatListProps {
  /** What is exported: the list is that entry's formats. The diagram's when absent, and always in Basic. */
  what?: WindowEntry
  /** The format in hand: its options show beside the list. */
  value: ExportFormat
  /** The keyboard takes a format in hand. */
  onChange: (format: ExportFormat) => void
  /** The formats whose boxes are ticked: what Export makes. */
  ticked: ExportFormat[]
  /** A press on the name of a row. */
  onPick: (format: ExportFormat) => void
  /** A press on the box of a row, or Space on the row in hand. */
  onTick: (format: ExportFormat) => void
  /** Double-clicking a format exports what is ticked straight away. */
  onExport: () => void
  /** Formats this browser cannot produce, with the reason to show in place of their description. */
  unavailable: Partial<Record<ExportFormat, string>>
  /** The row under the formats, where the dialog has one. */
  under?: RowUnderFormats
  /** One format is made at a time: the list has no boxes, and the format in hand is the one. */
  oneAtATime?: boolean
}

/**
 * The formats, grouped, as a list box: one Tab stop, the arrow keys move through the formats (their options show
 * as they go), Home and End jump to the ends, a letter jumps to the next format starting with it.
 *
 * Each row begins with a tick box: the ticked formats are the ones Export makes. Space turns the box of the row
 * in hand, a press on a box turns it, and a press on a name moves the tick there while no more than one is
 * ticked. The boxes are drawn like the kit's and are no stop of the keyboard. A list of one format has no boxes,
 * and neither has a list that makes one format at a time.
 *
 * A row under the formats is one more stop of the same keys, after the last format: ArrowDown and End reach it,
 * its first letter finds it, ArrowUp and Home leave it. Space does nothing on it.
 */
export function FormatList({ what = 'diagram', value, onChange, ticked, onPick, onTick, onExport, unavailable, under, oneAtATime = false }: FormatListProps) {
  const id = useId()
  const rows = useRef(new Map<string, HTMLDivElement>())
  const groups = formatGroups(what)
  const list = formatList(what)
  const boxes = list.length > 1 && !oneAtATime

  const go = (format: ExportFormat, take = onChange) => {
    take(format)
    rows.current.get(format)?.focus()
  }

  const goUnder = () => {
    under?.onTake()
    rows.current.get(NO_FORMAT)?.focus()
  }

  /** The stops of the keyboard, top to bottom: the formats, then the row under them. */
  const stops: { id: ExportFormat | typeof NO_FORMAT; name: string }[] = under ? [...list, { id: NO_FORMAT, name: under.name }] : list
  const onUnder = under?.inHand === true

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    let next: ExportFormat | typeof NO_FORMAT | null = null
    const at = Math.max(0, stops.findIndex((stop) => stop.id === (onUnder ? NO_FORMAT : value)))
    if (e.key === 'ArrowDown') next = stops[Math.min(stops.length - 1, at + 1)].id
    else if (e.key === 'ArrowUp') next = stops[Math.max(0, at - 1)].id
    else if (e.key === 'Home') next = stops[0].id
    else if (e.key === 'End') next = stops[stops.length - 1].id
    else if (e.key === ' ') {
      e.preventDefault()
      if (boxes && !onUnder) onTick(value)
      return
    } else if (e.key.length === 1 && /\S/.test(e.key)) {
      // Type a letter: the next row whose name starts with it, wrapping round (P: PNG, PowerPoint, PDF).
      const letter = e.key.toLowerCase()
      for (let step = 1; step <= stops.length; step++) {
        const stop = stops[(at + step) % stops.length]
        if (stop.name.toLowerCase().startsWith(letter)) {
          next = stop.id
          break
        }
      }
      if (next === null) return
    } else return
    e.preventDefault()
    if (next === NO_FORMAT) goUnder()
    else go(next)
  }

  return (
    <div className={cx('xd__formats', boxes && 'xd__formats--ticks', under && 'xd__formats--under')} role="listbox" aria-label="Format" aria-orientation="vertical" onKeyDown={onKeyDown}>
      {groups.map((group, index) => (
        <div key={group.title} className="xd__group" role="group" aria-labelledby={`${id}-group-${index}`}>
          <div id={`${id}-group-${index}`} className="xd__group-title">
            {group.title}
          </div>
          {group.formats.map((entry) => {
            const selected = !onUnder && entry.id === value
            const Icon = ICONS[entry.id] ?? Image
            const problem = unavailable[entry.id]
            return (
              <div
                key={entry.id}
                ref={(element) => {
                  if (element) rows.current.set(entry.id, element)
                  else rows.current.delete(entry.id)
                }}
                className="xd__format"
                role="option"
                aria-selected={selected}
                aria-checked={boxes ? ticked.includes(entry.id) : undefined}
                tabIndex={selected ? 0 : -1}
                data-autofocus={selected ? '' : undefined}
                data-format={entry.id}
                onClick={() => go(entry.id, onPick)}
                onDoubleClick={onExport}
              >
                {boxes && (
                  // The look of the kit's tick box, which hangs on a real input. The row says the tick itself, and the
                  // input is neither a stop of the keyboard nor heard: a press on it turns the box and goes no further.
                  <span className="k-check xd__format-tick" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      className="k-check__input"
                      checked={ticked.includes(entry.id)}
                      tabIndex={-1}
                      aria-hidden
                      onChange={() => {
                        onTick(entry.id)
                        go(entry.id)
                      }}
                    />
                    <span className="k-check__box" aria-hidden>
                      <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M2.5 6.2 5 8.6l4.5-5" />
                      </svg>
                    </span>
                  </span>
                )}
                <Icon className="xd__format-icon" size={16} strokeWidth={1.75} aria-hidden />
                <span className="xd__format-name">{entry.name}</span>
                {problem ? (
                  <span className="xd__format-note">Not available in this browser</span>
                ) : (
                  <span className="xd__format-about">{entry.description}</span>
                )}
              </div>
            )
          })}
        </div>
      ))}
      {under && (
        <div className="xd__group xd__group--under" role="group" aria-labelledby={`${id}-group-under`}>
          <div id={`${id}-group-under`} className="xd__group-title">
            {under.group}
          </div>
          <div
            ref={(element) => {
              if (element) rows.current.set(NO_FORMAT, element)
              else rows.current.delete(NO_FORMAT)
            }}
            className="xd__format xd__format--no-tick"
            role="option"
            aria-selected={onUnder}
            tabIndex={onUnder ? 0 : -1}
            onClick={goUnder}
            onDoubleClick={under.onDouble}
          >
            <Code className="xd__format-icon" size={16} strokeWidth={1.75} aria-hidden />
            <span className="xd__format-name">{under.name}</span>
            <span className="xd__format-about">{under.about}</span>
          </div>
        </div>
      )}
    </div>
  )
}
