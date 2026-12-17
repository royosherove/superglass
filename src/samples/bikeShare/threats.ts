import type { ArchDocument } from '../../model/types'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import type { LinkSpec, Point, ShapeSpec } from '../builder'
import { background, fill, layerTint, lineColor } from '../palette'

/**
 * "Threats to a rider's app, and the fixes": a city's bike share looks at what could go wrong between a rider's
 * app, the docks in the street and the services that rent out the bikes, in two phases.
 *
 * A rider asks for a bike in the app, and a dock says when a bike is taken and when it is back. The app and the
 * dock both reach the gateway, behind it the rentals service, and behind that its database. Two zones are the
 * trust boundaries: the docks stand out in the street, where anyone can get at one, and the services run where
 * only the bike share can. The rider and the app are inside neither: they stand between the two.
 *
 * "Found" shows four threats, each as a warning beside the thing it strikes: the Library's Alarm, which is red
 * and whose name says the threat, so that it can be read however small the drawing is on the screen. With
 * "Fixed" the warnings are gone and what answers each threat has come in, in green. A phase moves nothing, so a
 * fix is a shape of its own: the warning stands north-west of its thing and the fix north-east of it, and each
 * points down at the thing along one line. With both phases at once the drawing still reads as one picture:
 * threat, fix, and the thing under them.
 *
 * Everything stands on two rows, so that the drawing is wide and low, as the stage is under the phases' window:
 * the things on the south row, and on the north row their warnings and fixes, with the rider and the app between
 * the boundaries. Requests are solid: the dock's runs west to east along the row of things, and the app's comes
 * down the lane beside the services to join it. What a warning or a fix points with is dotted, and nothing
 * travels along it.
 *
 * The drawing is marked as a picture: it shows what was found and what answers it, and is no factory to run.
 *
 * "Threats to a rider's app, in layers" is the same drawing on two layers: the bike share below, and on the layer
 * above it the warnings and the fixes, each pointing down at its thing. Nothing stands over anything on the plan,
 * so the drawing also reads in the flat view: the upper row stands north of the boundaries, which hold only the
 * things.
 */

/** From one service to the next: room for the fix of the one and for the warning of the other, each with its name under it. */
const PITCH = 460

/** How far west of its thing a warning stands, and how far east of it the fix. */
const BESIDE = 120

/** Rows (z), north to south: the warnings and the fixes, with the rider and the app; and the things inside the boundaries. */
const Z = { marks: -120, things: 80 } as const

/**
 * The row of the warnings and the fixes where they have a layer of their own: north of the boundaries. A boundary
 * holds only shapes of its own layer, and nothing stands over anything on the plan.
 */
const Z_FOUND = -200

/** West to east (x): the dock in the street; the rider, the app and the lane where its request turns south; and the three services. */
const X = { dock: -1020, rider: -620, app: -340, lane: -200, gateway: 100, rentals: 100 + PITCH, database: 100 + 2 * PITCH } as const

/**
 * A trust boundary round what stands from `west` to `east` (x) and from the row `north` down to the things, with
 * room north of them for its own name and south of them for theirs.
 */
function boundary(west: number, east: number, north: number): Pick<ShapeSpec, 'concept' | 'at' | 'size'> {
  return { concept: 'boundary', at: [(west + east) / 2, (north + Z.things) / 2 + 20], size: { width: east - west + 520, depth: Z.things - north + 280 } }
}

/** A request on its way to the database. */
const request: LinkSpec = { style: { dash: 'solid' } }
/** What a warning or a fix points with: dotted, and nothing travels along it. */
const pointsAt: LinkSpec = { style: { dash: 'dotted' }, flow: { enabled: false } }
/** A threat points in red. */
const strikes: LinkSpec = linkSpec(pointsAt, { style: { color: lineColor('red') } })

/** A thing inside a trust boundary, the threat that was found on it, and what answers the threat. */
interface Finding {
  key: string
  concept: string
  label: string
  x: number
  threat: string
  fix: Pick<ShapeSpec, 'concept' | 'label'>
}

/** A warning and a fix only point: neither starts work or takes part in it, whatever its shape does in a factory. */
const onlyPoints: Pick<ShapeSpec, 'sim' | 'factory'> = { sim: { role: 'auto' }, factory: { role: 'none' } }

/** What answers a threat is green, whatever colour the Library gives its shape: two of the four are red there, as a warning is. */
const answers: Pick<ShapeSpec, 'style'> = { style: { fill: fill('green') } }

const FINDINGS: readonly Finding[] = [
  { key: 'dock', concept: 'computer', label: 'Dock', x: X.dock, threat: 'Fake dock says\na bike is back', fix: { concept: 'credential-vault', label: 'A key for\neach dock' } },
  { key: 'gateway', concept: 'gateway', label: 'Gateway', x: X.gateway, threat: "Anyone sees\nanyone's rides", fix: { concept: 'access-policy', label: 'Only my rides' } },
  { key: 'rentals', concept: 'service', label: 'Rentals', x: X.rentals, threat: 'Stolen code\nworks again', fix: { concept: 'guardrail', label: 'A code\nworks once' } },
  { key: 'database', concept: 'database', label: 'Rentals database', x: X.database, threat: 'Payment cards\nkept for ever', fix: { concept: 'schedule', label: 'Old cards\ndeleted nightly' } },
]

/**
 * The drawing on one layer, or `layered` on two: the bike share below, and above it the warnings and the fixes,
 * a row further north. The same shapes, lines and phases either way.
 */
function buildThreats(layered: boolean, theme: string | undefined): ArchDocument {
  const d = startDiagram(layered ? "Threats to a rider's app, in layers" : "Threats to a rider's app, and the fixes", {
    background: background('blueprint'),
    shapeTheme: theme,
    picture: true,
  })

  d.phases([
    { key: 'found', name: 'Found', about: 'Four threats, each a red warning beside the thing it strikes.' },
    { key: 'fixed', name: 'Fixed', about: 'Each warning is gone, and its fix stands in green beside the same thing.' },
  ])

  d.layer('bike_share', { name: 'Bike share', color: layerTint('blue') })
  if (layered) d.layer('found', { name: 'Threats and fixes', color: layerTint('orange') })
  /** The layer and the row (z) of the warnings and the fixes. */
  const found = layered ? { layer: 'found', z: Z_FOUND } : { layer: 'bike_share', z: Z.marks }
  /** The corner above a thing, where the lines from its warning and from its fix turn down to it. */
  const above = (x: number): Point[] => [[x, found.z]]
  // A boundary holds the warnings and the fixes only where they stand on its layer. Where they point down from
  // the layer above, its name is on two lines: on one, the name of the services would reach the gateway's line.
  const north = layered ? Z.things : Z.marks
  const named = (what: string): string => `Trust boundary:${layered ? '\n' : ' '}${what}`

  d.shape('bike_share', 'street', { ...boundary(X.dock, X.dock, north), label: named('the street docks'), style: { fill: fill('orange') } })
  d.shape('bike_share', 'services', { ...boundary(X.gateway, X.database, north), label: named("the bike share's services"), style: { fill: fill('sky') } })

  d.shape('bike_share', 'rider', { concept: 'user', label: 'Rider', at: [X.rider, Z.marks] })
  d.shape('bike_share', 'app', { concept: 'client', label: "Rider's app", at: [X.app, Z.marks] })

  for (const { key, concept, label, x, threat, fix } of FINDINGS) {
    d.shape('bike_share', key, { concept, label, at: [x, Z.things] })
    d.shape(found.layer, `${key}_threat`, { concept: 'alarm', label: threat, ...onlyPoints, at: [x - BESIDE, found.z], until: 'fixed' })
    d.shape(found.layer, `${key}_fix`, { ...fix, ...onlyPoints, ...answers, at: [x + BESIDE, found.z], phase: 'fixed' })
    d.link(`${key}_threat`, key, linkSpec(strikes, { from: 'e', to: 'n', via: above(x) }))
    d.link(`${key}_fix`, key, linkSpec(pointsAt, { from: 'w', to: 'n', via: above(x) }))
  }

  d.link('rider', 'app', linkSpec(request, { from: 'e', to: 'w' }))
  // South along the lane beside the services, then on along the dock's line into the gateway.
  d.link('app', 'gateway', linkSpec(request, { from: 'e', to: 'w', via: [[X.lane, Z.marks], [X.lane, Z.things]] }))
  d.link('dock', 'gateway', linkSpec(request, { from: 'e', to: 'w' }))
  d.link('gateway', 'rentals', linkSpec(request, { from: 'e', to: 'w' }))
  d.link('rentals', 'database', linkSpec(request, { from: 'e', to: 'w' }))

  // A viewpoint only makes sense where there are layers to look between. The example opens on this one, under
  // the phases' window, where the stage is wide and low: straight from the south, since any turn lays the wide
  // sheets across it, and high enough that the south edge of the upper sheet lies south of every name of a
  // thing. The distance is for the stage once the roadmap has opened under it: every shape then stands between
  // the phases' window and the bars at its foot in a window 1,280 by 800.
  if (layered) d.view('overview', 'Overview', orbitPose([0, 120, 20], 0, 57, 3620))

  return d.build()
}

/** The threats and the fixes beside the things of the bike share, on a single layer. */
export function threatsAndFixes(theme?: string): ArchDocument {
  return buildThreats(false, theme)
}

/** The same drawing on two layers: the bike share below, the threats and the fixes above it. */
export function threatsInLayers(theme?: string): ArchDocument {
  return buildThreats(true, theme)
}
