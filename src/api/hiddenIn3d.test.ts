import { describe, expect, it } from 'vitest'
import { exactRoutes } from '../geometry/routing'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { loadSample } from '../samples'
import { checkReport, describeCheck } from './check'
import { checkSteps } from './checkBound'
import { hidesThere } from './clearestView'
import { poseOfCamera } from './fittedScale'
import { hiddenIn3d } from './hiddenIn3d'
import { applyOps } from './ops'
import { opened, PICTURE_SIZE } from './pictureNames'

/** What the check says of shapes, names and words that nobody sees in 3D. The shop is made up. */

function shop(add: (put: (id: ID, label: string, x: number, z: number, of?: { height?: number; style?: Partial<NodeItem['style']> }) => void, doc: ArchDocument) => void): ArchDocument {
  const doc = createDocument('Bicycle shop')
  const layerId = doc.layers[0].id
  add((id, label, x, z, of = {}) => {
    const node = createNode({ id, kind: 'box', label, layerId, x, z })
    doc.nodes[id] = { ...node, size: { ...node.size, height: of.height ?? node.size.height }, style: { ...node.style, ...of.style } }
  }, doc)
  return doc
}

/** A low basket behind a tower: seen from the south-east, the tower stands before it. `far`: how far the basket is behind it. */
const tower = (far: number, height = 500) =>
  shop((put) => {
    put('n4', 'Basket', 0, 0, { style: { fontSize: 44 } })
    put('n5', 'Orders', far * 0.7, far, { height })
  })

/** The same tower before a wide counter, whose name it hides and not the half of its body. */
const counter = () => {
  const doc = tower(220)
  doc.nodes.n4.size = { ...doc.nodes.n4.size, width: 400, depth: 240 }
  doc.nodes.n5.position.x = 112
  return doc
}

describe('whether a low camera has anything behind a shape', () => {
  const hides = (doc: ArchDocument, camera: string, ...steps: Parameters<typeof checkSteps>[]): boolean => hidesThere(doc, poseOfCamera(doc, camera, undefined, PICTURE_SIZE)!, PICTURE_SIZE, ...steps.map((most) => checkSteps(...most)))
  /** Three stands from west to east, each joined to the next with a word. */
  const stands = (): ArchDocument => {
    const doc = shop((put) => ['Frames', 'Wheels', 'Bells'].forEach((label, at) => put(`s${at}`, label, at * 400, 0)))
    for (const at of [0, 1]) doc.edges[`e${at}`] = createEdge({ id: `e${at}`, source: `s${at}`, target: `s${at + 1}`, label: 'sends' })
    return doc
  }

  it('is told from the side that it looks from', () => {
    expect(hides(stands(), 'front')).toBe(false)
    expect(hides(stands(), 'side')).toBe(true)
  })

  it('is told of a shape that is higher than the eye, and of one that is lower', () => {
    const doc = shop((put) => {
      for (const [at, label] of ['Saddles', 'Pumps', 'Locks', 'Lamps'].entries()) put(`s${at}`, label, at * 400, 0)
    })
    for (const y of [0, 400]) {
      const layer = { ...createLayer('Shelf', 1), id: `l${y}` }
      const stacked: ArchDocument = { ...doc, layers: [...doc.layers, layer], settings: { ...doc.settings, layerSpacing: 480 }, nodes: { ...doc.nodes } }
      // Two on one layer, one behind the other; the other three stay on the other layer.
      const on = y === 0 ? doc.layers[0].id : layer.id
      const off = y === 0 ? layer.id : doc.layers[0].id
      for (const id of Object.keys(stacked.nodes)) stacked.nodes[id] = { ...stacked.nodes[id], layerId: id === 's0' ? on : off }
      expect(hides(stacked, 'front'), `${y}`).toBe(false)
      stacked.nodes.back = createNode({ id: 'back', kind: 'box', label: 'Chains', layerId: on, x: 0, z: -200 })
      expect(hides(stacked, 'front'), `${y}`).toBe(true)
    }
  })

  it('is told of words alone that stand behind a shape', () => {
    const doc = stands()
    doc.nodes.sign = createNode({ id: 'sign', kind: 'box', label: '', layerId: doc.layers[0].id, x: 200 + doc.nodes.s0.size.width / 2 - 30, z: 300, size: { width: 60, depth: 20, height: 120 } })
    expect(hides(doc, 'front')).toBe(true)
  })

  it('is taken to be so where the look would take too long', () => {
    expect(hides(stands(), 'front', [1])).toBe(true)
  })
})

const IN_3D = ['shape-behind', 'hidden-in-3d', 'words-behind', 'words-on-head']
const in3d = (doc: ArchDocument) => (checkReport(doc).notes ?? []).filter((note) => IN_3D.includes(note.kind))

/**
 * The same drawing with pebbles strewn round some shapes, too low to hide anything: a plate beside such a shape would
 * cover a pebble whole, so a name that is hidden finds no place to be shown at.
 */
function strewn(doc: ArchDocument, ...ids: ID[]): ArchDocument {
  for (const id of ids) {
    const { position, size, layerId } = doc.nodes[id]
    const [across, deep] = [size.width, size.depth].map((side) => Math.ceil((side / 2 + 130) / 14))
    for (let i = -across; i <= across; i++) {
      for (let j = -deep; j <= deep; j++) {
        const pebble = createNode({ id: `${id} ${i} ${j}`, kind: 'box', label: '', layerId, x: position.x + i * 14, z: position.z + j * 14 })
        doc.nodes[pebble.id] = { ...pebble, size: { width: 4, depth: 4, height: 1 } }
      }
    }
  }
  return doc
}

/** The view from the south-east, or from another side round the drawing, saved as the view it opens with. */
function opensFrom(doc: ArchDocument, round: number, up: number, far = 900): ArchDocument {
  const [az, el] = [round, up].map((angle) => (angle * Math.PI) / 180)
  doc.views = [{ id: 'v', name: 'Opening', start: true, pose: { position: [Math.sin(az) * Math.cos(el) * far, Math.sin(el) * far, Math.cos(az) * Math.cos(el) * far], target: [0, 0, 0], projection: 'perspective', zoom: 1 } }]
  return doc
}

describe('the note of a shape that is behind another in 3D, or its name', () => {
  it('names the shape before it and the one that is more than half behind it, and is no finding', () => {
    const report = checkReport(tower(160))
    expect(in3d(tower(160))).toEqual([
      { kind: 'shape-behind', message: 'In 3D "Orders" hides more than half of "Basket" (n4). More room between the rows, or a steeper saved view.', shapes: ['n4', 'n5'] },
    ])
    expect(report.findings).toEqual([])
    expect(describeCheck(report)).toContain('Noted, nothing to fix:\n- In 3D "Orders" hides')
  })

  it('names the name where that alone is hidden, and no plate beside the shape has room to show it', () => {
    expect(in3d(counter())).toEqual([])
    expect(in3d(strewn(counter(), 'n4'))).toEqual([
      { kind: 'hidden-in-3d', message: 'In 3D "Orders" hides the name of "Basket" (n4). More room between the rows, or a steeper saved view.', shapes: ['n4', 'n5'] },
    ])
  })

  it('says nothing of a shape that stands in the one before it', () => {
    const held = tower(160)
    held.nodes.n5.position = { ...held.nodes.n5.position, x: 60, z: 40 }
    expect(in3d(held).filter((note) => note.kind === 'shape-behind')).toEqual([])
  })

  it('says nothing where the shape before it is low or far away', () => {
    expect(in3d(tower(160, 40))).toEqual([])
    expect(in3d(tower(1200))).toEqual([])
  })

  it('looks from the view that the drawing opens with', () => {
    // From the other side the basket stands before the tower; from right above nothing hides anything.
    expect(in3d(opensFrom(tower(160), 215, 35))).toEqual([])
    expect(in3d(opensFrom(tower(160), 35, 85))).toEqual([])
    expect(in3d(opensFrom(tower(160), 35, 35))).toHaveLength(1)
  })

  it('says nothing of a view near level, where names stand up', () => {
    expect(in3d(opensFrom(tower(160), 35, 10))).toEqual([])
  })

  it('says nothing of a body that is seen through, and of names that face the camera', () => {
    const glass = tower(160)
    glass.nodes.n5.style.opacity = 0.3
    expect(in3d(glass)).toEqual([])
    const facing = counter()
    facing.settings.labelMode = 'billboard'
    expect(in3d(facing)).toEqual([])
  })

  it('reads the shapes where they stand, also in a drawing that lays its layers apart in the flat view', () => {
    const apart = tower(160)
    const upper = createLayer('Upper', 1)
    apart.layers.push(upper)
    apart.nodes.n5.layerId = upper.id
    apart.settings.layersApart = true
    apart.settings.layerSpacing = 0
    expect(in3d(apart)).toHaveLength(1)
  })

  it('costs the check nothing: one that has no steps left for it says that it left 3D out, and finds what it found before', () => {
    const steps = checkSteps()
    checkReport(tower(160), {}, steps)
    const report = checkReport(tower(160), {}, checkSteps(steps.taken + 1))
    expect([report.findings, report.notes?.map((note) => note.kind)]).toEqual([[], ['reading-left-out']])
  })

  /** Baskets in a row, each behind a tower and seen from the same side. `deep`: how far each reaches to the north and the south. */
  const row = (deep: number, many = 6) => {
    const doc = shop((put, doc) => {
      for (let at = 0; at < many; at++) {
        put(`low${at}`, `B${at}`, at * 800, 0, { style: { fontSize: 44 } })
        put(`high${at}`, `Tower ${at}`, at * 800 + 112, deep / 2 + 100, { height: 500 })
        doc.nodes[`low${at}`].size = { ...doc.nodes[`low${at}`].size, width: deep / 0.6, depth: deep }
      }
    })
    const [view] = opensFrom(doc, 35, 35, 9000).views
    view.pose = { ...view.pose, position: [view.pose.position[0] + 2000, view.pose.position[1], view.pose.position[2]], target: [2000, 0, 0], projection: 'orthographic', zoom: 0.2 }
    return doc
  }

  it.each([
    [96, 6, (doc: ArchDocument) => doc, /^In 3D 6 shapes are more than half behind others: "B0" \(low0\) behind "Tower 0", "B1" \(low1\) behind "Tower 1", "B2" \(low2\) behind "Tower 2" and 3 more\. More room/],
    [240, 6, (doc: ArchDocument) => strewn(doc, 'low0', 'low1', 'low2', 'low3', 'low4', 'low5'), /^In 3D 6 names are hidden by the shapes before them: "B0" \(low0\) behind "Tower 0", .* and 3 more\. More room/],
    [240, 2, (doc: ArchDocument) => strewn(doc, 'low0', 'low1'), /^In 3D 2 names are hidden by the shapes before them: "B0" \(low0\) behind "Tower 0", "B1" \(low1\) behind "Tower 1"\. More room/],
  ])('says several of one kind as one line with their count (%s deep, %s of them)', (deep, many, on, message) => {
    const notes = in3d(on(row(deep, many)))
    expect(notes).toHaveLength(1)
    expect(notes[0].message).toMatch(message)
    expect(notes[0].shapes).toHaveLength(many)
  })

  /** Three shapes of the usual look, laid out by the drawing itself; `apart`: how far the two services then stand from each other, `aside` how far the front one is moved to the east. */
  const laidOut = (apart?: number, aside = 0): ArchDocument => {
    const { doc } = applyOps(createDocument('Bakery'), [
      { op: 'addShape', concept: 'client', label: 'Web shop', id: 'w' },
      { op: 'addShape', concept: 'service', label: 'Orders', id: 'o' },
      { op: 'addShape', concept: 'service', label: 'Returns', id: 'r' },
      { op: 'connect', from: 'w', to: 'o' },
      { op: 'connect', from: 'w', to: 'r' },
      { op: 'layout' },
    ])
    if (apart !== undefined) for (const [id, side] of [['o', -1], ['r', 1]] as const) doc.nodes[id] = { ...doc.nodes[id], position: { x: doc.nodes[id].position.x + (id === 'r' ? aside : 0), z: (side * apart) / 2 } }
    return doc
  }

  it('says nothing of a name that a plate shows beside its shape, as every plain layout of a few shapes has one', () => {
    expect(in3d(laidOut())).toEqual([])
    expect(in3d(laidOut(150, -30))).toEqual([])
  })

  it('says nothing of a name that its own shape hides from its far side, and counts it as shown on a plate', () => {
    const doc = opensFrom(laidOut(), 180, 35, 1600)
    expect(in3d(doc)).toEqual([])
    const { hidden, lying } = hiddenIn3d(doc, exactRoutes(doc), PICTURE_SIZE)
    expect([hidden, [...lying()]]).toEqual([[], []])
    expect([...hiddenIn3d(opensFrom(laidOut(), 0, 35, 1600), exactRoutes(doc), PICTURE_SIZE).lying()]).not.toEqual([])
  })

  /** The names that are hidden, each with the shape that hides it. */
  const hiders = (doc: ArchDocument) => hiddenIn3d(doc, exactRoutes(doc), PICTURE_SIZE).hidden.map(({ name, by }) => [name.id, by.id])

  it('tells of a name that its own shape hides where no plate has room, and of none for standing beside the view: the picture has the whole drawing in it', () => {
    expect(hiders(opensFrom(strewn(laidOut(), 'o'), 180, 35, 1600))).toEqual([['o', 'o']])
    const near = opensFrom(laidOut(), 180, 35, 1600)
    near.nodes.w = { ...near.nodes.w, position: { x: 1500, z: 0 } }
    expect(hiders(near)).toEqual([])
    expect([...hiddenIn3d(near, exactRoutes(near), PICTURE_SIZE).lying()]).toEqual([])
  })

  it('says of such a name that its own shape stands before it', () => {
    const [note] = in3d(opensFrom(strewn(laidOut(), 'o'), 180, 35, 1600))
    expect(note).toMatchObject({ message: expect.stringMatching(/^In 3D "Orders" \(o\) stands before (a part of )?its own name\. A steeper saved view, or one from the other side, shows it\.$/), shapes: ['o'] })
  })

  it.each([170, 180, 190])('has a plate for every name in the middle of a drawing in layers, turned %s degrees round', (round) => {
    const view = opened(loadSample('layered-system')!, null)!
    const { hidden, lying } = hiddenIn3d(view, exactRoutes(view), PICTURE_SIZE, { round, up: 35, projection: 'perspective' })
    const bare = [...hidden.map(({ name }) => name.id), ...lying()].map((id) => view.nodes[id].label)
    expect(bare).not.toContain('Mobile app')
    expect(bare.length).toBeLessThan(2)
  })

  it('names a name behind a solid tile where no plate has room', () => {
    expect(in3d(strewn(laidOut(140), 'o')).map((note) => note.message)).toEqual(['In 3D "Returns" hides the name of "Orders" (o). More room between the rows, or a steeper saved view.'])
  })

  it('says a part of the name where the first letters are gone, and nothing where it reads', () => {
    expect(in3d(strewn(laidOut(140, -30), 'o')).map((note) => note.message)).toEqual(['In 3D "Returns" hides a part of the name of "Orders" (o). More room between the rows, or a steeper saved view.'])
    expect(in3d(strewn(laidOut(150, 90), 'o'))).toEqual([])
    expect(in3d(strewn(laidOut(180), 'o'))).toEqual([])
  })

  it('says it of a name of several lines where one line of it is gone, and not where nothing but the bare end of its row is', () => {
    const shelf = (label: string) => {
      const doc = shop((put) => {
        put('n4', label, 0, 0, { height: 10, style: { fontSize: 30 } })
        put('n5', 'Orders', 110, 100, { height: 60 })
      })
      doc.nodes.n4.size = { width: 200, depth: 130, height: 10 }
      doc.nodes.n5.size = { width: 90, depth: 60, height: 60 }
      return in3d(strewn(doc, 'n4'))
    }
    expect(shelf('Basket\nof bread\nand rolls')).toMatchObject([{ kind: 'hidden-in-3d', message: expect.stringContaining('In 3D "Orders" hides a part of the name of "Basket') }])
    expect(shelf('Basket\nof bread\nor')).toEqual([])
  })

  it('takes a figure that narrows upward, and a picture with gaps, for lower than a solid body of their height', () => {
    const before = (look: Partial<NodeItem>) => {
      const doc = laidOut(155)
      doc.nodes.r = { ...doc.nodes.r, ...look, size: { ...doc.nodes.r.size, height: 44 } }
      return in3d(strewn(doc, 'o')).length
    }
    expect(before({})).toBe(1)
    expect(before({ kind: 'cylinder', art: undefined })).toBe(1)
    expect(before({ kind: 'actor', art: undefined })).toBe(0)
    expect(before({ art: 'tiles/human-in-the-loop' })).toBe(0)
  })
})

describe('the note of words that are behind a shape', () => {
  /** An oven of this height that stands south of the line between the till and the bench. */
  const oven = (height: number): ArchDocument =>
    shop((put, doc) => {
      put('till', 'Till', 0, 0)
      put('bench', 'Bench', 500, 0)
      put('oven', 'Oven', 334, 120, { height })
      doc.edges.e3 = createEdge({ id: 'e3', source: 'till', target: 'bench', label: 'sends the order' })
    })

  it('names the shape, the connector and what moves its words', () => {
    expect(in3d(oven(300))).toEqual([
      { kind: 'words-behind', message: 'In 3D "Oven" hides the words of e3 "sends the order" ("Till" (till) to "Bench" (bench)). "labelAlong" moves words along their line.', shapes: ['oven'], connectors: ['e3'] },
    ])
  })

  it('says nothing where the shape is too low to hide them', () => {
    expect(in3d(oven(40))).toEqual([])
  })

  it('says several as one line with their count', () => {
    const doc = oven(300)
    doc.nodes.shelf = { ...doc.nodes.bench, id: 'shelf', label: 'Shelf', position: { x: 0, z: 1200 } }
    doc.nodes.sink = { ...doc.nodes.bench, id: 'sink', label: 'Sink', position: { x: 500, z: 1200 } }
    doc.nodes.rack = { ...doc.nodes.oven, id: 'rack', label: 'Rack', position: { x: 334, z: 1320 } }
    doc.edges.e4 = createEdge({ id: 'e4', source: 'shelf', target: 'sink', label: 'washes the tins' })
    expect(in3d(doc)).toEqual([
      { kind: 'words-behind', message: 'In 3D the words of 2 connectors are behind shapes: e3 "sends the order" ("Till" (till) to "Bench" (bench)) behind "Oven", e4 "washes the tins" ("Shelf" (shelf) to "Sink" (sink)) behind "Rack". "labelAlong" moves words along their line.', shapes: [], connectors: ['e3', 'e4'] },
    ])
  })
})

describe('the note of words that lie on an arrowhead', () => {
  /** A line whose head stands at the east side of the till, where the usual view, from the south-east, sees it. */
  const line = (label: string, gap: number): ArchDocument =>
    shop((put, doc) => {
      put('a', 'Till', 0, 0)
      put('b', 'Bench', 160 + gap, 0)
      doc.edges.e3 = createEdge({ id: 'e3', source: 'b', target: 'a', label })
    })

  it('names the connector and what moves its words', () => {
    const notes = in3d(line('sends the order', 50))
    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({ kind: 'words-on-head', shapes: [], connectors: ['e3'] })
    expect(notes[0].message).toBe('In 3D the words of e3 "sends the order" ("Bench" (b) to "Till" (a)) lie on the head of its own arrow. "labelAlong" moves words along their line.')
  })

  it('says nothing where the line has room for its words, or no head', () => {
    expect(in3d(line('sends', 500))).toEqual([])
    const plain = line('sends the order', 50)
    plain.edges.e3.style.arrowEnd = 'none'
    expect(in3d(plain)).toEqual([])
  })

  it('reckons a head at the far side of its shape where it is drawn: on its line, where the shape leaves it in sight', () => {
    const away = line('sends the order', 50)
    away.edges.e3 = createEdge({ id: 'e3', source: 'a', target: 'b', label: 'sends the order' })
    expect(in3d(away).map((note) => note.kind)).toEqual(['words-on-head'])
    away.nodes.b.style.opacity = 0.5
    expect(in3d(away).map((note) => note.kind)).toEqual(['words-on-head'])
  })

  it('says nothing of a head that another shape before it hides', () => {
    const doc = line('sends the order', 50)
    const wall = createNode({ id: 'w', kind: 'box', label: 'Oven', layerId: doc.layers[0].id, x: 60, z: 90 })
    wall.size = { width: 300, depth: 40, height: 6 }
    doc.nodes.w = wall
    expect(in3d(doc).map((note) => note.kind)).toEqual(['words-on-head'])
    wall.size = { ...wall.size, height: 400 }
    expect(in3d(doc).filter((note) => note.kind === 'words-on-head')).toEqual([])
  })
})

describe('the note of a name under its shape that something else runs through', () => {
  /** A baker, and an oven on the layer under them with a line up to them, `far` south of the baker. */
  function baker(far: number): ArchDocument {
    const doc = createDocument('Bakery')
    const [top] = doc.layers
    doc.layers = [{ ...top, id: 'cellar', name: 'Cellar' }, top]
    doc.nodes.baker = createNode({ id: 'baker', kind: 'person', label: 'Baker of the morning', layerId: top.id, x: 0, z: 0, style: { fontSize: 30 } })
    doc.nodes.oven = createNode({ id: 'oven', kind: 'box', label: 'Oven', layerId: 'cellar', x: 0, z: far })
    doc.edges.warm = createEdge({ id: 'warm', source: 'oven', target: 'baker' })
    return opensFrom(doc, 0, 35, 1500)
  }
  const notes = (doc: ArchDocument, kind: string) => (checkReport(doc).notes ?? []).filter((note) => note.kind === kind)

  it('names the line of the shape itself where it comes up from another layer through the letters', () => {
    expect(notes(baker(0), 'name-crossed')).toEqual([expect.objectContaining({ shapes: ['baker'], connectors: ['warm'] })])
  })

  it('says nothing of a line of the shape itself that starts at the foot of its name, on its own layer', () => {
    const doc = baker(500)
    doc.nodes.oven.layerId = doc.nodes.baker.layerId
    expect(notes(doc, 'name-crossed')).toEqual([])
  })

  /** From north of the one name to south of it, step by step. */
  const PLACES = Array.from({ length: 80 }, (_, i) => i * 10 - 600)

  /** Two people on two layers, the lower one so far south that the eye sees both names at one place. */
  function twoNames(far: number): ArchDocument {
    const doc = baker(500)
    delete doc.edges.warm
    delete doc.nodes.oven
    doc.nodes.guest = createNode({ id: 'guest', kind: 'person', label: 'Guest of the evening', layerId: 'cellar', x: 80, z: far, style: { fontSize: 30 } })
    return doc
  }

  it('names two names on two layers that run into each other', () => {
    const met = PLACES.filter((far) => notes(twoNames(far), 'names-meet').length > 0)
    expect(met.length).toBeGreaterThan(0)
    expect(met.length).toBeLessThan(25)
    const [note] = notes(twoNames(met[Math.floor(met.length / 2)]), 'names-meet')
    expect([...note.shapes].sort()).toEqual(['baker', 'guest'])
    expect(note.message).toMatch(/^In 3D the names of ".+" \((baker|guest)\) and ".+" \((baker|guest)\) run into each other\. More room between the rows, or a steeper saved view\.$/)
  })

  it('names them also where they stand beside the stage of the view: a picture frames the whole drawing', () => {
    const near = (doc: ArchDocument): ArchDocument => {
      const [view] = doc.views
      view.pose = { position: [3000, 3000, 3000], target: [3000, 0, 0], projection: 'orthographic', zoom: 1 }
      return doc
    }
    const met = PLACES.filter((far) => notes(near(twoNames(far)), 'names-meet').length > 0)
    expect(met.length).toBeGreaterThan(0)
  })
})
