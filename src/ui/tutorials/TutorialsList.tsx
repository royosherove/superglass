import { Check } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from 'react'
import { useUI } from '../../store/uiStore'
import { goToTutorial, hearNewTab, runsWhere, tutorialAddress } from '../../tutorials/address'
import { CLIPS_SWITCH, showClips, useClipsShown } from '../../tutorials/clipsShown'
import { listedDoors, listOrder } from '../../tutorials/doors'
import type { Door } from '../../tutorials/doors'
import { readProgress } from '../../tutorials/progress'
import type { Progress } from '../../tutorials/progress'
import { useViewsWithTab } from '../factory/views'
import { Dialog, Switch } from '../kit'
import { listAskedAt, takeListAt } from './commands'
import './tutorials.css'

/**
 * The list of tutorials: a row a tutorial, in the order of the table. Every row is a real link to the tutorial's
 * practice session: Enter and a click on it are the browser's own, so a tab beside the person's is never
 * refused. In a tab that holds nothing of a person's the link opens in this tab; in a practice session the
 * tutorial starts here, without a load.
 */

/** The row the highlight starts on: the one asked for, else the one left last, else the first that is not finished. */
function startsOn(rows: readonly Door[], progress: Progress, asked: { id?: string; view?: string } | null): string | undefined {
  if (asked?.id && rows.some((row) => row.id === asked.id)) return asked.id
  const ofView = asked?.view ? rows.find((row) => row.view === asked.view) : undefined
  if (ofView) return ofView.id
  if (progress.last !== null && progress.left[progress.last] !== undefined && rows.some((row) => row.id === progress.last)) return progress.last
  return (rows.find((row) => !progress.done.includes(row.id)) ?? rows[0])?.id
}

export default function TutorialsList() {
  const open = useUI((s) => s.dialog === 'tutorials')
  // A view that comes onto the strip brings its tutorials with it.
  useViewsWithTab()
  if (!open) return null
  return <OpenList />
}

function OpenList() {
  // The open view's tutorials come first, and say so: the view a person is looking at is what they ask about.
  const ui = useUI.getState()
  const view = ui.appMode === 'factory' ? ui.factoryView : null
  const rows = listOrder(listedDoors(), view)
  const progress = readProgress()
  const where = runsWhere()
  const clips = useClipsShown()
  // Read, not taken, as the list is drawn (it may be drawn twice as it opens); forgotten when the list closes.
  const first = startsOn(rows, progress, listAskedAt())
  useEffect(() => () => void takeListAt(), [])
  const list = useRef<HTMLUListElement>(null)
  // The keyboard is put on a row as the list opens, and the dialog moves nothing for it: where the window is too
  // low for every row, the list is moved until that row is in sight.
  useEffect(() => {
    list.current?.querySelector('[data-autofocus]')?.scrollIntoView({ block: 'nearest' })
  }, [])
  const close = (): void => useUI.getState().openDialog(null)

  const onClick = (event: ReactMouseEvent<HTMLAnchorElement>, door: Door): void => {
    // A press that asks the browser for a tab or a window of its own is the browser's.
    const own = event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
    if (where === 'newTab' || own) {
      hearNewTab(door.id, door.title)
      close()
      return
    }
    event.preventDefault()
    close()
    goToTutorial(door.id)
  }

  // The arrows move between the rows; Tab does too, and Enter is the link's own.
  const onKeyDown = (event: ReactKeyboardEvent<HTMLUListElement>): void => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const links = [...event.currentTarget.querySelectorAll<HTMLAnchorElement>('a[href]')]
    const at = links.findIndex((link) => link === document.activeElement)
    const next = links[Math.max(0, Math.min(links.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))]
    if (!next) return
    event.preventDefault()
    next.focus()
  }

  return (
    <Dialog
      open
      onClose={close}
      title="Tutorials"
      description="Each tutorial runs on a practice drawing. Your own drawing is not touched."
      // Wide enough for every tutorial's line of what a person will have done to stand on one line: eleven rows are in sight in a window 720 px high.
      width={720}
      // In the dialog's foot, which does not scroll: the switch is in view however long the list is.
      footer={<Switch checked={clips} onChange={showClips} label={CLIPS_SWITCH} />}
    >
      <ul ref={list} className="tutorial-list" data-testid="tutorial-list" onKeyDown={onKeyDown}>
        {rows.map((door) => {
          const finished = progress.done.includes(door.id)
          const left = progress.left[door.id]
          const marks = [view !== null && door.view === view ? 'This view' : '', left !== undefined ? `Left at ${Math.min(left, door.tasks)} of ${door.tasks}` : '']
          return (
            <li key={door.id}>
              <a
                className="tutorial-list__row"
                href={tutorialAddress(door.id)}
                target={where === 'newTab' ? '_blank' : undefined}
                rel="noopener"
                data-tutorial={door.id}
                data-autofocus={door.id === first ? '' : undefined}
                onClick={(event) => onClick(event, door)}
              >
                <span aria-hidden="true">{finished && <Check className="tutorial-list__tick" />}</span>
                <span className="tutorial-list__title">
                  {door.title}
                  {finished && <span className="tutorial-card__polite">, finished</span>}
                </span>
                <span className="tutorial-list__left">{marks.filter((mark) => mark !== '').join(' · ')}</span>
                <span className="tutorial-list__about">{door.about}</span>
              </a>
            </li>
          )
        })}
      </ul>
    </Dialog>
  )
}
