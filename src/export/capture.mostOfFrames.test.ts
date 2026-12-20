import { describe, expect, it } from 'vitest'
import { mostOfFrames } from './capture'

describe('what is heard of the frames that are drawn while a file is made', () => {
  it('is the most that a frame told, and nought where no frame was drawn', async () => {
    const frames = mostOfFrames()
    expect(await frames.hearing(async () => 'file')).toEqual({ made: 'file', most: 0 })
    const heard = await frames.hearing(async () => {
      for (const bare of [3, 16, 9]) frames.tell(bare)
      return 'clip'
    })
    expect(heard).toEqual({ made: 'clip', most: 16 })
  })

  it('is heard by the maker of that file alone: a frame drawn before or after it tells nobody', async () => {
    const frames = mostOfFrames()
    frames.tell(40)
    expect(await frames.hearing(async () => frames.tell(2))).toEqual({ made: undefined, most: 2 })
    frames.tell(40)
    expect(await frames.hearing(async () => undefined)).toEqual({ made: undefined, most: 0 })
  })

  it('stops hearing where the making fails', async () => {
    const frames = mostOfFrames()
    await expect(frames.hearing(() => Promise.reject(new Error('no canvas')))).rejects.toThrow('no canvas')
    frames.tell(7)
    expect(await frames.hearing(async () => undefined)).toMatchObject({ most: 0 })
  })
})
