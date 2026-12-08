import { describe, expect, it } from 'vitest'
import { explanationOf, wordsOf } from '../model/explanation'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { startDiagram } from './builder'
import { explain } from './explain'
import type { Explained } from './explain'
import { layerTint } from './palette'

/** A small drawing: two shapes and a connector, and a diagram inside the first with three shapes and a connector. */
function drawing(): ArchDocument {
  const d = startDiagram('A drawing to explain')
  d.layer('line', { name: 'The line', color: layerTint('green') })
  d.shape('line', 'ticket', { concept: 'new-ticket', at: [-120, 0] })
  d.shape('line', 'agent', { concept: 'ephemeral-agent', at: [120, 0] })
  d.link('ticket', 'agent', { from: 'e', to: 'w' })
  const inside = d.diagram('steps', 'Steps')
  inside.layer('steps', { name: 'Steps', color: layerTint('violet') })
  inside.shape('steps', 'first', { concept: 'new-ticket', at: [-240, 0] })
  inside.shape('steps', 'second', { concept: 'build', at: [0, 0] })
  inside.shape('steps', 'third', { concept: 'build', at: [240, 0] })
  inside.link('first', 'second', { from: 'e', to: 'w' })
  d.explode('ticket', 'steps')
  return d.build()
}

const TABLE: readonly Explained[] = [
  { shapes: ['ticket'], says: ['A ticket is filed by a person.', { title: 'What it holds', points: ['A title.', 'What is wrong.'] }] },
  { links: ['ticket_to_agent'], says: ['The ticket, handed to the agent.'] },
  { in: 'steps', shapes: ['second', 'third'], as: 'builds', says: ['Two builds, one after the other.'] },
  { in: 'steps', links: ['first_to_second'], says: ['The ticket, to be built.'] },
]

describe('explanations laid on a built example', () => {
  it('a shape and a connector of the main diagram show their words: a paragraph, and a list under its title', () => {
    const doc = explain(drawing(), TABLE)
    expect(doc.nodes.n_ticket.explainedBy).toBe('x_ticket')
    expect(explanationOf(doc, 'x_ticket')?.blocks).toEqual([
      { block: 'text', runs: [{ text: 'A ticket is filed by a person.' }] },
      { block: 'heading', runs: [{ text: 'What it holds' }] },
      { block: 'list', ordered: false, items: [[{ text: 'A title.' }], [{ text: 'What is wrong.' }]] },
    ])
    expect(doc.edges.e_ticket_to_agent.explainedBy).toBe('x_ticket_to_agent')
    expect(wordsOf(explanationOf(doc, 'x_ticket_to_agent')?.blocks ?? [])).toBe('The ticket, handed to the agent.')
    expect(doc.nodes.n_agent.explainedBy).toBeUndefined()
  })

  it('inside a diagram an id carries the diagram\'s key, and several shapes show one explanation under the name it is given', () => {
    const doc = explain(drawing(), TABLE)
    const inside = doc.diagrams?.g_steps
    expect([inside?.nodes.n_steps_first.explainedBy, inside?.nodes.n_steps_second.explainedBy, inside?.nodes.n_steps_third.explainedBy]).toEqual([undefined, 'x_steps_builds', 'x_steps_builds'])
    expect(inside?.edges.e_steps_first_to_second.explainedBy).toBe('x_steps_first_to_second')
    expect(Object.keys(doc.explanations ?? {})).toEqual(['x_ticket', 'x_ticket_to_agent', 'x_steps_builds', 'x_steps_first_to_second'])
  })

  it('two loads are the same document, and it opens from a saved file as it was saved, with no repair', () => {
    const once = explain(drawing(), TABLE)
    const twice = explain(drawing(), TABLE)
    expect({ ...twice, id: once.id }).toEqual(once)
    const saved = serializeDocument(once)
    const opened = parseDocument(saved)
    expect(opened.warnings).toEqual([])
    expect(serializeDocument(opened.doc)).toBe(saved)
  })

  it.each([
    ['a diagram that is not there', { in: 'nowhere', shapes: ['first'], says: ['Words.'] }, 'the unknown diagram "nowhere"'],
    ['a shape that is not there', { shapes: ['nobody'], says: ['Words.'] }, 'the unknown shape "n_nobody"'],
    ['a shape of another diagram', { in: 'steps', shapes: ['ticket'], says: ['Words.'] }, 'the unknown shape "n_steps_ticket"'],
    ['a connector that is not there', { links: ['agent_to_ticket'], says: ['Words.'] }, 'the unknown connector "e_agent_to_ticket"'],
    ['an explanation that nothing shows', { says: ['Words.'] }, 'names no shape and no connector'],
    ['an explanation that says nothing', { shapes: ['agent'], says: [] }, 'the explanation of "agent" says nothing'],
    ['an id written twice', { shapes: ['ticket'], says: ['Other words.'] }, 'the explanation "x_ticket" is written twice'],
  ] as const)('refuses %s', (_what, entry, message) => {
    expect(() => explain(drawing(), [...TABLE, entry])).toThrow(message)
  })
})
