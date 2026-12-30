import { backgroundOf, settingsInside } from '../model/backgroundOf'
import { contentOf, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, ID } from '../model/types'
import { checkSteps, CheckStopped } from './checkBound'
import type { CheckSteps } from './checkBound'
import { MOST_IDS_SHOWN } from './fields'
import { inkOfShapes, unreadFound, unreadNames } from './namesRead'
import type { UnreadName, UnreadShape } from './namesRead'

/**
 * What the answer of a batch says of the names that it left in a colour that cannot be read: the sentence of the
 * check (./namesRead.ts), once for the batch, with how many more there are.
 */

/** The operations that give a name its colour, or change what it stands on. */
const COLOURS = new Set(['addShape', 'updateShape', 'updateWhere', 'setSettings', 'connect', 'updateConnector'])

/** The most steps of the walks for that sentence, in the steps of ./checkBound.ts: about a fifth of a second. */
export const UNREAD_STEPS_AT_MOST = 20_000_000

interface Placed {
  name: UnreadName
  diagram: ID | undefined
  background: string
}

const idOf = (name: UnreadName): ID => ('shape' in name ? name.shape.id : name.connector.id)

/** The same name in the same colour on the same ground. */
const keyOf = ({ name, diagram }: Placed): string => JSON.stringify([diagram ?? null, 'shape' in name, idOf(name), name.ink, name.on])

/** The names of every diagram that cannot be read, as many as are found before the steps are spent. */
function everyUnread(flat: ArchDocument, steps: CheckSteps): Placed[] {
  const found: Placed[] = []
  const lookIn = (open: ArchDocument, diagram: ID | undefined): void => {
    for (const name of unreadNames(open, steps)) found.push({ name, diagram, background: backgroundOf(open) })
  }
  try {
    lookIn(flat, undefined)
    for (const sub of Object.values(subDiagramsOf(flat))) lookIn({ ...flat, ...contentOf(sub), settings: settingsInside(flat.settings, sub), diagrams: undefined }, sub.id)
  } catch (stop) {
    if (!(stop instanceof CheckStopped)) throw stop
  }
  return found
}

/** The sentence for the names that cannot be read after a batch and stood otherwise before it; undefined where there is none. */
export function namesUnreadAtEnd(start: ArchDocument, end: ArchDocument, ops: readonly unknown[]): string | undefined {
  if (!ops.some((op) => COLOURS.has((op as { op: string }).op))) return undefined
  const steps = checkSteps(UNREAD_STEPS_AT_MOST)
  const now = everyUnread(end, steps)
  if (now.length === 0) return undefined
  const before = new Set(everyUnread(start, checkSteps(UNREAD_STEPS_AT_MOST)).map(keyOf))
  const news = now.filter((one) => !before.has(keyOf(one)))
  if (news.length === 0) return undefined
  const [{ name, diagram, background }, ...more] = news
  if (more.length === 0) return unreadFound(name, background, diagram)
  const together = !steps.spent && news.length <= MOST_IDS_SHOWN && news.every((one) => 'shape' in one.name && one.diagram === diagram)
  if (together) {
    const ids = news.map((one) => (one.name as UnreadShape).shape.id)
    return unreadFound(name, background, diagram, { said: `So it is with ${more.length} more: ${ids.slice(1).join(', ')}.`, operation: inkOfShapes(ids, diagram) })
  }
  return `${unreadFound(name, background, diagram)} So it is with ${steps.spent ? 'at least ' : ''}${more.length} more: the check gives the operation for each.`
}
