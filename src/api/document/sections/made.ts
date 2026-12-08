import { cannotSay } from '../../../factory/waits'
import { NAME } from '../../../name.mjs'
import { runTitle } from '../runs'
import type { Telling } from '../telling'
import { SCENARIOS_AT_MOST } from '../telling'
import type { DocBlock } from '../types'
import { dayWords } from '../words'

/** What a design document never holds: of a drawing that is told as a factory, and of one that is not. */
const NOT_IN_IT = {
  factory: 'Not in this document: pictures of the drawing in 3D, the trace of single pieces of work, and the runs of the what-ifs.',
  drawing: 'Not in this document: pictures of the drawing in 3D.',
} as const

/** Section 11, how the document was made: from which drawing and when, each scenario's run, what the numbers cannot tell, what is not in it. */
export function madeSection({ doc, made, graph, runs, notRun }: Telling): DocBlock[] {
  const blocks: DocBlock[] = [
    { block: 'heading', level: 2, words: 'How this document was made' },
    { block: 'words', words: `Made from the drawing "${doc.name}" on ${dayWords(made)}, in ${NAME.display}. Every word of it is read from the drawing: when the drawing changes, make the document again.` },
  ]
  const ran = runs.flatMap((told) => (told.ran ? [{ title: runTitle(told), ...told.ran }] : []))
  if (ran.length > 0) blocks.push({ block: 'words', words: 'The numbers are simulated:' }, { block: 'list', items: ran.map(({ title, run }) => `${title}: run ${run.seed}`) })
  const cannot = [...new Set(ran.flatMap(({ run, graph }) => cannotSay(run, graph)))]
  if (cannot.length > 0) blocks.push({ block: 'words', words: 'What these numbers cannot tell:' }, { block: 'list', items: cannot })
  if (notRun.length > 0) blocks.push({ block: 'words', words: `A document runs ${SCENARIOS_AT_MOST} scenarios at most. Not run here: ${notRun.join(', ')}.` })
  blocks.push({ block: 'words', words: graph ? NOT_IN_IT.factory : NOT_IN_IT.drawing })
  return blocks
}
