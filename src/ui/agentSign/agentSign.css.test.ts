import { describe, expect, it } from 'vitest'
import { blocks, declarations, inside, sheet } from '../../styles/testing/sheet'

const own = sheet('ui/agentSign/agentSign.css')
const DOT_AT_WORK = ".agent-sign[data-state='working'] .agent-sign__dot"

describe('the sheet of the sign of an agent at work', () => {
  it('the dot does not move where less motion is asked: its one motion is laid only where a person asked for no less', () => {
    const moving = blocks(own).filter((block) => !block.head.startsWith('@keyframes') && /animation|transition/.test(block.body))
    expect(moving.map((block) => block.head)).toEqual(['@media (prefers-reduced-motion: no-preference)'])
    expect(declarations(inside(own, '@media (prefers-reduced-motion: no-preference)'), DOT_AT_WORK).get('animation')).toBe('agent-sign-breathes 1.6s ease-in-out infinite')
    expect(declarations(own, DOT_AT_WORK).get('animation')).toBeUndefined()
  })

  it('every colour is a token', () => {
    const typed = own.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|:\s*(white|black|red|green|blue|grey|gray|orange|yellow)\b/g)
    expect(typed).toBeNull()
    const sign = declarations(own, '.app__overlay > .agent-sign')
    expect([sign.get('background'), sign.get('color'), sign.get('box-shadow')]).toEqual(['var(--bg-raised)', 'var(--text)', 'var(--shadow-pop)'])
    expect(declarations(own, '.agent-sign__dot').get('background')).toBe('var(--accent)')
    expect(declarations(own, ".agent-sign[data-state='done'] .agent-sign__dot").get('background')).toBe('var(--ok)')
    expect(declarations(own, ".agent-sign[data-state='stopped'] .agent-sign__dot").get('background')).toBe('var(--danger)')
  })

  it('lets the pointer through to the drawing, lines and all, but for its row where that is a button', () => {
    expect(declarations(own, '.app__overlay > .agent-sign').get('pointer-events')).toBe('none')
    expect(declarations(own, 'button.agent-sign__row').get('pointer-events')).toBe('auto')
    expect(declarations(own, '.agent-sign__row').get('pointer-events')).toBeUndefined()
    expect(declarations(own, '.agent-sign__lines').get('pointer-events')).toBeUndefined()
  })

  it('a row that holds the keyboard after a press stopped doing anything lets the pointer through, as the sign that is no button does', () => {
    const row = declarations(own, "button.agent-sign__row[aria-disabled='true']")
    expect([row.get('pointer-events'), row.get('cursor')]).toEqual(['none', 'default'])
  })

  it('is at most 258 px wide, its row one control high, and stands where its measure says', () => {
    const sign = declarations(own, '.app__overlay > .agent-sign')
    expect([sign.get('max-width'), sign.get('right'), sign.get('bottom')]).toEqual(['min(258px, 100% - 2 * var(--sp-3))', 'var(--agent-sign-right, var(--sp-3))', 'var(--agent-sign-foot, var(--sp-3))'])
    expect(declarations(own, '.agent-sign__row').get('height')).toBe('var(--control-h)')
  })

  it('unfolded it is 258 px wide, or the stage less 12 px at each side where that is less', () => {
    expect(declarations(own, '.app__overlay > .agent-sign[data-unfolded]').get('width')).toBe('min(258px, 100% - 2 * var(--sp-3))')
  })

  it('a thing done stands on one line of 18 px; what is wider than the card is hidden, with no ellipsis of the sheet beside the card’s own', () => {
    const line = declarations(own, '.agent-sign__lines > li')
    expect([line.get('height'), line.get('overflow'), line.get('text-overflow')]).toEqual(['18px', 'hidden', undefined])
    expect(declarations(own, '.app__overlay > .agent-sign').get('white-space')).toBe('nowrap')
  })

  it('why a run did not finish may take two lines of 18 px, broken anywhere', () => {
    const why = declarations(own, '.agent-sign__lines > .agent-sign__why')
    expect([why.get('height'), why.get('max-height'), why.get('white-space'), why.get('overflow-wrap')]).toEqual(['auto', '36px', 'normal', 'anywhere'])
  })

  it('the whole name of the diagram that the card’s button opens wraps, broken anywhere, on lines of 18 px, and the sheet cuts nothing of it', () => {
    const where = declarations(own, '.agent-sign__where')
    expect([where.get('line-height'), where.get('white-space'), where.get('overflow-wrap')]).toEqual(['18px', 'normal', 'anywhere'])
    expect([where.get('overflow'), where.get('text-overflow'), where.get('height'), where.get('max-height')]).toEqual([undefined, undefined, undefined, undefined])
  })

  it('the mark is a chevron that the sheet draws of two borders, 7 px, in a token’s colour: up while folded, down once unfolded, and no picture', () => {
    const mark = declarations(own, '.agent-sign__mark')
    expect([mark.get('width'), mark.get('height'), mark.get('border-width'), mark.get('border-color')]).toEqual(['7px', '7px', '1.5px 0 0 1.5px', 'var(--text-muted)'])
    expect([mark.get('transform'), declarations(own, '.agent-sign[data-unfolded] .agent-sign__mark').get('transform')]).toEqual(['translateY(2px) rotate(45deg)', 'translateY(-2px) rotate(225deg)'])
    expect([mark.get('content'), mark.get('background'), mark.get('background-image')]).toEqual([undefined, undefined, undefined])
  })
})
