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
import { NAME_PLATE } from './NodeLabel'
import { picturesOnTheirWay } from './imageTextures'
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

  it('where a face is drawn: one mesh more, and under a name the plate and its edge', async () => {
    lay([{ id: 'bare', style: { picture: undefined } }, { id: 'tiled' }])
    mount(['bare', 'tiled'])
    await frames()
    expect(meshesUnder(shape('tiled')).length).toBe(meshesUnder(shape('bare')).length + 3)
    expect(facesUnder(shape('tiled')).length).toBe(1)
    // With no name there is no plate: the face alone.
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: Object.fromEntries(Object.entries(s.doc.nodes).map(([id, node]) => [id, { ...node, label: '' }])) } })))
    await frames()
    expect(meshesUnder(shape('tiled')).length).toBe(meshesUnder(shape('bare')).length + 1)
  })

  it.each(PLAIN_KINDS)('a %s mounts one face', async (kind) => {
    lay([{ id: 'tiled', kind }])
    mount(['tiled'])
    await frames()
    expect(facesUnder(state().scene).length).toBe(1)
  })

  it('an icon, a picture shape, a text and a cylinder with the word mount none, and the word stays in the document', async () => {
    const others: Laid[] = [{ id: 'icon', art: 'tiles/planning' }, { id: 'photo', kind: 'image' }, { id: 'words', kind: 'text' }, { id: 'drum', kind: 'cylinder' }]
    lay(others)
    mount(others.map(({ id }) => id))
    await frames()
    expect(facesUnder(state().scene)).toEqual([])
    expect(others.map(({ id }) => useDoc.getState().doc.nodes[id].style.picture)).toEqual(['f1', 'f1', 'f1', 'f1'])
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

describe('the picture of a top that a stage still waits for', () => {
  it('is awaited from the commit that lays its shape until the top draws it, once however many shapes wear it', async () => {
    lay([{ id: 'tiled' }, { id: 'second' }])
    mount(['tiled', 'second'])
    expect(picturesOnTheirWay(state().scene)).toBe(true)
    await frames()
    expect([facesUnder(state().scene).length, picturesOnTheirWay(state().scene)]).toEqual([2, false])
    show([])
    expect(picturesOnTheirWay(state().scene)).toBe(false)
  })

  it.each([
    ['is not here', { f1: AWAY }],
    ['is no picture by its bytes', { f1: claimed('page.png', PAGE) }],
  ])('is awaited by nobody where the picture %s: the shape shows its colour for good', async (_why, files) => {
    lay([{ id: 'tiled' }], files)
    mount(['tiled'])
    await frames()
    expect([facesUnder(state().scene).length, picturesOnTheirWay(state().scene)]).toEqual([0, false])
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

describe('a picture that is not drawn: the fill of the shape and the sentence of that picture', () => {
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

describe('the pictures that no shape draws: one sentence a stage', () => {
  const SIZE = { width: 120, depth: 80, height: 20 }
  /** Entries that say PNG over the bytes of a page, each a file of its own. */
  const refused = (count: number): DocFile[] => Array.from({ length: count }, (_, at) => claimed(`lies-${at}.png`, PAGE))
  /** One shape for each of these pictures. */
  const wearing = (files: readonly DocFile[]) => (
    <>
      {files.map((file) => (
        <ShapeFace key={file.name} nodeId={file.name} kind="box" size={SIZE} file={file} tile={40} opacity={1} />
      ))}
    </>
  )
  /** What the page holds of sentences after each change of them, from now on. */
  function heard(): string[][] {
    const turns: string[][] = []
    stopHearing = useUI.subscribe((now, was) => void (now.toasts !== was.toasts && turns.push(now.toasts.map((toast) => toast.message))))
    return turns
  }
  let stopHearing = (): void => {}
  afterEach(() => stopHearing())
  const several = (count: string, first: string): string => `${count} pictures are not drawn on their shapes. The first is "${first}". The shapes keep their colour.`
  /** What React said of a loop of updates. */
  const loops = (errors: ReturnType<typeof vi.spyOn>): unknown[][] => errors.mock.calls.filter((call: unknown[]) => call.some((part) => String(part).includes('Maximum update depth')))

  it('2,000 different pictures: one sentence with their count and the first name, said once', async () => {
    const turns = heard()
    show(wearing(refused(2000)))
    await frames()
    expect(turns).toEqual([[several('2,000', 'lies-0.png')]])
  })

  it('2,000 different pictures whose drawing is replaced at once: nothing is said and nothing loops', async () => {
    const errors = vi.spyOn(console, 'error')
    const turns = heard()
    show(wearing(refused(2000)))
    show(null)
    await frames()
    expect(turns).toEqual([])
    expect(loops(errors)).toEqual([])
  })

  it('the sentence leaves with the drawing that it is said of', async () => {
    const errors = vi.spyOn(console, 'error')
    show(wearing(refused(2000)))
    await frames()
    expect(said()).toEqual([several('2,000', 'lies-0.png')])
    show(null)
    await frames()
    expect(said()).toEqual([])
    expect(loops(errors)).toEqual([])
  })

  it('says the count that stands in the stead of the sentence before it: one sentence at any time, and of one picture its own', async () => {
    const files = refused(3)
    show(wearing(files))
    await frames()
    expect(said()).toEqual([several('3', 'lies-0.png')])
    show(wearing(files.slice(1)))
    await frames()
    expect(said()).toEqual([several('2', 'lies-1.png')])
    show(wearing(files.slice(2)))
    await frames()
    expect(said()).toEqual([faceNotDrawn('lies-2.png', 'no-picture')])
  })

  it('a sentence that has left is not said again with fewer pictures, and is said with one more', async () => {
    const files = refused(4)
    show(wearing(files.slice(0, 3)))
    await frames()
    act(() => useUI.getState().toasts.forEach(({ id }) => useUI.getState().dismissToast(id)))
    show(wearing(files.slice(1, 3)))
    await frames()
    expect(said()).toEqual([])
    show(wearing(files.slice(1)))
    await frames()
    expect(said()).toEqual([several('3', 'lies-1.png')])
  })

  /** 24 pictures that each say 4,096 by a little less in their first bytes: more together than a stage holds at once, and each a file of its own. */
  const LARGE = Array.from({ length: 24 }, (_, at) => entry(`large-${at}.png`, factsOf(pngHead(4096, 4096 - at)), { data: photoAddress(pngHead(4096, 4096 - at)) }))
  const largeFiles = Object.fromEntries(LARGE.map((file, at) => [`f${at}`, file]))
  const largeShapes = LARGE.map((_, at) => ({ id: `s${at}`, style: { picture: `f${at}` } }))

  /** The loader answers each large picture at the size that its first bytes say. */
  function loadLarge(): void {
    const heights = new Map(LARGE.map((file, at) => [file.data, 4096 - at]))
    loads.mockImplementation((address: string, loaded?: (texture: Texture<HTMLImageElement>) => void) => {
      const texture = new THREE.Texture()
      texture.image = { width: 4096, height: heights.get(address) }
      queueMicrotask(() => loaded?.(texture as Texture<HTMLImageElement>))
      return texture as Texture<HTMLImageElement>
    })
  }
  const undrawnLarge = (): number[] => LARGE.flatMap((_, at) => (facesUnder(shape(`s${at}`)).length === 0 ? [at] : []))

  it('24 large pictures: the 16 that are drawn have no sentence, and the 8 without a share are said once', async () => {
    loadLarge()
    const turns = heard()
    lay(largeShapes, largeFiles)
    mount(largeShapes.map(({ id }) => id))
    await frames(80)
    const undrawn = undrawnLarge()
    expect(undrawn.length).toBe(8)
    expect(turns).toEqual([[several('8', LARGE[undrawn[0]].name)]])
  })

  it('24 large pictures: once the 16 are drawn nobody waits for the 8 that the stage gives no share', async () => {
    loadLarge()
    lay(largeShapes, largeFiles)
    mount(largeShapes.map(({ id }) => id))
    expect(picturesOnTheirWay(state().scene)).toBe(true)
    await frames(80)
    expect([undrawnLarge().length, picturesOnTheirWay(state().scene)]).toEqual([8, false])
  })

  it('a share that moves to the picture of a shape in hand: no sentence counts a picture that is then drawn', async () => {
    loadLarge()
    lay(largeShapes, largeFiles)
    mount(largeShapes.map(({ id }) => id))
    await frames(80)
    const [inHand] = undrawnLarge().slice(-1)
    const turns = heard()
    act(() => useUI.setState({ selection: { nodeIds: [`s${inHand}`], edgeIds: [] } }))
    await frames(80)
    const undrawn = undrawnLarge()
    expect(undrawn.length).toBe(8)
    expect(undrawn).not.toContain(inHand)
    // Eight are not drawn before, meanwhile and after: no sentence says nine.
    expect(turns.flat().filter((sentence) => !sentence.startsWith('8 pictures are not drawn'))).toEqual([])
    expect(said()).toEqual([several('8', LARGE[undrawn[0]].name)])
  })

  it('says nothing where every picture is drawn', async () => {
    const turns = heard()
    show(wearing([REEDS]))
    await frames()
    expect(facesUnder(state().scene).length).toBe(1)
    expect(turns).toEqual([])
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

describe('the name of a shape that draws a picture on its top', () => {
  const platesUnder = (root: Object3D): Face[] => meshesUnder(root).filter((mesh): mesh is Face => mesh.name === NAME_PLATE)
  /** How high a piece lies on the stage. */
  const heightOf = (piece: Object3D): number => {
    state().scene.updateMatrixWorld(true)
    return piece.getWorldPosition(new THREE.Vector3()).y
  }

  it('lies on a plate in the colour of the shape, between the picture and the words, once the picture is drawn', async () => {
    lay([{ id: 'tiled', style: { fill: '#3366cc' } }])
    mount(['tiled'])
    expect(platesUnder(shape('tiled'))).toEqual([])
    await frames()
    const plates = platesUnder(shape('tiled'))
    expect(plates.length).toBe(1)
    expect(plates[0].material.color.getHexString()).toBe('3366cc')
    // Offset as the picture is, so that from a slant too the picture does not come before it.
    expect([plates[0].material.polygonOffset, plates[0].material.polygonOffsetFactor]).toEqual([faceOf('tiled').material.polygonOffset, faceOf('tiled').material.polygonOffsetFactor])
    const top = useDoc.getState().doc.nodes.tiled.size.height
    expect(heightOf(plates[0])).toBeGreaterThan(heightOf(faceOf('tiled')))
    expect(heightOf(plates[0])).toBeLessThan(top + 0.5)
    // Its edge, in the colour of the border, lies under it and still above the picture.
    const edge = plates[0].parent?.children.find((piece) => piece !== plates[0]) as Face
    expect(heightOf(edge)).toBeGreaterThan(heightOf(faceOf('tiled')))
    expect(heightOf(edge)).toBeLessThan(heightOf(plates[0]))
  })

  it('takes no pointer: the body under it does', async () => {
    lay([{ id: 'tiled' }])
    mount(['tiled'])
    await frames()
    const [plate] = platesUnder(shape('tiled'))
    const hits: THREE.Intersection[] = []
    plate.raycast(new THREE.Raycaster(new THREE.Vector3(0, 500, 2000), new THREE.Vector3(0, -1, 0)), hits)
    expect(hits).toEqual([])
  })

  it('goes with the picture: a shape with no picture, and one whose picture is not drawn, hold what they held', async () => {
    lay([{ id: 'plain', style: { picture: undefined } }, { id: 'away', style: { picture: 'f2' } }, { id: 'tiled' }], { f1: REEDS, f2: AWAY })
    mount(['plain', 'away', 'tiled'])
    await frames()
    expect([platesUnder(shape('plain')).length, platesUnder(shape('away')).length, platesUnder(shape('tiled')).length]).toEqual([0, 0, 1])
    expect(meshesUnder(shape('away')).length).toBe(meshesUnder(shape('plain')).length)
    // The picture leaves the shape: its plate leaves with it.
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, tiled: { ...s.doc.nodes.tiled, style: { ...s.doc.nodes.tiled.style, picture: undefined } } } } })))
    await frames()
    expect(platesUnder(shape('tiled'))).toEqual([])
  })
})
