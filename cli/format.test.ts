import { describe, expect, it } from 'vitest'
import { applyOps, createFromOps, OP_NAMES } from '../src/api'
import type { Op, OpResult } from '../src/api'
import { yard } from '../src/api/testing/yard'
import { itByTheClock, quickestOf, steadyMs } from '../src/testing/time'
import { bytes, counts, plural, resultLine, sentence, sentenceInLines, table, wrapped } from './format'

describe('wording', () => {
  it('plural, sentence, bytes', () => {
    expect(plural(1, 'shape')).toBe('1 shape')
    expect(plural(0, 'shape')).toBe('0 shapes')
    expect(sentence('added shape n1')).toBe('Added shape n1')
    expect(bytes(512)).toBe('512 bytes')
    expect(bytes(60_700)).toBe('60.7 kB')
    expect(bytes(2_340_000)).toBe('2.3 MB')
  })

  it('table pads every column but the last', () => {
    expect(table(['ID', 'NAME'], [['checkout', 'Checkout'], ['a', 'A long name']])).toBe('ID        NAME\ncheckout  Checkout\na         A long name')
  })

  it('wrapped breaks a list into indented lines', () => {
    expect(wrapped(['alpha', 'beta', 'gamma', 'delta'], 2, 16)).toBe('  alpha, beta,\n  gamma, delta')
    expect(wrapped(['one'], 4, 10)).toBe('    one')
    expect(wrapped([], 4, 10)).toBe('')
  })

  it('breaks a sentence at its spaces into lines no wider than asked, with no sign added, and keeps what stands in braces on one line', () => {
    expect(sentenceInLines('The one operation that does it all: { "op": "addShape" }.', 24)).toBe('The one operation that\ndoes it all:\n{ "op": "addShape" }.')
    expect(sentenceInLines('short', 24)).toBe('short')
  })

  it('lets no control letter of a sentence through: each stands as a space between two words', () => {
    const [escape, bell, del, nextLine] = [27, 7, 127, 0x85].map((code) => String.fromCodePoint(code))
    const lines = sentenceInLines(`red${escape}[31m alert${bell}${del}now${nextLine}then { "op":${escape}"x" }`, 24)
    expect(lines).toBe('red [31m alert now then\n{ "op": "x" }')
    expect(lines.replaceAll('\n', '')).not.toMatch(/\p{Cc}/u)
  })

  it('breaks an opening brace that nothing closes like any word', () => {
    expect(sentenceInLines('{ one { two { three', 9)).toBe('{ one {\ntwo {\nthree')
    expect(sentenceInLines('{ '.repeat(20_000), 3).split('\n')).toHaveLength(10_000)
  })

  itByTheClock('takes no longer for opening braces that nothing closes than their count asks: eight times as many in under forty times the time', () => {
    const quickest = (braces: number): number => quickestOf(5, () => sentenceInLines('{ '.repeat(braces), 110), steadyMs)
    expect(quickest(32_000)).toBeLessThan(40 * Math.max(quickest(4_000), 0.05))
  })

  it('counts mentions sub-diagrams only when there are some', () => {
    const base = { name: 'x', shapeTheme: 'tiles', layers: 3, shapes: 8, connectors: 1, views: 0, subDiagrams: 0, totalShapes: 8, totalConnectors: 1 }
    expect(counts(base)).toBe('3 layers, 8 shapes, 1 connector')
    expect(counts({ ...base, subDiagrams: 1, totalShapes: 10 })).toBe('3 layers, 8 shapes, 1 connector, 1 sub-diagram, 2 shapes inside them')
  })
})

describe('resultLine', () => {
  it('shows what an update of several shapes says behind their count, as it does for one shape', () => {
    const say = '2 shapes wear the picture "Slate.png" (file "f1"), one tile 40 units wide.'
    expect(resultLine({ op: 'updateShape', ids: ['n1', 'n2'], say })).toBe(`updated 2 shapes; ${say.slice(0, -1)}`)
    expect(resultLine({ op: 'updateShape', id: 'n1', say })).toBe(`updated shape n1; ${say.slice(0, -1)}`)
    expect(resultLine({ op: 'updateShape', ids: ['n1', 'n2'] })).toBe('updated 2 shapes')
  })

  it('says the loops that went with removed shapes or with a removed layer, and a loop\'s operation by its sentence, or by its id where it brings none', () => {
    expect(resultLine({ op: 'removeShape', ids: ['n2'], removedConnectors: ['e2'], removedLoops: ['h1', 'h2'] })).toBe('removed n2 (and 1 connector: e2 and 2 loops: h1, h2)')
    expect(resultLine({ op: 'removeShape', ids: ['n2'], removedConnectors: [], removedLoops: ['h1'] })).toBe('removed n2 (and 1 loop: h1)')
    expect(resultLine({ op: 'removeLayer', id: 'l2', removedShapes: ['n2'], removedConnectors: [], removedLoops: ['h1'] })).toBe('removed layer l2 (with 1 shape, 0 connectors and 1 loop)')
    expect(resultLine({ op: 'addLoop', id: 'h1', say: 'Added a loop from "A" to "B" (h1).' })).toBe('Added a loop from "A" to "B" (h1)')
    expect(['addLoop', 'updateLoop', 'removeLoop'].map((op) => resultLine({ op, id: 'h1' } as OpResult))).toEqual(['added loop h1', 'updated loop h1', 'removed loop h1'])
  })

  it('a turn of notation is said in its own sentences, or by how many shapes turned where it brings none', () => {
    expect(resultLine({ op: 'setNotation', ids: ['n1'], say: 'Notation C4 model: 1 of 1 shape turned: 1 app.' })).toBe('Notation C4 model: 1 of 1 shape turned: 1 app')
    expect(resultLine({ op: 'setNotation', ids: ['n1', 'n2'] })).toBe('turned 2 shapes')
  })

  it('a move to a layer says its sentence after the ids, where the operation brought one', () => {
    expect(resultLine({ op: 'moveToLayer', ids: ['z1', 'n1'], id: 'l2', say: '1 shape came with zone "Dock" (z1).' })).toBe('moved z1, n1 to layer l2; 1 shape came with zone "Dock" (z1)')
    expect(resultLine({ op: 'moveToLayer', ids: ['n1'], id: 'l2' })).toBe('moved n1 to layer l2')
  })

  it('a layout counts the connectors that it bent beside those it chose sides for', () => {
    const arranged = { op: 'layout', ids: ['n1', 'n2'], layers: ['l1'], findings: 0, rerouted: ['e2'], bent: ['e5', 'e7'] } as const
    expect(resultLine({ ...arranged, ids: [...arranged.ids], layers: [...arranged.layers], rerouted: [...arranged.rerouted], bent: [...arranged.bent] })).toBe('arranged 1 layer (moved 2 shapes, chose sides for 1 connector, bent 2 connectors)')
  })

  it('a layout counts the connectors whose words it moved along the line', () => {
    expect(resultLine({ op: 'layout', ids: ['n1'], layers: ['l1'], findings: 0, labelsMoved: ['e2'] })).toBe('arranged 1 layer (moved 1 shape, moved the words of 1 connector along the line)')
  })

  it('a layout says the wider gaps that it took for the 3D view, as the operation writes them', () => {
    expect(resultLine({ op: 'layout', ids: ['n1'], layers: ['l1', 'l2'], findings: 0, spacing: { rank: 160, node: 100 } })).toBe('arranged 2 layers (moved 1 shape, left room for 3D: "spacing": { "rank": 160, "node": 100 })')
  })

  it('a layout counts the connectors that went back to automatic sides beside those it chose sides for', () => {
    const arranged: OpResult = { op: 'layout', ids: ['n1', 'n2', 'n3'], layers: ['l1', 'l2'], findings: 0, rerouted: ['e2'] }
    expect(resultLine({ ...arranged, sidesReset: ['e4', 'e7', 'e9'], sidesResetCount: 3 })).toBe('arranged 2 layers (moved 3 shapes, chose sides for 1 connector, 3 connectors back on automatic sides)')
    expect(resultLine({ ...arranged, rerouted: [], sidesReset: ['e4'], sidesResetCount: 1 })).toBe('arranged 2 layers (moved 3 shapes, 1 connector back on automatic sides)')
    expect(resultLine(arranged)).toBe('arranged 2 layers (moved 3 shapes, chose sides for 1 connector)')
  })

  it('a layout of named shapes says how many shapes were arranged, then what moved; shapes that were left have no moves to count', () => {
    const named: OpResult = { op: 'layout', ids: ['n1', 'n2', 'n3'], layers: ['l1'], findings: 0, rerouted: ['e2'], sidesReset: ['e4'], sidesResetCount: 1, say: 'Arranged 3 shapes.' }
    expect(resultLine(named)).toBe('arranged 3 shapes (moved 3 shapes, chose sides for 1 connector, 1 connector back on automatic sides)')
    expect(resultLine({ op: 'layout', ids: [], layers: ['l1'], findings: 0, rerouted: [], say: 'Arranged 3 shapes.' })).toBe('arranged 3 shapes (moved 0 shapes)')
    expect(resultLine({ op: 'layout', ids: [], layers: ['l1', 'l2'], findings: 2, rerouted: [], say: 'Left the 3 shapes where they are.' })).toBe('left the 3 shapes where they are')
  })

  it('the line of a layout reads the sentence that the operation says: three shapes arranged, two shapes with no room left', () => {
    const line = (ops: unknown[]): string => resultLine(applyOps(yard(), ops).results[0])
    expect(line([{ op: 'layout', shapes: ['a', 'b', 'c'] }])).toMatch(/^arranged 3 shapes \(moved 3 shapes, /)
    expect(line([{ op: 'layout', shapes: ['a', 'lock'] }])).toBe('left the 2 shapes where they are')
    expect(line([{ op: 'layout', layer: 'upper', force: true }])).toMatch(/^arranged 1 layer \(moved \d shapes?/)
  })

  it('says after a new diagram, or after a new layer, that the empty first layer is gone', () => {
    const { doc } = createFromOps('Bakery', [{ op: 'addShape', label: 'Bakery' }])
    const layers: Op[] = [{ op: 'addLayer', name: 'Ovens', diagram: 'g1' }, { op: 'addShape', label: 'Oven', layer: 'Ovens', diagram: 'g1' }]
    const lines = (ops: Op[], from = doc) => applyOps(from, ops).results.map(resultLine)
    expect(lines([{ op: 'createSubDiagram', shape: 'Bakery' }, ...layers]).slice(0, 2)).toEqual(['created sub-diagram g1; its empty first layer "Layer 1" was not needed and is gone', 'added layer l3'])
    expect(lines(layers, applyOps(doc, [{ op: 'createSubDiagram', shape: 'Bakery' }]).doc)[0]).toBe('added layer l3; The empty first layer "Layer 1" was not needed and is gone')
  })

  it('has a sentence for what every operation does', () => {
    const { doc } = createFromOps('Lines', [
      { op: 'addLayer', name: 'Scratch' },
      { op: 'addShape', label: 'A' },
      { op: 'addShape', label: 'B' },
      { op: 'addShape', label: 'C', layer: 'Scratch' },
      { op: 'connect', from: 'A', to: 'B' },
      { op: 'connect', from: 'B', to: 'C' },
      { op: 'saveView', name: 'Old' },
    ])
    const { results } = applyOps(doc, [
      { op: 'addLayer', name: 'Data' },
      { op: 'updateLayer', layer: 'Data', color: 'teal' },
      { op: 'addShape', label: 'D', position: { x: 240, z: -80 } },
      { op: 'updateShape', shape: 'D', label: 'E' },
      { op: 'moveToLayer', shapes: ['A', 'B'], layer: 'Data' },
      { op: 'connect', from: 'A', to: 'E' },
      { op: 'updateConnector', connector: 'e1', label: 'x' },
      { op: 'removeConnector', connector: 'e1' },
      { op: 'setSettings', gridSize: 10 },
      { op: 'rename', name: 'Renamed' },
      { op: 'createSubDiagram', shape: 'A' },
      { op: 'createSubDiagram', shape: 'A' },
      { op: 'rename', diagram: 'g1', name: 'Inside' },
      { op: 'linkSubDiagram', shape: 'B', to: 'g1' },
      { op: 'linkSubDiagram', shape: 'B', to: null },
      { op: 'saveView', name: 'New' },
      { op: 'removeView', view: 'Old' },
      { op: 'layout' },
      { op: 'removeShape', shape: 'B' },
      { op: 'removeLayer', layer: 'Scratch' },
    ])
    expect(results.map(resultLine)).toEqual([
      'added layer l3',
      'updated layer l3',
      'added shape n4 at 240,-80',
      'updated shape n4',
      'moved n1, n2 to layer l3',
      'added connector e3',
      'updated connector e1',
      'removed connector e1',
      'changed the settings',
      'renamed the document',
      'created sub-diagram g1. It starts with one empty layer, "Layer 1": use it, or rename it',
      'sub-diagram g1 was already there',
      'renamed sub-diagram g1',
      'linked n2 to g1',
      'unlinked n2',
      'saved view v2',
      'removed view v1',
      'arranged 3 layers (moved 4 shapes)',
      'removed n2 (and 1 connector: e2)',
      'removed layer l2 (with 1 shape and 0 connectors)',
    ])
    // A phase's operation says itself, and without its sentence the line still names the phase.
    expect(resultLine({ op: 'setPhase', id: 'p2', created: true, say: 'Added the phase p2 “Pilot”: it is phase 2 of 2.' })).toBe('Added the phase p2 “Pilot”: it is phase 2 of 2')
    expect([{ op: 'setPhase', id: 'p2' }, { op: 'setPhase', id: 'p2', created: false }, { op: 'removePhase', id: 'p2' }].map((result) => resultLine(result as OpResult))).toEqual(['added phase p2', 'changed phase p2', 'removed phase p2'])
    // A copy says itself too, and without its sentence the line still counts the copies.
    expect(resultLine({ op: 'copyShapes', ids: ['n5', 'n6'], connectors: ['e4'], say: 'Copied 2 shapes and 1 connector beside their originals in the diagram: the new shapes are n5, n6 and the new connector is e4.' })).toBe('Copied 2 shapes and 1 connector beside their originals in the diagram: the new shapes are n5, n6 and the new connector is e4')
    expect(resultLine({ op: 'copyShapes', ids: ['n5', 'n6'] })).toBe('copied 2 shapes')
    expect(resultLine({ op: 'groupShapes', id: 'u1', ids: ['n1', 'n2', 'n3'] })).toBe('grouped 3 shapes as u1')
    expect(resultLine({ op: 'ungroupShapes', ids: ['n1', 'n2', 'n3'] })).toBe('ungrouped 3 shapes')
    // Lining up says itself, and without its sentence the line still counts the shapes that moved.
    expect(resultLine({ op: 'alignShapes', ids: ['n1', 'n2'], say: 'Moved 2 of the 3 shapes into line.' })).toBe('Moved 2 of the 3 shapes into line')
    expect(resultLine({ op: 'alignShapes', ids: ['n1', 'n2'] })).toBe('moved 2 shapes')
    // A fix says itself, and without its sentence the line still counts what went.
    expect(resultLine({ op: 'fix', ids: ['e1'], fixed: 1, findings: 0, say: 'Fixed 1 of 1 thing that the check found.' })).toBe('Fixed 1 of 1 thing that the check found')
    expect(resultLine({ op: 'fix', ids: ['e1', 'e2'], fixed: 2, findings: 0 })).toBe('fixed 2 things')
    // Marking findings as intended says itself: how many on how many shapes, and what stays.
    expect(resultLine({ op: 'markIntended', ids: ['n1'], marked: 1, left: [], say: 'Marked 1 finding as intended on 1 shape.' })).toBe('Marked 1 finding as intended on 1 shape')
    expect(resultLine({ op: 'markIntended' })).toBe('marked findings as intended')
    // Nothing falls through to the bare operation name.
    for (const op of OP_NAMES) expect(resultLine({ op } as OpResult)).not.toBe(op)
  })
})

describe('the line of setSettings', () => {
  const blank = (): ReturnType<typeof createFromOps>['doc'] => createFromOps('Settings', []).doc
  const answered = (settings: object, doc = blank()): OpResult => applyOps(doc, [{ op: 'setSettings', ...settings }]).results[0]

  it('is the fixed words alone where the operation brings no sentence', () => {
    expect(resultLine(answered({ showGrid: false }))).toBe('changed the settings')
  })

  it.each([
    ['bundles the curved connectors', () => answered({ bundles: true })],
    ['bundles them no longer', () => answered({ bundles: false }, applyOps(blank(), [{ op: 'setSettings', bundles: true }]).doc)],
    ['turns to a set that draws its lines by hand', () => answered({ shapeTheme: 'hand-drawn' })],
    ['lays a look', () => answered({ palette: 'neon' })],
    ['lays a grid colour that the canvas does not show', () => answered({ background: '#102040', gridColor: '#102040' })],
    ['lays the picture of the canvas', () => answered({ backgroundPicture: { hash: '9b'.repeat(32), bytes: 30_720, type: 'image/jpeg', name: 'Gravel.jpg' }, backgroundPictureTile: 120 })],
  ])('is the fixed words and then the sentence of the operation where it %s', (_, result) => {
    const { say } = result()
    expect(say).toMatch(/\.$/)
    expect(resultLine(result())).toBe(`changed the settings; ${say!.slice(0, -1)}`)
  })
})

