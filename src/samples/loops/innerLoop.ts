import type { ArchDocument } from '../../model/types'
import { startDiagram } from '../builder'
import { explain } from '../explain'
import { background, layerTint } from '../palette'
import { credit, creditSaid, meantAt, rings, textLine } from './kit'
import type { Meant } from './kit'

/**
 * "The inner loop": a coding agent in its own session, the four checks it runs itself, and the two slower
 * loops that leave the session.
 *
 * The agent stands in the middle of a box, its session. Four small loops go from it to the checks inside the
 * box; one wide loop goes out to CI and one out to a person. The way of the change is one row through the
 * middle, west to east. A loop stands only where something comes back: none ends at the ticket or at the pull
 * request. The colour of a loop says who answers, and the explanation of the shape at its end says what comes
 * back and how soon.
 */

/** How far a check stands from the agent: east or west of it (x), and north or south of the row (z). */
const CHECK = { x: 160, z: 340 } as const
/**
 * How far the row reaches from the agent, to CI in the east and to the person in the west. The pull request and
 * the ticket stand half way, where the wide loop round each is widest: far enough for it to clear their names.
 */
const FAR = 960
/** The box round the agent and its checks, with room for the names under the checks. */
const BOX = { width: 560, depth: 2 * (CHECK.z + 120) } as const
/** The line of text north of the box and the line of credit south of it (z). */
const Z = { says: -(BOX.depth / 2 + 80), credit: BOX.depth / 2 + 80 } as const

/** The row of the change, west to east: the key, the Library's shape, the name and where it stands (x). */
const ROW = [
  ['ticket', 'new-ticket', 'Ticket', -FAR / 2],
  ['agent', 'ephemeral-agent', 'Coding agent', 0],
  ['pr', 'pull-request', 'Pull request', FAR / 2],
  ['ci', 'ci-pipeline', 'CI', FAR],
] as const

/** The checks the agent runs in its session: the key, the Library's shape, the name and where it stands. */
const CHECKS = [
  ['lint', 'lint', 'Lint', [-CHECK.x, -CHECK.z]],
  ['tests', 'unit-tests', 'Unit tests', [CHECK.x, -CHECK.z]],
  ['build', 'build', 'Build', [-CHECK.x, CHECK.z]],
  ['scan', 'security-scan', 'Secret scan', [CHECK.x, CHECK.z]],
] as const

/** A failed run of CI comes back on its loop, and a loop is the only way to each check and to the person: no connector takes the one or reaches the others. */
const MEANT: Meant = { ci: ['badEndsHere'], person: ['unreached'], ...Object.fromEntries(CHECKS.map(([key]) => [key, ['unreached'] as const])) }

export function innerLoop(theme?: string): ArchDocument {
  const d = startDiagram('The inner loop', { background: background('blueprint'), shapeTheme: theme, picture: true })
  d.layer('push', { name: 'Before and after the push', color: layerTint('blue') })

  textLine(d, 'push', 'says', 'A check in the session answers within seconds', [0, Z.says], 36)
  d.shape('push', 'session', { concept: 'sandbox', label: "The agent's session", at: [0, 0], size: BOX })
  for (const [key, concept, label, x] of ROW) d.shape('push', key, { concept, label, at: [x, 0], ...meantAt(MEANT, key) })
  for (const [key, concept, label, at] of CHECKS) d.shape('push', key, { concept, label, at, ...meantAt(MEANT, key) })
  d.shape('push', 'person', { concept: 'human-in-the-loop', label: 'Person', at: [-FAR, 0], ...meantAt(MEANT, 'person') })
  ROW.slice(1).forEach(([key], before) => d.link(ROW[before][0], key, { from: 'e', to: 'w' }))
  credit(d, 'push', [0, Z.credit])

  const doc = rings(d.build(), [...CHECKS.map(([key]) => ['agent', key, 'session'] as const), ['agent', 'ci', 'ci'], ['agent', 'person', 'person']])
  explain(doc, [
    {
      shapes: ['agent'],
      says: [
        "Six loops start here and come back here. The four small ones are the inner loop: quick checks that stay inside the agent's session. The two wide ones leave it.",
        {
          title: 'The loops, fastest first',
          points: ['Light blue: a check the agent runs itself, within seconds', 'Green: CI, within minutes', 'Pink: a person, which can take hours'],
        },
      ],
    },
    { shapes: ['lint'], says: ['The agent runs the linter on the files it changed. What the linter flags comes back within seconds, and the agent fixes it on the spot.'] },
    { shapes: ['tests'], says: ['The agent runs the tests of the code it changed. A failed test comes back within seconds, and the agent fixes the code and runs the tests again.'] },
    { shapes: ['build'], says: ['The agent builds the change before it pushes. A failed build comes back within seconds, with the line that broke it.'] },
    { shapes: ['scan'], says: ['The agent scans its change for passwords and keys. A finding comes back within seconds, so no secret leaves the session.'] },
    { shapes: ['ci'], says: ['After the push, CI builds the change and runs every test. A failed run comes back to the agent within minutes. The more the session catches, the less often that happens.'] },
    { shapes: ['person'], says: ['When the agent cannot get its checks to pass, it stops and asks a person, and says what it tried. This answer can take hours.'] },
    { shapes: ['session'], says: ['The session is where the agent works on the change. Everything in this box happens before the push. Nobody else has seen the change yet.'] },
  ])
  return creditSaid(doc)
}
