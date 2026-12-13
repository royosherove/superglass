import { describe, expect, it } from 'vitest'
import { PACKS_OFF_THE_BAR } from '../testing/makerPacks'
import { cloudMakers } from './cloudMakers'
import { SHIPPED_PACKS } from './defaults'

describe('the packs of the services of one cloud maker each', () => {
  it('are the packs that come with the app and whose small file says that they stay off the left bar, each with its shapes', () => {
    const makers = cloudMakers()
    expect(makers.map((pack) => pack.id).sort()).toEqual(PACKS_OFF_THE_BAR.map((pack) => pack.folder).sort())
    for (const maker of makers) {
      expect(SHIPPED_PACKS, maker.id).toContain(maker)
      expect(maker.shapes.length, maker.id).toBeGreaterThan(0)
    }
  })

  it('are answered from the packs as they are at that moment: a pack is one while its small file says so and no longer', () => {
    const before = cloudMakers().map((pack) => pack.id)
    const kiro = SHIPPED_PACKS.find((pack) => pack.id === 'kiro')!
    kiro.bar = false
    try {
      expect(cloudMakers().map((pack) => pack.id).sort()).toEqual([...before, 'kiro'].sort())
    } finally {
      delete kiro.bar
    }
    expect(cloudMakers().map((pack) => pack.id)).toEqual(before)
  })

  it('hold each shape in one pack at the most, so a shape has one maker or none', () => {
    const shapes = cloudMakers().flatMap((pack) => pack.shapes.map((shape) => shape.id))
    expect(new Set(shapes).size).toBe(shapes.length)
  })
})
