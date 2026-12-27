import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { buildRelief, paintedArtwork } from '../../../art'
import { backgroundOf } from '../../../model/backgroundOf'
import { selectionColor } from '../../../model/colors'
import { layerElevation } from '../../../model/layers'
import { shapeThemeOf } from '../../../model/themes'
import type { Color, NodeItem, Vec2 } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { previewNode } from '../create'
import { outlineOf } from '../footprint'
import { knownImageFootprint, loadImageFootprint } from '../imageSize'
import type { Footprint } from '../imageSize'
import { newTextLook } from '../newText'
import { useVisuals } from '../visuals'
import { FatLine } from './FatLine'
import { noRaycast, RENDER_ORDER } from './screen'

/** The footprint outline as flat x, y, z triples on the plane y. */
function ring(outline: readonly Vec2[], y: number): number[] {
  return outline.flatMap((p) => [p.x, y, p.z])
}

/** A flat region of a footprint: an outline and the holes cut out of it. */
interface Region {
  outer: readonly Vec2[]
  holes: readonly (readonly Vec2[])[]
}

/** Regions of a footprint extruded upward from the shape's base to a height. */
function slabGeometry(regions: readonly Region[], height: number): THREE.BufferGeometry {
  // THREE.Shape lives in the XY plane and is extruded along +Z. Turned a quarter about X (below), its Y axis
  // points to world −Z and the extrusion to world +Y, hence the flipped sign.
  const flat = (p: Vec2) => new THREE.Vector2(p.x, -p.z)
  const shapes = regions.map((region) => {
    const shape = new THREE.Shape(region.outer.map(flat))
    shape.holes = region.holes.map((hole) => new THREE.Path(hole.map(flat)))
    return shape
  })
  const geometry = new THREE.ExtrudeGeometry(shapes, { depth: Math.max(height, 0.5), bevelEnabled: false })
  geometry.rotateX(-Math.PI / 2)
  return geometry
}

/** One piece of a ghost: a tinted, translucent solid. */
interface Slab {
  geometry: THREE.BufferGeometry
  color: string
  /** 0..1, on top of the ghost's own faintness. */
  opacity: number
}

/** A fine line of a picture, lying on one of its slabs. */
interface Mark {
  /** Flat x, y, z triples in the shape's own frame. */
  points: number[]
  closed: boolean
  color: string
  /** In world units. */
  width: number
  opacity: number
}

/**
 * What the ghost of a shape is made of. A basic shape is one block: its footprint at its height, which shows
 * how much room it will take. A shape made of artwork is the relief of its picture, slab by slab in the
 * picture's own colours with its fine marks on top, so that the ghost of a concept is recognisably that
 * concept in the diagram's theme.
 */
function partsOf(node: NodeItem, outline: readonly Vec2[], canvas: Color): { slabs: Slab[]; marks: Mark[] } {
  const art = node.kind === 'art' ? paintedArtwork(node, canvas) : null
  if (!art) {
    const block = slabGeometry([{ outer: outline, holes: [] }], node.size.height)
    return { slabs: [{ geometry: block, color: node.style.fill, opacity: 1 }], marks: [] }
  }
  const relief = buildRelief(art, node.size, node.style.fill)
  return {
    slabs: relief.layers.map((layer) => ({
      geometry: slabGeometry(layer.regions, layer.top),
      color: layer.color,
      opacity: layer.opacity,
    })),
    marks: relief.marks.flatMap((mark) =>
      mark.lines.map((line) => ({
        points: line.points.flatMap((p) => [p.x, mark.y, p.z]),
        closed: line.closed,
        color: mark.color,
        width: mark.width,
        opacity: mark.opacity,
      })),
    ),
  }
}

/** The proportions of an armed picture, once they have been read (the ghost then takes them). */
function useImageFootprint(src: string | undefined): Footprint | undefined {
  const [loaded, setLoaded] = useState<{ src: string; size: Footprint } | null>(null)
  useEffect(() => {
    if (!src || knownImageFootprint(src)) return
    let live = true
    void loadImageFootprint(src).then((size) => {
      if (live && size) setLoaded({ src, size })
    })
    return () => {
      live = false
    }
  }, [src])
  if (!src) return undefined
  return knownImageFootprint(src) ?? (loaded?.src === src ? loaded.size : undefined)
}

function Ghost({ node }: { node: NodeItem }) {
  const background = useDoc((s) => backgroundOf(s.doc))
  const outline = useMemo(() => outlineOf(node), [node])
  const { slabs, marks } = useMemo(() => partsOf(node, outline, background), [node, outline, background])
  useEffect(
    () => () => {
      for (const slab of slabs) slab.geometry.dispose()
    },
    [slabs],
  )
  const height = node.size.height
  const base = useMemo(() => ring(outline, 0), [outline])
  const top = useMemo(() => ring(outline, height), [outline, height])
  const color = selectionColor(background)
  /** The ghost is the relief of a piece of artwork rather than one block. */
  const relief = node.kind === 'art' && slabs.length + marks.length > 0
  // Zones are faint to begin with, and free text has no body at all: their ghosts are little more than the
  // outline, where a solid shape's is a tinted block. A picture has to stay readable as a picture.
  const strength = node.kind === 'text' ? 0.12 : relief ? 0.5 : Math.max(0.14, 0.42 * node.style.opacity)
  return (
    <>
      {slabs.map((slab, i) => (
        // Drawn in the order of the picture, back to front: later slabs stand taller and lie on top. The slabs
        // of a picture stand inside one another, so they hide each other's buried walls; a lone block does not
        // need to, and leaves the depth of the scene alone.
        <mesh key={i} geometry={slab.geometry} raycast={noRaycast} renderOrder={RENDER_ORDER.ghost + i / (slabs.length + 1)}>
          <meshStandardMaterial color={slab.color} transparent opacity={strength * slab.opacity} depthWrite={relief} roughness={0.9} />
        </mesh>
      ))}
      {marks.map((mark, i) => (
        <FatLine
          key={i}
          points={mark.points}
          closed={mark.closed}
          color={mark.color}
          width={mark.width}
          worldUnits
          // Thin lines carry what the picture says (the sign on a tile), so they fade less than its masses.
          opacity={Math.min(1, strength * 1.5) * mark.opacity}
          renderOrder={RENDER_ORDER.ghost + 1}
        />
      ))}
      <FatLine points={base} closed color={color} width={1.5} renderOrder={RENDER_ORDER.ghost + 1} />
      {/* The top of a block; a relief shows how tall it stands by itself. */}
      {!relief && height > 4 && (
        <FatLine points={top} closed color={color} width={1} opacity={0.55} renderOrder={RENDER_ORDER.ghost + 1} />
      )}
    </>
  )
}

/**
 * The translucent stand-in for the shape the place tool is armed with. It follows the pointer on the active
 * layer's plane, already snapped, so what you see is exactly where a click will drop the shape.
 *
 * An armed concept is shown the way the diagram's shape theme draws it: where the theme has artwork for it,
 * the ghost is that artwork (its picture, outline, size and colour) instead of the basic shape.
 * Built from footprint outlines and artwork alone, so it needs nothing from the module that draws real shapes.
 *
 * A free text is shown as large as it will land at the spot the ghost stands on (../newText.ts): on a drawing
 * that is seen whole its box is the box the words will have, not the few px of a text as it is made.
 */
export function PlacementGhost() {
  const at = useVisuals((s) => s.ghost)
  const placing = useUI((s) => (s.tool === 'place' ? s.placing : null))
  const layerId = useUI((s) => s.activeLayerId)
  const elevation = useDoc((s) => layerElevation(s.doc, layerId))
  const theme = useDoc((s) => shapeThemeOf(s.doc))
  const picture = useImageFootprint(placing?.imageSrc)
  const node = useMemo(() => {
    if (!placing) return null
    const preview = previewNode(placing, theme)
    return picture ? { ...preview, size: { ...preview.size, ...picture } } : preview
  }, [placing, theme, picture])
  // The size changes by the steps of the ladder alone, so the ghost is made anew at a step and not at every move.
  const look = placing && at ? newTextLook(placing, layerId, at) : undefined
  const words = look?.style.fontSize
  const width = look?.size.width
  const depth = look?.size.depth
  const shown = useMemo(
    () => (node && words !== undefined && width !== undefined && depth !== undefined ? { ...node, size: { ...node.size, width, depth }, style: { ...node.style, fontSize: words } } : node),
    [node, words, width, depth],
  )
  if (!at || !shown) return null
  return (
    <group position={[at.x, elevation, at.z]}>
      <Ghost node={shown} />
    </group>
  )
}
