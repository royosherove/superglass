import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { scaledFontSize, SHAPE_TEXT_SIZE, TEXT_SIZE_BOUNDS } from '../model/textSize'
import type { ArchDocument } from '../model/types'
import { documentAnswered } from '../model/validate'
import { describeChanges } from './diff'
import { OpError } from './fields'
import { applyOps } from './ops'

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

describe('the drawing as a door answers it', () => {
  it('shows the size of a connector and of the drawing where they are said, and no such property where they are not', () => {
    const plain = documentAnswered(drawing())
    expect(['fontSize' in plain.edges.ab.style, 'connectorFontSize' in plain.settings]).toEqual([false, false])
    const said = documentAnswered(after({ op: 'updateConnector', connector: 'ab', style: { fontSize: 26 } }, { op: 'setSettings', connectorFontSize: 20 }))
    expect([said.edges.ab.style.fontSize, 'fontSize' in said.edges.bc.style, said.settings.connectorFontSize]).toEqual([26, false, 20])
  })
})

describe('the sources of the operations', () => {
  it('name the bounds of a text size through their one place: of a shape, of a connector and of the drawing', () => {
    const ops = readFileSync(fileURLToPath(new URL('./ops.ts', import.meta.url)), 'utf8')
    expect(ops.match(/ontSize', TEXT_SIZE_BOUNDS\.least, TEXT_SIZE_BOUNDS\.most\)/g)).toHaveLength(3)
    expect(ops).not.toMatch(/ontSize', \d/)
  })
})
