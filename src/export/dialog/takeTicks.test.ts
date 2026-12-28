import { describe, expect, it } from 'vitest'
import type { Take } from '../../record/take'
import { REST, stillTake, yard } from '../../record/takeWrittenTestkit'
import { FILM_TICKS } from '../keptRecordingFilm'
import { TAKE_CAN_SHOW, takeHasCube, takeHasGrid, takeHasHover, takeHasSelected, takeHasSheetInHand, takeHasTools, takeHoldsCommand, takeHoldsPhase, takeHoldsPointer, takeHoldsWords } from './takeTicks'

/** The yard with its grid hidden: no film of a take on it can show one. */
const BARE = { ...yard(), settings: { ...yard().settings, showGrid: false } }
/** The bare yard with two phases. */
const PHASED = { ...BARE, phases: [{ id: 'winter', name: 'Winter' }, { id: 'spring', name: 'Spring thaw' }] }

/** A take of the bare yard in which nothing but the drawing was recorded, and takes that hold one thing more each. */
const NOTHING: Take = stillTake(BARE)
const POINTED: Take = { ...NOTHING, pointer: [{ ms: 100, is: { x: 0.5, y: 0.5, down: false } }] }
const GRID: Take = stillTake()
const SELECTED: Take = { ...NOTHING, selection: [{ ms: 100, is: { nodeIds: ['crane'], edgeIds: [] } }] }
const HOVERED: Take = { ...NOTHING, hover: [{ ms: 100, is: { nodeId: 'crane', edgeId: null, loopId: null } }] }
const IN_3D: Take = { ...NOTHING, look: { flat: false, projection: 'perspective' } }
const NAMED: Take = { ...stillTake(PHASED), look: { flat: true, projection: 'perspective', rest: REST.phase } }

const QUESTIONS = { takeHoldsPointer, takeHasGrid, takeHasSelected, takeHasHover, takeHasCube, takeHasSheetInHand, takeHasTools, takeHoldsPhase, takeHoldsCommand, takeHoldsWords }
type Question = keyof typeof QUESTIONS
const yes = (take: Take | null): Question[] => (Object.keys(QUESTIONS) as Question[]).filter((question) => QUESTIONS[question](take))

describe('what a film of a take can show', () => {
  it('is nothing where no take is in hand, and nothing beside the canvas where the take holds the drawing alone', () => {
    expect(yes(null)).toEqual([])
    expect(yes(NOTHING)).toEqual([])
    expect(yes({ ...NOTHING, pointer: [] })).toEqual([])
  })

  it.each<[string, Take, Question[]]>([
    ['a pointer that moved', POINTED, ['takeHoldsPointer']],
    ['a drawing that showed its grid', GRID, ['takeHasGrid', 'takeHasTools']],
    ['a selected shape', SELECTED, ['takeHasSelected', 'takeHasTools']],
    ['a shape under the pointer', HOVERED, ['takeHasHover', 'takeHasTools']],
    ['the 3D view', IN_3D, ['takeHasCube', 'takeHasTools']],
    ['the 3D view with a layer in hand', { ...IN_3D, layer: [{ ms: 0, is: IN_3D.drawing.layers[0].id }] }, ['takeHasCube', 'takeHasSheetInHand', 'takeHasTools']],
    ['a phase that held the stage', NAMED, ['takeHoldsPhase', 'takeHoldsWords']],
  ])('says yes by what the take holds: %s', (_holds, take, said) => {
    expect(yes(take)).toEqual(said)
  })

  it('answers each tick of a film by the question of the window: the pointer, the tools of the canvas, the labels', () => {
    expect(Object.keys(TAKE_CAN_SHOW)).toEqual([...FILM_TICKS])
    expect(FILM_TICKS).toEqual(['pointer', 'canvasTools', 'labels'])
    const shown = (take: Take | null): string[] => FILM_TICKS.filter((tick) => TAKE_CAN_SHOW[tick](take))
    expect([null, NOTHING, POINTED, GRID, SELECTED, HOVERED, IN_3D, NAMED].map(shown)).toEqual([[], [], ['pointer'], ['canvasTools'], ['canvasTools'], ['canvasTools'], ['canvasTools'], ['labels']])
    expect(shown({ ...NAMED, drawing: { ...PHASED, settings: yard().settings }, pointer: POINTED.pointer })).toEqual(['pointer', 'canvasTools', 'labels'])
  })
})
