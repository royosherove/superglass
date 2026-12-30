import { afterEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../../model/defaults'
import { keepLayerNames, nameTabsOnStage, stackOnStage } from './nameTabs'

const drawing = (sheets: boolean) => {
  const doc = createDocument('names')
  doc.settings.showLayerPlanes = sheets
  return doc
}

afterEach(() => keepLayerNames(true))

describe('whether the name tabs of the layers are on the stage in 3D', () => {
  it('they are where nobody chose otherwise, go once the person switched them off, and come back', () => {
    expect(nameTabsOnStage()).toBe(true)
    keepLayerNames(false)
    expect(nameTabsOnStage()).toBe(false)
    keepLayerNames(true)
    expect(nameTabsOnStage()).toBe(true)
  })
})

describe('whether the stack of layers is part of what the 3D view shows', () => {
  it('it is while the sheets are drawn, with the names or without', () => {
    expect(stackOnStage(drawing(true))).toBe(true)
    keepLayerNames(false)
    expect(stackOnStage(drawing(true))).toBe(true)
  })

  it('with the sheets hidden it is for as long as the names stand', () => {
    expect(stackOnStage(drawing(false))).toBe(true)
    keepLayerNames(false)
    expect(stackOnStage(drawing(false))).toBe(false)
  })
})
