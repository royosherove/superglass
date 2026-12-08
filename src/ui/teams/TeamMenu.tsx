import { Check, Pencil } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { TEAM_NAME_MOST } from '../../factory/teams'
import type { Team } from '../../factory/teams'
import { FIELD_HINT, MENU_KEYS, MENU_LABEL, NAME_AT_MOST, newTeam, NO_TEAM, RENAME_KEYS, renameTeamLabel, TICKED } from '../../factory/teams/words'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { IconButton, PopoverAt, TextField } from '../kit'
import { isAppChord } from '../kit/appChord'
import { renameEverywhere, setTeamOf, teamOfShape, teamsNow } from './actions'
import { menuRows } from './rows'
import type { TeamMenuRow } from './rows'
import { closeTeamMenu, useTeamMenu } from './store'
import './teams.css'

/**
 * The menu "Set the team…", at the selection: a field that has the keyboard, the drawing's teams (each with its
 * colour and its count of shapes, ticked when every selected shape carries it), and last "No team". Typing
 * narrows the teams; a name no team has is offered as a new team. Arrows walk, Enter chooses, Escape closes and
 * changes nothing. The arrow Right makes the lit team's row a field with its name, as a press on the pencil at
 * the row's end does (Tab reaches it): Enter writes the new name on every shape and zone that carried the old
 * one. A field that is full says the bound of a name at the menu's foot: a person who typed past it sees why the
 * name ends there. While it is open the menu owns the keyboard (`ownKeys`).
 */
export function TeamMenu() {
  const at = useTeamMenu((s) => s.menu)
  const ids = useUI((s) => s.selection.nodeIds)
  const open = at !== null && ids.length > 0
  // A menu for a selection that is gone is closed in the store too: the next one opens as new.
  useEffect(() => {
    if (at && !open) closeTeamMenu()
  }, [at, open])
  return (
    <PopoverAt position={open ? at : null} onClose={closeTeamMenu} label={MENU_LABEL} className="team-menu">
      {({ close }) => <TeamMenuBody ids={ids} close={close} />}
    </PopoverAt>
  )
}

/**
 * The open menu owns the keyboard, as the kit's `Menu` does (src/ui/kit/Menu.tsx): a key pressed in it never
 * reaches the app's own keys, wherever the focus stands (the field, a pencil, a rename), and a chord of the
 * app's is not left to the browser either. Escape and Tab stay the panel's: it closes, and it keeps the focus in.
 */
function ownKeys(event: KeyboardEvent<HTMLElement>): void {
  if (event.key === 'Escape' || event.key === 'Tab') return
  event.stopPropagation()
  if (isAppChord(event.nativeEvent)) event.preventDefault()
}

/** A press on the menu's own ground (a gap, the line of its keys) leaves the keyboard where it is, inside `ownKeys`. */
function keepFocus(event: MouseEvent<HTMLElement>): void {
  if (!(event.target as Element).closest('input, button')) event.preventDefault()
}

const rowName = (row: TeamMenuRow): string => (row.kind === 'team' ? row.team.name : row.kind === 'new' ? newTeam(row.name) : NO_TEAM)

function TeamMenuBody({ ids, close }: { ids: readonly ID[]; close: () => void }) {
  // Read with the document: a rename changes the rows while the menu stays open.
  useDoc((s) => s.doc)
  const [typed, setTyped] = useState('')
  const [lit, setLit] = useState(0)
  const [renaming, setRenaming] = useState<Team | null>(null)
  const [renamed, setRenamed] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const id = useId()

  const own = ids.map((shape) => {
    const team = teamOfShape(shape)
    return team?.from === 'own' ? team.key : null
  })
  const rows = menuRows(teamsNow().list, own, typed)
  const at = Math.min(lit, rows.length - 1)
  const full = (renaming ? renamed : typed).length >= TEAM_NAME_MOST

  const choose = (row: TeamMenuRow) => {
    setTeamOf(ids, row.kind === 'team' ? row.team.name : row.kind === 'new' ? row.name : null)
    close()
  }
  const toField = () => field.current?.focus()
  const rename = (team: Team) => {
    setRenaming(team)
    setRenamed(team.name)
  }

  const onFieldKey = (event: KeyboardEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (rows.length > 0) setLit((at + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (rows.length > 0) choose(rows[at])
    } else if (event.key === 'ArrowRight' && input.selectionStart === input.value.length) {
      const row = rows[at]
      if (row?.kind !== 'team') return
      event.preventDefault()
      rename(row.team)
    }
  }

  return (
    <div className="team-menu__body" onKeyDown={ownKeys} onMouseDown={keepFocus}>
      <TextField
        ref={field}
        data-autofocus=""
        role="combobox"
        aria-expanded
        aria-controls={`${id}-list`}
        aria-activedescendant={rows.length > 0 ? `${id}-${at}` : undefined}
        aria-label={MENU_LABEL}
        placeholder={FIELD_HINT}
        maxLength={TEAM_NAME_MOST}
        value={typed}
        onChange={(value) => {
          setTyped(value)
          setLit(0)
        }}
        onKeyDown={onFieldKey}
      />
      <div id={`${id}-list`} role="listbox" aria-label={MENU_LABEL} className="team-menu__rows">
        {rows.map((row, index) =>
          row.kind === 'team' && renaming?.key === row.team.key ? (
            <RenameField
              key={`rename:${row.team.key}`}
              team={row.team}
              name={renamed}
              onName={setRenamed}
              done={() => {
                setRenaming(null)
                toField()
              }}
            />
          ) : (
            <div
              key={row.kind === 'team' ? `team:${row.team.key}` : row.kind}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === at}
              data-active={index === at ? '' : undefined}
              className="k-menu__item team-menu__row"
              onPointerMove={() => setLit(index)}
              onClick={() => choose(row)}
            >
              {row.kind === 'team' && <span className="team-swatch" style={{ background: row.team.color }} aria-hidden="true" />}
              <span className="k-menu__label">{rowName(row)}</span>
              {row.kind === 'team' && row.ticked && <Check className="team-menu__tick" size={14} aria-label={TICKED} />}
              {row.kind === 'team' && <span className="team-menu__count">{row.team.count}</span>}
              {row.kind === 'team' && (
                <IconButton
                  className="team-menu__pencil"
                  size="sm"
                  icon={<Pencil />}
                  label={renameTeamLabel(row.team.name)}
                  tabIndex={index === at ? 0 : -1}
                  onClick={(event) => {
                    event.stopPropagation()
                    rename(row.team)
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowLeft') toField()
                  }}
                />
              )}
            </div>
          ),
        )}
      </div>
      <p className="team-menu__keys" aria-live="polite">
        {full ? NAME_AT_MOST : renaming ? RENAME_KEYS : MENU_KEYS}
      </p>
    </div>
  )
}

/** A team's row as a field: Enter writes the new name everywhere, Escape gives the row back as it was. */
function RenameField({ team, name, onName, done }: { team: Team; name: string; onName: (name: string) => void; done: () => void }) {
  return (
    <TextField
      autoFocus
      aria-label={renameTeamLabel(team.name)}
      maxLength={TEAM_NAME_MOST}
      value={name}
      onChange={onName}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return
        // Escape here leaves the rename, not the menu.
        event.preventDefault()
        event.stopPropagation()
        if (event.key === 'Enter') renameEverywhere(team, name)
        done()
      }}
    />
  )
}
