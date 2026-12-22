// @vitest-environment jsdom
import { act } from 'react'
import * as THREE from 'three'
import type { BufferGeometry, Mesh, MeshBasicMaterial, Object3D, Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The picture that a plain shape wears on its flat top, on the stage: the real shape components on the stage of
 * ringStage.testkit.tsx, with a loader of textures that answers a picture of 64 by 32. What is checked is what is
 * mounted and how often a thing is made or asked, by counts. How it looks is checked against the running app.
 */

/** How often the top of a shape was asked of the geometry, and what the count of the stage was asked in each claim. */
const asked = vi.hoisted(() => ({ tops: 0, claims: [] as { weight: number; picture: object }[] }))

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)
vi.mock('../../geometry/shapes3d', async (original) => {
  const real = await original<typeof import('../../geometry/shapes3d')>()
  return {
    ...real,
    flatTop: (...call: Parameters<typeof real.flatTop>) => {
      asked.tops++
      return real.flatTop(...call)
    },
  }
})
vi.mock('../noteDoc/notePictureShares', async (original) => {
  const real = await original<typeof import('../noteDoc/notePictureShares')>()
  return {
    ...real,
    pictureShares: (...call: Parameters<typeof real.pictureShares>) => {
      const count = real.pictureShares(...call)
      return {
        ...count,
        claim: (...claim: Parameters<typeof count.claim>) => {
          const said = claim[1]
          if (said !== null) asked.claims.push({ weight: said.weight, picture: said.picture as object })
          return count.claim(...claim)
        },
      }
    },
  }
})

import { MOST_PIXELS_OF_A_SHAPE } from '../../art/drawnSize'
import { notDrawnSays } from '../../art/imageText'
import { gifHead, photoAddress, pngHead } from '../../art/testing/madePhotos'
import { entry, factsOf } from '../../files/table'
import type { DocFile } from '../../files/table'
import { createNode } from '../../model/defaults'
import { withFillRun } from '../../model/fillRun'
import type { NodeStyle, ShapeKind } from '../../model/types'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { closeStage, frame, mount, openStage, shape, show, state } from './ringStage.testkit'
import { SHAPE_FACE, ShapeFace } from './ShapeFace'
import { faceNotDrawn } from './shapeFaceSays'

type Face = Mesh<BufferGeometry, MeshBasicMaterial>

/** A made picture of 64 by 32 with its bytes inside the drawing: twice as wide as high. */
const REEDS = entry('reeds.png', factsOf(pngHead(64, 32)), { data: photoAddress(pngHead(64, 32)) })
/** A text as the bytes of a file, written by the numbers of its letters: "<svg onload=", "<html>". */
const DRAWING_WITH_SCRIPT = Uint8Array.from([60, 115, 118, 103, 32, 111, 110, 108, 111, 97, 100, 61])
const PAGE = Uint8Array.from([60, 104, 116, 109, 108, 62])
/** An entry that says a PNG over these bytes, kept inside the drawing. */
const claimed = (name: string, bytes: Uint8Array): DocFile => entry(name, { ...factsOf(bytes), type: 'image/png' }, { data: photoAddress(bytes) })
/** An entry whose bytes are neither inside the drawing nor in any store. */
const AWAY = entry('away.png', { ...factsOf(pngHead(48, 48)), type: 'image/png' })

const PLAIN_KINDS: ShapeKind[] = ['box', 'roundedBox', 'ellipse', 'hexagon', 'diamond', 'parallelogram']

interface Laid {
  id: string
  kind?: ShapeKind
  art?: string
  width?: number
  style?: Partial<NodeStyle>
}

/** Lays these shapes into the drawing of the stage, each with the picture `f1` unless its style says otherwise, and the table of files. */
function lay(shapes: Laid[], files: Record<string, DocFile> = { f1: REEDS }): void {
  act(() =>
    useDoc.setState((s) => {
      const nodes = { ...s.doc.nodes }
      shapes.forEach(({ id, kind, art, width, style }, at) => {
        const node = createNode({ id, ...(art ? { art } : { kind: kind ?? 'box' }), layerId: s.doc.layers[0].id, x: at * 300, z: 2000, label: id, style: { picture: 'f1', ...style } })
        nodes[id] = width === undefined ? node : { ...node, size: { ...node.size, width } }
      })
      return { doc: { ...s.doc, nodes, files } }
    }),
  )
}

/** Draws frames until the count, the load and the turn of a new picture have answered. */
async function frames(count = 8): Promise<void> {
  for (let n = 0; n < count; n++) {
    frame()
    await act(async () => {
      await Promise.resolve()
    })
  }
}

const meshesUnder = (root: Object3D): Mesh[] => {
  const found: Mesh[] = []
  root.traverse((object) => void ((object as Mesh).isMesh && found.push(object as Mesh)))
  return found
}
const facesUnder = (root: Object3D): Face[] => meshesUnder(root).filter((mesh): mesh is Face => mesh.name === SHAPE_FACE)
const faceOf = (id: string): Face => facesUnder(shape(id))[0]
const said = () => useUI.getState().toasts.map((toast) => toast.message)
/** How many tiles a face shows from west to east, by the coordinates of its piece. */
function tilesAcross(face: Face): number {
  const across = Array.from({ length: face.geometry.getAttribute('uv').count }, (_, at) => face.geometry.getAttribute('uv').getX(at))
  return Math.max(...across) - Math.min(...across)
}

let clones: ReturnType<typeof vi.spyOn>
let loads: ReturnType<typeof vi.spyOn>

beforeEach(async () => {
  asked.tops = 0
  asked.claims = []
  await openStage()
  loads = vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((_address, loaded) => {
    const texture = new THREE.Texture()
    texture.image = { width: 64, height: 32 }
    queueMicrotask(() => loaded?.(texture as Texture<HTMLImageElement>))
    return texture as Texture<HTMLImageElement>
  })
  clones = vi.spyOn(THREE.Texture.prototype, 'clone')
  useRemote.setState({ connected: false })
  useUI.setState({ toasts: [] })
})

afterEach(() => {
  closeStage()
  vi.restoreAllMocks()
})

describe('which shape wears its picture on the stage', () => {
  it('a shape with no word holds the meshes that it holds with a picture that is not there, and no face', async () => {
    lay([{ id: 'bare', style: { picture: undefined } }, { id: 'worded', style: { picture: 'f7' } }])
    mount(['bare', 'worded'])
    await frames()
    expect(meshesUnder(shape('worded')).length).toBe(meshesUnder(shape('bare')).length)
    expect(facesUnder(state().scene)).toEqual([])
  })

  it('one mesh more where a face is drawn', async () => {
    lay([{ id: 'bare', style: { picture: undefined } }, { id: 'tiled' }])
    mount(['bare', 'tiled'])
    await frames()
    expect(meshesUnder(shape('tiled')).length).toBe(meshesUnder(shape('bare')).length + 1)
    expect(facesUnder(shape('tiled')).length).toBe(1)
  })

  it.each(PLAIN_KINDS)('a %s mounts one face', async (kind) => {
    lay([{ id: 'tiled', kind }])
    mount(['tiled'])
    await frames()
    expect(facesUnder(state().scene).length).toBe(1)
  })

  it('an icon, a picture shape, a text, a zone and a cylinder with the word mount none, and the word stays in the document', async () => {
    const others: Laid[] = [{ id: 'icon', art: 'tiles/planning' }, { id: 'photo', kind: 'image' }, { id: 'words', kind: 'text' }, { id: 'area', kind: 'zone' }, { id: 'drum', kind: 'cylinder' }]
    lay(others)
    mount(others.map(({ id }) => id))
    await frames()
    expect(facesUnder(state().scene)).toEqual([])
    expect(others.map(({ id }) => useDoc.getState().doc.nodes[id].style.picture)).toEqual(['f1', 'f1', 'f1', 'f1', 'f1'])
    expect(loads).not.toHaveBeenCalled()
  })

  it('the face is not lit, takes no pointer, throws no shadow, lies above the top and wears the picture', async () => {
    lay([{ id: 'tiled' }])
    mount(['tiled'])
    await frames()
    const face = faceOf('tiled')
    const { height } = useDoc.getState().doc.nodes.tiled.size
    expect(face.material.type).toBe('MeshBasicMaterial')
    expect(face.material.map).not.toBeNull()
    expect(face.material.toneMapped).toBe(false)
    expect(face.castShadow).toBe(false)
    expect(face.raycast(new THREE.Raycaster(), [])).toBeNull()
    expect(face.position.y).toBeGreaterThan(height)
    expect(face.position.y).toBeLessThan(height + 0.05)
  })
})

describe('the count: many shapes of one picture', () => {
  it('2,000 equal shapes: one load, one twin, one piece, and one claim a frame', async () => {
    const equal = Array.from({ length: 2000 }, (_, at) => `n${at}`)
    show(
      <>
        {equal.map((id) => (
          <ShapeFace key={id} nodeId={id} kind="box" size={{ width: 120, depth: 80, height: 20 }} file={REEDS} tile={40} opacity={1} />
        ))}
      </>,
    )
    await frames()
    const faces = facesUnder(state().scene)
    expect(faces.length).toBe(2000)
    expect(loads).toHaveBeenCalledTimes(1)
    expect(clones).toHaveBeenCalledTimes(1)
    expect(asked.tops).toBe(1)
    expect(new Set(faces.map((face) => face.geometry)).size).toBe(1)
    expect(new Set(faces.map((face) => face.material.map)).size).toBe(1)
    asked.claims = []
    frame()
    expect(asked.claims).toEqual([{ weight: 64 * 32, picture: asked.claims[0]?.picture }])
  })

  it('a shape twice as wide shows as many tiles more as its width gained, by its coordinates: the twin is not touched', async () => {
    lay([{ id: 'narrow', width: 120 }, { id: 'wide', width: 240 }])
    mount(['narrow', 'wide'])
    await frames()
    expect(tilesAcross(faceOf('wide')) - tilesAcross(faceOf('narrow'))).toBeCloseTo(120 / 40, 5)
    const twin = faceOf('wide').material.map as Texture
    expect(faceOf('narrow').material.map).toBe(twin)
    expect([twin.repeat.toArray(), twin.offset.toArray()]).toEqual([[1, 1], [0, 0]])
    expect(clones).toHaveBeenCalledTimes(1)
  })

  it('a tile is 40 wide where no width is said, and as deep as the picture is high to its width', async () => {
    lay([{ id: 'unsaid' }, { id: 'forty', style: { pictureTile: 40 } }, { id: 'eighty', style: { pictureTile: 80 } }])
    mount(['unsaid', 'forty', 'eighty'])
    await frames()
    expect(faceOf('unsaid').geometry).toBe(faceOf('forty').geometry)
    expect(tilesAcross(faceOf('forty'))).toBeCloseTo(tilesAcross(faceOf('eighty')) * 2, 5)
    const tiles = faceOf('forty').geometry.getAttribute('uv')
    const down = Array.from({ length: tiles.count }, (_, at) => tiles.getY(at))
    const { depth } = useDoc.getState().doc.nodes.forty.size
    // The picture is twice as wide as high: a tile 40 wide is 20 deep.
    expect(Math.max(...down) - Math.min(...down)).toBeGreaterThan((depth - 20) / 20)
  })

  it('the piece leaves the card when no shape draws it, and the twin with the last shape of its picture', async () => {
    lay([{ id: 'tiled' }])
    mount(['tiled'])
    await frames()
    const face = faceOf('tiled')
    const gone = { piece: 0, twin: 0 }
    face.geometry.addEventListener('dispose', () => void gone.piece++)
    ;(face.material.map as Texture).addEventListener('dispose', () => void gone.twin++)
    mount([])
    expect(gone).toEqual({ piece: 1, twin: 1 })
  })
})

describe('a picture that is not drawn: the fill of the shape and one sentence a picture', () => {
  const fifty = Array.from({ length: 50 }, (_, at) => ({ id: `s${at}` }))

  it.each<[string, DocFile, string]>([
    ['says PNG over the bytes of a drawing with a script', claimed('lies.png', DRAWING_WITH_SCRIPT), faceNotDrawn('lies.png', 'no-picture')],
    ['says PNG over the bytes of a page', claimed('lies.png', PAGE), faceNotDrawn('lies.png', 'no-picture')],
    ['says 60,000 by 60,000 in its first bytes', claimed('vast.png', pngHead(60_000, 60_000)), notDrawnSays(['too-many-pixels'], 'of the drawing', MOST_PIXELS_OF_A_SHAPE)],
    ['is a GIF that says no size', claimed('sizeless.png', gifHead(64, 64).subarray(0, 6)), notDrawnSays(['no-size'], 'of the drawing', MOST_PIXELS_OF_A_SHAPE)],
    ['is not here', AWAY, faceNotDrawn('away.png', 'not-here')],
  ])('an entry that %s: no mesh, no load, one sentence for 50 shapes', async (_, file, sentence) => {
    lay(fifty, { f1: file })
    mount(fifty.map(({ id }) => id))
    await frames()
    expect(facesUnder(state().scene)).toEqual([])
    expect(loads).not.toHaveBeenCalled()
    expect(said()).toEqual([sentence])
  })
})

describe('a shape that says a picture and a gradient', () => {
  /** A run from a pale straw into a deep moss, to the right. */
  const style = (more: Partial<NodeStyle> = {}): Partial<NodeStyle> => ({ ...withFillRun({ ...useDoc.getState().doc.nodes.box.style }, { from: '#fff6d8', to: '#2f5d2a', direction: 'right' }), ...more })
  /** Whether a part of the body of the shape paints by the colours of its corners, as a fill that runs does. */
  const runs = (id: string): boolean => shape(id).children.some((part) => (part as Mesh).isMesh === true && (part as Mesh).geometry.hasAttribute('color'))

  it('draws the picture and no gradient, whether the bytes have come or not; the document keeps both words', async () => {
    lay([{ id: 'run', style: style({ picture: undefined }) }, { id: 'both', style: style() }, { id: 'away', style: style({ picture: 'f2' }) }], { f1: REEDS, f2: AWAY })
    const before = structuredClone(useDoc.getState().doc)
    mount(['run', 'both', 'away'], false)
    // Before any frame and any byte: the gradient of the shape that wears a picture is not drawn.
    expect([runs('run'), runs('both'), runs('away')]).toEqual([true, false, false])
    await frames()
    expect([runs('run'), runs('both'), runs('away')]).toEqual([true, false, false])
    expect([facesUnder(shape('run')).length, facesUnder(shape('both')).length, facesUnder(shape('away')).length]).toEqual([0, 1, 0])
    expect(useDoc.getState().doc).toEqual(before)
    expect(useDoc.getState().doc.nodes.both.style).toMatchObject({ picture: 'f1', fillFrom: '#fff6d8', fillTo: '#2f5d2a' })
  })
})
