import { describe, expect, it } from 'vitest'
import { HELD_FOOT } from '../ui/agent/tabLow'
import { declarations, followed, inside, sheet } from './testing/sheet'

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

describe('what gives way where the foot has less room than it would take', () => {
  const files = sheet('ui/agent/files.css')
  /** The rules that hold where a browser knows an item's basis by its content and a line's height by its unit. */
  const known = inside(css, '@supports (flex-basis: content) and (height: 1lh)')

  it('the things to ask first, then a sentence above the box, then the box: each step a million times as readily as the next', () => {
    const steps = declarations(css, '.agent')
    expect([steps.get('--agent-gives-first'), steps.get('--agent-gives-second')]).toEqual(['1000000000000', '1000000'])
    expect(declarations(css, '.agent__asks').get('flex-shrink')).toBe('var(--agent-gives-first)')
    for (const sentence of ['.agent__files-said', '.agent__pictures-said']) expect(declarations(known, sentence).get('flex'), sentence).toBe('0 var(--agent-gives-second) content')
    expect(declarations(css, '.agent__composer > .agent__box').get('flex')).toBe('0 1 auto')
  })

  it('a sentence keeps three of its lines, or all of them where it has fewer, and its words scroll in what it keeps', () => {
    for (const sentence of ['.agent__files-said', '.agent__pictures-said']) {
      const rule = declarations(known, sentence)
      expect([rule.get('height'), rule.get('min-height')], sentence).toEqual(['3lh', 'auto'])
      const words = declarations(known, `${sentence} > .k-status__text`)
      expect([words.get('align-self'), words.get('min-height'), words.get('overflow-y')], sentence).toEqual(['stretch', '0', 'auto'])
    }
  })

  it('the box scrolls its own text where it shows fewer of its lines', () => {
    expect(declarations(css, '.agent__composer > .agent__box').get('overflow-y')).toBe('auto !important')
  })

  it('the chips and the pictures give nothing: what stands above the box are pieces of the foot itself, with the 4px between them kept', () => {
    for (const [wrapper, its] of [['.agent__files', files], ['.agent__pictures', sheet('ui/agent/pictures.css')]] as const) {
      expect(declarations(its, wrapper).get('display'), wrapper).toBe('contents')
      expect(declarations(css, `${wrapper} > :not(:last-child)`).get('margin-bottom'), wrapper).toBe('calc(var(--sp-1) - var(--agent-composer-gap))')
    }
    expect(declarations(files, '.agent__files-wait').get('flex')).toBe('none')
  })

  it('the line of files that wait shows three lines of its words at the most and scrolls in them', () => {
    const words = declarations(files, '.agent__files-ask > .k-status__text')
    expect([words.get('max-height'), words.get('overflow-y')]).toEqual(['3lh', 'auto'])
  })
})

describe('what is said to a screen reader alone', () => {
  it('stands out of the flow of the head, one px each way, so it takes no room and no gap there; the line that names the drawing sets no place or size against it', () => {
    const alone = declarations(css, '.agent__sr')
    expect([alone.get('position'), alone.get('width'), alone.get('height'), alone.get('overflow')]).toEqual(['absolute', '1px', '1px', 'hidden'])
    expect(declarations(css, '.agent__head').get('position')).toBe('relative')
    const line = declarations(css, '.agent__diagram')
    expect(['position', 'width', 'height', 'display', 'clip-path'].filter((property) => line.has(property))).toEqual([])
  })
})

describe('the lowest Agent tab', () => {
  const HELD = `var(${HELD_FOOT}, 0px)`

  const KEPT = 'var(--agent-kept-row)'

  it('scrolls as a whole, and brings what takes the keyboard clear of the foot it is told of and of what the conversation keeps above it: a row of pictures, and nothing while files or pictures wait', () => {
    const tab = declarations(css, '.agent--lowest')
    expect([tab.get('overflow-y'), tab.get('scroll-padding-bottom'), tab.get('--agent-kept-row')]).toEqual(['auto', `calc(${HELD} + ${KEPT})`, ROW])
    for (const waiting of ['.agent--lowest:has(.agent__files)', '.agent--lowest:has(.agent__pictures)']) expect(declarations(css, waiting).get('--agent-kept-row'), waiting).toBe('0px')
    // The same two as the rules that take the conversation's own room while something waits.
    expect(declarations(css, '.agent:has(.agent__pictures) .agent__log').get('min-height')).toBe('0')
    expect(declarations(sheet('ui/agent/files.css'), '.agent:has(.agent__files) .agent__log').get('min-height')).toBe('0')
  })

  it('holds its foot at its lower edge over what scrolls: as high as what it holds, on the panel’s own background, and never so high that the head has no row and the conversation no room above it', () => {
    const foot = declarations(css, '.agent--lowest > .agent__foot')
    expect([foot.get('position'), foot.get('bottom'), foot.get('flex-shrink'), foot.get('background')]).toEqual(['sticky', '0', '0', 'var(--bg-panel)'])
    expect(foot.get('max-height')).toBe(`calc(100% - ${KEPT} - var(--control-h) - 2 * var(--sp-2))`)
  })

  it('holds the conversation, and the block of an empty chat, above that foot; the head is held by nothing: it scrolls', () => {
    for (const middle of ['.agent--lowest > .agent__log', '.agent--lowest > .agent__start']) {
      const held = declarations(css, middle)
      expect([held.get('position'), held.get('bottom'), held.get('background')], middle).toEqual(['sticky', HELD, 'var(--bg-panel)'])
    }
    expect(declarations(css, '.agent--lowest > .agent__head').size).toBe(0)
    expect(css).not.toMatch(/agent--lowest[^{]*agent__head(?![\w-])/)
  })

  it('lets the note of an agent, which hangs out of the head, stand above what is held, at the least height a hanging thing has', () => {
    const held = declarations(css, '.agent--lowest > .agent__foot').get('z-index')
    const note = declarations(css, '.agent--lowest .agent__head-note')
    expect(Number(note.get('z-index'))).toBeGreaterThan(Number(held))
    expect(note.get('max-height')).toBe('44px')
    // The least height is the one the note has by its own rule where the room is small.
    expect(declarations(sheet('ui/agent/settings.css'), '.agent__head-note').get('max-height')).toContain('min(var(--agent-room, 100vh), 44px)')
  })

  it('keeps the things to ask under the box to two lines that scroll, as a larger text does, in an empty chat too', () => {
    expect(declarations(css, '.agent--lowest .agent__asks').get('max-height')).toBe('calc(2 * 1.3 * var(--text-sm) + 16px)')
  })
})
