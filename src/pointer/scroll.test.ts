import { describe, expect, it } from 'vitest'
import { DEFAULT_SCROLL, MESSAGE_NAMES, messageOwed, SCROLLS } from './scroll'

describe('what scrolling on the diagram does', () => {
  it('zooms unless a person chose otherwise, and offers that value first', () => {
    expect(DEFAULT_SCROLL).toBe('zoom')
    expect(SCROLLS).toEqual(['zoom', 'pan', 'byDevice'])
  })
})

describe('the message a scroll calls for', () => {
  it('under the default, only a zoom by what looks like a track pad', () => {
    expect(messageOwed('zoom', 'trackpad', 'zoom')).toBe('zoomed')
    expect(messageOwed('zoom', 'mouse', 'zoom')).toBeNull()
    expect(messageOwed('zoom', 'trackpad', 'sideways')).toBeNull()
  })

  it('by the device, only a pan: a wheel that zooms or pans sideways did what was chosen', () => {
    expect(messageOwed('byDevice', 'trackpad', 'pan')).toBe('panned')
    expect(messageOwed('byDevice', 'mouse', 'zoom')).toBeNull()
    expect(messageOwed('byDevice', 'mouse', 'sideways')).toBeNull()
  })

  it('where every scroll pans, only a mouse wheel’s', () => {
    expect(messageOwed('pan', 'mouse', 'pan')).toBe('wheelPanned')
    expect(messageOwed('pan', 'trackpad', 'pan')).toBeNull()
  })

  it('names the way out that keeps the mouse zooming: never the choice under which it would pan', () => {
    expect(MESSAGE_NAMES).toEqual({ zoomed: 'byDevice', panned: 'zoom', wheelPanned: 'byDevice' })
  })
})
