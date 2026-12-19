import { describe, expect, it } from 'vitest'
import { DEFAULT_GESTURES } from './gestures'
import { SCROLLS } from './scroll'
import type { Scroll } from './scroll'
import { saidOnce, SCROLL_NAMES, SCROLL_ON_LINE, SCROLL_ROW, scrollHint, scrollSays, zoomedOnSheet, zoomOnSheet } from './scrollWords'

describe('how the choice of scrolling is said', () => {
  it('names the row in the owner’s words and each value by what a person gets', () => {
    expect(SCROLL_ROW).toBe('Scrolling on the diagram')
    expect(SCROLLS.map((scroll) => SCROLL_NAMES[scroll])).toEqual(['Zooms', 'Pans, as on a track pad', 'Mouse zooms, track pad pans'])
  })

  it('no value’s name is longer than the 29 letters a row shows whole at the largest text size', () => {
    for (const scroll of SCROLLS) expect(SCROLL_NAMES[scroll].length).toBeLessThanOrEqual(29)
  })

  it('says what scrolling does under each value and how the other is reached, with the pan’s own gesture and the key’s word', () => {
    expect(scrollSays('zoom', DEFAULT_GESTURES, 'Cmd')).toBe('Scrolling zooms about the pointer, with any mouse and with two fingers. To pan, drag on empty space.')
    expect(scrollSays('zoom', { ...DEFAULT_GESTURES, pan: 'modDrag', box: 'drag' }, 'Cmd')).toBe(
      'Scrolling zooms about the pointer, with any mouse and with two fingers. To pan, Cmd-drag on empty space.',
    )
    expect(scrollSays('pan', DEFAULT_GESTURES, 'Cmd')).toBe('Scrolling pans, with a mouse wheel too. To zoom, pinch, or hold Cmd and scroll.')
    expect(scrollSays('pan', DEFAULT_GESTURES, 'Ctrl')).toBe('Scrolling pans, with a mouse wheel too. To zoom, pinch, or hold Ctrl and scroll.')
    expect(scrollSays('byDevice', DEFAULT_GESTURES, 'Cmd')).toBe(
      'A mouse wheel zooms and two fingers on a track pad pan. A Magic Mouse or a smooth wheel is taken for a track pad.',
    )
  })

  it('the row’s one line in Settings says how the other of zoom and pan is reached, with the pan’s own gesture and the key’s word, or what is taken for a track pad', () => {
    expect(scrollHint('zoom', DEFAULT_GESTURES, 'Cmd')).toBe('To pan, drag on empty space.')
    expect(scrollHint('zoom', { ...DEFAULT_GESTURES, pan: 'modDrag', box: 'drag' }, 'Cmd')).toBe('To pan, Cmd-drag on empty space.')
    expect(scrollHint('pan', DEFAULT_GESTURES, 'Cmd')).toBe('To zoom, pinch, or hold Cmd and scroll.')
    expect(scrollHint('pan', DEFAULT_GESTURES, 'Ctrl')).toBe('To zoom, pinch, or hold Ctrl and scroll.')
    expect(scrollHint('byDevice', DEFAULT_GESTURES, 'Cmd')).toBe('A Magic Mouse or a smooth wheel is taken for a track pad.')
  })

  it('the message after a command ends with that line, under each value', () => {
    for (const scroll of SCROLLS) expect(scrollSays(scroll, DEFAULT_GESTURES, 'Cmd').endsWith(` ${scrollHint(scroll, DEFAULT_GESTURES, 'Cmd')}`), scroll).toBe(true)
  })

  it('says each of the three messages once written, naming the list’s key and the command’s title', () => {
    expect(saidOnce('zoomed', '⌘K', 'Scrolling: mouse zooms, track pad pans')).toBe(
      'Scrolling zooms the diagram. For a track pad\'s two fingers to pan as before: press ⌘K and choose “Scrolling: mouse zooms, track pad pans”.',
    )
    expect(saidOnce('panned', 'Ctrl+K', 'Scrolling zooms the diagram')).toBe(
      'That scroll was taken for a track pad, so it panned. For every scroll to zoom: press Ctrl+K and choose “Scrolling zooms the diagram”.',
    )
    expect(saidOnce('wheelPanned', '/', 'Scrolling: mouse zooms, track pad pans')).toBe(
      'Scrolling is set to pan, so the mouse wheel panned. For the wheel to zoom and two fingers to pan: press / and choose “Scrolling: mouse zooms, track pad pans”.',
    )
  })

  it('says on the sheet of keys how the view zooms under each value, and what a scroll alone does where it does not zoom', () => {
    expect([zoomOnSheet('zoom', 'Cmd'), zoomedOnSheet('zoom')]).toEqual(['Scroll or pinch', 'Zooms about the pointer.'])
    expect([zoomOnSheet('pan', 'Cmd'), zoomedOnSheet('pan')]).toEqual(['Pinch or Cmd + scroll', 'Zooms about the pointer. Scrolling alone pans.'])
    expect(zoomOnSheet('pan', 'Ctrl')).toBe('Pinch or Ctrl + scroll')
    expect([zoomOnSheet('byDevice', 'Cmd'), zoomedOnSheet('byDevice')]).toEqual(['Mouse wheel or pinch', 'Zooms about the pointer. Two fingers on a track pad pan.'])
  })
})

describe('the closed line "Mouse and track pad" of Settings', () => {
  it('says every value of the scrolling in two or three words that need no row over them', () => {
    const words: Record<Scroll, string> = { zoom: 'Scroll zooms', pan: 'Scroll pans', byDevice: 'Track pad pans' }
    expect(SCROLLS.map((scroll) => SCROLL_ON_LINE[scroll])).toEqual(SCROLLS.map((scroll) => words[scroll]))
  })
})
