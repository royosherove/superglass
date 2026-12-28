import { describe, expect, it } from 'vitest'
import { makesNoneIn, warnings } from '../../factory/build/movedInside'
import type { MoveIntoPlan } from '../../model/moveInto'
import { dialogTitle, movedToast } from './words'

const plan = (more: Partial<MoveIntoPlan> = {}): MoveIntoPlan => ({ target: 't', makes: false, going: ['a'], between: [], crossing: [], joined: [], gone: [], shared: 0, forgot: 0, layersAdded: 0, crowded: 0, storySteps: 0, stalled: [], ...more })
const said = (more: Partial<MoveIntoPlan>, going = ['Pull request'], run = false): string => movedToast(plan(more), 'CI pipeline', going, run, 'Ctrl+Enter', 'Ctrl+Z')
const WAYS = 'Ctrl+Enter opens it, Ctrl+Z puts everything back.'

describe('the message after shapes went into the diagram inside a shape', () => {
  it('says what went where: one shape by its name, several by their number, and a diagram that was made', () => {
    expect(said({})).toBe(`Moved Pull request into the diagram inside CI pipeline. ${WAYS}`)
    expect(said({}, ['A', 'B', 'C'])).toBe(`Moved 3 shapes into the diagram inside CI pipeline. ${WAYS}`)
    expect(said({ makes: true })).toBe(`Made a diagram inside CI pipeline and moved Pull request into it. ${WAYS}`)
    expect(said({ makes: true }, ['A', 'B'])).toBe(`Made a diagram inside CI pipeline and moved 2 shapes into it. ${WAYS}`)
  })

  it('says what became of the connectors to shapes that stay', () => {
    expect(said({ crossing: ['x'] })).toContain(' 1 connector now ends at CI pipeline. ')
    expect(said({ crossing: ['x', 'y'] })).toContain(' 2 connectors now end at CI pipeline. ')
  })

  it('says which shape inside a connector to the target joins now', () => {
    expect(said({ joined: [{ edge: 'x', at: 'l', name: 'Lint' }] })).toContain(' 1 connector to CI pipeline now joins Lint inside. ')
    expect(said({ joined: [{ edge: 'x', at: 'l', name: 'Lint' }, { edge: 'y', at: 'l', name: 'Lint' }] })).toContain(' 2 connectors to CI pipeline now join Lint inside. ')
    expect(said({ joined: [{ edge: 'x', at: 'l', name: 'Lint' }, { edge: 'y', at: 'u', name: 'Unit tests' }] })).toContain(' 2 connectors to CI pipeline now join Lint and Unit tests inside. ')
  })

  it('says a connector between the two was removed, and how many steps of a story lost it', () => {
    expect(said({ gone: ['x'] })).toContain(' 1 connector between them was removed. ')
    expect(said({ gone: ['x'], storySteps: 1 })).toContain(' 1 connector between them was removed, and 1 story step lost it. ')
    expect(said({ gone: ['x', 'y'], storySteps: 3 })).toContain(' 2 connectors between them were removed, and 3 story steps lost them. ')
  })

  it('says a diagram that other shapes hold too, ends that forgot their way, and shapes with no layer of their own', () => {
    expect(said({ shared: 5 })).toContain(' That diagram is also inside 5 other shapes: it shows there too. ')
    expect(said({ shared: 1 })).toContain(' That diagram is also inside 1 other shape: it shows there too. ')
    expect(said({ forgot: 1 })).toContain(' 1 connector no longer says where it goes in or comes out. ')
    expect(said({ forgot: 2 })).toContain(' 2 connectors no longer say where they go in or come out. ')
    expect(said({ crowded: 2 })).toContain(' A diagram holds no more layers, so 2 shapes stand on its ground layer. ')
  })

  it('says that a run changes only where it is told so', () => {
    expect(said({}, ['Pull request'], true)).toBe(`Moved Pull request into the diagram inside CI pipeline. In a run, work now goes inside CI pipeline. ${WAYS}`)
    expect(said({})).not.toContain('In a run')
  })

  it('says what a run loses where work goes inside from now on: the connectors that leave the shape and carry no work', () => {
    const two = { stalled: [{ edge: 'x', on: 'passed' }, { edge: 'y', on: 'failed' }] }
    expect(said(two, ['Pull request'], true)).toBe(`Moved Pull request into the diagram inside CI pipeline. 2 connectors that leave CI pipeline now carry no work: nothing inside ends “passed” or “failed” yet. ${WAYS}`)
    expect(said({ stalled: [{ edge: 'x', on: 'gaveUp' }] }, ['Pull request'], true)).toContain(' 1 connector that leaves CI pipeline now carries no work: nothing inside ends “gave up” yet. ')
    // A sentence about a run: never where the message is not told that a run changes (Basic).
    expect(said(two)).not.toContain('carry no work')
  })

  it('where it warns, does not say what the eye sees: the connectors that now end at the shape, the work that now goes inside it', () => {
    const seen = { makes: true, crossing: ['x'] }
    // Nothing to warn of: as it always was ("Tools" onto "Cloud computers"; the owner's first try, "Evals" onto "CI pipeline").
    expect(said(seen, ['Tools'], true)).toBe(`Made a diagram inside CI pipeline and moved Tools into it. 1 connector now ends at CI pipeline. In a run, work now goes inside CI pipeline. ${WAYS}`)
    expect(said({ crossing: ['x', 'y', 'z'] }, ['Evals'])).toBe(`Moved Evals into the diagram inside CI pipeline. 3 connectors now end at CI pipeline. ${WAYS}`)
    // One warning, then the other: each stands alone after what went where.
    expect(said({ ...seen, gone: ['y'] }, ['Tools'], true)).toBe(`Made a diagram inside CI pipeline and moved Tools into it. 1 connector between them was removed. ${WAYS}`)
    expect(said({ ...seen, stalled: [{ edge: 'p', on: 'passed' }] }, ['Tools'], true)).toBe(`Made a diagram inside CI pipeline and moved Tools into it. 1 connector that leaves CI pipeline now carries no work: nothing inside ends “passed” yet. ${WAYS}`)
    // In Basic the hand-offs are not spoken of, so nothing warns and the connector that now ends at the shape is said.
    expect(said({ ...seen, stalled: [{ edge: 'p', on: 'passed' }] }, ['Tools'])).toBe(`Made a diagram inside CI pipeline and moved Tools into it. 1 connector now ends at CI pipeline. ${WAYS}`)
  })

  it('says everything that applies in one message, in the order a person asks: what went where, what to beware of, the ways on', () => {
    expect(said({ makes: true, crossing: ['x'], gone: ['y'], storySteps: 3, stalled: [{ edge: 'p', on: 'passed' }, { edge: 'f', on: 'failed' }] }, ['Pull request'], true)).toBe(
      'Made a diagram inside CI pipeline and moved Pull request into it. 1 connector between them was removed, and 3 story steps lost it. 2 connectors that leave CI pipeline now carry no work: nothing inside ends “passed” or “failed” yet. Ctrl+Enter opens it, Ctrl+Z puts everything back.',
    )
    expect(said({ shared: 1, gone: ['y'] })).toBe(`Moved Pull request into the diagram inside CI pipeline. That diagram is also inside 1 other shape: it shows there too. 1 connector between them was removed. ${WAYS}`)
  })

  it('names the commands where they have no chord', () => {
    expect(movedToast(plan(), 'T', ['A'], false, undefined, undefined)).toBe('Moved A into the diagram inside T. Undo puts everything back.')
  })
})

describe('what a move warns of, said before it', () => {
  const caseA = plan({ makes: true, crossing: ['x'], gone: ['y'], storySteps: 3, stalled: [{ edge: 'p', on: 'passed' }, { edge: 'f', on: 'failed' }] })

  it('is the message\'s own sentences in the future: the connector that will be removed with the story steps, the hand-offs that will carry no work', () => {
    expect(warnings(caseA, 'CI pipeline', true, 'will')).toEqual(['1 connector between them will be removed, and 3 story steps will lose it.', '2 connectors that leave CI pipeline will carry no work: nothing inside ends “passed” or “failed” yet.'])
    expect(warnings(caseA, 'CI pipeline', true, 'did')).toEqual(['1 connector between them was removed, and 3 story steps lost it.', '2 connectors that leave CI pipeline now carry no work: nothing inside ends “passed” or “failed” yet.'])
    expect(warnings(plan({ gone: ['x', 'y'], storySteps: 1 }), 'T', true, 'will')).toEqual(['2 connectors between them will be removed, and 1 story step will lose them.'])
  })

  it('says a run\'s loss only where a run is spoken of, and nothing where the plan warns of nothing', () => {
    expect(warnings(caseA, 'CI pipeline', false, 'will')).toEqual(['1 connector between them will be removed, and 3 story steps will lose it.'])
    expect(warnings(plan({ makes: true, crossing: ['x'], joined: [{ edge: 'j', at: 'l', name: 'Lint' }], shared: 2 }), 'T', true, 'will')).toEqual([])
  })

  it('names each outcome the hand-offs wait for once, by its name, and one hand-off as one', () => {
    expect(warnings(plan({ stalled: [{ edge: 'x', on: 'passed' }, { edge: 'y', on: 'failed' }, { edge: 'z', on: 'passed' }, { edge: 'w', on: 'changed' }] }), 'T', true, 'will')).toEqual(['4 connectors that leave T will carry no work: nothing inside ends “passed”, “failed” or “changed” yet.'])
    expect(warnings(plan({ stalled: [{ edge: 'x', on: 'gaveUp' }] }), 'CI pipeline', true, 'will')).toEqual(['1 connector that leaves CI pipeline will carry no work: nothing inside ends “gave up” yet.'])
  })
})

describe('the dialog of the command', () => {
  it('says in its title what goes: one shape by its name, several by their number', () => {
    expect(dialogTitle(['Pull request'])).toBe('Move Pull request into the diagram inside…')
    expect(dialogTitle(['A', 'B', 'C'])).toBe('Move 3 shapes into the diagram inside…')
  })
})

describe('the refusal of a shape that gets no diagram this way', () => {
  it('names the kind as a person calls it, and what does make a diagram there', () => {
    expect(makesNoneIn('text', 'Ctrl+Enter')).toBe('A drop makes no diagram inside a text: Ctrl+Enter does.')
    expect(makesNoneIn('note', 'Ctrl+Enter')).toBe('A drop makes no diagram inside a note: Ctrl+Enter does.')
    expect(makesNoneIn('image', 'Ctrl+Enter')).toBe('A drop makes no diagram inside a picture: Ctrl+Enter does.')
    expect(makesNoneIn('note', undefined)).toBe('A drop makes no diagram inside a note.')
  })
})
