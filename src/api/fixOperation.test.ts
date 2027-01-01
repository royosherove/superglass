import { describe, expect, it } from 'vitest'
import type { ArchDocument, ID } from '../model/types'
import { checkDocument, checkReport } from './check'
import type { Finding, FindingKind } from './check'
import { checkSteps, PICTURE_OF_A_PART } from './checkBound'
import { FIXING_STEPS_AT_MOST, fixingSteps, leftToFix, TOO_MUCH_FIXING } from './fixOperation'
import { planCures } from './cures'
import { nextSaid } from './next'
import type { NextFacts } from './next'
import { applyOps, createFromOps } from './ops'
import type { ApplyResult } from './ops'
import { depot } from './testing/depotDrawings'
import type { DepotAsked } from './testing/depotDrawings'

/**
 * The operation `fix`: what it cures, what it says of what it did and of what stays, what it refuses, and that no
 * shape and no word changes by it. What a plan of cures can do is held by ./cures.test.ts.
 */

type Raw = Record<string, unknown>

const box = (id: string, x: number, z: number, more: Raw = {}): Raw => ({ op: 'addShape', id, kind: 'roundedBox', label: id, position: { x, z }, size: { width: 120, depth: 80 }, ...more })
const join = (id: string, from: string, to: string, more: Raw = {}): Raw => ({ op: 'connect', id, from, to, ...more })
const made = (...ops: Raw[]): ArchDocument => createFromOps('Bakery', ops).doc
/** Mill, oven and shop in one row, and a straight connector from the first to the last that runs through the oven. */
const row = (of = '', more: Raw = {}): Raw[] => [box(`mill${of}`, 0, 0, more), box(`oven${of}`, 220, 0, more), box(`shop${of}`, 440, 0, more), join(`flour${of}`, `mill${of}`, `shop${of}`, { routing: 'straight', ...more })]
/** The row, and inside the mill and inside the shop the same row again. */
const threeRows = (): ArchDocument => made(...row(), ...['mill', 'shop'].map((shape) => ({ op: 'createSubDiagram', shape })), ...row('1', { diagram: 'g1' }), ...row('2', { diagram: 'g2' }))
const fixed = (doc: ArchDocument, ask: Raw = {}): ApplyResult => applyOps(doc, [{ op: 'fix', ...ask }])
const kinds = (findings: readonly Finding[]): FindingKind[] => findings.map(({ kind }) => kind)
const refusal = (doc: ArchDocument, ...ops: Raw[]): string => {
  try {
    applyOps(doc, ops)
  } catch (error) {
    return (error as Error).message
  }
  return ''
}
/** The operations that a sentence names, as whoever reads it sends them. */
const named = (text: string): Raw[] => [...text.matchAll(/\{ "op".*? \}/g)].map(([operation]) => JSON.parse(operation) as Raw)

/** A document as it is without what a cure may change: sides, bend points and the place of a label. */
function untouched({ nodes, edges, layers, diagrams, groundLayerId: _ground, ...rest }: ArchDocument): unknown {
  const lines = (all: ArchDocument['edges']) => Object.values(all).map(({ source, target, waypoints: _bends, labelAlong: _along, ...edge }) => ({ ...edge, from: source.nodeId, to: target.nodeId }))
  return { ...rest, nodes, lines: lines(edges), layers: layers.map(({ id }) => id), inside: Object.values(diagrams ?? {}).map((sub) => ({ nodes: sub.nodes, lines: lines(sub.edges) })) }
}

describe('what fix cures', () => {
  it('works on the main diagram alone, and names the others with the operation for all of them', () => {
    const doc = threeRows()
    const { doc: after, results, warnings } = fixed(doc)
    expect(results).toEqual([
      { op: 'fix', ids: ['flour'], fixed: 1, findings: 0, say: 'Fixed 1 of 1 thing that the check found; no shape moved and no word changed. New bend points: flour. 2 more in g1, g2: { "op": "fix", "everywhere": true }.' },
    ])
    expect(warnings).toEqual([])
    expect(after.diagrams).toEqual(doc.diagrams)
    expect(checkDocument(after).map(({ diagram }) => diagram)).toEqual(['g1', 'g2'])
    const all = applyOps(after, named(results[0].say ?? ''))
    expect(all.results[0]).toMatchObject({ ids: ['flour1', 'flour2'], fixed: 2, findings: 0 })
    expect(checkDocument(all.doc)).toEqual([])
  })

  it('works in one diagram by its id or its name, and says nothing of the others', () => {
    const doc = threeRows()
    for (const diagram of ['g2', doc.diagrams!.g2.name]) {
      const { doc: after, results } = fixed(doc, { diagram })
      expect(results[0].say).toBe('Fixed 1 of 1 thing that the check found; no shape moved and no word changed. New bend points: flour2.')
      expect(checkDocument(after).map((finding) => finding.diagram)).toEqual([undefined, 'g1'])
    }
  })

  it('says that it came to its bound, and nothing of it where it did not', () => {
    expect(fixed(depot(1, { placed: 'tight' })).results[0].ended).toBe(true)
    expect(fixed(threeRows()).results[0]).not.toHaveProperty('ended')
  })

  it('cures only the kinds that are asked for, and says how the rest is asked for', () => {
    const doc = made(...row(), join('bread', 'oven', 'shop', { fromSide: 'w', toSide: 'e' }))
    expect(kinds(checkDocument(doc)).sort()).toEqual(['loop', 'through'])
    const { doc: after, results, warnings } = fixed(doc, { kinds: ['loop'] })
    expect(results[0]).toMatchObject({ ids: ['bread'], fixed: 1, findings: 1 })
    expect(warnings).toEqual(['ops[0] (fix): 1 stays of kinds that were not asked for (1 connector runs through a shape): leave "kinds" out to fix those too.'])
    expect(after.edges.flour).toEqual(doc.edges.flour)
  })

  it('takes the empty layer that a diagram started with, and leaves one that somebody named', () => {
    const doc = applyOps(applyOps(made(box('mill', 0, 0)), [{ op: 'addLayer', name: 'Cellar' }, { op: 'addLayer', name: 'Loft' }]).doc, [{ op: 'moveToLayer', shapes: ['mill'], layer: 'Loft' }]).doc
    const first = { ...structuredClone(doc.layers[0]), id: 'l_first', name: 'Layer 1' }
    const under: ArchDocument = { ...doc, layers: [first, ...doc.layers] }
    const { doc: after, results, warnings } = fixed(under)
    expect(results).toEqual([{ op: 'fix', ids: [], removedLayers: ['l_first'], fixed: 1, findings: 0, say: 'Fixed 1 of 1 thing that the check found; no shape moved and no word changed. Empty layer removed: l_first.' }])
    expect([warnings, after.layers]).toEqual([[], doc.layers])
  })

  it('slides apart two labels that read as one, which the check finds nothing wrong with, and leaves a label whose place was set', () => {
    const pair = (more: Raw = {}): ArchDocument => made(
      ...[box('mill', 0, 0), box('oven', 900, 0), box('store', 0, 34), box('shop', 900, 34)].map((op) => ({ ...op, size: { width: 120, depth: 28 } })),
      join('flour', 'mill', 'oven', { label: 'rye flour', style: { fontSize: 26 }, ...more }), join('salt', 'store', 'shop', { label: 'salt', style: { fontSize: 26 } }),
    )
    const crowded = (doc: ArchDocument): number => (checkReport(doc).notes ?? []).filter(({ kind }) => kind === 'labels-crowded').length
    const doc = pair()
    expect([checkDocument(doc).length, crowded(doc)]).toEqual([0, 1])
    const { doc: after, results: [result] } = fixed(doc)
    expect(result).toMatchObject({ ids: ['flour'], fixed: 0, findings: 0, say: 'Label moved away from one that it read as one with: flour.' })
    expect([checkDocument(after).length, crowded(after)]).toEqual([0, 0])
    expect(fixed(after).doc).toEqual(after)
    expect(fixed(pair({ labelAlong: 0.5 })).results[0].ids).toEqual(['salt'])
    expect(fixed(doc, { kinds: ['through'] }).results[0].ids).toEqual([])
  })

  it('works on what stands when it is its turn, in the middle of a batch and at its end', () => {
    const { doc, results } = applyOps(made(...row().slice(0, 3)), [row()[3], { op: 'fix' }, join('dough', 'shop', 'mill', { routing: 'straight', fromSide: 'w', toSide: 'e' }), { op: 'fix' }])
    expect(results.map(({ op, ids, fixed: gone }) => [op, ids, gone])).toEqual([['connect', undefined, undefined], ['fix', ['flour'], 1], ['connect', undefined, undefined], ['fix', ['dough'], expect.any(Number)]])
    expect(checkDocument(doc)).toEqual([])
  })
})

describe('what fix says where nothing changes', () => {
  it('a drawing with nothing to fix', () => {
    const doc = made(box('mill', 0, 0), box('shop', 440, 0), join('flour', 'mill', 'shop'), { op: 'createSubDiagram', shape: 'mill' })
    const says = (ask: Raw): unknown => fixed(doc, ask).results[0]
    const nothing = { op: 'fix', ids: [], fixed: 0, findings: 0 }
    expect(says({})).toEqual({ ...nothing, say: 'Nothing to fix: the check finds nothing in the main diagram.' })
    expect(says({ diagram: 'g1' })).toEqual({ ...nothing, say: 'Nothing to fix: the check finds nothing in g1.' })
    expect(says({ everywhere: true })).toEqual({ ...nothing, say: 'Nothing to fix: the check finds nothing in any diagram.' })
    expect(fixed(doc).doc).toEqual(doc)
  })

  it('things that need a shape moved, each reason in a line of its own', () => {
    const doc = made(box('mill', 0, 0), box('oven', 60, 20))
    const { doc: after, results, warnings } = fixed(doc)
    expect(after).toEqual(doc)
    expect(results[0]).toMatchObject({ ids: [], fixed: 0, findings: 1, say: 'Nothing was changed: the one thing that the check found cannot be fixed with no shape moved.' })
    expect(warnings).toEqual(['ops[0] (fix): 1 stays: it needs a shape moved, or words or an amount changed (1 shape overlaps another). The check names each.'])
  })

  it('a connector that no way is clear for is named, with what to send', () => {
    const { results, warnings } = fixed(made(box('oven', 0, 0), box('shop', 124, 0), join('again', 'oven', 'oven', { fromSide: 'n', toSide: 'e' })))
    expect(results[0]).toMatchObject({ fixed: 0, findings: 1 })
    expect(warnings).toEqual(['ops[0] (fix): 1 stays: no way is clear for again while the shapes stand where they stand. Move a shape that is in the way with updateShape "position", then fix again.'])
  })

  it('a connector with an end on a locked layer is named, and the way that is said holds', () => {
    const doc = made(...row(), { op: 'updateLayer', layer: 'l1', locked: true })
    const { doc: after, results, warnings } = fixed(doc)
    expect(after).toEqual(doc)
    expect(results[0]).toMatchObject({ fixed: 0, findings: 1, say: 'Nothing was changed: 1 thing that the check found stays.' })
    expect(warnings).toEqual(['ops[0] (fix): 1 stays: a connector with an end on a locked layer is not turned (flour). Unlock the layer with updateLayer "locked": false, then fix again.'])
    expect(applyOps(doc, [{ op: 'updateLayer', layer: 'l1', locked: false }, { op: 'fix' }]).results[1]).toMatchObject({ fixed: 1, findings: 0 })
  })

  it('a connector that comes in with a later phase is named', () => {
    const doc = made(...row(), { op: 'setPhase', name: 'Today' }, { op: 'setPhase', name: 'Next year' }, { op: 'updateConnector', connector: 'flour', phase: 'Next year' })
    const { doc: after, warnings } = fixed(doc)
    expect(after).toEqual(doc)
    expect(warnings).toEqual(['ops[0] (fix): 1 stays: a connector that is not there in the first phase is not turned (flour). Turn it with updateConnector "fromSide" / "toSide" or "waypoints".'])
  })

  it('a large drawing that the bound ends says so, and the operation that it names goes on', () => {
    const { doc, results, warnings } = fixed(depot(4, { placed: 'laid', routing: 'straight', times: 5 }))
    expect(results[0].fixed).toBeGreaterThan(0)
    const [line] = warnings.filter((warning) => warning.includes('the drawing is large or crowded'))
    expect(line).toMatch(/^ops\[0\] \(fix\): \d+ stays? not tried to the end: the drawing is large or crowded\. Send \{ "op": "fix" \} once more, in a batch of its own: it goes on from here\.$/)
    expect(applyOps(doc, named(line)).results[0].fixed).toBeGreaterThan(0)
  })

  describe('a drawing that is too large to look through once', () => {
    /** So many shapes in one row, each with a connector to one far along it. */
    const long = (more: Raw = {}, of = ''): Raw[] => [
      ...Array.from({ length: 700 }, (_, at) => box(`s${of}${at}`, at * 200, 0, more)),
      ...Array.from({ length: 700 }, (_, at) => join(`c${of}${at}`, `s${of}${at}`, `s${of}${(at * 13 + 350) % 700}`, { routing: 'straight', ...more })).filter(({ from, to }) => from !== to),
    ]
    const NOT_KNOWN = 'Nothing was changed, and how much there is to fix is not known: this fix came to its bound first'

    it('is answered with no number of what stays, and says so', () => {
      const { doc, results, warnings } = fixed(made(...long()))
      expect(results[0]).toMatchObject({ fixed: 0, ended: true, ids: [], say: `${NOT_KNOWN}.` })
      expect(results[0]).not.toHaveProperty('findings')
      expect(warnings).toEqual([`ops[0] (fix): Not all of it was looked at: the drawing is large or crowded. To see what is wrong, ${PICTURE_OF_A_PART}, and turn a connector with updateConnector "fromSide" / "toSide" or "waypoints".`])
      expect(doc.edges.c0.source.side).toBe('auto')
    })

    it('has the layout as the next step where shapes overlap, in every diagram or in one', () => {
      const pair = (more: Raw = {}): Raw[] => [box('pans', 0, 400, more), box('lids', 20, 420, more)]
      const next = (...asked: Parameters<typeof fixed>): string[] => fixed(...asked).warnings
      const said = (layout: string): string[] => [`ops[0] (fix): Not all of it was looked at: the drawing is large or crowded. Some shapes overlap: arrange them with ${layout}, then fix again.`]
      expect(next(made(...long(), ...pair()))).toEqual(said('{ "op": "layout" }'))
      const inside = made(box('mill', 0, 0), { op: 'createSubDiagram', shape: 'mill' }, ...long({ diagram: 'g1' }, 'x'), ...pair({ diagram: 'g1' }))
      expect(next(inside, { everywhere: true })).toEqual(said('{ "op": "layout", "diagram": "g1" }'))
      expect(next(inside, { diagram: 'g1' })).toEqual(said('{ "op": "layout", "diagram": "g1" }'))
    })

    it('is answered so for every diagram too, with what was found until then', () => {
      const { results } = fixed(made(...row(), { op: 'createSubDiagram', shape: 'mill' }, ...long({ diagram: 'g1' }, 'x')), { everywhere: true })
      expect(results[0].say).toBe(`${NOT_KNOWN}, with 1 thing found.`)
      expect(results[0]).not.toHaveProperty('findings')
    })
  })

  it('what comes from layers that lie over one another', () => {
    const floors = ['Front', 'Back']
    const doc = made(...floors.map((name) => ({ op: 'addLayer', name, where: 'below' })), ...floors.flatMap((layer) => [0, 1, 2].map((at) => box(`${layer}${at}`, at * 220, 0, { layer }))), join('along', 'Front0', 'Front1'), join('beneath', 'Back0', 'Back1'))
    const { results, warnings } = fixed(doc)
    expect(results[0]).toMatchObject({ fixed: 0, findings: 4 })
    expect(warnings[0]).toBe('ops[0] (fix): 1 stays: it comes from layers that lie over one another in the flat view. Lay the layers apart with { "op": "setSettings", "layersApart": true }, which moves nothing, then fix again.')
    // The way that the line names holds.
    const apart = applyOps(doc, [{ op: 'setSettings', layersApart: true }, { op: 'fix' }])
    expect(apart.results[1]).toMatchObject({ findings: 0 })
  })
})

describe('a fix of a drawing with a large picture', () => {
  it('leaves the picture as it is, in the main diagram and inside a shape', () => {
    const doc = threeRows()
    const imageSrc = `data:image/png;base64,${'A'.repeat(200_000)}`
    for (const content of [doc, ...Object.values(doc.diagrams ?? {})]) Object.values(content.nodes)[0].imageSrc = imageSrc
    const { doc: after, results } = fixed(doc, { everywhere: true })
    expect(results[0]).toMatchObject({ fixed: 3, findings: 0 })
    expect(untouched(after)).toEqual(untouched(doc))
  })
})

describe('what fix refuses', () => {
  const doc = made(...row())
  it.each<[string, Raw, string]>([
    ['a diagram beside everywhere', { diagram: 'g1', everywhere: true }, '"everywhere" already means every diagram of the document: leave "diagram" out.'],
    ['an empty list of kinds', { kinds: [] }, '"kinds" must be a list of one or more of "empty-layer", "loop", "through", "shared", "label", "words-over". Leave it out to fix all of them.'],
    ['one word for a list', { kinds: 'through' }, '"kinds" must be a list of one or more of "empty-layer", "loop", "through", "shared", "label", "words-over". Leave it out to fix all of them.'],
    ['a word that is no kind', { kinds: ['through', 'sideways'] }, '"kinds" takes "empty-layer", "loop", "through", "shared", "label", "words-over", not "sideways".'],
    ['a name that every object has', { kinds: ['constructor'] }, '"kinds" takes "empty-layer", "loop", "through", "shared", "label", "words-over", not "constructor".'],
    ['what lies over a shape of another layer', { kinds: ['stacked'] }, '"stacked" is not fixed by this operation: the two shapes stand on layers that lie over one another in the flat view. Use setSettings "layersApart": true, which moves nothing, or updateShape "position".'],
    ['a kind that needs a shape moved', { kinds: ['overlap'] }, '"overlap" is not fixed by this operation: a shape would have to move. Use layout with "shapes", or updateShape "position".'],
  ])('%s', (_, ask, words) => {
    expect(refusal(applyOps(doc, [{ op: 'createSubDiagram', shape: 'mill' }]).doc, { op: 'fix', ...ask })).toBe(`ops[0] (fix): ${words}`)
  })

  it.each(['stacked', 'empty-zone', 'tight-label', 'crowded-loop', 'sankey-crowded', 'too-large'])('the kind %s, with a way of its own', (kind) => {
    expect(refusal(doc, { op: 'fix', kinds: [kind] })).toMatch(new RegExp(`^ops\\[0\\] \\(fix\\): "${kind}" is not fixed by this operation: .{20,}\\.$`))
  })

  it('another fix where those before it in the batch took the steps that a batch has for fixing', () => {
    const most = 501
    expect(refusal(doc, ...Array.from({ length: most }, () => ({ op: 'fix' })))).toMatch(new RegExp(`^ops\\[\\d+\\] \\(fix\\): ${TOO_MUCH_FIXING}$`))
    expect(applyOps(doc, Array.from({ length: 100 }, () => ({ op: 'fix' }))).results).toHaveLength(100)
    expect(fixingSteps().spent).toBe(false)
  })
})

describe('the end of a batch whose layout left something', () => {
  /** Arranged, and then a connector led by hand through a shape that is not its own: a layout moves no shape of it and leaves that connector. */
  const left = (): ApplyResult => {
    const box = (id: string): Raw => ({ op: 'addShape', id, label: id, kind: 'roundedBox' })
    const arranged = createFromOps('Bicycle shop', [box('frames'), box('wheels'), box('shelf'), ...[['frames', 'wheels'], ['wheels', 'shelf'], ['frames', 'shelf']].map(([from, to]) => ({ op: 'connect', from, to, id: `${from}-${to}` })), { op: 'layout', force: true }]).doc
    const { x, z } = arranged.nodes.wheels.position
    return applyOps(applyOps(arranged, [{ op: 'updateConnector', connector: 'frames-shelf', waypoints: [{ x, z }] }]).doc, [{ op: 'layout', force: true }])
  }

  it('names the operation once, as the next step and no warning, and what it names cures', () => {
    const { doc, warnings, next } = left()
    expect(warnings.filter((line) => line.includes('"op": "fix"'))).toEqual([])
    const { say } = nextSaid(next as NextFacts, 'mcp', { diagram: 'bicycle-shop' })
    expect(say).toMatch(/^\d+ of what is left may go with no shape moved: \{ "op": "fix" \}\.$/)
    expect(applyOps(doc, named(say)).results[0].fixed).toBeGreaterThan(0)
  })

  it('looks through all that was left with one count, and says "At least" where it is spent', () => {
    const doc = threeRows()
    const each = [null, 'g1', 'g2'].map((diagram): [ID | null, number] => [diagram, 1])
    const taken = (left: Array<[ID | null, number]>): number => {
      const steps = checkSteps()
      leftToFix(doc, new Map(left), steps)
      return steps.taken
    }
    const [first, second] = each.map((one) => taken([one]))
    expect(taken(each.slice(0, 2))).toBe(first + second)
    expect(leftToFix(doc, new Map(each))).toEqual({ count: 3, atLeast: false, diagram: 'everywhere' })
    const steps = checkSteps(first)
    expect(leftToFix(doc, new Map(each), steps)).toEqual({ count: 1, atLeast: true, diagram: null })
    // The third was not looked at.
    expect(steps.taken).toBeLessThanOrEqual(first + second)
    expect(leftToFix(doc, new Map(each), checkSteps(0))).toBeNull()
  })

  it('leaves it out where a fix comes to its bound before it has cured anything', () => {
    /** A street of stalls, and a connector laid by hand through one of them. */
    const street = (stalls: number): ArchDocument => {
      const ids = Array.from({ length: stalls }, (_, at) => `stall${at}`)
      const way = (from: string, to: string, more: Raw = {}): Raw => ({ op: 'connect', id: `${from}-${to}`, from, to, ...more })
      return createFromOps('Street', [
        ...ids.map((id, at): Raw => ({ op: 'addShape', id, kind: 'box', label: id, position: { x: (at % 25) * 240, z: Math.floor(at / 25) * 240 } })),
        ...ids.slice(1).flatMap((id, at) => (at % 25 === 24 ? [] : [way(ids[at], id)])),
        way(ids[0], ids[2], { routing: 'straight' }),
      ]).doc
    }
    for (const [stalls, cured] of [[50, 1], [600, 0]] as const) {
      const doc = street(stalls)
      expect(applyOps(doc, [{ op: 'fix' }]).results[0].fixed, `${stalls}`).toBe(cured)
      expect(leftToFix(doc, new Map([[null, 1]]))?.count ?? 0, `${stalls}`).toBe(cured)
    }
  })

  it('says nothing where a fix came after it, or what was left went by another operation', () => {
    const { doc } = left()
    const lines = (...ops: Raw[]): NextFacts[] => [applyOps(doc, [{ op: 'layout', force: true }, ...ops]).next].filter((next) => next !== undefined)
    expect(lines()).toHaveLength(1)
    expect(lines({ op: 'fix' })).toEqual([])
    expect(lines(...Object.keys(doc.edges).map((connector) => ({ op: 'removeConnector', connector })))).toEqual([])
  })
})

describe('what holds of every fix', () => {
  const asked: DepotAsked[] = [{ placed: 'laid', routing: 'straight', shapes: 'mixed' }, { placed: 'roomy', routing: 'curved' }, { placed: 'roomy', routing: 'straight' }, { placed: 'tight' }]
  const drawings = asked.flatMap((one) => [1, 2, 3].map((seed) => ({ name: JSON.stringify([seed, one]), doc: depot(seed, one) })))

  it.each(drawings)('$name: it applies the plan, moves no shape and changes no word', ({ doc }) => {
    // The operation counts as a five-hundredth of the bound before its plan.
    const plan = planCures(doc, { apart: true, stepsAtMost: FIXING_STEPS_AT_MOST * (1 - 1 / 500) })
    const { doc: after, results } = fixed(doc)
    const { operations, apart = [] } = plan
    const sent = [...operations, ...apart]
    expect(after).toEqual(sent.length === 0 ? doc : applyOps(doc, sent).doc)
    expect(untouched(after)).toEqual(untouched(doc))
    expect(results[0]).toMatchObject({ fixed: plan.before - plan.left.length, findings: checkDocument(after).length })
    const faulty = new Set<ID>([...checkDocument(doc).flatMap(({ connectors }) => connectors), ...apart.map(({ connector }) => connector)])
    expect(results[0].ids?.every((id) => faulty.has(id))).toBe(true)
  })
})
