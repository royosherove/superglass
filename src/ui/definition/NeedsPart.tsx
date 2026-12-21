import { X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { ClipboardEvent, FocusEvent, KeyboardEvent, ReactNode } from 'react'
import type { Need } from '../../definition/map'
import { FACT, asKey, needFact } from '../../definition/words'
import type { NodeItem } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { MIXED_WORD } from '../factory/build/panel/fields'
import { isMixed, unmix } from '../inspector/mixed'
import type { MaybeMixed } from '../inspector/mixed'
import { Button, Field, IconButton, MenuButton, NumberField, Segmented, Select, TextField } from '../kit'
import type { MenuItem, SelectOption } from '../kit'
import { HOW_MANY_ANSWERS, WHO_DECIDES_ANSWERS } from './answers'
import { ListField } from './ListField'
import { FLAG, MOST_COUNT, countPasted, countSaid, needsShown } from './needs'
import type { AmountEntry, NeedRow } from './needs'
import { isToSay, sayToSlots } from './say'
import { useMap } from './useMap'
import { ADD, ADD_A_NEED, ANOTHER_NEED, DO_NOT_ADD, HOW_MANY, KEY, KEY_NAME, MORE_NEEDS, NO, VALUE, VALUE_NAME, WHO_DECIDES_MEANS, YES, fullSays, removeNeed, unitWord } from './words'

/**
 * THE FIELDS OF THE PART "What it needs" (the list of what a shape has: ../inspector/shapeParts.tsx), for slots
 * alone: who decides at a gate, a row for each need, "Add a need" and how many. What stands in which row is
 * ./needs.ts's; a row writes a fact of the slots as "About it" writes one (./say.ts): every other fact stays.
 * Every row stands under its name: the longest word of a list, and most of what a field says in grey of how a
 * value is stated, are then read whole in the right bar. A need is entered by its kind: a flag and a word are
 * picked, a count is a number, an amount is a number with its unit beside it, a list is said word by word
 * (./ListField.tsx), every other kind is typed as text.
 */

/** The menu "Add a need", as `data-menu` names it. */
export const ADD_MENU = 'add-need'

/** The longest key whose fact a file keeps under its name. */
const KEY_ROOM = FACTORY_LIMITS.factName - needFact('').length

/** Lets a list take the room beside the cross at its row's end. */
const GROWS = { flex: '1 1 auto', minWidth: 0 } as const

/** A number's field with what stands beside it: the words that may stand in its place. */
const BESIDE = { display: 'flex', alignItems: 'center', gap: 'var(--sp-2)' } as const

/** An amount's row: the words that may stand in the number's place go to a second line where the row has no room. */
const AMOUNT_ROW = { ...BESIDE, flexWrap: 'wrap' } as const
/** The number with its unit, which never leaves its side: together they keep room for the example that the field shows in grey. */
const AMOUNT_VALUE = { ...BESIDE, flex: '1 1 12em', minWidth: 0 } as const
const AMOUNT_NUMBER = { flex: '1 1 0', minWidth: '4em' } as const
/** The list of units is as wide as its longest word and no wider: the kit's list alone would take the whole row. */
const AMOUNT_UNIT = { flex: '0 0 auto' } as const

/** The answers of a flag: what a file writes, and what the screen says for it. */
const FLAG_ANSWERS = [
  { value: FLAG.yes, label: YES },
  { value: FLAG.no, label: NO },
]

/** An entry of a list that reads as a file writes it. */
const asWritten = (word: string) => ({ value: word, label: word })

/** One line of text as a fact keeps it, by the reckoning of "About it" (../factory/build/panel/AboutSection.tsx). */
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, FACTORY_LIMITS.factValue)

/** Says a fact to the selected slots; an empty text takes it back. */
type Say = (fact: string, text: string) => void

/** Says to each selected slot what `next` makes of what it says, in one undo step; a slot of which it makes nothing keeps what it says. */
type SayEach = (fact: string, next: (said: string) => string | undefined) => void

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
  /** The keyboard has come into the field, or has left it. */
  onKeyboard: (within: boolean) => void
}

/** A need's value as text: typed as a draft, said to every selected slot when the field is left or on Enter; emptied, the need is taken off. */
function NeedText({ say, row, picked, onSettled, onKeyboard }: NeedTextProps) {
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
      autoCapitalize="off"
      spellCheck={false}
      onChange={setDraft}
      // Only what was typed is handed over: leaving a field that reads "Mixed" untouched must not empty every slot.
      onCommit={(text) => {
        if (draft !== null) commit(text)
      }}
      onFocus={() => onKeyboard(true)}
      onBlur={() => {
        onKeyboard(false)
        onSettled()
      }}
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

/**
 * Whether a place on the page is inside a list that a control of the group has open. An open menu of the kit
 * takes the keyboard off the button that opened it, and a control names its list while that is open.
 */
function inOpenListOf(group: Element, place: EventTarget | null): boolean {
  if (!(place instanceof Element)) return false
  const open = [...group.querySelectorAll('[aria-controls]')].map((control) => control.getAttribute('aria-controls'))
  for (let at: Element | null = place; at !== null; at = at.parentElement) if (at.id !== '' && open.includes(at.id)) return true
  return false
}

/**
 * Tells when the keyboard leaves a group of controls: not when it goes from one of them to another or into a
 * list that one of them has open, and not for a press inside the group (some browsers leave the keyboard where
 * it was when a button is pressed, and say only that the field lost it).
 */
function useLeft(onLeft: () => void) {
  const pressed = useRef(false)
  return {
    onPointerDownCapture: () => {
      pressed.current = true
    },
    onPointerUpCapture: () => {
      pressed.current = false
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      if (!pressed.current && !event.currentTarget.contains(event.relatedTarget) && !inOpenListOf(event.currentTarget, event.relatedTarget)) onLeft()
    },
  }
}

interface HeldProps {
  /** The row was just picked from the list: its control takes the keyboard. */
  picked: boolean
  /** The keyboard has left the control: the row is no longer one that was just picked. */
  onSettled: () => void
  children: ReactNode
}

/**
 * The control of a need that is not typed as text. Just picked from the list it takes the keyboard, and its row
 * is given up when it is left with nothing said: when the keyboard leaves it, and at a press outside it and its
 * open list (a menu that holds the keyboard is closed by such a press, and no keyboard is then heard leaving).
 */
function Held({ picked, onSettled, children }: HeldProps) {
  const held = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (picked) held.current?.querySelector<HTMLElement>('input, button')?.focus()
  }, [picked])
  const settled = useRef(onSettled)
  useEffect(() => {
    settled.current = onSettled
  })
  useEffect(() => {
    if (!picked) return
    const pressed = (event: PointerEvent) => {
      const group = held.current
      if (group !== null && event.target instanceof Node && !group.contains(event.target) && !inOpenListOf(group, event.target)) settled.current()
    }
    document.addEventListener('pointerdown', pressed, true)
    return () => document.removeEventListener('pointerdown', pressed, true)
  }, [picked])
  return (
    <div ref={held} style={GROWS} {...useLeft(onSettled)}>
      {children}
    </div>
  )
}

/** A count has no fraction: the comma and the point, which the kit's number field reads as one, are not typed into it. */
const noFraction = (event: KeyboardEvent<HTMLElement>) => {
  if (event.key === ',' || event.key === '.') event.preventDefault()
}

/**
 * What is pasted into a count's field is taken here, never by the kit's reading (a comma is a decimal point to
 * it, so 10,000 would come out as 10): a pasted count goes in as its digits, where the cursor is; any other text
 * is not taken, and the field shows what stood.
 */
const pasteCount = (event: ClipboardEvent<HTMLElement>) => {
  const field = event.target
  if (!(field instanceof HTMLInputElement)) return
  event.preventDefault()
  const digits = countPasted(event.clipboardData.getData('text'))
  if (digits === undefined) return
  field.setRangeText(digits, field.selectionStart ?? field.value.length, field.selectionEnd ?? field.value.length, 'end')
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

interface NeedCountProps {
  say: Say
  row: NeedRow
  /** The words that may stand in the number's place. */
  instead: readonly string[]
}

/** A need that is a count: a field for a whole number, said bare, and beside it the words that may stand in its place. Steps of a held arrow key are one undo step. */
function NeedCount({ say, row, instead }: NeedCountProps) {
  const fact = needFact(row.key)
  const said = row.said
  return (
    <div style={BESIDE} onKeyDownCapture={noFraction} onPasteCapture={pasteCount}>
      <div style={GROWS}>
        <NumberField
          value={isMixed(said) ? null : (countSaid(said) ?? null)}
          min={0}
          max={MOST_COUNT}
          precision={0}
          placeholder={isMixed(said) ? MIXED_WORD : (row.stated ?? '')}
          onChange={(next) => say(fact, String(next))}
          onChangeStart={() => useDoc.getState().begin()}
          onChangeEnd={() => useDoc.getState().commit()}
        />
      </div>
      {instead.length > 0 && <Segmented size="sm" value={isMixed(said) ? '' : said} options={instead.map(asWritten)} onChange={(word) => say(fact, word)} />}
    </div>
  )
}

interface NeedAmountProps {
  say: Say
  sayEach: SayEach
  row: NeedRow
  amount: AmountEntry
}

/**
 * A need that is an amount: a field for its number and, beside it, the list of the units that it takes, or the
 * one unit in words; then the words that may stand in the number's place. What is handed over in the field is
 * read whole, as a definition file is read: a number alone is said with the unit that the list shows.
 */
function NeedAmount({ say, sayEach, row, amount }: NeedAmountProps) {
  const fact = needFact(row.key)
  const unitId = useId()
  const [draft, setDraft] = useState<string | null>(null)
  /** The unit that was last picked in this row: it shows where the slots say none, and waits for the number that comes. */
  const [lastPicked, setLastPicked] = useState<string>()
  const unit = amount.unit ?? lastPicked ?? amount.usual
  const alone = amount.units.length === 1
  const hand = (text: string) => {
    setDraft(null)
    const next = amount.typed(text, unit)
    if (next !== undefined && next !== row.said) say(fact, next)
  }
  const pick = (next: string) => {
    setLastPicked(next)
    sayEach(fact, (said) => amount.repicked(said, next))
  }
  return (
    <div style={AMOUNT_ROW}>
      <div style={AMOUNT_VALUE}>
        <div style={AMOUNT_NUMBER}>
          <TextField
            value={draft ?? amount.number}
            placeholder={isMixed(row.said) ? MIXED_WORD : row.stated}
            maxLength={FACTORY_LIMITS.factValue}
            autoCapitalize="off"
            spellCheck={false}
            aria-describedby={alone ? unitId : undefined}
            onChange={setDraft}
            // Only what was typed is handed over: leaving a field that reads "Mixed" untouched must say nothing.
            onCommit={(text) => {
              if (draft !== null) hand(text)
            }}
            // The kit hands nothing over where the text is what Enter handed over last: what was not taken then must not stay in the field.
            onBlur={() => setDraft(null)}
          />
        </div>
        {alone ? (
          <span id={unitId}>{unitWord(amount.units[0])}</span>
        ) : (
          <div style={AMOUNT_UNIT}>
            <Select value={unit} options={amount.units.map((each) => ({ value: each, label: unitWord(each) }))} onChange={pick} />
          </div>
        )}
      </div>
      {amount.instead.length > 0 && <Segmented size="sm" value={amount.word} options={amount.instead.map(asWritten)} onChange={(word) => say(fact, word)} />}
    </div>
  )
}

interface NeedValueProps {
  say: Say
  sayEach: SayEach
  row: NeedRow
  /** The row was just picked from the list: its control takes the keyboard. */
  picked: boolean
  /** A value was handed over, or the control was left: the row is no longer one that was just picked. */
  onSettled: () => void
  /** No slot can keep a pick: none says the need, and each holds as many facts as a file keeps. */
  rests: boolean
  /** The row goes with the keyboard in it: the keyboard goes on to "Add a need". */
  onGone: () => void
}

/** A need's value, entered by its kind (./needs.ts): picked, a number, a number with its unit, word by word, or typed as text. What is picked or typed is said to every selected slot. */
function NeedValue({ say, sayEach, row, picked, onSettled, rests, onGone }: NeedValueProps) {
  /** The keyboard is in the row's text field: the field is not replaced under it when what is typed there makes a count or an amount, or when the map comes. */
  const [typing, setTyping] = useState(false)
  const { control } = row
  if (typing || control === undefined) return <NeedText say={say} row={row} picked={picked} onSettled={onSettled} onKeyboard={setTyping} />
  /** A value was handed over: the row is no longer one that was just picked. */
  const sayAndSettle: Say = (fact, text) => {
    say(fact, text)
    onSettled()
  }
  return (
    <Held picked={picked} onSettled={onSettled}>
      {control.kind === 'count' ? (
        <NeedCount say={sayAndSettle} row={row} instead={control.instead} />
      ) : control.kind === 'amount' ? (
        <NeedAmount say={sayAndSettle} sayEach={sayEach} row={row} amount={control} />
      ) : control.kind === 'list' ? (
        <ListField
          list={control}
          stated={row.stated}
          sayEach={(next) => {
            sayEach(needFact(row.key), next)
            onSettled()
          }}
          rests={rests}
          onGone={onGone}
        />
      ) : (
        <Pick say={sayAndSettle} fact={needFact(row.key)} words={control.kind === 'flag' ? FLAG_ANSWERS : control.words.map(asWritten)} said={row.said} rests={rests} />
      )}
    </Held>
  )
}

interface TypedNeedProps {
  say: Say
  /** The keys that have a row already. */
  taken: ReadonlySet<string>
  /** The row is given up, or its need was added from inside it. */
  onDone: () => void
  /** The keyboard left the row and took its need along: the row goes, the keyboard stays where it went. */
  onLeft: () => void
}

/**
 * The row of a need whose key is typed by hand: the key is kept in the file's form, and one that has a row
 * already is refused. A need whose two fields are filled is added when the keyboard leaves the row, so that
 * what was typed is not lost to a press elsewhere.
 */
function TypedNeed({ say, taken, onDone, onLeft }: TypedNeedProps) {
  const [typed, setTyped] = useState('')
  const [value, setValue] = useState('')
  const key = asKey(typed)
  const has = taken.has(key)
  const kept = oneLine(value)
  const ready = key !== '' && !has && kept !== ''
  const add = (then: () => void) => {
    if (!ready) return
    say(needFact(key), kept)
    then()
  }
  const left = useLeft(() => add(onLeft))
  /** Enter adds, and is used up: it must not go on to press the button the keyboard lands on. Esc gives the row up while nothing is typed in it. */
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      add(onDone)
    } else if (event.key === 'Escape' && typed.trim() === '' && value.trim() === '') onDone()
  }
  return (
    <div className="bf-addfact" {...left}>
      <TextField autoFocus value={typed} invalid={has} placeholder={KEY} aria-label={KEY_NAME} maxLength={KEY_ROOM} autoCapitalize="off" spellCheck={false} onChange={setTyped} onKeyDown={onKeyDown} />
      <TextField value={value} placeholder={VALUE} aria-label={VALUE_NAME} maxLength={FACTORY_LIMITS.factValue} autoCapitalize="off" spellCheck={false} onChange={setValue} onKeyDown={onKeyDown} />
      <Button size="sm" disabled={!ready} onClick={() => add(onDone)}>
        {ADD}
      </Button>
      <IconButton size="sm" icon={<X />} label={DO_NOT_ADD} tooltipSide="left" onClick={onDone} />
    </div>
  )
}

/** The rows of "Add a need": the slots' own needs; then, always in sight, "More needs", which opens every other need that they can be asked for, and the need typed by hand. */
function listRows(list: { own: readonly Need[]; more: readonly Need[] }, pick: (key: string) => void, type: () => void): MenuItem[] {
  const row = (need: Need): MenuItem => ({ id: need.key, label: need.name, note: need.stated, onSelect: () => pick(need.key) })
  const more: MenuItem[] = list.more.length > 0 ? [{ id: 'more', label: MORE_NEEDS, submenu: list.more.map(row) }] : []
  const last: MenuItem[] = [...more, { id: 'another', label: ANOTHER_NEED, onSelect: type }]
  return list.own.length > 0 ? [...list.own.map(row), { type: 'separator', pin: true }, ...last] : last
}

export function NeedsBody({ nodes }: { nodes: NodeItem[] }) {
  const map = useMap()
  const say: Say = (fact, text) => sayToSlots(nodes, map, fact, text)
  const sayEach: SayEach = (fact, next) => {
    const says = nodes.flatMap((node) => {
      const text = next(node.factory?.facts?.[fact] ?? '')
      return text === undefined ? [] : [{ node, text }]
    })
    if (says.length === 0) return
    const store = useDoc.getState()
    const opened = !store.inGesture()
    if (opened) store.begin()
    try {
      for (const { node, text } of says) sayToSlots([node], map, fact, text)
    } finally {
      if (opened) useDoc.getState().commit()
    }
  }
  /** The need that was picked from the list and has no value yet. */
  const [picked, setPicked] = useState<string>()
  /** A row gives up only itself: the field of another need, left for the row that was just picked, must not take that row away. */
  const settle = (key: string) => setPicked((now) => (now === key ? undefined : now))
  /** The row of a need typed by hand is open. */
  const [typing, setTyping] = useState(false)
  const adds = useRef<HTMLDivElement>(null)
  /** The row of a typed need was just left, or a list went with its last word: the keyboard that was in it goes to "Add a need". */
  const left = useRef(false)
  useEffect(() => {
    if (!left.current || typing) return
    left.current = false
    adds.current?.querySelector('button')?.focus()
  })
  const { decides, rows, list, howMany } = needsShown(nodes, map, picked)
  /** The facts that a shape has room for yet: one fewer where the first thing said on it says what it is as well. */
  const room = (node: NodeItem): number => FACTORY_LIMITS.facts - Object.keys(node.factory?.facts ?? {}).length - (map && isToSay(node, map) !== undefined ? 1 : 0)
  const full = nodes.every((node) => room(node) < 1)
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
            <NeedValue say={say} sayEach={sayEach} row={row} picked={row.key === picked} onSettled={() => settle(row.key)} rests={rests(needFact(row.key))} onGone={() => (left.current = true)} />
            <Cross say={say} row={row} />
          </div>
        </Field>
      ))}
      {typing ? (
        <TypedNeed say={say} taken={new Set([...rows, ...(decides ? [decides] : [])].map((row) => row.key))} onDone={leaveTyped} onLeft={() => setTyping(false)} />
      ) : (
        list && (
          <div ref={adds}>
            {/* `bf-another`: the look of the button that adds a row to a list of rows in this panel. */}
            <MenuButton className="bf-another" label={ADD_A_NEED} name={ADD_MENU} size="sm" disabled={full} items={() => listRows(list, setPicked, () => setTyping(true))} />
            {full && <p className="bf-note">{fullSays(nodes.length, FACTORY_LIMITS.facts)}</p>}
          </div>
        )
      )}
      <Field label={HOW_MANY} stack>
        <Pick say={say} fact={FACT.arity} words={HOW_MANY_ANSWERS} said={howMany} rests={rests(FACT.arity)} />
      </Field>
    </>
  )
}
