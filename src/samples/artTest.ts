import { parseArtwork, serializeArtwork } from '../art/parse'
import robotSvg from '../art/testing/robot.svg?raw'
import type { ArchDocument } from '../model/types'
import { orbitPose, startDiagram } from './builder'
import { fill, layerTint, lineColor } from './palette'

/**
 * Shapes made of their own artwork, for tests and screenshots rather than for people: the same small robot
 * (src/art/testing/robot.svg) at its natural size, enlarged, shrunk, stretched, turned, lifted and recoloured,
 * on two layers, joined by every style of connector, with a diagram inside the big one.
 *
 * The artwork travels in the shapes themselves (`artSvg`), so this diagram looks the same in every shape theme.
 * Like the other diagrams for testing its content is frozen: tests address its shapes by id.
 */

/**
 * The robot as a shape carries it: in the canonical form the app writes artwork in, which is what a file that
 * has been saved and opened again holds. So this diagram comes back from a file exactly as it was built.
 */
export const ROBOT_ARTWORK = canonicalArtwork(robotSvg)

function canonicalArtwork(svg: string): string {
  const { artwork } = parseArtwork(svg)
  return artwork ? serializeArtwork(artwork) : svg
}

export function artTest(theme?: string): ArchDocument {
  const robot = ROBOT_ARTWORK
  const d = startDiagram('Artwork test', { shapeTheme: theme })

  d.layer('floor', { name: 'Floor', color: layerTint('blue'), ground: true })
  d.layer('deck', { name: 'Deck', color: layerTint('orange') })

  /* -------------------------------------------------------------- floor */

  // As drawn: 96 by 96, on a base 24 high, in the artwork's own green.
  d.shape('floor', 'robot', { artSvg: robot, label: 'Robot', at: [-320, 0] })
  d.shape('floor', 'big_robot', { artSvg: robot, label: 'Big robot', at: [0, 0], size: { width: 192, depth: 192, height: 40 } })
  d.shape('floor', 'small_robot', { artSvg: robot, label: 'Small and turned', at: [320, -140], size: { width: 48, depth: 48, height: 12 }, rotation: 45 })
  // Stretched, and turned a quarter: its footprint is taller than it is wide.
  d.shape('floor', 'wide_robot', { artSvg: robot, label: 'Stretched and turned', at: [320, 160], size: { width: 180, depth: 96 }, rotation: 90 })
  d.shape('floor', 'plain', { label: 'Plain box', at: [-600, 0] })

  /* --------------------------------------------------------------- deck */

  // The body takes the shape's fill; the rest of the artwork keeps its colours.
  d.shape('deck', 'blue_robot', { artSvg: robot, label: 'Blue robot', at: [-320, -300], style: { fill: fill('sky') } })
  d.shape('deck', 'lifted_robot', { artSvg: robot, label: 'Lifted and turned', at: [40, -320], lift: 60, rotation: -30 })

  /* --------------------------------------------------------- connectors */

  d.link('robot', 'big_robot', { from: 'e', to: 'w', label: 'orthogonal' })
  d.link('big_robot', 'small_robot', { routing: 'curved', label: 'curved' })
  d.link('big_robot', 'wide_robot', { routing: 'straight', style: { dash: 'dashed', color: lineColor('blue') } })
  d.link('plain', 'robot', { from: 'e', to: 'w' })
  // Between the layers.
  d.link('robot', 'blue_robot', { label: 'riser' })
  d.link('blue_robot', 'lifted_robot', { from: 'e', to: 'w', style: { arrowStart: 'arrow' } })
  d.link('lifted_robot', 'big_robot', { style: { dash: 'dotted', color: lineColor('orange') } })

  /* ----------------------------------------------------- diagram inside */

  const inside = d.diagram('inside_robot', 'Inside the robot')
  inside.layer('parts', { name: 'Parts', color: layerTint('green') })
  inside.shape('parts', 'battery', { kind: 'cylinder', label: 'Battery', at: [-260, 0], size: { width: 100, depth: 100, height: 60 }, style: { fill: fill('yellow') } })
  inside.shape('parts', 'head', { artSvg: robot, label: 'Head', at: [0, 0] })
  inside.shape('parts', 'arm', { artSvg: robot, label: 'Arm, upside down', at: [260, 0], size: { width: 72, depth: 72, height: 16 }, rotation: 180, style: { fill: fill('pink') } })
  inside.link('battery', 'head', { from: 'e', to: 'w' })
  inside.link('head', 'arm', { from: 'e', to: 'w' })
  d.explode('big_robot', 'inside_robot')

  /* -------------------------------------------------------------- views */

  d.view('overview', 'Overview', orbitPose([0, 80, -40], 28, 34, 1500))

  return d.build()
}
