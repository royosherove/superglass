import { useLayoutEffect, useRef } from 'react'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { Box } from '../kit/placement'
import { boxOf } from '../kit/useFloating'
import { shapeOnScreen } from '../whatIs/onStage'
import { useOffers } from './store'

/** The least box that holds both. */
function around(a: Box, b: Box): Box {
  const left = Math.min(a.left, b.left)
  const top = Math.min(a.top, b.top)
  return { left, top, width: Math.max(a.left + a.width, b.left + b.width) - left, height: Math.max(a.top + a.height, b.top + b.height) - top }
}

/**
 * The room of the item a press has just made and of the shape it was made for, with their names and what lies
 * between them, for as long as the app's message about it stands: a part of the offers that is never seen. A
 * message of the app never lies on the offers (`.offers` in `NEVER_UNDER` of ui/Toasts.tsx is the one rule of
 * where a message stands), so it lies neither on what the press made nor, lifted off that, on the shape in
 * hand: after one press a person sees the new item AND reads what the app says of it. It follows the stage in
 * every frame, as the offers do: the view may step to bring the new item in.
 */
export function MadeRoom() {
  const said = useOffers((s) => s.said)
  const stands = useUI((s) => said !== null && s.toasts.some((toast) => toast.message === said.message))
  // An item that Undo took away has no room, though the message about it still stands.
  const there = useDoc((s) => said !== null && said.nodeId in s.doc.nodes)
  const room = useRef<HTMLDivElement | null>(null)
  const shown = stands && there ? said : null

  useLayoutEffect(() => {
    const element = room.current
    if (!element || !shown) return
    let frame = 0
    const follow = (): void => {
      frame = requestAnimationFrame(follow)
      const made = shapeOnScreen(shown.nodeId)
      const host = shapeOnScreen(shown.hostId)
      const overlay = boxOf(element.offsetParent)
      if (!made || !overlay) return
      const box = host ? around(made, host) : made
      Object.assign(element.style, { left: `${box.left - overlay.left}px`, top: `${box.top - overlay.top}px`, width: `${box.width}px`, height: `${box.height}px` })
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [shown])

  return shown ? <div ref={room} className="offers offers--made" aria-hidden="true" /> : null
}
