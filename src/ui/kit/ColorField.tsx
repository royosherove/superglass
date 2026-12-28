import { Check, Hash, Pipette } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, CSSProperties, KeyboardEvent, ReactNode, Ref } from 'react'
import { isImeKey } from './chord'
import { isLightColor, normalizeHex, sameColor } from './color'
import { cx } from './cx'
import { control } from './focus'
import { Icon } from './Icon'
import type { Align, Side } from './placement'
import { Popover } from './Popover'
import { TextField } from './TextField'
import { Tooltip } from './Tooltip'

/** One entry of a palette. `PALETTE` and `LINE_COLORS` from the model have this shape. */
export interface ColorSwatch {
  id?: string
  name: string
  color: string
}

export interface SwatchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color' | 'children'> {
  /** Any CSS colour. */
  color: string
  /** The colour's name: accessible name and tooltip. */
  label: string
  /** Marks the chip as the current colour (a tick and a ring). */
  selected?: boolean
  size?: 'sm' | 'md'
  tooltipSide?: Side
  ref?: Ref<HTMLButtonElement>
}

/** A single colour chip button, for rows of quick colours in a toolbar. */
export function Swatch({
  color,
  label,
  selected,
  size = 'md',
  tooltipSide,
  className,
  style,
  type = 'button',
  ...rest
}: SwatchProps) {
  return (
    <Tooltip content={label} side={tooltipSide}>
      <button
        type={type}
        className={cx(
          'k-swatch',
          size === 'sm' && 'k-swatch--sm',
          selected && 'is-selected',
          isLightColor(color) && 'k-swatch--light',
          className,
        )}
        aria-label={label}
        // A caller that gives the chip a role (a radio in a palette) also says how "selected" is exposed.
        aria-pressed={rest.role ? undefined : selected}
        style={{ ...style, '--k-swatch': color } as CSSProperties}
        {...control}
        {...rest}
      >
        {selected && (
          <Icon>
            <Check />
          </Icon>
        )}
      </button>
    </Tooltip>
  )
}

/**
 * A choice that stands first in a palette under a word of its own and is no colour to pick out of the swatches:
 * "Default" for the fill of a shape. It stands where "Auto" stands, and is never offered together with it.
 */
export interface FirstChoice {
  /** The one word it is called by. */
  word: string
  /** A short sentence, said at rest: what the choice gives. */
  title: string
  /** The colour it gives, shown in its chip; none where the things it is chosen for differ in it. */
  color?: string
  /** It is in force: it is ticked, and no swatch is. */
  checked: boolean
  pick: () => void
}

export interface ColorFieldProps {
  /** A hex colour (`#rgb` or `#rrggbb`) or `'auto'`. */
  value: string
  /** Called with `#rrggbb` (lower case) or `'auto'`. */
  onChange: (value: string) => void
  /** Before the first change of a drag in the system colour picker. Start an undo group here. */
  onChangeStart?: () => void
  /** When the system colour picker is dismissed. Close the undo group here. */
  onChangeEnd?: () => void
  /** What the colour is for ('Fill', 'Outline'): accessible name, tooltip, and the popover's name. */
  label: string
  swatches: ColorSwatch[]
  /** Offer "Auto" (value `'auto'`): let the app pick a colour that reads well. */
  allowAuto?: boolean
  /** The colour "Auto" currently resolves to, shown in the chip while the value is `'auto'`. */
  autoPreview?: string
  /** See `FirstChoice`. */
  first?: FirstChoice
  /** The value is only what the thing shows by itself (a picture's own colour): nothing is ticked, and choosing that very colour is a change. */
  unchosen?: boolean
  /** Show the hex code (or "Auto") next to the chip and stretch to the available width, for panel rows. */
  showValue?: boolean
  size?: 'sm' | 'md'
  disabled?: boolean
  /** Popover placement relative to the chip. Default 'bottom' / 'start'. */
  side?: Side
  align?: Align
  tooltipSide?: Side
  className?: string
  /** What else is set of this very colour, under the palette: how strongly the sheet of a layer wears it. */
  children?: ReactNode
}

/** Columns of the palette grid; must match `--k-swatch-cols` in kit.css. */
const COLUMNS = 7

/**
 * A colour chip that opens a palette: swatches, an optional "Auto", a hex field and the system colour picker.
 * In the palette the arrow keys move between swatches, Space applies one and keeps the palette open (to try
 * several), Enter applies it and closes.
 */
export function ColorField({
  value,
  onChange,
  onChangeStart,
  onChangeEnd,
  label,
  swatches,
  allowAuto = false,
  autoPreview,
  first,
  unchosen,
  showValue = false,
  size = 'md',
  disabled,
  side,
  align,
  tooltipSide,
  className,
  children,
}: ColorFieldProps) {
  const auto = value === 'auto'
  const shown = auto ? autoPreview : value
  const text = auto ? 'Auto' : (normalizeHex(value)?.toUpperCase() ?? value)
  // A colour that is one of the swatches is called by its name ("Fill: Red"): a code says nothing to someone who
  // cannot see the chip. Where the code is on screen as well (`showValue`) it stays in the name, after the swatch's.
  const swatch = auto ? undefined : swatches.find((s) => sameColor(s.color, value))
  const name = swatch ? (showValue ? `${swatch.name}, ${text}` : swatch.name) : text
  return (
    <Popover
      side={side}
      align={align}
      label={label}
      className="k-colorpop"
      trigger={
        <ColorTrigger
          label={label}
          text={text}
          name={name}
          color={shown}
          auto={auto}
          showValue={showValue}
          size={size}
          disabled={disabled}
          tooltipSide={tooltipSide}
          className={className}
        />
      }
    >
      {({ close }) => (
        <ColorPanel
          value={value}
          onChange={onChange}
          onChangeStart={onChangeStart}
          onChangeEnd={onChangeEnd}
          label={label}
          swatches={swatches}
          allowAuto={allowAuto}
          autoPreview={autoPreview}
          first={first}
          unchosen={unchosen}
          close={close}
        >
          {children}
        </ColorPanel>
      )}
    </Popover>
  )
}

interface ColorTriggerProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'> {
  label: string
  /** The value as it is written: a hex code, or "Auto". */
  text: string
  /** The value as it is said: the swatch's name when it is one (followed by the code where that shows), else `text`. */
  name: string
  color?: string
  auto: boolean
  showValue: boolean
  size: 'sm' | 'md'
  tooltipSide?: Side
  ref?: Ref<HTMLButtonElement>
}

/** Takes the props the Popover adds (ref, onClick, aria-expanded…) and passes them on to the button. */
function ColorTrigger({ label, text, name, color, auto, showValue, size, tooltipSide, className, ...rest }: ColorTriggerProps) {
  return (
    <Tooltip content={label} side={tooltipSide}>
      <button
        type="button"
        className={cx('k-colorfield', showValue && 'k-colorfield--value', size === 'sm' && 'k-colorfield--sm', className)}
        aria-label={`${label}: ${name}`}
        {...control}
        {...rest}
      >
        <Chip color={color} auto={auto} />
        {showValue && <span className="k-colorfield__text">{text}</span>}
      </button>
    </Tooltip>
  )
}

/** The colour sample inside the trigger. "Auto" is marked with an A so it never looks like a picked colour. */
export function Chip({ color, auto }: { color?: string; auto: boolean }) {
  return (
    <span
      className={cx('k-chip', color && isLightColor(color) && 'k-chip--light', !color && 'k-chip--none')}
      style={color ? ({ '--k-swatch': color } as CSSProperties) : undefined}
      aria-hidden="true"
    >
      {auto && 'A'}
    </span>
  )
}

interface WordCellProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  word: string
  color?: string
  /** The cell is "Auto": its chip bears the kit's letter for it. */
  auto?: boolean
  checked: boolean
  /** It is the palette's one cell in the Tab order. */
  tabStop: boolean
  ref?: Ref<HTMLButtonElement>
}

/** The cell that stands before the swatches of a palette under a word: "Auto", or the caller's first choice. */
function WordCell({ word, color, auto = false, checked, tabStop, ...rest }: WordCellProps) {
  return (
    <button type="button" role="radio" className="k-colorpop__auto" aria-checked={checked} tabIndex={tabStop ? 0 : -1} data-autofocus={tabStop ? '' : undefined} {...control} {...rest}>
      <Chip color={color} auto={auto} />
      <span>{word}</span>
    </button>
  )
}

/** What the palette of a `ColorField` is given: the field's own props for it, and the way to close what holds it. */
export interface ColorPanelProps {
  value: string
  onChange: (value: string) => void
  onChangeStart?: () => void
  onChangeEnd?: () => void
  label: string
  swatches: ColorSwatch[]
  allowAuto: boolean
  autoPreview?: string
  first?: FirstChoice
  /** See `ColorFieldProps.unchosen`. */
  unchosen?: boolean
  close: () => void
  /** See `ColorFieldProps.children`. */
  children?: ReactNode
}

/**
 * The palette a `ColorField` opens, on its own: for a colour that is chosen where there is no chip to open it
 * from (the canvas's colour, in a `PopoverAt` where the canvas was right-clicked).
 */
export function ColorPanel({
  value,
  onChange,
  onChangeStart,
  onChangeEnd,
  label,
  swatches,
  allowAuto,
  autoPreview,
  first,
  unchosen = false,
  close,
  children,
}: ColorPanelProps) {
  const grid = useRef<HTMLDivElement>(null)
  const offersAuto = allowAuto && !first
  const offset = first || offersAuto ? 1 : 0
  const count = swatches.length + offset
  const auto = value === 'auto'
  /** The colour in force as the palette writes one; none while nothing is chosen, so that any colour pressed is written. */
  const chosen = unchosen ? null : auto ? 'auto' : normalizeHex(value)
  const match = unchosen ? -1 : swatches.findIndex((s) => sameColor(s.color, value))
  const selected = first?.checked ? 0 : unchosen ? -1 : auto ? (offersAuto ? 0 : -1) : match < 0 ? -1 : match + offset
  /** The one cell in the Tab order; the arrow keys move it. */
  const [tabStop, setTabStop] = useState(selected < 0 ? 0 : selected)
  // It goes with the tick when the colour in force becomes another one on offer (a code typed, a colour picked):
  // Tab then comes back to the ticked colour, where Enter keeps it, and not to the one the keyboard had left.
  const [tickedAt, setTickedAt] = useState(selected)
  if (selected !== tickedAt) {
    setTickedAt(selected)
    if (selected >= 0) setTabStop(selected)
  }

  const pick = (index: number) => {
    setTabStop(index)
    if (first && index === 0) {
      if (!first.checked) first.pick()
      return
    }
    const next = offersAuto && index === 0 ? 'auto' : normalizeHex(swatches[index - offset].color)
    if (next && next !== chosen) onChange(next)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
    if (e.key === 'Enter') {
      // Enter means "this one, done". (Space and a click apply the colour and keep the palette open.)
      e.preventDefault()
      e.stopPropagation()
      pick(index)
      close()
      return
    }
    const cell = index - offset
    let to = index
    if (e.key === 'ArrowRight') to = index + 1
    else if (e.key === 'ArrowLeft') to = index - 1
    else if (e.key === 'ArrowDown') {
      if (cell < 0) to = offset
      else if (index + COLUMNS < count) to = index + COLUMNS
      else if (Math.floor(cell / COLUMNS) < Math.floor((swatches.length - 1) / COLUMNS)) to = count - 1
    } else if (e.key === 'ArrowUp') {
      if (cell >= COLUMNS) to = index - COLUMNS
      else if (cell >= 0 && offset > 0) to = 0
    } else if (e.key === 'Home') to = 0
    else if (e.key === 'End') to = count - 1
    else return
    e.preventDefault()
    e.stopPropagation()
    to = Math.max(0, Math.min(count - 1, to))
    if (to === index) return
    setTabStop(to)
    grid.current?.querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus()
  }

  return (
    <>
      <div ref={grid} role="radiogroup" aria-label={label} className="k-colorpop__palette">
        {first && (
          <Tooltip content={first.title}>
            <WordCell word={first.word} color={first.color} checked={first.checked} tabStop={tabStop === 0} onClick={() => pick(0)} onKeyDown={(e) => onKeyDown(e, 0)} />
          </Tooltip>
        )}
        {offersAuto && <WordCell word="Auto" color={autoPreview} auto checked={auto} tabStop={tabStop === 0} onClick={() => pick(0)} onKeyDown={(e) => onKeyDown(e, 0)} />}
        <div className="k-colorpop__grid">
          {swatches.map((swatch, i) => {
            const index = i + offset
            return (
              <Swatch
                key={swatch.id ?? swatch.color}
                role="radio"
                color={swatch.color}
                label={swatch.name}
                selected={index === selected}
                aria-checked={index === selected}
                tabIndex={tabStop === index ? 0 : -1}
                data-autofocus={tabStop === index ? '' : undefined}
                onClick={() => pick(index)}
                onKeyDown={(e) => onKeyDown(e, index)}
              />
            )
          })}
        </div>
      </div>
      <div className="k-colorpop__custom">
        <HexField value={auto || unchosen ? '' : value} onCommit={onChange} />
        <SystemPicker
          color={normalizeHex(auto ? (autoPreview ?? '') : value) ?? '#808080'}
          onChange={onChange}
          onChangeStart={onChangeStart}
          onChangeEnd={onChangeEnd}
        />
      </div>
      {children && <div className="k-colorpop__more">{children}</div>}
      <p className="k-colorpop__keys">Arrows choose, Space tries, Enter keeps, Esc closes</p>
    </>
  )
}

/** Hex code entry. Commits a valid `#rgb` / `#rrggbb` on Enter or on leaving the field; anything else reverts. */
function HexField({ value, onCommit }: { value: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const current = normalizeHex(value)
  const shown = draft ?? (current ? current.slice(1).toUpperCase() : '')
  const invalid = draft !== null && draft.trim() !== '' && normalizeHex(draft) === null

  return (
    <TextField
      className="k-colorpop__hex"
      icon={<Hash />}
      value={shown}
      invalid={invalid}
      placeholder="Hex"
      maxLength={7}
      spellCheck={false}
      autoComplete="off"
      aria-label="Hex colour"
      onChange={setDraft}
      onCommit={(text) => {
        const next = normalizeHex(text)
        setDraft(null)
        if (next && next !== current) onCommit(next)
      }}
      onKeyDown={(e) => {
        // First Esc undoes the typing; the next one closes the palette.
        if (e.key !== 'Escape' || draft === null || isImeKey(e.nativeEvent)) return
        e.preventDefault()
        e.stopPropagation()
        setDraft(null)
      }}
    />
  )
}

/** The browser's own colour picker, for anything the palette does not offer. */
function SystemPicker({
  color,
  onChange,
  onChangeStart,
  onChangeEnd,
}: {
  color: string
  onChange: (value: string) => void
  onChangeStart?: () => void
  onChangeEnd?: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const picking = useRef(false)
  const latestEnd = useRef(onChangeEnd)
  useEffect(() => {
    latestEnd.current = onChangeEnd
  })

  // React's onChange is the native `input` event (every move in the picker). The native `change` event,
  // which React does not expose, is the one that says the picker was dismissed.
  useEffect(() => {
    const el = input.current
    const end = () => {
      if (!picking.current) return
      picking.current = false
      latestEnd.current?.()
    }
    el?.addEventListener('change', end)
    el?.addEventListener('blur', end)
    return () => {
      el?.removeEventListener('change', end)
      el?.removeEventListener('blur', end)
      end()
    }
  }, [])

  return (
    <Tooltip content="More colours">
      <label className="k-iconbtn k-colorpop__system">
        <Icon>
          <Pipette />
        </Icon>
        <input
          ref={input}
          type="color"
          value={color}
          aria-label="More colours"
          {...control}
          onChange={(e) => {
            if (!picking.current) {
              picking.current = true
              onChangeStart?.()
            }
            onChange(e.target.value)
          }}
        />
      </label>
    </Tooltip>
  )
}
