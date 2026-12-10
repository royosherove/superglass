import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { Need } from '../../definition/map'
import { FACT, asKey, needFact } from '../../definition/words'
import type { NodeItem } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { MIXED_WORD } from '../factory/build/panel/fields'
import { isMixed, unmix } from '../inspector/mixed'
import type { MaybeMixed } from '../inspector/mixed'
import { Button, Field, IconButton, MenuButton, Select, TextField } from '../kit'
import type { MenuItem, SelectOption } from '../kit'
import { HOW_MANY_ANSWERS, WHO_DECIDES_ANSWERS } from './answers'
import { needsShown } from './needs'
import type { NeedRow } from './needs'
import { sayToSlots } from './say'
import { useMap } from './useMap'
import { ADD, ADD_A_NEED, ANOTHER_NEED, DO_NOT_ADD, HOW_MANY, KEY, KEY_NAME, VALUE, VALUE_NAME, WHO_DECIDES_MEANS, removeNeed } from './words'

/**
 * THE FIELDS OF THE PART "What it needs" (the list of what a shape has: ../inspector/shapeParts.tsx), for slots
 * alone: who decides at a gate, a row for each need, "Add a need" and how many. What stands in which row is
 * ./needs.ts's; a row writes a fact of the slots as "About it" writes one (./say.ts): every other fact stays.
 * Every row stands under its name: the longest word of a list, and most of what a field says in grey of how a
 * value is stated, are then read whole in the right bar.
 */

/** The menu "Add a need", as `data-menu` names it. */
export const ADD_MENU = 'add-need'

/** The longest key whose fact a file keeps under its name. */
const KEY_ROOM = FACTORY_LIMITS.factName - needFact('').length

/** Lets a list take the room beside the cross at its row's end. */
const GROWS = { flex: '1 1 auto', minWidth: 0 } as const

/** One line of text as a fact keeps it, by the reckoning of "About it" (../factory/build/panel/AboutSection.tsx). */
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, FACTORY_LIMITS.factValue)

/** Says a fact to the selected slots; an empty text takes it back. */
type Say = (fact: string, text: string) => void

/** The cross at the end of a need that is said. */
function Cross({ row, say }: { row: NeedRow; say: Say }) {
  if (row.said === '') return null
  return <IconButton size="sm" icon={<X />} label={removeNeed(row.name)} tooltipSide="left" onClick={() => say(needFact(row.key), '')} />
}

interface NeedTextProps {
  say: Say
  row: NeedRow
  /** The row was just picked from the list: its field takes the keyboard. */
  picked: boolean
  /** A value was handed over, or the field was left: the row is no longer one that was just picked. */
  onSettled: () => void
}

/** A need's value as text: typed as a draft, said to every selected slot when the field is left or on Enter; emptied, the need is taken off. */
function NeedText({ say, row, picked, onSettled }: NeedTextProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = unmix(row.said, '')
  const commit = (text: string) => {
    setDraft(null)
    const next = oneLine(text)
    if (next !== shown || isMixed(row.said)) say(needFact(row.key), next)
    onSettled()
  }
  return (
    <TextField
      autoFocus={picked}
      value={draft ?? shown}
      placeholder={isMixed(row.said) ? MIXED_WORD : row.stated}
      maxLength={FACTORY_LIMITS.factValue}
      onChange={setDraft}
      // Only what was typed is handed over: leaving a field that reads "Mixed" untouched must not empty every slot.
      onCommit={(text) => {
        if (draft !== null) commit(text)
      }}
      onBlur={onSettled}
    />
  )
}

/** The entries of a list that picks a word of the file: the list's own, and one more for a word that is none of them, as written. */
function entriesWith(words: ReadonlyArray<{ value: string; label: string }>, said: MaybeMixed<string>): Array<SelectOption<string>> {
  const other = isMixed(said) || said === '' || words.some((each) => each.value === said) ? [] : [{ value: said, label: said }]
  return [...words, ...other]
}

interface PickProps {
  say: Say
  fact: string
  words: ReadonlyArray<{ value: string; label: string }>
  /** What shows: what the slots say, or the usual answer where they say nothing. */
  said: MaybeMixed<string>
  /** No slot can keep a pick: none says the fact, and each holds as many facts as a file keeps. */
  rests: boolean
}

/** A fact that is one word of a list: a pick is said to every selected slot. */
function Pick({ say, fact, words, said, rests }: PickProps) {
  return (
    <Select
      value={isMixed(said) || said === '' ? null : said}
      options={entriesWith(words, said)}
      placeholder={isMixed(said) ? MIXED_WORD : undefined}
      disabled={rests}
      onChange={(next) => say(fact, next)}
    />
  )
}

interface TypedNeedProps {
  say: Say
  /** The keys that have a row already. */
  taken: ReadonlySet<string>
  onDone: () => void
}

/** The row of a need whose key is typed by hand: the key is kept in the file's form, and one that has a row already is refused. */
function TypedNeed({ say, taken, onDone }: TypedNeedProps) {
  const [typed, setTyped] = useState('')
  const [value, setValue] = useState('')
  const key = asKey(typed)
  const has = taken.has(key)
  const kept = oneLine(value)
  const ready = key !== '' && !has && kept !== ''
  const add = () => {
    if (!ready) return
    say(needFact(key), kept)
    onDone()
  }
  /** Enter adds, and is used up: it must not go on to press the button the keyboard lands on. Esc gives the row up while nothing is typed in it. */
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      add()
    } else if (event.key === 'Escape' && typed.trim() === '' && value.trim() === '') onDone()
  }
  return (
    <div className="bf-addfact">
      <TextField autoFocus value={typed} invalid={has} placeholder={KEY} aria-label={KEY_NAME} maxLength={KEY_ROOM} onChange={setTyped} onKeyDown={onKeyDown} />
      <TextField value={value} placeholder={VALUE} aria-label={VALUE_NAME} maxLength={FACTORY_LIMITS.factValue} onChange={setValue} onKeyDown={onKeyDown} />
      <Button size="sm" disabled={!ready} onClick={add}>
        {ADD}
      </Button>
      <IconButton size="sm" icon={<X />} label={DO_NOT_ADD} tooltipSide="left" onClick={onDone} />
    </div>
  )
}

/** The rows of "Add a need": the slots' own needs, a line, the shared ones, and last, always in sight, the need typed by hand. */
function listRows(list: { own: readonly Need[]; shared: readonly Need[] }, pick: (key: string) => void, type: () => void): MenuItem[] {
  const row = (need: Need): MenuItem => ({ id: need.key, label: need.name, note: need.stated, onSelect: () => pick(need.key) })
  const between: MenuItem[] = list.own.length > 0 && list.shared.length > 0 ? [{ type: 'separator' }] : []
  return [...list.own.map(row), ...between, ...list.shared.map(row), { type: 'separator', pin: true }, { id: 'another', label: ANOTHER_NEED, onSelect: type }]
}

export function NeedsBody({ nodes }: { nodes: NodeItem[] }) {
  const map = useMap()
  const say: Say = (fact, text) => sayToSlots(nodes, map, fact, text)
  /** The need that was picked from the list and has no value yet. */
  const [picked, setPicked] = useState<string>()
  /** The row of a need typed by hand is open. */
  const [typing, setTyping] = useState(false)
  const adds = useRef<HTMLDivElement>(null)
  /** The row of a typed need was just left: the keyboard that was in it goes to "Add a need". */
  const left = useRef(false)
  useEffect(() => {
    if (!left.current || typing) return
    left.current = false
    adds.current?.querySelector('button')?.focus()
  })
  const { decides, rows, list, howMany } = needsShown(nodes, map, picked)
  const full = nodes.every((node) => Object.keys(node.factory?.facts ?? {}).length >= FACTORY_LIMITS.facts)
  /** A fact that no slot says cannot be said to slots that are full. */
  const rests = (fact: string): boolean => full && !nodes.some((node) => Object.hasOwn(node.factory?.facts ?? {}, fact))
  const leaveTyped = () => {
    left.current = true
    setTyping(false)
  }
  return (
    <>
      {decides && (
        <Field label={decides.name} hint={WHO_DECIDES_MEANS} stack>
          <div className="bf-fact">
            <div style={GROWS}>
              <Pick say={say} fact={needFact(decides.key)} words={WHO_DECIDES_ANSWERS} said={decides.said} rests={rests(needFact(decides.key))} />
            </div>
            <Cross say={say} row={decides} />
          </div>
        </Field>
      )}
      {rows.map((row) => (
        <Field key={row.key} label={row.name} stack>
          <div className="bf-fact">
            <NeedText say={say} row={row} picked={row.key === picked} onSettled={() => setPicked(undefined)} />
            <Cross say={say} row={row} />
          </div>
        </Field>
      ))}
      {typing ? (
        <TypedNeed say={say} taken={new Set([...rows, ...(decides ? [decides] : [])].map((row) => row.key))} onDone={leaveTyped} />
      ) : (
        list && (
          <div ref={adds}>
            {/* `bf-another`: the look of the button that adds a row to a list of rows in this panel. */}
            <MenuButton className="bf-another" label={ADD_A_NEED} name={ADD_MENU} size="sm" disabled={full} items={() => listRows(list, setPicked, () => setTyping(true))} />
          </div>
        )
      )}
      <Field label={HOW_MANY} stack>
        <Pick say={say} fact={FACT.arity} words={HOW_MANY_ANSWERS} said={howMany} rests={rests(FACT.arity)} />
      </Field>
    </>
  )
}
