import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { summarize } from '../../api/outline'
import { boundedTo } from '../../extend/packs/sentence'
import { openFromText } from '../../persistence'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { inNewTab } from '../docTabs/openTabs'
import { Dialog, Kbd } from '../kit'
import { askFactoryFolderDrawn, askFactoryFolders, FOLDERS_SHOWN } from './factoryFoldersAsked'
import type { FactoryFolderRow, FactoryFoldersListed, FactoryFoldersRefused } from './factoryFoldersAsked'
import { drawingSaid, drawnFromSaid, filesSaid, LOOKING, NO_LIST, NOT_DRAWN, notOpenedSaid, WHAT_A_FOLDER_IS, whereSaid, WINDOW_TITLE } from './factoryFolderWords'
import '../recentAll/recentAll.css'
import './factoryFolders.css'

/** Closes this window where it is still the one in front: a window that was opened since stays open. */
const close = (): void => {
  if (useUI.getState().dialog === 'factoryFolders') useUI.getState().openDialog(null)
}

/**
 * The window of "Open a factory folder": the factory folders of the workspace as the server lists them at this
 * opening, a row a folder with its name and how many files it holds; under the rows what the server says of the
 * list and where a folder goes; where the server refuses the list, its sentence in place of the rows. The first row is in hand; the arrows, Home and End walk the rows; Enter or a
 * press draws the row's folder as a file that a person opens is drawn: in a new tab, or in the tab in front
 * where that one is blank or every tab is taken. A folder that the server
 * does not draw leaves the window open with the server's sentence. An answer that comes once the window was
 * closed is handed on to nobody. Every word of a folder is a text and no more.
 * The foot names the keys that do something: with no row, Escape alone.
 */
export default function FactoryFoldersBody() {
  // Undefined while the list is on its way; null where none came; the server's sentence where it refused.
  const [answered, setAnswered] = useState<FactoryFoldersListed | FactoryFoldersRefused | null | undefined>(undefined)
  const listed = answered != null && 'folders' in answered ? answered : null
  // Why there is no list, once that is known: the server's sentence where it refused, the page's own where no answer came.
  const noList = answered === undefined || listed !== null ? null : answered !== null && 'refused' in answered ? answered.refused : NO_LIST
  const [current, setCurrent] = useState(0)
  const [drawing, setDrawing] = useState<string | null>(null)
  const [refused, setRefused] = useState<string | null>(null)
  // One folder is asked for at a time: a second press while the first is on its way asks nothing.
  const asking = useRef(false)
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  // False once the window was taken away: what a server answers after that is shown and drawn nowhere.
  const shown = useRef(true)

  useEffect(() => {
    shown.current = true
    void askFactoryFolders().then((answer) => {
      if (shown.current) setAnswered(answer)
    })
    return () => {
      shown.current = false
    }
  }, [])
  useEffect(() => buttons.current[current]?.focus(), [current, answered])

  const open = async (row: FactoryFolderRow): Promise<void> => {
    if (asking.current) return
    asking.current = true
    setRefused(null)
    setDrawing(row.name)
    const answer = await askFactoryFolderDrawn(row.name)
    if (!shown.current) return
    asking.current = false
    setDrawing(null)
    if (answer === null) return setRefused(NOT_DRAWN)
    if ('refused' in answer) return setRefused(answer.refused)
    try {
      await inNewTab(() => openFromText(answer.file))
    } catch (error) {
      return setRefused(notOpenedSaid(row.name, error instanceof Error ? error.message : String(error)))
    }
    close()
    // The drawing is on the stage by now: what it holds is counted there, not taken from the answer.
    const { shapes, connectors } = summarize(useDoc.getState().doc)
    useUI.getState().toast(boundedTo([drawnFromSaid(row.name, { shapes, lines: connectors }), ...answer.said].join(' '), FOLDERS_SHOWN.saying), 'success')
  }

  const rows = listed?.folders ?? []
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const last = rows.length - 1
    const to = e.key === 'ArrowDown' ? Math.min(current + 1, last) : e.key === 'ArrowUp' ? Math.max(current - 1, 0) : e.key === 'Home' ? 0 : e.key === 'End' ? last : null
    if (to === null) return
    e.preventDefault()
    setCurrent(to)
  }

  return (
    <Dialog
      open
      onClose={close}
      title={WINDOW_TITLE}
      description={WHAT_A_FOLDER_IS}
      width={520}
      footer={
        <div className="recent-all__keys">
          {rows.length > 0 && (
            <>
              <span>
                <Kbd chord="ArrowUp" />
                <Kbd chord="ArrowDown" />
                Choose
              </span>
              <span>
                <Kbd chord="Enter" />
                Open
              </span>
            </>
          )}
          <span>
            <Kbd chord="Escape" />
            Close
          </span>
        </div>
      }
    >
      {answered === undefined && <p className="factory-folders__said">{LOOKING}</p>}
      {noList !== null && (
        <p className="factory-folders__refused" role="alert">
          {noList}
        </p>
      )}
      {rows.length > 0 && (
        <div className="recent-all" role="listbox" aria-label={WINDOW_TITLE} data-factory-folders="" onKeyDown={onKeyDown}>
          {rows.map((row, at) => (
            <button
              key={row.name}
              ref={(el) => {
                buttons.current[at] = el
              }}
              type="button"
              role="option"
              aria-selected={at === current}
              tabIndex={at === current ? 0 : -1}
              data-autofocus={at === current ? '' : undefined}
              className="recent-all__row"
              onClick={() => void open(row)}
              onFocus={() => setCurrent(at)}
            >
              <span className="recent-all__name">{row.name}</span>
              <span className="recent-all__detail">{filesSaid(row.files)}</span>
            </button>
          ))}
        </div>
      )}
      {listed?.said.map((sentence) => (
        <p key={sentence} className="factory-folders__said">
          {sentence}
        </p>
      ))}
      {listed !== null && rows.length > 0 && <p className="factory-folders__said">{whereSaid(listed.path)}</p>}
      {drawing !== null && (
        <p className="factory-folders__said" role="status">
          {drawingSaid(drawing)}
        </p>
      )}
      {refused !== null && (
        <p className="factory-folders__refused" role="alert">
          {refused}
        </p>
      )}
    </Dialog>
  )
}
