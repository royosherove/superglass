import { flagKey } from '../../flags/flagRules'
import type { ID } from '../../model/types'
import { aProgramActs } from '../../remote/byProgram'
import { historyStep, useDoc } from '../../store/docStore'
import { clearFlag, dropFlagsOfGone, dropUndoneFlags, useFlags } from '../../store/flags'
import { useUI } from '../../store/uiStore'
import type { Selection } from '../../model/types'
import { openWay } from '../../visited/standing'
import { STEP_FLAGS } from './StepFlag'

/**
 * How a flag goes by the person's own hand, heard here and in no other file: a flagged item that the person
 * selects (a click, Tab, a selection box, Select all, the finder's going), a flagged loop that the person picks,
 * a press on the stage that ends with a flagged item selected or picked (so a click on a shape that is selected
 * already takes its flag), a press on a
 * flagged step's row, an Undo that puts a flagged item back as it was, and an item that is removed. What a
 * program selects (an agent pointing at what it changed) takes no flag.
 *
 * NOTHING LISTENS WHILE NOTHING IS FLAGGED: a page nobody else changed runs none of this.
 */

/** Takes the flags off shapes and connectors of the open diagram, and off the loop of it that is picked (`loopId`), where one is. */
function clearItems(nodeIds: readonly ID[], edgeIds: readonly ID[], loopId: ID | null = null): void {
  const doc = useDoc.getState().doc
  const way = openWay(doc)
  const keys = [...nodeIds.map((id) => flagKey({ kind: 'shape', id, way })), ...edgeIds.map((id) => flagKey({ kind: 'connector', id, way }))]
  clearFlag(doc.id, loopId === null ? keys : [...keys, flagKey({ kind: 'loop', id: loopId, way })])
}

/** What came into the selection by a person's doing takes its flag. */
function onSelection(now: Selection, was: Selection): void {
  if (now === was || aProgramActs()) return
  clearItems(
    now.nodeIds.filter((id) => !was.nodeIds.includes(id)),
    now.edgeIds.filter((id) => !was.edgeIds.includes(id)),
  )
}

/** A loop that a person picks (a click on its line, the walk of the flags) takes its flag. */
function onPick(now: ID | null, was: ID | null): void {
  if (now === was || now === null || aProgramActs()) return
  clearItems([], [], now)
}

/** A person's press on the stage has ended: whatever is selected or picked then takes its flag, also what was so before the press. */
function onPressEnd(event: PointerEvent): void {
  if (aProgramActs() || !(event.target instanceof HTMLCanvasElement)) return
  const { selection, pickedHomeLoopId } = useUI.getState()
  clearItems(selection.nodeIds, selection.edgeIds, pickedHomeLoopId)
}

/** A press on a flagged step's row, or the keyboard arriving at it, takes the row's flags (./StepFlag.tsx names them on the row's flag). */
function onRow(event: Event): void {
  if (aProgramActs() || !(event.target instanceof Element)) return
  const keys = event.target.closest('[role="option"]')?.querySelector<HTMLElement>(`[${STEP_FLAGS}]`)?.getAttribute(STEP_FLAGS)
  if (keys) clearFlag(useDoc.getState().doc.id, keys.split(' '))
}

function listen(): () => void {
  const stops = [
    useUI.subscribe((state, previous) => {
      onSelection(state.selection, previous.selection)
      onPick(state.pickedHomeLoopId, previous.pickedHomeLoopId)
    }),
    useDoc.subscribe((state, previous) => {
      if (state.doc === previous.doc) return
      if (historyStep() === 'undo') dropUndoneFlags(previous.doc, state.doc)
      else dropFlagsOfGone(state.doc)
    }),
  ]
  window.addEventListener('pointerup', onPressEnd, true)
  window.addEventListener('click', onRow, true)
  window.addEventListener('focusin', onRow, true)
  return () => {
    for (const stop of stops) stop()
    window.removeEventListener('pointerup', onPressEnd, true)
    window.removeEventListener('click', onRow, true)
    window.removeEventListener('focusin', onRow, true)
  }
}

let stop: (() => void) | null = null
let watching = false

/** Listens to the person's hand for as long as any drawing of the page has a flag, and not a moment longer. Called once, where the commands are made. */
export function listenWhileFlagged(): void {
  if (watching) return
  watching = true
  useFlags.subscribe((state) => {
    const flagged = Object.keys(state.runs).length > 0
    if (flagged && !stop) stop = listen()
    else if (!flagged && stop) {
      stop()
      stop = null
    }
  })
}
