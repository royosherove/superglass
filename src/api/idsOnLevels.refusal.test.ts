import { describe, expect, it } from 'vitest'
import type { ArchDocument, DiagramContent } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { homeLoopsOf } from '../model/homeLoop'
import { levelsDrawing } from '../testing/idsOnLevels'
import { applyOps } from './ops'

/**
 * A shape, a connector, a layer and a loop are one by their id in their own diagram; a diagram, a group, a Sankey, a
 * view, a story and a phase in the whole document.
 */
const run = (doc: ArchDocument, ...ops: object[]) => applyOps(doc, ops as never)
const refused = (doc: ArchDocument, ...ops: object[]): string => {
  try {
    run(doc, ...ops)
  } catch (error) {
    return (error as Error).message
  }
  return 'nothing was refused'
}
/** A mill and its bakery, the mill opening a diagram of the id `g-mill`. */
const mill = (): ArchDocument =>
  run(
    levelsDrawing('apart'),
    { op: 'addShape', label: 'Mill', id: 'mill' },
    { op: 'addShape', label: 'Bakery', id: 'bakery' },
    { op: 'connect', from: 'mill', to: 'bakery', id: 'flour' },
    { op: 'createSubDiagram', shape: 'mill', id: 'g-mill' },
  ).doc
const inside = (doc: ArchDocument): DiagramContent => doc.diagrams!['g-mill']

describe('an id that another diagram of the document has', () => {
  it('is taken for a shape, a connector, a layer and a loop, and the file is read back as it was', () => {
    const { doc } = run(
      mill(),
      { op: 'addLayer', name: 'Floor', id: 'a-l1', diagram: 'g-mill' },
      { op: 'addShape', label: 'Stones', id: 'mill', diagram: 'g-mill' },
      { op: 'addShape', label: 'Sieve', id: 'bakery', diagram: 'g-mill' },
      { op: 'connect', from: 'mill', to: 'bakery', id: 'flour', diagram: 'g-mill' },
      { op: 'addLoop', home: 'mill', end: 'bakery', id: 'a-h1', diagram: 'g-mill' },
    )
    expect(Object.values(inside(doc).nodes).map((node) => [node.id, node.label])).toEqual([['mill', 'Stones'], ['bakery', 'Sieve']])
    expect([doc.nodes.mill.label, doc.nodes.mill.explodesTo]).toEqual(['Mill', 'g-mill'])
    expect(inside(doc).edges.flour.source.nodeId).toBe('mill')
    expect(inside(doc).layers.some((layer) => layer.id === 'a-l1')).toBe(true)
    expect(homeLoopsOf(inside(doc)).map((loop) => loop.id)).toEqual(['a-h1'])
    const back = parseDocument(serializeDocument(doc))
    expect(back.warnings).toEqual([])
    expect(serializeDocument(back.doc)).toBe(serializeDocument(doc))
  })

  it('changes and removes the thing of the diagram that the operation names, and of no other', () => {
    const both = run(mill(), { op: 'addShape', label: 'Stones', id: 'mill', diagram: 'g-mill' }).doc
    expect(run(both, { op: 'updateShape', shape: 'mill', diagram: 'g-mill', label: 'Millstones' }).doc.nodes.mill.label).toBe('Mill')
    expect(run(both, { op: 'updateShape', shape: 'mill', label: 'Windmill' }).doc.diagrams!['g-mill'].nodes.mill.label).toBe('Stones')
    const left = run(both, { op: 'removeShape', shape: 'mill', diagram: 'g-mill' }).doc
    expect([Object.keys(inside(left).nodes), left.nodes.mill.label]).toEqual([[], 'Mill'])
  })

  it('may be worn by a shape that is added in the batch that made the diagram', () => {
    const { doc } = run(levelsDrawing('apart'), { op: 'addShape', label: 'Mill', id: 'mill' }, { op: 'createSubDiagram', shape: 'mill', id: 'g-mill' }, { op: 'addShape', label: 'Stones', id: 'mill', diagram: 'g-mill' })
    expect(inside(doc).nodes.mill.label).toBe('Stones')
  })
})

describe('an id that is refused', () => {
  const taken = (id: string): string => `"id" "${id}" is already in use in this document.`

  it('is one that a thing of the same diagram has, or had when the batch began', () => {
    expect(refused(mill(), { op: 'addShape', label: 'Shop', id: 'flour' })).toContain(taken('flour'))
    expect(refused(mill(), { op: 'removeShape', shape: 'bakery' }, { op: 'addShape', label: 'Shop', id: 'bakery' })).toContain(taken('bakery'))
  })

  it('is one that a wrap brought into the diagram, or that the batch gave out and took away again', () => {
    const wrapped = [{ op: 'wrapShapes', shapes: ['mill', 'bakery'], label: 'Village', id: 'village' }]
    const { doc } = run(run(levelsDrawing('apart'), { op: 'addShape', label: 'Mill', id: 'mill' }, { op: 'addShape', label: 'Bakery', id: 'bakery' }).doc, ...wrapped)
    const into = doc.nodes.village.explodesTo!
    expect(refused(run(levelsDrawing('apart'), { op: 'addShape', label: 'Mill', id: 'mill' }, { op: 'addShape', label: 'Bakery', id: 'bakery' }).doc, ...wrapped, { op: 'addShape', label: 'Shop', id: 'mill', diagram: into })).toContain(taken('mill'))
    expect(refused(mill(), { op: 'addShape', label: 'Shop' }, { op: 'removeShape', shape: 'Shop' }, { op: 'addShape', label: 'Shed', id: 'n1' })).toContain(taken('n1'))
  })

  it('is that of a diagram, a story, a view, a group or a layer of its own level', () => {
    const doc = run(mill(), { op: 'groupShapes', shapes: ['mill', 'bakery'], id: 'village' }).doc
    for (const id of ['g-mill', 's1', 'village', 'a-l1']) expect(refused(doc, { op: 'addShape', label: 'Shop', id })).toContain(taken(id))
  })

  it('is any that the document has, where a diagram or a group is to wear it', () => {
    expect(refused(mill(), { op: 'createSubDiagram', shape: 'bakery', id: 'c-n1' })).toContain(taken('c-n1'))
    expect(refused(mill(), { op: 'groupShapes', shapes: ['mill', 'bakery'], id: 'c-n1' })).toContain(taken('c-n1'))
    expect(refused(mill(), { op: 'createSubDiagram', shape: 'bakery', id: 'root' })).toContain('"id" "root" cannot be used')
  })
})

describe('createSubDiagram with an id', () => {
  it('leaves the diagram of a shape that has one under the id it has, and says so', () => {
    const { doc, warnings, results } = run(mill(), { op: 'createSubDiagram', shape: 'mill', id: 'cellar' })
    expect([doc.nodes.mill.explodesTo, results[0].id, results[0].created]).toEqual(['g-mill', 'g-mill', false])
    expect(warnings.join()).toContain('the id was left as it is. Name that diagram by g-mill.')
    expect(run(mill(), { op: 'createSubDiagram', shape: 'mill', id: 'g-mill' }).warnings).toEqual([])
  })
})

describe('a shape or a diagram that an operation does not find', () => {
  it('is said with the diagram it is in, or with every diagram that has one', () => {
    const doc = levelsDrawing('alike')
    expect(refused(levelsDrawing('apart'), { op: 'updateShape', shape: 'c-n1', label: 'x' })).toContain('add "diagram": "g2" to the op.')
    const only = run(doc, { op: 'removeShape', shape: 'n1' }).doc
    expect(refused(only, { op: 'updateShape', shape: 'n1', label: 'x' })).toMatch(/2 diagrams have a shape like that: sub-diagram .*\("diagram": "g1"\), sub-diagram .*\("diagram": "g2"\)\. Say in the op which one you mean\./)
  })

  it('is said with the diagram that a shape of that name opens, or with how to make one', () => {
    expect(refused(mill(), { op: 'addShape', label: 'Stones', diagram: 'Mill' })).toContain('"Mill" opens into g-mill: send "diagram": "g-mill".')
    expect(refused(mill(), { op: 'addShape', label: 'Oven', diagram: 'Bakery' })).toContain('"Bakery" has no diagram inside: make one with createSubDiagram.')
  })
})
