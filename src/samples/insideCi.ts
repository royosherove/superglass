import { linkSpec } from './builder'
import type { DiagramBuilder, LinkSpec } from './builder'
import { fill, layerTint, lineColor } from './palette'

/**
 * "Inside CI": what a CI shape explodes into.
 *
 * A pull request event starts three jobs side by side (lint, build and test, security scan); when they are
 * done the change is either ready for review or a failed build. One flat layer: the event, the jobs, the
 * verdict and the two ends are one pass of one pull request, read west to east, and a second layer would split
 * what is one thing.
 *
 * The rows are far enough apart for a name under each shape, and no connector touches the south side of a
 * shape, where that name hangs when the shape theme draws the shape as a picture (see softwareFactory.ts).
 *
 * IN A RUN of the AI factory views (docs/design/ai-factory-spec.md, 7.4, F and G) every pull request starts all
 * three jobs, as the drawing says and as Basic plays it: a run does not read Basic's routing, so the event is
 * stored as sending a copy down each way and "All green?" as waiting for every part. The
 * verdict is given in one place: the jobs report, and "All green?" passes or fails the change, as often as the
 * drawing's own shares say. What passed ends as ready for review; what failed ends as a failed build, and comes
 * out of the shape this diagram is inside as failed (the core's I3), for that shape to hand back to whoever
 * fixes it: every shape that opens this diagram has a way back for what failed, so nothing is listed in here
 * and nothing needs to be marked as intended. No connector is added here.
 */

/** Key of the sub-diagram (its id is `g_inside_ci`). */
export const INSIDE_CI = 'inside_ci'

/** Column centres (x), west → east, 240 apart. */
const X = {
  event: -600,
  build: -360,
  jobs: -120,
  integrationTests: 120,
  verdict: 360,
  ready: 600,
} as const

/** Row centres (z): one per job. The failed build is on the top row, up and to the east of the verdict. */
const Z = {
  lint: -200,
  main: 0,
  securityScan: 200,
} as const

/** Lanes where the jobs fork from the event and join again before the verdict. */
const LANE = {
  fork: -480,
  join: 240,
} as const

const PACKET_SIZE = 9

const JOB: LinkSpec = { flow: { speed: 300, size: PACKET_SIZE } }

/** Share of the checks that fail. */
const FAIL_SHARE = 0.15

/** A job that reports to the verdict and gives none of its own: in a run it always ends as passed. */
const REPORTS = { outcomes: { passed: 1 } } as const

/** Adds the sub-diagram to a document and returns its key, ready for `explode`. */
export function addInsideCi(d: DiagramBuilder): string {
  const c = d.diagram(INSIDE_CI, 'Inside CI')

  c.layer('checks', { name: 'Checks', color: layerTint('violet') })

  /* ------------------------------------------------------------- shapes */

  // 'all': every event starts all three jobs. In a run too: a copy of the work goes down each of the three ways.
  c.shape('checks', 'pr_event', { concept: 'pr-event', at: [X.event, Z.main], sim: { rate: 0.5, routing: 'all' }, factory: { sends: 'all' } })

  c.shape('checks', 'lint', { concept: 'lint', at: [X.jobs, Z.lint] })
  c.shape('checks', 'build', { concept: 'build', at: [X.build, Z.main] })
  // In a run the two test jobs report and do not judge: pass or fail is "All green?"'s to say, once.
  c.shape('checks', 'unit_tests', { concept: 'unit-tests', at: [X.jobs, Z.main], factory: REPORTS })
  c.shape('checks', 'integration_tests', { concept: 'integration-tests', label: 'Integration\ntests', at: [X.integrationTests, Z.main], factory: REPORTS })
  c.shape('checks', 'security_scan', { concept: 'security-scan', at: [X.jobs, Z.securityScan] })

  // In a run it waits for all three jobs to report, and then fails the share of the checks the drawing's own
  // connectors say.
  c.shape('checks', 'verdict', {
    concept: 'evaluator',
    label: 'All green?',
    at: [X.verdict, Z.main],
    sim: { delay: 0.2 },
    factory: { joins: true, outcomes: { passed: 1 - FAIL_SHARE, failed: FAIL_SHARE } },
  })
  c.shape('checks', 'ready', { concept: 'result', label: 'Ready for\nreview', at: [X.ready, Z.main], sim: { role: 'sink' } })
  // As a trigger a failed build starts things; here it is where a red run ends. In a run the work ends here as
  // failed, which is what makes it leave the shape this diagram is inside as failed, by that shape's own way back.
  c.shape('checks', 'failed_build', {
    concept: 'failed-build',
    at: [X.ready, Z.lint],
    sim: { role: 'sink' },
    factory: { outcomes: { failed: 1 } },
  })

  /* --------------------------------------------------------- connectors */

  // Fork: one line out of the event, splitting to the three jobs.
  c.link('pr_event', 'build', linkSpec(JOB, { from: 'e', to: 'w' }))
  for (const [job, z] of [
    ['lint', Z.lint],
    ['security_scan', Z.securityScan],
  ] as const) {
    c.link(
      'pr_event',
      job,
      linkSpec(JOB, {
        from: 'e',
        to: 'w',
        via: [
          [LANE.fork, Z.main],
          [LANE.fork, z],
        ],
      }),
    )
  }

  c.link('build', 'unit_tests', linkSpec(JOB, { from: 'e', to: 'w' }))
  c.link('unit_tests', 'integration_tests', linkSpec(JOB, { from: 'e', to: 'w' }))

  // Join: all three report to the verdict.
  c.link('integration_tests', 'verdict', linkSpec(JOB, { from: 'e', to: 'w' }))
  for (const [job, z] of [
    ['lint', Z.lint],
    ['security_scan', Z.securityScan],
  ] as const) {
    c.link(
      job,
      'verdict',
      linkSpec(JOB, {
        from: 'e',
        to: 'w',
        via: [
          [LANE.join, z],
          [LANE.join, Z.main],
        ],
      }),
    )
  }

  c.link('verdict', 'ready', linkSpec(JOB, { label: 'pass', from: 'e', to: 'w', flow: { weight: 1 - FAIL_SHARE, color: fill('green') }, factory: { on: 'passed' } }))
  c.link(
    'verdict',
    'failed_build',
    linkSpec(JOB, {
      label: 'fail',
      from: 'n',
      to: 'w',
      via: [[X.verdict, Z.lint]],
      style: { color: lineColor('red') },
      flow: { weight: FAIL_SHARE, color: fill('red') },
      factory: { on: 'failed' },
    }),
  )

  return INSIDE_CI
}
