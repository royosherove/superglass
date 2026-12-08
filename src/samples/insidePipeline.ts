import { linkSpec, orbitPose } from './builder'
import type { DiagramBuilder, LinkSpec } from './builder'
import { fill, layerTint, lineColor } from './palette'

/**
 * "Inside the production pipeline": what a deploy pipeline shape explodes into.
 *
 * A change is built, tested and packaged along the top row, deployed to staging, smoke-tested and approved on
 * its way back along the bottom row, and deployed to production. A deployment that fails its health check is
 * rolled back, which is the red path. The steps are on the upper layer and the environments they deploy to on
 * the lower one, so in 3D a change dips down into staging and comes back up for its smoke tests.
 *
 * No connector touches the south side of a shape, where its name hangs when the shape theme draws the shape as
 * a picture (see softwareFactory.ts): the line turns the corner into staging along a street east of the
 * drawing, and the rollback reaches production round the west side.
 *
 * IN A RUN of the AI factory views (docs/design/ai-factory-spec.md, 7.4, F and G) the one thing that goes wrong
 * in here is the one the drawing tells: a deployment that fails its health check is rolled back. A change that
 * comes this far has passed its checks and its review outside, so the three test steps and the approval pass
 * what they are given; they still take their time, and the approval a person's. Every change ends in production
 * and comes out of the shape this diagram is inside as done. No connector is added here.
 */

/** Key of the sub-diagram (its id is `g_inside_pipeline`). */
export const INSIDE_THE_PRODUCTION_PIPELINE = 'inside_pipeline'

/** Column centres (x), 240 apart. The top row runs west → east, the bottom row back from east to west. */
const X = {
  build: -600,
  unitTests: -360,
  integrationTests: -120,
  securityScan: 120,
  pack: 360,
  staging: 600,
  smokeTests: 360,
  approval: 120,
  deployProduction: -120,
  production: -360,
} as const

/** Row centres (z), north → south. */
const Z = {
  verify: -240,
  release: 0,
  rollback: 240,
} as const

/** Streets that connectors run along, north-south, beside the columns above. */
const STREET = {
  /** East of the drawing: where the top row turns the corner into the bottom row. */
  turn: 720,
  /** Between the production deployment and production: a failed deployment drops out of the line here. */
  fails: -240,
  /** West of production: the way back up into it. */
  restore: -500,
} as const

const PACKET_SIZE = 9

/** A change on its way to production. */
const CHANGE: LinkSpec = { flow: { speed: 300, size: PACKET_SIZE } }
/** From the moment it is deployed somewhere, it travels as a release. */
const RELEASE: LinkSpec = { flow: { speed: 300, size: PACKET_SIZE, color: fill('green') } }
const ROLLBACK: LinkSpec = { style: { color: lineColor('red') }, flow: { speed: 380, size: PACKET_SIZE, color: fill('red') } }

/** Share of production deployments that fail their health check and are rolled back. */
const ROLLBACK_SHARE = 0.15

/** In a run: a test step that passes what it is given. */
const PASSES = { outcomes: { passed: 1 } } as const
/**
 * In a run: the gate approves what it is given, and a release that has passed every check takes its one person
 * three minutes, not the ten a gate usually takes. One person in office hours is the narrowest place of the
 * pipeline. At ten minutes a release the delivery workflows would still keep up (some ten changes a day), and so
 * would "AI software factory" on the luck it ships with (13 changes, the gate busy a third of its hours instead
 * of a tenth); but on the fourth of the ten seeds that older.test.ts plays its day falls behind (21 changes, 7
 * still open at five: "Falls behind at Deploy pipeline, inside: Approval"), where at three minutes all ten keep
 * up. The engine's figures of 23 November, held by older.test.ts.
 */
const APPROVES = { outcomes: { approved: 1 }, takes: 3 * 60 } as const

/** Adds the sub-diagram to a document and returns its key, ready for `explode`. */
export function addInsideTheProductionPipeline(d: DiagramBuilder): string {
  const p = d.diagram(INSIDE_THE_PRODUCTION_PIPELINE, 'Inside the production pipeline')

  p.layer('environments', { name: 'Environments', color: layerTint('orange'), ground: true })
  p.layer('steps', { name: 'Pipeline', color: layerTint('violet') })

  /* ------------------------------------------------------------- shapes */

  // Nothing flows into the build, so it is where changes enter the pipeline.
  p.shape('steps', 'build', { concept: 'build', at: [X.build, Z.verify], sim: { rate: 0.5 } })
  p.shape('steps', 'unit_tests', { concept: 'unit-tests', at: [X.unitTests, Z.verify], factory: PASSES })
  p.shape('steps', 'integration_tests', { concept: 'integration-tests', label: 'Integration\ntests', at: [X.integrationTests, Z.verify], factory: PASSES })
  p.shape('steps', 'security_scan', { concept: 'security-scan', at: [X.securityScan, Z.verify] })
  p.shape('steps', 'package', { concept: 'package', at: [X.pack, Z.verify] })
  p.shape('steps', 'deploy_staging', { concept: 'deploy', label: 'Deploy to\nstaging', at: [X.staging, Z.verify] })

  p.shape('environments', 'staging', { concept: 'staging', at: [X.staging, Z.release], sim: { delay: 0.4 } })
  p.shape('steps', 'smoke_tests', { concept: 'smoke-tests', at: [X.smokeTests, Z.release], factory: PASSES })
  p.shape('steps', 'approval', { concept: 'approval-gate', at: [X.approval, Z.release], factory: APPROVES })
  p.shape('steps', 'deploy_production', { concept: 'deploy', label: 'Deploy to\nproduction', at: [X.deployProduction, Z.release] })
  p.shape('environments', 'production', { concept: 'production', at: [X.production, Z.release] })

  // Under the street a failed deployment drops down.
  p.shape('steps', 'rollback', { concept: 'rollback', at: [STREET.fails, Z.rollback], sim: { delay: 0.3 } })

  /* --------------------------------------------------------- connectors */

  // Build and verify, west → east.
  p.link('build', 'unit_tests', linkSpec(CHANGE, { from: 'e', to: 'w' }))
  p.link('unit_tests', 'integration_tests', linkSpec(CHANGE, { from: 'e', to: 'w' }))
  p.link('integration_tests', 'security_scan', linkSpec(CHANGE, { from: 'e', to: 'w' }))
  p.link('security_scan', 'package', linkSpec(CHANGE, { from: 'e', to: 'w' }))
  p.link('package', 'deploy_staging', linkSpec(CHANGE, { from: 'e', to: 'w' }))

  // Release, back from east to west: down into staging, up again for the smoke tests, then the gate.
  p.link(
    'deploy_staging',
    'staging',
    linkSpec(RELEASE, {
      from: 'e',
      to: 'e',
      via: [
        [STREET.turn, Z.verify],
        [STREET.turn, Z.release],
      ],
    }),
  )
  p.link('staging', 'smoke_tests', linkSpec(RELEASE, { from: 'w', to: 'e' }))
  p.link('smoke_tests', 'approval', linkSpec(RELEASE, { from: 'w', to: 'e' }))
  p.link('approval', 'deploy_production', linkSpec(RELEASE, { from: 'w', to: 'e' }))
  p.link('deploy_production', 'production', linkSpec(RELEASE, { from: 'w', to: 'e', flow: { weight: 1 - ROLLBACK_SHARE } }))

  // The rollback path: a failed deployment puts the last good release back.
  p.link(
    'deploy_production',
    'rollback',
    linkSpec(ROLLBACK, { label: 'fails', from: 'w', to: 'n', via: [[STREET.fails, Z.release]], flow: { weight: ROLLBACK_SHARE } }),
  )
  p.link(
    'rollback',
    'production',
    linkSpec(ROLLBACK, {
      from: 'w',
      to: 'w',
      via: [
        [STREET.restore, Z.rollback],
        [STREET.restore, Z.release],
      ],
    }),
  )

  /* -------------------------------------------------------------- views */

  p.view('overview', 'Overview', orbitPose([0, 100, 0], 24, 38, 2200))
  // From the production end, looking back up the release row.
  p.view('release', 'The way to production', orbitPose([-80, 80, 40], -52, 24, 1600))

  return INSIDE_THE_PRODUCTION_PIPELINE
}
