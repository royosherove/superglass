// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { planSend } from '../../commands/layerSend'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { CASK, HONEST_DRAWINGS, LINE, QUAY, QUAY_TAKES, quayFixture, quayOfNoPhase, SPARE, SPENT, stageAtRest } from '../../commands/zoneQuayTestkit'
import type { HonestDrawing } from '../../commands/zoneQuayTestkit'
import { createLayer } from '../../model/defaults'
import { FIXTURE_PHASES } from '../../model/phasesFixture'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { moveSet } from '../interaction/zones'
import { resetLayerMotion, travelsNow } from '../layerMotion/motion'
import { LayerSheets } from '../LayerSheets'
import { actIsOver } from '../stage/sheets/pulseTesting'
import { useLayerCarry } from './carry'
import { CarryPlate } from './CarryPlate'
import { landingsOf, ringAt } from './plates'
import { mountOnStage } from './testing'
import type { TestStage } from './testing'

/**
 * What the stage draws of a carried zone while a phase is shown, by the real components on a stage with no
 * graphics card behind it: the outlines from the carry's store alone, the quay of the kit
 * (commands/zoneQuayTestkit.ts) held one floor up, toward a layer "Loft" above its line; and the marks of the
 * shapes on their way once they are sent there.
 */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES

let stage: TestStage

const doc = () => useDoc.getState().doc

const LOFT = 'l_loft'

/** Opens that drawing with a layer "Loft" above its line, the quay selected and that phase pressed (null: no phase). */
function open(file: ArchDocument, phase: ID | null, { lay, stage: tell }: HonestDrawing = HONEST_DRAWINGS[0]): void {
  lay?.(file)
  file.layers.push(createLayer('Loft', file.layers.length, LOFT))
  useDoc.getState().setDocument(file)
  useUI.setState({ viewMode: '3d', activeLayerId: LINE, shownNodeIds: null, selection: { nodeIds: [QUAY], edgeIds: [] } })
  pressPhase(phase)
  tell?.()
}

/** Opens that drawing and shows the quay held one floor up with those shapes. */
function hold(file: ArchDocument, phase: ID | null, carried: (file: ArchDocument) => readonly ID[], drawing?: HonestDrawing): ArchDocument {
  open(file, phase, drawing)
  const ids = [...carried(doc())]
  const plan = planSend(doc(), ids, 1, [QUAY])
  if (!plan) throw new Error('no shape may move')
  useLayerCarry.setState({ carry: { nodeId: QUAY, plan, wordsAt: { x: 0, y: 240, z: 2000 }, carried: ids } })
  stage = mountOnStage(<CarryPlate />)
  stage.frame()
  return doc()
}

/** What the carry took before a later phase was asked: what stands in the quay by the file and is shown. */
const byTheFile = (file: ArchDocument): ID[] => moveSet(file, [QUAY], true).filter(isNodeShown)

afterEach(() => {
  stage.unmount()
  act(() => useLayerCarry.setState({ carry: null }))
  stageAtRest()
  pressPhase(null)
  resetLayerMotion()
  vi.restoreAllMocks()
})

type Point = [number, number, number]

/** The corners of every outline on the stage, in the order they are drawn. */
function outlines(): Point[][] {
  const lines = stage.named('carry-outline') as unknown as Array<{ geometry: { attributes: { instanceStart: { data: { array: ArrayLike<number> } } } } }>
  return lines.map((line) => {
    const ends = Array.from(line.geometry.attributes.instanceStart.data.array)
    // Each stretch of the line is its two ends, one after the other: the corners are the first ends.
    return Array.from({ length: ends.length / 6 }, (_, at): Point => [ends[at * 6], ends[at * 6 + 1], ends[at * 6 + 2]])
  })
}

/** The middle of an outline on its sheet, with how wide it is. */
function reach(corners: Point[]): { x: number; z: number; width: number } {
  const xs = corners.map(([x]) => x)
  const zs = corners.map(([, , z]) => z)
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, width: Math.max(...xs) - Math.min(...xs) }
}

/** The outlines that the file gives the shapes of the carry in hand, as numbers of a drawn line. */
function outlinesOfTheFile(file: ArchDocument): Point[][] {
  const { plan, carried } = useLayerCarry.getState().carry!
  return landingsOf(file, plan, carried).map(({ id, height }) => ringAt(file.nodes[id], height).map(([x, y, z]): Point => [Math.fround(x), Math.fround(y), Math.fround(z)]))
}

describe('the outlines of a carried zone while a phase is shown', () => {
  it.each([
    [PILOT, 4],
    [SCALE, 5],
  ])('under the later phase %s stand for the carried shapes that the stage draws, and for none that goes along unseen', (phase, drawn) => {
    const file = hold(quayFixture(), phase, () => QUAY_TAKES[phase].sent)
    const unseen = QUAY_TAKES[phase].sent.filter((id) => !isNodeShown(id))
    expect(unseen).toEqual(phase === PILOT ? [SPENT, SPARE] : [SPENT])
    expect(outlines()).toHaveLength(drawn)
    const middles = outlines().map((corners) => [reach(corners).x, reach(corners).z])
    for (const id of unseen) expect(middles, id).not.toContainEqual([file.nodes[id].position.x, file.nodes[id].position.z])
  })

  it('with the first phase shown stand for the carried shapes that the stage draws, and for none that comes in with a later phase', () => {
    const file = hold(quayFixture(), TODAY, (drawing) => [...byTheFile(drawing), SPARE])
    expect(isNodeShown(SPARE)).toBe(false)
    expect(outlines()).toHaveLength(byTheFile(file).length)
    expect(outlines().map((corners) => [reach(corners).x, reach(corners).z])).not.toContainEqual([file.nodes[SPARE].position.x, file.nodes[SPARE].position.z])
  })

  it.each([
    ['with no phase', quayFixture, null, HONEST_DRAWINGS[0]],
    ['with the first phase in hand', quayFixture, TODAY, HONEST_DRAWINGS[0]],
    ['on a drawing that has no phases', quayOfNoPhase, null, HONEST_DRAWINGS[0]],
    ['while a story is told', quayFixture, null, HONEST_DRAWINGS.find((drawing) => drawing.name === 'a story that is told')!],
  ] as const)('%s stand where the file has the shapes', (_name, fixture, phase, drawing) => {
    const file = hold(fixture(), phase, byTheFile, drawing)
    expect(outlines().length).toBeGreaterThan(1)
    expect(outlines()).toEqual(outlinesOfTheFile(file).map((ring) => [...ring]))
  })
})

describe('where the outlines stand under a later phase', () => {
  it('each stands where the phase draws its shape, as wide as the phase draws it', () => {
    const file = hold(quayFixture(), PILOT, () => QUAY_TAKES[PILOT].sent)
    const [quay, ...others] = outlines().map(reach)
    expect([file.nodes[QUAY].position.x, file.nodes[QUAY].size.width, file.nodes[CASK].position.x]).toEqual([0, 600, 1500])
    expect(quay).toEqual({ x: 400, z: 2000, width: 1000 })
    expect(others.map(({ x, z }) => [x, z])).toContainEqual([700, 2100])
  })
})

describe('the marks of a carried zone on its way to the layer that takes it', () => {
  it('stand for the shapes that the stage draws, and for none that goes along unseen', async () => {
    vi.spyOn(performance, 'now').mockImplementation(() => 1000)
    open(quayFixture(), PILOT)
    const { sent } = QUAY_TAKES[PILOT]
    stage = mountOnStage(<LayerSheets />)
    await act(async () => {
      useDoc.getState().moveNodesToLayer(sent, LOFT)
      await actIsOver()
    })
    stage.frame()
    expect([...travelsNow()].sort()).toEqual([...sent].sort())
    expect(stage.named('travel-outline')).toHaveLength(sent.filter(isNodeShown).length)
    expect(sent.filter(isNodeShown)).toHaveLength(4)
  })
})
