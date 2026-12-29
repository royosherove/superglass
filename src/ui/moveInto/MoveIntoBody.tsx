import { Search } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { ID } from '../../model/types'
import { besideOver, showBesideSoon, viewStays } from '../../scene/stage/marked'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { choiceList } from '../connectTo/choices'
import '../connectTo/connectTo.css'
import { asPhaseDraws } from '../find/drawingItems'
import { Dialog, isImeKey, Kbd, TextField } from '../kit'
import type { TypedAhead } from '../kit'
import { stepIndex } from '../rail/library'
import { pickRowId } from '../rail/pick'
import { PickList } from '../rail/PickList'
import { selectedShapes } from '../wrap/commands'
import { noMatch, shapeName } from '../wrap/words'
import { moveShapesInto } from './door'
import { targetsFor, warningFor } from './targets'
import { dialogTitle, ENTER_MOVES, SEARCH } from './words'

const nothing = (): void => {}
const close = (): void => useUI.getState().openDialog(null)

/**
 * The shape to move the selection into, found by its name: a search field that keeps the keyboard, over the
 * list of the open diagram's other shapes, in the manner and in the look of "Connect this shape to…"
 * (../connectTo: its list, its rows and its stylesheet are read from there). Each row says whether the shape
 * has a diagram inside or gets one; a shape that cannot take the selection is listed greyed and says why. Under
 * the list a line says what moving into the highlighted shape warns of, before Enter.
 * Typing narrows the list; the arrows, Home and End walk the shapes that can be chosen; Enter moves the
 * selection in and closes; a click does too. Esc closes and nothing has changed. The highlighted row's shape
 * wears the hover's ring on the stage and is brought out from under the dialog.
 */
export default function MoveIntoBody({ typedAhead }: { typedAhead?: TypedAhead }) {
  const doc = useDoc((s) => s.doc)
  // The shapes that were in hand when the dialog opened: to move others, close and select them.
  const [asked] = useState<ID[]>(selectedShapes)
  const going = useMemo(() => asked.filter((id) => !!doc.nodes[id]), [asked, doc])
  const listId = useId()
  const [query, setQuery] = useState(typedAhead?.text ?? '')
  // Read again whenever the drawing changes: a live change may add a shape, take one or lock one. Not at a key: what is typed only narrows it.
  const phase = useUI((s) => s.phaseHolds?.phase)
  const drawn = asPhaseDraws(doc)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- what the phase in hand calls a shape is read from the store
  const targets = useMemo(() => targetsFor(doc, going), [doc, going, phase])
  const list = useMemo(() => choiceList(targets, query), [targets, query])
  // The shape the person highlighted; null until they do, and again when they type: the best match has it then.
  const [chosen, setChosen] = useState<{ id: ID; byKeys: boolean } | null>(null)
  const chosenAt = chosen ? list.rows.findIndex((row) => row.id === chosen.id) : -1
  const stillTheirs = chosen !== null && chosenAt >= 0 && chosenAt < list.free
  const active = stillTheirs ? chosenAt : list.best
  const listBox = useRef<HTMLDivElement>(null)

  // The highlighted row's shape is marked on the stage for as long as the row is highlighted, and brought into view beside the dialog.
  const marked = list.rows[active]?.id ?? null
  useEffect(() => useUI.getState().setHovered({ nodeId: marked }), [marked])
  useEffect(() => () => useUI.getState().setHovered({ nodeId: null }), [])
  useEffect(() => (marked ? showBesideSoon(marked, () => listBox.current?.closest('[role="dialog"]') ?? null) : undefined), [marked])
  useEffect(() => besideOver, [])
  // What Enter on the highlighted row would cost, said before Enter: one plan, made anew when the highlight moves.
  const warning = useMemo(() => warningFor(doc, going, marked), [doc, going, marked])

  const choose = (id: ID): void => {
    if (!list.rows.some((row) => row.id === id && !row.disabled)) return
    viewStays()
    close()
    moveShapesInto(going, id)
  }
  const pressEnter = (): void => {
    const row = list.rows[active]
    if (row) choose(row.id)
  }

  // An Enter typed while this body was on its way is pressed now that the list is made, once.
  const enterWaits = useRef(typedAhead?.enter ?? false)
  useLayoutEffect(() => {
    if (!enterWaits.current) return
    enterWaits.current = false
    pressEnter()
  })

  // A live change took every shape in hand: there is nothing left to ask about.
  const gone = going.length === 0
  useEffect(() => {
    if (gone) close()
  }, [gone])
  if (gone) return null

  const byKeys = (at: number): void => {
    const row = at >= 0 && at < list.free ? list.rows[at] : undefined
    if (row) setChosen({ id: row.id, byKeys: true })
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    // A key that an input method takes to compose a word (Enter picks its candidate) is not ours.
    if (isImeKey(e.nativeEvent) || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'ArrowDown') byKeys(stepIndex(list.free, active, 1))
    else if (e.key === 'ArrowUp') byKeys(stepIndex(list.free, active, -1))
    // With Shift, Home and End select what was typed, as in any field.
    else if (e.key === 'Home' && !e.shiftKey) byKeys(0)
    else if (e.key === 'End' && !e.shiftKey) byKeys(list.free - 1)
    // A held Enter is the press that asked for the dialog, still down: it answers nothing.
    else if (e.key === 'Enter') {
      if (!e.repeat) pressEnter()
    } else return
    e.preventDefault()
  }

  return (
    <Dialog
      open
      onClose={close}
      title={<span className="connect-to__title">{dialogTitle(going.map((id) => shapeName(drawn.nodes[id])))}</span>}
      width={480}
      footer={
        <div className="connect-to__keys">
          <span>
            <Kbd chord="ArrowUp" />
            <Kbd chord="ArrowDown" />
            Choose
          </span>
          <span>
            <Kbd chord="Enter" />
            {ENTER_MOVES}
          </span>
          <span>
            <Kbd chord="Escape" />
            Close
          </span>
        </div>
      }
      className="connect-to-dialog"
    >
      <div className="connect-to" data-move-into="">
        <TextField
          icon={<Search />}
          value={query}
          onChange={(text) => {
            setQuery(text)
            setChosen(null)
          }}
          onKeyDown={onKeyDown}
          placeholder={SEARCH}
          role="combobox"
          aria-label={SEARCH}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? pickRowId(listId, active) : undefined}
          autoComplete="off"
          spellCheck={false}
          data-autofocus=""
        />
        {/* Where the very name typed is of a shape that cannot take them, its sentence says why and what to do.
            Always on the page, so that what it comes to say is read out: empty, it takes no room. */}
        <p className="connect-to__says" role="status">
          {list.taken?.barred?.row ?? null}
        </p>
        {list.rows.length > 0 ? (
          // A press on the list leaves the keyboard in the search field: the next key typed still narrows the list.
          <div ref={listBox} className="connect-to__list" onMouseDown={(e) => e.preventDefault()}>
            <PickList
              id={listId}
              aria-label={SEARCH}
              sections={list.sections}
              active={active}
              keyboard={stillTheirs ? chosen.byKeys : true}
              onHover={(at) => {
                const row = list.rows[at]
                if (row && !row.disabled) setChosen({ id: row.id, byKeys: false })
              }}
              onPress={nothing}
              onCarry={nothing}
              onPick={(entry) => choose(entry.id)}
            />
          </div>
        ) : (
          <p className="connect-to__none" role="status">
            {noMatch(query)}
          </p>
        )}
        {/* Under the list, so that no row moves when it comes: what the highlighted row's move warns of. Always
            on the page and changed only when its words change, so it is read out once when the highlight moves
            and not at every key: empty, it takes no room. */}
        <p className="connect-to__says" role="status" data-move-into-warns="">
          {warning || null}
        </p>
      </div>
    </Dialog>
  )
}
