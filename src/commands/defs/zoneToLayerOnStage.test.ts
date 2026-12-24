// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createLayer, createNode } from '../../model/defaults'
import { zonePassengers } from '../../model/lineUp'
import { thereIn } from '../../model/phases'
import { FIXTURE_PHASES } from '../../model/phasesFixture'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { moveToLayer } from '../../ui/inspector/edits'
import { movedSelectionMessage } from '../../ui/layers/layerMath'
import { moveSelectionTo } from '../../ui/layers/layerOps'
import { endBurst } from '../burst'
import { pressPhase } from '../phaseShownTestkit'
import { runCommand } from '../registry'
import { BY_THE_FILE, HONEST_DRAWINGS, LINE, QUAY, QUAY_TAKES, quayFixture, quayOfNoPhase, quayWithoutLater, SPARE, SPENT, stageAtRest } from '../zoneQuayTestkit'
import type { HonestDrawing } from '../zoneQuayTestkit'
import { registerAllCommands } from './index'
import { doc, resetApp, select, toasts } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES

const LOFT = 'l_loft'

/** The doors of a move of the selection to another layer, each sending it from the line to the loft above. */
const DOORS: Array<[string, () => void]> = [
  ['the key that sends a selection one layer up', () => runCommand('layer.sendUp')],
  ['the menu of a layer in the list of layers', () => moveSelectionTo(LOFT)],
  ['the options, the bar over a selection and the right-click menu', () => moveToLayer(useUI.getState().selection.nodeIds, LOFT)],
]

/** Opens that drawing with a layer "Loft" above its line, its shapes selected, that phase pressed (null: no phase) and the list of layers closed, so that every door says its sentence in a message. */
function open(file: ArchDocument, phase: ID | null, { lay, selected, stage }: HonestDrawing = HONEST_DRAWINGS[0]): ArchDocument {
  lay?.(file)
  file.layers.push(createLayer('Loft', file.layers.length, LOFT))
  resetApp(file)
  useUI.setState({ shownNodeIds: null, activeLayerId: LINE, panels: { layers: false, inspector: true } })
  select(selected)
  pressPhase(phase)
  stage?.()
  endBurst()
  return doc()
}

const sorted = (ids: readonly ID[]): ID[] => [...ids].sort()
/** The shapes of `was` that stand on another layer now. */
const sentSince = (was: ArchDocument): ID[] => sorted(Object.keys(was.nodes).filter((id) => doc().nodes[id].layerId !== was.nodes[id].layerId))

afterEach(() => {
  stageAtRest()
  pressPhase(null)
})

describe.each(DOORS)('a move to another layer by %s', (_door, send) => {
  it.each([PILOT, SCALE])('with the later phase %s shown takes the quay with the shapes that the phase draws in it, counts them, and one Undo gives back the document', (phase) => {
    const was = open(quayFixture(), phase)
    send()
    endBurst()
    const { sent } = QUAY_TAKES[phase]
    expect(sentSince(was)).toEqual(sorted(sent))
    for (const id of sent) expect(doc().nodes[id].layerId, id).toBe(LOFT)
    expect(toasts().at(-1)).toBe(movedSelectionMessage(sent.length, 'Loft'))
    expect(useDoc.getState().past.length).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toBe(was)
  })

  it('takes along, unseen, what the phase in hand has gone and what comes in after it, so the first phase draws both in the quay on the new layer', () => {
    const was = open(quayFixture(), PILOT)
    send()
    expect(sentSince(was)).toEqual(expect.arrayContaining([SPENT, SPARE]))
    expect(zonePassengers(doc(), [QUAY])).toEqual(expect.arrayContaining([SPENT, SPARE]))
  })

  it.each([PILOT, SCALE])('asks the file where a shape that the phase %s has gone stood: in the quay it goes, beside the quay it stays', (phase) => {
    const [HUSK, SHED] = ['n_husk', 'n_shed']
    const lay = (file: ArchDocument): void => {
      file.nodes[HUSK] = { ...createNode({ id: HUSK, kind: 'box', label: HUSK, layerId: LINE, x: -250, z: 1900 }), until: PILOT }
      file.nodes[SHED] = { ...createNode({ id: SHED, kind: 'box', label: SHED, layerId: LINE, x: 800, z: 1900 }), until: PILOT }
    }
    const was = open(quayFixture(), phase, { name: 'two shapes gone by the pilot', lay, selected: [QUAY] })
    send()
    expect(sentSince(was)).toEqual(sorted([...QUAY_TAKES[phase].sent, HUSK]))
    expect(doc().nodes[SHED]).toBe(was.nodes[SHED])
  })

  it.each(HONEST_DRAWINGS)('as before, to the letter: $name', (drawing) => {
    for (const [fixture, phase] of [
      [quayFixture, null],
      [quayFixture, TODAY],
      [quayOfNoPhase, null],
    ] as const) {
      const was = open(fixture(), phase, drawing)
      const byTheFile = BY_THE_FILE.sent(was, drawing.selected)
      send()
      expect(sentSince(was), `${fixture.name} ${phase}`).toEqual(sorted(byTheFile))
    }
  })

  it('on a drawing in which no shape says a later place or size takes what the file has in the quay, with what the phase in hand has gone', () => {
    for (const phase of [PILOT, SCALE]) {
      const was = open(quayWithoutLater(), phase)
      const byTheFile = BY_THE_FILE.sent(was, [QUAY])
      expect(byTheFile, phase).toContain(SPENT)
      send()
      expect(sentSince(was), phase).toEqual(sorted(byTheFile))
    }
  })

  it('reads the places of the file while a later phase holds the stage and is not in hand, as a move of a zone does', () => {
    const was = open(quayFixture(), null)
    useUI.getState().holdPhase({ phase: PILOT, ...thereIn(was, PILOT, null) })
    const byTheFile = BY_THE_FILE.sent(was, [QUAY])
    send()
    expect(sentSince(was)).toEqual(sorted(byTheFile))
  })
})
