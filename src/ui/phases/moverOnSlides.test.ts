// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApp } from '../../commands/defs/testkit'
import { beginSlides, endSlides, nextSlide, slidesNow } from '../../commands/slides'
import type { ArchDocument, ID } from '../../model/types'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { shapeOnStage, withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { startHolding } from './hold'
import { usePhaseBar } from './store'
import { startWalking } from './walk'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/*
 * Presenting from the view Phases on the one example in which a shape stands elsewhere from a later phase on:
 * a slide is a phase, and the stage draws the first server of the western region where that phase has it.
 */

const MOVER = 'n_west_server_1'
const PUBLIC = 'n_west_public'
const PRIVATE = 'n_west_private'
const BALANCED = 'p_balanced'

const begin = (): void => beginSlides(Promise.resolve())
const inStore = (): ArchDocument => useDoc.getState().doc
const textOfDrawing = (): string => JSON.stringify(inStore())

/** Whether the stage draws one shape wholly inside another, by the place and the size that it gives each. */
function standsInside(shape: ID, zone: ID): boolean {
  const { nodes } = withShapesOnStage(inStore())
  const [inner, outer] = [nodes[shape], nodes[zone]]
  const reach = (of: typeof inner, along: 'x' | 'z'): [number, number] => {
    const half = (along === 'x' ? of.size.width : of.size.depth) / 2
    return [of.position[along] - half, of.position[along] + half]
  }
  return (['x', 'z'] as const).every((along) => reach(inner, along)[0] >= reach(outer, along)[0] && reach(inner, along)[1] <= reach(outer, along)[1])
}

interface Spot { x: number; z: number }

/** The subnets that hold the server on the stage, and where the stage draws it: asked with the whole drawing, as its lines are, and alone, as its body is. */
const onStage = (): { inPublic: boolean; inPrivate: boolean; at: Spot; alone: Spot } => ({
  inPublic: standsInside(MOVER, PUBLIC),
  inPrivate: standsInside(MOVER, PRIVATE),
  at: withShapesOnStage(inStore()).nodes[MOVER].position,
  alone: shapeOnStage(inStore(), inStore().nodes[MOVER]).position,
})

const home = (): Spot => inStore().nodes[MOVER].position
const moved = (): Spot => inStore().nodes[MOVER].later![0].position!
const inPublicAt = (at: Spot) => ({ inPublic: true, inPrivate: false, at, alone: at })
const inPrivateAt = (at: Spot) => ({ inPublic: false, inPrivate: true, at, alone: at })

beforeEach(() => {
  resetApp(loadSample('one-server-to-two-regions')!)
  useUI.setState({ appMode: 'factory', factoryView: 'phases', phaseAt: null, phaseHolds: null, shownNodeIds: null, shownBy: null })
  usePhaseBar.setState({ closing: false })
  startHolding()
  startWalking()
  return endSlides
})

describe('presenting the example in which the first server moves, from the view Phases', () => {
  it('has three slides, one a phase, named after the phases in their order', () => {
    begin()
    const slides = [slidesNow(), (nextSlide(), slidesNow()), (nextSlide(), slidesNow())]
    expect(slides.map(({ word, count, at, name }) => ({ word, count, at, name }))).toEqual([
      { word: 'phase', count: 3, at: 1, name: 'One server' },
      { word: 'phase', count: 3, at: 2, name: 'Balanced' },
      { word: 'phase', count: 3, at: 3, name: 'Two regions' },
    ])
  })

  it('draws the server inside the public subnet, where the drawing starts it, on slide 1', () => {
    begin()
    expect(slidesNow().at).toBe(1)
    expect(onStage()).toEqual(inPublicAt(home()))
  })

  it('draws it inside the private subnet, where the drawing moves it to, on slides 2 and 3', () => {
    begin()
    for (const slide of [2, 3]) {
      nextSlide()
      expect(slidesNow().at).toBe(slide)
      expect(onStage()).toEqual(inPrivateAt(moved()))
    }
  })

  it('draws it inside the public subnet again when the slides go back to slide 1', () => {
    begin()
    nextSlide()
    nextSlide()
    slidesNow().back()
    slidesNow().back()
    expect(slidesNow().at).toBe(1)
    expect(onStage()).toEqual(inPublicAt(home()))
  })

  it('begins on slide 2, with the server inside the private subnet, when the second phase is in hand', () => {
    useUI.getState().showPhase(BALANCED)
    begin()
    expect(slidesNow()).toMatchObject({ at: 2, name: 'Balanced' })
    expect(onStage()).toEqual(inPrivateAt(moved()))
  })

  it('writes nothing: when presenting has ended the drawing in the store reads as before and Undo has no step', () => {
    const before = textOfDrawing()
    begin()
    nextSlide()
    nextSlide()
    slidesNow().back()
    endSlides()
    expect(textOfDrawing()).toBe(before)
    expect(useDoc.getState().past).toEqual([])
  })
})
