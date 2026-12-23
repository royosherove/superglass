import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, Phase } from '../model/types'
import { applyOps } from './ops'
import { ADD_A_PHASE, noPhaseSays, PHASE_STEPS, phaseStepOf, stepOrNamedSaid } from './phases'
import { resolveUiActions, UiActionError } from './view'

/**
 * The words next and back in the field `phase` of the action `view`, as the server reads them: a step of the
 * phase in hand, handed on apart from an id, where the drawing has no phase of that name or id.
 */

/** A bakery drawn in the phases that are named, p1 onward. */
const bakery = (...names: string[]): ArchDocument =>
  applyOps(createDocument('Bakery'), [{ op: 'addShape', id: 'oven', kind: 'box', label: 'Oven' }, ...names.map((name) => ({ op: 'setPhase' as const, name }))]).doc
const grown = (): ArchDocument => bakery('Corner shop', 'Second oven', 'Three towns')
/** The bakery with phases that a stranger wrote by hand, ids and all. */
const withPhases = (phases: Phase[]): ArchDocument => ({ ...bakery(), phases })

const resolved = (action: unknown, doc = grown()): unknown => resolveUiActions(doc, [action])[0]

function refused(action: unknown, doc = grown()): string {
  try {
    resolveUiActions(doc, [action])
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}

const LINE_BREAK = String.fromCodePoint(0x0a)

describe('view: a step of the phase in hand', () => {
  it.each([
    ['next', 'next'],
    ['NEXT', 'next'],
    ['  Next ', 'next'],
    ['back', 'back'],
    ['BACK', 'back'],
    [` Back${LINE_BREAK}`, 'back'],
  ])('the word %j is handed on as the step %s, apart from an id', (word, step) => {
    expect(resolved({ type: 'view', phase: word })).toEqual({ type: 'view', phase: { step } })
  })

  it('goes beside a framing and with the word for a tab that presents, as a phase by its id does', () => {
    expect(resolved({ type: 'view', phase: 'next', fit: 'all', evenPresenting: true })).toEqual({ type: 'view', fit: 'all', phase: { step: 'next' }, evenPresenting: true })
  })

  it('a phase of the drawing comes first: phases named Next and Back are shown by their names, and none is stepped', () => {
    const roadmap = bakery('Now', 'Next', 'Back')
    const [, next, back] = roadmap.phases ?? []
    for (const word of ['next', 'Next', ' NEXT ']) expect(resolved({ type: 'view', phase: word }, roadmap), word).toEqual({ type: 'view', phase: next.id })
    for (const word of ['back', 'Back']) expect(resolved({ type: 'view', phase: word }, roadmap), word).toEqual({ type: 'view', phase: back.id })
  })

  it('a phase that bears the id next or back is shown by that id, and the other word still steps', () => {
    const strange = withPhases([
      { id: 'p7', name: 'Stall' },
      { id: 'next', name: 'Shop' },
    ])
    expect(resolved({ type: 'view', phase: 'next' }, strange)).toEqual({ type: 'view', phase: 'next' })
    expect(resolved({ type: 'view', phase: 'back' }, strange)).toEqual({ type: 'view', phase: { step: 'back' } })
    // The id is read to the letter: in another letter case it names no phase, and the word is a step.
    expect(resolved({ type: 'view', phase: 'Next' }, strange)).toEqual({ type: 'view', phase: { step: 'next' } })
  })

  it('on a drawing with no phases a step is refused: the drawing has none, and how one is added', () => {
    for (const word of PHASE_STEPS) {
      const said = refused({ type: 'view', phase: word }, bakery())
      expect(said, word).toContain(`This drawing has no phases, so there is none to step to. ${ADD_A_PHASE}`)
      expect(said, word).not.toContain('No phase')
    }
  })

  it('null and the phases by their names are read as before', () => {
    const [first] = grown().phases ?? []
    expect(resolved({ type: 'view', phase: null })).toEqual({ type: 'view', phase: null })
    expect(resolved({ type: 'view', phase: 'corner SHOP' })).toEqual({ type: 'view', phase: first.id })
  })

  it.each([
    ['a number', 7, '7'],
    ['an empty text', '', '""'],
    ['blanks alone', '   ', '"   "'],
    ['a list', ['next'], 'a list'],
    ['a step as the server hands it on', { step: 'next' }, 'an object'],
  ])('%s in the field is refused as before: no caller writes a step but by its word', (_, phase, shown) => {
    expect(refused({ type: 'view', phase })).toContain(`"phase" must be the id or the name of a phase, or null for every phase, not ${shown}.`)
  })

  it.each([
    ['a word of 200 letters', 'n'.repeat(200)],
    ['next with a line break inside it', `ne${LINE_BREAK}xt`],
    ['next with a letter more', 'nextt'],
    ['both words', 'next back'],
    ['a word that is near', 'forward'],
  ])('%s names no phase and no step: the sentence of a word that names no phase', (_, word) => {
    expect(refused({ type: 'view', phase: word })).toContain(noPhaseSays(grown(), word))
  })
})

describe('the one reader of the two words', () => {
  it('reads a step, letter case and blanks at the ends aside, and nothing else', () => {
    expect([' NEXT ', 'Back', 'next'].map(phaseStepOf)).toEqual(['next', 'back', 'next'])
    expect(['nextt', 'ne xt', 'none', '', 'p1', 7, null, undefined, { step: 'next' }].map(phaseStepOf)).toEqual(Array.from({ length: 9 }, () => undefined))
  })

  it('what a door says of the two words is true whether a step or a phase of that name was meant', () => {
    expect(stepOrNamedSaid('next', '"Next"')).toBe('the next phase (or the phase named "Next", if the drawing has one)')
    expect(stepOrNamedSaid('back', '"back"')).toBe('the phase before (or the phase named "back", if the drawing has one)')
  })
})
