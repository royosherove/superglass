// @vitest-environment jsdom
import { produce } from 'immer'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME, defaultShapeTheme } from '../../art/registry'
import { phasesOf, shapeAsOf, withShapesAsOf } from '../../model/phases'
import { FIXTURE_PHASES, phasesFixture, phasesFixtureMoved, phasesFixtureTurned } from '../../model/phasesFixture'
import { becoming } from '../../model/testing/phaseEdits'
import { applyShapeTheme } from '../../model/themes'
import type { ArchDocument, ID, KindChoice, LaterShape, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { readAgain, READ_AS_WRITTEN } from '../../testing/readAgain'
import { changeShapeTo } from '../../ui/turnInto/change'
import { entryOf, offered } from '../../ui/wrap/chooser'
import { pressPhase } from '../phaseShownTestkit'
import { runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, resetApp, select } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())

/*
 * A change of shape made with a later phase shown, through the two doors a person has: a row of "Change shape…"
 * and a command "Change shape to". The drawing: "Today", "Pilot" and "Scale"; "Ticket", "Build" and "Review"
 * are shapes of "Today".
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const REVIEW = 'n_review'
const THREE = ['n_ticket', 'n_build', REVIEW]

afterEach(() => pressPhase(null))

interface Door {
  choice: KindChoice
  change: () => void
}

/** The row of that ready-made shape in the list of "Change shape…", chosen. */
function chooseRow(concept: string): void {
  const theme = doc().settings.shapeTheme
  const row = entryOf(offered(theme, false, []), { concept }, theme)
  if (row) changeShapeTo(row)
}

const DOORS: ReadonlyArray<readonly [string, Door]> = [
  ['a row of "Change shape…"', { choice: { concept: 'queue' }, change: () => chooseRow('queue') }],
  ['the command "Change shape to cylinder"', { choice: { kind: 'cylinder' }, change: () => void runCommand('style.shape.cylinder') }],
]

const withoutLater = ({ later: _said, ...shape }: NodeItem): Omit<NodeItem, 'later'> => shape
/** Every shape as that phase draws it. */
const drawnIn = (drawing: ArchDocument, phase: ID): Array<Omit<NodeItem, 'later'>> => Object.values(withShapesAsOf(drawing, phase).nodes).map(withoutLater)

const DRAWINGS = [
  ['a drawing that says nothing of later phases', phasesFixture],
  ['a drawing in which "Review" is another shape from "Pilot" on', phasesFixtureTurned],
  ['a drawing in which "Review" stands elsewhere from "Pilot" on', phasesFixtureMoved],
] as const
const PHASES = [
  ['"Pilot"', PILOT],
  ['"Scale"', SCALE],
] as const

/** Every drawing under every later phase, for one shape and for three. */
const LAW_ROWS = DRAWINGS.flatMap(([drawingName, drawing]) => PHASES.flatMap(([phaseName, phase]) => [[REVIEW], THREE].map((ids) => [drawingName, phaseName, ids, drawing, phase] as const)))

/**
 * That drawing without what these shapes say they ARE from that very phase on: a change of shape made with the
 * phase shown takes the place of that word, so it is laid on what the phase before draws, where this phase
 * draws it.
 */
function withoutSortFrom(drawing: ArchDocument, ids: readonly ID[], phase: ID): ArchDocument {
  return produce(drawing, (draft) => {
    for (const id of ids) {
      const shape = draft.nodes[id]
      const kept = (shape.later ?? []).flatMap((entry) => {
        if (entry.from !== phase) return [entry]
        const { concept: _concept, kind: _kind, ...rest } = entry as LaterShape & { concept?: string; kind?: string }
        return Object.keys(rest).length > 1 ? [rest as LaterShape] : []
      })
      if (kept.length > 0) shape.later = kept
      else delete shape.later
    }
  })
}

describe.each(DOORS)('%s with a later phase shown', (_door, { choice, change }) => {
  describe.each([
    ['the classic shape theme', CLASSIC_THEME],
    ['a shape theme with pictures', defaultShapeTheme()],
  ])('in %s', (_theme, theme) => {
    it.each(LAW_ROWS)('on %s under %s: every earlier phase draws every shape as it did, the phase shown draws %j as the change alone leaves them, and the file differs only in what they say of later phases', (_drawing, _name, ids, drawing, phase) => {
      resetApp(applyShapeTheme(drawing(), theme))
      pressPhase(phase)
      select(ids)
      const before = doc()
      change()
      const after = doc()
      const phases = phasesOf(after).map(({ id }) => id)
      for (const earlier of phases.slice(0, phases.indexOf(phase))) expect(drawnIn(after, earlier), earlier).toEqual(drawnIn(before, earlier))
      const alone = produce(withShapesAsOf(withoutSortFrom(before, ids, phase), phase), becoming(ids, choice))
      for (const id of ids) expect(withoutLater(shapeAsOf(after, after.nodes[id], phase)), id).toEqual(withoutLater(alone.nodes[id]))
      for (const [id, shape] of Object.entries(after.nodes)) {
        if (ids.includes(id)) expect(withoutLater(shape), id).toEqual(withoutLater(before.nodes[id]))
        else expect(shape, id).toBe(before.nodes[id])
      }
      expect(readAgain(after)).toMatchObject(READ_AS_WRITTEN)
      expect(useDoc.getState().past).toEqual([before])
    })
  })

  it('a later phase that says a change of its own keeps it, and one that says none follows', () => {
    const drawing = phasesFixture()
    drawing.nodes[REVIEW].later = [{ from: SCALE, concept: 'database' }]
    resetApp(drawing)
    pressPhase(PILOT)
    select(['n_build', REVIEW])
    change()
    const sortIn = (id: ID, phase: ID): KindChoice => {
      const { concept, kind } = shapeAsOf(doc(), doc().nodes[id], phase)
      return concept === undefined ? { kind } : { concept }
    }
    expect(sortIn(REVIEW, SCALE)).toEqual({ concept: 'database' })
    expect(sortIn(REVIEW, PILOT)).toEqual(choice)
    expect(sortIn('n_build', SCALE)).toEqual(choice)
  })

  it('leaves the colours of every earlier phase where the phase shown already made the shape another ready-made shape', () => {
    resetApp(phasesFixtureTurned())
    pressPhase(PILOT)
    select([REVIEW])
    const before = doc()
    const fill = before.nodes[REVIEW].style.fill
    expect(shapeAsOf(before, before.nodes[REVIEW], PILOT).style.fill).not.toBe(fill)
    change()
    const after = doc()
    expect(after.nodes[REVIEW].later).toEqual([{ from: PILOT, ...choice }])
    expect(after.nodes[REVIEW].style).toEqual(before.nodes[REVIEW].style)
    expect(shapeAsOf(after, after.nodes[REVIEW], TODAY).style.fill).toBe(fill)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
    useDoc.getState().redo()
    expect(doc()).toEqual(after)
  })

  it.each([
    ['no phase', null],
    ['the first phase', TODAY],
  ])('with %s in hand changes the shape of the file, as it always did', (_name, phase) => {
    resetApp(phasesFixture())
    pressPhase(phase)
    select(THREE)
    const before = doc()
    change()
    expect(doc()).toEqual(produce(before, becoming(THREE, choice)))
    expect(useDoc.getState().past).toEqual([before])
  })

  it('is undone by one Undo and laid again by one Redo, to the byte', () => {
    resetApp(phasesFixtureTurned())
    pressPhase(SCALE)
    select(THREE)
    const before = doc()
    change()
    const made = doc()
    useDoc.getState().undo()
    expect(doc()).toBe(before)
    useDoc.getState().redo()
    expect(doc()).toEqual(made)
  })
})
