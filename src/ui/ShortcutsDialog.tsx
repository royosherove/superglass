import { Search } from 'lucide-react'
import { useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent } from 'react'
import { filterPointerMap, filterSections, POINTER_MAP, sheetBlocks, shortcutSections } from '../commands/cheatsheet/model'
import type { SheetRow, SheetSection } from '../commands/cheatsheet/model'
import { letterOpensSays } from '../commands/defs/help'
import { digitsBehindShift, onDigitRowFound } from '../commands/digitRow'
import { allCommands, canonicalChord, chordFromEvent, getCommand, letterDoes, onCommandsChanged, singleKeysEnabled } from '../commands/registry'
import { useUI } from '../store/uiStore'
import { cx, Dialog, EmptyState, isImeKey, Kbd, TextField } from './kit'
import { SettingsDoor } from './settings/SettingsDoor'
import '../commands/cheatsheet/cheatsheet.css'

/** Sections up to this many rows are kept together in one column. */
const WHOLE_SECTION_ROWS = 16

let sections: SheetSection[] | null = null
/** The interface and the AI factory view `sections` was made for. */
let sectionsFor = ''
onCommandsChanged(() => {
  sections = null
})
onDigitRowFound(() => {
  sections = null
})

/** When the sheet may read differently: the registry changed, or a key press has shown what keyboard this is. */
function onSheetChanged(listener: () => void): () => void {
  const stops = [onCommandsChanged(listener), onDigitRowFound(listener)]
  return () => {
    for (const stop of stops) stop()
  }
}

/**
 * The sheet's sections, for the interface in use: in AI factory the Factory group leads, ending with the eight
 * chords that mean the same in every view, the open view's own commands follow under the view's name (the two
 * are drawn as a band of their own above the other groups, all of it in view as the sheet opens), and
 * Basic's data flow is left out; in Basic what runs only in AI factory is. The same array until the registry,
 * the interface or the open view changes, as a store snapshot must be. Switching the single-key shortcuts off
 * or on counts as a change (the registry tells its listeners), and the sheet is drawn again without them or
 * with them. So does a key press that shows the keyboard keeps its digits behind Shift: the line for the saved
 * views then says how they are reached there (`SheetPlace.digitsBehindShift`).
 */
function currentSections(): SheetSection[] {
  const { appMode, factoryView } = useUI.getState()
  const onShift = digitsBehindShift()
  const place = `${appMode}/${factoryView}/${onShift}`
  if (!sections || sectionsFor !== place) {
    sections = shortcutSections(allCommands(), singleKeysEnabled(), { appMode, factoryView, digitsBehindShift: onShift })
    sectionsFor = place
  }
  return sections
}

/** The command that gives the typed letters back to the shortcuts, where the simple UI has registered it. */
const LETTERS_TO_SHORTCUTS = 'view.shell.letters'

/**
 * The line beside the filter, which the key of the list of commands follows: why single keys are missing while
 * they are off; where a typed letter starts the name of a shape or finds one, what a letter does and the command that turns
 * it back, by its title as it is registered; else where every command is found.
 */
function noteSays(singleKeys: boolean): string {
  if (!singleKeys) return 'Single-key shortcuts are off, so they are left out here. “Use single-key shortcuts” in the list of commands turns them back on: '
  const does = letterDoes()
  const starts = does === 'name' ? 'A letter starts a shape’s name.' : does === 'find' ? letterOpensSays() : undefined
  const turnsBack = starts ? getCommand(LETTERS_TO_SHORTCUTS)?.title : undefined
  if (turnsBack) return `${starts} “${turnsBack}” turns the letters back into shortcuts. `
  return 'Every command, with or without a shortcut, is in the list of commands: '
}

/** The command the sheet is opened with: its keys close the sheet again from the (empty) filter field. */
const OWN_COMMAND = 'help.shortcuts'

/**
 * True for the key press that opens the sheet, as the registry reads it on this keyboard, and for a typed "?".
 * Never while single-key shortcuts are off: "?" did not open the sheet then, and is a character like any other.
 */
function opensSheet(e: globalThis.KeyboardEvent): boolean {
  if (!singleKeysEnabled()) return false
  const chord = chordFromEvent(e)
  return e.key === '?' || (getCommand(OWN_COMMAND)?.keys ?? []).some((key) => canonicalChord(key) === chord)
}

/** How far one press of an arrow key scrolls the sheet, and how much of its height a page key does. */
const LINE = 40
const PAGE = 0.9

/**
 * The shortcut cheat sheet (?): every command that has a shortcut, grouped like the menus, plus what the
 * mouse does on the stage. It is drawn from the command registry each time, so it never goes stale.
 * Typing in the filter narrows it down, by name ("align"), by key ("shift", "arrow", "]") or by what a
 * command is for ("hide").
 *
 * Keyboard: the sheet is the keyboard's own help, so it scrolls from the keyboard wherever the cursor is.
 * From the filter field ↑ / ↓ scroll a few rows, Page Up / Page Down a page, and Home / End go to the ends
 * while the field is empty (they move the caret otherwise). The list is a Tab stop of its own as well, where
 * the browser's usual scrolling keys apply. "?" in the empty field closes the sheet, as it opened it, and the
 * palette's keys switch to the palette.
 */
export function ShortcutsDialog() {
  const open = useUI((s) => s.dialog === 'shortcuts')
  const close = () => useUI.getState().openDialog(null)
  return (
    <Dialog open={open} onClose={close} title="Keyboard shortcuts" width={1080} className="cheatsheet">
      <Sheet />
    </Dialog>
  )
}

/**
 * One shortcut: what it does, and its chords as key caps. A key that another row has too is followed by a few
 * words that say when this row answers it ("with nothing selected"): the cap and its words are one box, so that
 * a row with no room for both moves them to its next line together and the words are never read of another key
 * of the row. `data-row` is the row's key in the model, for scripts.
 */
function Row({ row }: { row: SheetRow }) {
  return (
    <div className={cx('cheatsheet__row', row.when && 'cheatsheet__row--when')} data-row={row.key}>
      <span className="cheatsheet__title">{row.title}</span>
      <span className="cheatsheet__keys">
        {row.chords.map((chord) => {
          const when = row.when?.[chord]
          if (when === undefined) return <Kbd key={chord} chord={chord} />
          return (
            <span key={chord} className="cheatsheet__chord">
              <Kbd chord={chord} />
              <span className="cheatsheet__when">{when}</span>
            </span>
          )
        })}
      </span>
    </div>
  )
}

/** One group of the sheet under its heading. Rows that stand under one caption are drawn as one block. */
function Section({ section }: { section: SheetSection }) {
  return (
    <section className={cx('cheatsheet__section', section.rows.length <= WHOLE_SECTION_ROWS && 'cheatsheet__section--whole')} aria-label={section.title}>
      <h3 className="cheatsheet__heading">{section.title}</h3>
      {sheetBlocks(section.rows).map((block) =>
        block.under === undefined ? (
          block.rows.map((row) => <Row key={row.key} row={row} />)
        ) : (
          // The eight chords of the grammar: one block under its caption, kept in one column.
          <div key={`under:${block.rows[0].key}`} className="cheatsheet__block" role="group" aria-label={block.under}>
            <div className="cheatsheet__caption" aria-hidden="true">
              {block.under}
            </div>
            {block.rows.map((row) => (
              <Row key={row.key} row={row} />
            ))}
          </div>
        ),
      )}
    </section>
  )
}

function Sheet() {
  const [query, setQuery] = useState('')
  const scroller = useRef<HTMLDivElement>(null)

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const el = scroller.current
    if (!el || isImeKey(e.nativeEvent) || e.altKey || e.metaKey || e.ctrlKey) return
    const empty = query === ''
    if (empty && opensSheet(e.nativeEvent)) {
      // The key that opened the sheet closes it; it only becomes a character once something has been typed.
      useUI.getState().openDialog(null)
    } else if (e.shiftKey) {
      return
    } else if (e.key === 'ArrowDown') {
      el.scrollBy({ top: LINE })
    } else if (e.key === 'ArrowUp') {
      el.scrollBy({ top: -LINE })
    } else if (e.key === 'PageDown') {
      el.scrollBy({ top: el.clientHeight * PAGE })
    } else if (e.key === 'PageUp') {
      el.scrollBy({ top: -el.clientHeight * PAGE })
    } else if (e.key === 'Home' && empty) {
      el.scrollTo({ top: 0 })
    } else if (e.key === 'End' && empty) {
      el.scrollTo({ top: el.scrollHeight })
    } else {
      return
    }
    e.preventDefault()
  }
  const all = useSyncExternalStore(onSheetChanged, currentSections)
  const singleKeys = useSyncExternalStore(onCommandsChanged, singleKeysEnabled)
  const shown = useMemo(() => filterSections(all, query), [all, query])
  // The sections of the band lead the sheet (`SheetSection.band`); what the filter finds has none.
  const band = shown.filter((section) => section.band)
  const rest = shown.filter((section) => !section.band)
  const pointer = useMemo(() => filterPointerMap(POINTER_MAP, query), [query])
  const nothing = shown.length === 0 && pointer.length === 0

  return (
    <>
      <div className="cheatsheet__filter">
        <TextField
          className="cheatsheet__field"
          icon={<Search />}
          value={query}
          onChange={setQuery}
          onKeyDown={onKeyDown}
          placeholder="Filter by name or key"
          aria-label="Filter shortcuts"
          autoComplete="off"
          spellCheck={false}
          data-autofocus
        />
        <span className="cheatsheet__note">
          {noteSays(singleKeys)}
          <Kbd chord="Mod+K" />
        </span>
      </div>
      {/* A Tab stop, so that the keys which scroll have somewhere to work when the cursor is not in the filter. */}
      <div ref={scroller} className="cheatsheet__scroll" tabIndex={0} role="region" aria-label="Shortcuts">
        {nothing ? (
          <div className="cheatsheet__empty">
            <EmptyState
              icon={<Search />}
              title={`No shortcut matches “${query.trim()}”`}
              hint="Try an action such as align or zoom, or a key such as shift or arrow."
            />
          </div>
        ) : (
          <>
            {/* In AI factory, with nothing typed: Factory and the open view's commands in columns of their own. */}
            {band.length > 0 && (
              <div className="cheatsheet__columns cheatsheet__band">
                {band.map((section) => (
                  <Section key={section.title} section={section} />
                ))}
              </div>
            )}
            <div className="cheatsheet__columns">
              {rest.map((section) => (
                <Section key={section.title} section={section} />
              ))}
              {pointer.length > 0 && (
                <section className="cheatsheet__section" aria-label="Mouse">
                  <h3 className="cheatsheet__heading">Mouse</h3>
                  {/* Which drag pans, orbits and selects with a box is a person's own choice: one press leads to where it is set. */}
                  <SettingsDoor />
                  {pointer.map((row) => (
                    <div key={row.input} className="cheatsheet__row cheatsheet__row--pointer">
                      <span className="cheatsheet__input">{row.input}</span>
                      <span className="cheatsheet__result">{row.result}</span>
                    </div>
                  ))}
                </section>
              )}
            </div>
          </>
        )}
      </div>
    </>
  )
}
