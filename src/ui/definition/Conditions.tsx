import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { DefinitionMap } from '../../definition/map'
import { FACTORY_LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { IconButton, MenuButton, NumberField, Select, TextField } from '../kit'
import { AS_WRITTEN, conditionSays } from './conditionWords'
import { LEVELS, conditionWritten, saidOnce, wordsEntry } from './gateConditions'
import type { Choice, ConditionRow, ConditionsShown } from './gateConditions'
import { ListField } from './ListField'
import { MOST_COUNT } from './needs'
import { noFraction, pasteCount, useLeft } from './rowKeyboard'
import { sayToSlots } from './say'
import { ADD_A_CONDITION, NOT_A_LIST, REMOVE_CONDITION, fullSays, tooLongSays, unitWord } from './words'

/**
 * THE CONDITIONS OF A GATE UNDER "When a person is asked", A ROW EACH (the rule: ./gateConditions.ts): the words
 * of the condition over its one value, entered by its kind, and a cross; then "Add a condition", which lists
 * what the form reads at the gate. A change says a fact for each condition, in one undo step. A condition that
 * takes a value and was just added is a row without a fact until its value is handed over. A condition that the
 * form does not read at the gate is its text in a field, under the words that say so.
 */

/** The menu "Add a condition", as `data-menu` names it. */
export const CONDITIONS_MENU = 'add-condition'

const ROWS = { display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)', minWidth: 0 } as const
/** The words of a row over its value: they wrap at a blank and are never cut. */
const UNDER_WORDS = { display: 'flex', flexDirection: 'column', gap: '2px', flex: '1 1 auto', minWidth: 0 } as const
const WORDS = { overflowWrap: 'anywhere' } as const
const BESIDE = { display: 'flex', alignItems: 'center', gap: 'var(--sp-2)', minWidth: 0 } as const
const GROWS = { flex: '1 1 0', minWidth: '4em' } as const

const asWritten = (word: string) => ({ value: word, label: word })

/** One line of text as a fact keeps it. */
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** Where the keyboard goes once the rows are drawn anew: into the value of a row (its cross where it takes none), onto a row's cross, or onto "Add a condition". */
type Goes = { row: number; part: 'value' | 'cross' } | 'add'

interface TypedProps {
  /** What the row says. */
  said: string
  name: string
  /** Takes what was typed; a text that it does not take leaves the field as it stood. */
  hand: (text: string) => void
}

/** A value that is typed: a draft, handed over when the field is left or on Enter. */
function Typed({ said, name, hand }: TypedProps) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <TextField
      value={draft ?? said}
      aria-label={name}
      maxLength={FACTORY_LIMITS.factValue}
      autoCapitalize="off"
      spellCheck={false}
      onChange={setDraft}
      onCommit={(text) => {
        if (draft === null) return
        setDraft(null)
        if (oneLine(text) !== said) hand(oneLine(text))
      }}
      onBlur={() => setDraft(null)}
    />
  )
}

interface ValueProps {
  row: ConditionRow
  is: Choice & { takes: NonNullable<Choice['takes']> }
  name: string
  /** Takes a value, with the unit beside it; says whether it was of the condition's kind. */
  hand: (value: string, unit?: string) => boolean
  /** A list that was typed reads as none. */
  onNoList: () => void
  /** The last word of its list was taken off: the condition goes. */
  onEmptied: () => void
}

/** Where the keyboard goes when a row goes is the row's own matter (`cross`): the list has nothing to say of it. */
const NOTHING = () => undefined

/**
 * The one value of a condition, by its kind: a level is picked, a count is a whole number, an amount a number
 * with its unit, a list of names or of moves is said word by word, a sentence and every other list are typed.
 */
function Value({ row, is, name, hand, onNoList, onEmptied }: ValueProps) {
  /** The unit that was last picked in this row: it waits for the number that comes. */
  const [picked, setPicked] = useState<string>()
  const { entry, units } = is.takes
  if (entry === 'level') return <Select value={row.value === '' ? null : row.value} options={LEVELS.map(asWritten)} aria-label={name} onChange={(next) => hand(next)} />
  if (entry === 'count') {
    return (
      <div onKeyDownCapture={noFraction} onPasteCapture={pasteCount}>
        <NumberField
          value={row.value === '' ? null : Number(row.value)}
          min={0}
          max={MOST_COUNT}
          precision={0}
          aria-label={name}
          onChange={(next) => hand(String(next))}
          onChangeStart={() => useDoc.getState().begin()}
          onChangeEnd={() => useDoc.getState().commit()}
        />
      </div>
    )
  }
  if (entry === 'amount') {
    const unit = row.unit ?? picked ?? units[0]
    return (
      <div style={BESIDE}>
        <div style={GROWS}>
          <Typed said={row.value} name={name} hand={(text) => hand(text, unit)} />
        </div>
        {units.length === 1 ? (
          <span>{unitWord(unit)}</span>
        ) : (
          <Select
            value={unit}
            options={units.map((each) => ({ value: each, label: unitWord(each) }))}
            aria-label={name}
            onChange={(next) => {
              setPicked(next)
              if (row.value !== '') hand(row.value, next)
            }}
          />
        )}
      </div>
    )
  }
  const list = wordsEntry(row)
  if (list !== undefined) {
    return (
      <ListField
        list={list}
        sayEach={(next) => {
          const text = next(row.value)
          if (text === '') onEmptied()
          else if (text !== undefined) hand(text)
        }}
        rests={false}
        onGone={NOTHING}
      />
    )
  }
  return (
    <Typed
      said={row.value}
      name={name}
      hand={(text) => {
        if (!hand(text) && entry === 'list' && text !== '') onNoList()
      }}
    />
  )
}

interface ConditionsProps {
  shown: ConditionsShown
  /** How many slots are selected. */
  shapes: number
  map: DefinitionMap | undefined
}

export function Conditions({ shown, shapes, map }: ConditionsProps) {
  /** The condition that was picked from the list and has no value yet: the last row. */
  const [adding, setAdding] = useState<Choice>()
  /** What was not taken, said under its row. */
  const [refused, setRefused] = useState<{ row: number; says: string }>()
  const root = useRef<HTMLDivElement>(null)
  const goes = useRef<Goes | undefined>(undefined)
  useEffect(() => {
    const to = goes.current
    if (to === undefined) return
    goes.current = undefined
    const row = to === 'add' ? null : root.current?.querySelectorAll<HTMLElement>('[data-condition]')[to.row]
    const controls = [...(row ?? root.current?.querySelector('[data-adds]') ?? root.current)?.querySelectorAll<HTMLElement>('input, button') ?? []]
    ;(to !== 'add' && to.part === 'cross' ? controls[controls.length - 1] : controls[0])?.focus()
  })
  const written = shown.rows.map((row) => row.written)
  /** Says the facts that make the rows read `next`, in one undo step; a change that is not written says why under its row. */
  const write = (next: readonly string[], row: number): boolean => {
    const change = shown.change(next)
    if (!('says' in change)) {
      setRefused({ row, says: 'full' in change ? fullSays(shapes, FACTORY_LIMITS.facts) : tooLongSays(FACTORY_LIMITS.factValue, change.long) })
      return false
    }
    setRefused(undefined)
    const store = useDoc.getState()
    const opened = !store.inGesture()
    if (opened) store.begin()
    try {
      for (const { nodes, fact, text } of saidOnce(change.says)) sayToSlots(nodes, map, fact, text)
    } finally {
      if (opened) useDoc.getState().commit()
    }
    return true
  }
  /** The row at this place reads `text`; the row of a condition that was just added becomes a fact. */
  const set = (at: number, text: string): boolean => {
    const taken = write(at < written.length ? written.map((each, place) => (place === at ? text : each)) : [...written, text], at)
    if (taken && at >= written.length) setAdding(undefined)
    return taken
  }
  const cross = (at: number) => {
    setRefused(undefined)
    // Said before the facts are: the rows may be drawn anew while the change is written.
    goes.current = at < written.length + (adding ? 1 : 0) - 1 ? { row: at, part: 'cross' } : 'add'
    if (at >= written.length) setAdding(undefined)
    else if (!write(written.filter((_, place) => place !== at), at)) goes.current = undefined
  }
  const add = (choice: Choice) => {
    setRefused(undefined)
    goes.current = { row: written.length, part: 'value' }
    const alone = choice.takes === undefined ? conditionWritten(choice) : undefined
    if (alone === undefined) setAdding(choice)
    else {
      setAdding(undefined)
      set(written.length, alone)
    }
  }
  const left = useLeft(() => setAdding(undefined))
  const rows: ConditionRow[] = [...shown.rows, ...(adding ? [{ written: '', is: adding, value: '' }] : [])]
  return (
    <div ref={root} style={ROWS}>
      {rows.map((row, at) => {
        const { is } = row
        const name = is ? conditionSays(is.when) : AS_WRITTEN
        return (
          // The place is the row: a condition may stand twice, and the row of one that was just added stays the same row when it becomes a fact.
          <div key={at} style={ROWS} {...(at >= written.length ? left : {})}>
            <div className="bf-fact" data-condition={at}>
              <div style={UNDER_WORDS}>
                <span data-condition-says="" style={WORDS}>
                  {name}
                </span>
                {is === undefined ? (
                  <Typed said={row.written} name={name} hand={(text) => text !== '' && set(at, text)} />
                ) : (
                  is.takes && (
                    <Value
                      row={row}
                      is={{ ...is, takes: is.takes }}
                      name={name}
                      hand={(value, unit) => {
                        const text = conditionWritten(is, value, unit)
                        return text !== undefined && set(at, text)
                      }}
                      onNoList={() => setRefused({ row: at, says: NOT_A_LIST })}
                      onEmptied={() => cross(at)}
                    />
                  )
                )}
              </div>
              <IconButton size="sm" icon={<X />} label={REMOVE_CONDITION} tooltipSide="left" onClick={() => cross(at)} />
            </div>
            {refused?.row === at && <p className="bf-note">{refused.says}</p>}
          </div>
        )
      })}
      <div data-adds="" style={ROWS}>
        {/* `bf-another`: the look of the button that adds a row to a list of rows in this panel. */}
        <MenuButton
          className="bf-another"
          label={ADD_A_CONDITION}
          name={CONDITIONS_MENU}
          size="sm"
          disabled={shown.full}
          items={() => shown.list.map((choice) => ({ id: choice.when, label: conditionSays(choice.when), onSelect: () => add(choice) }))}
        />
        {shown.full && <p className="bf-note">{fullSays(shapes, FACTORY_LIMITS.facts)}</p>}
        {refused?.row === rows.length && <p className="bf-note">{refused.says}</p>}
      </div>
    </div>
  )
}
