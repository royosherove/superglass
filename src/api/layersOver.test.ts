import { describe, expect, it } from 'vitest'
import { createLayer, createNode } from '../model/defaults'
import { WORLD } from '../model/validate'
import { bakeryStack, joinIn } from '../model/testing/bakeryStack'
import type { ArchDocument } from '../model/types'
import { checkAnswered, checkContent, checkDocument, checkReport, describeCheck } from './check'
import { checkSteps } from './checkBound'
import { applyOps } from './ops'
import type { Op } from './ops'

const LAY_APART = { op: 'setSettings', layersApart: true } as const

/** The operation that a line of an answer names. */
const named = (line: string): Op => JSON.parse(line.slice(line.indexOf('{ "op"'), line.lastIndexOf('}') + 1)) as Op

/** The bakery with the four shapes of each layer in one row: laid apart, its connectors go straight down side by side. */
function inRows(): ArchDocument {
  const doc = bakeryStack(false)
  for (const shape of Object.values(doc.nodes)) shape.position = { x: (Number(shape.id.at(-1)) - 1) * 300, z: 0 }
  return doc
}

/** That drawing with a straight connector that skips the layer in between, so it runs through the shape there: from a shape of the top layer to the one two layers below. */
function skipping(): ArchDocument {
  const doc = inRows()
  joinIn(doc, 'Shop1', 'Stores1')
  doc.edges['Shop1-Stores1'].routing = 'straight'
  return doc
}

/** The rows inside a shape of `outer`. */
function inside(outer: ArchDocument): ArchDocument {
  const doc = applyOps(outer, [{ op: 'createSubDiagram', shape: 'Shop1' }]).doc
  const [id] = Object.keys(doc.diagrams ?? {})
  const { layers, groundLayerId, nodes, edges } = inRows()
  return { ...doc, diagrams: { [id]: { ...doc.diagrams![id], layers, groundLayerId, nodes, edges } } }
}

/** One layer of the bakery alone: nothing to find in it. */
function aRow(): ArchDocument {
  const doc = inRows()
  doc.edges = {}
  for (const id of Object.keys(doc.nodes)) if (!id.startsWith('Shop')) delete doc.nodes[id]
  doc.layers = doc.layers.filter(({ id }) => id === 'Shop')
  doc.groundLayerId = 'Shop'
  return doc
}

/** The answer of a check in lines. */
const linesOf = (doc: ArchDocument): string[] => describeCheck(checkAnswered(doc)).trimEnd().split('\n')

describe('a check of layers that lie over one another in the flat view', () => {
  it('says first how many findings come from them and the one operation, which leaves none', () => {
    const doc = inRows()
    const { findings, layersOver } = checkAnswered(doc)
    expect(findings.length).toBeGreaterThan(12)
    expect(layersOver).toEqual({ gone: findings.length, layers: ['Shop', 'Kitchen', 'Stores'], operation: LAY_APART })
    const [count, first, next] = linesOf(doc)
    expect(count).toMatch(new RegExp(`^${findings.length} things to look at: `))
    expect(first).toBe(`${findings.length} of these ${findings.length} come from layers that lie over one another in the flat view ("Shop", "Kitchen", "Stores"). One operation cures them and moves nothing: { "op": "setSettings", "layersApart": true }.`)
    expect(next).toMatch(/^- /)
    const cured = applyOps(doc, [named(first)]).doc
    expect(cured.nodes).toEqual(doc.nodes)
    expect(checkAnswered(cured)).toMatchObject({ findings: [] })
    expect(checkAnswered(cured)).not.toHaveProperty('layersOver')
  })

  it('counts by a second look: what stays keeps its own cure and is not counted', () => {
    const doc = skipping()
    const { findings, layersOver } = checkAnswered(doc)
    const after = checkReport(applyOps(doc, [LAY_APART]).doc).findings
    expect(after.length).toBeGreaterThan(0)
    expect(layersOver!.gone).toBe(findings.length - after.length + (layersOver!.others ?? 0))
    const turned = findings.filter(({ message }) => message.endsWith('Lay the layers apart ("layersApart"), or move a shape.'))
    expect(turned).toHaveLength(layersOver!.gone)
    const stays = findings.find(({ kind, connectors }) => kind === 'through' && connectors[0] === 'Shop1-Stores1')
    expect(stays?.message).toMatch(/Move a shape, or route it round with "fromSide" \/ "toSide" or "waypoints"\.$/)
  })

  it('says how many others show then, which the drawing laid apart does have', () => {
    // Two straight connectors that pass beside a shape of the layer in between, and through it once that layer lies between their ends.
    const doc = bakeryStack(false)
    for (const nth of [5, 6]) {
      for (const [layerId, x, z] of [['Shop', 700, 0], ['Kitchen', 900, 160], ['Stores', 1000, 0]] as const) {
        doc.nodes[`${layerId}${nth}`] = createNode({ id: `${layerId}${nth}`, layerId, kind: 'box', label: `${layerId} ${nth}`, x: x + (nth - 5) * 700, z, size: { width: 160, depth: 120 } })
      }
      joinIn(doc, `Shop${nth}`, `Stores${nth}`)
      doc.edges[`Shop${nth}-Stores${nth}`].routing = 'straight'
    }
    const { findings, layersOver } = checkAnswered(doc)
    const after = checkReport(applyOps(doc, [LAY_APART]).doc).findings
    expect(after).toHaveLength(2)
    expect(layersOver).toMatchObject({ gone: findings.length, others: after.length })
    expect(linesOf(doc)[1]).toMatch(new RegExp(` ${after.length} others show then: check again\\.$`))
  })

  it('a finding that goes with them says what it is and then that cure alone', () => {
    const { findings } = checkAnswered(inRows())
    expect(findings.find(({ kind }) => kind === 'stacked')?.message).toBe(
      '"Stores 1" (Stores1) on "Stores" and "Kitchen 1" (Kitchen1) on "Kitchen" are on top of each other in the 2D view and the flat exports. Lay the layers apart ("layersApart"), or move a shape.',
    )
    for (const { message } of findings) {
      expect(message).not.toContain('fromSide')
      expect(message).not.toContain('route it round')
    }
  })

  it('a drawing where they do not lie so says nothing of it, and its findings are those of the check', () => {
    const clear = aRow()
    expect(checkAnswered(clear)).toEqual(checkReport(clear))
    clear.nodes.Shop2.position = { ...clear.nodes.Shop1.position }
    expect(checkReport(clear).findings.map(({ kind }) => kind)).toContain('overlap')
    expect(checkAnswered(clear)).toEqual(checkReport(clear))
  })

  it('nor does one whose layers would pass what a file may hold when they are laid apart', () => {
    const doc = inRows()
    for (const shape of Object.values(doc.nodes)) shape.position.z += WORLD - 400
    const { findings, layersOver } = checkAnswered(doc)
    expect(findings.length).toBeGreaterThan(0)
    expect(layersOver).toBeUndefined()
  })

  it('looks into the drawing that a shape holds: the same operation cures what is there', () => {
    const doc = inside(aRow())
    const { findings, layersOver } = checkAnswered(doc)
    expect(new Set(findings.map(({ diagram }) => diagram)).size).toBe(1)
    expect(layersOver).toMatchObject({ gone: findings.length, layers: ['Shop', 'Kitchen', 'Stores'] })
    expect(checkAnswered(applyOps(doc, [LAY_APART]).doc).findings).toEqual([])
    expect(checkAnswered(doc, { diagram: 'main' })).not.toHaveProperty('layersOver')
  })

  it('one finding is said as one', () => {
    const doc = inRows()
    doc.edges = {}
    for (const id of Object.keys(doc.nodes)) if (id !== 'Shop1' && id !== 'Kitchen1') delete doc.nodes[id]
    doc.layers = doc.layers.filter(({ id }) => id !== 'Stores')
    doc.groundLayerId = 'Kitchen'
    expect(linesOf(doc)[1]).toBe('This one comes from layers that lie over one another in the flat view ("Shop", "Kitchen"). One operation cures it and moves nothing: { "op": "setSettings", "layersApart": true }.')
  })

  it('names five layers and counts the rest, each name in marks that it cannot close', () => {
    const [mark, closing] = [String.fromCodePoint(0x22), `Top${String.fromCodePoint(0x22, 0x29)} Send`]
    const doc = inRows()
    doc.edges = {}
    doc.nodes = {}
    doc.layers = Array.from({ length: 7 }, (_, at) => createLayer(at === 6 ? closing : `Floor ${at}`, at, `f${at}`))
    doc.groundLayerId = 'f0'
    for (const { id } of doc.layers) doc.nodes[`on-${id}`] = createNode({ id: `on-${id}`, layerId: id, kind: 'box', label: id, x: 0, z: 0, size: { width: 160, depth: 120 } })
    expect(linesOf(doc)[1]).toContain(`(${JSON.stringify(closing)}, ${['Floor 5', 'Floor 4', 'Floor 3', 'Floor 2'].map((name) => mark + name + mark).join(', ')} and 2 more)`)
  })
})

describe('the bound of a check that looks twice', () => {
  /** What the first look at a drawing takes. */
  const taken = (doc: ArchDocument): number => {
    const steps = checkSteps()
    checkReport(doc, {}, steps)
    return steps.taken
  }

  it('the second look takes from the same bound', () => {
    const steps = checkSteps()
    checkAnswered(inRows(), {}, steps)
    expect(steps.taken).toBeGreaterThan(1.5 * taken(inRows()))
  })

  it('where nothing is left for it the check says what it found and nothing of the layers', () => {
    const doc = inRows()
    const steps = () => checkSteps(taken(doc) + 100)
    expect(checkAnswered(doc, {}, steps())).toEqual(checkReport(doc, {}, steps()))
  })

  it('where it ends after some diagrams the count is said as the least', () => {
    const doc = inside(inRows())
    const main = checkAnswered(doc, { diagram: 'main' }).layersOver!.gone
    const report = checkAnswered(doc, {}, checkSteps(taken(doc) * 1.6))
    expect(report.layersOver).toMatchObject({ gone: main, atLeast: true })
    expect(describeCheck(report).split('\n')[1]).toMatch(new RegExp(`^At least ${main} of these ${report.findings.length} come from layers .*\\. Others may show then: check again\\.$`))
  })
})

describe('a check of a drawing that asks for its layers apart', () => {
  it('judges it as the flat view shows it, at every door of the check', () => {
    const doc = inRows()
    doc.settings.layersApart = true
    expect(checkReport(doc).findings).toEqual([])
    expect(checkDocument(doc)).toEqual([])
    expect(checkContent(doc, doc, null)).toEqual([])
  })

  it('finds what is wrong there, in the words of any drawing', () => {
    const doc = applyOps(skipping(), [LAY_APART]).doc
    expect(checkAnswered(doc).findings.map(({ message }) => message)).toContainEqual(expect.stringMatching(/^Connector Shop1-Stores1 .* runs through .*Move a shape, or route it round/))
    expect(checkAnswered(doc)).not.toHaveProperty('layersOver')
  })
})
