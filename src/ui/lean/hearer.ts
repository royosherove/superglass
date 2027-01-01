import { create } from 'zustand'
import { takenBackHearers } from '../../commands/context'
import { shortcutLabel } from '../../commands/registry'
import { messageLeft, saysAnew } from '../../persistence/replace'
import { useRemote } from '../../remote/status'
import { historyStep, useDoc } from '../../store/docStore'
import { leanInUse } from '../../store/shellChoice'
import { toastsRunningOut, useUI } from '../../store/uiStore'
import type { Toast } from '../../store/uiStore'
import { layDoors, lineSpeaks, onVoiceChange, placeLineHasFailed, popupsLogStands, takeHeardEarly } from '../chrome/leanStands'
import { wasPushedOut } from '../chrome/toastTiming'
import { anotherDrawing, crossedToLine, handedOver, heard, historyMoved, laterIsOver, laterStandsFor, NOTHING_SAID, stopsForGood, takenBack, turnEnded, wasRead } from './lineSays'
import type { Deeds, Said } from './lineSays'
import { inSimpleWords } from './simpleWords'

/*
 * THE HEARER of the simple UI's (UI-v2's) place line: it hears every message of the app and tells the line's
 * model (./lineSays.ts), which says what stands at the line's right and what "Said earlier" keeps. Every
 * message ends in the store's one deed (`useUI.toast`): no caller of it changes. Started once, as the folder's
 * file loads, and living to the page's end, whichever interface is in use: what the classic UI says after a
 * switch back is a row of "Said earlier" at the next switch. In the classic UI it forgets nothing in the store
 * and tells nothing (the model asks for neither while no line speaks).
 *
 * It compares the two lists the store hands it, never a copy of its own, and it hears an id once and tells a
 * going once: where a listener speaks inside a change of the store, every listener after it is told twice of
 * what was said, first the newest list beside the one before it, then the newest list again beside the list
 * from before the change (the store numbers its messages upwards, so the highest id heard tells).
 */

/** The undo's command, whose key a sentence names where it has a step to take back (src/commands/defs/edit.ts). */
const UNDO = 'edit.undo'

/** The line's small store: the model's state, whether the list "Said earlier" stands open, up to which hearing the line's regions were told, and whether the cell of the saying that stands cuts its words. */
export const useSaid = create<{ said: Said; open: boolean; delivered: number; cut: boolean }>()(() => ({ said: NOTHING_SAID, open: false, delivered: 0, cut: false }))

/** The count of turns: moved on by a microtask after each turn that heard something or changed the drawing. */
let turn = 0
let turnOpen = false
/** The history's steps as they stood when the last turn ended. */
let pastNoted: unknown = null
/** The ids the hearer is forgetting in the store itself: no taking back by the app. */
const forgetting = new Set<number>()
/** True while the hearer says again an error that goes with the person (rule 12): no new saying. */
let resaying = false
/** The highest id heard so far, and the ids whose going the model was told of, the last few. */
let lastHeard = 0
const goneTold = new Set<number>()
/**
 * The workspace diagram the page's address names, until it has taken the stage. A page of a workspace starts on
 * the drawing this browser kept, and the workspace's own takes its place a moment later: that is the page
 * beginning, not a person going to another drawing, so what the app has said by then stays where it stands.
 */
let beginsOn: string | null = null

/** Whether the drawing that comes to the front at this instant is the one the page begins on. Answered yes once: the page begins once. */
function pageBeginsOnIt(): boolean {
  const { documentId, state } = useRemote.getState()
  if (beginsOn === null || documentId !== beginsOn || state !== 'loading') return false
  beginsOn = null
  return true
}

function act([said, deeds]: [Said, Deeds]): void {
  useSaid.setState({ said })
  for (const id of deeds.forget) {
    if (!useUI.getState().toasts.some((toast) => toast.id === id)) continue
    forgetting.add(id)
    useUI.getState().dismissToast(id)
    forgetting.delete(id)
  }
  // Persistence is told that a message left by whoever shows it: in the classic UI the pop-ups do.
  if (leanInUse()) for (const words of deeds.left) messageLeft(words)
  for (const { message, tone, ...more } of deeds.say) {
    resaying = true
    try {
      useUI.getState().toast(message, tone, more)
    } finally {
      resaying = false
    }
  }
}

const now = (): Said => useSaid.getState().said

/** The turn that runs now. When it has ended the history's steps are noted, and what was said in it and does not stand never stood in sight. */
function turnNow(): number {
  if (!turnOpen) {
    turnOpen = true
    queueMicrotask(() => {
      turnOpen = false
      turn += 1
      pastNoted = useDoc.getState().past
      const said = turnEnded(now())
      if (said !== now()) useSaid.setState({ said })
    })
  }
  return turn
}

function hear(toast: Toast, at: number, speaks: boolean, logged: boolean): void {
  if (toast.id <= lastHeard) return
  lastHeard = toast.id
  const past = useDoc.getState().past
  act(heard(now(), { id: toast.id, asSaid: toast.message, shown: inSimpleWords(toast.message), tone: toast.tone, at, speaks, turn: turnNow(), stepped: past !== pastNoted, past, undoKey: shortcutLabel(UNDO), saysAnew, logged, own: resaying, stays: toast.stays, ...(toast.action !== undefined && { action: toast.action }) }))
}

/** The list "Said earlier" is opened, or closed: closing it tells the model that what it showed was read. */
export function showSaidEarlier(open: boolean): void {
  if (useSaid.getState().open === open) return
  useSaid.setState({ open })
  if (!open) act(wasRead(now()))
}

/** The words of the saying that stands were measured in the page: whether their cell cuts them (./LastSaid.tsx). */
export function wordsAreCut(cut: boolean): void {
  if (useSaid.getState().cut !== cut) useSaid.setState({ cut })
}

/** The line's regions were told every hearing up to this one. */
export function toldUpTo(delivered: number): void {
  useSaid.setState({ delivered })
}

/** The later saying that stands before one that lasts, and the timer of its time there. */
let later: { order: number; timer: number } | null = null

/** Gives a later saying its time, once for each hearing, where one that lasts waits for the place. */
function timeTheLater(said: Said): void {
  const time = laterStandsFor(said)
  const order = time === null ? null : said.standing!.order
  if (order === (later?.order ?? null)) return
  if (later) window.clearTimeout(later.timer)
  later = order === null ? null : { order, timer: window.setTimeout(() => act(laterIsOver(now())), time!) }
}

let started = false

/** Starts hearing, once in a page. What the first download's ear kept before the folder came is taken in first. */
export function startHearer(): void {
  if (started) return
  started = true
  pastNoted = useDoc.getState().past
  // A hearer that starts later, with the first switch to the simple UI, finds the page begun: its server answered and nothing is loading.
  const workspace = useRemote.getState()
  beginsOn = !workspace.connected || workspace.state === 'loading' ? new URLSearchParams(window.location.search).get('doc') : null
  // What the ear kept, and what the store still holds besides. The ear has what the page's start said from its
  // first word (a kept drawing that could not be opened), also where the store has let go of it by now. One that
  // no pop-ups' list was in the page to show was never in sight: its reading time begins here, as the line comes
  // into the page. Each is heard as a pop-up's; the crossing that follows brings the newest that still stands to
  // the line's right.
  const startedAt = Date.now()
  const kept = takeHeardEarly().map((early) => (early.logged ? early : { ...early, at: startedAt }))
  const stillHeld = useUI.getState().toasts.filter((toast) => !kept.some((early) => early.id === toast.id)).map((toast) => ({ ...toast, at: startedAt, logged: popupsLogStands() }))
  for (const early of [...kept, ...stillHeld].sort((a, b) => a.id - b.id)) hear(early, early.at, false, early.logged)

  timeTheLater(now())
  useSaid.subscribe(({ said }) => timeTheLater(said))

  useUI.subscribe((state, before) => {
    if (state.toasts === before.toasts) return
    const at = Date.now()
    const arrived = state.toasts.filter((toast) => !before.toasts.some((was) => was.id === toast.id))
    for (const toast of arrived) hear(toast, at, lineSpeaks(), popupsLogStands())
    const held = state.toasts.map((toast) => toast.id)
    for (const toast of before.toasts) {
      if (held.includes(toast.id) || goneTold.has(toast.id)) continue
      goneTold.add(toast.id)
      for (const oldest of goneTold) if (goneTold.size > 48) goneTold.delete(oldest)
      // Gone by its own time, to make way in a full store, or by the hearer's own forgetting: nothing of it changes.
      if (forgetting.has(toast.id) || toastsRunningOut.has(toast.id) || wasPushedOut(toast.id, held, arrived.length)) continue
      act(takenBack(now(), { id: toast.id }))
    }
  })
  takenBackHearers.add((words) => act(takenBack(now(), { words })))

  useDoc.subscribe((state, before) => {
    const inTurn = turnNow()
    if (state.doc.id !== before.doc.id && !pageBeginsOnIt()) act(anotherDrawing(now(), inTurn))
    if (state.past !== before.past) act(historyMoved(now(), state.past, historyStep()))
  })

  let spoke = lineSpeaks()
  let forGood = !leanInUse() || placeLineHasFailed()
  onVoiceChange(() => {
    const [speaks, gone] = [lineSpeaks(), !leanInUse() || placeLineHasFailed()]
    if (gone && !forGood) act(stopsForGood(now(), placeLineHasFailed(), Date.now()))
    if (speaks && !spoke) act(crossedToLine(now(), Date.now()))
    spoke = speaks
    forGood = gone
  })

  layDoors({
    handedOver: (popups) => act(handedOver(now(), popups.map((popup) => ({ id: popup.id, asSaid: popup.message, shown: inSimpleWords(popup.message), tone: popup.tone, at: popup.saidAt })))),
    pressedAway: (key) => act(wasRead(now(), key)),
  })
}
