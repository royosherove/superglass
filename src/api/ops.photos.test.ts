import { describe, expect, it } from 'vitest'
import { notRead } from '../art/imageText'
import { HUGE_PHOTO, LARGE_PHOTO } from '../art/testing/madePhotos'
import { createDocument } from '../model/defaults'
import { applyOps } from './ops'

const add = (image: string) => applyOps(createDocument('Test'), [{ op: 'addShape', kind: 'image', label: 'Picture', image }])

describe('an operation that brings a photo', () => {
  it('refuses one whose first bytes say more pixels than a page draws, with what to do about it', () => {
    expect(() => add(HUGE_PHOTO)).toThrow(notRead('"image"', 'too-many-pixels'))
  })

  it('takes one within the bound as it was sent', () => {
    expect(Object.values(add(LARGE_PHOTO).doc.nodes).map((node) => node.imageSrc)).toEqual([LARGE_PHOTO])
  })
})
