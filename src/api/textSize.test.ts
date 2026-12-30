import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { scaledFontSize, SHAPE_TEXT_SIZE, TEXT_SIZE_BOUNDS, TEXT_SIZE_FIELD } from '../model/textSize'
import type { ArchDocument } from '../model/types'
import { documentAnswered, LIMITS } from '../model/validate'
import { useDoc } from '../store/docStore'
import { describeChanges } from './diff'
import { OpError } from './fields'
import { applyOps } from './ops'
import { describeDocument } from './outline'

const { least, most } = TEXT_SIZE_BOUNDS

/** Three shapes in a row and the connectors `ab` and `bc` between them. */
function drawing(): ArchDocument {
  const doc = createDocument('Drawing')
  const layerId = doc.layers[0].id
  for (const [id, x] of [['a', 0], ['b', 400], ['c', 800]] as const) doc.nodes[id] = createNode({ id, kind: 'box', x, z: 0, layerId })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label: 'asks' })
  doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c', label: 'answers' })
  return doc
}

const after = (...ops: unknown[]): ArchDocument => applyOps(drawing(), ops).doc

function refusal(op: unknown): string {
  try {
    applyOps(drawing(), [op])
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  return ''
}

describe('addShape on a drawing that says a size for the text on its shapes', () => {
  const at20 = (): ArchDocument => ({ ...drawing(), settings: { ...drawing().settings, shapeFontSize: 20 } })
  /** The size of the text on a shape that one operation adds. */
  const added = (doc: ArchDocument, shape: object): number => applyOps(doc, [{ op: 'addShape', id: 'new', ...shape }]).doc.nodes.new.style.fontSize

  it('makes the shape at the usual size of its kind in the share of the drawing', () => {
    for (const kind of ['box', 'person', 'text']) expect(added(at20(), { kind }), kind).toBe(scaledFontSize(added(drawing(), { kind }), SHAPE_TEXT_SIZE, 20))
    expect(added(at20(), { kind: 'box' })).toBe(20)
  })

  it('a size that the operation says stays as said', () => {
    expect(added(at20(), { kind: 'box', style: { fontSize: 32 } })).toBe(32)
  })
})

describe('style.fontSize of a connector: the size of its text', () => {
  it('connect makes a connector that says its own size, and one that says none where none is given or null is', () => {
    expect(after({ op: 'connect', from: 'a', to: 'c', id: 'ac', style: { fontSize: 26 } }).edges.ac.style.fontSize).toBe(26)
    expect('fontSize' in after({ op: 'connect', from: 'a', to: 'c', id: 'ac' }).edges.ac.style).toBe(false)
    expect('fontSize' in after({ op: 'connect', from: 'a', to: 'c', id: 'ac', style: { fontSize: null } }).edges.ac.style).toBe(false)
  })

  it('updateConnector writes a size at either bound and between, and leaves the other connector as it is', () => {
    for (const size of [least, 26, most]) {
      const doc = after({ op: 'updateConnector', connector: 'ab', style: { fontSize: size } })
      expect([doc.edges.ab.style.fontSize, 'fontSize' in doc.edges.bc.style]).toEqual([size, false])
    }
  })

  it('null gives the connector back the size of its drawing: no property is left in its style', () => {
    const doc = after({ op: 'updateConnector', connector: 'ab', style: { fontSize: 26 } }, { op: 'updateConnector', connector: 'ab', style: { fontSize: null } })
    expect('fontSize' in doc.edges.ab.style).toBe(false)
  })

  it('updateWhere writes it on every connector that matches, and takes it away from every one', () => {
    const set = after({ op: 'updateWhere', connectors: {}, set: { style: { fontSize: 20 } } })
    expect([set.edges.ab.style.fontSize, set.edges.bc.style.fontSize]).toEqual([20, 20])
    const back = applyOps(set, [{ op: 'updateWhere', connectors: {}, set: { style: { fontSize: null } } }]).doc
    expect(['fontSize' in back.edges.ab.style, 'fontSize' in back.edges.bc.style]).toEqual([false, false])
  })

  it.each([
    [0, `must be between ${least} and ${most}, not 0.`],
    [most + 1, `must be between ${least} and ${most}, not ${most + 1}.`],
    ['26', 'must be a number, not "26".'],
    [true, 'must be a number, not true.'],
  ])('%s is refused in words that say what can be written', (wrong, why) => {
    expect(refusal({ op: 'updateConnector', connector: 'ab', style: { fontSize: wrong } })).toBe(`ops[0] (updateConnector): "style.fontSize" ${why}`)
  })

  it('a change of it is said as the text size of the connector', () => {
    const before = drawing()
    expect(describeChanges(before, applyOps(before, [{ op: 'updateConnector', connector: 'ab', style: { fontSize: 26 } }]).doc).join('\n')).toContain('changed the text size of connector ab to 26')
  })
})

describe('setSettings "layerFontSize": the size of the names of the layers in 3D', () => {
  it('a size at either bound and between is written into the drawing, null takes it out, and another setting leaves it', () => {
    for (const size of [least, 32, most]) expect(after({ op: 'setSettings', layerFontSize: size }).settings.layerFontSize).toBe(size)
    expect('layerFontSize' in after({ op: 'setSettings', layerFontSize: 32 }, { op: 'setSettings', layerFontSize: null }).settings).toBe(false)
    expect(after({ op: 'setSettings', layerFontSize: 32 }, { op: 'setSettings', background: 'paper' }).settings.layerFontSize).toBe(32)
  })

  it.each([
    [0, `must be between ${least} and ${most}, not 0.`],
    [most + 1, `must be between ${least} and ${most}, not ${most + 1}.`],
    ['large', 'must be a number, not "large".'],
  ])('%s is refused in words that say what can be written', (wrong, why) => {
    expect(refusal({ op: 'setSettings', layerFontSize: wrong })).toBe(`ops[0] (setSettings): "layerFontSize" ${why}`)
  })

  it('a change of it is said, and so is its going', () => {
    const before = drawing()
    const set = applyOps(before, [{ op: 'setSettings', layerFontSize: 32 }]).doc
    expect(describeChanges(before, set)).toContain('the text size on layer names is now 32')
    expect(describeChanges(set, applyOps(set, [{ op: 'setSettings', layerFontSize: null }]).doc)).toContain('the names of the layers are at their usual size again')
  })
})

describe('setSettings "connectorFontSize": the size of the text on every connector that says none of its own', () => {
  it('a size at either bound and between is written into the drawing, and no connector gains a size of its own', () => {
    for (const size of [least, 20, most]) {
      const doc = after({ op: 'setSettings', connectorFontSize: size })
      expect([doc.settings.connectorFontSize, 'fontSize' in doc.edges.ab.style]).toEqual([size, false])
    }
  })

  it('null says nothing again: the property goes, and a connector with its own size keeps it', () => {
    const doc = after({ op: 'updateConnector', connector: 'ab', style: { fontSize: 26 } }, { op: 'setSettings', connectorFontSize: 20 }, { op: 'setSettings', connectorFontSize: null })
    expect(['connectorFontSize' in doc.settings, doc.edges.ab.style.fontSize]).toEqual([false, 26])
  })

  it('another setting leaves the size as it was', () => {
    expect(after({ op: 'setSettings', connectorFontSize: 20 }, { op: 'setSettings', background: 'paper' }).settings.connectorFontSize).toBe(20)
  })

  it.each([
    [0, `must be between ${least} and ${most}, not 0.`],
    [most + 1, `must be between ${least} and ${most}, not ${most + 1}.`],
    ['large', 'must be a number, not "large".'],
  ])('%s is refused in words that say what can be written', (wrong, why) => {
    expect(refusal({ op: 'setSettings', connectorFontSize: wrong })).toBe(`ops[0] (setSettings): "connectorFontSize" ${why}`)
  })

  it('a change of it is said, and so is its going', () => {
    const before = drawing()
    const set = applyOps(before, [{ op: 'setSettings', connectorFontSize: 20 }]).doc
    expect(describeChanges(before, set)).toContain('the text size on connectors is now 20')
    expect(describeChanges(set, applyOps(set, [{ op: 'setSettings', connectorFontSize: null }]).doc)).toContain('the text on connectors is at its usual size again')
  })
})

describe('setSettings "shapeFontSize": the size of the text on the shapes of the drawing', () => {
  const field = TEXT_SIZE_FIELD
  /** The size of the text on each shape of the open diagram and of the diagrams inside shapes, by the id of the shape. */
  const sizes = (doc: ArchDocument): Record<string, number> =>
    Object.fromEntries([doc.nodes, ...Object.values(doc.diagrams ?? {}).map((inside) => inside.nodes)].flatMap((nodes) => Object.values(nodes).map((node) => [node.id, node.style.fontSize])))
  /** The drawing with `count` shapes more in a diagram inside a shape, each made as `made` says. */
  function withInside(doc: ArchDocument, count: number, made: (at: number) => object = () => ({ kind: 'box' })): ArchDocument {
    const nodes = Object.fromEntries(Array.from({ length: count }, (_, at) => [`in${at}`, createNode({ id: `in${at}`, x: at, z: 0, layerId: doc.layers[0].id, ...made(at) })]))
    doc.nodes[Object.keys(doc.nodes)[0]].explodesTo = 'inner'
    return { ...doc, diagrams: { inner: { id: 'inner', name: 'Inside', layers: doc.layers, groundLayerId: doc.groundLayerId, edges: {}, views: [], nodes } } }
  }
  /** The drawing with a heading of twice the usual size and one shape in a diagram inside a shape. */
  function titled(): ArchDocument {
    const doc = withInside(drawing(), 1)
    doc.nodes.a.style.fontSize = SHAPE_TEXT_SIZE * 2
    return doc
  }
  /** The drawing at the number `stands`, with one text of the size `one`. */
  function standingAt(stands: number, one: number): ArchDocument {
    const doc = drawing()
    doc.settings.shapeFontSize = stands
    doc.nodes.a.style.fontSize = one
    return doc
  }
  const set = (doc: ArchDocument, shapeFontSize: unknown, more: object = {}): ArchDocument => applyOps(doc, [{ op: 'setSettings', shapeFontSize, ...more }]).doc
  const refused = (doc: ArchDocument, ...ops: unknown[]): string => {
    try {
      applyOps(doc, ops)
    } catch (error) {
      return (error as OpError).message
    }
    return ''
  }
  /** What the field in Settings leaves of the same drawing: the number, the size of every text, and the bound it answered. */
  function typedInSettings(doc: ArchDocument, ...numbers: number[]): unknown {
    useDoc.getState().setDocument(doc)
    const met = numbers.map((size) => useDoc.getState().setShapeTextSize(size))
    const left = useDoc.getState().doc
    return [left.settings.shapeFontSize, sizes(left), met.at(-1)]
  }
  const sent = (doc: ArchDocument, ...numbers: unknown[]): unknown => {
    const left = numbers.reduce<ArchDocument>((at, size) => set(at, size), doc)
    return [left.settings.shapeFontSize, sizes(left), null]
  }

  it('a number at either bound of the field and between resizes every text by the same share, in the diagrams inside shapes too', () => {
    for (const size of [field.least, 20, field.most]) {
      const doc = set(titled(), size)
      expect([doc.settings.shapeFontSize, sizes(doc)]).toEqual([size, { a: scaledFontSize(SHAPE_TEXT_SIZE * 2, SHAPE_TEXT_SIZE, size), b: size, c: size, in0: size }])
    }
  })

  it('does what the field in Settings does with the same drawing and the same number: set, set again to the usual size, and null', () => {
    expect(sent(titled(), 20)).toEqual(typedInSettings(titled(), 20))
    expect(sent(titled(), 20, SHAPE_TEXT_SIZE)).toEqual(typedInSettings(titled(), 20, SHAPE_TEXT_SIZE))
    expect(sent(titled(), 20, null)).toEqual(typedInSettings(titled(), 20, SHAPE_TEXT_SIZE))
    expect('shapeFontSize' in set(set(titled(), 20), null).settings).toBe(false)
  })

  it('keeps a number at the decimals of the field, as a file keeps it', () => {
    expect([17.349, field.least - 0.04, field.most + 0.04].map((size) => set(drawing(), size).settings.shapeFontSize)).toEqual([17.3, field.least, field.most])
  })

  it('the number that the drawing says already, and null where it says none, change nothing', () => {
    const at20 = set(titled(), 20)
    expect(set(at20, 20)).toEqual(at20)
    const plain = applyOps(titled(), []).doc
    expect(set(plain, null)).toEqual(plain)
  })

  it.each([
    [field.least - 1, `must be between ${field.least} and ${field.most}, not ${field.least - 1}.`],
    [field.most + 1, `must be between ${field.least} and ${field.most}, not ${field.most + 1}.`],
    [field.least - 0.06, `must be between ${field.least} and ${field.most}, not ${field.least - 0.06}.`],
    [0, `must be between ${field.least} and ${field.most}, not 0.`],
    [-20, `must be between ${field.least} and ${field.most}, not -20.`],
    ['large', 'must be a number, not "large".'],
    ['20', 'must be a number, not "20".'],
    [true, 'must be a number, not true.'],
    [[20], 'must be a number, not a list.'],
    [{ size: 20 }, 'must be a number, not an object.'],
  ])('%j is refused in words that say what can be sent', (wrong, why) => {
    expect(refused(drawing(), { op: 'setSettings', shapeFontSize: wrong })).toBe(`ops[0] (setSettings): "shapeFontSize" ${why}`)
  })

  it('a long text with a line break, a mark that turns the direction of a text and the mark that starts an order to a terminal is refused in a short sentence that holds none of them', () => {
    const marks = [10, 0x202e, 0x1b].map((point) => String.fromCodePoint(point))
    const why = refused(drawing(), { op: 'setSettings', shapeFontSize: `${marks.join('')}${'x'.repeat(10_000)}` })
    expect(why.startsWith('ops[0] (setSettings): "shapeFontSize" must be a number, not "')).toBe(true)
    expect(marks.filter((mark) => why.includes(mark))).toEqual([])
    expect(why.length).toBeLessThanOrEqual(200)
  })

  it('a number that would bring a text to the most or the least a size may be is refused in one sentence, and nothing of the batch is written', () => {
    const tall = standingAt(SHAPE_TEXT_SIZE, 100)
    const kept = structuredClone(tall)
    expect(refused(tall, { op: 'addShape', kind: 'box', id: 'new' }, { op: 'setSettings', shapeFontSize: field.most })).toBe(
      `ops[1] (setSettings): "shapeFontSize" ${field.most} would make some text on a shape too large to keep its proportions. Nothing was changed. Send a number smaller than ${field.most}.`,
    )
    expect(tall).toEqual(kept)
    expect(typedInSettings(structuredClone(tall), field.most)).toEqual([tall.settings.shapeFontSize, sizes(tall), 'most'])
    const small = standingAt(60, 3)
    expect(refused(small, { op: 'setSettings', shapeFontSize: 20 })).toBe(
      'ops[0] (setSettings): "shapeFontSize" 20 would make some text on a shape too small to keep its proportions. Nothing was changed. Send a number larger than 20.',
    )
    expect(refused(small, { op: 'setSettings', shapeFontSize: null })).toBe(
      `ops[0] (setSettings): "shapeFontSize" null goes back to ${SHAPE_TEXT_SIZE}, which would make some text on a shape too small to keep its proportions. Nothing was changed. Send a number larger than ${SHAPE_TEXT_SIZE}.`,
    )
  })

  it('a batch that sets a size and then a size that meets a bound is refused in a sentence that names only the size it met', () => {
    const tall = standingAt(SHAPE_TEXT_SIZE, 100)
    const kept = structuredClone(tall)
    const why = refused(tall, { op: 'setSettings', shapeFontSize: 30 }, { op: 'setSettings', shapeFontSize: field.most })
    expect(why).toContain(`too large to keep its proportions. Nothing was changed. Send a number smaller than ${field.most}.`)
    expect([why.includes('30'), why.includes('stays at')]).toEqual([false, false])
    expect(tall).toEqual(kept)
  })

  it('stands beside the other settings of one operation: each is kept', () => {
    const { settings } = set(drawing(), 20, { connectorFontSize: 18, dimLevel: 0.5, sim: { speed: 2 } })
    expect([settings.shapeFontSize, settings.connectorFontSize, settings.dimLevel, settings.sim.speed]).toEqual([20, 18, 0.5, 2])
  })

  it('a shape that the same batch adds after it comes at the new size, and one that says its own size keeps it', () => {
    const doc = after({ op: 'setSettings', shapeFontSize: 20 }, { op: 'addShape', kind: 'box', id: 'new' }, { op: 'addShape', kind: 'box', id: 'own', style: { fontSize: 32 } })
    expect([doc.nodes.new.style.fontSize, doc.nodes.own.style.fontSize]).toEqual([20, 32])
  })

  it('with the shape theme and the look in one operation the sizes are those of the theme switched and then the number set, and the outline says the number once', () => {
    const base = applyOps(drawing(), [{ op: 'addShape', concept: 'service', label: 'Orders', id: 'orders' }]).doc
    const inOne = set(base, 20, { shapeTheme: 'classic', palette: 'dark' })
    expect(sizes(inOne)).toEqual(sizes(applyOps(base, [{ op: 'setSettings', shapeTheme: 'classic' }, { op: 'setSettings', shapeFontSize: 20 }]).doc))
    const [settings, ...rest] = describeDocument(inOne).split('\n').reduce<string[]>((parts, line) => (line.startsWith('Settings:') ? [line, ...parts] : [...parts, line]), [])
    expect(settings).toContain('text size on shapes 20')
    expect(rest.filter((line) => line.includes('text size'))).toEqual([])
  })

  it('the list of changes says the number once and no line a shape, and still says a shape that was resized by hand', () => {
    const base = applyOps(titled(), [{ op: 'addShape', concept: 'service', label: 'Orders', id: 'orders' }]).doc
    const at20 = set(base, 20)
    expect(describeChanges(base, at20)).toEqual(['the text size on shapes is now 20'])
    const byHand = describeChanges(base, applyOps(at20, [{ op: 'updateShape', shape: 'b', style: { fontSize: 40 } }]).doc)
    expect([byHand.length, byHand[0], byHand[1].includes('b')]).toEqual([2, 'the text size on shapes is now 20', true])
    expect(describeChanges(base, set(base, 20, { shapeTheme: 'classic' }))).toEqual(['shape theme is now classic', 'the text size on shapes is now 20'])
    expect(describeChanges(at20, set(at20, null))).toEqual(['the text on shapes is at its usual size again'])
  })

  it('the most shapes a file may hold, a part of them in diagrams inside shapes: one operation resizes each, answers once without a warning, and the list of changes is one line', () => {
    const half = LIMITS.nodes / 2
    const doc = drawing()
    doc.nodes = Object.fromEntries(Array.from({ length: half }, (_, at) => [`n${at}`, createNode({ id: `n${at}`, kind: at % 2 ? 'box' : 'art', x: at, z: 0, layerId: doc.layers[0].id })]))
    doc.edges = {}
    const most = applyOps(withInside(doc, half, (at) => ({ kind: at % 2 ? 'box' : 'art' })), []).doc
    const { doc: resized, results, warnings } = applyOps(most, [{ op: 'setSettings', shapeFontSize: 20 }])
    const was = sizes(most)
    const resizedBy = Object.entries(sizes(resized)).filter(([id, size]) => size === scaledFontSize(was[id], SHAPE_TEXT_SIZE, 20) && size !== was[id])
    expect([resizedBy.length, results, warnings]).toEqual([LIMITS.nodes, [{ op: 'setSettings' }], []])
    expect(describeChanges(most, resized)).toEqual(['the text size on shapes is now 20'])
  })
})

describe('the drawing as a door answers it', () => {
  it('shows the size of a connector and of the drawing where they are said, and no such property where they are not', () => {
    const plain = documentAnswered(drawing())
    expect(['fontSize' in plain.edges.ab.style, 'connectorFontSize' in plain.settings]).toEqual([false, false])
    const said = documentAnswered(after({ op: 'updateConnector', connector: 'ab', style: { fontSize: 26 } }, { op: 'setSettings', connectorFontSize: 20 }))
    expect([said.edges.ab.style.fontSize, 'fontSize' in said.edges.bc.style, said.settings.connectorFontSize]).toEqual([26, false, 20])
  })
})

describe('the sources of the operations', () => {
  it('name the bounds of a text size through their one place: of a shape, of a connector, and of the connectors and the layer names of the drawing', () => {
    const ops = readFileSync(fileURLToPath(new URL('./ops.ts', import.meta.url)), 'utf8')
    expect(ops.match(/ontSize', TEXT_SIZE_BOUNDS\.least, TEXT_SIZE_BOUNDS\.most\)/g)).toHaveLength(4)
    expect(ops).not.toMatch(/ontSize', \d/)
  })
})
