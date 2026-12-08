import { describe, expect, it } from 'vitest'
import { notRead } from '../art/imageText'
import { boundOf, HONEST, OVER_FULL, PNG_ADDRESS, svgAddress } from '../art/testing/madePictures'
import { createDocument } from '../model/defaults'
import { applyOps } from './ops'

const add = (image: string) => applyOps(createDocument('Test'), [{ op: 'addShape', kind: 'image', label: 'Picture', image }])

describe('an operation that brings an image', () => {
  it.each(Object.entries(OVER_FULL))('refuses an SVG picture that breaks the bound "%s" in the words of the reader of SVG pictures', (bound, text) => {
    expect(() => add(svgAddress(text))).toThrow(notRead('"image"', boundOf(bound)))
  })

  it('takes an honest SVG picture and a PNG as they were sent', () => {
    for (const image of [svgAddress(HONEST), PNG_ADDRESS]) {
      expect(Object.values(add(image).doc.nodes).map((node) => node.imageSrc)).toEqual([image])
    }
  })
})
