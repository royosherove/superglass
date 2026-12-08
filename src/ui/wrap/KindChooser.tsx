import { Search } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { isImeKey, TextField } from '../kit'
import type { TypedAhead } from '../kit'
import { gridColumn, gridRowStep, stepIndex } from '../rail/library'
import type { LibraryEntry } from '../rail/library'
import { pickRowId } from '../rail/pick'
import { PickList } from '../rail/PickList'
import { recentConcepts } from '../rail/recent'
import { chooserList, choiceOf, entryOf, inSight, rowId } from './chooser'
import type { KindChoice } from './chooser'
import { noMatch } from './words'

export interface KindChooserProps {
  /** What is offered, in the order of the list. */
  entries: LibraryEntry[]
  /** The diagram's shape theme: with it a search finds AWS's services too, drawn as that theme draws them. */
  theme?: string
  /** The kind that is chosen: its row is marked. Null: none is (shapes of several sorts, a picture), and Enter chooses nothing until an arrow or a search highlights a row. */
  chosen: KindChoice | null
  /**
   * The list opens on what a shape already is: the highlight starts on the chosen kind's row in its own section
   * (not on its copy among the recently used; a service of AWS has a section of its own for it), and that
   * section heads the list, so the row is seen among its neighbours before any key.
   */
  inItsSection?: boolean
  /**
   * What was typed while the dialog's body was on its way (the kit's `TypingAhead`): the search begins with the
   * letters, and an Enter that followed them is pressed once the list is made.
   */
  typedAhead?: TypedAhead
  /**
   * A kind was chosen: by a click on its row, or by Enter in the search field, which then goes on to the name
   * (`from: 'keyboard'`).
   */
  onChoose: (choice: KindChoice, from: 'pointer' | 'keyboard') => void
  /** Tiles with pictures (a shape theme with artwork), or one kind to a line. */
  grid: boolean
  /** Names the list and the search field. */
  label: string
  /**
   * Filled by the chooser with a way to empty its search from outside the search field: it answers whether
   * there was text to empty. The dialog's Esc asks it wherever the keyboard is, and closes only on a false.
   */
  emptySearchRef?: RefObject<(() => boolean) | null>
}

/** How many tiles the dialog's list has to a row. */
const COLUMNS = 5

/** How far Page Up and Page Down move the highlight, as in the rail's library: rows of tiles, or lines of the list. */
const PAGE_ROWS = 3
const PAGE_LINES = 8

const nothing = (): void => {}

/** The framed row of the list as it stands on the page (the list marks it as the selected one); null while no row is framed. */
function framedRowOf(list: Element | null): Element | null {
  return list?.querySelector('[role="option"][aria-selected="true"]') ?? null
}

/** True where a row is in sight in the list's window, under the room the window keeps for the heading that stays at its top. */
function rowInSight(row: Element, list: Element): boolean {
  const { top, bottom } = list.getBoundingClientRect()
  const heading = Number.parseFloat(getComputedStyle(list).scrollPaddingTop) || 0
  return inSight(row.getBoundingClientRect(), { top: top + heading, bottom })
}

/** True where the list's framed row is in sight. The wheel moves the list and not the frame: the framed row may be out of sight when a key comes. */
function framedInSight(list: Element | null): boolean {
  const framed = framedRowOf(list)
  return framed !== null && list !== null && rowInSight(framed, list)
}

/**
 * The kinds a new shape can be: a search field that keeps the keyboard, over the rail's list with the rail's
 * pictures. ONE frame says what Enter takes. Typing narrows and the frame goes to the best match, the arrows
 * walk it and Page Up and Page Down take it a page further, the pointer over a row takes it there; a click
 * chooses too and leaves the keyboard where it is. Enter chooses the framed kind where it is in sight: a framed
 * row that the wheel took away is brought back by the first key, and it is the next Enter that takes it.
 */
export function KindChooser({ entries, theme, chosen, inItsSection = false, typedAhead, onChoose, grid, label, emptySearchRef }: KindChooserProps) {
  const listId = useId()
  const [query, setQuery] = useState(typedAhead?.text ?? '')
  // As they were when the dialog opened: a list that reordered itself under the pointer would be no help.
  const recent = useMemo(() => [...recentConcepts()], [])
  const list = useMemo(() => chooserList(entries, recent, query, chosen, theme, { inItsSection }), [entries, recent, query, chosen, theme, inItsSection])
  /** The framed row, the keys' and the pointer's alike; −1 while no row is framed. */
  const [active, setActive] = useState(list.best)
  /** The column a walk up or down the tiles keeps to, past rows too short to have it. */
  const column = useRef<number | null>(null)
  const armed = entryOf(entries, chosen, theme)
  /** The list's window: what of the list is on the screen. */
  const listWindow = useRef<HTMLDivElement>(null)

  const highlight = (next: number, keepColumn: number | null = null): void => {
    column.current = keepColumn
    setActive(next)
  }

  const search = (text: string): void => {
    setQuery(text)
    // With nothing typed the highlight stands on the chosen kind, so Enter alone keeps it.
    highlight(chooserList(entries, recent, text, chosen, theme, { inItsSection }).best)
  }

  // Once, before the first paint: the chosen kind's section heads the list, its first row right under its
  // heading, and the chosen row is in view. (The list itself only brings the highlighted row to its nearest
  // edge, where nothing of its section is seen.)
  const opensOn = useRef(inItsSection ? list.best : -1)
  useLayoutEffect(() => {
    const row = opensOn.current >= 0 ? document.getElementById(pickRowId(listId, opensOn.current)) : null
    row?.closest('[data-section]')?.querySelector('[role="option"]')?.scrollIntoView({ block: 'start' })
    row?.scrollIntoView({ block: 'nearest' })
  }, [listId])

  // A search lists anew: the row it frames is in view, wherever the wheel had the list.
  useLayoutEffect(() => {
    framedRowOf(listWindow.current)?.scrollIntoView({ block: 'nearest' })
  }, [query])

  /** Enter takes what is framed and in sight, and nothing else. With no match it does nothing. */
  const pressEnter = (seen: boolean): void => {
    const entry = list.rows[active]
    if (entry && seen) onChoose(choiceOf(entry), 'keyboard')
    // Nothing typed, and the chosen kind is none of the rows (a service of AWS that a search found): Enter keeps it.
    else if (!entry && query.trim() === '' && armed && chosen) onChoose(chosen, 'keyboard')
  }

  // An Enter typed while the body was on its way is pressed now that the list is made and the row its letters
  // found is framed, before anything is painted: where it chooses, the dialog is not seen at all.
  const enterWaits = useRef(typedAhead?.enter ?? false)
  useLayoutEffect(() => {
    if (!enterWaits.current) return
    // Once, at the first drawing: it waits no longer.
    enterWaits.current = false
    pressEnter(framedInSight(listWindow.current))
  })

  // After every render, so that it empties the search as it stands now.
  useEffect(() => {
    if (!emptySearchRef) return
    emptySearchRef.current = () => {
      if (query === '') return false
      search('')
      return true
    }
    return () => {
      emptySearchRef.current = null
    }
  })

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    // A key that an input method takes to compose a word (Enter picks its candidate) is not ours.
    if (isImeKey(e.nativeEvent)) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const count = list.rows.length
    const vertical = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    const paging = e.key === 'PageDown' ? 1 : e.key === 'PageUp' ? -1 : 0
    const sideways = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    const framed = framedRowOf(listWindow.current)
    const seen = framedInSight(listWindow.current)
    if (grid && count > 0 && (vertical !== 0 || paging !== 0)) {
      const keep = column.current ?? gridColumn(list.groups, COLUMNS, active)
      // A page is a few rows of tiles and stops at the ends of the list, where an arrow goes round.
      const next = vertical !== 0 ? gridRowStep(list.groups, COLUMNS, active, vertical, { column: keep }) : gridRowStep(list.groups, COLUMNS, active, paging * PAGE_ROWS, { column: keep, wrap: false })
      highlight(next, keep)
    } else if (grid && count > 0 && sideways !== 0) {
      highlight(stepIndex(count, active, sideways))
    } else if (vertical !== 0) {
      highlight(stepIndex(count, active, vertical))
    } else if (paging !== 0 && count > 0) {
      highlight(Math.max(0, Math.min(count - 1, Math.max(0, active) + paging * PAGE_LINES)))
    } else if (e.key === 'Enter') {
      // Handled here, where it is pressed: the dialog's own Enter passes over a handled key. A framed row that is
      // out of sight comes back first (below).
      pressEnter(seen)
    } else if (e.key === 'Escape' && query !== '') {
      // The first Esc empties the search; the next one closes the dialog.
      search('')
    } else {
      return
    }
    e.preventDefault()
    // Every key of the list leaves its frame in view: the row a key frames next is brought there by the list itself.
    if (!seen) framed?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <div className="wrap-kinds">
      <TextField
        icon={<Search />}
        value={query}
        onChange={search}
        onKeyDown={onKeyDown}
        placeholder="Search shapes"
        role="combobox"
        aria-label="Search shapes"
        aria-expanded="true"
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 && list.rows.length > 0 ? pickRowId(listId, active) : undefined}
        autoComplete="off"
        spellCheck={false}
        data-autofocus=""
        data-wrap-search=""
      />
      {list.rows.length > 0 ? (
        // A press on the list leaves the keyboard in the search field: the next key typed still narrows the list.
        <div ref={listWindow} className="wrap-kinds__list" onMouseDown={(e) => e.preventDefault()}>
          <PickList
            id={listId}
            aria-label={label}
            sections={list.sections}
            layout={grid ? 'grid' : 'list'}
            columns={COLUMNS}
            active={active}
            // The one frame is drawn as the keys' place is, whoever moved it last: it says what Enter takes.
            keyboard
            armedId={armed ? rowId(armed) : null}
            onHover={(at) => highlight(at)}
            onPress={nothing}
            onCarry={nothing}
            onPick={(entry) => {
              // A kind may stand twice (among the recently used and in its own section): the pressed row is the framed one.
              const at = list.rows[active] && rowId(list.rows[active]) === entry.id ? active : list.rows.findIndex((row) => rowId(row) === entry.id)
              const row = list.rows[at]
              if (!row) return
              column.current = null
              setActive(at)
              onChoose(choiceOf(row), 'pointer')
            }}
          />
        </div>
      ) : (
        <p className="wrap-kinds__none" role="status">
          {noMatch(query)}
        </p>
      )}
    </div>
  )
}
