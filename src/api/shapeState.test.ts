import { describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { READY_STATES, STATE_MAX_LENGTH } from '../model/shapeState'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { OpError } from './fields'
import { applyOps } from './ops'

const made = (...codes: number[]): string => String.fromCodePoint(...codes)

/** Lint, Unit tests and Deploy in a zone "Pipeline", and a note beside them; none has a state. */
function start(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return applyOps(doc, [
    { op: 'addShape', id: 'zone', kind: 'zone', label: 'Pipeline', position: { x: 300, z: 0 }, size: { width: 900, depth: 300 } },
    { op: 'addShape', id: 'a', label: 'Lint', position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'b', label: 'Unit tests', position: { x: 300, z: 0 } },
    { op: 'addShape', id: 'd', label: 'Deploy', position: { x: 600, z: 0 } },
    { op: 'addShape', id: 'note', kind: 'note', label: 'Later', position: { x: 0, z: 600 } },
    { op: 'connect', id: 'ab', from: 'a', to: 'b' },
  ]).doc
}

const refusal = (doc: ArchDocument, ops: unknown[]): string => {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'applied'
}

const states = (doc: ArchDocument): Record<string, string | undefined> => Object.fromEntries(Object.values(doc.nodes).map((node) => [node.id, node.state]))

describe('the state of a shape, set by an operation', () => {
  it('addShape lays the word, on a zone too, and a shape that is sent none has none', () => {
    const { doc } = applyOps(start(), [
      { op: 'addShape', id: 'x', label: 'Scan', state: 'planned' },
      { op: 'addShape', id: 'y', kind: 'zone', label: 'Next', state: 'In review' },
      { op: 'addShape', id: 'z', label: 'Ship' },
      { op: 'addShape', id: 'n', label: 'Audit', state: null },
    ])
    expect(doc.nodes.x.state).toBe('planned')
    expect(doc.nodes.y.state).toBe('In review')
    expect('state' in doc.nodes.z).toBe(false)
    expect('state' in doc.nodes.n).toBe(false)
  })

  it('any short word is taken, one of the ready ones or not', () => {
    const words = [...READY_STATES, 'blocked', 'v2', '__proto__', 'x'.repeat(STATE_MAX_LENGTH)]
    for (const word of words) expect(applyOps(start(), [{ op: 'updateShape', shape: 'a', state: word }]).doc.nodes.a.state).toBe(word)
  })

  it('the word is kept as the file keeps it: on one line, with no space around it', () => {
    const { doc } = applyOps(start(), [
      { op: 'updateShape', shape: 'a', state: '  planned ' },
      { op: 'updateShape', shape: 'b', state: `in${made(0x09)}review` },
      { op: 'updateShape', shape: 'd', state: `${made(0x1b)}[1mbuilt` },
    ])
    expect(states(doc)).toMatchObject({ a: 'planned', b: 'in review', d: '[1mbuilt' })
    const again = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(again.warnings).toEqual([])
    expect(states(again.doc)).toEqual(states(doc))
  })

  it('updateShape sets it on one shape or on many, and null takes it off', () => {
    const one = applyOps(start(), [{ op: 'updateShape', shape: 'Lint', state: 'built' }]).doc
    expect(states(one)).toEqual({ zone: undefined, a: 'built', b: undefined, d: undefined, note: undefined })
    const many = applyOps(one, [{ op: 'updateShape', shapes: ['a', 'b', 'zone'], state: 'tested' }]).doc
    expect(states(many)).toEqual({ zone: 'tested', a: 'tested', b: 'tested', d: undefined, note: undefined })
    const off = applyOps(many, [{ op: 'updateShape', shapes: ['a', 'zone'], state: null }]).doc
    expect(states(off)).toEqual({ zone: undefined, a: undefined, b: 'tested', d: undefined, note: undefined })
    expect('state' in off.nodes.a).toBe(false)
  })

  it('the same word again, or null on a shape that has none, changes nothing and is no fault', () => {
    const doc = applyOps(start(), [{ op: 'updateShape', shape: 'a', state: 'built' }]).doc
    const again = applyOps(doc, [{ op: 'updateShape', shape: 'a', state: 'built' }, { op: 'updateShape', shape: 'b', state: null }])
    expect(again.doc.nodes).toEqual(doc.nodes)
  })

  it('the "set" of updateWhere lays it on every shape that matches, and null takes it off', () => {
    const laid = applyOps(start(), [{ op: 'updateWhere', shapes: { in: 'Pipeline' }, set: { state: 'planned' } }]).doc
    expect(states(laid)).toEqual({ zone: undefined, a: 'planned', b: 'planned', d: 'planned', note: undefined })
    const off = applyOps(laid, [{ op: 'updateWhere', shapes: { label: 'Lint' }, set: { state: null } }]).doc
    expect(states(off)).toEqual({ zone: undefined, a: undefined, b: 'planned', d: 'planned', note: undefined })
  })

  it.each([
    ['a text past the bound', 'x'.repeat(STATE_MAX_LENGTH + 1), 'is too long (25 characters; the limit is 24).'],
    ['a text of a hundred thousand letters', 'x'.repeat(100_000), 'is too long (100000 characters; the limit is 24).'],
    ['a number', 3, 'must be text, not 3.'],
    ['true', true, 'must be text, not true.'],
    ['a list', ['planned'], 'must be text, not a list.'],
    ['an object', { word: 'planned' }, 'must be text, not an object.'],
  ])('%s is refused by the three operations, each naming the field by its path', (_what, value, why) => {
    expect(refusal(start(), [{ op: 'addShape', label: 'Scan', state: value }])).toBe(`ops[0] (addShape): "state" ${why}`)
    expect(refusal(start(), [{ op: 'updateShape', shape: 'a', state: value }])).toBe(`ops[0] (updateShape): "state" ${why}`)
    expect(refusal(start(), [{ op: 'updateWhere', shapes: {}, set: { state: value } }])).toBe(`ops[0] (updateWhere): "set.state" ${why}`)
  })

  it.each([
    ['an empty text', ''],
    ['a text of blanks', '   '],
    ['a text that is only a line break', made(0x0a)],
    ['a no-width space alone', made(0x200b)],
    ['a byte-order mark alone', made(0xfeff)],
    ['a no-break space alone', made(0x00a0)],
    ['a wide space alone', made(0x3000)],
    ['a word joiner and a joiner between blanks', made(0x20, 0x2060, 0x200d, 0x20)],
  ])('%s is refused in a sentence that says how to go on', (_what, value) => {
    expect(refusal(start(), [{ op: 'addShape', label: 'Scan', state: value }])).toBe('ops[0] (addShape): "state" must not be empty: give a short word such as "planned", or leave "state" out.')
    expect(refusal(start(), [{ op: 'updateShape', shape: 'a', state: value }])).toBe('ops[0] (updateShape): "state" must not be empty: give a short word such as "planned", or null to take the state off.')
    expect(refusal(start(), [{ op: 'updateWhere', shapes: {}, set: { state: value } }])).toBe('ops[0] (updateWhere): "set.state" must not be empty: give a short word such as "planned", or null to take the state off.')
  })

  it('an operation that keeps another state than the one sent says so, in one warning that names the field and the state kept', () => {
    const why = 'a state is one line of text, so a line break or a tab in it becomes a blank and a control character is taken out.'
    const broken = `in${made(0x0a)}review`
    const coloured = `${made(0x1b)}[31mred`
    const added = applyOps(start(), [{ op: 'addShape', id: 'n', label: 'Scan', state: broken }])
    expect(states(added.doc).n).toBe('in review')
    expect(added.warnings).toEqual([`ops[0] (addShape): "state" is kept as "in review": ${why}`])
    const updated = applyOps(start(), [{ op: 'updateShape', shapes: ['a', 'b'], state: coloured }])
    expect(states(updated.doc)).toMatchObject({ a: '[31mred', b: '[31mred' })
    expect(updated.warnings).toEqual([`ops[0] (updateShape): "state" is kept as "[31mred": ${why}`])
    const set = applyOps(start(), [{ op: 'updateWhere', shapes: {}, set: { state: `in${made(0x09)}review` } }])
    expect(set.warnings).toEqual([`ops[0] (updateWhere): "set.state" is kept as "in review": ${why}`])
  })

  it('no operation keeps a half of a pair of surrogates that stands without its other half, and each says so as of a control character; a whole pair is kept and nothing is said', () => {
    const why = 'a state is one line of text, so a line break or a tab in it becomes a blank and a control character is taken out.'
    const letter = made(0x1f600)
    const [first, second] = letter.split('')
    const added = applyOps(start(), [{ op: 'addShape', id: 'n', label: 'Scan', state: `re${first}ady` }])
    expect(states(added.doc).n).toBe('ready')
    expect(added.warnings).toEqual([`ops[0] (addShape): "state" is kept as "ready": ${why}`])
    const updated = applyOps(start(), [{ op: 'updateShape', shapes: ['a', 'b'], state: `re${second}ady` }])
    expect(states(updated.doc)).toMatchObject({ a: 'ready', b: 'ready' })
    expect(updated.warnings).toEqual([`ops[0] (updateShape): "state" is kept as "ready": ${why}`])
    const set = applyOps(start(), [{ op: 'updateWhere', shapes: {}, set: { state: `re${first}${made(0x200d)}${second}ady` } }])
    expect(states(set.doc).a).toBe(`re${made(0x200d)}ady`)
    expect(set.warnings).toEqual([`ops[0] (updateWhere): "set.state" is kept as ${JSON.stringify(`re${made(0x200d)}ady`)}: ${why}`])
    const whole = applyOps(start(), [{ op: 'updateShape', shape: 'a', state: `re${letter}ady` }])
    expect(states(whole.doc).a).toBe(`re${letter}ady`)
    expect(whole.warnings).toEqual([])
    expect(refusal(start(), [{ op: 'updateShape', shape: 'a', state: first }])).toContain('"state" must not be empty')
  })

  it('says it once for an operation that works on every diagram of the document, and again for the next operation', () => {
    const outer = applyOps(start(), [{ op: 'createSubDiagram', shape: 'a', name: 'Inside' }]).doc
    const inner = applyOps(outer, [{ op: 'addShape', diagram: Object.keys(outer.diagrams ?? {})[0], label: 'Step' }]).doc
    const sent = `in${made(0x0a)}review`
    const said = applyOps(inner, [
      { op: 'updateWhere', shapes: {}, set: { state: sent }, everywhere: true },
      { op: 'updateWhere', shapes: {}, set: { state: sent }, everywhere: true },
    ]).warnings.filter((line) => line.includes('is kept as'))
    expect(said.map((line) => line.slice(0, 6))).toEqual(['ops[0]', 'ops[1]'])
    expect(Object.values(Object.values(inner.diagrams ?? {})[0].nodes)).toHaveLength(1)
  })

  it('what an operation that warns of a state asks does not grow with the warnings said before it', () => {
    const batch = (many: number): unknown[] => Array.from({ length: many }, () => ({ op: 'updateShape', shape: 'a', state: `in${made(0x09)}review` }))
    const doc = start()
    const asked = (many: number): number => {
      const starts = vi.spyOn(String.prototype, 'startsWith')
      try {
        applyOps(doc, batch(many))
        return starts.mock.calls.length
      } finally {
        starts.mockRestore()
      }
    }
    expect(applyOps(doc, batch(3)).warnings).toHaveLength(3)
    expect(asked(400)).toBeLessThanOrEqual(2 * asked(200))
  })

  it('a state that is kept as it was sent, or with the space around it taken off, brings no warning', () => {
    for (const sent of ['planned', 'In review', '  planned ', `planned${made(0x0a)}`, `${made(0x09)}planned`]) {
      const { doc, warnings } = applyOps(start(), [{ op: 'updateShape', shape: 'a', state: sent }])
      expect(states(doc).a).toBe(sent.trim())
      expect(warnings).toEqual([])
    }
  })

  it('a state of 24 characters that ends in the first half of a pair is the same word at every door, without the half, and a file that is read again says nothing', () => {
    const kept = 'x'.repeat(STATE_MAX_LENGTH - 1)
    const sent = `${kept}${made(0xd83d)}`
    const added = applyOps(start(), [{ op: 'addShape', id: 'n', label: 'Scan', state: sent }])
    const updated = applyOps(start(), [{ op: 'updateShape', shape: 'a', state: sent }])
    const set = applyOps(start(), [{ op: 'updateWhere', shapes: { label: 'Lint' }, set: { state: sent } }])
    const file = parseDocument(JSON.parse(serializeDocument(updated.doc)))
    expect([states(added.doc).n, states(updated.doc).a, states(set.doc).a, states(file.doc).a]).toEqual([kept, kept, kept, kept])
    expect([added.warnings.length, updated.warnings.length, set.warnings.length, file.warnings]).toEqual([1, 1, 1, []])
    expect(parseDocument(JSON.parse(serializeDocument(file.doc))).warnings).toEqual([])
    const picked = applyOps(file.doc, [{ op: 'updateWhere', shapes: { state: kept }, set: { locked: true } }]).doc
    expect(Object.values(picked.nodes).filter((node) => node.locked).map((node) => node.id)).toEqual(['a'])
  })

  it('a rule whose state is null is refused whole: no shape is matched and no state is laid', () => {
    const doc = applyOps(start(), [{ op: 'updateShape', shape: 'a', state: 'built' }]).doc
    const said = refusal(doc, [{ op: 'updateWhere', shapes: { state: null }, set: { state: 'planned' } }])
    expect(said).toBe('ops[0] (updateWhere): "shapes.state" must not be null: leave it out, or match the shapes without "state" through "not", which matches what its rule does not: { "not": { "state": … } }.')
    expect(states(doc)).toMatchObject({ a: 'built', b: undefined })
    const others = applyOps(doc, [{ op: 'updateWhere', shapes: { not: { state: 'built' } }, set: { state: 'planned' } }]).doc
    expect(states(others)).toMatchObject({ a: 'built', b: 'planned', d: 'planned' })
  })

  it('a refusal repeats nothing of a hostile text', () => {
    const hostile = `${made(0x1b)}[31m${'x'.repeat(5_000)}${made(0x202e)}`
    for (const value of [hostile, [hostile], { [hostile]: hostile }]) {
      const said = refusal(start(), [{ op: 'updateWhere', shapes: {}, set: { state: value } }])
      expect(said.length).toBeLessThan(120)
      expect(said).not.toContain(made(0x1b))
      expect(said).not.toContain(made(0x202e))
    }
  })

  it('a batch that is refused after a state was laid writes nothing', () => {
    const doc = start()
    const before = JSON.stringify(doc)
    expect(refusal(doc, [{ op: 'updateShape', shape: 'a', state: 'built' }, { op: 'updateShape', shape: 'b', state: '' }])).toContain('ops[1] (updateShape)')
    expect(JSON.stringify(doc)).toBe(before)
  })
})

describe('the state of a shape goes with the shape', () => {
  const withStates = (): ArchDocument => applyOps(start(), [{ op: 'updateShape', shape: 'a', state: 'planned' }, { op: 'updateShape', shape: 'zone', state: 'open' }]).doc

  it('a copy keeps the state of its original', () => {
    const { doc, results } = applyOps(withStates(), [{ op: 'copyShapes', shapes: ['a', 'b'] }])
    const [copyOfA, copyOfB] = results[0].ids!
    expect(doc.nodes[copyOfA].state).toBe('planned')
    expect('state' in doc.nodes[copyOfB]).toBe(false)
    expect(doc.nodes.a.state).toBe('planned')
  })

  it('a shape that becomes another concept or another kind keeps its state', () => {
    const { doc } = applyOps(withStates(), [{ op: 'updateShape', shape: 'a', concept: 'database' }, { op: 'updateShape', shape: 'zone', kind: 'box' }])
    expect(doc.nodes.a.concept).toBe('database')
    expect(doc.nodes.a.state).toBe('planned')
    expect(doc.nodes.zone.state).toBe('open')
  })

  it('the drawing as JSON holds the field on the shape', () => {
    const file = JSON.parse(serializeDocument(withStates()))
    expect(file.nodes.a.state).toBe('planned')
    expect('state' in file.nodes.b).toBe(false)
  })
})

describe('the state of a shape, picked by a rule of updateWhere', () => {
  const planned = (): ArchDocument => applyOps(start(), [{ op: 'updateShape', shapes: ['a', 'b'], state: 'planned' }, { op: 'updateShape', shape: 'd', state: 'Open' }]).doc

  it('one operation turns every planned shape into built', () => {
    const { doc, results } = applyOps(planned(), [{ op: 'updateWhere', shapes: { state: 'planned' }, set: { state: 'built' } }])
    expect(results[0]).toMatchObject({ matched: 2, ids: ['a', 'b'] })
    expect(states(doc)).toEqual({ zone: undefined, a: 'built', b: 'built', d: 'Open', note: undefined })
  })

  it('takes a list and ignores case and white space: one operation colours every shape that is open', () => {
    const { doc, results } = applyOps(planned(), [{ op: 'updateWhere', shapes: { state: [' OPEN', 'closed'] }, set: { style: { fill: '#ff0000' } } }])
    expect(results[0]).toMatchObject({ matched: 1, ids: ['d'] })
    expect(doc.nodes.d.style.fill).toBe('#ff0000')
  })

  it('"not" gives the shapes of another state and the shapes with none', () => {
    const { results } = applyOps(planned(), [{ op: 'updateWhere', shapes: { not: { state: ['PLANNED', 'OPEN'] } }, set: { lift: 10 } }])
    expect(results[0]).toMatchObject({ matched: 2, ids: ['zone', 'note'] })
  })

  it('picks the connectors that end at a shape of a state', () => {
    const { results } = applyOps(planned(), [{ op: 'updateWhere', connectors: { to: { state: 'planned' } }, set: { label: 'next' } }])
    expect(results[0]).toMatchObject({ matched: 1, ids: ['ab'] })
  })

  it('picks in every diagram where the rule is sent with "everywhere"', () => {
    const made = applyOps(planned(), [{ op: 'createSubDiagram', shape: 'd', name: 'Deploy steps' }]).doc
    const [within] = Object.keys(made.diagrams!)
    const inside = applyOps(made, [{ op: 'addShape', id: 'inner', label: 'Ship', diagram: within, state: 'planned' }]).doc
    const { doc } = applyOps(inside, [{ op: 'updateWhere', shapes: { state: 'planned' }, everywhere: true, set: { state: 'built' } }])
    expect(doc.diagrams![within].nodes.inner.state).toBe('built')
    expect(doc.nodes.a.state).toBe('built')
  })

  it.each([
    ['an empty list', [], '"shapes.state" must be a text or a list of texts (any of them matches), not'],
    ['a word past the bound', 'x'.repeat(STATE_MAX_LENGTH + 1), '"shapes.state" is too long (25 characters; the limit is 24).'],
    ['a number', 3, '"shapes.state" must be a text or a list of texts (any of them matches), not 3.'],
  ])('a rule whose state is %s is refused by its path', (_what, value, why) => {
    expect(refusal(planned(), [{ op: 'updateWhere', shapes: { state: value }, set: { lift: 10 } }])).toContain(`ops[0] (updateWhere): ${why}`)
  })
})
