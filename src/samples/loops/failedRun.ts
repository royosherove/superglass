import type { ArchDocument } from '../../model/types'
import { startDiagram } from '../builder'
import type { LinkSpec } from '../builder'
import { explain } from '../explain'
import { background, layerTint } from '../palette'
import { credit, creditSaid, rings, textLine } from './kit'

/**
 * "Who fixes a failed run": one row from the push to the merge queue and, in two phases, the loops that fix a
 * failed run of CI.
 *
 * The way of the change is one row through the middle, west to east. In the first phase one loop leaves CI, south
 * to the author of the change. The second phase adds a row north of it and moves nothing: a loop from CI to a
 * fixer agent, a smaller one from the fixer agent to the agent that checks its fix, and the runbook that the
 * fixer agent reads. A loop stands only where something comes back: reading the runbook sends nothing back, so a
 * dotted connector leads from it. The colour of a loop says who answers, and the explanation of the shape at its
 * end says what comes back and how soon.
 */

/** The rows of the drawing, north to south (z): CI's two loops leave it straight north and straight south, clear of the row's connectors. */
const Z = { says: -460, fixers: -320, row: 0, author: 320, credit: 460 } as const

/** The phase that brings the fixer agent, by its key. */
const WITH_FIXER = 'with_fixer'

/** The row of the change, west to east: the key, the Library's shape, the name and where it stands (x). */
const ROW = [
  ['push', 'code-push', 'Push', -800],
  ['pr', 'pull-request', 'Pull request', -400],
  ['ci', 'ci-pipeline', 'CI', 0],
  ['reviewer', 'reviewer', 'Reviewer', 400],
  ['queue', 'merge-queue', 'Merge queue', 800],
] as const

/** What comes in with the fixer agent, west to east: the key, the Library's shape, the name and where it stands (x). */
const FIXERS = [
  ['runbook', 'skill', 'Runbook', -360],
  ['fixer', 'ci-fixer-agent', 'Fixer agent', 0],
  ['checker', 'verifier-agent', 'Checker agent', 360],
] as const

/** The fixer agent reads the runbook: a dotted connector, and nothing travels along it. */
const reads: LinkSpec = { from: 'e', to: 'w', style: { dash: 'dotted' }, flow: { enabled: false }, phase: WITH_FIXER }

export function failedRun(theme?: string): ArchDocument {
  const d = startDiagram('Who fixes a failed run', { background: background('blueprint'), shapeTheme: theme, picture: true })
  d.phases([
    { key: 'by_hand', name: 'By hand', about: 'A failed run waits for the author of the change.' },
    { key: WITH_FIXER, name: 'By an agent', about: 'A fixer agent takes the failed run first, and the author is asked only when the agent is stuck.' },
  ])
  d.layer('change', { name: 'From push to merge', color: layerTint('blue') })

  textLine(d, 'change', 'says', 'A failed run waits hours for the author and minutes for a fixer agent', [0, Z.says], 36)
  for (const [key, concept, label, x] of ROW) d.shape('change', key, { concept, label, at: [x, Z.row] })
  ROW.slice(1).forEach(([key], before) => d.link(ROW[before][0], key, { from: 'e', to: 'w' }))
  d.shape('change', 'author', { concept: 'developer', label: 'Author', at: [0, Z.author] })
  for (const [key, concept, label, x] of FIXERS) d.shape('change', key, { concept, label, at: [x, Z.fixers], phase: WITH_FIXER })
  d.link('runbook', 'fixer', reads)
  credit(d, 'change', [0, Z.credit])

  const doc = rings(d.build(), [
    ['ci', 'author', 'person'],
    ['ci', 'fixer', 'ci'],
    ['fixer', 'checker', 'review'],
  ])
  explain(doc, [
    {
      shapes: ['ci'],
      says: [
        'A failed run goes out from CI on a loop, and the fix comes back to CI on the same loop. The first phase has one loop, out to the author. The second adds two: one out to the fixer agent, and one between the fixer agent and the checker agent. The colour of a loop says who answers.',
        {
          title: 'The loops, fastest first',
          points: ['Green: a fixer agent, within minutes', 'Violet: a checker agent, within minutes', 'Pink: the author, which can take hours'],
        },
      ],
    },
    { shapes: ['author'], says: ['By hand, a failed run waits until the author of the change has time for it. This answer can take hours. With a fixer agent, only a run that the agent could not fix comes to the author.'] },
    { shapes: ['fixer'], says: ['The fixer agent takes a failed run the moment CI reports it, finds the cause and writes a fix. The fix comes back to CI within minutes. CI runs again, and the change moves on only when that run passes.'] },
    { shapes: ['checker'], says: ['Another agent reads the fix before it goes back to CI. Its comments come back to the fixer agent within minutes.'] },
    { shapes: ['runbook'], says: ['The team writes down how it fixed the failures it has seen before. The fixer agent reads this first, so a known failure is fixed the known way.'] },
    { shapes: ['reviewer'], says: ['A person reviews the change once its run has passed. Until then the change waits, as long as the fix takes.'] },
  ])
  return creditSaid(doc)
}
