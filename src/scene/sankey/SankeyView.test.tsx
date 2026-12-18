// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { Mesh, Object3D, WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { settledInto } from '../../geometry/testing/sankeys'
import { inkFor } from '../../model/colors'
import { createDocument, createEdge, swatch } from '../../model/defaults'
import { sankeyOf, withSankey } from '../../model/sankey'
import { bandStrengthOn } from '../../model/sankeyColours'
import { SANKEY_ON_DARK, sankeyStyleOf } from '../../model/sankeyStyle'
import { budget, sankeyRecord, withSankeyOf, type Link } from '../../model/testing/sankeys'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { EdgesView } from '../EdgesView'
import { noteDocumentChange, resetLiveChanges } from '../liveChanges'
import { BAND_ROOM, gapsDrawn } from './bandArrays'
import { barWords } from './labelPlace'
import { SankeyView } from './SankeyView'
import { uneven } from './testing/thin'

/**
 * The bands of a Sankey on the stage: the real views on a stage with no graphics card behind it. What is held
 * is what is mounted, how many meshes there are, and what is written into them and when.
 */

/** A line of words as a group that says its text and lies where the line is put: no text renderer is asked. */
vi.mock('../nodes/NodeLabel', () => ({
  FlatText: ({ text, position }: { text: string; position: [number, number, number] }) => <group name={`words:${text}`} position={position} />,
}))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

const scene = (): Object3D => store.getState().scene
const named = (name: string): Object3D | undefined => scene().getObjectByName(name)
const bandsOf = (id: string): Mesh => named(`sankey-bands:${id}`) as Mesh
const thinOf = (id: string): Mesh => named(`sankey-thin:${id}`) as Mesh
/** The names of the meshes of bands among the children of the group of Sankeys. */
const bandMeshes = (group: Object3D): string[] => group.children.map((child) => child.name).filter((name) => name.startsWith('sankey-bands:'))
/** The names of the meshes that draw bands, wide and thin, among the children of the group of Sankeys: the words beside the bars are not of them. */
const drawnBands = (group: Object3D): string[] => group.children.map((child) => child.name).filter((name) => !name.startsWith('sankey-words:'))
const frame = () => act(() => store.getState().advance((time += 1 / 60)))
const open = (doc: ArchDocument) => act(() => useDoc.getState().setDocument(doc))
const change = (turn: (doc: ArchDocument) => ArchDocument) => act(() => useDoc.setState((state) => ({ doc: turn(state.doc) })))

/** How often each buffer of a mesh was handed to the card anew. */
const versions = (mesh: Mesh) => [mesh.geometry.getAttribute('position'), mesh.geometry.getAttribute('color'), mesh.geometry.getIndex()!].map((buffer) => (buffer as THREE.BufferAttribute).version)

/** A Sankey of 200 bands: twenty bars that each feed ten others, in a frame with room for every band to be wider than a line. */
function twoHundred(): ArchDocument {
  const links = Array.from({ length: 200 }, (_, at): Link => [`a${at % 20}`, `b${Math.floor(at / 20)}`, 1 + (at % 7)])
  const doc = withSankeyOf(createDocument('Two hundred'), links)
  doc.sankeys = { sk1: { ...sankeyRecord(), across: 2000 } }
  return settledInto(doc)
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().newDocument('bands')
  useUI.setState({ viewMode: '3d', focusLayerIds: [] })
  root = createRoot(document.createElement('canvas'))
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: document.createElement('canvas'),
    shadowMap: { enabled: false, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true })
  act(() => {
    store = root.render(
      <>
        <EdgesView />
        <SankeyView />
      </>,
    )
  })
})

afterEach(() => {
  act(() => root.unmount())
  resetLiveChanges()
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('a drawing with no Sankey', () => {
  it('mounts nothing of the kind', () => {
    expect(named('sankeys')).toBeUndefined()
    frame()
    expect(named('sankeys')).toBeUndefined()
  })

  it('mounts nothing again once its last Sankey is gone', () => {
    open(settledInto(budget()))
    expect(named('sankeys')).toBeDefined()
    open(createDocument('Plain'))
    expect(named('sankeys')).toBeUndefined()
  })
})

describe('the bands of a Sankey', () => {
  it('are one mesh, 200 of them too', () => {
    open(twoHundred())
    const group = named('sankeys')!
    expect(bandMeshes(group)).toEqual(['sankey-bands:sk1'])
    const mesh = bandsOf('sk1')
    expect(mesh.userData.bands).toBe(200)
    expect(mesh.geometry.getAttribute('position').count).toBe(200 * BAND_ROOM.points)
    expect(mesh.geometry.getIndex()!.count).toBe(200 * BAND_ROOM.corners)
  })

  it('are see-through by the strength of their style on the canvas, and take no press', () => {
    const doc = settledInto(budget())
    const ribbons = sankeyStyleOf('ribbons')
    open(doc)
    frame()
    const mesh = bandsOf('sk1')
    const material = mesh.material as THREE.MeshBasicMaterial
    expect(material.transparent).toBe(true)
    expect(material.depthWrite).toBe(false)
    expect(bandStrengthOn(ribbons, doc.settings.background)).toBe(SANKEY_ON_DARK.strength)
    expect(material.opacity).toBe(SANKEY_ON_DARK.strength)
    open({ ...doc, settings: { ...doc.settings, background: swatch('white') } })
    frame()
    expect(material.opacity).toBe(ribbons.bandStrength)
    const hits: THREE.Intersection[] = []
    mesh.raycast(new THREE.Raycaster(new THREE.Vector3(150, 500, 200), new THREE.Vector3(0, -1, 0)), hits)
    expect(hits).toEqual([])
  })

  it('two Sankeys of one drawing are two meshes', () => {
    const doc = withSankeyOf(budget(), [['In', 'Out', 4]], 'sk2')
    open(settledInto(settledInto(doc), 'sk2'))
    expect(bandMeshes(named('sankeys')!)).toEqual(['sankey-bands:sk1', 'sankey-bands:sk2'])
    expect(bandsOf('sk2').userData.bands).toBe(1)
  })

  it('step back with their layer when another layer is in focus', () => {
    open(settledInto(budget()))
    frame()
    act(() => useUI.setState({ focusLayerIds: ['another'] }))
    frame()
    const material = bandsOf('sk1').material as THREE.MeshBasicMaterial
    expect(material.opacity).toBeLessThan(sankeyStyleOf('ribbons').bandStrength)
  })
})

describe('nothing is written while nothing changes', () => {
  it('a frame writes no room and hands no buffer to the card', () => {
    open(settledInto(budget()))
    const mesh = bandsOf('sk1')
    expect(mesh.userData.written).toBe(8)
    const before = versions(mesh)
    for (let n = 0; n < 5; n++) frame()
    expect(mesh.userData.written).toBe(8)
    expect(versions(mesh)).toEqual(before)
  })

  it('a change of the drawing that moves no band writes no room', () => {
    open(settledInto(budget()))
    const mesh = bandsOf('sk1')
    const before = versions(mesh)
    change((doc) => ({ ...doc, name: 'Renamed' }))
    change((doc) => ({ ...doc, nodes: { ...doc.nodes } }))
    frame()
    expect(bandsOf('sk1')).toBe(mesh)
    expect(mesh.userData.written).toBe(8)
    expect(versions(mesh)).toEqual(before)
  })

  it('a bar that changes its fill writes the one room of its band, and its colours alone', () => {
    open(settledInto(budget()))
    const mesh = bandsOf('sk1')
    const [points, colours, corners] = versions(mesh)
    change((doc) => ({ ...doc, nodes: { ...doc.nodes, Other: { ...doc.nodes.Other, style: { ...doc.nodes.Other.style, fill: '#22aa66' } } } }))
    expect(mesh.userData.written).toBe(9)
    expect(versions(mesh)).toEqual([points, colours + 1, corners])
  })
})

describe('a Sankey that steps down on the stage', () => {
  /** The budget with each column 40 lower than the one before it: two bands in its first gap, six in its second. */
  function steppedBudget(fall = 40): ArchDocument {
    const doc = budget()
    doc.sankeys = { sk1: { ...sankeyRecord(), fall } }
    return settledInto(doc)
  }
  const gapMeshes = (): Mesh[] => bandMeshes(named('sankeys')!).map((name) => named(name) as Mesh)

  it('is one mesh for each gap between two columns, each standing in the middle of its gap, where the card measures how far it is', () => {
    const doc = steppedBudget()
    open(doc)
    const meshes = gapMeshes()
    expect(meshes.map((mesh) => mesh.name)).toEqual(['sankey-bands:sk1', 'sankey-bands:sk1:1'])
    expect(meshes.map((mesh) => mesh.userData.bands)).toEqual([2, 6])
    gapsDrawn(doc, 'sk1').forEach((gap, nth) => {
      expect(meshes[nth].position.toArray()).toEqual([gap.at.x, gap.at.y, gap.at.z])
      expect(meshes[nth].geometry.boundingSphere!.center.toArray()).toEqual([0, 0, 0])
    })
    expect(meshes[0].position.x).toBeLessThan(meshes[1].position.x)
    expect(new Set(meshes.map((mesh) => mesh.renderOrder)).size).toBe(1)
    expect(new Set(meshes.map((mesh) => (mesh.material as THREE.Material).opacity)).size).toBe(1)
  })

  it('a frame writes no room of any gap, and a bar that changes its fill writes the rooms of its bands in their one gap', () => {
    open(steppedBudget())
    const [first, second] = gapMeshes()
    const before = [versions(first), versions(second)]
    for (let n = 0; n < 5; n++) frame()
    change((doc) => ({ ...doc, name: 'Renamed' }))
    expect([first.userData.written, second.userData.written]).toEqual([2, 6])
    expect([versions(first), versions(second)]).toEqual(before)
    change((doc) => ({ ...doc, nodes: { ...doc.nodes, Other: { ...doc.nodes.Other, style: { ...doc.nodes.Other.style, fill: '#22aa66' } } } }))
    expect(gapMeshes()).toEqual([first, second])
    expect([first.userData.written, second.userData.written]).toEqual([3, 6])
    expect(versions(second)).toEqual(before[1])
  })

  it('is one mesh again once it is laid flat, and a mesh a gap once it steps down', () => {
    open(steppedBudget(0))
    expect(bandMeshes(named('sankeys')!)).toEqual(['sankey-bands:sk1'])
    expect(bandsOf('sk1').position.toArray()).toEqual([0, 0, 0])
    open(steppedBudget())
    expect(bandMeshes(named('sankeys')!)).toEqual(['sankey-bands:sk1', 'sankey-bands:sk1:1'])
    open(steppedBudget(0))
    expect(bandMeshes(named('sankeys')!)).toEqual(['sankey-bands:sk1'])
    expect(bandsOf('sk1').userData.bands).toBe(8)
    expect(bandsOf('sk1').position.toArray()).toEqual([0, 0, 0])
  })
})

describe('the thin bands of a Sankey', () => {
  /** How often the points and the corners of the thin mesh were handed to the card anew. */
  const handed = (mesh: Mesh) => [mesh.geometry.getAttribute('position'), mesh.geometry.getIndex()!].map((buffer) => (buffer as THREE.BufferAttribute).version)

  it('are a second mesh of solid ink that takes no press, and says how many are hairlines and how many of nought', () => {
    open(uneven())
    frame()
    expect(drawnBands(named('sankeys')!)).toEqual(['sankey-bands:sk1', 'sankey-thin:sk1'])
    const mesh = thinOf('sk1')
    expect(mesh.userData).toEqual({ hairlines: 2, noughts: 1, written: 1 })
    const material = mesh.material as THREE.MeshBasicMaterial
    expect(`#${material.color.getHexString()}`).toBe(inkFor(useDoc.getState().doc.settings.background).toLowerCase())
    expect(material.opacity).toBe(1)
    expect(material.depthWrite).toBe(false)
    expect(mesh.renderOrder).toBe(bandsOf('sk1').renderOrder + 1)
    const hits: THREE.Intersection[] = []
    mesh.raycast(new THREE.Raycaster(new THREE.Vector3(150, 500, 200), new THREE.Vector3(0, -1, 0)), hits)
    expect(hits).toEqual([])
  })

  it('a frame, and a change that moves no thin band, hand nothing to the card', () => {
    open(uneven())
    const mesh = thinOf('sk1')
    const before = handed(mesh)
    for (let n = 0; n < 5; n++) frame()
    change((doc) => ({ ...doc, nodes: { ...doc.nodes, Big: { ...doc.nodes.Big, style: { ...doc.nodes.Big.style, fill: '#22aa66' } } } }))
    frame()
    expect(thinOf('sk1')).toBe(mesh)
    expect(mesh.userData.written).toBe(1)
    expect(handed(mesh)).toEqual(before)
  })

  it('a thin band that moves is written into the buffers that are held', () => {
    open(uneven())
    const mesh = thinOf('sk1')
    const [points, corners] = handed(mesh)
    change((doc) => ({ ...doc, nodes: { ...doc.nodes, Small: { ...doc.nodes.Small, lift: 20 } } }))
    expect(mesh.userData.written).toBe(2)
    expect(handed(mesh)).toEqual([points + 1, corners])
  })

  it('go with the last thin band, and step back with their layer', () => {
    open(uneven())
    frame()
    act(() => useUI.setState({ focusLayerIds: ['another'] }))
    frame()
    expect((thinOf('sk1').material as THREE.MeshBasicMaterial).opacity).toBeLessThan(1)
    change((doc) => ({ ...doc, edges: { 'e-Big-Hub': doc.edges['e-Big-Hub'], 'e-Hub-Out': doc.edges['e-Hub-Out'] } }))
    expect(drawnBands(named('sankeys')!)).toEqual(['sankey-bands:sk1'])
  })
})

describe('a band is not drawn as a connector', () => {
  it('no line is mounted for it, and a plain connector beside it keeps its line', () => {
    const doc = settledInto(withSankeyOf(budget(), [['Rent', 'Landlord', 30]], 'sk1'))
    const plain = { ...doc.edges['e-Rent-Landlord'] }
    delete plain.sankey
    open({ ...doc, edges: { ...doc.edges, 'e-Rent-Landlord': plain } })
    expect(named('edge:e-Rent-Landlord')).toBeDefined()
    for (const id of Object.keys(doc.edges)) if (id !== 'e-Rent-Landlord') expect(named(`edge:${id}`)).toBeUndefined()
    expect(bandsOf('sk1').userData.bands).toBe(8)
  })

  it('a band that was removed does not leave as a line, as a plain connector beside it does', () => {
    const made = settledInto(budget())
    open({ ...made, edges: { ...made.edges, plain: createEdge({ id: 'plain', source: 'Rent', target: 'Food' }) } })
    const before = useDoc.getState().doc
    const edges = { ...before.edges }
    delete edges.plain
    delete edges['e-Budget-Fun']
    const after = { ...before, edges }
    act(() => {
      noteDocumentChange(before, after, { now: performance.now(), animate: true })
      useDoc.setState({ doc: after })
    })
    expect(named('edge-leaving:plain')).toBeDefined()
    expect(named('edge-leaving:e-Budget-Fun')).toBeUndefined()
  })
})

describe('the words beside the bars of a Sankey on the stage', () => {
  /** One bar that feeds a wide bar and seven slim ones, in a frame with little room across. */
  function crowded(): ArchDocument {
    const links: Link[] = [['In', 'Wide', 50], ...Array.from({ length: 7 }, (_, n): Link => ['In', `Slim ${n}`, 1])]
    const doc = withSankeyOf(createDocument('Crowded'), links)
    return settledInto(withSankey(doc, { ...sankeyOf(doc, 'sk1')!, across: 120 }))
  }

  it('are mounted for every bar of the budget, each line where its place says', () => {
    const doc = settledInto(budget())
    open(doc)
    const words = barWords(doc, 'sk1')
    expect(named('sankey-words:sk1')!.children.map((child) => child.name)).toEqual(words.map((one) => `sankey-words-of:${one.id}`))
    for (const one of words) {
      const group = named(`sankey-words-of:${one.id}`)!
      const lines = group.children.filter((child) => child.name.startsWith('words:'))
      expect(lines.map((line) => line.name)).toEqual(one.lines.map((line) => `words:${line.text}`))
      expect(lines.map((line) => line.position.toArray())).toEqual(one.lines.map((line) => [line.x, one.box.min.y, line.z]))
    }
    expect(named('words:Rent')).toBeDefined()
  })

  it('lie on a plate that takes no press where bands run under them, and on none in the first and the last column', () => {
    const doc = settledInto(budget())
    open(doc)
    const plates = barWords(doc, 'sk1').filter((one) => named(`sankey-plate:${one.id}`) !== undefined)
    expect(plates.map((one) => doc.nodes[one.id].label)).toEqual(['Budget'])
    const hits: THREE.Intersection[] = []
    const plate = named(`sankey-plate:${plates[0].id}`) as Mesh
    plate.raycast(new THREE.Raycaster(new THREE.Vector3(plate.position.x, 500, plate.position.z), new THREE.Vector3(0, -1, 0)), hits)
    expect(hits).toEqual([])
  })

  it('are not drawn where a column has no room for them, until their bar is pointed at or picked', () => {
    const doc = crowded()
    open(doc)
    const { id } = barWords(doc, 'sk1').find((one) => !one.fits)!
    const drawn = () => named(`sankey-words-of:${id}`) !== undefined
    expect(drawn()).toBe(false)
    act(() => useUI.getState().setHovered({ nodeId: id }))
    expect(drawn()).toBe(true)
    act(() => useUI.getState().setHovered({ nodeId: null }))
    expect(drawn()).toBe(false)
    act(() => useUI.setState({ selection: { nodeIds: [id], edgeIds: [] } }))
    expect(drawn()).toBe(true)
    act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] } }))
    expect(drawn()).toBe(false)
  })
})
