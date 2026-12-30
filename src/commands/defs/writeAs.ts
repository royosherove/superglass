import { everyContent } from '../../model/factory'
import type { NodeItem } from '../../model/types'
import { currentDoc, keyHint, toast } from '../context'
import { layDrawing } from '../layDrawing'
import type { CommandDef } from '../meta'
import { NOTHING_TO_WRITE, WRITE_AS, WRITE_REFUSED, writeAsCommand, writtenSaid } from './writeAsWords'
import type { WrittenAs } from './writeAsWords'

/**
 * "Write as a C4 model" and its neighbours: rows of the list of commands that run the operation `setNotation`
 * (api/ops.ts) on every diagram of the drawing, as one step of Undo, and say in one sentence how many shapes
 * changed. The operations are loaded when a row is run, not with the page.
 */

const someShape = (is: (node: NodeItem) => boolean): boolean => everyContent(currentDoc()).some(({ nodes }) => Object.values(nodes).some(is))

/** True for a shape that was written in another notation, now or from a later phase on. */
const wasTurned = ({ was, later }: NodeItem): boolean => was !== undefined || (later ?? []).some((entry) => 'was' in entry && entry.was !== undefined)

function whyNot(to: WrittenAs): string | undefined {
  if (to === 'none') return someShape(wasTurned) ? undefined : NOTHING_TO_WRITE.noTurned
  return someShape(() => true) ? undefined : NOTHING_TO_WRITE.noShapes
}

async function writeAs(to: WrittenAs): Promise<void> {
  const [{ applyOps }, { notationTurns }] = await Promise.all([import('../../api/ops'), import('../../model/notations')])
  const drawing = currentDoc()
  const { turns, left } = notationTurns(drawing, { to })
  const counts = { turned: turns.length, stay: left.filter((one) => one.from === undefined).length }
  if (counts.turned > 0) {
    let answer: ReturnType<typeof applyOps>
    try {
      answer = applyOps(drawing, [{ op: 'setNotation', to }])
    } catch {
      toast(WRITE_REFUSED, 'error')
      return
    }
    if (!layDrawing(answer.doc)) return
  }
  toast(writtenSaid(to, counts, keyHint('edit.undo')), counts.turned > 0 ? 'success' : undefined)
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
      meta: { hint, unavailable: () => whyNot(to) },
    }
  })
}
