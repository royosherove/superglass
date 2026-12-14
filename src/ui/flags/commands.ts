import { currentDoc, selectFromKeyboard, toast } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { loopEnds, standsOnStage } from '../../flags/flagRules'
import type { Stands } from '../../flags/flagRules'
import type { Changed } from '../../flags/whatChanged'
import { changeSaid, CLEAR_HINT, CLEAR_TITLE, clearedSaid, FLAG_KEYWORDS, NEXT_HINT, NEXT_TITLE, NOTHING_FLAGGED } from '../../flags/words'
import type { ID } from '../../model/types'
import { clearFlag, clearFlags, flagsOf } from '../../store/flags'
import { useUI } from '../../store/uiStore'
import { goToItems } from '../visited/go'
import { FLAGS_CLEAR, FLAGS_NEXT } from './ids'
import { listenWhileFlagged } from './listen'

/**
 * The two commands of the flags on what others changed (./ids.ts names them), in both interfaces: one walks
 * the changes one by one, one takes every flag off the drawing in front. The red chip at the top of the stage
 * (./FlagCount.tsx) runs the same two.
 */

/**
 * Goes to a shape as the finder does (../find/go.ts: selected and framed with its surroundings, ringed where
 * nothing may be selected). The finder's going reads the stage's rig: it is fetched when the walk first goes,
 * so that the table of commands stands where there is no stage. `said`: what the walk says with the going; the
 * going says it itself, in one message with why the shape was not selected where it was not.
 */
function goToShape(id: ID, said?: Said): void {
  void import('../find/go').then(({ goToItem }) => goToItem(id, said))
}

/** A sentence of the walk in its two lengths: whole, and short where more words follow it in one message. */
type Said = (short?: boolean) => string

function anyFlag(): boolean {
  return flagsOf(currentDoc().id).length > 0
}

/**
 * Goes to a flagged shape, connector or loop where the stage can, and answers whether it went. In the open
 * diagram, on a shown layer: a shape always (the finder's going brings it into view, and rings it where nothing
 * may be selected), a connector only where selecting is allowed, and a loop there too: it is picked as a click on
 * its line picks it. In another diagram of the drawing: as a search's door goes there (../visited/go.ts: into its
 * diagram by the way of shapes, lit alone, and one "Go back" returns; a loop by its two shapes), which does not
 * go in front of a room. `said`: what the walk says with a going (a decision's sentence): it is
 * said where the walk went, by the shape's own going where a shape of the open diagram is gone to.
 */
function wentTo(changed: Changed, stands: Stands, said?: Said): boolean {
  const { kind, id, way } = changed
  if (stands === 'here' && kind === 'shape') {
    goToShape(id, said)
    return true
  }
  const nodeIds = kind === 'shape' ? [id] : kind === 'loop' ? loopEnds(changed, currentDoc()) : []
  const went = stands === 'here' ? pickedLine(changed) : (stands === 'inside' || stands === 'elsewhere') && goToItems({ way, nodeIds, edgeIds: kind === 'connector' ? [id] : [] })
  if (went && said) toast(said())
  return went
}

/** Selects a connector of the open diagram, or picks a loop of it, where selecting is allowed, and answers whether it did: not in front of a room. */
function pickedLine({ kind, id }: Changed): boolean {
  if (useUI.getState().presenting) return false
  if (kind === 'loop') useUI.getState().pickHomeLoop(id)
  else selectFromKeyboard([], [id])
  return true
}

/** The change as the walk goes to it: a decision, which has no place of its own on the stage, as the shape or the connector that it is first about. */
function whereItShows(changed: Changed): Changed {
  return changed.about ? { ...changed, ...changed.about } : changed
}

/**
 * Goes to the next thing somebody else changed, in the order the changes arrived, and takes its flag: a shape
 * or a connector is brought into view and selected and a loop is picked, in its own diagram where that is not the open one; a
 * change with no place on the stage (what was removed, a step, a what-if, a layer, an item of a hidden layer)
 * is said in one sentence. A decision is said so too, and the walk goes to what it is about: the shape alone
 * would not say why. So the count comes to nought by walking.
 */
function goToNextFlag(): void {
  const doc = currentDoc()
  const flag = flagsOf(doc.id)[0]
  if (!flag) return
  const shows = whereItShows(flag.changed)
  const said: Said = (short) => changeSaid(flag.changed, flag.by, standsOnStage(flag.changed, doc), short)
  if (!wentTo(shows, standsOnStage(shows, doc), shows === flag.changed ? undefined : said)) toast(said())
  clearFlag(doc.id, [flag.key])
}

function clearAll(): void {
  toast(clearedSaid(clearFlags(currentDoc().id)), 'success')
}

export function flagCommands(): CommandDef[] {
  listenWhileFlagged()
  // Filed with the menu's rows, at the foot of Edit > Select. No key yet: the lead gives the chords.
  const shared: Pick<CommandDef, 'group' | 'keywords' | 'enabled'> = { group: 'Edit', keywords: FLAG_KEYWORDS, enabled: anyFlag }
  return [
    { ...shared, id: FLAGS_NEXT, title: NEXT_TITLE, run: goToNextFlag, meta: { hint: NEXT_HINT, unavailable: NOTHING_FLAGGED } },
    { ...shared, id: FLAGS_CLEAR, title: CLEAR_TITLE, run: clearAll, meta: { hint: CLEAR_HINT, unavailable: NOTHING_FLAGGED } },
  ]
}
