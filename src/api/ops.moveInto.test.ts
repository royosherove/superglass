import { describe, expect, it } from 'vitest'
import { homeLoopsOf } from '../model/homeLoop'
import { moveIntoRefusal } from '../model/moveInto'
import type { ArchDocument, ID } from '../model/types'
import { loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { roomFor } from '../testing/time'
import { forgetMoves, moveShapesInto } from '../ui/moveInto/door'
import { BATCH_KINDS_TELL } from './batchKindsTell'
import { OpError } from './fields'
import type { ApplyOptions, OpResult } from './ops'
import { applyOps, BATCH_WORK_AT_MOST, TOO_MUCH_WORK } from './ops'
import { laidByHand } from './testing/drawingsLaidByHand'

/* moveInto: an agent moves shapes into the diagram inside a shape, by the one implementation that a person's move has. */

type Op = Record<string, unknown>

const into = (shapes: unknown, target: unknown, more: Op = {}): Op => ({ op: 'moveInto', shapes, into: target, ...more })

function refusal(doc: ArchDocument, ops: Op[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'carried out'
}

/** Four agents in a row over a pipeline, a note and a zone; Lint hands on to Unit, Unit to CI, and CI to Deploy what failed. */
function line(more: Op[] = []): ArchDocument {
  return applyOps({ ...laidByHand(1), nodes: {} }, [
    { op: 'addLayer', id: 'up', name: 'Upper' },
    ...['Lint', 'Unit', 'Agent', 'Deploy'].map((label, nth) => ({ op: 'addShape', id: `n${nth + 1}`, label, concept: 'agent', position: { x: nth * 300, z: 0 } })),
    { op: 'addShape', id: 'n5', label: 'CI', concept: 'ci-pipeline', position: { x: 300, z: 400 } },
    { op: 'addShape', id: 'n6', label: 'Remember', kind: 'note', position: { x: 2000, z: 0 } },
    { op: 'addShape', id: 'n7', label: 'Yard', kind: 'zone', position: { x: 3000, z: 3000 } },
    { op: 'connect', id: 'e1', from: 'Lint', to: 'Unit' },
    { op: 'connect', id: 'e2', from: 'Agent', to: 'Lint' },
    { op: 'connect', id: 'e3', from: 'Unit', to: 'Deploy' },
    { op: 'connect', id: 'e4', from: 'Unit', to: 'CI' },
    { op: 'connect', id: 'e5', from: 'CI', to: 'Deploy', factory: { on: 'failed' } },
    { op: 'setScenario', scenario: 'Day', steps: [{ hop: 'e4', say: 'one' }, { hop: 'e1', say: 'two' }] },
    ...more,
  ]).doc
}

const innerOf = (doc: ArchDocument, shape: ID) => doc.diagrams![doc.nodes[shape].explodesTo!]
const lastOf = (doc: ArchDocument, ops: Op[], options?: ApplyOptions): OpResult => applyOps(doc, ops, options).results.at(-1)!

describe('shapes that an agent moves into the diagram inside a shape', () => {
  it.each<[string, string, string[][], string]>([
    ['one that gets a diagram, then has one', 'ticket-to-pull-request', [['n_pull_request'], ['n_reviewer_agent']], 'n_ci'],
    ['one that has a diagram', 'ai-software-factory', [['n_evals'], ['n_unit_tests', 'n_coding_agent']], 'n_ci_pipeline'],
  ])('leave the drawing that a person’s move leaves, and the answer says what the message says: into %s', (_, sample, moves, target) => {
    const before = loadSample(sample, 'classic')!
    forgetMoves()
    useDoc.getState().setDocument(structuredClone(before))
    let doc = before
    // Ids that were made on the way are told apart by the order in which they stand in the file.
    const known = JSON.stringify(before)
    const told = (of: ArchDocument): unknown => {
      const made = new Map<string, string>()
      return JSON.parse(JSON.stringify(of).replace(/"([a-z]{1,2}(?:_[\w-]{4,}|\d+))"/g, (whole, id: string) => {
        if (known.includes(whole)) return whole
        if (!made.has(id)) made.set(id, `made ${made.size}`)
        return `"${made.get(id)}"`
      }))
    }
    for (const shapes of moves) {
      useUI.setState({ toasts: [] })
      expect(moveShapesInto(shapes, target)).toBe(true)
      const message = useUI.getState().toasts.at(-1)!.message
      const answer = applyOps(doc, [into(shapes, target)])
      doc = answer.doc
      expect(told(doc)).toEqual(told(useDoc.getState().doc))
      // The same words, but for the ids and the quotation marks; the last sentence of the message is about its keys.
      const plain = answer.results[0].say!.replace(/ \((?:[en]_[\w, ]+(?: and \d+ more)?)\)/g, '').replaceAll('"', '')
      for (const sentence of message.split('. ').slice(0, -1)) expect(plain).toContain(sentence)
      expect(answer.results[0]).toMatchObject({ op: 'moveInto', id: target, ids: shapes })
    }
    useDoc.getState().newDocument()
    forgetMoves()
  })

  it('go into a diagram that is made for them: the answer says what became of each connector, and what a run does now', () => {
    const { doc, results } = applyOps(line(), [into(['Lint', 'Unit'], 'CI')])
    const { id, name, nodes, edges } = innerOf(doc, 'n5')
    expect(results[0]).toEqual({
      op: 'moveInto',
      id: 'n5',
      ids: ['n1', 'n2'],
      say:
        `Made a diagram inside "CI" (n5) and moved 2 shapes into it. The diagram is "${name}" (${id}). 2 connectors (e2, e3) now end at "CI" (n5). In a run, work now goes inside "CI" (n5). ` +
        '1 connector (e4) between them was removed, and 1 story step lost it. 1 connector (e5) that leaves "CI" (n5) now carries no work: nothing inside ends “failed” yet.',
    })
    expect([Object.keys(nodes), Object.keys(edges), Object.keys(doc.edges)]).toEqual([['n1', 'n2'], ['e1'], ['e2', 'e3', 'e5']])
    expect(doc.edges.e2.target).toMatchObject({ nodeId: 'n5', inside: 'n1' })
  })

  it('in Basic nothing is said of a run', () => {
    expect(lastOf(line(), [into(['Lint', 'Unit'], 'CI')], { interface: 'basic' }).say).toMatch(/now end at "CI" \(n5\)\. 1 connector \(e4\) between them was removed, and 1 story step lost it\.$/)
  })

  it('go beside the shapes that are there: a connector to the shape joins the one inside that an Unwrap would lead it to', () => {
    const { doc, results } = applyOps(line([into(['Lint', 'Unit'], 'CI'), { op: 'linkSubDiagram', shape: 'Agent', to: 'Inside CI' }]), [into(['Deploy'], 'CI')])
    const { id, name, edges } = innerOf(doc, 'n5')
    expect(results[0].say).toBe(`Moved "Deploy" (n4) into the diagram inside "CI" (n5). The diagram is "${name}" (${id}). 2 connectors (e3, e5) to "CI" (n5) now join "Unit" (n2) inside. That diagram is also inside 1 other shape: it shows there too.`)
    expect([edges.e3.source.nodeId, edges.e5.source.nodeId]).toEqual(['n2', 'n2'])
  })

  it('go from one diagram inside a shape into the next', () => {
    const { doc, results } = applyOps(line([into(['Lint', 'Unit'], 'CI')]), [into(['Lint'], 'Unit', { diagram: 'Inside CI' })])
    const within = innerOf(doc, 'n5')
    expect(Object.keys(within.nodes)).toEqual(['n2'])
    expect(Object.keys(doc.diagrams![within.nodes.n2.explodesTo!].nodes)).toEqual(['n1'])
    expect(results[0]).toMatchObject({ id: 'n2', ids: ['n1'] })
  })

  it('that diagram has an id of theirs: they get another, and the answer says which', () => {
    const doc = line([into(['Lint', 'Unit'], 'CI')])
    const inner = innerOf(doc, 'n5')
    inner.nodes.n4 = { ...structuredClone(inner.nodes.n1), id: 'n4', label: 'Other' }
    const { doc: after, results } = applyOps(doc, [into(['Deploy'], 'CI')])
    const [id] = results[0].ids!
    expect(innerOf(after, 'n5').nodes[id].label).toBe('Deploy')
    expect(innerOf(after, 'n5').nodes.n4.label).toBe('Other')
    expect(results[0].say).toMatch(new RegExp(` That diagram had some of these ids already: n4 is ${id} there\\.$`))
  })

  it('take a loop between them along, and the answer names those that are let go', () => {
    const loops = [{ op: 'addLoop', id: 'h1', home: 'Lint', end: 'Unit' }, { op: 'addLoop', id: 'h2', home: 'Agent', end: 'Unit' }, { op: 'addLoop', id: 'h3', home: 'Agent', end: 'Deploy' }]
    const { doc, results } = applyOps(line(loops), [into(['Lint', 'Unit'], 'CI')])
    expect(homeLoopsOf(doc).map((loop) => loop.id)).toEqual(['h3'])
    expect(homeLoopsOf(innerOf(doc, 'n5')).map((loop) => loop.id)).toEqual(['h1'])
    expect(results[0].say).toMatch(/ 1 loop \(h2\) was let go: its two shapes are no longer in one diagram\.$/)
    expect(lastOf(line(loops), [into(['Unit'], 'CI')]).say).toContain(' 2 loops (h1, h2) were let go: their two shapes are no longer in one diagram.')
    expect(lastOf(line(loops), [into(['Lint', 'Unit', 'Agent', 'Deploy'], 'CI')]).say).not.toContain('loop')
  })

  it('and the answer says the id of a loop that is another one inside', () => {
    const doc = line([into(['Lint', 'Unit'], 'CI'), { op: 'addLoop', id: 'h1', home: 'Agent', end: 'Deploy' }])
    const inner = innerOf(doc, 'n5')
    const [home, end] = Object.keys(inner.nodes)
    inner.loops = { h1: { id: 'h1', home, end, color: '#ff8fb1' } }
    const { doc: after, results } = applyOps(doc, [into(['Agent', 'Deploy'], 'CI')])
    const [, came] = homeLoopsOf(innerOf(after, 'n5'))
    expect(came.id).not.toBe('h1')
    expect(results[0].say).toContain(`h1 is ${came.id} there`)
  })

  it('take their decisions with them, and a layer that they leave empty goes', () => {
    const doc = line([{ op: 'moveToLayer', shapes: ['Lint'], layer: 'Upper' }, { op: 'setDecision', title: 'Strict', why: 'It was agreed.', shapes: ['Lint'] }])
    const { doc: after, results } = applyOps(doc, [into(['Lint'], 'CI')])
    expect(after.layers.map((layer) => layer.name)).not.toContain('Upper')
    expect(results[0].say).toContain('Upper')
    expect(JSON.stringify(after.decisions)).toContain(innerOf(after, 'n5').id)
  })

  it('are named by what they are called in both diagrams behind it', () => {
    const after = applyOps(line([{ op: 'createSubDiagram', shape: 'CI', name: 'Within' }]), [
      { op: 'updateShape', shape: 'Lint', lift: 1 },
      into(['Lint'], 'CI'),
      { op: 'addShape', label: 'Lint', id: 'new', kind: 'box', position: { x: 0, z: 900 } },
      { op: 'updateShape', shape: 'Lint', diagram: 'Within', lift: 3 },
      { op: 'updateShape', shape: 'Lint', lift: 4 },
    ]).doc
    expect([innerOf(after, 'n5').nodes.n1.lift, after.nodes.new.lift]).toEqual([3, 4])
    expect(refusal(line(), [into(['Lint'], 'CI'), { op: 'updateShape', shape: 'Lint', lift: 3 }])).toContain('"shape" "Lint" is not the id or the label of a shape in the diagram.')
  })
})

describe('a move into the diagram inside a shape is refused, and nothing changes', () => {
  it.each<[string, Op[], string, ID[], ID]>([
    ['the shape is locked', [{ op: 'updateShape', shape: 'CI', locked: true }], 'CI is locked: unlock it to put shapes inside it.', ['n1'], 'n5'],
    ['a shape that goes is locked', [{ op: 'updateShape', shape: 'Lint', locked: true }], 'Lint is locked: unlock it to move it.', ['n1'], 'n5'],
    ['its layer is locked', [{ op: 'moveToLayer', shapes: ['Lint'], layer: 'Upper' }, { op: 'updateLayer', layer: 'Upper', locked: true }], 'Upper is locked: unlock it to move what is on it.', ['n1'], 'n5'],
    ['it holds that diagram itself', [{ op: 'createSubDiagram', shape: 'CI', name: 'Within' }, { op: 'linkSubDiagram', shape: 'Lint', to: 'Within' }], 'Lint holds that diagram itself: a shape cannot go inside its own diagram.', ['n1'], 'n5'],
  ])('by the sentence that a person reads: %s', (_, before, sentence, shapes, target) => {
    const doc = line(before)
    const held = structuredClone(doc)
    expect(moveIntoRefusal(doc, doc, shapes, target)).toBe(sentence)
    expect(refusal(doc, [into(shapes, target)])).toBe(`ops[0] (moveInto): ${sentence}`)
    expect(doc).toEqual(held)
  })

  it.each<[string, Op, string]>([
    ['a zone', into(['Lint'], 'Yard'), '"into" is "Yard" (n7), a zone, which opens no diagram. To put a shape in a zone use updateShape with "in".'],
    ['one of the shapes that go', into(['Lint', 'CI'], 'n5'), '"into" is "CI" (n5), which is among "shapes" too: a shape does not go inside itself.'],
    ['a note with no diagram', into(['Lint'], 'Remember'), 'A move makes no diagram inside a note: { "op": "createSubDiagram", "shape": "n6" } does.'],
    ['nothing', { op: 'moveInto', shapes: ['Lint'] }, '"into" is required: the shape that they go into, by id or label, like { "op": "moveInto", "shapes": ["Lint", "Unit tests"], "into": "CI pipeline" }.'],
  ])('where "into" is %s', (_, op, sentence) => {
    expect(refusal(line(), [op])).toBe(`ops[0] (moveInto): ${sentence}`)
  })

  it.each([[undefined], [[]], ['Lint']])('where "shapes" is no list of shapes: %j', (shapes) => {
    expect(refusal(line(), [into(shapes, 'CI')])).toMatch(/^ops\[0\] \(moveInto\): "shapes" is required: the shapes to move, one or more of them by id or label, like /)
  })

  it('a note that has a diagram takes shapes, as by hand', () => {
    expect(lastOf(line(), [{ op: 'createSubDiagram', shape: 'Remember' }, into(['Lint'], 'Remember')]).say).toMatch(/^Moved "Lint" \(n1\) into the diagram inside "Remember" \(n6\)\. /)
  })

  it('writes out a mark that is not seen in a name', () => {
    const hidden = String.fromCodePoint(0x202e)
    expect(refusal(line([{ op: 'updateShape', shape: 'CI', label: `C${hidden}I`, locked: true }]), [into(['Lint'], 'n5')])).toBe('ops[0] (moveInto): C\\u202eI is locked: unlock it to put shapes inside it.')
  })

  it('where the batch asks for more than one batch may', () => {
    const [shapes, connectors] = [1_000, 1_000]
    const doc = laidByHand(shapes, connectors)
    const tells = BATCH_KINDS_TELL.moveInto
    // Each shape is counted on its layer before the operation and after it, in whichever diagram it stands.
    const least = (2 + tells.document) * shapes + tells.document * connectors
    const count = Math.ceil(BATCH_WORK_AT_MOST / least)
    expect(refusal(doc, Array.from({ length: count + 1 }, (_, nth) => into([`bay${nth + 1}`], 'bay0')))).toMatch(new RegExp(`^ops\\[\\d+\\] \\(moveInto\\): ${TOO_MUCH_WORK.slice(0, 40)}`))
  }, roomFor(120))
})
