import { Search } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { currentDoc, onlySelectedNode } from '../../commands/context'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import '../connectTo/connectTo.css'
import { Button, Dialog, isImeKey, Kbd, TextField } from '../kit'
import type { TypedAhead } from '../kit'
import { stepIndex } from '../rail/library'
import { pickRowId } from '../rail/pick'
import type { PickSection } from '../rail/pick'
import { PickList } from '../rail/PickList'
import { shapeName } from '../wrap/words'
import './putCopy.css'
import { putAt, putCopyHere, shapeAt } from './putCopyHere'
import type { InsideNow } from './putCopyHere'
import { ENTER_PUTS, KEEP_INSIDE, NO_LIST, NO_OTHER_DIAGRAM, noneCalled, putTitle, READING_LIST, readingOne, REPLACE_INSIDE, replaceQuestion, replaceTitle, rowDetail, SEARCH_DIAGRAMS } from './putCopySaid'
import { diagramsFound, diagramsToCopy } from './workspaceToCopy'
import type { DiagramToCopy } from './workspaceToCopy'

const nothing = (): void => {}
const close = (): void => useUI.getState().openDialog(null)

/**
 * The window that puts a copy of a diagram of the workspace inside the shape in hand: a search field that keeps the
 * keyboard, over the list, in the look of "Connect this shape to…". Where the shape has a diagram that holds
 * something, the window asks before it gives way, and "Keep it" has the focus. Nothing is written before that.
 */
export default function PutCopyBody({ typedAhead }: { typedAhead?: TypedAhead }) {
  const doc = useDoc((s) => s.doc)
  // The shape that was in hand when the window opened: for another one, close and select that.
  const [at] = useState(() => {
    const shape = onlySelectedNode()
    return shape && putAt(currentDoc(), shape)
  })
  const shape = at ? shapeAt(doc, at) : undefined
  const listId = useId()
  const [all, setAll] = useState<DiagramToCopy[] | null | 'reading'>('reading')
  const [query, setQuery] = useState(typedAhead?.text ?? '')
  const [chosen, setChosen] = useState<{ id: string; byKeys: boolean } | null>(null)
  const [busy, setBusy] = useState<DiagramToCopy | null>(null)
  const [asks, setAsks] = useState<{ from: DiagramToCopy; holds: InsideNow } | null>(null)
  const [says, setSays] = useState('')
  /** False once the window is closed: what a slow answer brings then is dropped. */
  const open = useRef(true)

  useEffect(() => {
    open.current = true
    void diagramsToCopy().then((rows) => open.current && setAll(rows))
    return () => {
      open.current = false
    }
  }, [])

  const rows = useMemo(() => (Array.isArray(all) ? diagramsFound(all, query) : []), [all, query])
  const free = rows.filter((row) => !row.unreadable).length
  const chosenAt = chosen ? rows.findIndex(({ id }) => id === chosen.id) : -1
  const theirs = chosenAt >= 0 && chosenAt < free
  const active = theirs ? chosenAt : free > 0 ? 0 : -1
  const sections = useMemo<PickSection[]>(() => [{ rows: rows.map((row, index) => ({ index, entry: { id: row.id, name: row.name, hint: rowDetail(row), kind: 'roundedBox', disabled: row.unreadable } })) }], [rows])

  const gone = !shape
  useEffect(() => {
    if (gone) close()
  }, [gone])

  const put = async (from: DiagramToCopy, agreed: InsideNow | null): Promise<void> => {
    if (!at || busy || from.unreadable) return
    setBusy(from)
    setSays('')
    const answer = await putCopyHere(at, from, agreed, () => open.current)
    if (!open.current) return
    setBusy(null)
    if (answer.did === 'put') return close()
    setAsks(answer.did === 'holds' ? { from, holds: answer } : null)
    if (answer.did === 'nothing') setSays(answer.says)
  }
  const pressEnter = (): void => {
    if (active >= 0) void put(rows[active], null)
  }

  // An Enter typed while this window was on its way is pressed once the list is there.
  const enterWaits = useRef(typedAhead?.enter ?? false)
  useEffect(() => {
    if (!enterWaits.current || all === 'reading') return
    enterWaits.current = false
    pressEnter()
  })

  if (!shape) return null
  const name = shapeName(shape)

  if (asks) {
    const { from, holds } = asks
    return (
      <Dialog
        key="asks"
        open
        onClose={close}
        title={<span className="connect-to__title">{replaceTitle(name)}</span>}
        width={480}
        footer={
          <>
            <Button data-autofocus="" onClick={close}>
              {KEEP_INSIDE}
            </Button>
            <Button variant="danger" disabled={busy !== null} onClick={() => void put(from, holds)}>
              {REPLACE_INSIDE}
            </Button>
          </>
        }
      >
        <p className="put-copy__asks">{replaceQuestion(holds.name, holds.shapes, holds.others, from.name)}</p>
      </Dialog>
    )
  }

  const byKeys = (index: number): void => {
    if (index >= 0 && index < free) setChosen({ id: rows[index].id, byKeys: true })
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    // A key that an input method takes to compose a word (Enter picks its candidate) is not ours.
    if (isImeKey(e.nativeEvent) || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'ArrowDown') byKeys(stepIndex(free, active, 1))
    else if (e.key === 'ArrowUp') byKeys(stepIndex(free, active, -1))
    // With Shift, Home and End select what was typed, as in any field.
    else if (e.key === 'Home' && !e.shiftKey) byKeys(0)
    else if (e.key === 'End' && !e.shiftKey) byKeys(free - 1)
    // A held Enter is the press that asked for the window, still down: it answers nothing.
    else if (e.key === 'Enter') {
      if (!e.repeat) pressEnter()
    } else return
    e.preventDefault()
  }
  const none = all === 'reading' ? READING_LIST : all === null ? NO_LIST : all.length === 0 ? NO_OTHER_DIAGRAM : noneCalled(query)

  return (
    <Dialog
      key="list"
      open
      onClose={close}
      title={<span className="connect-to__title">{putTitle(name)}</span>}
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
            {ENTER_PUTS}
          </span>
          <span>
            <Kbd chord="Escape" />
            Close
          </span>
        </div>
      }
    >
      <div className="connect-to put-copy">
        <TextField
          icon={<Search />}
          value={query}
          onChange={(text) => {
            setQuery(text)
            setChosen(null)
            setSays('')
          }}
          onKeyDown={onKeyDown}
          placeholder={SEARCH_DIAGRAMS}
          role="combobox"
          aria-label={SEARCH_DIAGRAMS}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? pickRowId(listId, active) : undefined}
          autoComplete="off"
          spellCheck={false}
          data-autofocus=""
        />
        {/* Always on the page, so that what it comes to say is read out: empty, it takes no room. */}
        <p className="connect-to__says" role="status">
          {busy ? readingOne(busy.name) : says}
        </p>
        {rows.length > 0 ? (
          // A press on the list leaves the keyboard in the search field: the next key typed still narrows the list.
          <div className="connect-to__list" onMouseDown={(e) => e.preventDefault()}>
            <PickList
              id={listId}
              aria-label={SEARCH_DIAGRAMS}
              sections={sections}
              active={active}
              keyboard={theirs && chosen ? chosen.byKeys : true}
              onHover={(index) => {
                if (index < free) setChosen({ id: rows[index].id, byKeys: false })
              }}
              onPress={nothing}
              onCarry={nothing}
              onPick={({ id }) => {
                const row = rows.find((one) => one.id === id)
                if (row) void put(row, null)
              }}
            />
          </div>
        ) : (
          <p className="connect-to__none" role="status">
            {none}
          </p>
        )}
      </div>
    </Dialog>
  )
}
