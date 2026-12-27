import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { FACTORY_LIMITS } from '../../model/validate'
import { MIXED_WORD } from '../factory/build/panel/fields'
import { Button, IconButton, MenuButton, TextField } from '../kit'
import type { ListEntry } from './needs'
import { ADD, removeWord, tooLongSays } from './words'

/**
 * A NEED THAT IS A LIST, SAID WORD BY WORD (the row of the part "What it needs": ./NeedsPart.tsx): a chip for
 * each word that the slots say, in the order said, each with its cross; then "Add", which lists the words of the
 * map's list that are not said yet. A list for which the map closes no words has a short field in the place of
 * that list: what is typed there is added on Enter, by "Add" and when the keyboard leaves the field. What the
 * words are is ./needs.ts's; a fact stays what a definition file writes for a list.
 */

/** The field of a typed word takes the room that the chips leave on their line, and a line of its own where that is too little to type in. */
const TYPED = { flex: '1 1 7em', minWidth: '5em' } as const

interface ListFieldProps {
  list: ListEntry
  /** How a value is stated: the grey text of the field of a typed word. */
  stated?: string
  /** Says to each selected slot what `next` makes of what it says, in one undo step. */
  sayEach: (next: (said: string) => string | undefined) => void
  /** No slot can keep a word: none says the need, and each holds as many facts as a file keeps. */
  rests: boolean
  /** The cross of the last word was pressed with the keyboard on it: the row goes, and the keyboard must go on to a place that stays. */
  onGone: () => void
  /** What the screen says for a word of the file, on its chip and in the list of "Add"; as written where nothing is handed. */
  wordOf?: (word: string) => string
}

/** A word as a file writes it. */
const asWritten = (word: string): string => word

export function ListField({ list, stated, sayEach, rests, onGone, wordOf = asWritten }: ListFieldProps) {
  const row = useRef<HTMLDivElement>(null)
  /** Why the last words were not added: they would have made a fact longer than a value holds, or a definition file cannot say them. */
  const [notAdded, setNotAdded] = useState<string>()
  /** What is typed in the field of an open list. */
  const [draft, setDraft] = useState('')
  /** The field of a typed word, where the list has one. */
  const field = () => row.current?.querySelector<HTMLInputElement>('input')
  /** The place of a cross that was pressed with the keyboard on it: the keyboard goes to the cross that stands there now, else to the field of a typed word or to "Add". */
  const keyboardTo = useRef<number>(undefined)
  useEffect(() => {
    const crosses = row.current?.querySelectorAll<HTMLElement>('.bf-chip button') ?? []
    const add = row.current?.querySelector<HTMLButtonElement>(':scope > button')
    const place = keyboardTo.current
    keyboardTo.current = undefined
    if (place !== undefined) (crosses[place] ?? field() ?? add)?.focus()
    // "Add" rests once the last word is said: the keyboard that stood on it goes to the cross of that word, never nowhere.
    else if (add?.disabled && document.activeElement === add) crosses[crosses.length - 1]?.focus()
  })

  /** Says the words last, where the fact of every slot still fits; tells whether they were taken. */
  const add = (words: readonly string[]): boolean => {
    const letters = list.longest(words)
    const fits = letters <= FACTORY_LIMITS.factValue
    setNotAdded(fits ? undefined : tooLongSays(FACTORY_LIMITS.factValue, letters))
    if (fits && letters > 0) sayEach((said) => list.more(said, words))
    return fits
  }
  /** Adds what is typed; the field empties once its words are said, also where every slot said them already. */
  const addTyped = (text: string) => {
    const typed = list.typed(text)
    if ('refused' in typed) setNotAdded(typed.refused)
    else if (add(typed.words)) setDraft('')
  }
  /** Escape empties a field that holds something, and goes no further: the kit would leave the field, and what is typed would be added. */
  const emptied = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Escape' || draft === '') return
    event.preventDefault()
    event.stopPropagation()
    setDraft('')
    setNotAdded(undefined)
  }
  const cross = (place: number, hadKeyboard: boolean) => {
    setNotAdded(undefined)
    if (hadKeyboard && list.items.length === 1) onGone()
    else if (hadKeyboard) keyboardTo.current = place
    sayEach((said) => list.fewer(said, place))
  }
  return (
    <>
      <div ref={row} className="bf-about__chips">
        {list.differ && <span className="bf-note">{MIXED_WORD}</span>}
        {list.items.map((word, place) => (
          // By its place: a word may stand twice, and the cross that follows a crossed chip keeps the keyboard.
          <span key={place} className="bf-chip">
            <span title={wordOf(word)}>{wordOf(word)}</span>
            <IconButton size="sm" icon={<X />} label={removeWord(wordOf(word))} onClick={(event) => cross(place, document.activeElement === event.currentTarget)} />
          </span>
        ))}
        {list.open ? (
          <>
            <div style={TYPED}>
              <TextField size="sm" value={draft} placeholder={stated} maxLength={FACTORY_LIMITS.factValue} autoCapitalize="off" spellCheck={false} disabled={rests} onChange={setDraft} onCommit={addTyped} onKeyDown={emptied} />
            </div>
            <Button
              size="sm"
              disabled={rests}
              // A press of the pointer adds at once and leaves the keyboard in the field: the chip that comes may move the button away before the pointer is let go, and no click would follow.
              onMouseDown={(event) => {
                if (event.button !== 0) return
                event.preventDefault()
                addTyped(draft)
                field()?.focus()
              }}
              // What arrives here after such a press was handled there; the keyboard's Enter and Space arrive here alone.
              onClick={(event) => {
                if (event.detail !== 0) return
                addTyped(draft)
                field()?.focus()
              }}
            >
              {ADD}
            </Button>
          </>
        ) : (
          <MenuButton className="bf-another" label={ADD} size="sm" disabled={rests || list.unsaid.length === 0} items={() => list.unsaid.map((word) => ({ id: word, label: wordOf(word), onSelect: () => add([word]) }))} />
        )}
      </div>
      {notAdded !== undefined && (
        <p className="bf-note bf-note--bad" role="status">
          {notAdded}
        </p>
      )}
    </>
  )
}
