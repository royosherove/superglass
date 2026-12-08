// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { PHASE_KEY, phaseRemembered, rememberPhase } from './remembered'

beforeEach(() => sessionStorage.clear())

describe('the phase in hand, kept for this tab', () => {
  it('keeps a phase by the drawing’s id and forgets it when all phases show at once', () => {
    expect(phaseRemembered('d1')).toBeNull()
    rememberPhase('d1', 'pilot')
    rememberPhase('d2', 'scale')
    expect(phaseRemembered('d1')).toBe('pilot')
    expect(phaseRemembered('d2')).toBe('scale')
    rememberPhase('d1', null)
    expect(phaseRemembered('d1')).toBeNull()
    expect(phaseRemembered('d2')).toBe('scale')
    rememberPhase('d2', null)
    expect(sessionStorage.getItem(PHASE_KEY)).toBeNull()
  })

  it('keeps the twenty drawings looked at last', () => {
    for (let n = 1; n <= 21; n += 1) rememberPhase(`d${n}`, 'pilot')
    expect(phaseRemembered('d1')).toBeNull()
    expect(phaseRemembered('d2')).toBe('pilot')
    rememberPhase('d2', 'scale')
    rememberPhase('d22', 'pilot')
    expect(phaseRemembered('d2')).toBe('scale')
    expect(phaseRemembered('d3')).toBeNull()
  })

  it('reads what is not its own writing as nothing kept', () => {
    sessionStorage.setItem(PHASE_KEY, '{"d1":"pilot"}')
    expect(phaseRemembered('d1')).toBeNull()
    sessionStorage.setItem(PHASE_KEY, 'not json')
    expect(phaseRemembered('d1')).toBeNull()
  })
})
