import { describe, expect, it } from 'vitest'
import type { MoveIntoPlan } from '../../model/moveInto'
import { barOffers, barRefuses, barTooSmall, offerSays } from './says'

const plan = (over: Partial<MoveIntoPlan> = {}): MoveIntoPlan => ({ target: 't', makes: false, going: ['a'], between: [], crossing: [], joined: [], gone: [], shared: 0, forgot: 0, layersAdded: 0, crowded: 0, storySteps: 0, stalled: [], ...over })

describe('the words over the shape held over', () => {
  it('a shape that has a diagram inside: one line, and nothing under it', () => {
    expect(offerSays(plan(), 'CI pipeline', ['Evals'], true)).toEqual({ says: 'Put in the diagram inside CI pipeline', more: [] })
  })

  it('a shape that has none: a diagram will be made, with the shape by its name or the shapes by their count', () => {
    expect(offerSays(plan({ makes: true }), 'CI pipeline', ['Pull request'], false).says).toBe('Make a diagram inside CI pipeline with Pull request')
    expect(offerSays(plan({ makes: true }), 'CI pipeline', ['Pull request', 'Reviewer agent', 'Task'], false).says).toBe('Make a diagram inside CI pipeline with 3 shapes')
  })

  it('a diagram several shapes hold says where else it will show', () => {
    expect(offerSays(plan({ shared: 5 }), 'Always-on agent', ['Dreaming'], false).more).toEqual(['This diagram is also inside 5 other shapes: it will show there too.'])
    expect(offerSays(plan({ shared: 1 }), 'Always-on agent', ['Dreaming'], false).more).toEqual(['This diagram is also inside 1 other shape: it will show there too.'])
  })

  it('a connector between the shape in hand and the shape held over that will be removed is said before the letting go, in the rule\'s own sentence, with the story steps that lose it', () => {
    expect(offerSays(plan({ makes: true, gone: ['e'] }), 'CI pipeline', ['Pull request'], false).more).toEqual(['1 connector between them will be removed.'])
    expect(offerSays(plan({ makes: true, gone: ['e', 'f'], storySteps: 3 }), 'CI pipeline', ['Pull request', 'Task'], false).more).toEqual(['2 connectors between them will be removed, and 3 story steps will lose them.'])
  })

  it('a connector that joins a shape inside names that shape, each once', () => {
    expect(offerSays(plan({ joined: [{ edge: 'e', at: 'p', name: 'Pull request' }] }), 'CI pipeline', ['Reviewer agent'], false).more).toEqual(['Its connector to CI pipeline joins Pull request inside.'])
    const two = [{ edge: 'e', at: 'p', name: 'Pull request' }, { edge: 'f', at: 'q', name: 'Tests' }, { edge: 'g', at: 'p', name: 'Pull request' }]
    expect(offerSays(plan({ joined: two }), 'CI pipeline', ['Reviewer agent'], false).more).toEqual(['Its 3 connectors to CI pipeline join Pull request and Tests inside.'])
  })

  it('only what is true is said: where the diagram shows and what is joined on one line, each warning on a line of its own', () => {
    const both = plan({ shared: 2, joined: [{ edge: 'e', at: 'p', name: 'Pull request' }], gone: ['g'] })
    expect(offerSays(both, 'CI pipeline', ['Evals', 'Task'], false).more).toEqual(['This diagram is also inside 2 other shapes: it will show there too. Their connector to CI pipeline joins Pull request inside.', '1 connector between them will be removed.'])
  })

  it('in AI factory, connectors that leave the shape and will carry no work are said on a line of their own; Basic never says it', () => {
    const stalled = plan({ makes: true, stalled: [{ edge: 'e', on: 'passed' }, { edge: 'f', on: 'failed' }] })
    const [line] = offerSays(stalled, 'CI pipeline', ['Pull request'], true).more
    expect(line).toBe('2 connectors that leave CI pipeline will carry no work: nothing inside ends “passed” or “failed” yet.')
    expect(offerSays(stalled, 'CI pipeline', ['Pull request'], false).more).toEqual([])
  })
})

describe('the bar\'s one sentence', () => {
  it('under an offer: what letting go does, how to keep moving, how to lay the shape on top, how to cancel', () => {
    expect(barOffers(['Evals'], 'CI pipeline', 'Ctrl')).toBe('Let go to put Evals inside CI pipeline. Move away to keep moving it, hold Ctrl to lay it on top. Esc cancels.')
    expect(barOffers(['Evals', 'Task'], 'CI pipeline', 'Cmd')).toBe('Let go to put 2 shapes inside CI pipeline. Move away to keep moving them, hold Cmd to lay them on top. Esc cancels.')
  })

  it('under a refusal: why, and what letting go does instead', () => {
    expect(barRefuses('CI pipeline is locked: unlock it to put shapes inside it.', ['Evals'])).toBe('CI pipeline is locked: unlock it to put shapes inside it. Let go to lay it here.')
    expect(barRefuses('No.', ['Evals', 'Task'])).toBe('No. Let go to lay them here.')
  })

  it('over a shape too small on the screen', () => {
    expect(barTooSmall(['Evals'], 'CI pipeline')).toBe('Zoom in to put it inside CI pipeline.')
    expect(barTooSmall(['Evals', 'Task'], 'CI pipeline')).toBe('Zoom in to put them inside CI pipeline.')
  })
})
