import { describe, expect, it } from 'vitest'
import { lookSays, lookTitle } from './words'
import type { LookPressed } from './words'

const pressed = (over: Partial<LookPressed>): LookPressed => ({ look: 'dark', colours: 12, canvas: true, automatic: 0, leftToIconSet: 0, suitingRow: 'Icon set: Slate', undoKey: ' (Ctrl+Z)', ...over })

describe('the message after a press of a drawing look', () => {
  it('names the look, counts what changed and says the way back', () => {
    expect(lookSays(pressed({}))).toBe('Drawing look: Dark. The canvas and 12 colours changed. Undo (Ctrl+Z) takes it back.')
    expect(lookSays(pressed({ look: 'neon', canvas: false, colours: 1, undoKey: '' }))).toBe('Drawing look: Neon. 1 colour changed. Undo takes it back.')
    expect(lookSays(pressed({ colours: 0 }))).toBe('Drawing look: Dark. The canvas changed. Undo (Ctrl+Z) takes it back.')
  })

  it('where shapes are left to their icon set it counts them and names the row of the set that suits a dark canvas', () => {
    expect(lookSays(pressed({ colours: 3, leftToIconSet: 9 }))).toBe('Drawing look: Dark. The canvas and 3 colours changed. 9 shapes keep the colours of their icon set: “Icon set: Slate” suits a dark canvas. Undo (Ctrl+Z) takes it back.')
    expect(lookSays(pressed({ colours: 0, leftToIconSet: 1 }))).toContain(' 1 shape keeps the colours of their icon set: ')
  })

  it('counts the border, text and connector colours of your own that are automatic now, and says that “As drawn” does not bring them back', () => {
    expect(lookSays(pressed({ automatic: 4 }))).toBe(
      'Drawing look: Dark. The canvas and 12 colours changed. 4 border, text or connector colours of your own are automatic now: “As drawn” does not bring them back. Undo (Ctrl+Z) takes it back.',
    )
    expect(lookSays(pressed({ look: 'neon', canvas: false, colours: 3, automatic: 1, leftToIconSet: 2 }))).toBe(
      'Drawing look: Neon. 3 colours changed. 1 border, text or connector colour of your own is automatic now: “As drawn” does not bring it back. 2 shapes keep the colours of their icon set: “Icon set: Slate” suits a dark canvas. Undo (Ctrl+Z) takes it back.',
    )
    expect(lookSays(pressed({}))).not.toContain('of your own')
  })

  it('"As drawn" says what came back, and never names an icon set', () => {
    expect(lookSays(pressed({ look: 'none', leftToIconSet: 9 }))).toBe('Drawing look: As drawn. The canvas and 12 colours are back. Undo (Ctrl+Z) takes it back.')
    expect(lookSays(pressed({ look: 'none', canvas: false, colours: 1 }))).toBe('Drawing look: As drawn. 1 colour is back. Undo (Ctrl+Z) takes it back.')
    expect(lookSays(pressed({ look: 'none', colours: 0 }))).toBe('Drawing look: As drawn. The canvas is back. Undo (Ctrl+Z) takes it back.')
  })

  it('"As drawn" says of the bright borders and connector colours of Neon that they are automatic, not that they are back', () => {
    expect(lookSays(pressed({ look: 'none', colours: 4, automatic: 5 }))).toBe('Drawing look: As drawn. The canvas and 4 colours are back. 5 border or connector colours are automatic. Undo (Ctrl+Z) takes it back.')
    expect(lookSays(pressed({ look: 'none', canvas: false, colours: 0, automatic: 1 }))).toBe('Drawing look: As drawn. 1 border or connector colour is automatic. Undo (Ctrl+Z) takes it back.')
  })

  it('where nothing turned it says that the drawing is in that look already, or in no look', () => {
    expect(lookSays(pressed({ colours: 0, canvas: false, leftToIconSet: 9 }))).toBe('This drawing is in the look Dark already.')
    expect(lookSays(pressed({ look: 'none', colours: 0, canvas: false }))).toBe('This drawing is in no look already.')
  })

  it('says a person\'s words: never "palette", "theme", "fill" or "wash"', () => {
    for (const look of ['dark', 'neon', 'none'] as const) expect(`${lookTitle(look)} ${lookSays(pressed({ look, automatic: 3, leftToIconSet: 2 }))}`).not.toMatch(/palette|theme|fill|wash/i)
  })
})
