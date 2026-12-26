import { useEffect, useId, useState } from 'react'
import type { ArchDocument, ID } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useMap } from './useMap'
import { NOT_IN_THE_FILE, andMore } from './words'
import { leftOutUnder } from './writtenNow'

/**
 * Under the rows of the part "What it needs": what the definition file leaves out of the selected slots, each
 * sentence once and in the words of a save. Nothing is drawn where there is no such sentence, while the map has
 * not come, and where no file is written. The note bears the mark `data-left-out`; a screen reader reads it as a
 * list under its first line, and nothing in it takes the keyboard.
 */

/** The most sentences that the note shows before it counts the rest: as many as a shape keeps facts. */
export const MOST_SENTENCES = FACTORY_LIMITS.facts

/** A sentence wraps inside the part and is never cut: a word with no blank in it breaks where the line ends. */
const NOTE = { marginTop: 'var(--sp-2)', minWidth: 0, overflowWrap: 'anywhere' } as const
const LINE = { margin: 0 } as const
const SENTENCES = { margin: 0, paddingLeft: '1.2em' } as const

/**
 * The drawing that the note is about: the drawing as it stands, but while a gesture is open the one that the
 * note had before. The store tells every listener when a gesture ends, and the note then takes what it left.
 */
function useDrawingAtRest(): ArchDocument {
  const [doc, setDoc] = useState(() => useDoc.getState().doc)
  useEffect(() => {
    const take = (): void => {
      const store = useDoc.getState()
      if (!store.inGesture()) setDoc(store.doc)
    }
    take()
    return useDoc.subscribe(take)
  }, [])
  return doc
}

export function MissingNote({ ids }: { ids: readonly ID[] }) {
  const map = useMap()
  const doc = useDrawingAtRest()
  const lead = useId()
  const sentences = map ? leftOutUnder(doc, map, ids) : []
  if (sentences.length === 0) return null
  const rest = sentences.length - MOST_SENTENCES
  return (
    <div className="bf-note" style={NOTE} data-left-out>
      <p id={lead} style={LINE}>
        {NOT_IN_THE_FILE}
      </p>
      <ul aria-labelledby={lead} style={SENTENCES}>
        {sentences.slice(0, MOST_SENTENCES).map((sentence, place) => (
          <li key={place}>{sentence}</li>
        ))}
      </ul>
      {rest > 0 && <p style={LINE}>{andMore(rest)}</p>}
    </div>
  )
}
