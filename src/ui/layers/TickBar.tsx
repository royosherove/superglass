import { Eye, EyeOff, Lock, LockOpen, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useLayoutEffect, useReducer, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ariaKeyShortcut, Button, Checkbox, cx, IconButton, Tooltip } from '../kit'
import { chordOf, runOr, useRegistryVersion } from '../rail/run'
import { FOCUS_ON_THESE } from './focusWords'
import {
  aloneByAsking,
  deleteTickedRefusal,
  headTick,
  mergeRefusal,
  showingLabel,
  showingOnly,
  shownAloneIds,
  tickAllLabel,
  tickAllSummary,
  tickedLayers,
  tickedSummary,
} from './layerMath'
import {
  deleteTicked,
  mergeTicked,
  setTickedVisible,
  showAllLayers,
  showOnlyTicked,
  toggleTickedLocked,
} from './tickedOps'
import { setSheetRows, SHEET_ROWS, SHEET_ROWS_OFF_TOOLTIP, SHEET_ROWS_TOOLTIP, useSheetRows } from './sheetSolid'
import { tickAll, tickNone, useTicks } from './ticks'

/**
 * The box above the list: ticks every layer or none, and shows a dash while some are ticked. The words beside
 * it say how many ("3 of 8"). It stands in the column of the rows' own boxes, as the head of that column.
 * `end`: what ends its row, at the right, after "Sheet sliders" where that stands.
 */
export function TickAllBox({ total, end }: { total: number; end?: ReactNode }) {
  const ticked = useTicks((s) => s.ids.length)
  const state = headTick(ticked, total)
  // Sheets are drawn in the 3D view only: so are their sliders, and the switch that puts one under every row.
  const spatial = useUI((s) => s.viewMode === '3d')
  const every = useSheetRows((s) => s.every)
  return (
    <div className="layers__ticks" data-layers="tick-all">
      <Tooltip content={state === 'all' ? 'Untick all layers' : 'Tick all layers'}>
        <span className="layers__tickbox">
          <Checkbox
            className="layers__tick"
            checked={state === 'all'}
            indeterminate={state === 'some'}
            onChange={(on) => (on ? tickAll() : tickNone())}
            label={tickAllLabel(ticked, total)}
            aria-label={tickAllSummary(ticked, total)}
          />
        </span>
      </Tooltip>
      {spatial && (
        <Tooltip content={every ? SHEET_ROWS_OFF_TOOLTIP : SHEET_ROWS_TOOLTIP}>
          <Button
            size="sm"
            variant="ghost"
            className="layers__sheet-rows"
            data-layers="sheet-sliders"
            icon={<SlidersHorizontal />}
            aria-pressed={every}
            onClick={() => setSheetRows(!every)}
          >
            {SHEET_ROWS}
          </Button>
        </Tooltip>
      )}
      {end && <span className="layers__ticks-end">{end}</span>}
    </div>
  )
}

/** A button of the bar that runs a command and says, while it cannot, why not. It stays reachable either way. */
function BarButton({
  command,
  run,
  label,
  tooltip,
  reason,
  pressed,
}: {
  command: string
  run: () => void
  label: string
  /** What the button does, in a sentence. */
  tooltip: string
  /** Why it cannot run right now (null: it can). */
  reason?: string | null
  pressed?: boolean
}) {
  const chord = chordOf(command)
  return (
    <Tooltip content={reason ?? tooltip} shortcut={chord}>
      <Button
        size="sm"
        className={cx('layers__act', pressed && 'is-on')}
        aria-pressed={pressed}
        aria-disabled={reason ? true : undefined}
        // The chord is in the tooltip, not in the label (six buttons share a line): said here for a screen reader.
        aria-keyshortcuts={chord ? ariaKeyShortcut(chord) : undefined}
        data-layers={command}
        onClick={() => {
          if (!reason) runOr(command, run)
        }}
      >
        {label}
      </Button>
    </Tooltip>
  )
}

/**
 * What can be done to the ticked layers, at the foot of the list: show only those, merge them, hide, show, lock
 * and delete them. It appears with the first tick. While the layers "Show only these" was asked for are alone it
 * says so, with the way back, whether or not anything is still ticked. A layer that solo left on its own (the
 * eye's Alt-click, Shift+S) brings no bar: a person who ticks nothing meets nothing new here.
 *
 * Nothing slides under a pointer that is on the bar. When a button here leaves nothing to say (Merge and Delete
 * untick what they worked on, "Show all" ends what it named), the bar keeps its place, empty, until the pointer
 * has left it; folded at once, it would put the footer under the pointer, and the next click, or the tooltip of
 * whatever arrived there, would belong to something that was not there a moment before.
 *
 * Nor is the keyboard left nowhere. A button pressed with Enter or Space may go with what it did (Merge, Delete,
 * "Show all"); the keyboard then goes to the first button still in the bar, or to the list (`listRef`), where
 * the layer that work carries on with has the ring, as it goes back to the list after a rename.
 */
export function TickBar({ listRef }: { listRef: RefObject<HTMLElement | null> }) {
  // The shortcuts in the tooltips come from the registry: follow it when commands are registered late.
  useRegistryVersion()
  const layers = useDoc((s) => s.doc.layers)
  const ids = useTicks((s) => s.ids)
  const several = useTicks((s) => s.alone)
  const restore = useUI((s) => s.soloRestore)

  const ticked = tickedLayers(layers, ids)
  const alone = shownAloneIds(layers, restore, several)
  /** The layers alone are the ones "Show only these" was asked for: "Show all" gives back what was visible before. */
  const asked = aloneByAsking(layers, restore, several)
  const showing = alone !== null && alone.length < layers.length && (asked || ticked.length > 0)
  const empty = ticked.length === 0 && !showing

  const bar = useRef<HTMLDivElement>(null)
  /** True while the pointer is on the bar (a finger is not: it has lifted before its tap is acted on). */
  const [inside, setInside] = useState(false)
  /** Where the bar's lower edge was when it last had something to say, and how tall it was. */
  const room = useRef({ height: 0, bottom: 0 })
  useLayoutEffect(() => {
    const el = bar.current
    if (!el) return
    if (empty) {
      // Held: its lower edge stays where it was, so it also takes the room of rows that went (merged, deleted).
      el.style.height = `${Math.max(room.current.height, room.current.bottom - el.offsetTop)}px`
    } else {
      el.style.height = ''
      room.current = { height: el.offsetHeight, bottom: el.offsetTop + el.offsetHeight }
    }
  })

  /** True from a press of a button of the bar with the keyboard on it (its ring showing) until that press is drawn. */
  const byKeyboard = useRef(false)
  const [, drawn] = useReducer((n: number) => n + 1, 0)
  useLayoutEffect(() => {
    if (!byKeyboard.current) return
    byKeyboard.current = false
    // The button went with what it did and took the keyboard with it: hand it on rather than leave it nowhere.
    const at = document.activeElement
    if (at && at !== document.body) return
    const next = bar.current?.querySelector<HTMLElement>('[data-layers="ticked-actions"] button') ?? listRef.current
    next?.focus()
  })

  if (empty && !inside) return null

  const onlyThese = showingOnly(layers, restore, ids, several)
  const allLocked = ticked.every((l) => l.locked)
  const noneShows = ticked.every((l) => !l.visible)
  const allShow = ticked.every((l) => l.visible)
  const deleteWhy = deleteTickedRefusal(layers, ids)

  return (
    <div
      ref={bar}
      className="layers__bar"
      data-layers="tick-bar"
      data-held={empty || undefined}
      onPointerEnter={() => setInside(true)}
      onPointerLeave={() => setInside(false)}
      onClick={(e) => {
        // A click the keyboard made (Enter, Space) on a button that shows its ring. It comes by here after the
        // button has done its work and before that is drawn: drawing once more with it means the keyboard is
        // looked after in that very drawing. (Noted on the way down instead, it would be drawn, and forgotten,
        // before the button had done anything: the browser lets React draw between the two.)
        if (!(e.target instanceof Element) || !e.target.closest('button')?.matches(':focus-visible')) return
        byKeyboard.current = true
        drawn()
      }}
    >
      {ticked.length > 0 && (
        <div className="layers__bar-line" role="group" aria-label={tickedSummary(ticked.length)} data-layers="ticked-actions">
          <BarButton
            command="layer.showOnlyTicked"
            run={showOnlyTicked}
            label={FOCUS_ON_THESE}
            tooltip={onlyThese ? 'Only the ticked layers are showing. Again to bring the others back' : 'Hide every layer but the ticked ones'}
            reason={layers.length < 2 ? 'This is the only layer of the diagram' : null}
            pressed={onlyThese}
          />
          <BarButton
            command="layer.merge"
            run={() => mergeTicked()}
            label="Merge"
            tooltip="Merge the ticked layers into the topmost of them, which keeps its name"
            reason={mergeRefusal(layers, ids)}
          />
          <span className="layers__bar-gap" />
          <IconButton
            size="sm"
            icon={<EyeOff />}
            label={noneShows ? 'The ticked layers are hidden already' : 'Hide the ticked layers'}
            shortcut={chordOf('layer.hideTicked')}
            aria-disabled={noneShows || undefined}
            data-layers="layer.hideTicked"
            onClick={() => {
              if (!noneShows) runOr('layer.hideTicked', () => setTickedVisible(false))
            }}
          />
          <IconButton
            size="sm"
            icon={<Eye />}
            label={allShow ? 'The ticked layers are showing already' : 'Show the ticked layers'}
            shortcut={chordOf('layer.showTicked')}
            aria-disabled={allShow || undefined}
            data-layers="layer.showTicked"
            onClick={() => {
              if (!allShow) runOr('layer.showTicked', () => setTickedVisible(true))
            }}
          />
          <IconButton
            size="sm"
            icon={allLocked ? <LockOpen /> : <Lock />}
            label={allLocked ? 'Unlock the ticked layers' : 'Lock the ticked layers'}
            shortcut={chordOf('layer.lockTicked')}
            data-layers="layer.lockTicked"
            onClick={() => runOr('layer.lockTicked', toggleTickedLocked)}
          />
          <IconButton
            size="sm"
            className="layers__act--danger"
            icon={<Trash2 />}
            label={deleteWhy ?? 'Delete the ticked layers'}
            shortcut={chordOf('layer.deleteTicked')}
            aria-disabled={deleteWhy ? true : undefined}
            data-layers="layer.deleteTicked"
            onClick={() => {
              if (!deleteWhy) runOr('layer.deleteTicked', deleteTicked)
            }}
          />
        </div>
      )}
      {/* Under the buttons, not over them: "Show only these" stays under the pointer that turns it on and off. */}
      {showing && (
        <div className="layers__bar-line" role="status" data-layers="showing">
          <span className="layers__bar-text">{showingLabel(alone.length, layers.length)}</span>
          <BarButton
            command="layer.showAll"
            run={showAllLayers}
            label="Show all"
            tooltip={asked ? 'Bring back the layers that were showing before' : 'Show every layer'}
          />
        </div>
      )}
    </div>
  )
}
