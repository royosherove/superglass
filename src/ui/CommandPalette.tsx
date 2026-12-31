import { Check, MoveUpRight, Search, X } from 'lucide-react'
import { useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { FIND_A_COMMAND } from '../commands/defs/help'
import { layCfnTypeCommands } from '../commands/defs/insertCfn'
import { refreshThemeCommands } from '../commands/defs/themes'
import { withCfnTypes } from '../commands/palette/cfnTypeRows'
import { FIRST_VIEWPORT, HEADING_HEIGHT, layoutRows, LIST_PADDING, rowAt, scrollToReveal, visibleRange } from '../commands/palette/layout'
import { aboutRow, nextCommandIndex, paletteSearch } from '../commands/palette/model'
import { aboutDrawing, cannotBeGoneTo, enterDoes, listsThemHere, placeOf, withItems, withShapesByWords } from '../commands/palette/onDrawing'
import type { DrawingRow } from '../commands/palette/onDrawing'
import { openedToAddAShape } from '../commands/palette/openedFor'
import { withoutQuestion } from '../commands/palette/order'
import type { PaletteItem } from '../commands/palette/model'
import { chordConnects, chordConnectsSays, connectsFrom, connectsSays, enterPutsOnTheDrawing, LANDS_ON_ITS_OWN, PICK_ON_ITS_OWN_CHORD, PUT_IT_ON_THE_DRAWING, PUT_THE_CONNECTION_BACK, runRow, TAKE_THE_CONNECTION_OFF } from '../commands/palette/pickLands'
import type { Connection } from '../commands/palette/pickLands'
import { besideThePull, CHOOSE_A_SHAPE, landAtPull, SAME_SHAPE_AGAIN, searchForPull, shapesToLeadTo, TYPE_A_SHAPE } from '../commands/palette/pullLands'
import { noteRecentCommand, recentCommandIds } from '../commands/palette/recent'
import { shapeAPickJoins } from '../commands/place'
import { allCommands, onCommandsChanged, shownChord } from '../commands/registry'
import type { Command } from '../commands/registry'
import { liveChords } from '../commands/singleKeys'
import { twinChords, withTwins } from '../commands/twins'
import { andMore, countSays, nothingMatches, TYPE_ANYTHING } from '../find/words'
import { waitingPull } from '../scene/interaction/pullWaits'
import type { WaitingPull } from '../scene/interaction/pullWaits'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { connectTo } from './connectTo/commands'
import { goFromList, useRingOf } from './find/go'
import { ItemRow } from './find/ItemRow'
import { useItemsFound } from './find/useItemsFound'
import { cx, Dialog, EmptyState, IconButton, isImeKey, Kbd, TextField } from './kit'
import { AwsRowSign } from './rail/AwsRowSign'
import '../commands/palette/palette.css'

/** How many rows Page Up / Page Down move. */
const PAGE = 10

let listed: Command[] | null = null
onCommandsChanged(() => {
  listed = null
})

/**
 * The commands the palette offers: every one but the command that opens it, which inside the palette would only
 * be noise. The same array until the registry changes, as a store snapshot must be.
 */
function listedCommands(): Command[] {
  listed ??= allCommands().filter((command) => command.id !== FIND_A_COMMAND)
  return listed
}

/**
 * The command palette (⌘K or /): every action in the app, found by typing a few letters of its name,
 * of what it is for, or of the shape or colour it involves.
 *
 * Keyboard: ↑ / ↓ move (wrapping round), Page Up / Page Down move a page, Home / End jump to the ends,
 * Enter runs the highlighted command and closes, Esc closes.
 *
 * While one shape is selected, a shape picked here lands connected from it (../commands/palette/pickLands.ts):
 * a line under the field says so, and its × or Option+Enter takes the connection off; the button that then stands
 * in the ×'s place puts it back. On the row of a shape that is already on the drawing the line shows that key and
 * the two shapes it connects: Option+Enter draws the connector from the selected shape to that one, and Enter
 * goes to it.
 *
 * Opened by a new connector that was let go on empty space, it is the list of shapes for that connector
 * (../commands/palette/pullLands.ts): it stands beside the place, offers shapes only, the same shape again first,
 * and a pick lands its shape there, joined by the connector. Esc or a press beside it makes nothing.
 */
export function CommandPalette() {
  const open = useUI((s) => s.dialog === 'palette')
  const close = () => useUI.getState().openDialog(null)
  const pull = open ? waitingPull() : null
  return (
    <Dialog open={open} onClose={close} title={pull ? CHOOSE_A_SHAPE : 'Find a command'} width={pull ? 480 : 620} className={cx('palette', pull && 'palette--beside')}>
      {/* The dialog mounts its content afresh each time, so the palette always opens empty and at the top. */}
      <Palette pull={pull} />
    </Dialog>
  )
}

/** The title with the letters that matched the query marked. */
function highlighted(title: string, positions: readonly number[]): ReactNode {
  if (positions.length === 0) return title
  const marked = new Set(positions)
  const parts: ReactNode[] = []
  let start = 0
  for (let i = 1; i <= title.length; i++) {
    if (i < title.length && marked.has(i) === marked.has(start)) continue
    const text = title.slice(start, i)
    parts.push(marked.has(start) ? <mark key={start}>{text}</mark> : text)
    start = i
  }
  return parts
}

function Palette({ pull }: { pull: WaitingPull | null }) {
  const [query, setQuery] = useState('')
  // Follows the registry, so a command that is registered late is listed without reopening the palette.
  const commands = useSyncExternalStore(onCommandsChanged, listedCommands)
  const listId = useId()
  const list = useRef<HTMLDivElement>(null)
  const [scroll, setScroll] = useState({ top: 0, viewport: FIRST_VIEWPORT })

  // A shape theme can be added while the app runs; its command is made by the time the list is first seen. So are
  // the commands of CloudFormation's resource types, the first time: nothing asks for them before the list does.
  useLayoutEffect(() => {
    refreshThemeCommands()
    layCfnTypeCommands()
  }, [])

  // What is typed also finds what is on the drawing: the rows of its items, and who leads, are ../commands/palette/onDrawing.ts.
  // A question finds there what its rest finds, as among the commands (`withoutQuestion`: the list of commands reads it itself, once).
  const sought = withoutQuestion(query)
  // For a pulled connector the list offers shapes alone: no other command, and nothing of the drawing.
  const shapes = useMemo(() => (pull ? shapesToLeadTo(commands) : null), [pull, commands])
  // Whether this opening lists every item found in the other drawings, as their last row asks: until the typing changes.
  const [everyElsewhere, setEveryElsewhere] = useState(false)
  const found = useItemsFound(shapes ? '' : sought, everyElsewhere)
  const { rows, more } = useMemo(() => {
    if (pull && shapes) return searchForPull(pull, shapes, query, recentCommandIds())
    const own = paletteSearch(commands, query, recentCommandIds(), openedToAddAShape())
    return { rows: withShapesByWords(withCfnTypes(withItems(own.rows, found, sought, openedToAddAShape()), query), own.byWords), more: own.more }
  }, [commands, query, found, sought, pull, shapes])
  // The keys of hidden twins, to print with the commands they are twins of.
  const twins = useMemo(() => twinChords(commands), [commands])
  const layout = useMemo(() => layoutRows(rows, more > 0), [rows, more])

  // The highlight is on the row a person lit, known again by its key: a list that changes by itself (a command that
  // registers late, an item of the drawing that comes or goes) leaves it on that row. It is on the first command where
  // they lit none, where their row is gone from the list, and again when they type. The row that listed every item
  // of the other drawings hands it to the first that it added (`placeOf`).
  const [picked, setPicked] = useState<{ key: string; by: 'keys' | 'pointer' } | null>(null)
  const pickedAt = picked ? placeOf(rows, picked.key) : -1
  const active = pickedAt >= 0 ? pickedAt : nextCommandIndex(rows, -1, 1)
  const activeRow = active >= 0 ? rows[active] : undefined
  useRingOf(activeRow)
  // The line that says what a pick of the lit row, or the key on the row of a shape of the drawing, does with the
  // selected shape keeps its room for the whole opening wherever a pick could connect, so the rows stand still
  // while the highlight passes from a shape's row to a command's. What its × takes off is on again at the next
  // opening: the list is mounted afresh.
  const [mayConnect] = useState(() => shapeAPickJoins() !== null)
  const [connected, setConnected] = useState(true)
  const from = connectsFrom(activeRow)
  // The key connects only where the line is there to say so.
  const connects = mayConnect ? chordConnects(activeRow) : null
  /** The shape a pulled connector came from: every pick of its list is joined from that one. */
  const pulledFrom = pull ? useDoc.getState().doc.nodes[pull.sourceId] : undefined
  const joinsId = `${listId}-joins`
  const pick = (index: number, by: 'keys' | 'pointer') => {
    const key = rows[index]?.key
    if (key !== undefined && key !== picked?.key) setPicked({ key, by })
  }
  /** Where the pointer last was over the list (viewport y), so the highlight can follow it while scrolling. */
  const pointerY = useRef<number | null>(null)
  /** The scroll position this component set itself: the scroll event that reports it is not the user's wheel. */
  const ownScroll = useRef<number | null>(null)

  /** The list the highlight was last placed in. */
  const placedIn = useRef(rows)
  // A list with no row that the person lit starts at the top; a highlight moved with the keys is scrolled into
  // view, and so is the row a person lit when the list changes under it. A highlight that follows the pointer is
  // left alone otherwise: the row is under the pointer already, and nudging the list to show all of it would
  // fight the wheel.
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    const current = pickedAt >= 0 ? picked : null
    const listChanged = placedIn.current !== rows
    placedIn.current = rows
    if (!current || current.by === 'keys' || listChanged) {
      const target = current ? scrollToReveal(layout, rows, active, el.scrollTop, el.clientHeight) : 0
      if (Math.abs(target - el.scrollTop) > 0.5) {
        el.scrollTop = target
        ownScroll.current = el.scrollTop
      }
    }
    setScroll((s) => (s.top === el.scrollTop && s.viewport === el.clientHeight ? s : { top: el.scrollTop, viewport: el.clientHeight }))
  }, [rows, layout, active, pickedAt, picked])

  // The kit centres a dialog. The list of a pulled connector stands beside the place the connector was let go
  // at instead: where that is in the window is told to the stylesheet as the list opens (`.palette--beside`).
  useLayoutEffect(() => {
    const dialog = list.current?.closest<HTMLElement>('.k-dialog')
    if (!pull || !dialog) return
    const size = { width: dialog.offsetWidth, height: dialog.offsetHeight }
    const { left, top } = besideThePull(pull, size, { width: window.innerWidth, height: window.innerHeight })
    dialog.style.setProperty('--palette-left', `${left}px`)
    dialog.style.setProperty('--palette-top', `${top}px`)
  }, [pull])

  /**
   * Closes the palette and runs the row's command.
   *
   * Chosen with Enter, the command runs within that key press: the next key, however soon it comes, finds what
   * the command opened. Put off by a timer's turn, a name typed at once after Enter went to the stage: its first
   * letters armed a tool there, and the Enter that ended it acted on another shape.
   *
   * Chosen with a click, it runs once the click is over, a timer's turn later: by then the kit has let go of
   * what the pointer focused (ui/kit/focus.ts, rule 1) and the stage has ended its press, neither of which may
   * come after the command (it may put the keyboard on a control, or arm a shape).
   *
   * A shape the row puts in the hand lands in that same turn, right after the command (`runRow`). For a pulled
   * connector the row's shape lands where the connector was let go, joined by it (`landAtPull`).
   */
  const run = (row: PaletteItem, by: 'key' | 'click', connect = connected) => {
    if (!row.enabled) return
    // The palette is gone and focus is back where it was before the command runs: one that opens a dialog or
    // starts typing into a shape then starts from a clean slate.
    flushSync(() => useUI.getState().openDialog(null))
    // The same shape again is a row of this list alone, and no command to find among the recent ones.
    if (row.command.id !== SAME_SHAPE_AGAIN) noteRecentCommand(row.command.id)
    const start = (): void => (pull ? landAtPull(row, pull) : runRow(row, { connected: connect, byEnter: by === 'key' }))
    if (by === 'key') start()
    else window.setTimeout(start, 0)
  }

  /**
   * Option+Enter on the row of a shape of the drawing that the selected shape can be connected to. The list closes
   * first, as for a command, and the connector is drawn within the key press: the one that “Connect this shape
   * to…” draws, with its message. The selected shape stays selected. It is no command: nothing is noted as used.
   */
  const connect = ({ from, to }: Connection) => {
    flushSync(() => useUI.getState().openDialog(null))
    connectTo(from.id, to.id)
  }

  /**
   * Enter or a press on a row of the drawing. The row that lists every item of the other drawings does so in this
   * list, which stays open with the highlight where it was; any other row is gone to.
   */
  const choose = (row: DrawingRow, by: 'key' | 'click') => {
    if (!listsThemHere(row)) return goFromList(row, by)
    setEveryElsewhere(true)
    pick(rows.indexOf(row), by === 'key' ? 'keys' : 'pointer')
  }

  const move = (step: number) => {
    if (rows.length === 0) return
    let next = nextCommandIndex(rows, active, step)
    // A single step from either end wraps round to the other.
    if (next === active && Math.abs(step) === 1) {
      next = step > 0 ? nextCommandIndex(rows, -1, 1) : nextCommandIndex(rows, rows.length, -1)
    }
    if (next === active) {
      // Nothing to move to, but the highlight may have been scrolled out of sight with the wheel: show it.
      if (active >= 0) setPicked({ key: rows[active].key, by: 'keys' })
      return
    }
    pick(next, 'keys')
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // Option goes with one key here: Enter, which picks with the connection taken off, or connects to the lit shape of the drawing.
    if (isImeKey(e.nativeEvent) || e.metaKey || e.ctrlKey || (e.altKey && e.key !== 'Enter')) return
    switch (e.key) {
      case 'ArrowDown':
        move(1)
        break
      case 'ArrowUp':
        move(-1)
        break
      case 'PageDown':
        move(PAGE)
        break
      case 'PageUp':
        move(-PAGE)
        break
      case 'Home':
        // With Shift these select text in the field, as usual.
        if (e.shiftKey) return
        pick(nextCommandIndex(rows, -1, 1), 'keys')
        break
      case 'End':
        if (e.shiftKey) return
        pick(nextCommandIndex(rows, rows.length, -1), 'keys')
        break
      case 'Enter':
        if (activeRow?.type === 'command') run(activeRow, 'key', connected && !e.altKey)
        else if (e.altKey && connects) connect(connects)
        else if (activeRow?.type === 'drawing') choose(activeRow, 'key')
        break
      default:
        return
    }
    e.preventDefault()
  }

  const { start, end } = visibleRange(layout, scroll.top, scroll.viewport)
  const commandCount = rows.reduce((n, row) => n + (row.type === 'command' ? 1 : 0), 0)
  const searching = query.trim() !== ''
  const blocked = (activeRow?.type === 'command' && !activeRow.enabled) || cannotBeGoneTo(activeRow)
  const about = activeRow?.type === 'command' ? aboutRow(activeRow) : activeRow?.type === 'drawing' ? aboutDrawing(activeRow) : undefined
  const aboutId = `${listId}-about`

  return (
    <>
      <div className="palette__search">
        <TextField
          className="palette__field"
          icon={<Search />}
          value={query}
          onChange={(typed) => {
            // What the person types finds a list of its own: the highlight starts again at its first command, and
            // the other drawings' items are the first few again.
            setQuery(typed)
            setPicked(null)
            setEveryElsewhere(false)
          }}
          onKeyDown={onKeyDown}
          placeholder={pull ? TYPE_A_SHAPE : TYPE_ANYTHING}
          aria-label={pull ? CHOOSE_A_SHAPE : 'Find a command'}
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={activeRow ? `${listId}-${active}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          data-autofocus
        />
      </div>
      {pulledFrom ? (
        <div id={joinsId} className="palette__joins">
          <span className="palette__lead" aria-hidden="true">
            <MoveUpRight />
          </span>
          <span className="palette__joins-says">{connectsSays(pulledFrom)}</span>
        </div>
      ) : mayConnect && (
        <div id={joinsId} className="palette__joins">
          {from && (
            <>
              {/* The Connector tool's sign, where a row has its swatch: the sentence stands over the rows' titles. */}
              <span className="palette__lead" aria-hidden="true">
                {connected && <MoveUpRight />}
              </span>
              {/* Each of the two sentences keeps the room of the other, and the key its own while it is unseen: the button between them stands still under the pointer that pressed it. */}
              <span className="palette__joins-says" data-other={connected ? LANDS_ON_ITS_OWN : connectsSays(from)}>
                {connected ? connectsSays(from) : LANDS_ON_ITS_OWN}
              </span>
              {/* One button: the × takes the connection off, and in its place the Connector tool's sign puts it back. */}
              <IconButton
                icon={connected ? <X /> : <MoveUpRight />}
                label={connected ? TAKE_THE_CONNECTION_OFF : PUT_THE_CONNECTION_BACK}
                size="sm"
                tabIndex={-1}
                // A press on it must not take the keyboard out of the search field.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setConnected(!connected)}
              />
              <Kbd chord={PICK_ON_ITS_OWN_CHORD} className={cx(!connected && 'is-unseen')} />
            </>
          )}
          {connects && (
            <>
              {/* The key first, where a row has its picture, then what it does on this row: there is nothing to take off. */}
              <Kbd chord={PICK_ON_ITS_OWN_CHORD} />
              <span className="palette__joins-says">{chordConnectsSays(connects)}</span>
            </>
          )}
        </div>
      )}
      <div
        ref={list}
        className="palette__list"
        onScroll={(e) => {
          const el = e.currentTarget
          setScroll((s) => (s.top === el.scrollTop && s.viewport === el.clientHeight ? s : { top: el.scrollTop, viewport: el.clientHeight }))
          // Scrolling with the wheel slides rows under a pointer that is standing still: the highlight goes
          // with the pointer, so Enter never runs a command that has been scrolled out of sight. (Not when
          // the list scrolled to follow the arrow keys: then the keys decide.)
          const own = ownScroll.current !== null && Math.abs(el.scrollTop - ownScroll.current) < 1
          ownScroll.current = null
          if (own || pointerY.current === null) return
          const under = rowAt(layout, el.scrollTop + pointerY.current - el.getBoundingClientRect().top)
          if (under >= 0 && rows[under].type !== 'heading') pick(under, 'pointer')
        }}
        onMouseMove={(e) => {
          pointerY.current = e.clientY
        }}
        onMouseLeave={() => {
          pointerY.current = null
        }}
        // A press in the list must not take focus (and the caret) out of the search field.
        onMouseDown={(e) => e.preventDefault()}
      >
        {rows.length === 0 ? (
          <div className="palette__empty">
            <EmptyState
              icon={<Search />}
              title={nothingMatches(query)}
              hint="Try the name of a shape, a colour or an action, such as diamond, red or align."
            />
          </div>
        ) : (
          <div id={listId} role="listbox" aria-label="Commands" className="palette__rows" style={{ height: layout.total }}>
            {rows.slice(start, end).map((row, offset) => {
              const index = start + offset
              const place = { top: layout.tops[index], height: layout.heights[index] }
              if (row.type === 'heading') {
                return (
                  <div key={row.key} role="presentation" className="palette__heading" data-heading={row.key} style={place}>
                    {row.title}
                  </div>
                )
              }
              if (row.type === 'drawing') {
                return (
                  <ItemRow
                    key={row.key}
                    id={`${listId}-${index}`}
                    row={row}
                    active={index === active}
                    describedBy={index === active && connects ? joinsId : undefined}
                    style={place}
                    onPoint={() => pick(index, 'pointer')}
                    onChoose={() => choose(row, 'click')}
                  />
                )
              }
              // The chord that works right now: with single-key shortcuts off, "V" is not one, and Next step is
              // Page Down, the key of its hidden twin. A command of a view that is not open has none here: its
              // chord is the open view's key for something else.
              const chord = row.otherView ? undefined : shownChord(liveChords(withTwins(row.command, twins)))
              return (
                <div
                  key={row.key}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  aria-disabled={!row.enabled || undefined}
                  // What the pick will do with the selected shape is heard first, then what the line under the list adds.
                  aria-describedby={(index === active && [(pulledFrom || from) && joinsId, about !== row.hint && aboutId].filter(Boolean).join(' ')) || undefined}
                  data-command={row.command.id}
                  className={cx('palette__row', index === active && 'is-active', !row.enabled && 'is-disabled')}
                  style={place}
                  onMouseMove={() => pick(index, 'pointer')}
                  onClick={() => run(row, 'click')}
                >
                  <span className="palette__lead" aria-hidden="true">
                    {row.swatch ? (
                      <AwsRowSign commandId={row.command.id} colour={row.swatch} />
                    ) : (
                      row.checked && <Check />
                    )}
                  </span>
                  <span className="palette__title">{highlighted(row.command.title, row.positions)}</span>
                  {/* Whose a shape is that is not the app's: beside the title, where no other word of the row can push it out. */}
                  {row.whose && <span className="palette__whose">{row.whose}</span>}
                  {/* The word that found a row whose title does not show why it came: read with the row, by eye and by ear. */}
                  {row.also && <span className="palette__also">also: {row.also}</span>}
                  {/*
                    The explanation and the group's name share what the title leaves. The explanation comes first:
                    where the two do not fit side by side the group's name gives way, whole (see palette.css).
                  */}
                  <span className="palette__rest">
                    {row.hint ? (
                      // The row has room for a few words; the pointer gets the rest, and the keyboard the line below.
                      <span className="palette__hint" title={row.hint}>
                        {row.hint}
                      </span>
                    ) : (
                      <span className="palette__spacer" />
                    )}
                    {row.showGroup && <span className="palette__group">{row.groupName}</span>}
                  </span>
                  <span className="palette__keys">{chord && <Kbd chord={chord} />}</span>
                </div>
              )
            })}
            {/* Where the list holds the best of what was found and not all of it, its end says so. */}
            {more > 0 && (
              <div role="presentation" className="palette__more" style={{ bottom: LIST_PADDING, height: HEADING_HEIGHT }}>
                {andMore(more)}
              </div>
            )}
          </div>
        )}
      </div>
      {/*
        What the highlighted command does, in full: beside its title the sentence is cut to the room the row has.
        A greyed row shows what it is waiting for in that place, so here both stand, what the command does and
        then what it waits for (`aboutRow`). Where the line says what the row says it is for the eye only: a
        screen reader is given the row, the active descendant. Where it says more, the row is described by it.
        The line is always there, so the keys below it stay put while the highlight moves.
      */}
      {rows.length > 0 && (
        <div id={aboutId} className="palette__about" aria-hidden="true">
          {about}
        </div>
      )}
      <div className="palette__foot">
        <span className="palette__legend">
          <Kbd chord="ArrowUp" />
          <Kbd chord="ArrowDown" />
          Move
        </span>
        <span className="palette__legend">
          <Kbd chord="Enter" />
          {blocked ? 'Not available right now' : activeRow?.type === 'drawing' ? enterDoes(activeRow) : pull ? 'Add it here' : enterPutsOnTheDrawing(activeRow) ? PUT_IT_ON_THE_DRAWING : 'Run'}
        </span>
        <span className="palette__legend">
          <Kbd chord="Escape" />
          Close
        </span>
        <span className="palette__count" aria-live="polite">
          {/* A count of commands would be untrue of a list of shapes: for a pulled connector only what a search finds is counted. */}
          {pull && !searching ? null : countSays(commandCount, found.total, searching, found.elsewhere)}
        </span>
      </div>
    </>
  )
}
