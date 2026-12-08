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
  value: ExportFormat
  onChange: (format: ExportFormat) => void
  /** Double-clicking a format exports it straight away. */
  onExport: () => void
  /** Formats this browser cannot produce, with the reason to show in place of their description. */
  unavailable: Partial<Record<ExportFormat, string>>
}

/**
 * The formats, grouped, as a list box: one Tab stop, the arrow keys move through the formats (and choose as
 * they go, like radio buttons), Home and End jump to the ends, a letter jumps to the next format starting with it.
 */
export function FormatList({ what = 'diagram', value, onChange, onExport, unavailable }: FormatListProps) {
  const id = useId()
  const rows = useRef(new Map<ExportFormat, HTMLDivElement>())
  const groups = formatGroups(what)
  const list = formatList(what)

  const go = (format: ExportFormat) => {
    onChange(format)
    rows.current.get(format)?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    let next: ExportFormat | null = null
    if (e.key === 'ArrowDown') next = neighbourFormat(value, 1, what)
    else if (e.key === 'ArrowUp') next = neighbourFormat(value, -1, what)
    else if (e.key === 'Home') next = list[0].id
    else if (e.key === 'End') next = list[list.length - 1].id
    else if (e.key.length === 1 && /\S/.test(e.key)) {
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
    <div className="xd__formats" role="listbox" aria-label="Format" aria-orientation="vertical" onKeyDown={onKeyDown}>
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
                tabIndex={selected ? 0 : -1}
                data-autofocus={selected ? '' : undefined}
                data-format={entry.id}
                onClick={() => go(entry.id)}
                onDoubleClick={onExport}
              >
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
