import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import type { Check, Facts } from '../types'
import { tutorial } from './firstSteps'

/*
 * "First steps" as a table: the order its nine tasks come in, and what tells "see the whole drawing again" done.
 * The whole tutorial is carried out on the stores in ../engine.test.ts, and by real keys in the running app.
 */

const facts = (zoomPercent: number, whole: boolean, at = '0,0,400,80'): Facts => ({ ui: { zoomPercent }, own: { whole, at } }) as unknown as Facts
const task = (id: string) => tutorial.tasks.find((one) => one.id === id)!
const checks = (id: string): Check[] => [task(id).done].flat()
/** Whether a task's checks hold one after another over these readings, as the engine asks them. */
const doneOver = (id: string, began: Facts, readings: Facts[]): boolean => {
  const list = checks(id)
  let got = 0
  for (const now of readings) while (got < list.length && list[got](now, began)) got++
  return got >= list.length
}
const running = (status: string, beat: number, playing: boolean): Facts => ({ run: { status, beat, playing } }) as unknown as Facts

/** A drawing of these shapes, joined as said ("Order>Pack"), as the facts a check reads. */
function drawn(names: string[], joins: string[], editing = false): { facts: Facts; doc: ArchDocument } {
  const doc = createDocument('Practice')
  const ids = new Map<string, string>()
  for (const [i, name] of names.entries()) {
    const node = createNode({ layerId: doc.groundLayerId, kind: 'roundedBox', label: name.replace(/#.*/, ''), x: i * 240, z: 0 })
    doc.nodes[node.id] = node
    ids.set(name, node.id)
  }
  for (const join of joins) {
    const [from, to] = join.split('>')
    const way = createEdge({ source: ids.get(from)!, target: ids.get(to)! })
    doc.edges[way.id] = way
  }
  return { doc, facts: { doc, ui: { editing: editing ? { type: 'node', id: 'n' } : null } } as unknown as Facts }
}
/** The same drawing with shapes more, and with other names on some. */
function then(was: ArchDocument, more: string[], joins: string[], renamed: Record<string, string> = {}, editing = false): Facts {
  const doc: ArchDocument = { ...was, nodes: { ...was.nodes }, edges: { ...was.edges } }
  const idOf = (name: string): string => Object.values(doc.nodes).find((node) => node.label === name)!.id
  const added = new Map<string, string>()
  for (const [i, name] of more.entries()) {
    const node = createNode({ layerId: doc.groundLayerId, kind: 'roundedBox', label: name.replace(/#.*/, ''), x: 720 + i * 240, z: 0 })
    doc.nodes[node.id] = node
    added.set(name, node.id)
  }
  for (const join of joins) {
    const [from, to] = join.split('>')
    const way = createEdge({ source: added.get(from) ?? idOf(from), target: added.get(to) ?? idOf(to) })
    doc.edges[way.id] = way
  }
  for (const [from, to] of Object.entries(renamed)) {
    const id = added.get(from) ?? idOf(from)
    doc.nodes[id] = { ...doc.nodes[id], label: to }
  }
  return { doc, ui: { editing: editing ? { type: 'node', id: 'n' } : null } } as unknown as Facts
}

describe('First steps', () => {
  it('asks for the whole drawing AFTER the new shape has its name: the join moves the view, and work then travels through shapes that are on the stage', () => {
    expect(tutorial.tasks.map((one) => one.id)).toEqual(['zoom', 'select', 'join', 'name', 'fit', 'play', 'threeD', 'flat', 'undo'])
    // What is said first of all: nothing here is kept.
    expect(task('zoom').then).toBe('This is a practice drawing: nothing here is kept.')
    expect(task('fit').say).toBe('Press {view.fit}, or the button “{title:view.fit}”, to see the whole drawing again.')
  })

  it('sees the whole drawing again when the whole drawing is on the stage, by any door, and never for backing off alone', () => {
    const done = task('fit').done as Check
    expect(done(facts(130, true), facts(250, false)), 'the key: the view backed off and the whole drawing shows').toBe(true)
    expect(done(facts(250, true, '10,0,410,80'), facts(250, false)), 'the view only moved, and the whole drawing shows').toBe(true)
    expect(done(facts(208, false), facts(250, false)), 'a notch of the wheel outwards: the first shape is still off the stage').toBe(false)
    expect(done(facts(250, false), facts(250, false)), 'nothing changed').toBe(false)
    expect(done(facts(160, false), facts(130, false)), 'zoomed in').toBe(false)
    // The person had scrolled out before the task: the whole drawing showed as it began.
    expect(done(facts(121, true), facts(121, true)), 'it showed already and nothing changed: not done as the task begins').toBe(false)
    expect(done(facts(300, false), facts(121, true)), 'zoomed in until a shape left the stage').toBe(false)
  })

  it('never takes a view that moved for the fit where the whole drawing showed as the task began: the stage moves the drawing by itself when the card changes its height', () => {
    const fit = task('fit')
    const done = fit.done as Check
    // The fit was pressed before the name was typed. As the task begins the card is one line lower, and the stage
    // frames the drawing anew by itself: 9 px up at 1280 x 720, the zoom the same.
    expect(done(facts(130, true, '102,364,934,468'), facts(130, true, '102,373,934,477')), 'the drawing stands elsewhere, moved by the stage itself').toBe(false)
    expect(done(facts(129, true, '102,364,934,468'), facts(130, true, '102,373,934,477')), 'and its zoom is another').toBe(false)
    expect(done(facts(121, true, '40,0,440,80'), facts(121, true)), 'the person moved the view, and the whole drawing still shows').toBe(false)
    // The task's own command does it there, whatever moved meanwhile.
    expect(fit.ran?.(facts(130, true, '102,364,934,468'), facts(130, true, '102,373,934,477')), 'the command ran while the whole drawing is on the stage').toBe(true)
  })

  it('is also done by the key itself where the view already stands as the key leaves it: the command ran while the whole drawing is on the stage', () => {
    const fit = task('fit')
    // The view stands exactly as "Zoom to fit" leaves it as the task begins: the key changes nothing to see.
    expect((fit.done as Check)(facts(130, true), facts(130, true)), 'nothing changed: not done by what the state shows').toBe(false)
    expect(fit.keys).toEqual([{ run: 'view.fit' }])
    expect(fit.ran?.(facts(130, true), facts(130, true)), 'the command ran and the whole drawing is on the stage').toBe(true)
    expect(fit.ran?.(facts(250, false), facts(250, false)), 'the command ran and a shape is still off the stage: the view is on its way').toBe(false)
    // No other task of this tutorial needs it: each of their keys changes what the state shows.
    expect(tutorial.tasks.filter((one) => one.ran !== undefined).map((one) => one.id)).toEqual(['fit'])
  })

  it('reads whether the stage shows the whole drawing as a fact of its own, and nothing of where the drawing stands on it; where there is no page: no', () => {
    expect(tutorial.facts?.()).toEqual({ whole: false })
  })

  it('sees the join done by a connector from Pack to a shape that was not there as the task began, whatever else was drawn meanwhile', () => {
    const done = task('join').done as Check
    const began = drawn(['Order', 'Pack'], ['Order>Pack'])
    expect(done(began.facts, began.facts), 'as the task begins').toBe(false)
    expect(done(then(began.doc, ['Box'], ['Pack>Box']), began.facts), 'as the card says').toBe(true)
    expect(done(then(began.doc, ['Box'], ['Order>Box']), began.facts), 'a stray shape, joined to Order').toBe(false)
    expect(done(then(began.doc, ['Box#stray', 'Box#new'], ['Order>Box#stray', 'Pack>Box#new']), began.facts), 'a stray shape first, then as the card says').toBe(true)
    expect(done(then(began.doc, ['Box'], []), began.facts), 'a shape that is joined to nothing').toBe(false)
    expect(done(then(began.doc, [], ['Pack>Order']), began.facts), 'a connector from Pack to a shape that was there').toBe(false)
  })

  it('sees the name done when a shape joined to Pack has another name and no name is open, also beside a stray shape', () => {
    const done = task('name').done as Check
    const began = drawn(['Order', 'Pack', 'Box#stray', 'Box#new'], ['Order>Pack', 'Order>Box#stray', 'Pack>Box#new'], true)
    const pack = Object.values(began.doc.nodes).find((node) => node.label === 'Pack')!
    const joined = began.doc.nodes[Object.values(began.doc.edges).find((way) => way.source.nodeId === pack.id)!.target.nodeId]
    const named = (label: string, editing: boolean): Facts => ({ doc: { ...began.doc, nodes: { ...began.doc.nodes, [joined.id]: { ...joined, label } } }, ui: { editing: editing ? { type: 'node', id: joined.id } : null } }) as unknown as Facts
    expect(done(began.facts, began.facts), 'as the task begins').toBe(false)
    expect(done(named('Sh', true), began.facts), 'half typed and kept in the drawing, the name still open').toBe(false)
    expect(done(named('Ship', false), began.facts), 'named, and the name closed').toBe(true)
    expect(done(named('Box', false), began.facts), 'closed with the name it had').toBe(false)
    expect(done(named(' ', false), began.facts), 'closed with no name').toBe(false)
  })

  it('asks for Play itself: a run that was played before the task began does not do it, and the work must have moved on since', () => {
    // No run yet: the key, the first step, the second.
    expect(doneOver('play', running('none', -1, false), [running('none', -1, false)]), 'as the task begins').toBe(false)
    expect(doneOver('play', running('none', -1, false), [running('ready', -1, true), running('ready', 0, true)]), 'playing, the work on the first connector').toBe(false)
    expect(doneOver('play', running('none', -1, false), [running('ready', -1, true), running('ready', 0, true), running('ready', 1, true)]), 'the work has moved on').toBe(true)
    // Play was pressed at the task before, and that run has ended at its second step.
    const played = running('ready', 1, false)
    expect(doneOver('play', played, [played, played]), 'a run played before: not done as the task begins').toBe(false)
    expect(doneOver('play', played, [running('ready', -1, true), running('ready', 0, true)]), 'played again, from its start').toBe(false)
    expect(doneOver('play', played, [running('ready', -1, true), running('ready', 0, true), running('ready', 1, true)]), 'and the work has moved on again').toBe(true)
    // A run that plays as the task begins: a step that passes since is the thing seen.
    expect(doneOver('play', running('ready', 0, true), [running('ready', 0, true), running('ready', 1, true)]), 'a step passed since the task began').toBe(true)
  })
})
