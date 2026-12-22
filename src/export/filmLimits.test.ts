import { describe, expect, it } from 'vitest'
import { importsOf } from '../testing/imports'
import { FORMAT_NAME, STORY_LIMITS, storyLimit, storyTooLong } from './filmLimits'
import * as video from './video'

describe('the limits of a film', () => {
  it('lets a story run ten minutes and 18,000 frames, and one minute as a GIF', () => {
    expect(STORY_LIMITS).toEqual({ seconds: 600, gifSeconds: 60, frames: 18000 })
  })

  it('says the longest clip of each kind in seconds', () => {
    expect([storyLimit('mp4'), storyLimit('webm'), storyLimit('gif')]).toEqual([600, 600, 60])
  })

  it('names each kind as a sentence writes it', () => {
    expect(FORMAT_NAME).toEqual({ mp4: 'MP4', webm: 'WebM', gif: 'GIF' })
  })

  it('says of a story that is too long how long a clip may be, the steps that fit and what to do', () => {
    expect(storyTooLong('gif')).toBe('This story takes longer to tell than a GIF can be (1 minute). Choose a range of its steps.')
    expect(storyTooLong('mp4', { first: 67, last: 80 })).toBe('This story takes longer to tell than an MP4 can be (10 minutes). Steps 67 to 80 fit. Choose a range of its steps.')
    expect(storyTooLong('webm', { first: 3, last: 3 })).toBe('This story takes longer to tell than a WebM can be (10 minutes). Step 3 fits. Choose a range of its steps.')
  })

  it('says what is too long, the stops and what to do in the words it is handed', () => {
    const said = { what: 'This walk is longer', toDo: 'Walk less.', stop: { one: 'halt', many: 'halts' } }
    expect(storyTooLong('gif', { first: 2, last: 5 }, said)).toBe('This walk is longer than a GIF can be (1 minute). Halts 2 to 5 fit. Walk less.')
    expect(storyTooLong('mp4', { first: 4, last: 4 }, { what: said.what, toDo: said.toDo })).toBe('This walk is longer than an MP4 can be (10 minutes). Step 4 fits. Walk less.')
  })

  it('is what the recorder hands on under the same names', () => {
    expect(video.STORY_LIMITS).toBe(STORY_LIMITS)
    expect(video.storyLimit).toBe(storyLimit)
    expect(video.storyTooLong).toBe(storyTooLong)
  })

  it('reads no file of the movie', () => {
    const read = importsOf('src/export/filmLimits.ts').map((one) => one.from)
    expect(read.filter((from) => /movie/i.test(from))).toEqual([])
  })
})
