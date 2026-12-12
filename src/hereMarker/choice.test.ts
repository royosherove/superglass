import { describe, expect, it } from 'vitest'
import { APPEARS, areDefaults, DEFAULT_MARKER, PULSES, read, SHAPES, SHOWN, SIZES, withChoice } from './choice'
import type { Marker } from './choice'

const CHOSEN: Marker = { shown: 'never', shape: 'arrow', colour: '#cc79a7', size: 'large', pulses: 'off', appears: 'going' }

describe('the marker as a person chose it', () => {
  it('is, until a person chooses, a drop of the middle size in the colour of the selection that shows always and hops as it arrives', () => {
    expect(DEFAULT_MARKER).toEqual({ shown: 'always', shape: 'drop', colour: 'auto', size: 'medium', pulses: 'arriving', appears: 'selecting' })
    expect(areDefaults(DEFAULT_MARKER)).toBe(true)
  })

  it('offers three ways to pulse: as it arrives, for as long as it shows, never', () => {
    expect(PULSES).toEqual(['arriving', 'showing', 'off'])
  })

  it('offers two moments to appear: whenever something is selected, and after a going', () => {
    expect(APPEARS).toEqual(['selecting', 'going'])
  })

  it('reads a choice kept before the marker could wait for a going whole, with that field at its default', () => {
    expect(read({ shown: 'never', shape: 'arrow', colour: '#cc79a7', size: 'large', pulses: 'off' })).toEqual({ ...CHOSEN, appears: 'selecting' })
  })

  it('reads every value each field offers', () => {
    for (const shown of SHOWN) expect(read({ shown }).shown).toBe(shown)
    for (const shape of SHAPES) expect(read({ shape }).shape).toBe(shape)
    for (const size of SIZES) expect(read({ size }).size).toBe(size)
    for (const pulses of PULSES) expect(read({ pulses }).pulses).toBe(pulses)
    for (const appears of APPEARS) expect(read({ appears }).appears).toBe(appears)
    expect(read({ colour: 'auto' }).colour).toBe('auto')
  })

  it('reads a kept choice back as it was kept', () => {
    expect(read(JSON.parse(JSON.stringify(CHOSEN)))).toEqual(CHOSEN)
  })

  it('reads a colour of the person\'s own as one code, whatever its capitals or the space round it', () => {
    expect(read({ colour: ' #CC79A7 ' }).colour).toBe('#cc79a7')
    expect(read({ colour: '#0AF' }).colour).toBe('#0af')
  })

  it('gives a field with an unknown value its default, and the other fields keep theirs', () => {
    const unknown: Record<keyof Marker, unknown> = { shown: 'going', shape: 'ring', colour: 'red', size: 'huge', pulses: 'always', appears: 'never' }
    for (const field of Object.keys(unknown) as (keyof Marker)[]) {
      const kept = read({ ...CHOSEN, [field]: unknown[field] })
      expect(kept).toEqual({ ...CHOSEN, [field]: DEFAULT_MARKER[field] })
    }
  })

  it('gives a missing field its default and leaves out a field it does not know', () => {
    expect(read({ shape: 'pin', later: true })).toEqual({ ...DEFAULT_MARKER, shape: 'pin' })
  })

  it('reads the defaults from what is no kept choice at all', () => {
    for (const kept of [null, undefined, 'drop', 7, []]) expect(read(kept)).toEqual(DEFAULT_MARKER)
  })

  it('knows a choice from the defaults by any one field', () => {
    for (const field of Object.keys(CHOSEN) as (keyof Marker)[]) expect(areDefaults(withChoice(DEFAULT_MARKER, field, CHOSEN[field]))).toBe(false)
  })

  it('changes the one field chosen and no other', () => {
    expect(withChoice(CHOSEN, 'shape', 'pin')).toEqual({ ...CHOSEN, shape: 'pin' })
  })

  it('answers the same choice where the field already says so, so that who compares it sees no change', () => {
    expect(withChoice(CHOSEN, 'size', 'large')).toBe(CHOSEN)
  })
})
