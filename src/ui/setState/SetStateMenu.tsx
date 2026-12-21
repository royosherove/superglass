import { Check } from 'lucide-react'
import { useEffect, useId, useMemo, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { STATE_MAX_LENGTH } from '../../model/shapeState'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { setNodeState } from '../inspector/edits'
import { NO_STATE, stateFull } from '../inspector/stateWords'
import { PopoverAt, TextField } from '../kit'
import { isAppChord } from '../kit/appChord'
import { stateMenuRows, statesOffered } from './stateMenuRows'
import type { StateMenuRow } from './stateMenuRows'
import { closeStateMenu, useStateMenu } from './stateMenuStore'
import { ALL_SAY_IT, NOT_SAID_YET, STATE_FIELD_HINT, STATE_MENU_KEYS, STATE_MENU_LABEL } from './stateMenuWords'
import './stateMenu.css'

/**
 * The menu "Set state…", at the selection: a field that has the keyboard, "None", the ready states and the other
 * states that the drawing uses, the one ticked that every selected shape says. Typing narrows the rows; a word
 * that no row says is offered as one more row. Arrows walk, Enter sets the lit row on every selected shape in
 * one step of Undo, Escape closes and changes nothing. A field that is full says the bound of a state at the
 * menu's foot. While it is open the menu owns the keyboard (`ownKeys`).
 */
export function SetStateMenu() {
  const at = useStateMenu((s) => s.menu)
  const ids = useUI((s) => s.selection.nodeIds)
  const open = at !== null && ids.length > 0
  // A menu for a selection that is gone is closed in the store too: the next one opens as new.
  useEffect(() => {
    if (at && !open) closeStateMenu()
  }, [at, open])
  return (
    <PopoverAt position={open ? at : null} onClose={closeStateMenu} label={STATE_MENU_LABEL} className="state-menu">
      {({ close }) => <SetStateMenuBody ids={ids} close={close} />}
    </PopoverAt>
  )
}

/**
 * The open menu owns the keyboard, as the kit's `Menu` does (src/ui/kit/Menu.tsx): a key pressed in it never
 * reaches the app's own keys, and a chord of the app's is not left to the browser either. Escape and Tab stay
 * the panel's: it closes, and it keeps the focus in.
 */
function ownKeys(event: KeyboardEvent<HTMLElement>): void {
  if (event.key === 'Escape' || event.key === 'Tab') return
  event.stopPropagation()
  if (isAppChord(event.nativeEvent)) event.preventDefault()
}

/** A press on the menu's own ground (a gap, the line of its keys) leaves the keyboard in the field. */
function keepFocus(event: MouseEvent<HTMLElement>): void {
  if (!(event.target as Element).closest('input')) event.preventDefault()
}

const rowName = (row: StateMenuRow): string => (row.kind === 'none' ? NO_STATE : row.word)

function SetStateMenuBody({ ids, close }: { ids: readonly ID[]; close: () => void }) {
  const nodes = useDoc((s) => s.doc.nodes)
  // One walk of the shapes for an opening: a typing narrows the states that were found.
  const offered = useMemo(() => statesOffered(Object.values(nodes)), [nodes])
  const [typed, setTyped] = useState('')
  const [walkedTo, setWalkedTo] = useState<number | null>(null)
  const id = useId()

  const { rows, lit } = stateMenuRows(
    offered,
    ids.flatMap((shape) => nodes[shape] ?? []),
    typed,
  )
  const at = walkedTo === null ? lit : Math.min(walkedTo, rows.length - 1)
  // The list scrolls where the drawing has many states: the lit row stays in sight. What the browser answers is not the effect's to return.
  useEffect(() => {
    document.getElementById(`${id}-${at}`)?.scrollIntoView({ block: 'nearest' })
  }, [id, at])

  const choose = (row: StateMenuRow) => {
    setNodeState(ids, row.kind === 'none' ? '' : row.word)
    close()
  }

  const onFieldKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (rows.length > 0) setWalkedTo((at + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (rows.length > 0) choose(rows[at])
    }
  }

  return (
    <div className="state-menu__body" onKeyDown={ownKeys} onMouseDown={keepFocus}>
      <TextField
        data-autofocus=""
        role="combobox"
        aria-expanded
        aria-controls={`${id}-list`}
        aria-activedescendant={rows.length > 0 ? `${id}-${at}` : undefined}
        aria-label={STATE_MENU_LABEL}
        placeholder={STATE_FIELD_HINT}
        maxLength={STATE_MAX_LENGTH}
        value={typed}
        onChange={(value) => {
          setTyped(value)
          setWalkedTo(null)
        }}
        onKeyDown={onFieldKey}
      />
      <div id={`${id}-list`} role="listbox" aria-label={STATE_MENU_LABEL} className="state-menu__rows">
        {rows.map((row, index) => (
          <div
            key={`${row.kind}:${rowName(row)}`}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === at}
            data-active={index === at ? '' : undefined}
            className="k-menu__item state-menu__row"
            onPointerMove={() => setWalkedTo(index)}
            onClick={() => choose(row)}
          >
            <span className="k-menu__label">{rowName(row)}</span>
            {row.kind === 'typed' && <span className="state-menu__note">{NOT_SAID_YET}</span>}
            {row.kind !== 'typed' && row.ticked && <Check className="state-menu__tick" size={14} aria-label={ALL_SAY_IT} />}
          </div>
        ))}
      </div>
      <p className="state-menu__keys" aria-live="polite">
        {typed.length >= STATE_MAX_LENGTH ? stateFull(STATE_MAX_LENGTH) : STATE_MENU_KEYS}
      </p>
    </div>
  )
}
