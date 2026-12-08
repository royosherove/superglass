// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { registerSlides } from '../../../commands/slides'
import { factoryViewParts } from '../slots'
import { viewHasTab, viewMotion } from '../views'
import './index'

vi.mock('../../../commands/slides', async (original) => ({ ...(await original<typeof import('../../../commands/slides')>()), registerSlides: vi.fn() }))

describe('the registration of the view "Phases"', () => {
  it('is on the strip with a card, needs no run, has no side tab and plays the lead where a run is on the stage', () => {
    const parts = factoryViewParts('phases')
    expect(parts.Card).toBeDefined()
    expect(viewHasTab('phases')).toBe(true)
    expect([parts.part, parts.needsRun, parts.Panel]).toEqual(['lead', undefined, undefined])
    expect(viewMotion('phases')).toBe('beats')
  })

  it('registers no maker of slides: Present from the view is the phases\' own walk, and a second maker would replace it', () => {
    expect(registerSlides).not.toHaveBeenCalled()
  })
})
