import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import type { DefinitionMap } from '../../definition/map'
import { MOST } from '../../definition/said'
import { FACT, asKey, blockOf, keyOf } from '../../definition/words'
import type { NodeItem } from '../../model/types'
import { MIXED_WORD } from '../factory/build/panel/fields'
import { common, isMixed, unmix } from '../inspector/mixed'
import { Button, Field, IconButton, TextField } from '../kit'
import { axisWord } from './answers'
import { ListField } from './ListField'
import { forEachEntry, oneLine } from './needs'
import { FOR_EACH, IT_IS, LESS, MORE, NAME_IN_THE_FILE, REMOVE_IT_IS } from './words'

/**
 * THE ROWS OF A SLOT THAT ARE NOT ITS NEEDS (drawn by ./NeedsPart.tsx, where they stand by ./needs.ts): the row in
 * which a slot says what it is, and, behind one word under the last row, the rarer keys of a definition file:
 * the slot's name in the file and the axes along which what fills it differs. Each row writes a fact of the
 * shapes as a file writes the key.
 */

/** Lets the list take the room beside the cross at its row's end. */
const GROWS = { flex: '1 1 auto', minWidth: 0 } as const
/** The word that opens the rarer rows stands at the left under the last row, as wide as its letters. */
const WORD = { alignSelf: 'flex-start' } as const

interface ItIsProps {
  /** What is picked, in the words of its list: the closed list may cut a long name, a resting pointer reads it whole. */
  picked?: string
  /** A shape says what it is: the cross takes that back. */
  said: boolean
  onRemove: (cross: HTMLElement) => void
  /** Why the list rests; nothing where it does not. */
  note?: string
  /** The cross was pressed with the keyboard on it: the keyboard goes to the list, wherever the row then stands. */
  keyboardRef: RefObject<boolean>
  /** The list. */
  children: ReactNode
}

/** The row in which slots say what they are: a list of the map's names, and a cross once one says it. */
export function ItIs({ picked, said, onRemove, note, keyboardRef, children }: ItIsProps) {
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!keyboardRef.current) return
    keyboardRef.current = false
    row.current?.querySelector<HTMLElement>('button')?.focus()
  })
  return (
    <Field label={IT_IS} stack>
      <div ref={row} className="bf-fact">
        <div style={GROWS} title={picked}>
          {children}
        </div>
        {said && (
          <IconButton
            size="sm"
            icon={<X />}
            label={REMOVE_IT_IS}
            tooltipSide="left"
            onClick={(event) => {
              keyboardRef.current = document.activeElement === event.currentTarget
              onRemove(event.currentTarget)
            }}
          />
        )}
      </div>
      {note !== undefined && <p className="bf-note">{note}</p>}
    </Field>
  )
}

interface RarerProps {
  open: boolean
  onPress: () => void
  /** The rows that the word opens. */
  children: ReactNode
}

/** The word under the last row of a slot: pressed, it opens the rarer rows, and closes them again. */
export function Rarer({ open, onPress, children }: RarerProps) {
  return (
    <>
      <Button size="sm" style={WORD} aria-expanded={open} onClick={onPress}>
        {open ? LESS : MORE}
      </Button>
      {open && children}
    </>
  )
}

interface FactRowProps {
  nodes: readonly NodeItem[]
  /** Says a fact to the selected slots; an empty text takes it back. */
  say: (fact: string, text: string) => void
  /** No slot can keep the fact: none says it, and each holds as many facts as a file keeps. */
  rests: boolean
}

interface AsTextProps extends FactRowProps {
  fact: string
  /** What a typed text is kept as. */
  kept: (text: string) => string
  /** The grey text of the empty field. */
  grey?: string
  most?: number
}

/** A fact as one line of text: what the slots say shows as written; what is typed is said when the field is left or on Enter, and an emptied field takes the fact off. */
function AsText({ nodes, say, rests, fact, kept, grey, most }: AsTextProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const said = common(nodes, (node) => node.factory?.facts?.[fact] ?? '')
  const shown = unmix(said, '')
  return (
    <TextField
      value={draft ?? shown}
      placeholder={isMixed(said) ? MIXED_WORD : grey}
      maxLength={most}
      autoCapitalize="off"
      spellCheck={false}
      disabled={rests}
      onChange={setDraft}
      // Only what was typed is handed over: a field that is left untouched says nothing, so what was written by hand stays as written.
      onCommit={(text) => {
        if (draft === null) return
        setDraft(null)
        const next = kept(text)
        if (next !== shown || isMixed(said)) say(fact, next)
      }}
      onBlur={() => setDraft(null)}
    />
  )
}

/** A name as a definition file takes one: small letters and digits with hyphens, and no longer than a name in a file. */
const asName = (text: string): string => asKey(asKey(text).slice(0, MOST.key))

/** The name of one slot in the file, where it is not the one that its label gives: that one shows in grey. */
export function NameInTheFile({ nodes, say, rests, map }: FactRowProps & { map: DefinitionMap | undefined }) {
  const [slot] = nodes
  return (
    <Field label={NAME_IN_THE_FILE} stack>
      <AsText nodes={nodes} say={say} rests={rests} fact={FACT.key} kept={asName} grey={map && keyOf({ ...slot, factory: undefined }, blockOf(slot, '', map))} most={MOST.key} />
    </Field>
  )
}

interface ForEachProps extends FactRowProps {
  map: DefinitionMap | undefined
  /** Says to each selected slot what `next` makes of what it says, in one undo step. */
  sayEach: (fact: string, next: (said: string) => string | undefined) => void
}

/** The axes along which what fills the slots differs, said one by one; what a slot says that is no list of axes shows as written. */
export function ForEach({ nodes, say, rests, map, sayEach }: ForEachProps) {
  const row = useRef<HTMLDivElement>(null)
  /** The cross of the last axis was pressed with the keyboard on it: the keyboard goes on to "Add". */
  const gone = useRef(false)
  useEffect(() => {
    if (!gone.current) return
    gone.current = false
    row.current?.querySelector<HTMLElement>('button')?.focus()
  })
  const list = map && forEachEntry(nodes, map)
  return (
    <Field label={FOR_EACH} stack>
      <div ref={row}>
        {list ? (
          <ListField list={list} sayEach={(next) => sayEach(FACT.per, next)} rests={rests} onGone={() => (gone.current = true)} wordOf={axisWord} />
        ) : (
          <AsText nodes={nodes} say={say} rests={rests} fact={FACT.per} kept={oneLine} />
        )}
      </div>
    </Field>
  )
}
