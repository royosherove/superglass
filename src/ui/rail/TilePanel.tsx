import { Search } from 'lucide-react'
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { isImeKey, TextField } from '../kit'
import { FlyoutSurface } from './FlyoutSurface'
import { gridColumn, gridRowStep, searchLibrary, sections, stepIndex } from './library'
import type { LibraryEntry } from './library'
import { BREAK, pickRowId } from './pick'
import type { PickEntry, PickLayout } from './pick'
import { PickList } from './PickList'
import { useFlyoutPick } from './useFlyoutPick'

export interface TilePanelProps {
  /** What the flyout holds: a family's name, or "Basic shapes". Heads the list and names the search field. */
  title: string
  /** What that is, in a sentence: told to a pointer at rest on the words of the heading. A pack has one. */
  about?: string
  /** Everything it offers, in order. */
  entries: LibraryEntry[]
  /** Pictures as tiles, or one entry to a line with what it is for beside it. */
  layout: PickLayout
  /** Tiles to a row when it is a grid. */
  columns?: number
  /** Registry chord of the hotkey that arms an entry, shown on it. */
  chordOf?: (entry: LibraryEntry) => string | undefined
  /** What usually goes with an entry, said as one line under what it is for; undefined for an entry that has no such line. */
  withOf?: (entry: LibraryEntry) => string | undefined
  /** Id of the entry the place tool is armed with right now, if it is one of these. */
  armedId: string | null
  /** Id of the entry to open on when nothing here is armed: the one the button shows. */
  startId: string | null
  /**
   * Arms an entry: on a press (so it can be dragged straight onto the stage), a click or Enter. With `keep`
   * (Shift was held) it stays armed drop after drop.
   */
  onArm: (id: string, keep: boolean) => void
  /**
   * Ids of entries that are not armed but done at once (choosing a picture file): a press does nothing, and
   * a click or Enter runs `onArm` and closes.
   */
  actions?: readonly string[]
  close: () => void
}

/**
 * The inside of a rail button's flyout: one family (or the basic shapes) as picture tiles with their names.
 * The search field owns the keyboard, so typing narrows the list, the arrows walk the tiles and Enter picks;
 * the first Esc clears what was typed and the next one closes the flyout. A press on a tile arms it at once,
 * which is what lets it be dragged out and dropped on the stage.
 */
export function TilePanel({
  title,
  about,
  entries,
  layout,
  columns = 4,
  chordOf,
  withOf,
  armedId,
  startId,
  onArm,
  actions,
  close,
}: TilePanelProps) {
  // Of everything it offers, not of the rows a search leaves: the foot keeps its height whatever is typed.
  const saysWith = withOf !== undefined && entries.some((entry) => withOf(entry) !== undefined)
  const listId = useId()
  const body = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const found = useMemo(() => searchLibrary(entries, query), [entries, query])
  const shown = useMemo(() => sections(found.entries), [found])
  const rows = found.entries
  const grid = layout === 'grid'

  const toPick = (entry: LibraryEntry): PickEntry => ({
    id: entry.id,
    name: entry.name,
    hint: entry.hint,
    kind: entry.kind,
    fill: entry.fill,
    art: entry.art,
    chord: chordOf?.(entry),
  })
  const picks = shown.map((section) => ({
    title: section.group,
    about,
    rows: section.rows.map(({ entry, index }) => ({ entry: toPick(entry), index })),
  }))

  const [active, setActive] = useState(() => {
    const at = rows.findIndex((entry) => entry.id === (armedId ?? startId))
    return Math.max(0, at)
  })
  const [keyboard, setKeyboard] = useState(true)
  /** The column a walk up or down the tiles keeps to, past rows too short to have it. */
  const column = useRef<number | null>(null)
  const isAction = (id: string) => actions?.includes(id) === true
  const { onPress, pick, carry, surface } = useFlyoutPick((entry, keep) => onArm(entry.id, keep), close)

  /*
   * The flyout hangs beside its button and is placed from its size. Narrowing the list would make it shorter
   * and, near the foot of the window, move it down from under the cursor: so it keeps the height it opened with.
   */
  useLayoutEffect(() => {
    const el = body.current
    if (el) el.style.minHeight = `${el.offsetHeight}px`
  }, [])

  const highlight = (next: number, keepColumn: number | null = null) => {
    column.current = keepColumn
    setActive(next)
    setKeyboard(true)
  }

  const search = (text: string) => {
    setQuery(text)
    highlight(text.trim() === '' ? (entries.length > 0 ? 0 : -1) : searchLibrary(entries, text).best)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // A key that an input method takes to compose a word (Enter picks its candidate) is not ours.
    if (isImeKey(e.nativeEvent)) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const count = rows.length
    const vertical = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    const sideways = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (grid && count > 0 && vertical !== 0) {
      const keep = column.current ?? gridColumn(shown, columns, active)
      highlight(gridRowStep(shown, columns, active, vertical, { column: keep }), keep)
    } else if (grid && count > 0 && sideways !== 0) {
      // Left and right are the tiles on either side. (The caret in what was typed gives way: it is a word or two.)
      highlight(stepIndex(count, active, sideways))
    } else if (vertical !== 0) {
      highlight(stepIndex(count, active, vertical))
    } else if (e.key === 'Enter') {
      const entry = rows[active]
      // With Shift, what Enter arms stays armed: a key is not a press, so the stage cannot tell by itself.
      if (entry) pick(toPick(entry), e.shiftKey)
    } else if (e.key === 'Escape' && query !== '') {
      // The first Esc clears what was typed; the next one closes the flyout.
      search('')
    } else {
      return
    }
    e.preventDefault()
    e.stopPropagation()
  }

  const current = rows[active]

  return (
    <FlyoutSurface ref={body} {...surface}>
      <div className="rail-flyout__head">
        <TextField
          icon={<Search />}
          value={query}
          onChange={search}
          onKeyDown={onKeyDown}
          placeholder={`Search in ${title}`}
          role="combobox"
          aria-label={`Search in ${title}`}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 && rows.length > 0 ? pickRowId(listId, active) : undefined}
          autoComplete="off"
          spellCheck={false}
          data-autofocus=""
        />
      </div>
      {rows.length > 0 ? (
        <>
          <PickList
            id={listId}
            aria-label={title}
            className="rail-flyout__list"
            sections={picks}
            layout={layout}
            columns={columns}
            active={active}
            keyboard={keyboard}
            armedId={armedId}
            onHover={(at) => {
              column.current = null
              setActive(at)
              setKeyboard(false)
            }}
            onPress={(entry, keep) => {
              if (!isAction(entry.id)) onPress(entry, keep)
            }}
            onCarry={(entry) => {
              if (!isAction(entry.id)) carry(entry)
            }}
            onPick={pick}
          />
          {/* The air under the last row of tiles: the first thing to go when the window is short (rail.css). */}
          {grid && <div className="rail-flyout__air" aria-hidden="true" />}
        </>
      ) : (
        <div className="rail-flyout__none" role="status">
          <p>
            Nothing in {title} matches “{query.trim()}”. The library, the last button of the rail, searches
            everything.
          </p>
        </div>
      )}
      {/* A tile has room for a picture and a name: what the highlighted one is for is said here. */}
      {grid && (
        <div className="rail-flyout__foot" aria-hidden="true" data-flyout-detail="" data-with={saysWith ? '' : undefined}>
          {current ? (
            <p className="rail-about">
              <span className="rail-flyout__foot-name">{current.name}</span>
              {BREAK}
              <span className="rail-flyout__foot-hint">{current.hint}</span>
            </p>
          ) : null}
          {saysWith && <p data-help-line="with">{current && withOf(current)}</p>}
        </div>
      )}
    </FlyoutSurface>
  )
}
