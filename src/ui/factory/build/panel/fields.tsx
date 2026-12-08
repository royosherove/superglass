import { ChevronDown, RotateCcw, X } from 'lucide-react'
import { createElement, useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, ReactElement, ReactNode } from 'react'
import { addOutcome, parseCount, parseMoney, parseShare, parseSpan, rebalance, removeOutcome, SPAN_LADDER } from '../../../../factory/build'
import type { KindOption, RunField } from '../../../../factory/build/fields'
import { formatMoney, formatShare, formatSpan, outcomeName, outcomeWords } from '../../../../factory/words'
import { clean, held, readNumber } from '../../../../factory/words/typed'
import { glyphNodes } from '../../../../glyphs'
import { inkFor } from '../../../../model/colors'
import { OUTCOME_TONES, outcomeTone, TONE_COLORS } from '../../../../model/factory'
import type { Seconds, WorkKind, WorkKindId } from '../../../../model/types'
import { FACTORY_LIMITS, isOutcomeName } from '../../../../model/validate'
import { Button, cx, Field, IconButton, MenuButton, Select, Switch, TextField, Tooltip } from '../../../kit'
import type { MenuItem, SelectOption, Side } from '../../../kit'
import { backWords, everyOfRate, ownName, ownWords, rateChoices, stepSpan, unitWords, useFold } from './fieldParts'
import type { BackTo } from './fieldParts'
import './panel.css'

/**
 * The row and the fields of "In a run" (docs/design/ai-factory-build.md, decision 4, 3.4 and 3.5): what every
 * view of the product edits a run property with. A value that is the usual one for that kind of shape is in
 * muted ink; one a person set is in full ink with a dot before its label, and one click puts it back.
 *
 * What is typed is read by the one reader of each thing (`parseSpan`, `parseMoney` and `parseShare` of
 * `src/factory/words`, passed on by `src/factory/build`, whose own `parseCount` reads a whole number) and said by
 * `src/factory/words`, so a number reads the same here, under the shape and in every list. Every field keeps what it hands over
 * inside what a file holds (`FACTORY_LIMITS`), commits when it is left or on Enter, and reads "Mixed" for a
 * value of null: the selected things do not agree, and what is entered next goes to all of them.
 */

/** What a field shows in place of a value the selected things do not agree on. */
export const MIXED_WORD = 'Mixed'

/* ------------------------------------------------------------------- the row */

export interface UsualRowProps {
  /** The row's name: "At once". */
  label: string
  /** A person set this value: full ink and a dot before the label. False: it is the usual one, in muted ink. */
  own: boolean
  /** The usual value in words ("20 min"): said by the dot's tooltip and by the button "Use the usual: 20 min". */
  usual?: string
  /** Whose usual that is, as it reads after "The usual for": "a reviewer". */
  usualFor?: string
  /** Puts the value back to the usual one. Without it the row has no button for that. */
  onUsual?: () => void
  /**
   * What that way back leads to, and so what the dot and the button say. 'usual' (the default): "You set this.
   * The usual is 1." and "Use the usual: 1". 'drawn': the value is a what-if's and `usual` is what the drawing
   * has: "In this what-if. Drawn: 1." and "Back to what is drawn: 1".
   */
  back?: BackTo
  /** A short line under the control. */
  hint?: ReactNode
  /** The label above the control instead of beside it. */
  stack?: boolean
  /** The row's name for `[data-build-row]`, where a command puts the keyboard in it. */
  row?: string
  className?: string
  children?: ReactNode
}

/**
 * Marks what is inside as the usual value (muted ink) or the person's own (full ink). `UsualRow` does it for a
 * row; the floating toolbar, which has no rows, wraps each control in this.
 */
export function Ink({ own, className, children }: { own: boolean; className?: string; children?: ReactNode }) {
  return <span className={cx('bf-ink', own ? 'is-own' : 'is-usual', className)}>{children}</span>
}

/**
 * One row of "In a run". Its value is in muted ink while it is the usual one; once a person set it, it is in
 * full ink with a dot before its label, and on hover or focus a small button at its right end puts it back.
 */
export function UsualRow({ label, own, usual, usualFor, onUsual, back, hint, stack, row, className, children }: UsualRowProps): ReactNode {
  const root = useRef<HTMLDivElement>(null)
  const name = own ? (
    <>
      <Tooltip content={ownWords(usual, usualFor, back)}>
        <span className="bf-dot" role="img" aria-label={ownName(back)} />
      </Tooltip>
      {label}
    </>
  ) : (
    label
  )
  return (
    <div ref={root} className={cx('bf-row', own ? 'is-own' : 'is-usual', stack && 'bf-row--stack', className)} data-build-row={row}>
      <Field label={name} hint={hint} stack={stack}>
        <div className="bf-row__value">{children}</div>
        <span className="bf-row__back">
          {own && onUsual && (
            <IconButton
              size="sm"
              icon={<RotateCcw />}
              label={backWords(usual, back)}
              tooltipSide="left"
              onClick={() => {
                onUsual()
                // The button goes with the value it put back: the keyboard stays in the row.
                root.current?.querySelector<HTMLElement>('.bf-row__value :is(input, button, [tabindex])')?.focus()
              }}
            />
          )}
        </span>
      </Field>
    </div>
  )
}

/* ---------------------------------------------------------- a field that is typed */

/** What every field of a run property takes. */
export interface RunFieldProps<T> {
  /** The value, or null when the selected things do not agree: the field then reads "Mixed". */
  value: T | null
  /** Called once with what was typed, stepped to or chosen. */
  onCommit: (value: T) => void
  /** Names the control where no row around it does (the floating toolbar). */
  label?: string
  size?: 'sm' | 'md'
  disabled?: boolean
  className?: string
  /** Before the first step of a held ↑ or ↓, and after its last: open and close one undo step here. */
  onChangeStart?: () => void
  onChangeEnd?: () => void
  /**
   * Nobody set what the field shows: it is the usual value. Typed again as it stands and entered, it is handed
   * over all the same: a value equal to the usual one is stored once a person has set it (the design, section
   * 4). Without this a value that did not change is never handed over.
   */
  unset?: boolean
  /**
   * ↑ and ↓ step the value and are then left to travel on to whoever listens above the field (a card that
   * opens one undo step for a held key). Without this the field keeps the two keys to itself.
   */
  passKeys?: boolean
}

interface TypedFieldProps<T> extends RunFieldProps<T> {
  /** What was typed as a value, or null for what cannot be read. */
  parse: (text: string) => T | null
  format: (value: T) => string
  /** The next value up or down; `big` with Shift held. */
  step: (value: T, by: 1 | -1, big: boolean) => T
  /** Words after the box. */
  unit?: string
  /** A short text before the box: "×". */
  prefix?: string
  /**
   * The field has a unit or a prefix at some of its values and none at others ("2 agents", and "no limit"
   * alone): the frame they stand in is kept at every value. The box is then one and the same element while the
   * unit comes and goes, so it keeps the keyboard, and a key held down in it is let go in it.
   */
  framed?: boolean
  /** Something small that stands at the end of the field: the menu of rates beside "Every". */
  after?: ReactNode
}

/**
 * A value that is typed as words and read by a parser: shown as it is said everywhere, committed on Enter and
 * on leaving the field (Esc leaves it, as in every text field of the kit), stepped with ↑ and ↓. What cannot be
 * read puts the old value back.
 */
function TypedField<T extends number>({
  value,
  onCommit,
  label,
  size,
  disabled,
  className,
  onChangeStart,
  onChangeEnd,
  unset,
  passKeys,
  parse,
  format,
  step,
  unit,
  prefix,
  framed,
  after,
}: TypedFieldProps<T>) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = value === null ? '' : format(value)
  const stepping = useRef(false)
  /** What is typed and not yet handed over, for a field that goes away while it has the keyboard. */
  const pending = useRef<{ text: string; hand: (text: string) => void } | null>(null)
  /** How a held ↑ or ↓ ends, as of the last drawing: for a field that goes away while the key is down. */
  const ending = useRef(onChangeEnd)
  /** Something was typed since the field took the keyboard, also when it left the text as it was ("1" over "1"). */
  const touched = useRef(false)

  /** Hands over what the text reads as. `entered`: the person said so (Enter, or leaving a changed field); not for a field that goes away. */
  const hand = (text: string, entered = true) => {
    const typed = entered && (draft !== null || touched.current)
    touched.current = false
    setDraft(null)
    pending.current = null
    // What the field shows already is the value itself: read back from its words it would be a rounded one.
    const parsed = text.trim() === shown ? value : parse(text)
    if (parsed === null) return
    // No change is no edit, but for a usual value a person typed: entered, it is theirs from then on.
    if (parsed === value && !(unset && typed)) return
    onCommit(parsed)
  }
  useEffect(() => {
    pending.current = draft !== null ? { text: draft, hand: (text) => hand(text, false) } : null
    ending.current = onChangeEnd
  })
  // The selection can be replaced from the keyboard under a focused field: what was typed still belongs to the
  // things the field was showing. And a field that goes away with ↑ or ↓ held down never hears the key go up:
  // the undo step that key opened is closed here, or it would stay open and swallow every edit that follows.
  useEffect(
    () => () => {
      pending.current?.hand(pending.current.text)
      if (!stepping.current) return
      stepping.current = false
      ending.current?.()
    },
    [],
  )

  const endStepping = () => {
    if (!stepping.current) return
    stepping.current = false
    onChangeEnd?.()
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.metaKey || e.ctrlKey || e.altKey) return
    e.preventDefault()
    if (!passKeys) e.stopPropagation()
    const base = draft !== null ? (parse(draft) ?? value) : value
    if (base === null) return
    if (!stepping.current) {
      stepping.current = true
      onChangeStart?.()
    }
    const next = step(base, e.key === 'ArrowUp' ? 1 : -1, e.shiftKey)
    setDraft(null)
    pending.current = null
    if (next !== value) onCommit(next)
  }

  const box = (
    <TextField
      className={cx('bf-typed', className)}
      value={draft ?? shown}
      placeholder={value === null ? MIXED_WORD : undefined}
      size={size}
      disabled={disabled}
      aria-label={label}
      autoComplete="off"
      spellCheck={false}
      onChange={setDraft}
      onInput={() => {
        touched.current = true
      }}
      onCommit={hand}
      onFocus={(e) => {
        touched.current = false
        e.currentTarget.select()
      }}
      onBlur={() => {
        // A usual value typed again as it stands and left with Tab or a click elsewhere is the person's own from
        // then on, as it is with Enter. The kit reports no commit for a text that did not change: said here.
        if (unset && touched.current && (draft ?? shown).trim() === shown) hand(shown)
        touched.current = false
        endStepping()
        // Typed and put back as it was: nothing more to hand over, and the field shows the value again.
        if (draft !== null && draft.trim() === shown) setDraft(null)
      }}
      onKeyDown={onKeyDown}
      onKeyUp={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') endStepping()
      }}
    />
  )
  if (!framed && !unit && !prefix && !after) return box
  return (
    <span className="bf-with-unit">
      {prefix && (
        <span className="bf-prefix" aria-hidden="true">
          {prefix}
        </span>
      )}
      {box}
      {unit && <span className="bf-unit">{unit}</span>}
      {after}
    </span>
  )
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** How a field's word for 0 is also written: the same word, never another one. */
const ALSO_WRITTEN: Readonly<Record<string, readonly string[]>> = { 'no limit': ['unlimited'], 'for ever': ['forever'] }

/** True when the text is the word 0 reads as in this field: typed back, it is 0. */
function isZeroWord(text: string, zero: string | undefined): boolean {
  if (zero === undefined) return false
  const said = text.trim().replace(/\s+/g, ' ').toLowerCase()
  const word = zero.toLowerCase()
  return said === word || (Object.hasOwn(ALSO_WRITTEN, word) && ALSO_WRITTEN[word].includes(said))
}

/**
 * A word for nothing ("no limit", "never", "for ever", "one by one") is read as 0 only where it is the field's
 * own word for 0, which `isZeroWord` has answered before this is asked. Anywhere else it is not read, and the
 * row keeps what it had: "no limit" typed into "Takes" is not a time, and typed into "Every" it would become
 * "Only when asked", the opposite of what was meant; "one by one" is not "no limit" at once. Where 0 has no
 * word, or another one, it is typed as a number ("0", "0 a day", "$0").
 */
function wordWhereNoneFits(text: string, read: number | null): boolean {
  return read === 0 && !/\d/.test(text)
}

/** 1250 as "1,250". */
function grouped(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/* ------------------------------------------------------------------- a time */

export interface SpanFieldProps extends RunFieldProps<Seconds> {
  /** What 0 reads as: "for ever", "Only when asked". */
  zero?: string
  /** Default 0. */
  min?: Seconds
  /** Default: the longest time a file holds. */
  max?: Seconds
  /** A list of the usual steps to pick from instead of a field to type in (the floating toolbar). */
  pick?: boolean
  /** With `pick`: the side of the field its list opens on (the toolbar's `opens`); it flips when there is no room. Default: below. */
  side?: Side
  /**
   * The time is one between two arrivals, so it can be typed as how many arrive ("2 an hour", "10 a day"), and
   * a small menu beside the field offers the usual rates.
   */
  rate?: boolean
  /** The steps ↑ and ↓ walk, in rising order. Default: the ladder of usual times. */
  steps?: readonly Seconds[]
}

/** A time as the field says it. */
function spanWords(seconds: Seconds, zero: string | undefined): string {
  return seconds === 0 && zero !== undefined ? zero : formatSpan(seconds)
}

/** A time, typed freely ("90s", "20 min", "1.5h", "2 days"); ↑ and ↓ step along the usual times. */
export function SpanField({ zero, min = 0, max = FACTORY_LIMITS.seconds, pick, side, rate, steps, ...rest }: SpanFieldProps): ReactNode {
  if (pick) return <SpanSelect zero={zero} min={min} max={max} side={side} {...rest} />
  return (
    <TypedField
      {...rest}
      className={cx('bf-span', rest.className)}
      parse={(text) => {
        if (isZeroWord(text, zero)) return clamp(0, min, max)
        const read = (rate ? everyOfRate(text) : null) ?? parseSpan(text, max)
        return read === null || wordWhereNoneFits(text, read) ? null : clamp(read, min, max)
      }}
      format={(seconds) => spanWords(seconds, zero)}
      step={(seconds, by) => stepSpan(seconds, by, min, max, steps)}
      after={rate ? <RateMenu value={rest.value} min={min} max={max} unset={rest.unset} disabled={rest.disabled} onCommit={rest.onCommit} /> : undefined}
    />
  )
}

/**
 * The small menu beside "Every": the usual rates, each said as a rate is said everywhere ("2 an hour"). Picking
 * one hands over the time between two arrivals it stands for; the field then says that time ("30 min").
 */
function RateMenu({
  value,
  min,
  max,
  unset,
  disabled,
  onCommit,
}: {
  value: Seconds | null
  min: Seconds
  max: Seconds
  unset?: boolean
  disabled?: boolean
  onCommit: (seconds: Seconds) => void
}) {
  const items = (): MenuItem[] =>
    rateChoices().map(({ every, label }): MenuItem => {
      const held = clamp(every, min, max)
      const same = value !== null && Math.abs(held - value) < 1e-9
      return {
        id: label,
        label,
        checked: same,
        // The rate in force, picked again, is handed over only where nobody set it yet: it is theirs from then on.
        onSelect: () => {
          if (!same || unset) onCommit(held)
        },
      }
    })
  return <MenuButton className="bf-rates" label="Pick a rate" icon={<ChevronDown />} size="sm" align="end" disabled={disabled} items={items} />
}

function SpanSelect({ value, onCommit, label, size, disabled, className, zero, min = 0, max = FACTORY_LIMITS.seconds, side }: SpanFieldProps) {
  const steps = SPAN_LADDER.filter((rung) => rung >= min && rung <= max)
  if (min <= 0 && zero !== undefined) steps.unshift(0)
  if (value !== null && !steps.includes(value)) {
    steps.push(value)
    steps.sort((a, b) => a - b)
  }
  const options: Array<SelectOption> = steps.map((seconds) => ({ value: String(seconds), label: spanWords(seconds, zero) }))
  return (
    <Select
      className={cx('bf-span', className)}
      value={value === null ? null : String(value)}
      options={options}
      placeholder={MIXED_WORD}
      size={size}
      side={side}
      disabled={disabled}
      aria-label={label}
      onChange={(next) => {
        const seconds = Number(next)
        if (Number.isFinite(seconds) && seconds !== value) onCommit(seconds)
      }}
    />
  )
}

/* ----------------------------------------------------------------- a count */

export interface CountFieldProps extends RunFieldProps<number> {
  /** What 0 reads as: "no limit", "never", "one by one". */
  zero?: string
  /** The word after the number: "people", "agents". Given as '' it says nothing and keeps its place (a row that reads "Mixed"). */
  unit?: string
  /** A short text before the number: "×". */
  prefix?: string
  /** Default 0. */
  min?: number
  /** Default 100,000. */
  max?: number
  /**
   * Thousands, millions and billions may be typed with a letter stuck to the number: "20k", "1.5M", "1.2B".
   * That is how tokens are said, so it is for a count of tokens and for nothing else: whoever mounts a count
   * of tokens says so. Without it (a count of people, of runs, of calls, of pieces of work) "6m" is not read:
   * it was more likely six minutes, typed into the wrong row. Default false.
   */
  letters?: boolean
  /**
   * How many decimals the number may have: 2 for a weight ("0.5" beside "1"), which is a number and not a
   * count of things. Default 0: a whole number.
   */
  fraction?: number
}

/** A number of up to that many decimals as it is typed ("0.5", "2", "1,5"), read by the readers' own tools and held to the most the field holds. */
function parseFraction(text: string, max: number, fraction: number): number | null {
  const value = readNumber(clean(text))
  return value === null ? null : held(value, max, fraction)
}

/** A number of up to that many decimals as it is shown: "0.5", "2". */
function fractionWords(value: number, fraction: number): string {
  const scale = 10 ** fraction
  return String(Math.round(value * scale) / scale)
}

/** A whole number, with a word for what 0 means and a word for what is counted. */
export function CountField({ zero, unit, prefix, min = 0, max = FACTORY_LIMITS.workers, letters = false, fraction = 0, value, ...rest }: CountFieldProps): ReactNode {
  const isZero = value === 0 && zero !== undefined
  const whole = (count: number): number => (fraction > 0 ? Math.round(count * 10 ** fraction) / 10 ** fraction : Math.round(count))
  return (
    <TypedField
      {...rest}
      value={value}
      className={cx('bf-count', rest.className)}
      prefix={prefix}
      // "no limit people" says nothing: the word for 0 stands alone. The box stays where it was all the same.
      unit={isZero ? undefined : unitWords(unit, value)}
      framed={unit !== undefined || prefix !== undefined}
      parse={(text) => {
        if (isZeroWord(text, zero)) return clamp(0, min, max)
        const read = fraction > 0 ? parseFraction(text, max, fraction) : parseCount(text, max, letters)
        return read === null || wordWhereNoneFits(text, read) ? null : clamp(whole(read), min, max)
      }}
      format={(count) => (count === 0 && zero !== undefined ? zero : fraction > 0 ? fractionWords(count, fraction) : grouped(count))}
      // From a number between two whole ones a step goes to the next whole one: 0.5 and ↑ is 1.
      step={(count, by, big) => clamp((by > 0 ? Math.floor(count + 1e-9) : Math.ceil(count - 1e-9)) + by * (big ? 10 : 1), min, max)}
    />
  )
}

/* ----------------------------------------------------------------- a share */

export interface ShareFieldProps extends RunFieldProps<number> {
  /** The words after the percentage: "of visits". Given as '' it says nothing and keeps its place (a row that reads "Mixed"). */
  unit?: string
  /** A word before the percentage: "In", of "In 100% of visits". */
  prefix?: string
  /** Shares from 0 to 1. Defaults 0 and 1. */
  min?: number
  max?: number
}

/** A share from 0 to 1, shown and typed as a percentage. */
export function ShareField({ unit, prefix, min = 0, max = 1, ...rest }: ShareFieldProps): ReactNode {
  return (
    <TypedField
      {...rest}
      className={cx('bf-share', rest.className)}
      unit={unit}
      prefix={prefix}
      // "Mixed of visits" says nothing: the words are left out, and the box stays the one it was when a number comes.
      framed={unit !== undefined || prefix !== undefined}
      parse={(text) => {
        // The field shows percentages, so a whole number typed into it is one: "1" is 1%, not the whole.
        const read = parseShare(/^\s*\d+\s*$/.test(text) ? `${text.trim()}%` : text)
        return read === null ? null : clamp(read, min, max)
      }}
      format={formatShare}
      step={(share, by, big) => clamp((Math.round(share * 100) + by * (big ? 10 : 1)) / 100, min, max)}
    />
  )
}

/* ------------------------------------------------------------------- money */

export interface MoneyFieldProps extends RunFieldProps<number> {
  /** The words after the sum: "a visit", "an hour". */
  unit?: string
  /** What 0 reads as: "no limit" for a budget. */
  zero?: string
  min?: number
  max?: number
}

/** One step of a sum of money: a tenth of its size (a cent under a dollar's tenth). */
function moneyStep(dollars: number): number {
  if (dollars < 0.1) return 0.01
  return 10 ** Math.floor(Math.log10(dollars)) / (dollars < 1 ? 1 : 10) || 0.01
}

/** A sum of money in dollars. */
export function MoneyField({ unit, zero, min = 0, max = FACTORY_LIMITS.money, value, ...rest }: MoneyFieldProps): ReactNode {
  const isZero = value === 0 && zero !== undefined
  return (
    <TypedField
      {...rest}
      value={value}
      className={cx('bf-money', rest.className)}
      unit={isZero ? undefined : unit}
      framed={unit !== undefined}
      parse={(text) => {
        if (isZeroWord(text, zero)) return clamp(0, min, max)
        const read = parseMoney(text, max)
        return read === null || wordWhereNoneFits(text, read) ? null : clamp(read, min, max)
      }}
      format={(dollars) => (dollars === 0 && zero !== undefined ? zero : formatMoney(dollars))}
      step={(dollars, by, big) => {
        const size = moneyStep(by > 0 ? dollars : dollars - 1e-9) * (big ? 10 : 1)
        return clamp(Math.round((dollars + by * size) * 100) / 100, min, max)
      }}
    />
  )
}

/* ---------------------------------------------------------- a kind of work */

export interface KindSelectProps extends RunFieldProps<WorkKindId | ''> {
  /** The kinds there are: the built-in ones and the document's own (`kindsOf(doc)`, or the graph's). */
  kinds: readonly WorkKind[]
  /**
   * The entries to offer, in their order and their words, as a row of `runFields` gives them: `value` is a
   * kind's id, or '' for what the row calls "It leaves as it came" or "What it was". Without it: `none` when
   * given, the `usual` kind, then every other kind.
   */
  options?: ReadonlyArray<{ value: string | number | boolean; label: string }>
  /** The usual kind for this row: listed first. */
  usual?: WorkKindId | ''
  /** What the empty kind reads as: "It leaves as it came", "What it was". Without it there is no such entry. */
  none?: string
  /** The side of the field its list opens on (the toolbar's `opens`); it flips when there is no room. Default: below. */
  side?: Side
}

/** The colour and the glyph of a kind of work, as a small tile: what travels on the stage looks like this. */
export function KindChip({ kind }: { kind: Pick<WorkKind, 'color' | 'glyph'> }) {
  const nodes = glyphNodes(kind.glyph)
  return (
    <span className="bf-kind" style={{ background: kind.color }} aria-hidden="true">
      {nodes && (
        <svg viewBox="0 0 24 24" fill="none" stroke={inkFor(kind.color)} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
          {nodes.map(([tag, attrs], index) => createElement(tag, { ...attrs, key: index }))}
        </svg>
      )}
    </span>
  )
}

/** A kind of work, with its colour and its glyph; the usual one first. */
export function KindSelect({ value, onCommit, label, size, disabled, className, kinds, options: given, usual, none, side }: KindSelectProps): ReactNode {
  const byId = new Map(kinds.map((kind) => [kind.id, kind]))
  const options: Array<SelectOption> = []
  if (given) {
    for (const entry of given) {
      const id = String(entry.value)
      const kind = byId.get(id)
      options.push({ value: id, label: entry.label, icon: kind ? <KindChip kind={kind} /> : undefined })
    }
  } else {
    if (none !== undefined) options.push({ value: '', label: none })
    const first = usual ? byId.get(usual) : undefined
    for (const kind of first ? [first, ...kinds.filter((each) => each !== first)] : kinds) {
      options.push({ value: kind.id, label: kind.name, icon: <KindChip kind={kind} /> })
    }
  }
  return (
    <Select
      className={cx('bf-kindselect', className)}
      value={value}
      options={options}
      placeholder={value === null ? MIXED_WORD : 'Choose'}
      size={size}
      side={side}
      disabled={disabled}
      aria-label={label}
      onChange={(next) => {
        if (next !== value) onCommit(next)
      }}
    />
  )
}

/* ---------------------------------------------------------------- outcomes */

export interface OutcomesFieldProps {
  /** The ways a visit can end with their shares (0 to 1), the main one first; null when the selected shapes differ. */
  outcomes: Record<string, number> | null
  /** Called with the whole of the new outcomes: one edit. */
  onChange: (outcomes: Record<string, number>) => void
  /**
   * For shapes that differ (`outcomes` is null): what each of them has. Under the word "Mixed" the field then
   * has a line for every way any of them can end, a share reads "Mixed" where they do not agree, and an edit is
   * handed to `onEach`, which makes it on each shape's own outcomes. Without these the field is the one word.
   */
  ofEach?: ReadonlyArray<Record<string, number>>
  onEach?: (edit: (outcomes: Record<string, number>) => Record<string, number>) => void
  disabled?: boolean
}

/** What is said where a shape has no outcomes of its own. */
export const ALWAYS_DONE = 'Always done'

/** What a name of the person's own is held to, said when a typed one is not. */
export const OUTCOME_NAME_RULE = 'Up to 24 letters, digits or spaces, starting with a letter.'

/** The colour of an outcome's tone, handed to the stylesheet, which mixes it with the ink of the theme. */
function toneStyle(name: string): CSSProperties {
  return { '--bf-tone': TONE_COLORS[outcomeTone(name)] } as CSSProperties
}

/**
 * The ways a visit can end: one line an outcome, its name in its tone's colour and its share. The shares always
 * add up to 100: with two outcomes the other follows, with more the others keep their proportions. "Another
 * way" adds one of the standard names or a typed one; a line's × removes it; the first line is the main one.
 */
export function OutcomesField({ outcomes, onChange, ofEach, onEach, disabled }: OutcomesFieldProps): ReactNode {
  /** The box for a name of the person's own is open. */
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  /** Esc was pressed in that box: the name is given up, and the leaving that follows adds nothing. */
  const givenUp = useRef(false)
  if (outcomes === null && !(ofEach && ofEach.length > 0 && onEach)) return <p className="bf-note">{MIXED_WORD}</p>

  /** The outcomes the lines are read from: the one set, or each shape's when they differ. */
  const all = outcomes === null ? (ofEach ?? []) : [outcomes]
  const names: string[] = []
  for (const one of all) for (const each of Object.keys(one)) if (!names.includes(each)) names.push(each)
  /** The share every one of them gives a way to end, or null when they do not agree on it. */
  const shareOf = (way: string): number | null => {
    const first = all[0][way]
    return first !== undefined && all.every((one) => one[way] !== undefined && Math.abs(one[way] - first) < 1e-9) ? first : null
  }
  /** One edit: on the one set of outcomes, or on each shape's own. */
  const edit = (change: (own: Record<string, number>) => Record<string, number>) => {
    if (outcomes === null) onEach?.(change)
    else onChange(change(outcomes))
  }
  const full = names.length >= FACTORY_LIMITS.outcomes
  const typed = name.trim()
  const taken = names.some((each) => each.toLowerCase() === typed.toLowerCase())
  const invalid = typed !== '' && (!isOutcomeName(typed) || taken)
  const add = (next: string) => {
    if (full || names.includes(next) || !isOutcomeName(next)) return
    edit((own) => addOutcome(own, next))
  }
  const menu = (): MenuItem[] => [
    ...Object.keys(OUTCOME_TONES)
      .filter((standard) => !names.includes(standard))
      .map((standard): MenuItem => ({
        id: standard,
        label: outcomeWords(standard),
        icon: <span className="bf-tone" style={toneStyle(standard)} />,
        onSelect: () => add(standard),
      })),
    { type: 'separator' },
    { id: 'own', label: 'A name of your own…', onSelect: () => setNaming(true) },
  ]

  return (
    <div className="bf-outcomes">
      {outcomes === null && <p className="bf-note">{MIXED_WORD}</p>}
      {names.length === 0 && <p className="bf-note">{ALWAYS_DONE}</p>}
      {names.map((each) => (
        <div key={each} className="bf-outcome">
          <span className="bf-outcome__name" style={toneStyle(each)} title={outcomeWords(each)}>
            {outcomeWords(each)}
          </span>
          <ShareField
            value={shareOf(each)}
            disabled={disabled}
            // After "as" an outcome is said by its name ("changed"), not by what it is called by itself.
            label={`Share of visits that end as ${outcomeName(each)}`}
            // A shape that could not end this way yet can from now on, with this share.
            onCommit={(share) => edit((own) => rebalance(Object.hasOwn(own, each) ? own : addOutcome(own, each), each, share))}
          />
          <IconButton
            size="sm"
            icon={<X />}
            label={`Remove ${outcomeWords(each)}`}
            tooltipSide="left"
            disabled={disabled}
            onClick={() => edit((own) => removeOutcome(own, each))}
          />
        </div>
      ))}
      {naming ? (
        <div className="bf-outcome bf-outcome--new">
          <TextField
            autoFocus
            value={name}
            invalid={invalid}
            placeholder="Its name"
            aria-label="Name of another way a visit can end"
            maxLength={FACTORY_LIMITS.outcomeName}
            onChange={setName}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                // Not a value to keep, as in the other fields: a name that was not finished is no outcome.
                givenUp.current = true
                return
              }
              if (e.key !== 'Enter') return
              e.preventDefault()
              if (typed === '' || invalid) return
              add(typed)
              setName('')
              setNaming(false)
            }}
            onBlur={() => {
              if (!givenUp.current && typed !== '' && !invalid) add(typed)
              givenUp.current = false
              setName('')
              setNaming(false)
            }}
          />
          {invalid && <p className="bf-note bf-note--bad">{taken ? 'It already ends that way.' : OUTCOME_NAME_RULE}</p>}
        </div>
      ) : (
        <MenuButton className="bf-another" label="Another way" size="sm" disabled={disabled || full} items={menu} />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------- folds */

export interface FoldProps {
  /** Names the part among all folded parts: "shape-more". The same name is the same part for every selection. */
  id: string
  title: string
  /** A few quiet words at the right end of the title: "Not used in a run." */
  hint?: string
  children?: ReactNode
}

/** A part of a section that is folded until asked for ("More", "About it"), and stays as it was left. */
export function Fold({ id, title, hint, children }: FoldProps): ReactNode {
  const [open, setOpen] = useFold(id)
  const bodyId = useId()
  return (
    <div className="bf-fold" data-build-fold={id}>
      <div className="bf-fold__head">
        <Button
          variant="ghost"
          size="sm"
          className="bf-fold__toggle"
          icon={<ChevronDown />}
          aria-expanded={open}
          aria-controls={open ? bodyId : undefined}
          onClick={() => setOpen(!open)}
        >
          {title}
        </Button>
        {hint && <span className="bf-fold__hint">{hint}</span>}
      </div>
      {open && (
        <div id={bodyId} className="bf-fold__body">
          {children}
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------- what the other views borrow */

/** A hand-off's share is a weight beside its siblings: a number that may be "0.5", not a count of things. */
const WEIGHT_DECIMALS = 2

/**
 * A call's "How often" reads "In 100% of visits" (8.4). A `RunField` has no word before its number, and the
 * share of visits that make a call is the one field that has one: the share stored under `share` (a hand-off's
 * `share` is a weight, of kind 'count').
 */
const HOW_OFTEN_PREFIX = 'In'
function isHowOften(field: RunField): boolean {
  return field.kind === 'share' && field.key === 'share'
}

/** Whether a choice of a field stands for a value: 1 and 0 stand for true and false, numbers as near as they are shown. */
function standsFor(choice: string | number, value: unknown): boolean {
  if (typeof value === 'boolean') return choice === (value ? 1 : 0)
  if (typeof choice === 'number' && typeof value === 'number') return Math.abs(choice - value) < 1e-9
  return choice === value
}

/** A field's value as its row says it: "20 min", "no limit", "A person", "approved 80%, changed 20%". */
function fieldWords(field: RunField, value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined
  switch (field.kind) {
    case 'span':
      return spanWords(Number(value), field.zero)
    case 'count':
      return value === 0 && field.zero !== undefined ? field.zero : field.key === 'share' ? fractionWords(Number(value), WEIGHT_DECIMALS) : grouped(Number(value))
    case 'tokens':
      return value === 0 && field.zero !== undefined ? field.zero : grouped(Number(value))
    case 'share':
      return formatShare(Number(value))
    case 'money':
      return value === 0 && field.zero !== undefined ? field.zero : formatMoney(Number(value))
    case 'switch':
      return value === true ? 'on' : 'off'
    case 'outcomes': {
      const outcomes = value as Record<string, number>
      const names = Object.keys(outcomes)
      return names.length === 0 ? (field.zero ?? ALWAYS_DONE) : names.map((name) => `${outcomeWords(name)} ${formatShare(outcomes[name])}`).join(', ')
    }
    case 'select':
    case 'kind':
      return field.options?.find((option) => standsFor(option.value, value))?.label
  }
}

/**
 * One row for one run number, for every view (docs/design/ai-factory-spec.md, 8.4): what Simulate's card and,
 * later, Observe's bulk dialog edit a number with, from a `RunField` of `src/factory/build/fields.ts`. The row
 * is `UsualRow` round the field of its kind, so a number looks, reads and is typed here as in the Design tab:
 * muted while it is the usual one, in ink with a dot once `field.set` says a person set it.
 *
 * `onChange` is handed the new value as the model holds it (seconds, a count, a share from 0 to 1, true or
 * false, a kind's id, the whole of the outcomes), at once: ↑ in a count hands over the next number while the
 * key is still down. `onChange(undefined)` means "use the usual". A `value` of null reads "Mixed".
 *
 * It tells the value and nothing else. It opens no undo step (whoever mounts it decides what a held key is)
 * and keeps no key to itself: ↑ and ↓ step the value and travel on, and every key the field has no use for
 * reaches a listener above it untouched. `compact`: one line and no hint, for a card 340 px wide. The row keeps
 * the room of its dot inside its own box (12 px at its left, `.bf-borrowed`): a mount that clips at the row's edge
 * cuts no dot off.
 *
 * `back`: what `onChange(undefined)` leads back to, and so what the row calls it.
 * 'usual', the default: `field.usual` is the usual value, the button reads "Use the usual: 1" and the dot "You
 * set this. The usual is 1.". 'drawn': the number is a what-if's and `field.usual` is what the drawing has (as
 * Simulate's card hands it): "Back to what is drawn: 1" and "In this what-if. Drawn: 1.".
 */
export function RunFieldRow({
  field,
  onChange,
  compact = false,
  back,
}: {
  field: RunField
  onChange: (value: unknown) => void
  compact?: boolean
  back?: BackTo
}): ReactElement {
  const number = typeof field.value === 'number' ? field.value : null
  const size = compact ? 'sm' : undefined
  // A usual value typed again as it stands is handed over all the same: it is the person's own from then on.
  const typed = { value: number, onCommit: onChange as (value: number) => void, unset: !field.set, passKeys: true, size } as const
  // "Mixed" has no word after it. The unit's place is kept, so the box is the same one when a number comes.
  const unit = field.unit === undefined ? undefined : number === null ? '' : field.unit
  let control: ReactNode
  switch (field.kind) {
    case 'span':
      control = <SpanField {...typed} zero={field.zero} min={field.min} max={field.max} steps={field.steps} rate={field.key === 'every'} />
      break
    case 'count':
      control = <CountField {...typed} zero={field.zero} unit={unit} min={field.min} max={field.max} letters={false} fraction={field.key === 'share' ? WEIGHT_DECIMALS : 0} />
      break
    case 'tokens':
      // "20k" and "1.5M" are how tokens are said: the one count that is typed with a letter.
      control = <CountField {...typed} zero={field.zero} unit={unit} min={field.min} max={field.max} letters />
      break
    case 'share':
      control = <ShareField {...typed} unit={unit} prefix={isHowOften(field) ? HOW_OFTEN_PREFIX : undefined} min={field.min} max={field.max} />
      break
    case 'money':
      control = <MoneyField {...typed} zero={field.zero} unit={unit} min={field.min} max={field.max} />
      break
    case 'select': {
      const choices = field.options ?? []
      const at = field.value === null ? -1 : choices.findIndex((choice) => standsFor(choice.value, field.value))
      // A choice of yes or no lists 1 and 0 and is handed back as the true or false the model holds.
      const yesOrNo = typeof field.value === 'boolean' || typeof field.usual === 'boolean'
      control = (
        <Select
          value={at < 0 ? null : String(at)}
          options={choices.map((choice, index): SelectOption => ({ value: String(index), label: choice.label }))}
          placeholder={field.value === null ? MIXED_WORD : 'Custom'}
          size={size}
          onChange={(index) => {
            const choice = choices[Number(index)]
            if (choice && !standsFor(choice.value, field.value)) onChange(yesOrNo ? choice.value === 1 : choice.value)
          }}
        />
      )
      break
    }
    case 'kind': {
      const choices = (field.options ?? []) as readonly KindOption[]
      const kinds: WorkKind[] = []
      for (const choice of choices) {
        if (choice.color !== undefined && choice.glyph !== undefined) kinds.push({ id: String(choice.value), name: choice.label, color: choice.color, glyph: choice.glyph })
      }
      control = <KindSelect value={typeof field.value === 'string' ? field.value : null} onCommit={onChange} kinds={kinds} options={choices} size={size} />
      break
    }
    case 'outcomes':
      control =
        field.value !== null && typeof field.value === 'object' ? (
          <OutcomesField outcomes={field.value as Record<string, number>} onChange={onChange} />
        ) : (
          <p className="bf-note">{MIXED_WORD}</p>
        )
      break
    case 'switch':
      // Things that differ: the word says so beside the switch, and a press turns it on for all of them.
      control =
        typeof field.value === 'boolean' ? (
          <Switch checked={field.value} onChange={onChange} />
        ) : (
          <Switch checked={false} onChange={onChange} label={MIXED_WORD} aria-label={`${field.label}: ${MIXED_WORD}`} />
        )
      break
  }
  return (
    <UsualRow
      label={field.label}
      own={field.set}
      usual={fieldWords(field, field.usual)}
      onUsual={() => onChange(undefined)}
      back={back}
      hint={compact ? undefined : field.hint}
      row={field.key}
      className={cx('bf-borrowed', compact && 'bf-row--compact', field.kind === 'outcomes' && 'bf-row--lines')}
    >
      {control}
    </UsualRow>
  )
}
