import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, RefObject } from 'react'
import { canAddConnected } from '../../commands/connectedShape'
import { liveChord } from '../../commands/registry'
import { offersFor, opensList } from '../../model/goesWith'
import type { Offer } from '../../model/goesWith'
import { shapeIn } from '../../model/neighbours'
import { shapeThemeOf } from '../../model/themes'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { inPractice } from '../../persistence/practice'
import { bridge } from '../../scene/bridge'
import { useDoc } from '../../store/docStore'
import { useShapeOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { useTutorial } from '../../tutorials/store'
import { Boundary } from '../Boundary'
import { Kbd, Tooltip } from '../kit'
import type { Box } from '../kit/placement'
import { boxOf } from '../kit/useFloating'
import { SUGGEST_OPEN } from './commands'
import { OffersMenu } from './OffersMenu'
import { Picture } from './Picture'
import { BESIDE, placeOffers, standsFree } from './place'
import type { Form, Size, Stand } from './place'
import { othersOnScreen, roomOf } from './seen'
import { openOffersMenu, useOffers } from './store'
import { takeRow } from './take'
import { watchShapesPut } from './watch'
import { shapeOffersMayStandBy } from './when'
import { MadeRoom } from './MadeRoom'
import { listSays, MORE, offerSays } from './words'
import './suggest.css'

/** A press on an offer leaves the keyboard where it was: a name that is being typed is closed and kept by the stage's own rule for a press elsewhere. */
const keepKeyboard = (event: ReactMouseEvent): void => event.preventDefault()

/** Where a menu opens for a press on one of the offers: at its right, level with it, so that the offers are seen beside their menu. */
function besideOffer(button: HTMLElement): { x: number; y: number } {
  const box = button.getBoundingClientRect()
  return { x: box.right + BESIDE, y: box.top }
}

/** One offer: a dashed button with the item's picture, a plus and its word. Out of Tab's walk; it never takes the keyboard. */
function One({ offer, host, theme }: { offer: Offer; host: NodeItem; theme: string }) {
  const { row } = offer
  const list = opensList(offer)
  const says = list ? listSays(host) : offerSays(row.says, offer.row.concept, row.way, row.reads, host)
  const press = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    if (list) openOffersMenu({ nodeId: host.id, at: besideOffer(event.currentTarget), byKey: false, listOf: row.id })
    else takeRow(host.id, offer.row)
  }
  return (
    <Tooltip content={says} side="right">
      <button type="button" className="offers__one" tabIndex={-1} data-offer={row.id} aria-label={says} aria-haspopup={list ? 'menu' : undefined} onClick={press}>
        <Picture concept={list ? offer.row.picture : offer.row.concept} theme={theme} />
        <span className="offers__plus" aria-hidden="true">
          +
        </span>
        <span>{row.says}</span>
      </button>
    </Tooltip>
  )
}

/**
 * The last offer: it opens the menu with every row, and shows the key that does the same. While the shape's name
 * is typed the key is the name's (a key that types is never taken from a field), so it is shown once the name is
 * closed; its room is kept meanwhile, so that the offers are as wide with the name open as with it closed.
 */
function More({ host }: { host: NodeItem }) {
  const typing = useUI((s) => s.editing !== null)
  const chord = liveChord(SUGGEST_OPEN)
  const press = (event: ReactMouseEvent<HTMLButtonElement>): void => openOffersMenu({ nodeId: host.id, at: besideOffer(event.currentTarget), byKey: false, listOf: null, besideOffers: true })
  return (
    <button type="button" className="offers__one" tabIndex={-1} data-offer="more" aria-haspopup="menu" onClick={press}>
      <span>{MORE}</span>
      {chord && (
        <span className="offers__key" data-kept={typing ? '' : undefined}>
          <Kbd chord={chord} />
        </span>
      )}
    </button>
  )
}

/** How many offers stand abreast in a block (./suggest.css draws as many). */
const ABREAST = 2

/**
 * The sizes the offers take laid out one under the other, side by side and two abreast, measured from the page:
 * in every form each offer is as wide as the widest and as high as one line (./suggest.css), so any form says all.
 */
function sizesOf(offers: HTMLElement): Record<Form, Size> {
  const gap = Number.parseFloat(getComputedStyle(offers).rowGap) || 0
  const one = offers.firstElementChild?.getBoundingClientRect() ?? { width: 0, height: 0 }
  const laid = (across: number): Size => {
    const down = Math.ceil(offers.children.length / across)
    return { width: one.width * across + gap * Math.max(0, across - 1), height: one.height * down + gap * Math.max(0, down - 1) }
  }
  return { column: laid(1), row: laid(offers.children.length), block: laid(ABREAST) }
}

/** The camera and the stage's size as numbers: the same numbers, the same view. */
function viewNow(into: Float64Array): boolean {
  const root = bridge.root
  if (!root) return false
  const numbers = [...root.camera.matrixWorldInverse.elements, ...root.camera.projectionMatrix.elements, root.size.width, root.size.height]
  let moved = false
  numbers.forEach((value, at) => {
    if (into[at] !== value) moved = true
    into[at] = value
  })
  return moved
}

/**
 * Stands the offers in their place for as long as they are for a shape: at once, and then on every animation
 * frame, as the bar over the selection follows the stage. WHILE THE POINTER IS ON THEM (`held`) NOTHING MOVES,
 * AND WHILE THE DRAWING AND THE VIEW REST THEY KEEP THEIR PLACE FOR AS LONG AS IT IS FREE: a better place that
 * comes free (a pointer that leaves the shape beside them, a message that goes) never takes them from under a
 * pointer on its way to them. The camera never moves because they come or go: they are no bar of the stage.
 */
function useStand(offers: RefObject<HTMLDivElement | null>, hostId: ID | null, held: RefObject<boolean>, slots: string): void {
  useLayoutEffect(() => {
    const element = offers.current
    if (!element || hostId === null) return
    const view = new Float64Array(34)
    let seenDoc: ArchDocument | null = null
    let others: Box[] = []
    let stood: Stand | null = null
    let frame = 0
    const stand = (): void => {
      frame = requestAnimationFrame(stand)
      if (held.current) return
      const { doc } = useDoc.getState()
      const host = shapeIn(doc.nodes, hostId)
      // Every other shape is asked for again only when the drawing or the view has changed.
      const rests = !viewNow(view) && doc === seenDoc
      if (!rests) others = othersOnScreen(doc, hostId)
      seenDoc = doc
      const room = host ? roomOf(doc, host, others, useUI.getState().viewMode === '3d') : null
      const sizes = sizesOf(element)
      const kept = rests && stood && room && standsFree(stood, room, sizes) ? stood : null
      const next = kept ?? (room ? placeOffers(room, sizes) : null)
      if (next?.form === stood?.form && next?.left === stood?.left && next?.top === stood?.top) return
      stood = next
      const overlay = boxOf(element.offsetParent)
      if (!next || !overlay) {
        element.removeAttribute('data-shown')
        return
      }
      element.dataset.form = next.form
      element.style.left = `${next.left - overlay.left}px`
      element.style.top = `${next.top - overlay.top}px`
      element.dataset.shown = ''
    }
    stand()
    return () => cancelAnimationFrame(frame)
  }, [offers, hostId, held, slots])
}

/** The rows that stand beside the shape now: those of the first five that it lacks. */
function besideNow(doc: ArchDocument, host: NodeItem): Offer[] {
  return offersFor(doc, host).filter((offer) => offer.row.first && (opensList(offer) ? offer.wanted : offer.has === null))
}

/**
 * The offers beside the one shape in hand (what commonly goes with a shape stands next to it, unless such an
 * item is close by already, and choosing one makes that item and connects it).
 * At most five and "More…", each a dashed button of the page, the same size at every
 * zoom. A press makes the item; while the pointer is on them a taken offer leaves its gap, so that no two
 * presses at one point take two.
 *
 * They are part of the page (`.app__overlay`), never of the drawing, and carry no toolbar role and no
 * `data-stage-bar`: they are no bar of the stage, so the free part of the stage and the camera are the same
 * with them and without them.
 */
function Beside({ hostId }: { hostId: ID }) {
  const doc = useDoc((s) => s.doc)
  const host = shapeIn(doc.nodes, hostId)
  // Each offer names the shape as the stage draws it (./words.ts): drawn anew when a phase or a step gives it another name.
  useShapeOnStage(hostId)
  const offers = useMemo(() => (host ? besideNow(doc, host) : []), [doc, host])
  const element = useRef<HTMLDivElement | null>(null)
  const held = useRef(false)
  /** The rows that stood when the pointer came onto the offers: one that was taken since leaves its gap. */
  const [kept, setKept] = useState<readonly string[] | null>(null)
  const letGo = (): void => {
    held.current = false
    setKept(null)
  }
  useEffect(() => {
    // At the next key the gaps close and the place is chosen anew, wherever the pointer rests.
    window.addEventListener('keydown', letGo, true)
    return () => window.removeEventListener('keydown', letGo, true)
  }, [])
  const ids = kept ?? offers.map((offer) => offer.row.id)
  useStand(element, host ? hostId : null, held, ids.join(' '))
  if (!host || offers.length === 0) return null

  const hold = (): void => {
    held.current = true
    setKept(offers.map((offer) => offer.row.id))
  }
  const theme = shapeThemeOf(doc)
  return (
    <div ref={element} className="offers" onMouseDown={keepKeyboard} onPointerEnter={hold} onPointerLeave={letGo}>
      {ids.map((id) => {
        const offer = offers.find((one) => one.row.id === id)
        return offer ? <One key={id} offer={offer} host={host} theme={theme} /> : <span key={id} className="offers__gap" aria-hidden="true" />
      })}
      <More host={host} />
    </div>
  )
}

/** The shape the offers stand beside now, by everything that must hold; null while they stand beside none. */
function useHost(): ID | null {
  const id = useUI(shapeOffersMayStandBy)
  // While the person has turned the offers off none stands; what they put is noted all the same (./watch.ts).
  const on = useOffers((s) => s.on)
  const put = useOffers((s) => id !== null && s.put.has(id))
  // A person who ends a lesson and builds on in that tab is offered again.
  const lesson = useTutorial((s) => s.phase !== 'none') && inPractice()
  // Read so that the answer is asked again when a layer is hidden or locked: such a layer takes no shape beside this one.
  useDoc((s) => s.doc.layers)
  return on && put && !lesson && canAddConnected() ? id : null
}

function OffersOfThePage() {
  // In both interfaces: a shape put in Basic is offered what goes with it once the person is in AI factory's Build.
  useEffect(() => watchShapesPut(), [])
  // Null in Basic, which draws no offer beside a shape: there the command opens the menu.
  const hostId = useHost()
  return (
    <>
      {hostId !== null && <Beside key={hostId} hostId={hostId} />}
      <MadeRoom />
      <OffersMenu />
    </>
  )
}

export function Offers() {
  return (
    <Boundary name="What goes with a shape">
      <OffersOfThePage />
    </Boundary>
  )
}
