import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Tooltip } from '../kit'

/**
 * What the lists of voices of Settings share: the voices of this computer (./AgentVoicePart.tsx) and the
 * voices of a speech service (./ConnectionsPart.tsx) are each one list box that is one stop of the Tab key,
 * in which the arrows, Home and End move the choice, and a name of a voice stands on one line.
 */

/** One row of a list of voices: the row that keeps nothing first, with null as its key, then each voice by its name and what stands after it. */
export interface VoiceRow {
  key: string | null
  name: string
  hint: string
}

/** Where a key takes the choice from the row at `at` in a list of `rows`: the arrows by one row, Home and End to the ends. */
function rowAfter(key: string, at: number, rows: number): number | null {
  const to: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows - 1 }
  return key in to ? Math.max(0, Math.min(rows - 1, to[key])) : null
}

/**
 * The name of a voice on one line, cut at its end where it is short of room (./settings.css). Cut, it is whole
 * at a rest of the pointer: the bubble draws it as text, and no attribute of the page holds a name.
 */
export function VoiceName({ className, children }: { className: string; children: string | undefined }) {
  const [cut, setCut] = useState(false)
  return (
    <Tooltip content={cut ? <bdi className="settings__voice-whole">{children}</bdi> : null}>
      <bdi className={className} onPointerEnter={(e) => setCut(e.currentTarget.scrollWidth > e.currentTarget.clientWidth)}>
        {children}
      </bdi>
    </Tooltip>
  )
}

/**
 * The list box of voices: one stop of the Tab key; the arrow keys, Home and End move the choice among the rows,
 * and the marked row stays in sight inside the list, as the rows open (`seen`) and as the keys move it. The row
 * that keeps nothing says its name in the app's own words and a name of a voice after it; a voice says its name
 * and, after it, what `strangersHints` says: the text of a service, cut on its line, or a word that keeps its room.
 */
export function VoiceListBox({ rows, marked, label, seen = true, strangersHints = false, onPick }: { rows: readonly VoiceRow[]; marked: string | null | undefined; label: string; seen?: boolean; strangersHints?: boolean; onPick(key: string | null): void }) {
  const list = useRef<HTMLUListElement>(null)
  const option = useId()
  const markedAt = rows.findIndex((row) => row.key === marked)
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [marked, seen])

  const move = (event: KeyboardEvent): void => {
    const to = rowAfter(event.key, markedAt, rows.length)
    if (to === null) return
    event.preventDefault()
    if (to !== markedAt) onPick(rows[to].key)
  }

  return (
    <ul ref={list} className="settings__voices" role="listbox" aria-label={label} tabIndex={0} aria-activedescendant={markedAt < 0 ? undefined : `${option}-${markedAt}`} onKeyDown={move}>
      {rows.map((row, at) => (
        <li key={row.key === null ? 'default' : `voice ${row.key}`} id={`${option}-${at}`} role="option" aria-selected={row.key === marked} onClick={() => onPick(row.key)}>
          {row.key === null ? <span>{row.name}</span> : <VoiceName className="settings__voice-name">{row.name}</VoiceName>}
          {row.key === null ? <VoiceName className="settings__voice-name">{row.hint}</VoiceName> : strangersHints ? <VoiceName className="settings__voice-name settings__voice-said">{row.hint}</VoiceName> : <span>{row.hint}</span>}
        </li>
      ))}
    </ul>
  )
}
