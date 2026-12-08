import { describe, expect, it } from 'vitest'
import type { PlacingSpec } from '../../store/uiStore'
import { keepArmed, pressKeepsArmed, staysArmed } from './armed'

describe('a shape that stays armed', () => {
  it('is the very spec that was kept, not another that says the same', () => {
    const kept: PlacingSpec = { concept: 'orchestrator' }
    const again: PlacingSpec = { concept: 'orchestrator' }
    keepArmed(kept)
    expect(staysArmed(kept)).toBe(true)
    expect(staysArmed(again)).toBe(false)
  })

  it('is a spec that says so itself: the flag whoever armed it set in the store', () => {
    expect(staysArmed({ concept: 'orchestrator', keep: true })).toBe(true)
    expect(staysArmed({ concept: 'orchestrator', keep: false })).toBe(false)
  })

  it('is not what a spec is until it is kept, and nothing is armed to stay when nothing is armed', () => {
    expect(staysArmed({ kind: 'box' })).toBe(false)
    expect(staysArmed(null)).toBe(false)
  })
})

describe('the press that keeps what it arms armed', () => {
  const press = { primary: true, onButton: true, shift: true }

  it('is a primary press with Shift held on something button-like', () => {
    expect(pressKeepsArmed(press)).toBe(true)
  })

  it('is not a press without Shift, one off a button, or one that is not the primary press', () => {
    expect(pressKeepsArmed({ ...press, shift: false })).toBe(false)
    expect(pressKeepsArmed({ ...press, onButton: false })).toBe(false)
    expect(pressKeepsArmed({ ...press, primary: false })).toBe(false)
  })
})
