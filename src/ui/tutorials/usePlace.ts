import { useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { flushSync } from 'react-dom'
import { useUI } from '../../store/uiStore'
import { cardIsPlacedBy } from '../../tutorials/cardOnPage'
import { useTutorial } from '../../tutorials/store'
import type { Box, WelcomePlace } from '../factory/welcomeOnce'
import { nothingYet, pointerRestsOn, standsFor } from './cardMemory'
import { ANY_RING, besideCard, buttonOf, drawingNow, floatsOn, heightsOf, othersOn, ringOn, ringStands, stageBetweenSizes, taskNow } from './cardPage'
import { standInWindow } from './inWindow'
import { placeCard, VIEW_CUBE_CORNER } from './place'
import { placeByRing } from './placeByRing'
import type { BesideWhat, Ringed } from './placeByRing'
import { drawingFirstSeen, drawingOnItsWay, drawingSeenAgain, drawnAtThisLook, frameIsLate, placedAnew, putOffForDrawing, putOffWhileHeld, ringOnItsWay } from './placedAnew'
import { keepSurprisesOut } from './pressKept'
import { layRow, rowKeeper } from './rowKeeper'

/**
 * Where a card of the tutorials stands on the stage, measured as the welcome card measures its place: the
 * tutorial's own card (./Card.tsx) and the offer of a first run (./Offer.tsx). The rules are pure: where it
 * stands (./placeByRing.ts and ./place.ts, and `placeWelcome` of the welcome card, asked as it is), when it is
 * first drawn and when it is placed anew (./placedAnew.ts). The page is asked for its boxes by ./cardPage.ts, the
 * card's row is kept by ./rowKeeper.ts, and what the card remembers is ./cardMemory.ts. This file says WHEN: it
 * watches the stage, the ring, the drawing and the pointer, and places the card when one of them asks for it.
 */

/** The legend and the welcome card give way to the tutorial's card, as the bar over a shape in hand does. */
const GIVES_WAY = '.seltool, .factory-welcome, [data-testid="legend"]'

/** A ring that has not moved for this long has come to rest: the card is placed by where it rests, not by its way there. */
const RING_RESTS = 120
/** What gives way to the card is given this long to give way again to a card that came back: it took the room the card left, and moves a frame or two after the card is there. */
const GIVES_WAY_AGAIN = 250
/** How often the drawing is looked at: a view that has come to rest elsewhere may have put a shape under the card. */
const DRAWING_LOOKS = 250

/**
 * The mark the card wears while its place for the task in hand is still to come: its ring or the drawing is on its
 * way, or a pointer rests on it. What reads the card where it stands for a task (the tutorials' walk) waits for the
 * mark to go.
 */
export const PLACE_OWED = 'data-place-owed'

/** Whether two places are one: the same corner and the same width. */
const samePlace = (a: WelcomePlace, b: WelcomePlace): boolean => a.left === b.left && a.top === b.top && a.width === b.width

/**
 * The tutorial's own card remembers for as long as the page lives: a change of view draws the card anew (another
 * element, this hook from its start), and a pointer that rests on it must find it where it stood all the same. So
 * must a person who comes back to the task they left (the interface was hidden, "Present" was on): ./cardMemory.ts.
 */
const OF_THE_CARD = nothingYet()

/** How a card of the tutorials finds its place: the rule that places it, and what on the stage it does not keep off. */
export interface Placing {
  place: (stage: { width: number; height: number }, others: readonly Box[], heightAt: (width: number) => number, spatial: boolean, beside: BesideWhat) => WelcomePlace
  givesWay: string
  /**
   * The card goes to stand beside the ring of the task in hand, and out from under what lies over the stage. Its
   * row (`placeCard`'s) stays its own for the stage's fit, whether it stands in it or not.
   */
  byRing?: true
}

/** The tutorial's own card: high where a place beside is free, beside what is ringed; the legend and the welcome card give way to it. */
const CARD_PLACING: Placing = { place: placeByRing, givesWay: GIVES_WAY, byRing: true }

/**
 * Where a card stands, measured as the welcome card measures its place. Null until the stage has been measured.
 * `placing` must be the same object from draw to draw.
 *
 * A CARD THAT GOES BY THE RING AND HAS COME ONTO THE PAGE IS GIVEN NO PLACE UNTIL WHAT IT IS PLACED BY HAS COME
 * (./placedAnew.ts: the ring it goes to next shown or given up, the stage's size come or given up): the sheet does
 * not draw a card without a place, so it is drawn once, where it will stand. Its row is kept from its first moment
 * on the page all the same. On a page that cannot be watched nothing is looked at twice, and it is placed as it
 * comes.
 *
 * Such a card is placed anew when the ring has come to rest somewhere else, by more than its own size, and when
 * the stage changes size; at every other change on the stage it stays while its place holds. Once its first place
 * has been painted it wears `data-glides`: the sheet eases its way from then on, and it is placed in no frame
 * that is drawn too late for that glide to be seen (./placedAnew.ts). The offer of a first run goes by no ring
 * and wears no such mark: it is placed as it comes, as it always was.
 *
 * A key that moves the keyboard into the card (src/tutorials/cardOnPage.ts) does not wait for any of this: a card
 * with no place is placed within that key's press, by what the page has, and goes on from there as a card that
 * has its place.
 *
 * While the pointer rests on it (./cardMemory.ts) the card does not leave: it stands in the window (./inWindow.ts),
 * its foot at the height it had, whatever opens or moves under it. While the ring it goes to next is on its way
 * (./placedAnew.ts: the app is doing a task for the person) it stays too (./placeByRing.ts says when it must leave
 * all the same). It goes to its place once the pointer has left and that ring has shown. A drawing that has come
 * to rest elsewhere (the view glided) is looked at again: the card leaves a shape that came to lie under it.
 *
 * WHILE THE DRAWING IS ON ITS WAY (./placedAnew.ts: the view glides as a task begins) the card's place is worked
 * out as ever and kept as where it is meant to stand; the card itself stays while its own place holds apart from
 * the shapes, and walks once, when the drawing rests. Until then it wears `PLACE_OWED`.
 */
export function usePlace(card: RefObject<HTMLElement | null>, placing: Placing = CARD_PLACING): WelcomePlace | null {
  const [place, setPlace] = useState<WelcomePlace | null>(null)
  const spatial = useUI((s) => s.viewMode === '3d')
  /** The card stands on the page at a place: written as that place is, and read by the effect below as it begins (anew for a card that is drawn already, when the view is turned). */
  const drawn = useRef(false)
  useLayoutEffect(() => {
    drawn.current = place !== null
  }, [place])

  useLayoutEffect(() => {
    const el = card.current
    const overlay = el?.parentElement
    if (!el || !overlay) return
    const { byRing } = placing
    const keeper = byRing ? rowKeeper(overlay) : null
    /** The page can be watched (a test's page may have no observers): only then is anything looked at a second time. */
    const watching = typeof ResizeObserver !== 'undefined' && typeof MutationObserver !== 'undefined'
    let frame = 0
    let rest = 0
    const kept = byRing ? OF_THE_CARD : nothingYet()
    /** The card is drawn anew for the task it last stood for: it goes on from the place, the ring and the size it remembers, as a card that stands. */
    const cameBack = !drawn.current && standsFor(kept, taskNow())
    /** The ring the card was last placed by, and the stage's size then. */
    let placedBy: Ringed | null = cameBack ? kept.by : null
    let size = cameBack ? kept.size : ''
    /** The ring is looked at: as the card is first placed, and each time the ring has come to rest after a change. */
    let look = true
    /** The ring of the task in hand as an element (a new one at each task), and when it came onto the page. */
    let watchedRing: Element | null = null
    let ringCame = 0
    /** A task began that the card is still to be placed for. */
    let taskBegan = !cameBack
    /** Since when the card that came back has stood where it stood before; null until it does, and for a card that did not come back. */
    let backSince: number | null = null
    /** The card was last placed under a resting pointer: its foot is held still at once, and the sheet eases nothing. */
    let heldStill = false
    /** The drawing as the card was last placed by it, as the last of its looks every quarter of a second found it, and what all the looks at it have found. */
    let placedOn = ''
    let lookedAt = ''
    let drawing = drawingFirstSeen(byRing ? drawingNow() : '', performance.now())
    /** One more look at the drawing: whether it is on its way. */
    const drawingAwaited = (): boolean => {
      drawing = drawingSeenAgain(drawing, drawingNow(), performance.now())
      return drawingOnItsWay(drawing, performance.now())
    }
    /** Where this card stands on the page; null until it has been given a place. */
    let here: WelcomePlace | null = drawn.current ? kept.stands : null
    /** Where it is meant to stand once the drawing rests; null while no move is put off for the drawing. */
    let meant: WelcomePlace | null = null
    /** When it last left for another place. */
    let leftAt = -Infinity
    /** The mark is worn for a drawing on its way, until that drawing rests or is given up. */
    let owedToDrawing = false
    /** The card says whether its place for the task in hand is still to come. */
    const sayOwed = (ringOnItsWay: boolean): void => {
      if (byRing) el.toggleAttribute(PLACE_OWED, taskBegan || ringOnItsWay || kept.owed || owedToDrawing)
    }
    /** The ring the card goes to next is still on its way: the app is at work for the person, or the task's ring is on the page and not shown yet. */
    const ringAwaited = (): boolean => {
      const { phase, doing } = useTutorial.getState()
      const onPage = watchedRing?.isConnected === true
      return ringOnItsWay({ onPage, shown: onPage && watchedRing?.hasAttribute('data-shown') === true, age: performance.now() - ringCame, atWork: phase === 'opening' || doing })
    }
    /** Since when the card has been on the page with no place; null once it has one, and for a card that is placed as it comes. */
    let comingSince = byRing && watching && !drawn.current ? performance.now() : null
    /** Where the ring stood at the card's last look, if all the card is placed by had come then; null where it had not. */
    let ringBefore: string | null = null
    /** A key that moves the keyboard into the card was pressed while the card waited for its place. */
    let keyboardComes = false
    /** Whether a card that has come onto the page is still to wait for its place (./placedAnew.ts): asked once a look. */
    const stillComing = (underPointer: boolean): boolean => {
      if (comingSince === null) return false
      const came = !ringAwaited() && !stageBetweenSizes(overlay)
      const ring = ringStands(watchedRing)
      if (drawnAtThisLook({ age: performance.now() - comingSince, underPointer, keyboardComes, came, ring, ringBefore })) comingSince = null
      ringBefore = came ? ring : null
      return comingSince !== null
    }

    /** Whether the pointer rests on the card. While it does the card stands in the window, where the stage's edge does not cut it. */
    const restsUnderPointer = (stage: DOMRect): boolean => {
      const rests = pointerRestsOn(kept, stage)
      if (byRing) standInWindow(el, rests ? stage : null)
      return rests
    }

    const measure = (): void => {
      const stage = overlay.getBoundingClientRect()
      if (stage.width <= 0) return
      const { floats, viewCards } = floatsOn(overlay, el, placing.givesWay, stage)
      const viewCube: Box[] = spatial ? [{ left: stage.width - VIEW_CUBE_CORNER, top: 0, right: stage.width, bottom: VIEW_CUBE_CORNER }] : []
      const heightAt = heightsOf(el)
      const boxes = [...floats, ...viewCube]
      const stageSize = { width: stage.width, height: stage.height }
      // The row is the tutorial's from the card's first moment on the page, with a place or without: the stage's fit keeps its room.
      if (keeper) layRow(keeper, placeCard(stageSize, boxes, heightAt, spatial), heightAt)
      const underPointer = restsUnderPointer(stage)
      // A card that has come onto the page is looked at again at every frame until it has its place.
      if (stillComing(underPointer)) {
        soon()
        return
      }
      const sizeNow = `${stage.width} x ${stage.height}`
      const resized = sizeNow !== size
      size = sizeNow
      let anew = resized
      // The card stays where it stands under a resting pointer, and while the ring it goes to next is on its way:
      // one move a task, to that ring, and none to where no ring would put it.
      const awaited = byRing === true && ringAwaited()
      const { stands, foot } = kept
      const held = awaited || underPointer
      // A pointer that came to rest on a card whose move was put off: the card stays, and what was meant is owed.
      if (underPointer && meant !== null) {
        meant = null
        kept.owed = true
      }
      // What was put off is done by the ring as it is now, not as it was when it was last looked at.
      if (byRing && (look || resized || (kept.owed && !held))) {
        look = false
        ;({ anew, by: placedBy, waits: taskBegan } = placedAnew(placedBy, ringOn(stage, placing.givesWay), { taskBegan, onItsWay: awaited, resized }))
        // A ring that is on its way is looked for again, until it shows or is given up.
        if (awaited) rests()
      }
      ;({ anew, owed: kept.owed } = putOffWhileHeld(anew, held, kept.owed))
      // Under a resting pointer the card's foot stays where it is, whatever its words now take: its buttons are there.
      const tall = el.getBoundingClientRect().height
      const standing = underPointer && stands !== null ? { ...stands, top: Math.max(0, Math.round(foot - tall)) } : (meant ?? stands)
      placedOn = byRing ? drawingNow() : ''
      // What gives way to the card stands where the card left room, until the card that came back is there again.
      const comesBack = cameBack && (backSince === null || performance.now() - backSince < GIVES_WAY_AGAIN)
      // What narrows the place of a card that goes by the ring is asked of the page for such a card alone.
      const beside: BesideWhat = { ring: placedBy, over: [], ...(byRing ? { ...besideCard(overlay, el, placing.givesWay, stage), viewCards } : {}), stands: anew ? null : standing, held, underPointer, comesBack }
      const next = placing.place(stageSize, boxes, heightAt, spatial, beside)
      owedToDrawing = byRing === true && drawingAwaited()
      sayOwed(awaited)
      heldStill = underPointer
      const stood = here
      const leaves = stood !== null && !samePlace(next, stood)
      // Where the card stands holds apart from the shapes, which are on their way: it walks once, when they rest.
      const staysForNow = (): boolean => stood !== null && samePlace(placing.place(stageSize, boxes, heightAt, spatial, { ...beside, shapes: [], own: [], stands: stood }), stood)
      if (leaves && putOffForDrawing({ onItsWay: owedToDrawing, underPointer, resized, sinceLeft: performance.now() - leftAt }) && staysForNow()) {
        meant = next
        return
      }
      meant = null
      if (leaves) leftAt = performance.now()
      here = next
      kept.stands = next
      kept.foot = next.top + heightAt(next.width)
      if (cameBack) backSince ??= performance.now()
      kept.by = placedBy
      kept.size = size
      if (!taskBegan) kept.task = taskNow()
      setPlace((now) => (now && samePlace(now, next) ? now : next))
    }

    /** How many frames in a row the placing passed over, each drawn too late for a glide to begin in it. */
    let passed = 0
    /** The card stood at a place as an earlier frame was drawn: that place has been painted. */
    let painted = drawn.current
    // Once a frame at the most: the bars of the stage change while a run plays.
    const soon = (): void => {
      if (frame !== 0) return
      frame = requestAnimationFrame((began) => {
        frame = 0
        if (byRing && frameIsLate(began, performance.now(), passed)) {
          passed += 1
          soon()
          return
        }
        passed = 0
        // From its first place on the card that goes by the ring glides. The mark is laid once that place has been
        // painted, never on a card that is still to be drawn there: it would glide in from where the sheet lays it out.
        if (byRing && painted) el.dataset.glides = ''
        painted = drawn.current
        watch()
        measure()
        if (heldStill) delete el.dataset.glides
        // Looked at once more while the mark of a card that has its place is still to be laid: its next move must find it.
        else if (byRing && comingSince === null && !('glides' in el.dataset)) soon()
      })
    }
    // The ring, a menu and a dialog stand in the window, each a child of the page's body: one that comes or goes, and
    // a ring that moves. The ring is looked at once it has come to rest, not on its way.
    const rests = (): void => {
      if (!watching) return
      window.clearTimeout(rest)
      rest = window.setTimeout(() => {
        look = true
        soon()
      }, RING_RESTS)
    }
    if (!watching) {
      measure()
      return () => keeper?.remove()
    }

    const sizes = new ResizeObserver(soon)
    const watched = new Set<Element>()
    const watch = (): void => {
      const now = new Set<Element>([overlay, el, ...othersOn(overlay, el, placing.givesWay)])
      for (const other of watched) {
        if (now.has(other)) continue
        sizes.unobserve(other)
        watched.delete(other)
      }
      for (const other of now) {
        if (watched.has(other)) continue
        sizes.observe(other)
        watched.add(other)
      }
    }
    watch()
    // A card or a bar that comes, goes, or moves.
    const comings = new MutationObserver((records) => {
      if (records.some((record) => !(record.target instanceof Node && el.contains(record.target)))) soon()
    })
    comings.observe(overlay, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] })
    const ringMoves = new MutationObserver(rests)
    const watchRing = (): void => {
      const ring = document.querySelector(ANY_RING)
      if (ring === watchedRing) return
      ringMoves.disconnect()
      watchedRing = ring
      ringCame = performance.now()
      // The ring of a task is its own element: another one is another task's, but for the card that came back for its task before its ring did.
      taskBegan = !standsFor(kept, taskNow())
      if (taskBegan) el.toggleAttribute(PLACE_OWED, true)
      // The drawing as the task comes: a shape taken in hand by the task's keys is found the same when the ring has come to rest, a view that glides is not.
      drawingAwaited()
      if (ring) ringMoves.observe(ring, { attributes: true, attributeFilter: ['style', 'data-shown'] })
    }
    const inWindow = new MutationObserver(() => {
      watchRing()
      rests()
    })
    // The side panel comes, goes and changes its tab with no change of the stage's size where it floats over it.
    const stopSidePanel = byRing
      ? useUI.subscribe((ui, was) => {
          if (ui.sidePanel !== was.sidePanel || ui.panels !== was.panels) rests()
        })
      : null
    // Where the pointer is: what is owed to a card it rested on is done once it has left that card.
    const pointerMoves = (e: PointerEvent): void => {
      kept.pointer = { x: e.clientX, y: e.clientY }
      kept.onCard = e.target instanceof Node && el.contains(e.target)
      // In the window from the moment the pointer rests on it, before anything opens under it; on the stage again as the pointer leaves.
      restsUnderPointer(overlay.getBoundingClientRect())
      if (kept.owed) soon()
    }
    // The view glides and nothing on the page says so: once the drawing has stood still for a look, the card is
    // placed by where it stands now, and walks where a move was put off for it; so it does once a drawing that
    // never rests is given up. Where nothing is to be placed the mark alone follows the drawing: a view that
    // begins to glide a moment into a task is seen by no other look.
    const drawingLooks = byRing
      ? window.setInterval(() => {
          const onItsWay = drawingAwaited()
          const rests = drawing.seen === lookedAt
          lookedAt = drawing.seen
          if (rests ? lookedAt !== placedOn || meant !== null : meant !== null && !onItsWay) soon()
          else if (owedToDrawing !== onItsWay) {
            owedToDrawing = onItsWay
            sayOwed(ringAwaited())
          }
        }, DRAWING_LOOKS)
      : 0
    // A press that would land on a button the card put under a resting pointer reaches nothing.
    const stopSurprises = byRing ? keepSurprisesOut(window, ({ x, y }) => buttonOf(el, document.elementFromPoint(x, y)), kept) : null
    // A key that moves the keyboard into a card that waits for its place: the card is placed within that key's own
    // press, and stands on the page before the key's hand reaches for its button.
    const stopKeyboard = byRing
      ? cardIsPlacedBy(() => {
          keyboardComes = true
          flushSync(measure)
        })
      : null
    if (byRing) {
      inWindow.observe(document.body, { childList: true })
      watchRing()
      rests()
      window.addEventListener('pointermove', pointerMoves, true)
    }
    // The first look, with the ring of the task in hand known: a card that has come onto the page waits from here.
    measure()
    soon()
    return () => {
      if (frame !== 0) cancelAnimationFrame(frame)
      window.clearTimeout(rest)
      window.clearInterval(drawingLooks)
      window.removeEventListener('pointermove', pointerMoves, true)
      sizes.disconnect()
      comings.disconnect()
      inWindow.disconnect()
      ringMoves.disconnect()
      stopSidePanel?.()
      stopSurprises?.()
      stopKeyboard?.()
      keeper?.remove()
    }
  }, [card, spatial, placing])

  return place
}
