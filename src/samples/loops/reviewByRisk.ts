import type { ArchDocument } from '../../model/types'
import { startDiagram } from '../builder'
import { explain } from '../explain'
import { background, layerTint } from '../palette'
import { credit, creditSaid, meantAt, OFF_THE_ROW, READS, rings, textLine } from './kit'
import type { Meant } from './kit'

/**
 * "Which changes wait for a person": one row from the coding agent to the merge queue, and the two loops that
 * review a change on its way.
 *
 * The way of the change is one row through the middle, west to east. One loop leaves the pull request, north to
 * the reviewer agent that reads every change. A rule then sorts the change by its risk: a low-risk change goes
 * straight on, and for any other change one loop leaves the rule, south to a person. A loop stands only where
 * something comes back: reading the review rules sends nothing back, so a dotted connector leads from them. The
 * colour of a loop says who answers, and the explanation of the shape at its end says what comes back and how
 * soon.
 */

/** The rows of the drawing, north to south (z): each loop leaves the row straight north or straight south, clear of the row's connectors. */
const Z = { says: -460, reviewer: -320, row: 0, person: 320, credit: 460 } as const

/** The row of the change, west to east: the key, the Library's shape, the name and where it stands (x). */
const ROW = [
  ['agent', 'ephemeral-agent', 'Coding agent', -600],
  ['pr', 'pull-request', 'Pull request', -200],
  ['risk', 'risk-router', 'Low risk?', 200],
  ['queue', 'merge-queue', 'Merge queue', 600],
] as const

/**
 * The row starts at the coding agent and ends at the merge queue: what fails there has no way on in this
 * drawing. Both reviews stand on loops, so no connector of the row passes one on the way to the queue. The
 * shapes off the row take no part in a run: a run is started by the first shape that nothing leads to, and that
 * is the coding agent only while the review rules and the reviewer agent north of it stand aside.
 */
const MEANT: Meant = { agent: ['noSource'], queue: ['releaseWithoutReview', 'badEndsHere'] }

export function reviewByRisk(theme?: string): ArchDocument {
  const d = startDiagram('Which changes wait for a person', { background: background('blueprint'), shapeTheme: theme, picture: true })
  d.layer('change', { name: 'From pull request to merge', color: layerTint('blue') })

  textLine(d, 'change', 'says', 'Only a change that is not low in risk waits hours for a person', [0, Z.says], 36)
  // The drawing claims no share of the changes for either way on from the question of risk, so that shape lists no way out with one.
  for (const [key, concept, label, x] of ROW) d.shape('change', key, { concept, label, at: [x, Z.row], ...meantAt(MEANT, key), ...(key === 'risk' && { factory: { outcomes: {} } }) })
  ROW.slice(1).forEach(([key], before) => d.link(ROW[before][0], key, { from: 'e', to: 'w' }))
  d.shape('change', 'rules', { concept: 'skill', label: 'Review rules', at: [-560, Z.reviewer], ...OFF_THE_ROW })
  d.shape('change', 'reviewer', { concept: 'reviewer-agent', label: 'Reviewer agent', at: [-200, Z.reviewer], ...OFF_THE_ROW })
  d.shape('change', 'person', { concept: 'reviewer', label: 'Person', at: [200, Z.person], ...OFF_THE_ROW })
  d.link('rules', 'reviewer', READS)
  credit(d, 'change', [0, Z.credit])

  const doc = rings(d.build(), [
    ['pr', 'reviewer', 'review'],
    ['risk', 'person', 'person'],
  ])
  explain(doc, [
    {
      shapes: ['pr'],
      says: [
        'Every pull request goes out to the reviewer agent on a loop, and the comments come back on the same loop. The coding agent answers them here. The colour of a loop says who answers.',
        { title: 'The loops, fastest first', points: ['Violet: a reviewer agent, within minutes', 'Pink: a person, which can take hours'] },
      ],
    },
    { shapes: ['reviewer'], says: ['Another agent reads every change. Its comments come back to the pull request within minutes.'] },
    { shapes: ['rules'], says: ['The team writes down what a review must look for. The reviewer agent reads this before it reads a pull request.'] },
    { shapes: ['risk'], says: ['Once the reviewer agent has no comment left, this step sorts the change by its risk. A low-risk change goes straight on to the merge queue. Any other change goes out to a person on a loop.'] },
    { shapes: ['person'], says: ['A person reads only the changes that are not low in risk. Once they approve a change, it goes on to the merge queue. This answer can take hours.'] },
  ])
  return creditSaid(doc)
}
