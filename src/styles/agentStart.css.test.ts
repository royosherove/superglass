import { describe, expect, it } from 'vitest'
import { declarations, followed, sheet } from './testing/sheet'

/**
 * What the chat's sheet says of the room over its foot. What a window paints is measured in the app
 * (e2e/agent-pictures.spec.ts: pictures over the message box and a message sent, at every text size, each on a
 * page loaded again at that size); the air the empty chat keeps over its first line and under its last is held
 * with the conversation's own (src/ui/agent/settings.dom.test.tsx).
 */

const css = sheet('styles/agent.css')
const ROW = 'var(--agent-pictures-row)'

describe('the empty chat’s block over the foot', () => {
  it('takes the room the header and the foot leave and keeps the room of one row of pictures, no more: no padding over or under what it says', () => {
    const block = declarations(css, '.agent__start')
    expect([block.get('flex'), block.get('min-height'), block.get('overflow-y')]).toEqual(['1 1 0', ROW, 'auto'])
    expect(block.get('padding')).toBe('0 var(--sp-3)')
  })
})

describe('the room a row of pasted pictures takes', () => {
  it('is a waiting thumbnail’s side and the gap between the pieces of the foot, each said once for the panel', () => {
    expect(followed(ROW, declarations(css, '.agent'))).toBe('calc(calc(8 * var(--sp-1)) + 6px)')
    expect(declarations(css, '.agent__composer').get('gap')).toBe('var(--agent-composer-gap)')
    expect(declarations(sheet('ui/agent/pictures.css'), '.agent__pictures').get('--agent-pictures-side')).toBe('var(--agent-waiting-side)')
  })

  it('is kept by the conversation as by the empty chat’s block, and given up while pictures wait: a paste takes its room from above the foot', () => {
    expect(declarations(css, '.agent .agent__log').get('min-height')).toBe(ROW)
    for (const waiting of ['.agent:has(.agent__pictures) .agent__log', '.agent:has(.agent__pictures) .agent__start']) expect(declarations(css, waiting).get('min-height'), waiting).toBe('0')
  })
})

describe('the things to ask once a message went', () => {
  it('take the height of one of them at two lines at the most where the text is larger than usual, and scroll in it', () => {
    expect(declarations(css, ':root[data-text-size] .agent__log ~ .agent__foot .agent__asks').get('max-height')).toBe('calc(2 * 1.3 * var(--text-sm) + 16px)')
    expect(declarations(css, '.agent__asks').get('overflow-y')).toBe('auto')
  })
})
