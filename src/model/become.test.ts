import { describe, expect, it } from 'vitest'
import robot from '../art/testing/robot.svg?raw'
import { CLASSIC_THEME, defaultShapeTheme, hasOfficialArt } from '../art/registry'
import { arriveUpright, become, becomeConcept, becomeOutline, changeKind, isAlready } from './become'
import { namesModel } from '../solid/body'
import { conceptById, createDocument, createNode, DEFAULT_NODE_STYLE, KINDS } from './defaults'
import { shapeThemeOf } from './themes'
import type { KindChoice, NodeItem } from './types'

/**
 * The rule of becoming another sort of shape (./become.ts), which a script's `updateShape` and the window's
 * "Change shape…" both read: what was still as the old sort made it becomes as the new sort makes it, what a
 * person changed is kept, and where the shape stands and what is set for a run are never touched.
 */

const theme = shapeThemeOf(createDocument())
const made = (concept: string): NodeItem => createNode({ concept, theme, layerId: 'layer' })
const spec = (concept: string) => conceptById(concept)!

describe('a figure of parts becomes another sort of shape', () => {
  const FIGURE: NonNullable<NodeItem['parts']> = { superglass: 'shape/1', parts: [{ is: 'box', at: [0, 0.5, 0], size: [1, 1, 1] }] }
  const figure = (): NodeItem => createNode({ parts: FIGURE, layerId: 'layer' })

  it.each(['step', 'text-blocks-title', 'database', 'app-container'])('has one body as %s: its parts go, and it stands as tall as its new sort does', (concept) => {
    const node = figure()
    become(theme, node, { concept })
    expect({ kind: node.kind, art: node.art, parts: node.parts }).toEqual({ kind: made(concept).kind, art: made(concept).art, parts: undefined })
    expect(node.size.height).toBe(made(concept).size.height)
  })
})

describe('a shape becomes a ready-made shape', () => {
  it('is drawn, sized, coloured and named as a new shape of that sort where nothing was changed', () => {
    const node = made('claude-code')
    const queue = made('queue')
    becomeConcept(theme, node, spec('queue'))
    expect({ concept: node.concept, kind: node.kind, art: node.art, size: node.size, style: node.style, label: node.label, sim: node.sim }).toEqual({
      concept: 'queue',
      kind: queue.kind,
      art: queue.art,
      size: queue.size,
      style: queue.style,
      label: queue.label,
      sim: queue.sim,
    })
  })

  it('keeps the name a person typed, a size and a colour they set', () => {
    const node = made('claude-code')
    node.label = 'Our coder'
    node.size.width = 333
    node.style.fill = '#123456'
    becomeConcept(theme, node, spec('queue'))
    expect(node.label).toBe('Our coder')
    expect(node.size.width).toBe(333)
    expect(node.style.fill).toBe('#123456')
    expect(node.size.depth).toBe(made('queue').size.depth)
  })

  it('lays the dashes and the line colour of a Trust boundary on a zone, keeps the name and the size a person gave it, and takes both off again where it becomes another ready-made zone', () => {
    const zone = createNode({ layerId: 'layer', kind: 'zone' })
    zone.label = 'Company network'
    zone.size.width = 640
    becomeConcept(theme, zone, spec('threat-trust-boundary'))
    expect(zone).toMatchObject({ kind: 'zone', concept: 'threat-trust-boundary', label: 'Company network', size: { width: 640 }, style: { stroke: '#e5383b', dash: 'dashed', fill: '#e5383b', opacity: 0.05 } })
    becomeConcept(theme, zone, spec('boundary'))
    expect(zone.style).toEqual(made('boundary').style)
    expect('dash' in zone.style).toBe(false)
    expect([zone.concept, zone.label, zone.size.width]).toEqual(['boundary', 'Company network', 640])
  })

  it('keeps dashes that a person laid on a zone where the zone becomes another sort', () => {
    const zone = createNode({ layerId: 'layer', kind: 'zone', style: { dash: 'dotted' } })
    becomeConcept(theme, zone, spec('boundary'))
    expect(zone.style.dash).toBe('dotted')
  })

  it('leaves the place, the layer, the id and what is set for a run as they were', () => {
    const node = made('claude-code')
    node.position = { x: 120, z: -40 }
    node.factory = { by: 'agent', takes: 600 }
    const before = { id: node.id, layerId: node.layerId, position: { ...node.position }, factory: { ...node.factory } }
    becomeConcept(theme, node, spec('queue'))
    expect({ id: node.id, layerId: node.layerId, position: node.position, factory: node.factory }).toEqual(before)
  })

  it('becomes a service of AWS, which is found behind its door', () => {
    const node = made('claude-code')
    becomeConcept(theme, node, spec('aws-lambda'))
    expect(node.concept).toBe('aws-lambda')
    expect(node.label).toBe(made('aws-lambda').label)
  })

  it('takes its own picture off a shape that was drawn from one', () => {
    const node = createNode({ artSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>', layerId: 'layer' })
    becomeConcept(theme, node, spec('queue'))
    expect(node.artSvg).toBeUndefined()
    expect(node.kind).toBe(made('queue').kind)
  })
})

describe('a shape that showed a stored file becomes a ready-made shape', () => {
  it('lets the file go: a ready-made shape shows no stored picture and stands by no 3D model', () => {
    const picture = { ...createNode({ kind: 'image', layerId: 'layer' }), file: 'file-1' }
    becomeConcept(theme, picture, spec('queue'))
    expect(picture.file).toBeUndefined()
    for (const concept of ['queue', 'claude-code']) {
      const model = { ...createNode({ kind: 'art', layerId: 'layer' }), file: 'file-2' }
      becomeConcept(theme, model, spec(concept))
      expect(model.file).toBeUndefined()
      expect(namesModel(model)).toBe(false)
    }
  })

  it('stands as tall as its own sort where it was a 3D model, on the footprint the model had', () => {
    const model = { ...createNode({ kind: 'art', layerId: 'layer', size: { width: 90, depth: 200, height: 200 } }), file: 'file-2' }
    becomeConcept(theme, model, spec('queue'))
    expect(model.size).toEqual({ width: 90, depth: 200, height: made('queue').size.height })
  })
})

describe('a shape changes its outline', () => {
  it('takes the new outline’s size where the old one’s was untouched, and gives its artwork up', () => {
    const node = createNode({ kind: 'box', layerId: 'layer' })
    changeKind(theme, node, 'zone')
    const zone = createNode({ kind: 'zone', layerId: 'layer' })
    expect({ kind: node.kind, size: node.size }).toEqual({ kind: 'zone', size: zone.size })
    const drawn = made('claude-code')
    changeKind(theme, drawn, 'diamond')
    expect({ kind: drawn.kind, art: drawn.art }).toEqual({ kind: 'diamond', art: undefined })
  })

  it('gives up its stored file where it becomes another kind, an image too: the form a 3D model is kept in is no file a person opens', () => {
    const outlined = createNode({ kind: 'image', layerId: 'layer' })
    outlined.file = 'file-1'
    changeKind(theme, outlined, 'box')
    expect(outlined.file).toBeUndefined()
    const model = createNode({ kind: 'art', layerId: 'layer' })
    model.file = 'file-1'
    changeKind(theme, model, 'image')
    expect({ kind: model.kind, file: model.file }).toEqual({ kind: 'image', file: undefined })
  })

  it('makes a 3D model the outline it becomes: as tall as that outline, on the footprint the model had', () => {
    const model = { ...createNode({ kind: 'art', layerId: 'layer', size: { width: 90, depth: 200, height: 200 } }), file: 'file-1' }
    becomeOutline(model, 'box')
    expect({ kind: model.kind, file: model.file, size: model.size }).toEqual({ kind: 'box', file: undefined, size: { width: 90, depth: 200, height: KINDS.box.size.height } })
  })
})

describe('a shape that becomes one of AWS\'s icons arrives upright', () => {
  const lambda = (node: NodeItem, wasOfficial = false): number | undefined => {
    becomeConcept(theme, node, spec('aws-lambda'))
    return arriveUpright(node, wasOfficial)
  }

  it('stands a turned shape upright and answers the turn it had', () => {
    const node = { ...made('claude-code'), rotation: 30 }
    expect(lambda(node)).toBe(30)
    expect(node).toMatchObject({ concept: 'aws-lambda', rotation: 0 })
  })

  it('has nothing to straighten on a shape that was upright, nor on one that becomes no official picture', () => {
    expect(lambda(made('claude-code'))).toBeUndefined()
    const queue = { ...made('claude-code'), rotation: 30 }
    becomeConcept(theme, queue, spec('queue'))
    expect(arriveUpright(queue, false)).toBeUndefined()
    expect(queue.rotation).toBe(30)
  })

  it('leaves the turn of a shape that was an official picture already: a person straightens that one', () => {
    const node = { ...made('aws-lambda'), rotation: 30 }
    expect(lambda(node, true)).toBeUndefined()
    expect(node.rotation).toBe(30)
  })
})

describe('a shape becomes a plain outline (the window\'s "Change shape to …")', () => {
  it('is no longer the ready-made shape it was made as, and keeps the name and the colour that shape gave it', () => {
    const node = createNode({ concept: 'queue', theme: 'classic', layerId: 'layer' })
    const was = structuredClone(node)
    expect(node).toMatchObject({ kind: 'pipe', concept: 'queue' })
    becomeOutline(node, 'pipe')
    expect(node).toEqual({ ...was, concept: undefined })
    expect('concept' in node).toBe(false)
  })

  it('is exactly the outline the rail would have dropped where nothing was changed, also from a picture of its own', () => {
    const box = createNode({ kind: 'box', layerId: 'layer' })
    becomeOutline(box, 'cylinder')
    const cylinder = createNode({ kind: 'cylinder', layerId: 'layer' })
    expect({ kind: box.kind, size: box.size, style: box.style, label: box.label }).toEqual({ kind: 'cylinder', size: cylinder.size, style: cylinder.style, label: cylinder.label })
    const drawn = made('claude-code')
    becomeOutline(drawn, 'hexagon')
    const hexagon = createNode({ kind: 'hexagon', layerId: 'layer' })
    expect({ kind: drawn.kind, size: drawn.size, fill: drawn.style.fill, art: drawn.art, concept: drawn.concept }).toEqual({ kind: 'hexagon', size: hexagon.size, fill: hexagon.style.fill, art: undefined, concept: undefined })
    // The name was the ready-made shape's: it stays, as the window always kept it.
    expect(drawn.label).toBe(made('claude-code').label)
  })

  it('keeps what the person changed', () => {
    const box = createNode({ layerId: 'layer', kind: 'roundedBox', label: 'Billing', size: { width: 240, height: 60 }, style: { fill: '#ff6b63', fontSize: 22 } })
    becomeOutline(box, 'diamond')
    expect(box.label).toBe('Billing')
    // Width and height were changed, so they stay; depth was the default, so it becomes the diamond's.
    expect(box.size).toEqual({ width: 240, depth: KINDS.diamond.size.depth, height: 60 })
    expect(box.style).toMatchObject({ fill: '#ff6b63', fontSize: 22 })
  })

  it('brings a zone back to a solid shape, and makes a solid shape a see-through zone', () => {
    const zone = createNode({ layerId: 'layer', kind: 'zone' })
    becomeOutline(zone, 'box')
    expect(zone.style.opacity).toBe(1)
    const box = createNode({ layerId: 'layer', kind: 'box' })
    becomeOutline(box, 'zone')
    expect(box.style.opacity).toBe(0.16)
    expect(box.size.height).toBe(2)
  })

  it('treats the footprint and colour of a shape made of artwork as that shape’s defaults', () => {
    // The robot is 96 × 96, 24 tall and green: none of which are the defaults of the artwork kind.
    const robotShape = createNode({ layerId: 'layer', artSvg: robot })
    expect(robotShape).toMatchObject({ kind: 'art', size: { width: 96, depth: 96, height: 24 }, style: { fill: '#2fc55e' } })
    becomeOutline(robotShape, 'cylinder')
    expect(robotShape.size).toEqual(KINDS.cylinder.size)
    expect(robotShape.style).toEqual({ ...DEFAULT_NODE_STYLE, ...KINDS.cylinder.style })
    expect(robotShape.label).toBe('Database')
  })

  it('keeps what the person changed on a shape made of artwork', () => {
    const robotShape = createNode({ layerId: 'layer', artSvg: robot, label: 'Helper', size: { width: 192 }, style: { fill: '#ff6b63' } })
    becomeOutline(robotShape, 'roundedBox')
    expect(robotShape.label).toBe('Helper')
    expect(robotShape.size).toEqual({ width: 192, depth: KINDS.roundedBox.size.depth, height: KINDS.roundedBox.size.height })
    expect(robotShape.style.fill).toBe('#ff6b63')
    // The caption style of artwork (small, not bold, no outline) gives way to the box's own.
    expect(robotShape.style).toMatchObject({ fontSize: 15, bold: true, strokeWidth: 2 })
  })
})

describe('the one rule that both doors of the window ask', () => {
  /** What "Change shape…" has always done: the ready-made shape laid, and a turned shape that has just become an official picture stood upright. */
  const byTheOldLines = (docTheme: string, node: NodeItem, concept: string): void => {
    const wasOfficial = hasOfficialArt(node)
    becomeConcept(docTheme, node, spec(concept))
    arriveUpright(node, wasOfficial)
  }

  it.each([
    ['the classic shape theme', CLASSIC_THEME],
    ['a shape theme with pictures', defaultShapeTheme()],
  ])('lays a ready-made shape as "Change shape…" does, in %s', (_name, docTheme) => {
    for (const concept of ['queue', 'database', 'aws-lambda']) {
      const start = { ...createNode({ concept: 'claude-code', theme: docTheme, layerId: 'layer' }), id: 'n_1', rotation: 30, label: 'Our coder' }
      const expected = structuredClone(start)
      byTheOldLines(docTheme, expected, concept)
      const node = structuredClone(start)
      expect(become(docTheme, node, { concept })).toBe(true)
      expect(node).toEqual(expected)
      expect(node.concept).toBe(concept)
    }
  })

  it('stands a turned shape upright where it has just become an official picture, and nowhere else', () => {
    const lambda = { ...made('claude-code'), rotation: 30 }
    become(theme, lambda, { concept: 'aws-lambda' })
    const queue = { ...made('claude-code'), rotation: 30 }
    become(theme, queue, { concept: 'queue' })
    expect([lambda.rotation, queue.rotation]).toEqual([0, 30])
  })

  it('lays an outline as "Change shape to …" does', () => {
    for (const kind of ['box', 'cylinder', 'zone', 'note'] as const) {
      const expected = { ...made('queue'), id: 'n_1' }
      const node = structuredClone(expected)
      becomeOutline(expected, kind)
      expect(become(theme, node, { kind })).toBe(true)
      expect(node).toEqual(expected)
      expect([node.kind, node.concept]).toEqual([kind, undefined])
    }
  })

  it('lays nothing and says so for a ready-made shape that nobody knows', () => {
    const node = { ...made('queue'), id: 'n_1' }
    const before = structuredClone(node)
    expect(become(theme, node, { concept: 'no-such-shape' })).toBe(false)
    expect(node).toEqual(before)
  })

  /** `become` handed what a file or a script can say in place of a choice: nothing is laid, and the shape is to the byte what it was. */
  const laysNothing = (said: unknown): void => {
    const node = { ...made('queue'), id: 'n_1' }
    const before = JSON.stringify(node)
    expect(become(theme, node, said as KindChoice)).toBe(false)
    expect(JSON.stringify(node)).toBe(before)
  }

  it.each(['no-such-outline', '__proto__', 'constructor', 'toString'])('lays nothing and answers false for the kind %s, which is no outline', (kind) => {
    laysNothing({ kind })
  })

  it.each(['__proto__', 'constructor', 'toString'])('lays nothing and answers false for the ready-made shape %s', (concept) => {
    laysNothing({ concept })
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a number', 7],
    ['a text', 'cylinder'],
    ['a list', ['cylinder']],
  ])('lays nothing, answers false and does not throw for a choice that is no object: %s', (_name, said) => {
    laysNothing(said)
  })

  it('refuses a choice that says both a ready-made shape and an outline, and one that says neither', () => {
    laysNothing({ concept: 'database', kind: 'cylinder' })
    laysNothing({})
    laysNothing({ from: 'p_2' })
  })
})

describe('whether a shape is that already', () => {
  it('is so for the ready-made shape it was made as, and for its outline where it was made as none', () => {
    const queue = made('queue')
    const box = createNode({ kind: 'box', layerId: 'layer' })
    expect([isAlready(queue, { concept: 'queue' }), isAlready(queue, { concept: 'database' }), isAlready(box, { kind: 'box' }), isAlready(box, { kind: 'cylinder' })]).toEqual([true, false, true, false])
  })

  it('is not so for the outline that a ready-made shape is drawn as: it would become the plain outline', () => {
    const queue = made('queue')
    expect(isAlready(queue, { kind: queue.kind })).toBe(false)
  })
})
