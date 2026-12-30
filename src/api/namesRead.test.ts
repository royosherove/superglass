import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { checkContent, checkDocument, checkReport, describeCheck } from './check'
import { checkSteps } from './checkBound'
import { checkAnswer } from './checkCures'
import { applyOps } from './ops'

/**
 * The names of a bakery that cannot be read in the colour that somebody gave them: what the check says of each, the
 * operation that cures it, and what is not judged. The canvas of a new drawing is light.
 */

const bakery = (...ops: unknown[]): ArchDocument => applyOps(createDocument('Bakery'), [{ op: 'setSettings', background: '#ffffff' }, ...ops]).doc
const shape = (label: string, x: number, style: Record<string, unknown>, more: Record<string, unknown> = {}): unknown => ({ op: 'addShape', kind: 'roundedBox', label, position: { x, z: 0 }, style, ...more })
const unread = (doc: ArchDocument): string[] => checkDocument(doc).flatMap(({ kind, message }) => (kind === 'name-unread' ? [message] : []))
const operationIn = (message: string): unknown => JSON.parse(message.slice(message.indexOf('{ "op"'), message.lastIndexOf(' } }') + 4))

describe('a name on the face of its shape', () => {
  it('is found where its colour cannot be told from the fill, with the operation that cures it', () => {
    const doc = bakery(shape('Oven', 0, { fill: '#ffffff', textColor: '#ffffff' }), shape('Pantry', 400, { fill: '#0c2340', textColor: '#16181d' }), shape('Counter', 800, { fill: '#0c2340', textColor: '#ffffff' }))
    const [oven, pantry] = Object.values(doc.nodes)
    const findings = checkDocument(doc)
    expect(findings).toEqual([
      { kind: 'name-unread', message: `The name of "Oven" (${oven.id}) cannot be read: #ffffff on #ffffff (contrast 1.0; 3 is the least). Let the app choose: { "op": "updateShape", "shape": "${oven.id}", "style": { "textColor": "auto" } }.`, shapes: [oven.id], connectors: [] },
      { kind: 'name-unread', message: expect.stringContaining(`"Pantry" (${pantry.id}) cannot be read: #16181d on #0c2340 (contrast 1.`), shapes: [pantry.id], connectors: [] },
    ])
    expect(unread(applyOps(doc, findings.map(({ message }) => operationIn(message))).doc)).toEqual([])
  })

  it('is let stand in the automatic colour, and where it does as well as that', () => {
    expect(unread(bakery(shape('Oven', 0, { fill: '#ffffff' }), shape('Pantry', 400, { fill: '#ff6b63' }), shape('Counter', 800, { fill: '#ff6b63', textColor: '#ffffff' })))).toEqual([])
  })

  it('is judged on a gradient by both ends and the middle', () => {
    const over = (fillFrom: string, fillTo: string): string[] => unread(bakery(shape('Oven', 0, { fillFrom, fillTo, textColor: '#ffffff' })))
    expect(over('#ffffff', '#f4f4f4')).toHaveLength(1)
    expect(over('#ffffff', '#101820')).toEqual([])
  })

  it('is not judged on a see-through fill', () => {
    expect(unread(bakery(shape('Oven', 0, { fill: '#ffffff', textColor: '#ffffff', opacity: 0.4 })))).toEqual([])
  })
})

describe('a name beside its shape', () => {
  const tile = (textColor: string, more: Record<string, unknown> = {}): unknown => ({ op: 'addShape', concept: 'database', label: 'Recipes', position: { x: 0, z: 0 }, style: { fill: '#0c2340', textColor }, ...more })
  const inTiles = (...ops: unknown[]): ArchDocument => bakery({ op: 'setSettings', shapeTheme: 'tiles' }, ...ops)

  it('is read against the canvas, and the sentence says where it stands and which colour is the sign', () => {
    const doc = inTiles(tile('#ffffff'))
    const [{ id }] = Object.values(doc.nodes)
    expect(unread(doc)).toEqual([
      `The name of "Recipes" (${id}) cannot be read: #ffffff on #ffffff (contrast 1.0; 3 is the least). It stands beside its tile, not on it. Let the app choose: { "op": "updateShape", "shape": "${id}", "style": { "textColor": "auto" } }. The colour of the sign ON the tile is "markColor".`,
    ])
    expect(unread(inTiles(tile('#0c2340')))).toEqual([])
  })

  it('is read against the canvas of the diagram that it is in', () => {
    const start = inTiles({ op: 'addShape', id: 'shop', kind: 'roundedBox', label: 'Shop', position: { x: 0, z: 0 } })
    const { doc, results } = applyOps(start, [{ op: 'createSubDiagram', shape: 'shop', name: 'Inside' }])
    const diagram = (results[0] as { id: string }).id
    const inside = applyOps(doc, [tile('#ffffff', { diagram })]).doc
    expect(checkDocument(inside)).toMatchObject([{ kind: 'name-unread', diagram, message: expect.stringContaining(`"diagram": "${diagram}"`) }])
    expect(unread(applyOps(inside, [{ op: 'setSettings', diagram, background: '#0b0e14' }]).doc)).toEqual([])
  })

  it('is let stand where the floor of its zone bears it, and is not judged over another shape', () => {
    const zone = { op: 'addShape', kind: 'zone', label: 'Cellar', position: { x: 0, z: 0 }, size: { width: 600, depth: 500 }, style: { fill: '#0c2340', opacity: 1 } }
    expect(unread(inTiles(zone, tile('#ffffff')))).toEqual([])
    const words = { op: 'addShape', kind: 'text', label: 'Fresh at six', position: { x: 0, z: 0 }, style: { textColor: '#ffffff' } }
    expect(unread(bakery(words))).toHaveLength(1)
    expect(unread(bakery(shape('', 0, { fill: '#0c2340' }, { size: { width: 600, depth: 300 } }), words))).toEqual([])
  })

  it('is let stand under Dark, which gives back the colour of a name that it would hide', () => {
    expect(unread(applyOps(bakery(shape('Oven', 0, { textColor: '#16181d' })), [{ op: 'setSettings', palette: 'dark' }]).doc)).toEqual([])
  })
})

describe('the label of a connector', () => {
  const line = (style: Record<string, unknown>): ArchDocument => bakery(shape('Mill', 0, {}, { id: 'mill' }), shape('Shop', 600, {}, { id: 'shop' }), { op: 'connect', from: 'mill', to: 'shop', label: 'flour', style })

  it('is read against its plate, and goes back to the colour of the line', () => {
    const doc = line({ textColor: '#ffffff' })
    const [{ id }] = Object.values(doc.edges)
    expect(checkDocument(doc)).toEqual([{ kind: 'name-unread', message: `The label "flour" of connector ${id} cannot be read: #ffffff on #ffffff (contrast 1.0; 3 is the least). Let the app choose: { "op": "updateConnector", "connector": "${id}", "style": { "textColor": null } }.`, shapes: [], connectors: [id] }])
    expect(unread(line({ textColor: '#ffffff', textBackground: '#0c2340' }))).toEqual([])
    expect(unread(line({ color: '#ffffff' }))).toEqual([])
  })

  it('is given an ink that reads where the line is as hard to see', () => {
    const doc = line({ textColor: '#ffffff', color: '#fafafa' })
    const [message] = unread(doc)
    expect(message).toContain('Give it an ink that reads there: ')
    const cured = applyOps(doc, [operationIn(message)]).doc
    expect(unread(cured)).toEqual([])
    expect(Object.values(cured.edges)[0].style.textColor).toBe('#16181d')
  })
})

describe('the check with such a name', () => {
  const doc = bakery(shape('Oven', 0, { fill: '#ffffff', textColor: '#ffffff' }), shape('Mill', 400, {}, { id: 'mill' }), shape('Shop', 900, {}, { id: 'shop' }), { op: 'connect', from: 'mill', to: 'shop', label: 'flour', style: { textColor: '#ffffff' } })

  it('counts it, and gives its cure as one that whoever draws decides', () => {
    expect(describeCheck(checkReport(doc))).toMatch(/^2 things to look at: 2 names cannot be read\./)
    const { findings, fixable, operations } = checkAnswer(doc)
    expect({ fixable, operations }).toEqual({ fixable: 0, operations: [] })
    for (const { message, cures, why } of findings) {
      expect(why).toBe('colour')
      expect(cures).toEqual([{ say: 'The app chooses the colour of the name.', sure: false, operations: [operationIn(message)] }])
    }
    expect(findings).toHaveLength(2)
  })

  it('is left by "fix", which says why, and by "layout", which does not count it', () => {
    const fixed = applyOps(doc, [{ op: 'fix' }])
    expect(fixed.doc.nodes).toEqual(doc.nodes)
    expect(fixed.warnings).toEqual(['ops[0] (fix): 2 stay: a colour is yours to choose (2 names cannot be read). The check gives the operation for each.'])
    expect(() => applyOps(doc, [{ op: 'fix', kinds: ['name-unread'] }])).toThrow('"name-unread" is not fixed by this operation: a colour is yours to choose.')
    expect(checkContent(doc, doc, null)).toEqual([])
    expect(applyOps(doc, [{ op: 'layout', force: true }]).warnings.join(' ')).not.toContain('cannot be read')
  })

  it('writes a hostile name out as the other findings do', () => {
    const mark = String.fromCodePoint(0x202e)
    expect(unread(bakery(shape(`Oven${mark}nevO`, 0, { fill: '#ffffff', textColor: '#ffffff' })))[0]).not.toContain(mark)
  })

  it('counts the walks for each such name, so that a large drawing ends at the bound of the check', () => {
    const texts = (count: number): ArchDocument => {
      const one = bakery({ op: 'addShape', kind: 'text', label: 'Rye', position: { x: 0, z: 0 }, style: { textColor: '#ffffff' } })
      const [text] = Object.values(one.nodes)
      return { ...one, nodes: Object.fromEntries(Array.from({ length: count }, (_, at) => [`t${at}`, { ...text, id: `t${at}`, position: { x: at * 400, z: 0 } }])) }
    }
    const taken = (count: number): number => {
      const steps = checkSteps()
      checkReport(texts(count), {}, steps)
      return steps.taken
    }
    // Beside what a finding counts, each of them is held against all: past a straight line.
    expect(taken(400) - 2 * taken(200)).toBeGreaterThan(200 * 200)
    const few = checkSteps(3_000)
    expect(checkReport(texts(50), {}, few).findings[0].kind).toBe('too-large')
  })
})
