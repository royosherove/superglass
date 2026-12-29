import { toast } from '../../commands/context'
import { inFactory } from '../../commands/interface'
import type { CommandDef } from '../../commands/meta'
import { getCommand, registerCommands } from '../../commands/registry'
import type { CommandGroup } from '../../commands/registry'
import type { ID, NodeItem } from '../../model/types'
import { SELECT_A_SHAPE } from '../../runDebug/words'
import { takesPoint } from '../../startEnd/points'
import type { Which } from '../../startEnd/points'
import { wordOn } from '../../startEnd/press'
import { HINT, isNoPlace, KEYWORDS, pressTitle, removedThoughRead } from '../../startEnd/words'
import { useDoc } from '../../store/docStore'
import { shapeOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { POINT_COMMANDS } from './ids'
import { pointsOnPage, pressOnPage } from './onPage'

/**
 * The commands of a start point and an end point (./ids.ts names them), for any shape: each sets its point on
 * the selected shapes, or removes it where every one of them is one already. IN BOTH INTERFACES, and a sign
 * alone: a press writes the shapes' `startPoint` or `endPoint` in one Undo step and changes no run.
 */

/** The selected shapes of the open diagram, and those of them that can be a point (every shape but a text and a note). */
function inHand(): { selected: NodeItem[]; shapes: ID[] } {
  const { doc } = useDoc.getState()
  const selected = useUI.getState().selection.nodeIds.flatMap((id) => doc.nodes[id] ?? [])
  return { selected, shapes: selected.filter(takesPoint).map((node) => node.id) }
}

/** What the command is called right now: what a press will do for the selection. */
function titleNow(which: Which): string {
  const { shapes } = inHand()
  // With nothing to mark the drawing is asked nothing: the title is read again at every change of it, a drag's every move.
  if (shapes.length === 0) return pressTitle(which, 0, false)
  const points = pointsOnPage()
  return pressTitle(which, shapes.length, shapes.every((id) => points.get(id)?.[which] != null))
}

/** What the selected shapes that can be no point are, in the words of the reason: "A text", "A note", or both. */
function whatTheyAre(selected: readonly NodeItem[]): string {
  const texts = selected.some((node) => node.kind === 'text')
  const notes = selected.some((node) => node.kind === 'note')
  return texts && notes ? 'A text or a note' : notes ? 'A note' : 'A text'
}

/** Why no point can be set or removed, or nothing when one can: an instruction. */
function whyNot(): string | undefined {
  const { selected, shapes } = inHand()
  if (selected.length === 0) return SELECT_A_SHAPE
  return shapes.length === 0 ? isNoPlace(whatTheyAre(selected)) : undefined
}

/** The one line a message names a shape by: the name that the stage draws. */
function nameOf(id: ID): string {
  const { doc } = useDoc.getState()
  return shapeOnStage(doc, doc.nodes[id]).label.replace(/\s+/g, ' ').trim()
}

/**
 * Sets the point on the selected shapes or removes theirs, in one Undo step. A SET SAYS NOTHING ON THE PAGE (as
 * a breakpoint's): the flag says it. A remove speaks only where the drawing goes on reading a shape as that
 * point: the app's own sentence still names it, and the message says how the flag comes back.
 */
function press(which: Which): void {
  const { shapes } = inHand()
  const { sets, fields, stillRead } = pressOnPage(shapes, which)
  useDoc.getState().updateNodes([...fields.keys()], (node) => wordOn(which, fields.get(node.id)))
  if (!sets && stillRead > 0) toast(removedThoughRead(which, shapes.length, stillRead, nameOf(shapes[0])))
}

/** Where the commands are filed: with the run's commands in AI factory, with the data flow's in Basic (as a breakpoint's). */
function filedUnder(): CommandGroup {
  return inFactory() ? 'Factory' : 'Flow'
}

/**
 * A command's title and its group are fixed texts in the registry. What a press does follows the selection and
 * the drawing, and where the commands are filed follows the interface: each is registered again, in its place
 * and with everything else as it was, whenever one of them turns (as a breakpoint's is), so that the menu's
 * row, the list of commands and the sheet of keys say one thing.
 */
function registerAnew(): void {
  const group = filedUnder()
  const turned = POINT_COMMANDS.flatMap(([id, which]) => {
    const registered = getCommand(id)
    if (!registered) return []
    const title = titleNow(which)
    return registered.title === title && registered.group === group ? [] : [{ ...registered, title, group }]
  })
  if (turned.length > 0) registerCommands(turned)
}

useUI.subscribe((state, prev) => {
  if (state.selection !== prev.selection || state.appMode !== prev.appMode) registerAnew()
})
useDoc.subscribe((state, prev) => {
  if (state.doc !== prev.doc) registerAnew()
})

export function startEndCommands(): CommandDef[] {
  const group = filedUnder()
  return POINT_COMMANDS.map(([id, which]) => ({
    id,
    // What a press will do for the selection, and the title says so: `registerAnew`.
    title: titleNow(which),
    group,
    keywords: KEYWORDS[which],
    run: () => press(which),
    enabled: () => whyNot() === undefined,
    meta: { hint: HINT[which], unavailable: whyNot },
  }))
}
