import { X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import type { Need } from '../../definition/map'
import { FACT, GATE_NEED, asKey, needFact } from '../../definition/words'
import type { NodeItem } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { MIXED_WORD } from '../factory/build/panel/fields'
import { setFact } from '../factory/build/panel/shapeRows'
import { isMixed, unmix } from '../inspector/mixed'
import type { MaybeMixed } from '../inspector/mixed'
import { Button, Field, IconButton, MenuButton, NumberField, Segmented, Select, TextField } from '../kit'
import type { MenuItem } from '../kit'
import { HOW_MANY_ANSWERS, WHO_DECIDES_ANSWERS } from './answers'
import { placeAfterPart } from './afterPart'
import { Conditions } from './Conditions'
import { ListField } from './ListField'
import { FLAG, IT_IS_PLACE, MOST_COUNT, countSaid, entriesWith, hasNameInFile, holdsCard, isSaid, itIsNames, itIsPlace, needsShown, oneLine, saysRarer } from './needs'
import type { AmountEntry, NeedRow } from './needs'
import { inOpenListOf, noFraction, pasteCount, useLeft } from './rowKeyboard'
import { isToSay, sayAllToSlots, sayToSlots } from './say'
import { ForEach, ItIs, NameInTheFile, Rarer } from './SlotRows'
import { useMap } from './useMap'
import { ADD, ADD_A_NEED, ANOTHER_NEED, DO_NOT_ADD, HOW_MANY, KEY, KEY_NAME, MORE_NEEDS, NO, VALUE, VALUE_NAME, WHO_DECIDES_MEANS, YES, fullSays, noRoomToSay, removeNeed, unitWord } from './words'

/**
 * THE FIELDS OF THE PART "What it needs" (the list of what a shape has: ../inspector/shapeParts.tsx), for slots
 * alone: who decides at a gate, a row for each need, "Add a need", how many, and one word that opens the rarer
 * rows (./SlotRows.tsx). While the drawing holds the card of a definition a slot says what it is in a row of the
 * part. What stands in which row is
 * ./needs.ts's; a row writes a fact of the slots as "About it" writes one (./say.ts): every other fact stays.
 * Every row stands under its name: the longest word of a list, and most of what a field says in grey of how a
 * value is stated, are then read whole in the right bar. A need is entered by its kind: a flag and a word are
 * picked, a count is a number, an amount is a number with its unit beside it, a list is said word by word
 * (./ListField.tsx), the conditions of a gate are a row each (./Conditions.tsx), every other kind is typed as text.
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

/** Says a fact to the selected slots; an empty text takes it back. */
type Say = (fact: string, text: string) => void

/** Says to each selected slot what `next` makes of what it says, a text once to all the slots that take it, in one undo step; a slot of which it makes nothing keeps what it says. */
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

/** What the part keeps of a selection while the same shapes stay selected. */
interface Kept {
  /** The selected shapes, by their ids. */
  selected: string
  /** What the shapes are was picked in the first row: the row keeps that place. */
  first?: boolean
  /** The rarer rows are open, or were closed by a press; nothing while neither happened. */
  open?: boolean
}

export function NeedsBody({ nodes }: { nodes: NodeItem[] }) {
  const map = useMap()
  const held = useDoc((state) => holdsCard(state.doc))
  const ids = nodes.map((node) => node.id)
  const selected = JSON.stringify(ids)
  const [kept, setKept] = useState<Kept>({ selected })
  const now: Kept = kept.selected === selected ? kept : { selected }
  /** The rarer rows come open by themselves where a slot says one of them, and stay open until a press closes them. */
  const open = now.open ?? saysRarer(nodes)
  if (kept !== now || (open && now.open === undefined)) setKept({ ...now, open: open || now.open })
  const place = itIsPlace(nodes, map, held)
  const itIsFirst = place === IT_IS_PLACE.first || (place !== undefined && now.first === true)
  const names = useMemo(() => (map ? itIsNames(map) : []), [map])
  /** The cross of what the shapes are was pressed with the keyboard on it. */
  const toItIs = useRef(false)
  /** Where the keyboard goes should that press take the whole part away: a shape may be a slot only by what it says it is. */
  const afterPart = useRef<ReturnType<typeof placeAfterPart>>(undefined)
  useEffect(
    () => () => {
      if (toItIs.current) afterPart.current?.()?.focus()
    },
    [],
  )
  const say: Say = (fact, text) => sayToSlots(nodes, map, fact, text)
  const sayEach: SayEach = (fact, next) => {
    const says = nodes.flatMap((node) => {
      const text = next(node.factory?.facts?.[fact] ?? '')
      return text === undefined ? [] : [{ node, fact, text }]
    })
    sayAllToSlots(says, map)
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
  const { decides, rows, conditions, list, howMany } = needsShown(nodes, map, picked)
  /** The facts that a shape has room for yet: one fewer where the first thing said on it says what it is as well. */
  const room = (node: NodeItem): number => FACTORY_LIMITS.facts - Object.keys(node.factory?.facts ?? {}).length - (map && isToSay(node, map) !== undefined ? 1 : 0)
  const full = nodes.every((node) => room(node) < 1)
  /** A fact that no slot says cannot be said to slots that are full. */
  const rests = (fact: string): boolean => full && !nodes.some((node) => Object.hasOwn(node.factory?.facts ?? {}, fact))
  const leaveTyped = () => {
    left.current = true
    setTyping(false)
  }
  const is = isSaid(nodes)
  const itIs = (
    <ItIs
      picked={isMixed(is) || is === '' ? undefined : (names.find((each) => each.value === is)?.label ?? is)}
      said={is !== ''}
      onRemove={(cross) => {
        afterPart.current = placeAfterPart(cross)
        setFact(ids, FACT.is, '')
      }}
      note={rests(FACT.is) ? noRoomToSay(nodes.length, FACTORY_LIMITS.facts) : undefined}
      keyboardRef={toItIs}
    >
      <Pick
        say={(fact, text) => {
          if (itIsFirst) setKept({ ...now, first: true })
          setFact(ids, fact, text)
        }}
        fact={FACT.is}
        words={names}
        said={is}
        rests={rests(FACT.is)}
      />
    </ItIs>
  )
  return (
    <>
      {itIsFirst && itIs}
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
          {conditions !== undefined && row.key === GATE_NEED.exceptionRule ? (
            <Held picked={row.key === picked} onSettled={() => settle(row.key)}>
              <Conditions shown={conditions} shapes={nodes.length} map={map} />
            </Held>
          ) : (
            <div className="bf-fact">
              <NeedValue say={say} sayEach={sayEach} row={row} picked={row.key === picked} onSettled={() => settle(row.key)} rests={rests(needFact(row.key))} onGone={() => (left.current = true)} />
              <Cross say={say} row={row} />
            </div>
          )}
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
      <Rarer open={open} onPress={() => setKept({ ...now, open: !open })}>
        {!itIsFirst && place !== undefined && itIs}
        {hasNameInFile(nodes) && <NameInTheFile nodes={nodes} say={say} rests={rests(FACT.key)} map={map} />}
        <ForEach nodes={nodes} say={say} rests={rests(FACT.per)} map={map} sayEach={sayEach} />
      </Rarer>
    </>
  )
}
