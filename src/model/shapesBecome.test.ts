import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { shapeAsOf, withShapesAsOf } from './phases'
import { FIXTURE_PHASES, phasesFixture, phasesFixtureMoved, phasesFixtureTurned } from './phasesFixture'
import { shapesBecome } from './shapesBecome'
import { becoming } from './testing/phaseEdits'
import type { ArchDocument, ID, KindChoice } from './types'

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const REVIEW = 'n_review'
const CYLINDER: KindChoice = { kind: 'cylinder' }

/** The recipe run on the drawing as that phase draws it, as an edit that counts from the phase on runs it. */
const under = (file: ArchDocument, phase: ID | null, choice: KindChoice): ArchDocument => produce(withShapesAsOf(file, phase), shapesBecome(file, phase, [REVIEW, 'n_build'], choice))

describe('the recipe of "Change shape"', () => {
  it.each([null, TODAY, 'no such phase'])('with %s in hand is the rule of every door on the shapes of the file', (inHand) => {
    const file = phasesFixtureTurned()
    expect(produce(file, shapesBecome(file, inHand, [REVIEW, 'n_build'], CYLINDER))).toEqual(produce(file, becoming([REVIEW, 'n_build'], CYLINDER)))
  })

  it.each([
    ['says nothing of later phases', phasesFixture, PILOT],
    ['stands elsewhere from the phase in hand on', phasesFixtureMoved, PILOT],
    ['is another shape from an earlier phase on', phasesFixtureTurned, SCALE],
  ])('is that rule on the drawing as the phase in hand draws it where the shape %s', (_name, drawing, phase) => {
    const file = drawing()
    expect(under(file, phase, CYLINDER)).toEqual(produce(withShapesAsOf(file, phase), becoming([REVIEW, 'n_build'], CYLINDER)))
  })

  it('lays the new shape on what the phase before draws where the phase in hand itself makes the shape another: an outline has the colours of the file’s shape', () => {
    const file = phasesFixtureTurned()
    const [own, drawn] = [file.nodes[REVIEW], shapeAsOf(file, file.nodes[REVIEW], PILOT)]
    expect(drawn.style.fill).not.toBe(own.style.fill)
    const made = under(file, PILOT, CYLINDER).nodes[REVIEW]
    expect([made.kind, made.concept, made.style.fill]).toEqual(['cylinder', undefined, own.style.fill])
    expect(made).toEqual(produce(own, (shape) => void becoming([REVIEW], CYLINDER)({ ...file, nodes: { [REVIEW]: shape } })))
  })

  it('keeps the place where the phase in hand draws such a shape', () => {
    const file = phasesFixtureTurned()
    const elsewhere = { x: 120, z: 600 }
    file.nodes[REVIEW].later = [{ from: PILOT, concept: 'database', position: elsewhere }]
    expect(under(file, PILOT, CYLINDER).nodes[REVIEW].position).toEqual(elsewhere)
  })

  it('leaves a shape that is drawn as that already the very object, and lays nothing for a choice that is none', () => {
    const file = phasesFixtureTurned()
    const drawn = withShapesAsOf(file, PILOT)
    expect(produce(drawn, shapesBecome(file, PILOT, [REVIEW], { concept: 'database' }))).toBe(drawn)
    expect(produce(drawn, shapesBecome(file, PILOT, [REVIEW, 'no such shape'], { concept: 'no such shape' }))).toBe(drawn)
  })
})
