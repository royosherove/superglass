// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApp, sampleDocument } from '../../commands/defs/testkit'
import { beginSlides, endSlides, nextSlide, onLastSlideHeld, onSlideInHandChanged, slidesNow } from '../../commands/slides'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { useUI } from '../../store/uiStore'
import { presentingLine } from '../modes/words'
import { registerClosingSlide, registerPhaseFact } from './barParts'
import { startHolding } from './hold'
import { usePhaseBar } from './store'
import { startWalking } from './walk'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/* Presenting from the view Phases on the model's fixture (Today, Pilot, Scale): a slide is a phase. */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const inHand = (): string | null => useUI.getState().phaseAt
const begin = (): void => beginSlides(Promise.resolve())

beforeEach(() => {
  resetApp(phasesFixture())
  useUI.setState({ appMode: 'factory', factoryView: 'phases', phaseAt: null, phaseHolds: null, shownNodeIds: null, shownBy: null })
  usePhaseBar.setState({ closing: false })
  startHolding()
  startWalking()
  return endSlides
})

it('says the closing slide by its registered name and not as a phase, and tells the line the moment it comes and goes', () => {
  const take = registerClosingSlide('Roadmap', () => null)
  const told = vi.fn()
  const stop = onSlideInHandChanged(told)
  useUI.getState().showPhase(SCALE)
  begin()
  nextSlide()
  expect(told).toHaveBeenCalledTimes(1)
  expect(presentingLine('Three phases', slidesNow(), '', 'Home')).toBe('Presenting “Three phases”. Roadmap, after the last phase.')
  slidesNow().back()
  expect(told).toHaveBeenCalledTimes(2)
  expect(presentingLine('Three phases', slidesNow(), '', 'Home')).toContain('phase 3 of 3, the last: “Scale”')
  stop()
  take()
})

describe('presenting from the view Phases walks the phases', () => {
  it('begins on the first phase when none is in hand, and on the phase in hand when one is', () => {
    begin()
    expect(inHand()).toBe(TODAY)
    expect(slidesNow()).toMatchObject({ word: 'phase', count: 3, at: 1, name: 'Today', canGoBack: false, canGoOn: true, empty: false })
    endSlides()
    useUI.getState().showPhase(PILOT)
    begin()
    expect(inHand()).toBe(PILOT)
    expect(slidesNow()).toMatchObject({ at: 2, name: 'Pilot', canGoBack: true })
  })

  it('goes on phase by phase, holds on the last and says so, goes back and to the first', () => {
    const held = vi.fn()
    const stop = onLastSlideHeld(held)
    begin()
    nextSlide()
    expect(inHand()).toBe(PILOT)
    nextSlide()
    expect(inHand()).toBe(SCALE)
    expect(slidesNow()).toMatchObject({ at: 3, name: 'Scale', canGoOn: false })
    nextSlide()
    expect(inHand()).toBe(SCALE)
    expect(held).toHaveBeenCalledTimes(1)
    slidesNow().back()
    expect(inHand()).toBe(PILOT)
    slidesNow().first()
    expect(inHand()).toBe(TODAY)
    stop()
  })

  it('shows the closing slide after the last phase where one is registered, holds there, and "back" leaves it', () => {
    const take = registerClosingSlide('Roadmap', () => null)
    useUI.getState().showPhase(SCALE)
    begin()
    expect(slidesNow().canGoOn).toBe(true)
    nextSlide()
    expect(usePhaseBar.getState().closing).toBe(true)
    expect(slidesNow()).toMatchObject({ canGoOn: false, canGoBack: true })
    slidesNow().back()
    expect(usePhaseBar.getState().closing).toBe(false)
    expect(inHand()).toBe(SCALE)
    nextSlide()
    endSlides()
    expect(usePhaseBar.getState().closing).toBe(false)
    expect(inHand()).toBe(SCALE)
    take()
  })

  it('goes to the phase of a number and takes the closing slide down; a number with no phase moves nothing', () => {
    const take = registerClosingSlide('Roadmap', () => null)
    useUI.getState().showPhase(SCALE)
    begin()
    nextSlide()
    expect(usePhaseBar.getState().closing).toBe(true)
    expect(slidesNow().to(2)).toBe(true)
    expect([inHand(), usePhaseBar.getState().closing]).toEqual([PILOT, false])
    for (const none of [0, 4, 1.5]) expect(slidesNow().to(none)).toBe(false)
    expect(inHand()).toBe(PILOT)
    take()
  })

  it('says the phase’s one fact where a teller is registered, and none on the closing slide', () => {
    const take = registerPhaseFact((phase) => ({ say: phase === TODAY ? 'Done 16 a day' : 'Done 42 a day' }))
    begin()
    expect(slidesNow().fact).toBe('Done 16 a day')
    nextSlide()
    expect(slidesNow().fact).toBe('Done 42 a day')
    take()
    expect(slidesNow().fact).toBeUndefined()
  })

  it('walks the phases from the view Phases alone, and leaves the slides to the story from every other view, Build too, and on a drawing with fewer than two phases', () => {
    useUI.setState({ factoryView: 'story' })
    expect(slidesNow().word).toBe('step')
    useUI.setState({ factoryView: 'build' })
    expect(slidesNow().word).toBe('step')
    useUI.setState({ factoryView: 'phases' })
    expect(slidesNow().word).toBe('phase')
    resetApp(sampleDocument())
    expect(slidesNow().word).toBe('step')
  })
})
