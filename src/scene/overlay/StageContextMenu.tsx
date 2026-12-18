import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import { NEXT_SLIDE } from '../../commands/presentIds'
import { isTextInput, runCommand } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { closeCanvasColour } from '../../ui/canvas/colourPanel'
import { onBarPlacedAnew } from '../../ui/chrome/barPlaced'
import { ContextMenu } from '../../ui/kit'
import type { MenuItem } from '../../ui/kit'
import { openTagMenu } from '../../ui/layers/tagMenu'
import { bandUnderPointer, cancelActiveGesture, homeLoopUnderPointer } from '../interaction'
import { macCtrlPress } from '../stage/macPress'
import { buildContextMenu, menuLabel } from './contextMenu'
import { createLongPressTracker } from './longPress'
import { holderAnswers, isMenuCommandsKey, isOurQuestion, menuKeyWorksOn, setMenuByKey } from './menuByKey'
import { pointedAt, pointedFor, pointedNow, selectTarget, targetByKey, targetOf } from './menuTarget'
import type { MenuTarget, Point, Pointed } from './menuTarget'
import { CLICK_SLOP, createRightClickTracker } from './rightClick'
import { setRightClickAt } from './rightClickAt'
import { isOnSelectionBar, selectionBarOnPage } from './selectionBarOnPage'
import { findCanvasHost, isPressHeld } from './stageDom'

/**
 * The stage's context menu. A right-click that did not turn into a drag opens it for whatever the pointer is
 * on; a right-drag stays what it is everywhere else in the app, orbiting or panning the view. On a touch screen
 * a finger held still opens it for what is under the finger. A key opens it too (menuByKey.ts): for what is
 * selected, at its middle on the screen, or with nothing selected for the canvas, at the middle of the stage.
 * A right click on the toolbar of the selection opens the menu of the selection as well, at the pointer.
 *
 * While presenting there is no menu: the right button is the clicker's, and each of those ways in is the next
 * slide or nothing (commands/present.ts). The menu is back the moment presenting ends.
 *
 * A menu of shapes never hides their toolbar where it can help it: with the toolbar under the pointer it opens
 * upward, or just under the toolbar where upward has no room, or wholly over the toolbar where that has none
 * either (ui/kit/placement.ts: `clearOf`). A shape's menu is short enough (contextMenu.ts) for one of the three
 * to have room in any window 720 px tall or taller. Every other menu of the stage opens at the pointer,
 * downward, as a menu does.
 */

interface OpenMenu {
  /** Distinguishes one opening from the next, so a menu reopened elsewhere starts afresh. */
  serial: number
  at: Point
  items: MenuItem[]
  label: string
  /** The menu is about shapes: the toolbar of the selection is theirs, and the menu keeps off it. */
  ofShapes: boolean
}

const noToolbar = (): null => null

export function StageContextMenu({ host }: { host: RefObject<HTMLElement | null> }) {
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  /** Whether the menu is open, for the listeners below: they are set up once and cannot read `menu`. */
  const shown = useRef(false)
  const close = useCallback(() => {
    shown.current = false
    setMenu(null)
  }, [])

  useEffect(() => {
    const canvas = host.current && findCanvasHost(host.current)
    if (!canvas) return
    const tracker = createRightClickTracker(CLICK_SLOP, macCtrlPress)
    let pointedAtPress: Pointed | null = null
    let pending = 0
    let serial = 0

    // Not over a capture, and not while one diagram is being swapped for another: what the menu would be about
    // belongs to the diagram that is on its way out.
    const held = () => {
      const ui = useUI.getState()
      return ui.exporting || ui.diagramTransition !== null
    }
    const presenting = () => useUI.getState().presenting
    const show = (target: MenuTarget, at: Point) => {
      serial += 1
      shown.current = true
      // Asked on a layer's name tag, the menu is that layer's own (ui/layers/tagMenu.ts), whatever else is near.
      const ofTag = openTagMenu(at)
      const ofShapes = !ofTag && target.type === 'node'
      setMenu({ serial, at, ofShapes, ...(ofTag ?? { items: buildContextMenu(target, at), label: menuLabel(target) }) })
    }
    const open = (at: Point, pointed: Pointed) => {
      if (held()) return
      // In front of a room a right click turns the slides: no menu, and nothing is selected for one.
      if (presenting()) return void runCommand(NEXT_SLIDE)
      const target = targetOf(pointed, at, homeLoopUnderPointer, bandUnderPointer)
      selectTarget(target)
      show(target, at)
    }
    // Asked for by a key (menuByKey.ts): for the selection as it is, at its middle on the screen, or with nothing
    // selected for the canvas at the middle of the stage. One menu, whoever asks: for one press of Shift+F10 the
    // key's command and the browser's own event may both come, in either order.
    const openByKey = () => {
      if (shown.current || held() || presenting()) return
      const asked = targetByKey()
      if (!asked) return
      // One floating thing of the stage at a time. A press beside the colour panel closes it; a key has no press.
      closeCanvasColour()
      show(asked.target, asked.at)
    }
    // Asked for by a right click on the toolbar of the selection: the menu the key opens, at the pointer.
    const openOnToolbar = (at: Point) => {
      if (held() || presenting()) return
      const asked = targetByKey()
      if (asked) show(asked.target, at)
    }

    // The release of a long press comes with a click in browsers that have no long-press gesture of their own
    // (Safari on iPadOS). By then the menu is open, possibly right under the finger: that click must neither
    // run one of its entries nor reach the stage.
    let swallowing: (() => void) | null = null
    const swallowClick = () => {
      swallowing?.()
      const onClick = (e: MouseEvent) => {
        e.preventDefault()
        e.stopPropagation()
        stop()
      }
      const stop = () => {
        window.removeEventListener('click', onClick, true)
        window.removeEventListener('pointerdown', stop, true)
        swallowing = null
      }
      window.addEventListener('click', onClick, true)
      // The next press is a new story, and its click is its own.
      window.addEventListener('pointerdown', stop, true)
      swallowing = stop
    }

    const hold = createLongPressTracker((at) => {
      const pointed = pointedAt(at)
      // The press has already started something on the stage (a move waiting for the finger to travel, a
      // marquee). The menu takes its place.
      cancelActiveGesture()
      swallowClick()
      open(at, pointed)
    })
    const onHoldMove = (e: PointerEvent) => hold.move(e)
    const onHoldEnd = (e: PointerEvent) => {
      hold.up(e)
      if (!hold.holding()) unfollowHold()
    }
    function unfollowHold() {
      window.removeEventListener('pointermove', onHoldMove, true)
      window.removeEventListener('pointerup', onHoldEnd, true)
      window.removeEventListener('pointercancel', onHoldEnd, true)
    }

    const onMove = (e: PointerEvent) => tracker.move(e)
    const onUp = (e: PointerEvent) => {
      const at = tracker.up(e)
      if (tracker.pressed()) return
      unfollow()
      if (!at) return
      // What the pointer was on when the button went down: the camera, which takes the same press for its
      // drag, may have cleared the hover since.
      const pointed = pointedAtPress ?? pointedNow()
      // Windows and Linux send their own `contextmenu` event on release, right after this one.
      // Open once it has passed, so it cannot be mistaken for a press outside the new menu.
      pending = window.setTimeout(() => open(at, pointed), 0)
    }
    const onCancel = () => {
      tracker.cancel()
      unfollow()
    }
    function unfollow() {
      window.removeEventListener('pointermove', onMove, true)
      window.removeEventListener('pointerup', onUp, true)
      window.removeEventListener('pointercancel', onCancel, true)
    }

    // The press is followed on the window, in the capture phase: the camera controls capture the pointer
    // for their drag, and nothing they do should be able to hide the release from us.
    const onDown = (e: PointerEvent) => {
      unfollow()
      unfollowHold()
      if (hold.down(e)) {
        window.addEventListener('pointermove', onHoldMove, true)
        window.addEventListener('pointerup', onHoldEnd, true)
        window.addEventListener('pointercancel', onHoldEnd, true)
      }
      if (!tracker.down(e)) return
      pointedAtPress = pointedNow()
      window.addEventListener('pointermove', onMove, true)
      window.addEventListener('pointerup', onUp, true)
      window.addEventListener('pointercancel', onCancel, true)
    }

    // A pointer has answered this event already: the right button, whose release opens the menu here, or a long
    // press, which the browser reports once more in its own words.
    const answeredByAPointer = (e: MouseEvent) => e.button === 2 || tracker.owns(e.timeStamp) || hold.owns(e.timeStamp)
    const isTouchOrPen = (e: MouseEvent) => {
      const pointerType = (e as Partial<PointerEvent>).pointerType
      return pointerType === 'touch' || pointerType === 'pen'
    }

    // The browser's own event for its menu key (Shift+F10, the Menu key): no press of a pointer stands behind it.
    // It comes without the right button (Chromium's with no button at all) while no pointer is down and none has
    // just let go; a Mac's Ctrl-click and a long press come with one down or as a touch's. It is the stage's to
    // answer wherever the command's own key works; in a field or a dialog the key stays the browser's.
    const byKey = (e: MouseEvent) => !answeredByAPointer(e) && !isPressHeld() && !isTouchOrPen(e)
    const isTheMenuKeys = (e: MouseEvent) => byKey(e) && menuKeyWorksOn(e.target)

    const onContextMenu = (e: MouseEvent) => {
      // The browser's own menu never belongs on the stage.
      e.preventDefault()
      if (answeredByAPointer(e)) return
      // The key, with the keyboard inside the stage: for the selection, not for a press at the event's point.
      if (isTheMenuKeys(e)) return openByKey()
      // Asked for without the right button: Ctrl-click on a Mac, a long press where the browser reports one.
      // That press is answered now; the timer running for it must not open a second menu.
      hold.cancel()
      unfollowHold()
      const at = { x: e.clientX, y: e.clientY }
      const pointed = pointedFor(at)
      // A finger that is still down has a move or a marquee waiting for it to travel; the menu takes its place.
      if (isTouchOrPen(e)) cancelActiveGesture()
      open(at, pointed)
    }

    // The browser sends its event to whatever has the keyboard, and with the keyboard on the stage to a corner of
    // the page. It is heard on the window as the last of the page: a thing with a menu of its own (a row of a
    // list, a tool with more behind it, a menu that is open) has answered it by then, and keeps it. Left
    // unanswered it opens the stage's menu, and the browser's own never shows.
    const onMenuKey = (e: MouseEvent) => {
      if (e.defaultPrevented || isOurQuestion(e) || !isTheMenuKeys(e)) return
      e.preventDefault()
      openByKey()
    }
    // A right click on the toolbar of the selection is a press about the selection: the toolbar lies on the stage,
    // at times on a shape of its own selection, and takes the press that was meant for the stage there. Heard on
    // the window as the last of the page, as the key is: a tool with a menu of its own has answered by then, and
    // a field keeps the browser's menu for its text.
    const onToolbarMenu = (e: MouseEvent) => {
      if (e.defaultPrevented || isOurQuestion(e) || byKey(e) || isTextInput(e.target) || !isOnSelectionBar(e.target)) return
      e.preventDefault()
      openOnToolbar({ x: e.clientX, y: e.clientY })
    }
    // The command's own key, before the command hears it: what has the keyboard is asked first, as a browser asks
    // for its menu key. Where it answers, the key was its own, and neither the command nor the browser follows.
    const onCommandsKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !isMenuCommandsKey(e) || !menuKeyWorksOn(e.target)) return
      if (holderAnswers(e.target)) e.preventDefault()
    }

    // A capture must not show the menu, and the menu should not come back when the capture is over.
    // The same goes for a shape exploding into its diagram, or a diagram collapsing back into its shape.
    const unsubscribe = useUI.subscribe((state, prev) => {
      if ((state.exporting && !prev.exporting) || (state.diagramTransition && !prev.diagramTransition)) close()
    })
    // The menu is about the diagram it was opened on. Should another one arrive on the stage unannounced
    // (a change made from outside, an undo that leads back into a shape), its entries would act on the wrong one.
    const unsubscribeDoc = useDoc.subscribe((state, prev) => {
      if ((state.doc.openDiagramId ?? null) !== (prev.doc.openDiagramId ?? null)) close()
    })

    canvas.addEventListener('pointerdown', onDown, true)
    canvas.addEventListener('contextmenu', onContextMenu, true)
    window.addEventListener('contextmenu', onMenuKey)
    window.addEventListener('contextmenu', onToolbarMenu)
    window.addEventListener('keydown', onCommandsKey, true)
    setMenuByKey(openByKey)
    // A right press on a thing of the page that lies on the stage never went down on the canvas: it asks here,
    // once the scene has looked at that point (rightClickAt.ts), and gets what `onUp` gives a press of the stage's own.
    setRightClickAt((at) => open(at, pointedNow()))
    return () => {
      setMenuByKey(null)
      setRightClickAt(null)
      window.removeEventListener('contextmenu', onMenuKey)
      window.removeEventListener('contextmenu', onToolbarMenu)
      window.removeEventListener('keydown', onCommandsKey, true)
      window.clearTimeout(pending)
      unfollow()
      hold.cancel()
      unfollowHold()
      swallowing?.()
      unsubscribe()
      unsubscribeDoc()
      canvas.removeEventListener('pointerdown', onDown, true)
      canvas.removeEventListener('contextmenu', onContextMenu, true)
    }
  }, [host, close])

  // A press that selects a shape opens its menu a drawing before the toolbar is told its place for that shape:
  // the menu is drawn again, off the toolbar, in the pass that tells it.
  const toolbar = useSyncExternalStore(onBarPlacedAnew, menu?.ofShapes ? selectionBarOnPage : noToolbar)

  return (
    <ContextMenu
      key={menu?.serial ?? 0}
      items={menu?.items ?? []}
      position={menu?.at ?? null}
      onClose={close}
      label={menu?.label}
      clearOf={toolbar}
    />
  )
}
