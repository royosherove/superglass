import type { ArchDocument } from '../../model/types'
import { startDiagram } from '../builder'
import { explain } from '../explain'
import { background, layerTint } from '../palette'
import { credit, creditSaid, meantAt, rings, textLine } from './kit'
import type { Meant } from './kit'

/**
 * "One change, five loops": one change on its way from a ticket to production, and the five loops that can
 * send it back to the coding agent.
 *
 * The way of the change is one row, west to east. Every loop starts at the coding agent and ends at the step
 * that can send the change back, so the five lie inside each other: the nearer the step, the smaller its ring
 * and the sooner its answer. A ring stands only where something comes back: none ends at the ticket or at
 * production. The colour of a loop says who answers, and the explanation of the step at its end says what
 * comes back and how soon.
 */

/** The row of the change (z), with the line of text north of the widest ring and the line of credit south of it. */
const Z = { says: -400, row: 0, credit: 400 } as const

/** The steps of the change, west to east: the key, the Library's shape, the name and where it stands (x). */
const STEPS = [
  ['ticket', 'new-ticket', 'Ticket', -1060],
  ['agent', 'ephemeral-agent', 'Coding agent', -760],
  ['checks', 'unit-tests', 'Quick checks', -460],
  ['ci', 'ci-pipeline', 'CI', -160],
  ['review', 'reviewer-agent', 'Reviewer agent', 140],
  ['approval', 'approval-gate', 'Approval', 440],
  ['merge', 'merge-queue', 'Merge queue', 740],
  ['production', 'production', 'Production', 1060],
] as const

/** What comes back from each of these steps comes back on its loop: no connector takes it. */
const MEANT: Meant = { checks: ['badEndsHere'], ci: ['badEndsHere'], review: ['softOutcomeLost'], approval: ['badEndsHere'], merge: ['badEndsHere'] }

export function fiveLoops(theme?: string): ArchDocument {
  const d = startDiagram('One change, five loops', { background: background('blueprint'), shapeTheme: theme, picture: true })
  d.layer('change', { name: 'One change', color: layerTint('blue') })

  textLine(d, 'change', 'says', 'The smaller the loop, the sooner the answer', [0, Z.says], 36)
  for (const [key, concept, label, x] of STEPS) d.shape('change', key, { concept, label, at: [x, Z.row], ...meantAt(MEANT, key) })
  STEPS.slice(1).forEach(([key], before) => d.link(STEPS[before][0], key, { from: 'e', to: 'w' }))
  credit(d, 'change', [0, Z.credit])

  const doc = rings(d.build(), [
    ['agent', 'checks', 'session'],
    ['agent', 'ci', 'ci'],
    ['agent', 'review', 'review'],
    ['agent', 'approval', 'person'],
    ['agent', 'merge', 'main'],
  ])
  explain(doc, [
    {
      shapes: ['agent'],
      says: [
        'All five loops start here and come back here. The colour of a loop says who answers.',
        {
          title: 'The loops, fastest first',
          points: ['Light blue: the quick checks of the agent itself', 'Green: CI', 'Violet: a reviewer agent', 'Pink: a person', 'Orange: the merge queue'],
        },
      ],
    },
    { shapes: ['checks'], says: ['The coding agent runs these itself while it works. A failed check comes back within seconds, and the agent fixes it before anyone else sees the change.'] },
    { shapes: ['ci'], says: ['Once the change is pushed, CI builds it and runs every test. A failed run comes back to the agent within minutes.'] },
    { shapes: ['review'], says: ['Another agent reads the change. Its comments come back to the coding agent, which answers them and asks for another review.'] },
    { shapes: ['approval'], says: ['A person approves the change, or sends it back with comments. This answer can take hours.'] },
    { shapes: ['merge'], says: ['The queue tests the change together with everything merged since it was written. If that fails, the change comes back to the agent.'] },
  ])
  return creditSaid(doc)
}
