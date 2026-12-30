import { notationTurns } from '../../model/notations'
import type { NotationTurns } from '../../model/notations'
import { diagramsById } from '../../model/phases'
import type { ArchDocument } from '../../model/types'
import { currentDoc, keyHint, toast, untoast } from '../context'
import { layDrawing } from '../layDrawing'
import type { CommandDef } from '../meta'
import { NOTHING_TO_WRITE, noneTurns, WRITE_AS, WRITE_REFUSED, writeAsCommand, writtenSaid } from './writeAsWords'
import type { WrittenAs } from './writeAsWords'

/**
 * "Write as a C4 model" and its neighbours: commands that run the operation `setNotation` (api/ops.ts) on every
 * diagram of the drawing, as one step of Undo, and say how many shapes turned and why others stay. They are rows
 * of the list of commands and of View > Notation, and the notation that the drawing is written in is ticked.
 * The operations are loaded when a row is run, not with the page.
 */

/** What each row would turn, for each drawing it was asked of: a drawing is walked once, and the list of commands asks at every key. */
const found = new WeakMap<ArchDocument, Map<WrittenAs, NotationTurns>>()

function wouldTurn(to: WrittenAs): NotationTurns {
  const drawing = currentDoc()
  const of = found.get(drawing) ?? new Map<WrittenAs, NotationTurns>()
  found.set(drawing, of)
  const turns = of.get(to) ?? notationTurns(drawing, { to })
  of.set(to, turns)
  return turns
}

/** True where every shape that has a counterpart in the notation is written in it, whoever wrote it so. */
function isIn(to: WrittenAs): boolean {
  const { turns, stand } = wouldTurn(to)
  return turns.length === 0 && stand > 0
}

function whyNot(to: WrittenAs): string | undefined {
  const { turns, left, stand } = wouldTurn(to)
  if (turns.length > 0) return undefined
  if (left.length > 0 && (to === 'none' || stand === 0)) return noneTurns(left)
  if (to === 'none') return NOTHING_TO_WRITE.noTurned
  return stand > 0 ? NOTHING_TO_WRITE.already : NOTHING_TO_WRITE.noShapes
}

/** What was said of the latest turn, while it may still be on the screen. */
let said: string | undefined

/** Says what a turn did. A drawing is often turned from one notation to the next: each message takes the place of the one before. */
function say(message: string, tone: 'success' | 'error'): void {
  if (said !== undefined) untoast(said)
  toast(message, tone)
  said = message
}

async function writeAs(to: WrittenAs): Promise<void> {
  const { applyOps } = await import('../../api/ops')
  const drawing = currentDoc()
  const { turns, left, stand } = wouldTurn(to)
  let answer: ReturnType<typeof applyOps>
  try {
    answer = applyOps(drawing, [{ op: 'setNotation', to }])
  } catch {
    say(WRITE_REFUSED, 'error')
    return
  }
  if (!layDrawing(answer.doc)) return
  const turnedIn = new Set(turns.map(({ diagram }) => diagram)).size
  say(writtenSaid(to, { turned: turns.length, diagrams: diagramsById(drawing).size, turnedIn, stand, left }, keyHint('edit.undo')), 'success')
}

export function writeAsCommands(): CommandDef[] {
  return (Object.keys(WRITE_AS) as WrittenAs[]).map((to) => {
    const { title, hint, keywords } = WRITE_AS[to]
    return {
      id: writeAsCommand(to),
      title,
      group: 'View',
      keywords,
      run: () => writeAs(to),
      enabled: () => whyNot(to) === undefined,
      // The way back is a step and no notation: it is never the one in use.
      ...(to === 'none' ? {} : { checked: () => isIn(to) }),
      meta: { hint, unavailable: () => whyNot(to) },
    }
  })
}
