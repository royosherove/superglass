import { bandSaysBend, bendBandInHand, straightenBandInHand } from '../../scene/handles/bandBow'
import { useHandleState } from '../../scene/handles/handleStore'
import { currentDoc } from '../context'
import type { CommandDef } from '../meta'
import { directionVector } from '../screenAxes'
import type { ScreenDirection } from '../screenAxes'
import { BIG_NUDGE, DIRECTIONS, nudgeStep } from './edit'
import { BEND_REMOVE_TITLE, bendMoveTitle, DRAG_DOT_FIRST } from './sankeyWords'

/**
 * The keys of the dot of a band of a Sankey in hand (src/scene/handles/bandBow.ts): the arrow keys move the bend
 * as far across the flow as they point that way on the screen, one step of a nudge, with Shift five; Delete and
 * Backspace straighten the band while its connector says a bend, and do not delete it. Each can run only while
 * the dot is in hand, so the keys do what they did otherwise.
 */

const dotInHand = (): boolean => useHandleState.getState().bandDotInHand !== null

function bentBandInHand(): boolean {
  const edgeId = useHandleState.getState().bandDotInHand
  return edgeId !== null && bandSaysBend(currentDoc(), edgeId)
}

/** A bend above nought is toward +z: an arrow that points along the flow moves nothing. */
function move(direction: ScreenDirection, factor: number): void {
  bendBandInHand(directionVector(direction).z * nudgeStep(currentDoc()) * factor)
}

const moveCommand = (direction: ScreenDirection, key: string, big: boolean): CommandDef => ({
  id: `sankey.bend.${big ? 'nudgeBig' : 'nudge'}.${direction}`,
  title: bendMoveTitle(direction, big),
  group: 'Edit',
  keys: [big ? `Shift+${key}` : key],
  hidden: true,
  repeat: true,
  run: () => move(direction, big ? BIG_NUDGE : 1),
  enabled: dotInHand,
  meta: { unavailable: DRAG_DOT_FIRST },
})

/**
 * Heard before the keys of a connector, of the point of a loop and of the selection: while the dot of a band is
 * in hand the arrow keys are its own, and so are Delete and Backspace while its connector says a bend.
 */
export function sankeyBendKeyCommands(): CommandDef[] {
  return [
    { id: 'sankey.bend.remove', title: BEND_REMOVE_TITLE, group: 'Edit', keys: ['Backspace', 'Delete'], hidden: true, run: straightenBandInHand, enabled: bentBandInHand, meta: { unavailable: DRAG_DOT_FIRST } },
    ...DIRECTIONS.map(({ id, key }) => moveCommand(id, key, false)),
    ...DIRECTIONS.map(({ id, key }) => moveCommand(id, key, true)),
  ]
}
