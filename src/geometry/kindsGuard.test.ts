import type { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { KINDS } from '../model/defaults'
import type { ShapeKind, Size3 } from '../model/types'
import { nodeParts } from './shapes3d'

/**
 * The guard of the zones' walls (the owner's fifty-fifth message): a zone became a walled enclosure by ONE branch
 * of `buildParts`, and every other kind is built as it was before that branch. What is pinned here was written
 * from the tree BEFORE the wall's first line and is not changed by the wall's hand: the parts of every kind but
 * the zone, at its usual size and at one other, with and without a line.
 */

const OTHER_KINDS = (Object.keys(KINDS) as ShapeKind[]).filter((kind) => kind !== 'zone')

/** Another size than the kind's usual one: wider, less deep, taller. */
function other(size: Size3): Size3 {
  return { width: Math.round(size.width * 1.5), depth: Math.max(20, Math.round(size.depth * 0.75)), height: size.height + 10 }
}

const round = (value: number) => Math.round(value * 100) / 100

/** One part in a line: how many triangles, the box they stand in, and the sums of their positions and normals. */
function said(geometry: BufferGeometry | null): string {
  if (!geometry) return 'none'
  const positions = geometry.getAttribute('position')
  if (!positions || positions.count === 0) return 'empty'
  const normals = geometry.getAttribute('normal')
  const sum = (attribute: typeof positions) => {
    let total = 0
    for (let k = 0; k < attribute.array.length; k++) total += attribute.array[k]
    return round(total)
  }
  const box = geometry.boundingBox
  const corner = box ? `${[box.min.x, box.min.y, box.min.z].map(round).join(',')} to ${[box.max.x, box.max.y, box.max.z].map(round).join(',')}` : 'no box'
  return `${(geometry.index?.count ?? 0) / 3} triangles in ${corner}, positions ${sum(positions)}, normals ${sum(normals)}`
}

function parts(kind: ShapeKind, size: Size3, stroke: number): string {
  const built = nodeParts(kind, size, stroke)
  return `${kind} ${size.width} x ${size.depth} x ${size.height}, line ${stroke}: fill ${said(built.fill)}; rim ${said(built.rim)}; trim ${said(built.trim)}`
}

describe('every kind that is no zone is built as it was before the zones got walls', () => {
  it('at its usual size, with the kind’s own line and with a line of 2', () => {
    expect(OTHER_KINDS.flatMap((kind) => [parts(kind, KINDS[kind].size, KINDS[kind].style.strokeWidth ?? 0), parts(kind, KINDS[kind].size, 2)])).toMatchInlineSnapshot(`
      [
        "roundedBox 160 x 80 x 28, line 0: fill 476 triangles in -80,0,-40 to 80,28,40, positions 7760.57, normals 113.57; rim none; trim none",
        "roundedBox 160 x 80 x 28, line 2: fill 284 triangles in -80,0,-40 to 80,28,40, positions 5259.19, normals 95.33; rim 288 triangles in -80,25.6,-40 to 80,27.97,40, positions 5186.15, normals 192; trim none",
        "box 160 x 80 x 28, line 0: fill 36 triangles in -80,0,-40 to 80,28,40, positions 1181.43, normals 18.93; rim none; trim none",
        "box 160 x 80 x 28, line 2: fill 20 triangles in -80,0,-40 to 80,28,40, positions 764.53, normals 15.89; rim 24 triangles in -80,25.6,-40 to 80,27.97,40, positions 864.36, normals 32; trim none",
        "diamond 150 x 110 x 28, line 0: fill 36 triangles in -75,0,-55 to 75,28,55, positions 1181.43, normals 18.93; rim none; trim none",
        "diamond 150 x 110 x 28, line 2: fill 20 triangles in -75,0,-55 to 75,28,55, positions 764.53, normals 15.89; rim 24 triangles in -75,25.6,-55 to 75,27.97,55, positions 864.36, normals 32; trim none",
        "ellipse 130 x 90 x 28, line 0: fill 716 triangles in -65,0,-45 to 65,28,45, positions 11640.85, normals 170.35; rim none; trim none",
        "ellipse 130 x 90 x 28, line 2: fill 428 triangles in -65,0,-45 to 65,28,45, positions 7888.78, normals 142.99; rim 432 triangles in -65,25.6,-45 to 65,27.97,45, positions 7779.23, normals 288; trim none",
        "hexagon 150 x 100 x 28, line 0: fill 56 triangles in -75,0,-50 to 75,28,50, positions 1772.14, normals 28.39; rim none; trim none",
        "hexagon 150 x 100 x 28, line 2: fill 32 triangles in -75,0,-50 to 75,28,50, positions 1146.8, normals 23.83; rim 36 triangles in -75,25.6,-50 to 75,27.97,50, positions 1296.54, normals 48; trim none",
        "parallelogram 170 x 80 x 28, line 0: fill 36 triangles in -85,0,-40 to 85,28,40, positions 1181.43, normals 18.93; rim none; trim none",
        "parallelogram 170 x 80 x 28, line 2: fill 20 triangles in -85,0,-40 to 85,28,40, positions 764.53, normals 15.89; rim 24 triangles in -85,25.6,-40 to 85,27.97,40, positions 864.36, normals 32; trim none",
        "cloud 160 x 110 x 32, line 0: fill 1196 triangles in -79.95,0,-53.89 to 80,32,53.35, positions 24193.72, normals 292.96; rim none; trim none",
        "cloud 160 x 110 x 32, line 2: fill 716 triangles in -79.95,0,-53.89 to 80,32,53.35, positions 16365.8, normals 246.87; rim 720 triangles in -79.95,29.6,-53.89 to 80,31.97,53.35, positions 16135.43, normals 500; trim none",
        "cylinder 120 x 120 x 90, line 0: fill 1668 triangles in -60,0,-60 to 60,90,60, positions 81599.56, normals 179.82; rim none; trim none",
        "cylinder 120 x 120 x 90, line 2: fill 908 triangles in -60,0,-60 to 60,90,60, positions 54535.05, normals 302.94; rim 456 triangles in -60,87.6,-60 to 60,89.97,60, positions 27059.41, normals 304; trim 760 triangles in -60,28.5,-60 to 60,90,60, positions 41040, normals 760",
        "pipe 190 x 64 x 64, line 0: fill 1536 triangles in -95,0,-32 to 95,64,32, positions 43008, normals 0; rim none; trim none",
        "pipe 190 x 64 x 64, line 2: fill 768 triangles in -95,0,-32 to 95,64,32, positions 24576, normals 0; rim 576 triangles in -95,1,-31 to 95,63,31, positions 12288, normals 384; trim 384 triangles in -69.8,0,-32 to 69.8,64,32, positions 12288, normals 384",
        "person 64 x 72 x 10, line 0: fill 642 triangles in -31.36,0,-36 to 31.36,10,36, positions 554.8, normals 103.01; rim none; trim none",
        "person 64 x 72 x 10, line 2: fill 382 triangles in -31.36,0,-36 to 31.36,10,36, positions 206.22, normals 107.14; rim 390 triangles in -31.36,7.8,-36 to 31.36,9.99,36, positions 985.16, normals 268; trim none",
        "actor 56 x 56 x 120, line 0: fill 3454 triangles in -28,0,-28 to 28,120,28, positions 136941.39, normals 460.72; rim none; trim none",
        "actor 56 x 56 x 120, line 2: fill 3262 triangles in -28,0,-28 to 28,120,28, positions 136552.02, normals 442.48; rim 288 triangles in -28,3.6,-28 to 28,5.97,28, positions 962.15, normals 192; trim none",
        "note 150 x 150 x 6, line 0: fill 196 triangles in -75,0,-75 to 75,6,75, positions 650.46, normals 47.32; rim none; trim none",
        "note 150 x 150 x 6, line 2: fill 76 triangles in -75,0,-75 to 75,6,75, positions 213.6, normals 0; rim 160 triangles in -75,4.68,-75 to 75,6,75, positions 676.86, normals 120; trim none",
        "text 200 x 44 x 0, line 0: fill empty; rim none; trim none",
        "text 200 x 44 x 0, line 2: fill empty; rim none; trim none",
        "art 96 x 96 x 22, line 0: fill 36 triangles in -48,0,-48 to 48,22,48, positions 917.43, normals 18.93; rim none; trim none",
        "art 96 x 96 x 22, line 2: fill 20 triangles in -48,0,-48 to 48,22,48, positions 596.53, normals 15.89; rim 24 triangles in -48,19.6,-48 to 48,21.97,48, positions 672.36, normals 32; trim none",
        "image 220 x 150 x 6, line 0: fill 196 triangles in -110,0,-75 to 110,6,75, positions 650.46, normals 47.32; rim none; trim none",
        "image 220 x 150 x 6, line 2: fill 76 triangles in -110,0,-75 to 110,6,75, positions 213.6, normals 0; rim 160 triangles in -110,4.68,-75 to 110,6,75, positions 676.86, normals 120; trim none",
      ]
    `)
  })

  it('at another size, with no line and with a line of 3.5', () => {
    expect(OTHER_KINDS.flatMap((kind) => [parts(kind, other(KINDS[kind].size), 0), parts(kind, other(KINDS[kind].size), 3.5)])).toMatchInlineSnapshot(`
      [
        "roundedBox 240 x 60 x 38, line 0: fill 476 triangles in -120,0,-30 to 120,38,30, positions 10640.57, normals 113.57; rim none; trim none",
        "roundedBox 240 x 60 x 38, line 3.5: fill 188 triangles in -120,0,-30 to 120,38,30, positions 3532.8, normals 0; rim 384 triangles in -120,35.6,-30 to 120,38,30, positions 10755.77, normals 288; trim none",
        "box 240 x 60 x 38, line 0: fill 36 triangles in -120,0,-30 to 120,38,30, positions 1621.43, normals 18.93; rim none; trim none",
        "box 240 x 60 x 38, line 3.5: fill 12 triangles in -120,0,-30 to 120,38,30, positions 436.8, normals 0; rim 32 triangles in -120,35.6,-30 to 120,38,30, positions 1792.63, normals 48; trim none",
        "diamond 225 x 83 x 38, line 0: fill 36 triangles in -112.5,0,-41.5 to 112.5,38,41.5, positions 1621.43, normals 18.93; rim none; trim none",
        "diamond 225 x 83 x 38, line 3.5: fill 12 triangles in -112.5,0,-41.5 to 112.5,38,41.5, positions 436.8, normals 0; rim 32 triangles in -112.5,35.6,-41.5 to 112.5,38,41.5, positions 1792.63, normals 48; trim none",
        "ellipse 195 x 68 x 38, line 0: fill 836 triangles in -97.5,0,-34 to 97.5,38,34, positions 18620.99, normals 198.75; rim none; trim none",
        "ellipse 195 x 68 x 38, line 3.5: fill 332 triangles in -97.5,0,-34 to 97.5,38,34, positions 6182.4, normals 0; rim 672 triangles in -97.5,35.6,-34 to 97.5,38,34, positions 18822.59, normals 504; trim none",
        "hexagon 225 x 75 x 38, line 0: fill 56 triangles in -112.5,0,-37.5 to 112.5,38,37.5, positions 2432.14, normals 28.39; rim none; trim none",
        "hexagon 225 x 75 x 38, line 3.5: fill 20 triangles in -112.5,0,-37.5 to 112.5,38,37.5, positions 655.2, normals 0; rim 48 triangles in -112.5,35.6,-37.5 to 112.5,38,37.5, positions 2688.94, normals 72; trim none",
        "parallelogram 255 x 60 x 38, line 0: fill 36 triangles in -127.5,0,-30 to 127.5,38,30, positions 1621.43, normals 18.93; rim none; trim none",
        "parallelogram 255 x 60 x 38, line 3.5: fill 12 triangles in -127.5,0,-30 to 127.5,38,30, positions 436.8, normals 0; rim 32 triangles in -127.5,35.6,-30 to 127.5,38,30, positions 1792.63, normals 48; trim none",
        "cloud 240 x 83 x 42, line 0: fill 1196 triangles in -119.92,0,-40.66 to 120,42,40.26, positions 30787.48, normals 277.19; rim none; trim none",
        "cloud 240 x 83 x 42, line 3.5: fill 476 triangles in -119.92,0,-40.66 to 120,42,40.26, positions 10247.96, normals -8.5; rim 960 triangles in -119.92,39.6,-40.66 to 120,42,40.26, positions 31077.11, normals 750; trim none",
        "cylinder 180 x 90 x 100, line 0: fill 1932 triangles in -90,0,-45 to 90,100,45, positions 105043.7, normals 208.21; rim none; trim none",
        "cylinder 180 x 90 x 100, line 3.5: fill 876 triangles in -90,0,-45 to 90,100,45, positions 52588.8, normals 176; rim 704 triangles in -90,97.6,-45 to 90,100,45, positions 52454.9, normals 528; trim 880 triangles in -90,31.83,-45 to 90,100,45, positions 52800, normals 880",
        "pipe 285 x 48 x 74, line 0: fill 1536 triangles in -142.5,0,-24 to 142.5,74,24, positions 49728, normals 0; rim none; trim none",
        "pipe 285 x 48 x 74, line 3.5: fill 576 triangles in -142.5,0,-24 to 142.5,74,24, positions 24864, normals 0; rim 768 triangles in -142.5,0.36,-23.77 to 142.5,73.64,23.77, positions 17760, normals 480; trim 384 triangles in -113.9,0,-24 to 113.9,74,24, positions 14208, normals 384",
        "person 96 x 54 x 20, line 0: fill 642 triangles in -47.04,0,-27 to 47.04,20,27, positions 5870.43, normals 86.8; rim none; trim none",
        "person 96 x 54 x 20, line 3.5: fill 250 triangles in -47.04,0,-27 to 47.04,20,27, positions 1579.4, normals -32.86; rim 520 triangles in -47.04,17.6,-27 to 47.04,20,27, positions 6645.14, normals 402; trim none",
        "actor 84 x 42 x 130, line 0: fill 3454 triangles in -42,0,-21 to 42,130,21, positions 157362.87, normals 436.36; rim none; trim none",
        "actor 84 x 42 x 130, line 3.5: fill 3166 triangles in -42,0,-21 to 42,130,21, positions 156375.57, normals 322.79; rim 384 triangles in -42,3.9,-21 to 42,6,21, positions 1563.3, normals 288; trim none",
        "note 225 x 113 x 16, line 0: fill 196 triangles in -112.5,0,-56.5 to 112.5,16,56.5, positions 1793.57, normals 47.32; rim none; trim none",
        "note 225 x 113 x 16, line 3.5: fill 60 triangles in -112.5,0,-56.5 to 112.5,16,56.5, positions 592, normals 0; rim 160 triangles in -112.5,13.6,-56.5 to 112.5,16,56.5, positions 1841.57, normals 120; trim none",
        "text 300 x 33 x 10, line 0: fill empty; rim none; trim none",
        "text 300 x 33 x 10, line 3.5: fill empty; rim none; trim none",
        "art 144 x 72 x 32, line 0: fill 36 triangles in -72,0,-36 to 72,32,36, positions 1357.43, normals 18.93; rim none; trim none",
        "art 144 x 72 x 32, line 3.5: fill 12 triangles in -72,0,-36 to 72,32,36, positions 364.8, normals 0; rim 32 triangles in -72,29.6,-36 to 72,32,36, positions 1504.63, normals 48; trim none",
        "image 330 x 113 x 16, line 0: fill 196 triangles in -165,0,-56.5 to 165,16,56.5, positions 1793.57, normals 47.32; rim none; trim none",
        "image 330 x 113 x 16, line 3.5: fill 60 triangles in -165,0,-56.5 to 165,16,56.5, positions 592, normals 0; rim 160 triangles in -165,13.6,-56.5 to 165,16,56.5, positions 1841.57, normals 120; trim none",
      ]
    `)
  })
})
