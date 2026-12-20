import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ComponentType, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { isBuiltInView, useUI } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { isImeKey } from '../kit'
import { clampDock, DOCK_STANDARD, dockKey, dockLimits } from './dockSize'
import { PANEL_UNDER_DRAWING } from '../../factory/words/shellNames'
import { useFactoryViewParts } from './slots'
import { FACTORY_VIEW_INFO, viewName } from './views'
import './factory.css'

/**
 * The dock under the stage, as wide as the stage (docs/design/ai-factory-core.md, 1.2): closed unless the open
 * view's dock is open (`useUI.dock`, remembered for each view), showing that view's `Dock` part. Its top edge
 * is dragged, or moved with the arrow keys, to make it taller or lower: from 120 px to 60% of the room the
 * stage and the dock share. Closed, it is nothing at all: the app shell's row is as tall as its content. So it
 * is for a view that has registered no `Dock` part: such a view has no dock (slots.ts), whatever `useUI.dock`
 * says for it.
 */
export function Dock() {
  const view = useUI((s) => s.factoryView)
  const open = useUI((s) => s.dock[s.factoryView].open)
  const height = useUI((s) => s.dock[s.factoryView].height)
  const { Dock: Content } = useFactoryViewParts(view)
  if (!open || !Content) return null
  return <OpenDock view={view} height={height} Content={Content} />
}

function OpenDock({ view, height, Content }: { view: AnyView; height: number; Content: ComponentType }) {
  const root = useRef<HTMLDivElement>(null)
  /** The height the stage and the dock have together; 0 until it is measured (no upper limit until then). */
  const [room, setRoom] = useState(0)
  /** The height the edge is being dragged to: shown at once, remembered when the press ends. */
  const [dragged, setDragged] = useState<number | null>(null)
  const drag = useRef<{ pointerId: number; y: number; height: number } | null>(null)
  const name = isBuiltInView(view) ? FACTORY_VIEW_INFO[view].name : viewName(view)

  // The stage is the dock's neighbour in the app shell's grid: what the two take together is the room there is.
  useLayoutEffect(() => {
    const el = root.current
    const stage = el?.closest('.app')?.querySelector<HTMLElement>('.app__stage') ?? null
    if (!el || !stage) return
    const measure = () => setRoom(Math.round(stage.getBoundingClientRect().height + el.getBoundingClientRect().height))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    // The stage changes with the window and with the dock; the sum changes with the window alone.
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [])

  // Escape in the middle of a drag abandons it, as it does every other drag in the app: the dock is as tall as
  // it was and nothing is remembered. Caught on its way down, so it does not go on to clear the selection.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const from = drag.current
      if (!from || e.key !== 'Escape' || isImeKey(e)) return
      e.preventDefault()
      e.stopPropagation()
      drag.current = null
      setDragged(null)
      const edge = root.current?.querySelector<HTMLElement>('.factory-dock__edge')
      if (edge?.hasPointerCapture(from.pointerId)) edge.releasePointerCapture(from.pointerId)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  const limits = dockLimits(room)
  const shown = clampDock(dragged ?? height, room)

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    drag.current = { pointerId: e.pointerId, y: e.clientY, height: shown }
    // The edge keeps the pointer while it is over the stage, so the drag never reaches the diagram.
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const endDrag = () => {
    if (!drag.current) return
    drag.current = null
    if (dragged !== null) useUI.getState().setDock({ height: clampDock(dragged, room) })
    setDragged(null)
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const wanted = dockKey(e.key, shown, room)
    if (wanted === null) return
    e.preventDefault()
    e.stopPropagation()
    useUI.getState().setDock({ height: wanted })
  }

  return (
    <div ref={root} className="factory-dock" style={{ height: shown }} data-testid="factory-dock" data-view={view}>
      <div
        className="factory-dock__edge"
        role="separator"
        aria-orientation="horizontal"
        aria-label={`Height of the ${PANEL_UNDER_DRAWING}`}
        aria-valuemin={limits.min}
        aria-valuemax={Number.isFinite(limits.max) ? limits.max : undefined}
        aria-valuenow={shown}
        aria-valuetext={`${shown} pixels`}
        tabIndex={0}
        // One of the kit's controls as far as the keyboard goes: Esc hands it back to the stage (docs/ui-kit.md, 2).
        data-k-control=""
        title={`Drag to make the ${PANEL_UNDER_DRAWING} taller or lower. Double-click for the standard height.`}
        // The keyboard stays where it was: dragging the edge must not take Delete and the arrow keys from the stage.
        onMouseDown={(e) => e.preventDefault()}
        onPointerDown={startDrag}
        onPointerMove={(e) => {
          const from = drag.current
          if (from) setDragged(clampDock(from.height + from.y - e.clientY, room))
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onDoubleClick={() => useUI.getState().setDock({ height: clampDock(DOCK_STANDARD, room) })}
        onKeyDown={onKeyDown}
      />
      <div className="factory-dock__body" role="region" aria-label={`The ${PANEL_UNDER_DRAWING} of ${name}`}>
        <Boundary key={view} name={`The ${PANEL_UNDER_DRAWING} of ${name}`}>
          <Content />
        </Boundary>
      </div>
    </div>
  )
}
