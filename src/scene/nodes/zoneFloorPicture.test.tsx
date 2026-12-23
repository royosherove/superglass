// @vitest-environment jsdom
import { act } from 'react'
import * as THREE from 'three'
import type { BufferGeometry, Material, Mesh, MeshBasicMaterial, Object3D, Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The picture that a zone wears on its floor, on the stage: the real shape components on the stage of
 * ringStage.testkit.tsx, with a loader of textures that answers a picture of 64 by 32. What is checked is what is
 * mounted, how it is painted and ordered, and how often a thing is made or asked, by counts and numbers. How it
 * looks is checked against the running app.
 */

/** What the count of the stage was asked in each claim. */
const asked = vi.hoisted(() => ({ claims: [] as { weight: number; picture: object }[] }))

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)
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

import { photoAddress, pngHead } from '../../art/testing/madePhotos'
import { entry, factsOf } from '../../files/table'
import type { DocFile } from '../../files/table'
import { freehandSet } from '../../freehand/on'
import { flatTop } from '../../geometry/shapes3d'
import { ZONE_WALL, zoneWallOrders } from '../../geometry/zoneWall'
import { createNode } from '../../model/defaults'
import { withFillRun } from '../../model/fillRun'
import type { NodeStyle, ShapeKind, Size3 } from '../../model/types'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { chooseZoneWalls, resetZoneWalls } from '../../ui/settings/zoneWallChoices'
import { cornerTitle } from './labelLayout'
import { NAME_PLATE } from './NodeLabel'
import { createPresence, PresenceContext } from './presence'
import { closeStage, frame, mount, node, openStage, shape, show, state } from './ringStage.testkit'
import { SHAPE_FACE, ShapeFace } from './ShapeFace'
import { faceNotDrawn } from './shapeFaceSays'
import { fontVariant, layoutText } from './textFit'

type Face = Mesh<BufferGeometry, MeshBasicMaterial>
type Part = Mesh<BufferGeometry, Material & { color: THREE.Color }>

/** A made picture of thin lines, 64 by 32, with its bytes inside the drawing. */
const WEAVE = entry('weave.png', factsOf(pngHead(64, 32)), { data: photoAddress(pngHead(64, 32)) })
/** An entry whose bytes are neither inside the drawing nor in any store. */
const ELSEWHERE = entry('elsewhere.png', { ...factsOf(pngHead(48, 48)), type: 'image/png' })
/** An entry that is no picture. */
const LEAFLET = entry('leaflet.pdf', { ...factsOf(Uint8Array.from([37, 80, 68, 70])), type: 'application/pdf' })
/** A text as the bytes of a file, written by the numbers of its letters: "<html>". */
const PAGE = Uint8Array.from([60, 104, 116, 109, 108, 62])
const FILES = { f1: WEAVE, f2: ELSEWHERE, f3: LEAFLET }

interface Laid {
  id: string
  kind?: ShapeKind
  /** Where its middle stands and how wide and deep it is; a zone at the same middle inside another is stacked on it. */
  at?: { x: number; z: number; width?: number; depth?: number }
  label?: string
  style?: Partial<NodeStyle>
}

/** Lays these shapes into the drawing of the stage, zones unless they say a kind, each with the picture `f1` unless its style says otherwise. */
function lay(shapes: Laid[], files: Record<string, DocFile> = FILES): void {
  act(() =>
    useDoc.setState((s) => {
      const nodes = { ...s.doc.nodes }
      shapes.forEach(({ id, kind = 'zone', at, label = '', style }, order) => {
        const made = createNode({ id, kind, layerId: s.doc.layers[0].id, x: at?.x ?? order * 700, z: at?.z ?? 3000, label, style: { picture: 'f1', ...style } })
        nodes[id] = { ...made, size: { ...made.size, width: at?.width ?? made.size.width, depth: at?.depth ?? made.size.depth } }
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
/** The parts of the body of a shape and what else it mounts beside them: its own meshes, in their order. */
const partsOf = (id: string): Part[] => shape(id).children.filter((part): part is Part => (part as Part).isMesh === true)
/** The floor of a zone: the first part of its body. */
const floorOf = (id: string): Part => partsOf(id)[0]
/** The parts of a walled zone that are drawn in the turn of the zone, before everything at 0: its floor, its wall or its dashes, its line. */
const walledOf = (id: string): Part[] => partsOf(id).filter((part) => part.renderOrder < 0)
/** How a part is painted and when it is drawn. */
const paintOf = (part: Part) => ({
  geometry: part.geometry.uuid,
  material: part.material.type,
  colour: part.material.color.getHexString(),
  opacity: part.material.opacity,
  seeThrough: part.material.transparent,
  writesDepth: part.material.depthWrite,
  order: part.renderOrder,
})
/** Whether a part of the body paints by the colours of its corners, as a fill that runs does. */
const runs = (id: string): boolean => partsOf(id).some((part) => part.geometry.hasAttribute('color'))
const said = () => useUI.getState().toasts.map((toast) => toast.message)
/** A run from a pale sand into a deep teal, to the right. */
const running = (more: Partial<NodeStyle> = {}): Partial<NodeStyle> => ({ ...withFillRun({ ...node('zone').style }, { from: '#f4ead2', to: '#1f5f5b', direction: 'right' }), ...more })

/** The floor and the dashes of a walled zone that says a dash. */
const DASHED_PARTS = 2
const ZONE: Size3 = { width: 400, depth: 300, height: 4 }
/** A face of a zone by itself, at this rank. */
const alone = (rank: number, opacity = 0.12) => <ShapeFace key={rank} nodeId={`z${rank}`} kind="zone" size={ZONE} file={WEAVE} tile={40} opacity={opacity} rank={rank} />

let clones: ReturnType<typeof vi.spyOn>
let loads: ReturnType<typeof vi.spyOn>

beforeEach(async () => {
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
  act(() => resetZoneWalls())
  vi.restoreAllMocks()
})

describe('a zone that wears a picture: what it mounts', () => {
  it.each<[string, Partial<NodeStyle>, number]>([
    ['with a solid line', {}, 3],
    ['with a line of dashes', { dash: 'dashed' }, DASHED_PARTS],
  ])('%s: one mesh more than the same zone without the word; its floor, its line and its wall or its dashes keep their geometries, their paint and their orders', async (_, style, parts) => {
    lay([{ id: 'bare', style: { ...style, picture: undefined } }, { id: 'worn', at: { x: 0, z: 4000 }, style }])
    mount(['bare', 'worn'])
    await frames()
    expect(meshesUnder(shape('worn')).length).toBe(meshesUnder(shape('bare')).length + 1)
    expect(facesUnder(shape('worn')).length).toBe(1)
    expect(facesUnder(shape('bare'))).toEqual([])
    expect(walledOf('worn').map(paintOf)).toEqual(walledOf('bare').map(paintOf))
    expect(walledOf('worn').length).toBe(parts)
  })

  it('the face lies on the floor by less than 0.05, is not lit, takes no pointer and throws no shadow', async () => {
    lay([{ id: 'worn' }])
    mount(['worn'])
    await frames()
    const face = faceOf('worn')
    const floor = flatTop('zone', node('worn').size)?.y ?? Number.NaN
    expect(face.position.y).toBeGreaterThan(floor)
    expect(face.position.y).toBeLessThan(floor + 0.05)
    expect(face.material.type).toBe('MeshBasicMaterial')
    expect(face.material.map).not.toBeNull()
    expect(face.castShadow).toBe(false)
    expect(face.raycast(new THREE.Raycaster(), [])).toBeNull()
  })

  it('under the set whose lines are drawn by hand, with a frame of dashes: one face, on the floor alone', async () => {
    lay([{ id: 'worn', style: { dash: 'dashed' } }])
    mount(['worn'])
    act(() => useDoc.getState().setShapeTheme(freehandSet()!))
    await frames()
    const faces = facesUnder(shape('worn'))
    expect(faces.length).toBe(1)
    expect(faces[0].position.y - (flatTop('zone', node('worn').size)?.y ?? Number.NaN)).toBeLessThan(0.05)
  })

  it('when the zone leaves the stage its piece leaves the card, and the twin with the last seat of its picture', async () => {
    lay([{ id: 'worn' }])
    mount(['worn'])
    await frames()
    const face = faceOf('worn')
    const gone = { piece: 0, twin: 0 }
    face.geometry.addEventListener('dispose', () => void gone.piece++)
    ;(face.material.map as Texture).addEventListener('dispose', () => void gone.twin++)
    mount([])
    expect(gone).toEqual({ piece: 1, twin: 1 })
  })
})

describe('the face of a zone is drawn as its floor is', () => {
  it.each([0.12, 1])('at an opacity of %s it is blended, as faint as the zone, and writes no depth', async (opacity) => {
    lay([{ id: 'worn', style: { opacity } }])
    mount(['worn'])
    await frames()
    const { material } = faceOf('worn')
    expect([material.transparent, material.depthWrite, material.opacity]).toEqual([true, false, opacity])
    expect(material.opacity).toBe(floorOf('worn').material.opacity)
  })

  it('is fainter with a zone that is dimmed and on a layer that fades: the opacity that it is handed, times the presence', async () => {
    const fading = createPresence(0.5)
    show(<PresenceContext value={fading}>{alone(0, 0.12 * 0.22)}</PresenceContext>)
    await frames()
    const [face] = facesUnder(state().scene)
    expect(face.material.opacity).toBeCloseTo(0.12 * 0.22 * 0.5, 10)
    expect(face.material.depthWrite).toBe(false)
  })

  it.each([0, 1, 48])('at rank %s it is drawn after its own floor and wall and before the floor one rank up', async (rank) => {
    show(alone(rank))
    await frames()
    const [face] = facesUnder(state().scene)
    expect(face.renderOrder).toBeGreaterThan(zoneWallOrders(rank).wall)
    expect(face.renderOrder).toBeLessThan(zoneWallOrders(rank + 1).wall)
    expect(face.renderOrder - zoneWallOrders(rank).wall).toBeLessThan(ZONE_WALL.orderStep)
  })

  it.each([49, 60])('at rank %s, where every zone shares the last step, it is drawn after its own floor and before every line', async (rank) => {
    show(alone(rank))
    await frames()
    const [face] = facesUnder(state().scene)
    expect(face.renderOrder).toBeGreaterThan(zoneWallOrders(rank).wall)
    expect(face.renderOrder).toBeLessThan(zoneWallOrders(0).line)
  })

  it('a zone stacked in a zone: each face after its own floor, and the face of the outer zone before the floor of the inner one', async () => {
    lay([{ id: 'outer', at: { x: 0, z: 5000, width: 900, depth: 700 } }, { id: 'inner', at: { x: 0, z: 5000, width: 300, depth: 200 } }])
    mount(['outer', 'inner'])
    await frames()
    const orders = [floorOf('outer'), faceOf('outer'), floorOf('inner'), faceOf('inner')].map((part) => part.renderOrder)
    expect(orders).toEqual([...orders].sort((a, b) => a - b))
    expect(new Set(orders).size).toBe(4)
    expect(orders[0]).toBe(zoneWallOrders(0).wall)
    expect(orders[2]).toBe(zoneWallOrders(1).wall)
  })

  it('with walls not shown the floor is drawn at 0 and the face keeps the number of a walled zone of its rank, under 0', async () => {
    lay([{ id: 'worn' }])
    mount(['worn'])
    await frames()
    const walled = faceOf('worn').renderOrder
    act(() => chooseZoneWalls('shown', 'never'))
    await frames()
    expect(floorOf('worn').renderOrder).toBe(0)
    expect(faceOf('worn').renderOrder).toBe(walled)
    expect(walled).toBeLessThan(0)
    expect(faceOf('worn').material.depthWrite).toBe(false)
  })

  it('a box with a picture beside it keeps its face: at the order 0, and with depth written at an opacity of 1', async () => {
    lay([{ id: 'worn' }, { id: 'crate', kind: 'box' }])
    mount(['worn', 'crate'])
    await frames()
    const { material, renderOrder } = faceOf('crate')
    expect([renderOrder, material.transparent, material.depthWrite, material.opacity]).toEqual([0, true, true, 1])
    expect(material.map).toBe(faceOf('worn').material.map)
  })
})

describe('the count: many zones of one picture', () => {
  it.each<[string, (at: number) => ShapeKind]>([
    ['2,000 zones', () => 'zone'],
    ['1,000 zones and 1,000 boxes', (at) => (at % 2 === 0 ? 'zone' : 'box')],
  ])('%s: one load, one twin, one holder, and one weight in the count of the stage a frame', async (_, kind) => {
    show(
      <>
        {Array.from({ length: 2000 }, (_unused, at) => (
          <ShapeFace key={at} nodeId={`n${at}`} kind={kind(at)} size={ZONE} file={WEAVE} tile={40} opacity={0.12} rank={0} />
        ))}
      </>,
    )
    await frames()
    const faces = facesUnder(state().scene)
    expect(faces.length).toBe(2000)
    expect(loads).toHaveBeenCalledTimes(1)
    expect(clones).toHaveBeenCalledTimes(1)
    expect(new Set(faces.map((face) => face.material.map)).size).toBe(1)
    asked.claims = []
    frame()
    expect(asked.claims).toEqual([{ weight: 64 * 32, picture: asked.claims[0]?.picture }])
  })
})

describe('a zone that says a picture and a gradient', () => {
  it('draws the picture and one fill, whether the bytes have come or not; the document keeps both words', async () => {
    lay([{ id: 'run', style: running({ picture: undefined }) }, { id: 'both', style: running() }, { id: 'away', style: running({ picture: 'f2' }) }])
    const before = structuredClone(useDoc.getState().doc)
    mount(['run', 'both', 'away'], false)
    expect([runs('run'), runs('both'), runs('away')]).toEqual([true, false, false])
    await frames()
    expect([runs('run'), runs('both'), runs('away')]).toEqual([true, false, false])
    expect(['run', 'both', 'away'].map((id) => facesUnder(shape(id)).length)).toEqual([0, 1, 0])
    expect(useDoc.getState().doc).toEqual(before)
  })
})

describe('a file that drew before draws as it did', () => {
  it('a zone whose word names no entry, or an entry that is no picture: nothing mounted, no bytes asked, nothing said, and its gradient runs', async () => {
    lay([{ id: 'bare', style: running({ picture: undefined }) }, { id: 'nameless', style: running({ picture: 'f9' }) }, { id: 'paper', style: running({ picture: 'f3' }) }])
    mount(['bare', 'nameless', 'paper'])
    await frames()
    expect(facesUnder(state().scene)).toEqual([])
    expect([runs('nameless'), runs('paper')]).toEqual([true, true])
    expect(partsOf('nameless').map(paintOf).map(({ geometry: _piece, ...paint }) => paint)).toEqual(partsOf('bare').map(paintOf).map(({ geometry: _piece, ...paint }) => paint))
    expect(meshesUnder(shape('paper')).length).toBe(meshesUnder(shape('bare')).length)
    expect(loads).not.toHaveBeenCalled()
    expect(said()).toEqual([])
  })

  it('a zone whose picture is not here shows its colour and is said in the one sentence of the stage, with the shapes of that picture', async () => {
    lay([{ id: 'worn', style: { picture: 'f2' } }, { id: 'bare', style: { picture: undefined } }, { id: 'crate', kind: 'box', style: { picture: 'f2' } }])
    mount(['worn', 'bare', 'crate'])
    await frames()
    expect(facesUnder(state().scene)).toEqual([])
    expect(partsOf('worn').map(paintOf).map(({ geometry: _piece, ...paint }) => paint)).toEqual(partsOf('bare').map(paintOf).map(({ geometry: _piece, ...paint }) => paint))
    expect(said()).toEqual([faceNotDrawn('elsewhere.png', 'not-here')])
  })

  it('300 zones of 300 pictures whose bytes prove no picture: no mesh, no load, one sentence, and no error of the page', async () => {
    const errors = vi.spyOn(console, 'error')
    const refused = Array.from({ length: 300 }, (_, at) => entry(`husk-${at}.png`, { ...factsOf(PAGE), type: 'image/png' }, { data: photoAddress(PAGE) }))
    show(
      <>
        {refused.map((file) => (
          <ShapeFace key={file.name} nodeId={file.name} kind="zone" size={ZONE} file={file} tile={40} opacity={0.12} rank={0} />
        ))}
      </>,
    )
    await frames()
    expect(facesUnder(state().scene)).toEqual([])
    expect(loads).not.toHaveBeenCalled()
    expect(said()).toEqual(['300 pictures are not drawn on their shapes. The first is "husk-0.png". The shapes keep their colour.'])
    expect(errors).not.toHaveBeenCalled()
  })
})

describe('the title of a zone that draws a picture on its floor', () => {
  const platesUnder = (root: Object3D): Face[] => meshesUnder(root).filter((mesh): mesh is Face => mesh.name === NAME_PLATE)
  /** Where a piece is on the stage. */
  const placeOf = (piece: Object3D): THREE.Vector3 => {
    state().scene.updateMatrixWorld(true)
    return piece.getWorldPosition(new THREE.Vector3())
  }
  const canvas = (): string => useDoc.getState().doc.settings.background.slice(1).toLowerCase()

  it('lies on one plate with no edge, in the colour of the canvas, under the words and over the picture, once the picture is drawn', async () => {
    lay([{ id: 'bare', label: 'Reed bed', style: { picture: undefined } }, { id: 'worn', label: 'Reed bed', at: { x: 0, z: 4000 } }])
    mount(['bare', 'worn'], false)
    expect(platesUnder(shape('worn'))).toEqual([])
    await frames()
    const plates = platesUnder(shape('worn'))
    expect(plates.length).toBe(1)
    // The face and the plate: two meshes more than the same zone without the word, where a plain shape with a border has three.
    expect(meshesUnder(shape('worn')).length).toBe(meshesUnder(shape('bare')).length + 2)
    expect(plates[0].parent?.children).toEqual([plates[0]])
    expect(plates[0].material.color.getHexString()).toBe(canvas())
    expect(plates[0].raycast(new THREE.Raycaster(), [])).toBeNull()
    const words = shape('worn').getObjectByName('text') as Object3D
    expect(placeOf(plates[0]).y).toBeGreaterThan(placeOf(faceOf('worn')).y)
    expect(placeOf(plates[0]).y).toBeLessThan(placeOf(words).y)
  })

  it('is as large as the words and their padding ask, from the corner where the title begins, and as solid as the title whatever the wash of the zone', async () => {
    lay([{ id: 'worn', label: 'Reed bed', style: { opacity: 0.12 } }])
    mount(['worn'])
    await frames()
    const [plate] = platesUnder(shape('worn'))
    const { size, style } = node('worn')
    const corner = cornerTitle(size, style.fontSize)
    const block = layoutText('Reed bed', style.fontSize, corner.width, fontVariant(style.bold, style.italic), style.font)
    const middle = shape('worn').worldToLocal(placeOf(plate))
    expect(middle.x).toBeCloseTo(corner.x + block.width / 2, 6)
    expect(middle.z).toBeCloseTo(corner.z + block.height / 2, 6)
    plate.geometry.computeBoundingBox()
    const box = plate.geometry.boundingBox as THREE.Box3
    expect(box.max.x - box.min.x).toBeGreaterThan(block.width)
    expect(box.max.y - box.min.y).toBeGreaterThan(block.height)
    expect(plate.material.opacity).toBe(1)
    expect(faceOf('worn').material.opacity).toBe(0.12)
  })

  it('has none where the picture is not drawn, on a zone with no word and where the title is empty; the plate leaves with the picture', async () => {
    lay([{ id: 'bare', label: 'Reed bed', style: { picture: undefined } }, { id: 'away', label: 'Reed bed', style: { picture: 'f2' } }, { id: 'untitled' }, { id: 'worn', label: 'Reed bed' }])
    mount(['bare', 'away', 'untitled', 'worn'])
    await frames()
    expect(['bare', 'away', 'untitled', 'worn'].map((id) => platesUnder(shape(id)).length)).toEqual([0, 0, 0, 1])
    expect(meshesUnder(shape('away')).length).toBe(meshesUnder(shape('bare')).length)
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, worn: { ...s.doc.nodes.worn, style: { ...s.doc.nodes.worn.style, picture: undefined } } } } })))
    await frames()
    expect(platesUnder(shape('worn'))).toEqual([])
  })

  it('a plain shape with a picture beside it keeps its plate: in its own fill, with its edge', async () => {
    lay([{ id: 'worn', label: 'Reed bed' }, { id: 'crate', kind: 'box', label: 'Crate', style: { fill: '#2d6a4f', strokeWidth: 2 } }])
    mount(['worn', 'crate'])
    await frames()
    const [plate] = platesUnder(shape('crate'))
    expect(plate.material.color.getHexString()).toBe('2d6a4f')
    expect(plate.parent?.children.length).toBe(2)
  })
})
