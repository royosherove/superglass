import { describe, expect, it } from 'vitest'
import { createDocument } from './defaults'
import { labelFloats } from './labelFloats'

describe('whether the names of a drawing float', () => {
  const doc = createDocument()

  it('they float in a drawing whose labels face the camera', () => {
    expect(labelFloats({ settings: { ...doc.settings, labelMode: 'billboard' } })).toBe(true)
  })

  it('they lie in a drawing whose labels lie flat', () => {
    expect(labelFloats({ settings: { ...doc.settings, labelMode: 'flat' } })).toBe(false)
  })
})
