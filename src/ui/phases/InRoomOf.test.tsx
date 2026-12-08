import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { blocks, declarations, rules, sheet } from '../../styles/testing/sheet'
import { InRoomOf } from './InRoomOf'

/*
 * The part that draws a sentence in the room of another: what the page holds, and what the stylesheet makes of the
 * sentence that stood. What a window paints is measured in the app (e2e/phases-view.spec.ts).
 */

const css = sheet('ui/phases/phases.css')
const STOOD = 'Done 42 a day, was 16 a day (better)'

describe('a sentence drawn in the room of another', () => {
  it('is the sentence alone where nothing stood', () => {
    expect(renderToStaticMarkup(<InRoomOf stood={undefined}>Working out…</InRoomOf>)).toBe('Working out…')
  })

  it('says the working sentence alone: what stood is no text and no element of the page, so nothing reads it out, selects it or presses it', () => {
    expect(renderToStaticMarkup(<InRoomOf stood={STOOD}>Working out…</InRoomOf>)).toBe(`<span class="ph-in-room" data-stood="${STOOD}"><span>Working out…</span></span>`)
  })

  it('draws what stood unseen, in the working sentence’s own cell: it keeps the room and nothing else', () => {
    const stood = declarations(css, '.ph-in-room::after')
    expect(stood.get('content')).toBe('attr(data-stood)')
    expect(stood.get('visibility')).toBe('hidden')
    expect(stood.get('grid-area')).toBe('1 / 1')
    expect(declarations(css, '.ph-in-room > span').get('grid-area')).toBe('1 / 1')
    expect(declarations(css, '.ph-in-room').get('display')).toBe('grid')
  })
})

describe('the head’s line of the phases’ window, in the sheet (what a window paints of it: e2e/phases-window.spec.ts)', () => {
  it('keeps its head’s line in the window: the number has what the name and its place leave and is cut there on one line; the name is cut only when it does not fit by itself', () => {
    expect(declarations(css, '.ph-named').get('white-space')).toBe('nowrap')
    expect(declarations(css, '.ph-named').get('min-width')).toBe('0')
    const number = declarations(css, '.ph-named > .ph-plate__fact')
    expect([number.get('flex'), number.get('min-width'), number.get('overflow'), number.get('text-overflow')]).toEqual(['1 1 0', '0', 'hidden', 'ellipsis'])
    expect(declarations(css, '.ph-named > .ph-plate__head').get('flex')).toBe('0 1 auto')
    expect(declarations(css, '.ph-named .ph-plate__at').get('flex')).toBe('none')
    expect(declarations(css, '.ph-named .ph-plate__name').get('text-overflow')).toBe('ellipsis')
  })

  it('keeps the head at the app’s own sizes on a screen of any height: the phase in hand as large as the drawing’s name in the top bar (15 px in the classic UI, 13 px in the simple UI), its place and its number at 13 px, and no line under the name; no rule about the screen makes any of the three larger', () => {
    expect(declarations(css, '.ph-named').get('--ph-name')).toBe('var(--text-lg)')
    expect(declarations(css, '.app--lean .ph-named').get('--ph-name')).toBe('var(--text-md)')
    expect(rules(css).filter(({ head, body }) => head.includes('.ph-plate__name') && body.includes('box-shadow')).map(({ head }) => head)).toEqual([])
    expect(declarations(css, '.ph-named .ph-plate__name').get('font-size')).toBe('var(--ph-name)')
    expect(declarations(css, '.ph-named .ph-plate__at').get('font-size')).toBe('var(--text-md)')
    expect(declarations(css, '.ph-named > .ph-plate__fact').get('font-size')).toBe('var(--text-md)')
    expect(blocks(css).filter((block) => block.head.startsWith('@media') && block.body.includes('.ph-named'))).toEqual([])
  })
})
