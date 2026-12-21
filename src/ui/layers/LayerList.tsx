import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react'
import { IS_MAC } from '../../commands/registry'
import type { ID } from '../../model/types'
import { createLongPressTracker } from '../../scene/overlay/longPress'
import { HOLD_SLOP } from '../../scene/stage/sheets/hold'
import { cutIn, followLayerPress } from '../../scene/stage/sheets/layerCut'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ContextMenu, cx } from '../kit'
import { EdgeArrow } from './icons'
import {
  aboveCutMessage,
  escapeInList,
  layerRowId,
  listEdges,
  panelOrder,
  rowCut,
  rowDive,
  rowFloors,
  rowHiddenHere,
  rowFocus,
  scrollToShow,
  selectedCounts,
  shapeCounts,
  shownCounts,
  soloedLayerId,
  stepAside,
} from './layerMath'
import type { ListEdges } from './layerMath'
import { deleteLayerByKey, takeLayerInHand } from './keyTakes'
import { layerMenuItems } from './layerMenu'
import {
  activateEndLayer,
  activateForMenu,
  activateLayer,
  moveLayerTo,
  nudgeActiveLayer,
  pickLayer,
  renameLayer,
  stepActiveLayer,
} from './layerOps'
import { LayerRow } from './LayerRow'
import { followSheetLines, holdSheetLines, letSheetLinesGo, SECOND_TAP_MS } from './sheetSolid'
import { TickAllBox, TickBar } from './TickBar'
import { setTick, tickAll, tickNone, tickRunTo, toggleTick, useTicks } from './ticks'
import { useRowDrag } from './useRowDrag'
import { useWaitingLayers } from './useWaitingLayers'

const NO_EDGES: ListEdges = { above: false, below: false }
const NO_LAYERS: readonly ID[] = []

/**
 * The layers, top of the stack first.
 *
 * Pointer: click a row to work on that layer, drag it to reorder, right-click for its menu. A row's box ticks
 * it, and so does a Cmd-click (Ctrl-click off macOS) anywhere on the row; a Shift-click ticks every row from
 * the one ticked last (else the active one) to this one. The box above the list ticks all or none. Ticking
 * changes nothing on the stage: the bar under the list holds what can be done to the ticked layers.
 * Press a row's name or body and hold: only that layer and the ones beneath it are on the stage for as long as
 * the button is down, and a pin appears at the end of the row; let go on the pin and the view is kept (the cut,
 * scene/stage/sheets/layerCut.ts). The rows of the layers above a cut are muted, with a thin rule under them.
 * Keyboard (Tab into the list): ↑ / ↓ change the active layer, ⌥↑ / ⌥↓ move it in the stack, Home / End
 * jump to the top / bottom layer, Shift+Enter, Enter or F2 renames, Space ticks, ⇧↑ / ⇧↓ tick a run, Mod+A ticks all,
 * Delete deletes, Esc unticks all and, with nothing ticked, leaves (while a cut is pinned the same press goes on
 * to what Esc does on the stage, where the cut is the last thing it takes away).
 *
 * When the panel has no room for every row the list scrolls, and the edge it goes on past says so: it is
 * soft and carries an arrow, so a row cut by it is not taken for the last one (review finding visual-chrome-4).
 * The row that has the keyboard's ring or the name field is kept out from under that mark.
 */
export function LayerList({ rowEnd }: { /** What ends the first row, after its own: the panel's two buttons where the panel draws no title row. */ rowEnd?: ReactNode }) {
  const layers = useDoc((s) => s.doc.layers)
  const groundId = useDoc((s) => s.doc.groundLayerId)
  const nodes = useDoc((s) => s.doc.nodes)
  const activeId = useUI((s) => s.activeLayerId)
  const renamingId = useUI((s) => s.renamingLayerId)
  const soloRestore = useUI((s) => s.soloRestore)
  const selectedIds = useUI((s) => s.selection.nodeIds)
  const focusIds = useUI((s) => s.focusLayerIds)
  const ghostIds = useUI((s) => s.ghostLayerIds)
  const hiddenHereIds = useUI((s) => s.asideLayerIds)
  const shownIds = useUI((s) => s.shownNodeIds)
  const tickedIds = useTicks((s) => s.ids)
  const waitingIds = useWaitingLayers()
  const cutPinnedId = useUI((s) => s.layerCutId)
  const cutHeldId = useUI((s) => s.layerCutHeldId)
  // Where the cut stands, if anywhere: the layer it is at, and the layers above it, which are not on the stage.
  const cut = useMemo(() => cutIn({ layerCutId: cutPinnedId, layerCutHeldId: cutHeldId }, { layers }), [cutPinnedId, cutHeldId, layers])

  const rows = useMemo(() => panelOrder(layers), [layers])
  const floors = useMemo(() => rowFloors(layers), [layers])
  const counts = useMemo(() => shapeCounts(nodes), [nodes])
  const selected = useMemo(() => selectedCounts(nodes, selectedIds), [nodes, selectedIds])
  // While "show only" is on, a row counts what is shown of its layer ("3 of 11").
  const shown = useMemo(() => shownCounts(nodes, shownIds), [nodes, shownIds])
  const aloneId = soloedLayerId(layers, soloRestore)

  const list = useRef<HTMLDivElement>(null)
  const { drag, onRowPointerDown: startDrag, abandon: abandonDrag } = useRowDrag(list, moveLayerTo)
  const [menu, setMenu] = useState<{ id: ID; x: number; y: number } | null>(null)
  const menuItems = useMemo(() => (menu ? layerMenuItems(menu.id) : []), [menu])

  /** True from a press on a row until that press ends: what it makes active is not moved from under the pointer. */
  const pressing = useRef(false)

  /**
   * Brings the active row into view, scrolling the list no further than that takes. With `clear` the row is
   * also brought out from under the marks of a cut edge: it is the row that has the keyboard's ring or the
   * name field, and both have to be drawn whole.
   */
  const showActiveRow = useCallback((clear: boolean) => {
    const el = list.current
    const row = el?.querySelector<HTMLElement>('[data-layer-row].is-active')
    if (!el || !row) return
    const mark = clear ? (el.parentElement?.querySelector<HTMLElement>('.layers__edge')?.offsetHeight ?? 0) : 0
    const next = scrollToShow(
      { top: row.offsetTop, bottom: row.offsetTop + row.offsetHeight },
      { content: el.scrollHeight, shown: el.clientHeight, scrolled: el.scrollTop },
      mark,
    )
    if (next !== el.scrollTop) el.scrollTop = next
  }, [])

  // Keep the active row in view when another layer becomes active or the active one moves (the arrow keys
  // here, [ and ] anywhere, a new layer, a reorder), and when its name is opened for typing. Nothing else may
  // scroll the list from under the pointer, and a row that a press has just made active is only brought into
  // view: moved any further, the second click of a double-click would land on its neighbour.
  const activeIndex = rows.findIndex((layer) => layer.id === activeId)
  const renaming = renamingId !== null
  useEffect(() => {
    const el = list.current
    const ring = !!el && document.activeElement === el && el.matches(':focus-visible') && !pressing.current
    showActiveRow(renaming || ring)
  }, [activeId, activeIndex, renaming, showActiveRow])

  // Which edges cut the list off. Measured before the first paint and again whenever the rows, the room the
  // panel gives them (the window, the footer folding) or the scroll position change. A row in hand reaches
  // past the list while it is carried, so the list is measured once more when it is put down.
  const [edges, setEdges] = useState(NO_EDGES)
  const measureEdges = useCallback(() => {
    const el = list.current
    if (!el) return
    const next = listEdges({ content: el.scrollHeight, shown: el.clientHeight, scrolled: el.scrollTop })
    setEdges((was) => (was.above === next.above && was.below === next.below ? was : next))
  }, [])
  const carrying = drag !== null
  useLayoutEffect(measureEdges, [measureEdges, rows, carrying])
  useLayoutEffect(() => {
    const el = list.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measureEdges)
    observer.observe(el)
    return () => observer.disconnect()
  }, [measureEdges])

  /**
   * A finger or a pen held still on a row asks for the row's menu, as a right-click does. Chromium says so
   * itself with a `contextmenu` event; Safari on iPadOS sends none, so the press is timed here as well, and
   * whichever comes first opens the menu (review finding a11y-15).
   */
  const [{ hold, holdRow }] = useState(() => {
    /** The row the press being timed is on. */
    let row: ID | null = null
    const tracker = createLongPressTracker((at) => {
      const id = row
      if (!id) return
      // The finger lifts over the menu that has just opened under it: that release must not choose from it.
      const swallow = (click: Event) => {
        click.preventDefault()
        click.stopPropagation()
        forget()
      }
      const forget = () => {
        window.removeEventListener('click', swallow, true)
        window.removeEventListener('pointerdown', forget, true)
      }
      window.addEventListener('click', swallow, true)
      window.addEventListener('pointerdown', forget, true)
      activateForMenu(id)
      setMenu({ id, x: at.x, y: at.y })
    })
    return {
      hold: tracker,
      holdRow: (id: ID) => {
        row = id
      },
    }
  })
  const followHold = useCallback(
    (e: PointerEvent<HTMLElement>, id: ID) => {
      if (!hold.down(e.nativeEvent)) return
      holdRow(id)
      const onMove = (move: globalThis.PointerEvent) => hold.move(move)
      const onEnd = (end: globalThis.PointerEvent) => {
        hold.up(end)
        if (hold.holding()) return
        window.removeEventListener('pointermove', onMove, true)
        window.removeEventListener('pointerup', onEnd, true)
        window.removeEventListener('pointercancel', onEnd, true)
      }
      window.addEventListener('pointermove', onMove, true)
      window.addEventListener('pointerup', onEnd, true)
      window.addEventListener('pointercancel', onEnd, true)
    },
    [hold, holdRow],
  )
  useEffect(() => () => hold.cancel(), [hold])

  // In the 3D view the layer being worked on has the line of its sheet under its row. A press that makes another
  // layer the one worked on leaves the line of the layer before where it is, so that no row moves under the
  // pointer between the two clicks of a double click or under a held press; it goes when the pointer has left
  // the list, a finger's a moment after it lifts (sheetSolid.ts).
  useEffect(() => {
    const el = list.current
    const stop = followSheetLines(() => pressing.current)
    const onLeave = (e: globalThis.PointerEvent) => letSheetLinesGo(e.pointerType === 'mouse' ? 0 : SECOND_TAP_MS)
    el?.addEventListener('pointerleave', onLeave)
    return () => {
      stop()
      el?.removeEventListener('pointerleave', onLeave)
      letSheetLinesGo()
    }
  }, [])

  const onRowPointerDown = useCallback(
    (e: PointerEvent<HTMLElement>, id: ID) => {
      pressing.current = true
      holdSheetLines()
      if (e.button !== 0 || !(e.target instanceof Element)) return
      // Not on a control of the row, and not on the grip, where a still finger is about to drag the row.
      if (!e.target.closest('button, input, .layers__grip')) followHold(e, id)
      // The colour chip, the eye and the lock act on their row without changing which layer is being worked on.
      if (e.target.closest('.layers__quiet')) return
      // On a Mac, Ctrl-click is a right-click: the row's menu is on its way and makes the row active itself.
      if (IS_MAC && e.ctrlKey) return
      // A press on the options button opens its menu, one in the name field places the caret: neither picks
      // the row out of the layers in focus, and neither is a drag. The row is the active one from when its menu
      // opens: with the press of a mouse, but with the tap of a finger or a pen, whose press may be a held one
      // that only asks for the button's name (the row's options cell makes it active at that click).
      if (e.target.closest('button, input')) {
        if (e.target.closest('input')) activateLayer(id)
        else if (e.pointerType === 'mouse') activateForMenu(id)
        return
      }
      // With Cmd (Ctrl off macOS) the click ticks the row, with Shift the run of rows up to it. Neither picks the
      // row, and neither is a drag.
      if (IS_MAC ? e.metaKey : e.ctrlKey) {
        toggleTick(id)
        return
      }
      if (e.shiftKey) {
        tickRunTo(id)
        return
      }
      // Held, the press shows only this layer and the ones beneath it, and the row is not carried anywhere.
      const wasHeld = followLayerPress(e.nativeEvent, id, abandonDrag)
      const ui = useUI.getState()
      const standing = cutIn(ui, useDoc.getState().doc)
      if (standing && !standing.held && standing.above.includes(id)) {
        // A layer above the pinned cut is not on the stage, so a click cannot make it the one worked on: say so
        // when the press turns out to be a click (held, it shows the layer; dragged, it reorders as always).
        const { clientX, clientY, pointerId } = e
        const name = layers.find((l) => l.id === id)?.name ?? ''
        const release = (up: globalThis.PointerEvent) => {
          if (up.pointerId !== pointerId) return
          window.removeEventListener('pointerup', release, true)
          window.removeEventListener('pointercancel', release, true)
          const still = Math.hypot(up.clientX - clientX, up.clientY - clientY) < HOLD_SLOP
          if (up.type === 'pointerup' && still && !wasHeld()) useUI.getState().toast(aboveCutMessage(name, standing.name, standing.mates))
        }
        window.addEventListener('pointerup', release, true)
        window.addEventListener('pointercancel', release, true)
      } else {
        pickLayer(id)
        takeLayerInHand(id)
      }
      startDrag(e, id)
    },
    [startDrag, followHold, abandonDrag, layers],
  )

  const onRowContextMenu = useCallback((e: MouseEvent<HTMLElement>, id: ID) => {
    // While its name is being edited, a right-click is for the text (paste, spelling…).
    if (e.target instanceof Element && e.target.closest('input')) return
    e.preventDefault()
    // The browser's word for a long press that has been answered here already.
    if (hold.owns(e.timeStamp)) return
    hold.cancel()
    // The row is the active one from when its menu opens; a row above a pinned cut is not (layerOps.ts).
    activateForMenu(id)
    setMenu({ id, x: e.clientX, y: e.clientY })
  }, [hold])

  /**
   * True while the list holds focus that a pointer press put there. Such focus shows no ring, so it must
   * neither act on keys nor outlive the press (Backspace and Delete after a click on a row are the stage's then:
   * ./keyTakes.ts).
   * The kit lets go of it when the press ends; the release below also covers the one case the kit leaves
   * alone, a key struck during the press (Escape to abandon a drag), after which the browser counts the
   * focus as keyboard focus.
   */
  const pointerFocus = useRef(false)
  useEffect(() => {
    const el = list.current
    const release = () => {
      pressing.current = false
      window.setTimeout(() => {
        if (pointerFocus.current && el && document.activeElement === el) el.blur()
      }, 0)
    }
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    return () => {
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
    }
  }, [])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Keys typed into the name field or pressed on a row's buttons are theirs, and the list only acts on
    // keys while the keyboard brought the focus here (the ring on the active row).
    if (e.target !== e.currentTarget || pointerFocus.current) return
    const arrow = e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowDown' ? 'down' : null
    if (e.metaKey || e.ctrlKey) {
      // Mod+A ticks every layer while the keyboard is in the list (anywhere else it selects every shape).
      const mod = IS_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
      if (!mod || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'a') return
      tickAll()
    } else if (e.shiftKey && e.key === 'Enter' && !e.altKey) {
      // Shift+Enter renames, here as everywhere; Enter and F2 below do so in the list too.
      renameLayer(activeId)
    } else if (e.shiftKey) {
      // Shift with an arrow ticks a run: the row the keyboard leaves and the one it arrives at.
      if (e.altKey || !arrow) return
      setTick(activeId, true)
      stepActiveLayer(arrow)
      setTick(useUI.getState().activeLayerId, true)
    } else if (arrow) {
      if (e.altKey) nudgeActiveLayer(arrow)
      else stepActiveLayer(arrow)
    } else if (e.altKey) {
      return
    } else if (e.key === 'Home') {
      activateEndLayer('top')
    } else if (e.key === 'End') {
      activateEndLayer('bottom')
    } else if (e.key === 'Enter' || e.key === 'F2') {
      renameLayer(activeId)
    } else if (e.key === ' ') {
      toggleTick(activeId)
    } else if (e.key === 'Escape') {
      // Escape unticks all before it does anything else; with nothing ticked it leaves the list, as it did (the
      // kit takes the key and lets go of the list: ui/kit/focus.ts). While a cut is pinned the status bar says
      // "Esc shows everything.", so the press is not spent on leaving: the list lets go of the keyboard itself,
      // and the same key goes on to Escape's own order on the stage (`tool.cancel`).
      const does = escapeInList(useTicks.getState().ids.length, useUI.getState().layerCutId !== null)
      if (does !== 'untick') {
        if (does === 'leave-and-go-on') e.currentTarget.blur()
        return
      }
      tickNone()
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      deleteLayerByKey(activeId)
    } else {
      return
    }
    e.preventDefault()
    e.stopPropagation()
  }

  return (
    <>
      <TickAllBox total={rows.length} end={rowEnd} />
      {/* What shows of the list: the marks of a cut edge are drawn on this, over the rows and out of the pointer's way. */}
      <div
        className="layers__window"
        data-more-above={edges.above || undefined}
        data-more-below={edges.below || undefined}
      >
        <div
          ref={list}
          // A grid, not a list: the list has keys of its own (arrows change the active layer), which a screen
          // reader only hands to a widget. The active layer is the row it points at (review finding a11y-21).
          role="grid"
          aria-activedescendant={activeIndex >= 0 ? layerRowId(activeId) : undefined}
          tabIndex={0}
          // Joins the kit's focus rules: a click does not leave the keyboard here, Tab does, Esc gives it back.
          data-k-control=""
          aria-label="Layers, top layer first"
          className={cx('layers__list', drag && 'is-reordering')}
          onKeyDown={onKeyDown}
          onFocus={(e) => {
            if (e.target !== e.currentTarget) return
            pointerFocus.current = !e.currentTarget.matches(':focus-visible')
            // The keyboard has arrived and its ring is on the active row: out from under a mark with it.
            if (!pointerFocus.current && !pressing.current) showActiveRow(true)
          }}
          onBlur={(e) => {
            if (e.target === e.currentTarget) pointerFocus.current = false
          }}
          onScroll={measureEdges}
        >
          {rows.map((layer, index) => {
            const dragging = drag?.id === layer.id
            return (
              <LayerRow
                key={layer.id}
                layer={layer}
                active={layer.id === activeId}
                ticked={tickedIds.includes(layer.id)}
                ground={layer.id === groundId}
                alone={layer.id === aloneId}
                focus={rowFocus(focusIds, layer.id)}
                focused={focusIds.length}
                // A layer the cut has taken away, or one that is hidden in this window, is neither faded nor waiting for the zoom.
                dive={cut?.above.includes(layer.id) || hiddenHereIds.includes(layer.id) ? null : rowDive(ghostIds, waitingIds, layer.id)}
                hiddenHere={rowHiddenHere(layer, aloneId, hiddenHereIds)}
                cut={rowCut(cut?.layerId ?? null, cut?.above ?? NO_LAYERS, layer.id)}
                cutRule={cut?.top === layer.id && cut.above.length > 0}
                cutMates={cut?.layerId === layer.id ? cut.mates : undefined}
                floor={floors.get(layer.id) ?? null}
                count={counts[layer.id] ?? 0}
                selected={selected[layer.id] ?? 0}
                shown={shown ? (shown[layer.id] ?? 0) : null}
                renaming={layer.id === renamingId}
                dragging={dragging}
                // The row in hand follows the pointer; the rows between its old and new place step aside.
                shift={!drag ? 0 : dragging ? drag.offset : stepAside(index, drag.from, drag.to) * drag.pitch}
                listRef={list}
                onPointerDown={onRowPointerDown}
                onContextMenu={onRowContextMenu}
              />
            )
          })}
          {drag && (
            <div
              className={cx('layers__drop', drag.to === drag.from && 'is-home')}
              style={{ top: drag.slotTop, height: drag.slotHeight }}
              aria-hidden="true"
            />
          )}
        </div>
        {/* Paint only: the list scrolls by wheel, finger and keys, and the row under a mark takes the click. */}
        <span className="layers__edge layers__edge--above" aria-hidden="true">
          <EdgeArrow up />
        </span>
        <span className="layers__edge layers__edge--below" aria-hidden="true">
          <EdgeArrow />
        </span>
      </div>
      <TickBar listRef={list} />
      <ContextMenu items={menuItems} position={menu} onClose={() => setMenu(null)} label="Layer options" />
    </>
  )
}
