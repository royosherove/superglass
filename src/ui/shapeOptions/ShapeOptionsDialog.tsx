import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { FocusEvent as ReactFocusEvent, KeyboardEvent as ReactKeyboardEvent } from 'react'
import { getCommand, liveChord, runCommand } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useLeaveAsking } from '../deliver/leaveAsking'
import { factUnkept, NO_NEW_FACT, useNewFact } from '../factory/build/panel/newFacts'
import { PART } from '../inspector/partNames'
import { usePressBeside } from './pressBeside'
import { Button, cx, Dialog, TabPanel, Tabs } from '../kit'
import { isImeKey } from '../kit/chord'
import { DONE } from '../settings/words'
import { useAbout } from './about'
import { doorIn, useComeBack, useDoorsOut } from './doors'
import { UNDO, useKeysInside } from './keys'
import { fieldInHand, fieldName, keepFieldInHand, leaveByEsc, refusedField, refusedInHand } from './leave'
import type { TextBox } from './leave'
import { sideFor, stageLeft, stripOf, subjectOnScreen } from './place'
import type { Side } from './place'
import { useRefusedHeld } from './refusedHeld'
import { doorLeftBy, isSubject, OPTIONS, rememberTab, subjectOf, tabAtOpening } from './store'
import type { Subject } from './store'
import { tabOf } from './tabs'
import type { TabId } from './tabs'
import { CLOSE_WITHOUT, GO_BACK, NOT_ADDED, notKept, TABS_LABEL } from './words'
import './shapeOptions.css'

/** The custom property of the sheet that says where the stage begins, for a dialog that stands at its left edge. */
const STAGE_LEFT = '--shape-options-stage-left'

/** The sheet's class of a dialog that stands there. */
const AT_LEFT = 'shape-options--left'

/** The row of a fact that is being typed, as "About it" draws it (src/ui/factory/build/panel/AboutSection.tsx). */
const NEW_FACT_ROW = '.bf-addfact'

/** What a dialog opened over no selection is about: nothing, and it draws nothing. */
const NO_SHAPES: Subject = { of: 'shapes', ids: [] }

const close = (): void => useUI.getState().openDialog(null)
const surfaceOf = (root: HTMLElement | null): HTMLElement | null => root?.closest<HTMLElement>('[role="dialog"]') ?? null

/** Puts the keyboard in a control without scrolling to it; a name is selected whole, so that typing replaces it. */
function hand(el: HTMLElement | null | undefined): void {
  if (!el) return
  el.focus({ preventScroll: true })
  if (el instanceof HTMLTextAreaElement) el.select()
}

/** The foot's "Undo": the command with its chord, greyed while there is nothing to take back. */
function UndoButton() {
  const can = useDoc((s) => s.past.length > 0)
  const undo = getCommand(UNDO)
  // Greyed and not switched off: a button that is switched off under the hand drops the keyboard to the page.
  return (
    <Button shortcut={liveChord(UNDO)} aria-disabled={!can || undefined} onClick={() => void runCommand(UNDO)} data-shape-options="undo">
      {undo?.title}
    </Button>
  )
}

/**
 * The dialog while it stands, for the shapes, or the one connector, that were selected when it opened. It draws
 * the list of what they have (src/ui/inspector/shapeParts.tsx, connectorParts.tsx) a second time: the name over
 * the tabs, the other parts on tabs (./about.tsx, ./tabs.ts), every part through its list's one way of mounting
 * it and nothing else, so no field is written here. A choice holds at once, as in the right bar: there is no "Save".
 */
function OpenOptions() {
  const [subject] = useState<Subject>(() => subjectOf(useUI.getState().selection) ?? NO_SHAPES)
  const { ids } = subject
  const still = useUI((s) => isSubject(s.selection, subject))
  const { whole, title, description, head, named, tabs } = useAbout(subject)
  const [asked, setAsked] = useState<TabId | null>(null)
  const [opened] = useState(() => tabAtOpening(tabs.map((tab) => tab.id)))
  const wanted = asked ?? opened
  const tab = tabs.some((each) => each.id === wanted) ? wanted : tabs[0]?.id
  const [side, setSide] = useState<Side>('right')
  const root = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLElement | null>(null)
  const tabsId = useId()
  const asks = useRef<HTMLSpanElement>(null)
  const [, setNewFact] = useNewFact(ids)
  const [refused, setRefused] = useState<TextBox | null>(null)
  // What would go is known only at the moment of leaving: a field says that it refuses its words once it is left.
  const { asked: asking, leave: askOnce, answered } = useLeaveAsking(true, close)
  const refusal = asking && refused?.isConnected ? refused : null
  const question = !asking ? null : refusal ? notKept(fieldName(refusal)) : factUnkept(ids) ? NOT_ADDED : null

  // At opening: the keyboard in the name, its text selected (on the tab shown where what the options are about
  // has no name to type: a band of a Sankey; or on the door the options were left by), and the side.
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    surface.current = surfaceOf(el)
    const door = doorLeftBy()
    const tabShown = (): HTMLElement | null => el.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    hand(door ? (doorIn(el, door) ?? tabShown()) : (el.querySelector<HTMLElement>(`[data-part~="${named}"] textarea`) ?? tabShown()))
    const dialog = surface.current
    if (dialog) {
      // Where it would stand at the stage's left edge is measured and not worked out: the sheet lays it there for
      // this moment, before anything is painted.
      const was = dialog.classList.contains(AT_LEFT)
      document.documentElement.style.setProperty(STAGE_LEFT, `${stageLeft() ?? 0}px`)
      dialog.classList.remove(AT_LEFT)
      const atRight = stripOf(dialog)
      dialog.classList.add(AT_LEFT)
      const atLeft = stripOf(dialog)
      dialog.classList.toggle(AT_LEFT, was)
      if (sideFor(subjectOnScreen(subject), atRight, atLeft) === 'left') setSide('left')
      else document.documentElement.style.removeProperty(STAGE_LEFT)
    }
    return () => void document.documentElement.style.removeProperty(STAGE_LEFT)
  }, [subject, named])

  // It is about the selection: another selection, or a shape that is gone, closes it. What is typed is kept first.
  useEffect(() => {
    if (still && whole) return
    if (whole && surface.current) fieldInHand(surface.current)?.blur()
    close()
  }, [still, whole])

  useEffect(() => {
    if (tab) rememberTab(tab)
  }, [tab])

  // The question is handed to the keyboard, at its first answer, once the press that asked has ended (a press
  // beside the dialog takes the keyboard to the page).
  useEffect(() => {
    // (Not out of a field that refuses its words while they are typed: the keyboard stays with them.)
    if (!question || (surface.current && refusedInHand(surface.current))) return
    const soon = setTimeout(() => hand(asks.current?.querySelector('button')))
    return () => clearTimeout(soon)
  }, [question])

  useDoorsOut(subject, tab, root)
  const takeTypedAtEsc = useKeysInside(surface)

  /** Closes, unless words would go that no leaving keeps (a fact not added, words their field refuses): then it asks, once. */
  const askOrClose = (): void => {
    const field = surface.current && refusedField(surface.current)
    setRefused(field)
    if (field || factUnkept(ids)) askOnce()
    else close()
  }

  /** THE ONE WAY OUT: Esc, the "x", "Done", a press beside, Enter in the name. */
  const leave = (): void => {
    const within = surface.current
    const typed = takeTypedAtEsc()
    if (within && typed) return leaveByEsc(within, typed, askOrClose)
    if (within) keepFieldInHand(within)
    askOrClose()
  }

  usePressBeside(surface, leave, question !== null)
  useRefusedHeld(surface, root)

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey || e.repeat || isImeKey(e.nativeEvent)) return
    if (e.target instanceof HTMLTextAreaElement && e.target.closest(`[data-part~="${named}"]`)) leave()
  }

  /**
   * The field the question is about was left for another row and went with the words it refused, as it does in
   * the right bar: nothing is left to go back to, and the question goes with it.
   */
  const onBlur = (e: ReactFocusEvent<HTMLElement>): void => {
    const left = e.target
    if (left !== refusal) return
    // After the field has drawn what its blur decided.
    queueMicrotask(() => {
      if (!left.isConnected) answered()
    })
  }

  const show = (next: TabId): void => {
    setAsked(next)
    answered()
  }

  /** "Go back to it": the keyboard in the field that refuses its words; for a fact, the tab of its row and the keyboard in the row. */
  const goBack = (): void => {
    answered()
    if (refusal) return hand(refusal)
    const home = tabOf(PART.about)
    if (home) setAsked(home)
    // After the tab is drawn.
    setTimeout(() => {
      hand(root.current?.querySelector<HTMLElement>(`[data-part~="${PART.about}"] ${NEW_FACT_ROW} input`))
    })
  }

  const closeWithout = (): void => {
    // The refused words go with their field; a fact typed as well is asked about in its turn.
    if (refusal && factUnkept(ids)) return setRefused(null)
    setNewFact(NO_NEW_FACT)
    close()
  }

  if (!whole || !tab) return null
  return (
    <Dialog
      open
      onClose={leave}
      title={title}
      description={description}
      width="var(--shape-options-w)"
      className={cx('shape-options', side === 'left' && AT_LEFT)}
      footer={
        <>
          <span ref={asks} className="shape-options__asks" role="alert" data-shape-options="asks">
            {question && (
              <>
                {question}
                <span className="shape-options__answers">
                  <Button size="sm" variant="primary" onClick={goBack} data-shape-options="go-back">
                    {GO_BACK}
                  </Button>
                  <Button size="sm" onClick={closeWithout} data-shape-options="close-without">
                    {CLOSE_WITHOUT}
                  </Button>
                </span>
              </>
            )}
          </span>
          <UndoButton />
          <Button variant={question ? 'default' : 'primary'} onClick={leave} data-shape-options="done">
            {DONE}
          </Button>
        </>
      }
    >
      <div ref={root} className="shape-options__all insp-parts" data-testid="shape-options" onKeyDown={onKeyDown} onBlur={onBlur}>
        <div className="shape-options__head">{head}</div>
        <Tabs id={tabsId} value={tab} tabs={tabs.map(({ id, title }) => ({ value: id, label: title }))} onChange={show} aria-label={TABS_LABEL} />
        {tabs.map(({ id, parts }) => (
          <TabPanel key={id} tabs={tabsId} value={id} hidden={id !== tab} className="shape-options__panel">
            {id === tab &&
              parts.map(({ id: part, heading, body }) => (
                <Fragment key={part}>
                  {heading && <h3 className="shape-options__heading">{heading}</h3>}
                  {body}
                </Fragment>
              ))}
          </TabPanel>
        ))}
      </div>
    </Dialog>
  )
}

/**
 * "Options…": ONE DIALOG FOR EVERYTHING THE SELECTED SHAPES, OR ONE CONNECTOR, HAVE, in the app's one place
 * for a dialog and mounted only while it is open. Always there to hear a door's window close: the options then
 * stand again (./doors.ts).
 */
export function ShapeOptionsDialog() {
  const open = useUI((s) => s.dialog === OPTIONS)
  useComeBack()
  return open ? <OpenOptions /> : null
}
