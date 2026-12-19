import type { ArchDocument } from '../../model/types'
import { orbitPose, startDiagram } from '../builder'
import type { ShapeSpec } from '../builder'
import { explain } from '../explain'
import { background, layerTint } from '../palette'
import { credit, creditSaid, meantAt, OFF_THE_ROW, rings, textLine } from './kit'
import type { Meant, Ring } from './kit'

/**
 * "What production sends back": the steps that build in one row on the upper layer, what production shows in one
 * row on the layer under it, and a loop from each step down to what comes back to it.
 *
 * A change runs west to east along the upper layer. Each shape of the lower layer stands straight south of the
 * step that hears from it, and only at the end of a loop: the lower row has no connector, and nothing joins the
 * two layers but the five loops. All five wear the colour of the main line, since production answers each of
 * them. The explanation of the shape at the end of a loop says what comes back, to which step and how soon.
 */

/** The rows of the drawing, north to south (z): each loop leaves its step straight south, clear of the row's connectors. */
const Z = { says: -300, build: -160, production: 160, credit: 300 } as const

/** West to east: a step that builds, what production sends back to it (for each the key, the Library's shape and the name), and where both stand (x). */
const STEPS = [
  [['backlog', 'task-board', 'Backlog'], ['requests', 'customer-need', 'User requests'], -640],
  [['spec', 'spec', 'Spec'], ['experiment', 'feature-flag', 'Experiment'], -320],
  [['agent', 'ephemeral-agent', 'Coding agent'], ['alarm', 'alarm', 'Alarm'], 0],
  [['ci', 'ci-pipeline', 'CI'], ['bug', 'production-issue', 'Bug report'], 320],
  [['deploy', 'cd-pipeline', 'Deploy'], ['health', 'monitoring', 'Rollout health'], 640],
] as const

/** What production shows only comes back through a loop: it starts no work and takes no part in it, whatever its shape does in a factory. */
const onlyComesBack: Pick<ShapeSpec, 'sim' | 'factory'> = { sim: { role: 'auto' }, ...OFF_THE_ROW }

/**
 * The row starts at the backlog. A failed run of CI has no way on, and no step reviews a change before Deploy:
 * the drawing is about what production sends back, and draws neither.
 */
const MEANT: Meant = { backlog: ['noSource'], ci: ['badEndsHere'], deploy: ['releaseWithoutReview'] }

export function fromProduction(theme?: string): ArchDocument {
  const d = startDiagram('What production sends back', { background: background('blueprint'), shapeTheme: theme, picture: true })
  d.layer('production', { name: 'In production', color: layerTint('green') })
  d.layer('build', { name: 'From backlog to deploy', color: layerTint('blue') })

  textLine(d, 'build', 'says', 'Production answers every step, within minutes or after weeks', [0, Z.says], 36)
  for (const [[key, concept, label], , x] of STEPS) d.shape('build', key, { concept, label, at: [x, Z.build], ...meantAt(MEANT, key) })
  STEPS.slice(1).forEach(([[key]], before) => d.link(STEPS[before][0][0], key, { from: 'e', to: 'w' }))
  for (const [, [key, concept, label], x] of STEPS) d.shape('production', key, { concept, label, at: [x, Z.production], ...onlyComesBack })
  credit(d, 'production', [0, Z.credit])
  // The example opens on this view: from the south-east, since from straight south each arch between the two
  // sheets is seen edge on, as one thin line; and far enough that both sheets stand whole on the stage beside
  // an open panel in a window 1,280 by 800.
  d.view('overview', 'Overview', orbitPose([0, 60, 80], 30, 40, 2450))

  const doc = rings(
    d.build(),
    STEPS.map(([[home], [end]]): Ring => [home, end, 'main']),
  )
  explain(doc, [
    {
      shapes: ['deploy'],
      says: [
        'Deploy puts a change into production, the layer under this one. Five loops come back up from there, one to each shape of this row. The colour of a loop says who answers.',
        {
          title: 'The orange loops, fastest first',
          points: ['Rollout health, within minutes', 'An alarm, which can take hours', 'A bug report, which can take days', 'An experiment, which can take weeks', 'User requests, which can take weeks'],
        },
      ],
    },
    { shapes: ['health'], says: ['This shows how production runs with the new change. A bad sign comes back to Deploy within minutes, and Deploy takes the change out again.'] },
    { shapes: ['alarm'], says: ['An alarm goes off when something breaks in production. It comes back to the coding agent, which finds the cause and writes a fix. This answer can take hours.'] },
    { shapes: ['bug'], says: ['The people who use the product find a bug that CI let through. It comes back to CI as a new test, so the same bug fails the next run. This answer can take days.'] },
    { shapes: ['experiment'], says: ['A change goes to some of the users first, as an experiment. What they did with it comes back to the spec, which keeps what worked. This answer can take weeks.'] },
    { shapes: ['requests'], says: ['The people who use the product say what they miss. Their requests come back to the backlog and become the next work, the slowest answer of the five.'] },
  ])
  return creditSaid(doc)
}
