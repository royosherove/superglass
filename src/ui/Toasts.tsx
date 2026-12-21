import { CircleCheck, TriangleAlert, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { takenBackHearers } from '../commands/context'
import { registerCommands } from '../commands/registry'
import { useRun } from '../factory/runStore'
import { messageLeft, saysAnew } from '../persistence/replace'
import { bridge, stageOnPage, worldToScreen } from '../scene/bridge'
import type { StageOnPage } from '../scene/bridge'
import { shownNameBox } from '../scene/breakpoints/nameOf'
import { CAPTION_LINES, captionForAudience, captionHeight, captionIsBare, captionMetrics, selectionBarRead, stageBars, textBoxesOf } from '../scene/factory/stageText'
import { bearerNow } from '../scene/hereMarker/bearing'
import { bandAtFoot } from '../scene/stage/fitNow'
import { freeNow } from '../scene/stage/freeNow'
import { useDoc } from '../store/docStore'
import { toastsRunningOut, useUI } from '../store/uiStore'
import type { Toast } from '../store/uiStore'
import { onBarPlacedAnew } from './chrome/barPlaced'
import { handOver, lineSpeaks, openSaidEarlier, pressedAway, useLineSpeaks } from './chrome/leanStands'
import { OfferedCommand } from './chrome/OfferedCommand'
import { StageStatus } from './chrome/StageStatus'
import { ToastCopy } from './chrome/ToastCopy'
import { broughtBack, capped, dueAt, forgotten, leftToRead, letGo, noStoreTimes, noteStoreChange, sameMessage, takeIn } from './chrome/toastList'
import type { ShownToast } from './chrome/toastList'
import { downIntoBand, liftClearWhereFree } from './chrome/toastPlace'
import type { WindowBox } from './chrome/toastPlace'
import { pointIsOnMessage } from './chrome/toastPointer'
import { GRACE_MS } from './chrome/toastTiming'
import { screenBounds, selectionWorldPoints } from './inspector/anchor'
import { useHearsPointer } from './linked/restingPointer'
import './chrome/chrome.css'

/** How long a dismissed toast stays mounted so it can fade out (matches `chrome-toast-out` in chrome.css). */
const EXIT_MS = 160
/**
 * How many past messages are kept to be read again ("Show recent messages"): one more than fit on screen at
 * once, so an error that four later messages took the place of is still among them (it is the last to make way).
 */
const RECALL = 5

/** Whether the messages are being held on screen: the pointer rests on them, or one of them has the keyboard. */
interface Hold {
  hovered: boolean
  /** The pointer rests on a message, which cannot hear it: a message lets the pointer through to what lies under it. */
  rested: boolean
  focused: boolean
  /** When the pointer or the keyboard last let go of them (milliseconds since 1970). */
  releasedAt: number
}

const NOT_HELD: Hold = { hovered: false, rested: false, focused: false, releasedAt: 0 }

/**
 * When the store raised each message and when it let go of it, noted as the store changes: the list on screen
 * hears of a change only after the app is drawn again, which on a busy page is too late to tell a message whose
 * time was up from one the app took back (`toastList.ts`).
 */
const storeTimes = noStoreTimes()
/** The ids of the messages said while the place line of the simple UI speaks (./chrome/leanStands.ts), noted at the instant of the change: the line says them, and no pop-up is drawn. The last few, as the times above. */
const theLines = new Set<number>()
useUI.subscribe((state, before) => {
  if (state.toasts !== before.toasts) noteStoreChange(storeTimes, before.toasts, state.toasts, Date.now(), toastsRunningOut)
  if (state.toasts !== before.toasts && lineSpeaks()) for (const toast of state.toasts) if (!before.toasts.includes(toast)) theLines.add(toast.id)
  for (const oldest of theLines) if (theLines.size > 48) theLines.delete(oldest)
})

/** The last few messages, newest last and each of them once, so one that was missed can be read again. */
const recent: Toast[] = []
/** Keys for messages brought back: below zero, so they never meet an id the store hands out. */
let recalledKey = 0

/**
 * Keeps a message to be read again. Said again, it moves to the end instead of being kept twice, and one that
 * says anew what an earlier one said is kept in its place.
 */
function remember(toast: Toast): void {
  const before = recent.findIndex((kept) => sameMessage(kept, toast) || saysAnew(toast.message, kept.message))
  if (before >= 0) recent.splice(before, 1)
  recent.push(toast)
  recent.splice(0, Math.max(0, recent.length - RECALL))
}

/**
 * The toasts to draw. The store raises a message and lets go of it after a fixed few seconds; what is on
 * screen follows its own clock (`toastTiming.ts`): long enough to read, an error until it is dismissed, and
 * nothing goes while the pointer rests on the messages or one of them has the keyboard. How the list follows
 * the store's is in `toastList.ts`.
 */
function useShownToasts(toasts: Toast[], held: boolean, releasedAt: number, showUI: boolean, presenting: boolean, lineSpeaksNow: boolean) {
  const [shown, setShown] = useState<ShownToast[]>([])
  /** The highest id seen so far: the store numbers messages upwards. */
  const lastId = useRef(0)
  /** When each message on screen was first drawn (milliseconds since 1970), by its key. */
  const drawnAt = useRef(new Map<number, number>())

  // New in the store: comes on screen (or keeps the same message up). Gone from the store early: it goes now.
  // The message that says how to bring a hidden interface back is told by what it says (`toastList.ts`), so
  // whatever else is raised as the interface is hidden keeps its own time. The keys of presenting are told by
  // what they say too: theirs is three seconds from when they are drawn (the specification, 2.8).
  useEffect(() => {
    const now = Date.now()
    const fresh = toasts.filter((t) => t.id > lastId.current)
    for (const toast of fresh) {
      lastId.current = Math.max(lastId.current, toast.id)
      remember(toast)
    }
    // Asked of the store: the command that hides the interface raises its message in the same tick, and so
    // does the one that starts presenting.
    const ui = useUI.getState()
    // One that says anew what a message on screen said takes its place: that one goes as the new one comes.
    // What was said while the place line spoke is the line's, and so is everything while it speaks: no pop-up of it is drawn.
    const mine = lineSpeaks() ? [] : fresh.filter((toast) => !theLines.has(toast.id))
    const saidAnew = (list: ShownToast[]) => list.filter((s) => mine.some((toast) => saysAnew(toast.message, s.toast.message)))
    setShown((list) => takeIn(letGo(list, new Set(saidAnew(list).map((s) => s.toast.id))), toasts, mine, now, !ui.showUI, storeTimes, ui.presenting))
  }, [toasts])

  // The moment the place line speaks, what stands here and is not leaving is handed over to it, and nothing is
  // left on the screen. The list itself is emptied: letting go would have the store forget the messages, which
  // the line's hearer would read as the app taking them back. (Adjusted while rendering, as for presenting below.)
  const [handed, setHanded] = useState<ShownToast[]>([])
  if (lineSpeaksNow && shown.length > 0) {
    setHanded(shown.filter((s) => !s.leaving))
    setShown([])
  }
  useEffect(() => {
    if (handed.length > 0) handOver(handed.map((s) => ({ ...s.toast, saidAt: s.saidAt, waits: s.until === null })))
  }, [handed])

  // The next one due goes when its time is up, unless the messages are being held. Letting go of them gives
  // the ones whose time ran out meanwhile a moment more.
  useEffect(() => {
    // This runs once the list has been drawn: for a message that is new in it, that is when it came on
    // screen, which is what its reading time counts from.
    const drawn = drawnAt.current
    const now = Date.now()
    for (const s of shown) if (!drawn.has(s.toast.id)) drawn.set(s.toast.id, now)
    for (const key of [...drawn.keys()]) if (!shown.some((s) => s.toast.id === key)) drawn.delete(key)
    // Held, nothing goes, but for the keys of presenting: they have their three seconds whatever rests on them.
    // The stage is to be bare after those (2.8), and a pointer that pressed "Present" on the top bar rests
    // exactly where they are drawn.
    const mayGo = (s: ShownToast): boolean => !s.leaving && (!held || s.whilePresenting === true)
    const soonest = releasedAt + GRACE_MS
    const dueOf = (s: ShownToast, store: readonly Toast[]): number => dueAt(s, store, soonest, showUI, drawn.get(s.toast.id), presenting)
    // What is due goes, judged of the list as it stands when the page lets go, not as this drawing saw it: a
    // message said again in the same turn stands for the new one in the store by then, and stays up.
    const letDueGo = (store: readonly Toast[], at: number): void =>
      setShown((list) => letGo(list, new Set(list.filter((s) => mayGo(s) && dueOf(s, store) <= at).map((s) => s.toast.id))))
    // What is due already goes now, not a task later: the message about the hidden interface the moment the
    // interface is back, the keys of presenting the moment presenting is over. The frame that brings the
    // interface back is a slow one on a busy page, and a timer would wait behind it with the message still up.
    if (shown.some((s) => mayGo(s) && dueOf(s, toasts) <= now)) {
      letDueGo(toasts, now)
      return
    }
    const due = shown.filter(mayGo).map((s) => dueOf(s, toasts)).filter((at) => at !== Infinity)
    if (due.length === 0) return
    const timer = window.setTimeout(() => letDueGo(useUI.getState().toasts, Date.now()), Math.max(0, Math.min(...due) - Date.now()))
    return () => window.clearTimeout(timer)
  }, [shown, toasts, held, releasedAt, showUI, presenting])

  // Presenting starts on a stage that is to be bare (2.8): what was being said goes now, but for what waits to
  // be dismissed. The keys are said after this, and whatever is said while someone presents keeps its own time.
  // (Adjusted while rendering, which React allows for a component's own state.)
  const [wasPresenting, setWasPresenting] = useState(presenting)
  if (presenting !== wasPresenting) {
    setWasPresenting(presenting)
    if (presenting) setShown((list) => letGo(list, new Set(list.filter((s) => s.until !== null && !s.whilePresenting).map((s) => s.toast.id))))
  }

  // What has left the screen is no longer "still up" to the store either, so said again it comes back as new;
  // nor to the one who says more in its place for as long as it is up (`messageLeft`).
  useEffect(() => {
    for (const id of forgotten(shown, useUI.getState().toasts)) useUI.getState().dismissToast(id)
    for (const s of shown) if (s.leaving) messageLeft(s.toast.message)
  }, [shown])

  // The app takes a message back by its words (`untoast`): one the store let go of when its time there was up
  // is still here to be read, and the store has nothing of it to take back. It goes with what it was said of.
  useEffect(() => {
    const hear = (message: string): void => setShown((list) => letGo(list, leftToRead(list, message)))
    takenBackHearers.add(hear)
    return () => void takenBackHearers.delete(hear)
  }, [])

  const anyLeaving = shown.some((s) => s.leaving)
  useEffect(() => {
    if (!anyLeaving) return
    const timer = window.setTimeout(() => setShown((list) => list.filter((s) => !s.leaving)), EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [anyLeaving, shown])

  const dismiss = useCallback((key: number) => {
    setShown((list) => letGo(list, new Set([key])))
    pressedAway(key)
  }, [])

  /** Brings the last few messages back, each to stay until it is dismissed. */
  const recall = useCallback(() => {
    const now = Date.now()
    setShown((list) => {
      const still = list.filter((s) => !s.leaving)
      const back = recent
        .filter((toast) => !still.some((s) => sameMessage(s.toast, toast)))
        .map((toast) => broughtBack(toast, --recalledKey, now))
      return back.length === 0 ? list : capped([...list, ...back])
    })
  }, [])

  return { shown, dismiss, recall }
}

/** The sheet moves the messages up by this length (chrome.css). */
const LIFT = '--chrome-toasts-lift'
/** While a message is up the page's layout is read four times a second, as the stage reads its bars. */
const LOOK_EVERY = 250
/**
 * And whenever the window says one of these: its size changed; an animation ended (a dialog arrives a touch
 * smaller than it comes to rest: the kit's `k-pop`); a fade began or ended (the presenting bar: `inSight`).
 */
const LOOK_AT = ['resize', 'animationend', 'transitionrun', 'transitionend'] as const

/**
 * The caption's room in Story, in the window: across the stage, from its foot up to where the tallest caption
 * (three lines and a title) would begin at the place the caption is drawn in. The tallest, so that a message
 * does not move when a step's words are shorter or longer. The caption's own place, and not the room the
 * camera keeps a step out of (`captionRoom`: the widest caption above every card along the foot, which with
 * the legend open is the lower half of the stage): above that one a message stands on the step. Null where
 * no caption is drawn, and on a bare stage, where the sheet puts the messages at the top.
 */
function captionRoomDrawn(): WindowBox | null {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory' || ui.factoryView !== 'story' || captionIsBare(ui)) return null
  const stage = stageOnPage()
  const drawn = textBoxesOf('caption')[0]
  if (!stage || !drawn) return null
  const tallest = captionHeight(captionMetrics(stage.height, captionForAudience(useRun.getState().caption?.size, ui.presenting)), CAPTION_LINES, true)
  const { x: left, y: top } = stage.toPage(0, drawn.y + drawn.height - tallest)
  return { left, right: left + stage.width, top, bottom: stage.toPage(0, stage.height).y }
}

/** The marker on what is selected (scene/hereMarker), in the window: a plate of the stage, which no selector of the page finds. */
function markerDrawn(): WindowBox[] {
  const stage = stageOnPage()
  return stage ? textBoxesOf('here').map((box) => boxOnPage(stage, box)) : []
}

/** A box of the stage, in the window. */
function boxOnPage(stage: StageOnPage, box: { x: number; y: number; width: number; height: number }): WindowBox {
  const { x: left, y: top } = stage.toPage(box.x, box.y)
  return { left, top, right: left + box.width, bottom: top + box.height }
}

/** The shape the marker stands on, in the window: its readable name, and its body. */
interface MarkedShape {
  name: WindowBox | null
  body: WindowBox | null
}

const NO_SHAPE: MarkedShape = { name: null, body: null }

/**
 * The shape the marker is drawn on (the message that says where a going arrived never
 * lies on the shape arrived at): its body with a name written under it, as the bar over a selection reads its
 * selection (ui/inspector/anchor.ts), and its readable name where the stage's book has one
 * (scene/breakpoints/nameOf.ts). Neither where no marker is drawn, or the marker stands on a connector.
 */
function markedShapeDrawn(): MarkedShape {
  const bearer = textBoxesOf('here').length > 0 ? bearerNow() : null
  const root = bridge.root
  const stage = stageOnPage()
  if (bearer?.kind !== 'shape' || !root || !stage) return NO_SHAPE
  const name = shownNameBox(root.scene, bearer.id)
  return { name: name && boxOnPage(stage, name), body: screenBounds(selectionWorldPoints(useDoc.getState().doc, [bearer.id], [], new Map()), worldToScreen) }
}

/**
 * Whether a thing of the page is in sight (a message keeps off a thing only while that
 * thing is in sight). It reads the element's own opacity: drawn with some, or on its way to some while a fade or
 * an arrival runs on it, so that a thing that fades in is kept off from its first frame and one that fades out
 * until its last (the presenting bar is in the page all the time presenting lasts and fades both ways:
 * ui/modes/modes.css). Not `visibility`: the room of an item a press has just made (ui/suggest/MadeRoom.tsx) is
 * in the page hidden by the sheet, and stands for a shape of the stage that is in sight.
 */
function inSight(element: Element): boolean {
  return Number.parseFloat(getComputedStyle(element).opacity) !== 0 || element.getAnimations().some((change) => change.playState === 'running')
}

/** An open dialog of the kit, the bar over a selection (ui/SelectionToolbar.tsx), the card that steps a piece of work (ui/runDebug) and the open card that says what a shape is (ui/whatIs/OpenCard.tsx), the card that comes to a resting pointer where its parts are pressed (ui/whatIs/WhatIsCard.tsx: a card that is only read stays out), the offers beside a new shape (ui/suggest/Offers.tsx) and, while someone presents, the presenting bar (ui/modes/ModeNote.tsx), the chip that counts what others changed (ui/flags/FlagCount.tsx: it comes with the message of an agent's change, at the top middle), the plate that names a phase (ui/phases/Plate.tsx), the sign of what the app hears (ui/voice) and the sign of an agent at work (ui/agentSign). */
const NEVER_UNDER = '[role="dialog"][aria-modal="true"], .seltool, .run-debug__card, .whatis-open, .whatis[data-pressable], .offers, .modes-note, .flag-count, .ph-plate, .voice-sign[data-voice-room], .agent-sign'

/**
 * What is never under a message, as it lies in the window now:
 * every open dialog, the bar over a selection, the card that steps a piece of work, the open card that says what a shape is, in Story the caption's room, and the marker on what is selected with the name of the
 * shape it stands on. `whereFree`: that shape's body, which a message lies on only where no place is clear of it.
 * A thing of the page is taken only while it is in sight (`inSight`).
 */
function takenNow(): { taken: WindowBox[]; whereFree: WindowBox[] } {
  const taken: WindowBox[] = [...document.querySelectorAll(NEVER_UNDER)].filter(inSight).map((element) => element.getBoundingClientRect())
  const room = captionRoomDrawn()
  if (room) taken.push(room)
  taken.push(...markerDrawn())
  const { name, body } = markedShapeDrawn()
  if (name) taken.push(name)
  return { taken, whereFree: body ? [body] : [] }
}

/** Whether a dialog of the app is open: the messages can come to lie over it, and stand by it alone. */
const aDialogIsOpen = (ui: { dialog: unknown }): boolean => ui.dialog !== null

/**
 * The band that the view keeps free under its drawing, over the bars at the stage's foot (`bandAtFoot`: the view
 * "Phases" while it frames the drawing itself), as it lies in the window now, with what floats on the stage as
 * the stage reads it. The bar over a selection is not among them: the messages go up over it from wherever they
 * start (`takenNow`). Null where the view keeps no band, and while a dialog is open.
 */
function bandNow(): { band: WindowBox; floats: WindowBox[] } | null {
  const stage = stageOnPage()
  const size = bridge.root?.size
  const band = stage && size && !aDialogIsOpen(useUI.getState()) ? bandAtFoot(size, freeNow(true)) : null
  if (!stage || !band) return null
  const ownBar = selectionBarRead()
  return { band: boxOnPage(stage, band), floats: stageBars().filter((box) => box !== ownBar).map((box) => boxOnPage(stage, box)) }
}

/** The messages side to side as they are drawn: the list's own box is as wide as their words on one line, and a message is not. */
function drawnAcross(list: HTMLElement): Pick<WindowBox, 'left' | 'right'> {
  const drawn = [...list.children].map((message) => message.getBoundingClientRect())
  return { left: Math.min(...drawn.map((box) => box.left)), right: Math.max(...drawn.map((box) => box.right)) }
}

/**
 * Tells the sheet how far up the messages go, by whole pixels (`toastPlace.ts`): to lie on nothing of
 * `takenNow`, from where they start, which is the sheet's place or, where the view keeps one free, the band
 * under the drawing (`bandNow`). Below zero, down: into that band, and where the sheet stands them at the top of
 * the stage (chrome.css: a bare stage in AI factory, which is where they are while someone presents, with the
 * presenting bar).
 */
function keepClear(list: HTMLElement): void {
  const lifted = Number.parseFloat(list.style.getPropertyValue(LIFT)) || 0
  const drawn = list.getBoundingClientRect()
  // Where the sheet alone puts them: the box as it is drawn, less the lift it is drawn with.
  const usual = { left: drawn.left, right: drawn.right, top: drawn.top + lifted, bottom: drawn.bottom + lifted }
  const { taken, whereFree } = takenNow()
  const foot = getComputedStyle(list).alignSelf === 'start' ? window.innerHeight : undefined
  const under = foot === undefined ? bandNow() : null
  const down = under ? downIntoBand({ ...usual, ...drawnAcross(list) }, under.band, under.floats) : 0
  const clear = liftClearWhereFree({ ...usual, top: usual.top + down, bottom: usual.bottom + down }, taken, whereFree, foot) - down
  const lift = Math.sign(clear) * Math.ceil(Math.abs(clear))
  if (lift === lifted) return
  if (lift === 0) list.style.removeProperty(LIFT)
  else list.style.setProperty(LIFT, `${lift}px`)
}

/** The picture of a message's tone: a tick for a deed done, a triangle for an error. A plain message has none and begins with its words. The place line of the simple UI draws the same two. */
export function ToneIcon({ tone }: { tone: Toast['tone'] }) {
  if (tone === 'info') return null
  const Glyph = tone === 'success' ? CircleCheck : TriangleAlert
  return <Glyph className="chrome-toast__icon" size={16} strokeWidth={1.75} aria-hidden="true" />
}

/**
 * Short messages from anywhere in the app (`useUI.toast`), stacked at the bottom centre of the stage, above
 * the floating bars and the status bar.
 *
 * A message stays long enough to be read (longer for longer text), an error stays until it is dismissed, the
 * one that says how to bring a hidden interface back stays until it is back, the keys of presenting stay three
 * seconds whatever rests on them, and nothing else goes while the pointer rests on the messages or one of them
 * has the keyboard (finding a11y-11). What was being said when presenting starts goes at that moment, but for
 * what waits to be dismissed: the stage is to be bare. The same thing said again while it
 * is on screen is not shown twice: it stays up for as long again. Pressing Enter or Esc on a message
 * dismisses it, and so does a press on the cross of one that stays. "Show recent messages" brings back the last few. Errors are read out at once
 * (`role="alert"`); the rest wait their turn. A message that stays has a button beside it that copies its words
 * (`ToastCopy`), the next stop of Tab after the message.
 *
 * A message only says something: it lets the pointer through to what lies under it, the stage or a dialog, so
 * a press meant for that is never spent on the message (chrome.css). Only the cross of
 * one that stays and the button that copies it take a press. Resting the pointer on a message holds it all
 * the same.
 *
 * Where they stand is the sheet's, but for two things. In the view "Phases", in the flat view, they stand in
 * the band that the view keeps free under its drawing, just over the bars at the stage's foot, so that no
 * shape of any phase is under them (`bandNow`); they stay at the sheet's place where that band does not hold
 * them whole or something floats in it across them. And nothing of `takenNow` is ever under a message: an open
 * dialog, the bar over a selection, in Story the caption's room, the marker with the shape it stands on, the
 * presenting bar. The messages go up clear of them (`keepClear`): above a dialog's or the bar's top edge, or to the top of
 * the window where a dialog leaves no room; above the tallest caption where the caption is drawn; and down,
 * under the presenting bar while it is in sight, where they stand at the top of the stage.
 *
 * Beside the messages sits the status region through which what happens on the stage is read out
 * (`StageStatus`): both are what the app says, and both must be there when the rest of the interface is hidden.
 */
export function Toasts() {
  // The button of a message that offers a command knows where the pointer was before it came.
  useHearsPointer()
  const toasts = useUI((s) => s.toasts)
  const showUI = useUI((s) => s.showUI)
  // Which of the two interfaces is in use: where the messages stand to a popover goes by it (chrome.css).
  const appMode = useUI((s) => s.appMode)
  // A message can come to lie over an open dialog (the examples' last row, an export's buttons).
  const overDialog = useUI(aDialogIsOpen)
  // Whether someone presents: the message with the keys of presenting goes when that is over.
  const presenting = useUI((s) => s.presenting)
  const [hold, setHold] = useState(NOT_HELD)
  const { shown, dismiss, recall } = useShownToasts(toasts, hold.hovered || hold.rested || hold.focused, hold.releasedAt, showUI, presenting, useLineSpeaks())
  const list = useRef<HTMLDivElement>(null)
  const anyShown = shown.length > 0

  // With nothing left on screen there is nothing to rest on: a pointer that was over the last message never
  // reports leaving it. (Adjusted while rendering, which React allows for a component's own state.)
  if (!anyShown && (hold.hovered || hold.rested || hold.focused)) setHold(NOT_HELD)

  // The messages let the pointer through, so they never hear it arrive or leave. The window does: there the
  // pointer resting inside a message's box holds the messages (finding a11y-11), and a press still lands on
  // what lies underneath.
  useEffect(() => {
    if (!anyShown) return
    const follow = (e: PointerEvent) => {
      // Only a pointer that can rest without pressing: a finger is gone the moment it lifts.
      if (e.pointerType !== 'mouse') return
      const on = pointIsOnMessage(list.current, e.clientX, e.clientY)
      setHold((h) => (h.rested === on ? h : on ? { ...h, rested: true } : { ...h, rested: false, releasedAt: Date.now() }))
    }
    window.addEventListener('pointermove', follow)
    return () => window.removeEventListener('pointermove', follow)
  }, [anyShown])

  // Where they stand follows the page. Looked at after every drawing of the messages, so that one that comes
  // while a dialog is open comes in its place; and four times a second while any is up, for what changes
  // without a word to this component: a dialog of another's own, a card that grows, another view, a window
  // made smaller; and at what the window says of itself and of what ends, begins to fade or has faded
  // (`LOOK_AT`). The bar over a selection follows the scene and can be placed anew several times
  // between two such looks (after a line is turned in Bottleneck it stood in three places within 0.4 s): it
  // says so each time (`barPlaced.ts`) and they look in that same pass, so that no drawing of the page has a
  // message on the bar. All of it is listened for from the commit that draws the first message, not from after
  // its paint: the bar may be placed anew before that paint.
  useLayoutEffect(() => {
    if (list.current && anyShown) keepClear(list.current)
  })
  useLayoutEffect(() => {
    const messages = list.current
    if (!messages || !anyShown) return
    const look = (): void => keepClear(messages)
    const timer = window.setInterval(look, LOOK_EVERY)
    for (const word of LOOK_AT) window.addEventListener(word, look)
    const stopHearingBar = onBarPlacedAnew(look)
    return () => {
      window.clearInterval(timer)
      for (const word of LOOK_AT) window.removeEventListener(word, look)
      stopHearingBar()
      messages.style.removeProperty(LIFT)
    }
  }, [anyShown])

  // The second command the chrome owns (after "Open the menu bar"): it is about the chrome's own messages.
  useEffect(() => {
    registerCommands([
      {
        id: 'help.messages',
        title: 'Show recent messages',
        group: 'Help',
        keywords: 'toast notification missed read again history said earlier',
        enabled: () => recent.length > 0,
        // Where the place line of the simple UI speaks, the list “Said earlier” holds them all: it opens.
        run: () => void ((lineSpeaks() && openSaidEarlier()) || recall()),
      },
    ])
  }, [recall])

  return (
    <>
      {/* Lives here and not in the status bar: this is on the page whether or not the interface is hidden. */}
      <StageStatus />
      <div
        className="chrome-toasts"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Notifications"
        data-stage-only={showUI ? undefined : ''}
        data-interface={appMode}
        // The chrome's own mark, not the kit's `data-over-dialog` (a layer opened from a dialog, lifted above it).
        data-dialog-open={overDialog ? '' : undefined}
        ref={list}
        onPointerEnter={() => setHold((h) => ({ ...h, hovered: true }))}
        onPointerLeave={() => setHold((h) => ({ ...h, hovered: false, releasedAt: Date.now() }))}
        onFocus={() => setHold((h) => ({ ...h, focused: true }))}
        onBlur={() => setHold((h) => ({ ...h, focused: false, releasedAt: Date.now() }))}
      >
        {shown.map(({ toast, leaving, until }) => {
          const message = (
            <button
              key={toast.id}
              type="button"
              className="chrome-toast"
              data-tone={toast.tone}
              data-leaving={leaving ? '' : undefined}
              data-sticky={until === null ? '' : undefined}
              title="Dismiss"
              // Dismissing a message must not pull focus out of whatever the person is typing in.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => dismiss(toast.id)}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return
                // Esc here means "this message", not the stage's "cancel what you are doing".
                e.preventDefault()
                e.stopPropagation()
                dismiss(toast.id)
              }}
            >
              <ToneIcon tone={toast.tone} />
              <span className="chrome-toast__text">{toast.message}</span>
              {/* One that waits to be dismissed shows how: its cross is what the pointer presses (chrome.css). */}
              {until === null && <X className="chrome-toast__close" size={14} strokeWidth={1.75} aria-hidden="true" />}
            </button>
          )
          // One that goes by itself and offers no command has no button: nothing of it takes a press.
          if (until !== null && toast.action === undefined) return message
          // One that offers a command has that command's button beside it; one that stays (every error does) has
          // the button that copies its words, for as long as it is up.
          return (
            <div key={toast.id} className="chrome-toast-kept" data-offers={toast.action === undefined ? undefined : ''}>
              {/* An error interrupts; everything else is read when the screen reader gets to it. */}
              {toast.tone === 'error' ? (
                <div role="alert" className="chrome-toast-alert">
                  {message}
                </div>
              ) : (
                message
              )}
              {!leaving && toast.action !== undefined && <OfferedCommand command={toast.action} tooltipSide="top" className="chrome-toast-offer" />}
              {!leaving && until === null && <ToastCopy text={toast.message} />}
            </div>
          )
        })}
      </div>
    </>
  )
}
