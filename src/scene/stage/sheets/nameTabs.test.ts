import { afterEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../../model/defaults'
import { keepLayerNames, nameTabsOnStage } from './nameTabs'

const drawing = (sheets: boolean) => {
  const doc = createDocument('names')
  doc.settings.showLayerPlanes = sheets
  return doc
}

afterEach(() => keepLayerNames(true))

describe('whether the name tabs of the layers are on the stage in 3D', () => {
  it('they are while the sheets are shown, whatever the person chose', () => {
    expect(nameTabsOnStage(drawing(true))).toBe(true)
    keepLayerNames(false)
    expect(nameTabsOnStage(drawing(true))).toBe(true)
  })

  it('with the sheets hidden they stay where nobody chose otherwise, and go once the person switched them off', () => {
    expect(nameTabsOnStage(drawing(false))).toBe(true)
    keepLayerNames(false)
    expect(nameTabsOnStage(drawing(false))).toBe(false)
    keepLayerNames(true)
    expect(nameTabsOnStage(drawing(false))).toBe(true)
  })
})
