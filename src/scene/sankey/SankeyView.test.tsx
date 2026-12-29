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
import { SANKEY_ON_DARK, SANKEY_PICTURE, sankeyStyleOf } from '../../model/sankeyStyle'
import { budget, sankeyRecord, withSankeyOf, type Link } from '../../model/testing/sankeys'
import type { ArchDocument, Selection } from '../../model/types'
import type { Hover } from '../../store/canvasToolsHidden'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { EdgesView } from '../EdgesView'
import { interaction } from '../interaction'
import { setStageElement } from '../interaction/stage'
import { noteDocumentChange, resetLiveChanges } from '../liveChanges'
import { BAND_ROOM, gapsDrawn } from './bandArrays'
import { bandPointedNow } from './bandPointed'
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

/** The band that the stage answers for the place of the pointer, and how often it was asked. */
const under = vi.hoisted(() => ({ band: null as string | null, asked: 0 }))
vi.mock('../interaction', async (original) => ({ ...(await original<typeof import('../interaction')>()), bandUnderPointer: () => (under.asked++, under.band) }))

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

  describe('that have no room, in a capture', () => {
    const NONE: Selection = { nodeIds: [], edgeIds: [] }
    afterEach(() => {
      act(() => useUI.setState({ exporting: false, filmShowsHover: false, filmShowsTools: false, filmHover: null, filmSelection: null, hoveredNodeId: null, selection: NONE }))
    })

    it('are not drawn for the bar that the person who saves points at or has selected', () => {
      const doc = crowded()
      open(doc)
      const { id } = barWords(doc, 'sk1').find((one) => !one.fits)!
      const drawn = () => named(`sankey-words-of:${id}`) !== undefined
      act(() => useUI.setState({ hoveredNodeId: id, selection: { nodeIds: [id], edgeIds: [] } }))
      expect(drawn()).toBe(true)
      act(() => useUI.setState({ exporting: true }))
      expect(drawn()).toBe(false)
      act(() => useUI.setState({ filmShowsHover: true, filmShowsTools: true }))
      expect(drawn()).toBe(false)
    })

    it('are drawn for the bar that the take holds under the pointer where the film shows the hover, and as selected where it shows the tools', () => {
      const doc = crowded()
      open(doc)
      const { id } = barWords(doc, 'sk1').find((one) => !one.fits)!
      const drawn = () => named(`sankey-words-of:${id}`) !== undefined
      act(() => useUI.setState({ exporting: true, filmHover: { nodeId: id, edgeId: null, loopId: null } }))
      expect(drawn()).toBe(false)
      act(() => useUI.setState({ filmShowsHover: true }))
      expect(drawn()).toBe(true)
      act(() => useUI.setState({ filmHover: null, filmSelection: { nodeIds: [id], edgeIds: [] } }))
      expect(drawn()).toBe(false)
      act(() => useUI.setState({ filmShowsTools: true }))
      expect(drawn()).toBe(true)
    })
  })
})

describe('a selected band', () => {
  const pick = (...edgeIds: string[]) => act(() => useUI.setState({ selection: { nodeIds: [], edgeIds } }))
  const outline = (id: string): Mesh | undefined => named(`sankey-picked:${id}`) as Mesh | undefined
  const said = (): string[] => {
    const words: string[] = []
    named('sankey-picked')?.traverse((object) => void (object.name.startsWith('words:') && words.push(object.name)))
    return words
  }

  beforeEach(() => act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, presenting: false, exporting: false })))
  afterEach(() => act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, presenting: false, exporting: false })))

  it('wears a dashed outline and a plate that says its amount, and wears none once it is let go', () => {
    const doc = settledInto(budget())
    doc.sankeys = { sk1: { ...doc.sankeys!.sk1, unit: '$' } }
    open(doc)
    expect(named('sankey-picked')).toBeUndefined()
    pick('e-Salary-Budget')
    const dashes = outline('e-Salary-Budget')!
    const points = dashes.geometry.getAttribute('position').count
    expect(points).toBeGreaterThan(0)
    // Four points and two triangles for each piece of a dash.
    expect(points % 4).toBe(0)
    expect(dashes.geometry.getIndex()!.count).toBe((points / 4) * 6)
    expect(named('sankey-amount:e-Salary-Budget')).toBeDefined()
    expect(said()).toEqual(['words:$80'])
    pick()
    expect(named('sankey-picked')).toBeUndefined()
  })

  it('is marked beside every other selected band; a selected connector that is no band is not', () => {
    const doc = settledInto(budget())
    doc.edges.plain = createEdge({ id: 'plain', source: 'Rent', target: 'Food' })
    open(doc)
    pick('e-Budget-Rent', 'plain', 'e-Budget-Food')
    expect(named('sankey-picked')!.children.filter((child) => child.name.startsWith('sankey-picked:')).map((child) => child.name)).toEqual(['sankey-picked:e-Budget-Rent', 'sankey-picked:e-Budget-Food'])
    expect(said()).toEqual(['words:30', 'words:10'])
  })

  it('is written when its edges differ, and not at a frame nor when the drawing changes elsewhere', () => {
    open(settledInto(budget()))
    pick('e-Budget-Rent')
    const written = () => outline('e-Budget-Rent')!.geometry.getAttribute('position')
    const first = written()
    frame()
    frame()
    change((doc) => ({ ...doc, nodes: { ...doc.nodes, Salary: { ...doc.nodes.Salary, style: { ...doc.nodes.Salary.style, fill: swatch('green') } } } }))
    expect(written()).toBe(first)
    change((doc) => settledInto({ ...doc, edges: { ...doc.edges, 'e-Budget-Rent': { ...doc.edges['e-Budget-Rent'], value: 60 } } }))
    expect(written()).not.toBe(first)
  })

  it('runs down the slide of a band on a staircase', () => {
    const doc = budget()
    doc.sankeys = { sk1: { ...sankeyRecord(), fall: 70 } }
    open(settledInto(doc))
    pick('e-Salary-Budget')
    const heights = [...(outline('e-Salary-Budget')!.geometry.getAttribute('position').array as Float32Array)].filter((_, at) => at % 3 === 1)
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(60)
  })

  it('runs beside a band that is drawn as a line', () => {
    open(uneven())
    pick('e-Small-Hub')
    expect(outline('e-Small-Hub')!.geometry.getAttribute('position').count).toBeGreaterThan(0)
  })

  it('keeps its amount at the least size of read words on the screen: the plate is drawn larger where its words would be smaller, three times at the most', () => {
    open(settledInto(budget()))
    pick('e-Salary-Budget')
    const plate = () => named('sankey-amount:e-Salary-Budget')!.parent!
    /** The camera straight over the plate, a unit of the drawing this many pixels. */
    const lookFromAbove = (zoom: number) => {
      const camera = store.getState().camera as THREE.OrthographicCamera
      camera.position.set(plate().position.x, 1000, plate().position.z)
      camera.up.set(0, 0, -1)
      camera.lookAt(plate().position.x, 0, plate().position.z)
      camera.zoom = zoom
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      frame()
      return plate().scale.x
    }
    // The words are 14 high: at a pixel a unit they are read as they are, and at the floor of 11 pixels too.
    expect(lookFromAbove(1)).toBe(1)
    expect(lookFromAbove(11 / 14)).toBeCloseTo(1, 6)
    expect(lookFromAbove(0.5)).toBeCloseTo(11 / 7, 4)
    expect(lookFromAbove(0.63)).toBeCloseTo(11 / (14 * 0.63), 4)
    expect(lookFromAbove(0.05)).toBe(3)
    expect(lookFromAbove(2)).toBe(1)
  })

  it('is not marked in front of a room, nor in a picture', () => {
    open(settledInto(budget()))
    pick('e-Salary-Budget')
    act(() => useUI.setState({ presenting: true }))
    expect(named('sankey-picked')).toBeUndefined()
    act(() => useUI.setState({ presenting: false, exporting: true }))
    expect(named('sankey-picked')).toBeUndefined()
  })

  describe('in a capture', () => {
    /** A capture draws a picture for which these bands lie laid; `asks`: it is the film that asked to show the tools of the canvas. */
    const capture = (asks: boolean, ...edgeIds: string[]) => act(() => useUI.setState({ exporting: true, filmShowsTools: asks, filmSelection: { nodeIds: [], edgeIds } }))
    const marked = () => ['e-Salary-Budget', 'e-Budget-Rent'].filter((id) => outline(id) && named(`sankey-amount:${id}`))
    afterEach(() => act(() => useUI.setState({ filmShowsTools: false, filmSelection: null, editing: null })))

    it('wears its outline and its plate in the film that laid it, and the band that the person holds wears none', () => {
      open(settledInto(budget()))
      pick('e-Budget-Rent')
      capture(true, 'e-Salary-Budget')
      expect(marked()).toEqual(['e-Salary-Budget'])
    })

    it('wears none in a capture that did not ask, though it lies laid, and none in front of a room', () => {
      open(settledInto(budget()))
      capture(false, 'e-Salary-Budget')
      expect(named('sankey-picked')).toBeUndefined()
      capture(true, 'e-Salary-Budget')
      act(() => useUI.setState({ presenting: true }))
      expect(named('sankey-picked')).toBeUndefined()
    })

    it('draws nothing and throws nothing for a laid id that the drawing does not hold, or that is the id of a bar', () => {
      const doc = settledInto(budget())
      open(doc)
      capture(true, 'e-Gone-Away', Object.keys(doc.nodes)[0], 'e-Salary-Budget')
      expect(named('sankey-picked')!.children.map((child) => child.name).filter((name) => name.startsWith('sankey-picked:'))).toEqual(['sankey-picked:e-Salary-Budget'])
    })

    it('keeps its plate in a film though the person has its amount open in the field in place', () => {
      open(settledInto(budget()))
      pick('e-Salary-Budget')
      act(() => useUI.setState({ editing: { type: 'amount', id: 'e-Salary-Budget' } as ReturnType<typeof useUI.getState>['editing'] }))
      expect(named('sankey-amount:e-Salary-Budget')!.parent!.visible).toBe(false)
      capture(true, 'e-Salary-Budget')
      expect(named('sankey-amount:e-Salary-Budget')!.parent!.visible).toBe(true)
    })
  })

  it('takes no press: the stage finds a band by numbers', () => {
    open(settledInto(budget()))
    pick('e-Salary-Budget')
    const hits: THREE.Intersection[] = []
    for (const name of ['sankey-picked:e-Salary-Budget', 'sankey-amount:e-Salary-Budget']) {
      const mesh = named(name) as Mesh
      mesh.raycast(new THREE.Raycaster(new THREE.Vector3(mesh.position.x, 500, mesh.position.z), new THREE.Vector3(0, -1, 0)), hits)
    }
    expect(hits).toEqual([])
  })
})

describe('the stage, asked which band lies under a press', () => {
  it('is told by the view while a Sankey is drawn, and told no more once the last one is gone', () => {
    const told = vi.spyOn(interaction, 'setBandProbe')
    open(settledInto(budget()))
    expect(told.mock.calls.map(([probe]) => typeof probe)).toEqual(['function'])
    frame()
    open(createDocument('Plain'))
    expect(told.mock.calls.map(([probe]) => (probe === null ? 'null' : typeof probe))).toEqual(['function', 'null'])
    told.mockRestore()
  })
})

describe('pointing at a bar or a band of a Sankey', () => {
  const FADED = SANKEY_PICTURE.fade.rest
  /** How strongly each band of a mesh is drawn while something is pointed at: the fourth number of the colour of its first point. */
  const strengths = (mesh: Mesh): number[] => Array.from({ length: mesh.userData.bands as number }, (_, room) => mesh.geometry.getAttribute('color').getW(room * BAND_ROOM.points))
  /** The share by which the material of a mesh reads those numbers. */
  const fadeOf = (mesh: Mesh): number => ((mesh.material as THREE.Material).userData.fade as { value: number }).value
  const point = (nodeId: string | null) => act(() => useUI.getState().setHovered({ nodeId }))
  const near = (wanted: number[]) => wanted.map((value) => expect.closeTo(value, 6))
  /** The budget's bands in the order made, with what is up and down the flow from Rent left whole: the two incomes and the band to Rent. */
  const BY_RENT = [1, 1, 1, FADED, FADED, FADED, FADED, FADED]

  afterEach(() => {
    act(() => useUI.setState({ hoveredNodeId: null, exporting: false }))
    vi.unstubAllGlobals()
  })

  it('draws every band whole while nothing is pointed at', () => {
    open(settledInto(budget()))
    frame()
    expect(strengths(bandsOf('sk1'))).toEqual(near([1, 1, 1, 1, 1, 1, 1, 1]))
    expect(fadeOf(bandsOf('sk1'))).toBe(0)
  })

  it('fades every band that is not up or down the flow from the bar in one writing of the colours, and eases over the frames after with no buffer written', () => {
    open(settledInto(budget()))
    frame()
    const mesh = bandsOf('sk1')
    const [points, colours, corners] = versions(mesh)
    point('Rent')
    expect(strengths(mesh)).toEqual(near(BY_RENT))
    expect(versions(mesh)).toEqual([points, colours + 1, corners])
    frame()
    expect(fadeOf(mesh)).toBeGreaterThan(0)
    expect(fadeOf(mesh)).toBeLessThan(1)
    for (let n = 0; n < 12; n++) frame()
    expect(fadeOf(mesh)).toBe(1)
    expect(versions(mesh)).toEqual([points, colours + 1, corners])
  })

  it('writes only the bands whose strength differs when the pointer goes from one bar to the next', () => {
    open(settledInto(budget()))
    point('Rent')
    const mesh = bandsOf('sk1')
    const written = mesh.userData.written as number
    point('Food')
    expect(mesh.userData.written).toBe(written + 2)
    expect(strengths(mesh)).toEqual(near([1, 1, FADED, 1, FADED, FADED, FADED, FADED]))
  })

  it('ends when the pointer leaves: the share goes back to nought and no buffer is written', () => {
    open(settledInto(budget()))
    point('Rent')
    for (let n = 0; n < 12; n++) frame()
    const mesh = bandsOf('sk1')
    const before = versions(mesh)
    point(null)
    frame()
    expect(fadeOf(mesh)).toBeLessThan(1)
    for (let n = 0; n < 12; n++) frame()
    expect(fadeOf(mesh)).toBe(0)
    expect(versions(mesh)).toEqual(before)
  })

  it('is there at the first frame for a person who asked for less motion, and gone at the first frame after', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    open(settledInto(budget()))
    point('Rent')
    frame()
    expect(fadeOf(bandsOf('sk1'))).toBe(1)
    point(null)
    frame()
    expect(fadeOf(bandsOf('sk1'))).toBe(0)
  })

  it('a shape that is no bar of the Sankey fades nothing, and nothing fades in a picture', () => {
    open(settledInto(budget()))
    const mesh = bandsOf('sk1')
    const before = versions(mesh)
    point('nobody')
    act(() => useUI.setState({ exporting: true }))
    point('Rent')
    for (let n = 0; n < 3; n++) frame()
    expect(versions(mesh)).toEqual(before)
    expect(fadeOf(mesh)).toBe(0)
  })

  it('a picture taken while a bar is pointed at draws every band whole, with no frame between', () => {
    open(settledInto(budget()))
    point('Rent')
    for (let n = 0; n < 12; n++) frame()
    const mesh = bandsOf('sk1')
    expect(fadeOf(mesh)).toBe(1)
    act(() => useUI.setState({ exporting: true }))
    expect(fadeOf(mesh)).toBe(0)
    act(() => useUI.setState({ exporting: false }))
    for (let n = 0; n < 12; n++) frame()
    expect(fadeOf(mesh)).toBe(1)
  })

  describe('in a film', () => {
    const BY_FOOD = [1, 1, FADED, 1, FADED, FADED, FADED, FADED]
    /** What the film lays for a picture: a bar or a band of the take, or nothing. */
    const lay = (hover: Partial<Hover> | null) => act(() => useUI.setState({ filmHover: hover && { nodeId: null, edgeId: null, loopId: null, ...hover } }))
    const film = (filmShowsHover: boolean) => act(() => useUI.setState({ exporting: true, filmShowsHover }))

    afterEach(() => {
      act(() => useUI.setState({ exporting: false, filmShowsHover: false, filmHover: null }))
    })

    it.each<[string, Partial<Hover>]>([
      ['the band', { bandId: 'e-Budget-Rent' }],
      ['the bar', { nodeId: 'Rent' }],
    ])('fades the others for %s that the take holds, whole in the very picture, and none once the take holds nothing', (_, hover) => {
      open(settledInto(budget()))
      film(true)
      const mesh = bandsOf('sk1')
      expect(fadeOf(mesh)).toBe(0)
      lay(hover)
      expect([strengths(mesh), fadeOf(mesh)]).toEqual([near(BY_RENT), 1])
      frame()
      expect(fadeOf(mesh)).toBe(1)
      lay(null)
      expect(fadeOf(mesh)).toBe(0)
    })

    it('goes by the bar where the take holds a bar and a band, as at work', () => {
      open(settledInto(budget()))
      film(true)
      lay({ nodeId: 'Food', bandId: 'e-Budget-Rent' })
      expect(strengths(bandsOf('sk1'))).toEqual(near(BY_FOOD))
    })

    it('fades nothing for what the person who saves points at, and nothing where the film does not show the hover', () => {
      open(settledInto(budget()))
      point('Food')
      film(true)
      const mesh = bandsOf('sk1')
      expect(fadeOf(mesh)).toBe(0)
      lay({ bandId: 'e-Budget-Rent' })
      expect(strengths(mesh)).toEqual(near(BY_RENT))
      film(false)
      expect(fadeOf(mesh)).toBe(0)
    })

    it('fades nothing for a band or a shape that the drawing does not hold', () => {
      open(settledInto(budget()))
      film(true)
      lay({ bandId: 'gone' })
      expect(fadeOf(bandsOf('sk1'))).toBe(0)
      lay({ nodeId: 'gone' })
      expect(fadeOf(bandsOf('sk1'))).toBe(0)
    })

    it('leaves the stage whole: after it nothing is faded, and what the person points at then eases in', () => {
      open(settledInto(budget()))
      frame()
      film(true)
      lay({ bandId: 'e-Budget-Rent' })
      const mesh = bandsOf('sk1')
      expect(fadeOf(mesh)).toBe(1)
      act(() => useUI.setState({ exporting: false, filmShowsHover: false, filmHover: null, hoveredNodeId: 'Food' }))
      expect(fadeOf(mesh)).toBe(0)
      frame()
      expect(fadeOf(mesh)).toBeGreaterThan(0)
      expect(fadeOf(mesh)).toBeLessThan(1)
    })
  })

  it('fades by the band under the pointer: the stage is asked once however many moves come before a frame, and not while the pointer rests or is over a panel', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run))
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const stage = document.body.appendChild(document.createElement('div'))
    setStageElement(stage)
    const moved = (over: Element) => over.dispatchEvent(new MouseEvent('pointermove', { bubbles: true }))
    open(settledInto(budget()))
    const mesh = bandsOf('sk1')
    under.band = 'e-Budget-Rent'
    under.asked = 0
    for (let n = 0; n < 3; n++) moved(stage)
    expect(frames).toHaveLength(1)
    expect(under.asked).toBe(0)
    act(() => frames.shift()!(0))
    expect(under.asked).toBe(1)
    expect(strengths(mesh)).toEqual(near(BY_RENT))
    // Whoever reads the band without hearing it, as a recording does, is told the same.
    expect(bandPointedNow()).toBe('e-Budget-Rent')
    for (let n = 0; n < 12; n++) frame()
    expect(fadeOf(mesh)).toBe(1)
    expect(under.asked).toBe(1)
    moved(document.body)
    act(() => frames.shift()!(0))
    expect([under.asked, bandPointedNow()]).toEqual([1, null])
    for (let n = 0; n < 12; n++) frame()
    expect(fadeOf(mesh)).toBe(0)
    under.band = null
    setStageElement(null)
    stage.remove()
  })
})
