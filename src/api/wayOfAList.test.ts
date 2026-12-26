import { describe, expect, it } from 'vitest'
import { observatory } from './testing/observatoryDrawing'
import type { ArchDocument, ID as DiagramId } from '../model/types'
import { resolveUiActions, UiActionError } from './view'
import type { UiAction } from './view'

/**
 * The way that a list of view commands leaves: the diagrams gone into from the main one down to the one on the
 * stage. A caller that hands the holder of the way it stands on finds the way at the end of the list in it, and
 * a closeDiagram then leads back along that way. The drawing is the observatory of ./testing/observatoryDrawing.ts: the drive
 * (g2) is opened by the annex of the main diagram and by the mount under the dome (g1).
 */

const DRAWING = observatory()

/** What the reader answers a caller that stands on this way: the actions, and the way that its holder bears after. */
function along(way: DiagramId[], list: object[], drawing: ArchDocument = DRAWING): { actions: UiAction[]; way: readonly string[] } {
  const held: { way: readonly string[] } = { way }
  return { actions: resolveUiActions(drawing, list, { along: held }), way: held.way }
}

/** The sentence with which a reading was refused. */
function refusal(read: () => unknown): string {
  try {
    read()
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  throw new Error('the list was read to its end')
}

const OPEN = (shape: string) => ({ type: 'openDiagram', shape })
const CLOSE = { type: 'closeDiagram' }
const SELECT = (shape: string) => ({ type: 'select', shapes: [shape] })

describe('the way that a list of view commands leaves', () => {
  it('comes out into the diagram that the way came from, where two shapes of two diagrams open one diagram', () => {
    // In through the mount under the dome: out under the dome, where the chair stands and the gate of the main diagram does not.
    expect(along(['g1', 'g2'], [CLOSE, SELECT('Chair')])).toEqual({ actions: [CLOSE, expect.objectContaining({ type: 'select', shapes: ['chair'] })], way: ['g1'] })
    // The gate is refused there as the reader refuses it to a tab that stands under the dome.
    const underTheDome = refusal(() => resolveUiActions(DRAWING, [SELECT('Gate')], { diagram: 'g1' }))
    expect(underTheDome).toContain('"Gate"')
    expect(refusal(() => along(['g1', 'g2'], [CLOSE, SELECT('Gate')]))).toBe(underTheDome.replace('actions[0]', 'actions[1]'))
    // In through the annex of the main diagram: out into the main diagram.
    expect(along(['g2'], [CLOSE, SELECT('Gate')]).way).toEqual([])
    // With no way handed the reader takes the first diagram that opens the drive, as before: the main one.
    expect(resolveUiActions(DRAWING, [CLOSE, SELECT('Gate')], { diagram: 'g2' })).toEqual([CLOSE, expect.objectContaining({ type: 'select', shapes: ['gate'] })])
  })

  it('says three diagrams for a list that ends three diagrams deep', () => {
    expect(along([], [OPEN('dome'), OPEN('Mount'), OPEN('gear'), SELECT('Anchor')]).way).toEqual(['g1', 'g2', 'g3'])
  })

  it('says the way that it began with for a list that opens and closes', () => {
    expect(along(['g1'], [OPEN('mount'), SELECT('Spring'), CLOSE]).way).toEqual(['g1'])
    expect(along([], [{ type: 'showAll' }]).way).toEqual([])
  })

  it('refuses a closeDiagram at the main diagram in the sentence that stands for it', () => {
    expect(refusal(() => along(['g1'], [CLOSE, CLOSE]))).toBe(refusal(() => resolveUiActions(DRAWING, [CLOSE, CLOSE], { diagram: 'g1' })))
    expect(refusal(() => along([], [CLOSE]))).toBe(refusal(() => resolveUiActions(DRAWING, [CLOSE])))
  })

  it('answers a way through a diagram that the drawing does not hold as it answers such a diagram on the stage', () => {
    const asTheStage = refusal(() => resolveUiActions(DRAWING, [{ type: 'showAll' }], { diagram: 'attic' }))
    expect(asTheStage).toContain('"diagram" "attic" is not a sub-diagram of this document.')
    expect(refusal(() => along(['g1', 'attic'], [{ type: 'showAll' }]))).toBe(asTheStage)
    expect(refusal(() => along(['attic', 'g1'], [{ type: 'showAll' }]))).toBe(asTheStage)
  })

  it('says the way that the page walks to a shape that is named of another diagram', () => {
    // Under the dome, the anchor of the clockwork is named: the shortest way there is through the annex and the gear.
    expect(along(['g1'], [{ type: 'breakpoint', do: 'set', shape: 'Anchor' }])).toEqual({ actions: [{ type: 'breakpoint', do: 'set', shape: 'anchor' }], way: ['g2', 'g3'] })
    // And from the clockwork a shape of the main diagram: the way is empty.
    expect(along(['g2', 'g3'], [{ type: 'playback', do: 'pause', pick: 'Gate' }]).way).toEqual([])
  })

  it('refuses a going into the diagram on the stage, or into one that the way came through: the stage does not go into a diagram that is open', () => {
    // A shape of the drive opens the diagram under the dome, which lies above the drive; the chair under the dome opens that diagram itself.
    const turnsBack = observatory()
    turnsBack.diagrams!.g2.nodes.spring.explodesTo = 'g1'
    turnsBack.diagrams!.g1.nodes.chair.explodesTo = 'g1'
    const OPEN_ALREADY = 'the diagram inside this shape is open already: the stage shows it or came through it, and a diagram is not gone into twice.'
    expect(refusal(() => along(['g1'], [OPEN('chair')], turnsBack))).toBe(`actions[0] (openDiagram): ${OPEN_ALREADY}`)
    expect(refusal(() => along([], [OPEN('dome'), OPEN('mount'), OPEN('spring')], turnsBack))).toBe(`actions[2] (openDiagram): ${OPEN_ALREADY}`)
    // A tab hands no way and is answered as before: its page says what became of the action.
    expect(resolveUiActions(turnsBack, [OPEN('chair')], { diagram: 'g1' })).toEqual([{ type: 'openDiagram', shape: 'chair' }])
  })

  it('reads a diagram of the way by its name as by its id, and says ids', () => {
    expect(along(['Under the dome'], [OPEN('mount')]).way).toEqual(['g1', 'g2'])
  })
})
