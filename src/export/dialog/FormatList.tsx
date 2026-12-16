import { Box, Braces, Clapperboard, FileImage, FileText, Film, Image, PenTool, Presentation, Repeat, ScrollText } from 'lucide-react'
import { useId, useRef } from 'react'
import type { ComponentType, KeyboardEvent } from 'react'
import type { ExportFormat, ExportWhat } from '../index'
import { formatGroups, formatList, neighbourFormat } from './formats'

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

export interface FormatListProps {
  /** What is exported: the list is that entry's formats. The diagram's when absent, and always in Basic. */
  what?: ExportWhat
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
}

/**
 * The formats, grouped, as a list box: one Tab stop, the arrow keys move through the formats (their options show
 * as they go), Home and End jump to the ends, a letter jumps to the next format starting with it.
 *
 * Each row begins with a tick box: the ticked formats are the ones Export makes. Space turns the box of the row
 * in hand, a press on a box turns it, and a press on a name moves the tick there while no more than one is
 * ticked. The boxes are drawn like the kit's and are no stop of the keyboard. A list of one format has no boxes.
 */
export function FormatList({ what = 'diagram', value, onChange, ticked, onPick, onTick, onExport, unavailable }: FormatListProps) {
  const id = useId()
  const rows = useRef(new Map<ExportFormat, HTMLDivElement>())
  const groups = formatGroups(what)
  const list = formatList(what)
  const boxes = list.length > 1

  const go = (format: ExportFormat, take = onChange) => {
    take(format)
    rows.current.get(format)?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    let next: ExportFormat | null = null
    if (e.key === 'ArrowDown') next = neighbourFormat(value, 1, what)
    else if (e.key === 'ArrowUp') next = neighbourFormat(value, -1, what)
    else if (e.key === 'Home') next = list[0].id
    else if (e.key === 'End') next = list[list.length - 1].id
    else if (e.key === ' ') {
      e.preventDefault()
      if (boxes) onTick(value)
      return
    } else if (e.key.length === 1 && /\S/.test(e.key)) {
      // Type a letter: the next format whose name starts with it, wrapping round (P: PNG, PowerPoint, PDF).
      const letter = e.key.toLowerCase()
      const from = list.findIndex((entry) => entry.id === value)
      for (let step = 1; step <= list.length; step++) {
        const entry = list[(from + step) % list.length]
        if (entry.name.toLowerCase().startsWith(letter)) {
          next = entry.id
          break
        }
      }
      if (next === null) return
    } else return
    e.preventDefault()
    go(next)
  }

  return (
    <div className={boxes ? 'xd__formats xd__formats--ticks' : 'xd__formats'} role="listbox" aria-label="Format" aria-orientation="vertical" onKeyDown={onKeyDown}>
      {groups.map((group, index) => (
        <div key={group.title} className="xd__group" role="group" aria-labelledby={`${id}-group-${index}`}>
          <div id={`${id}-group-${index}`} className="xd__group-title">
            {group.title}
          </div>
          {group.formats.map((entry) => {
            const selected = entry.id === value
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
    </div>
  )
}
