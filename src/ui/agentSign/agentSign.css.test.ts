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

  it('lets the pointer through to the drawing, but for the sign of a failure, which is pressed', () => {
    expect(declarations(own, '.app__overlay > .agent-sign').get('pointer-events')).toBe('none')
    expect(declarations(own, ".app__overlay > .agent-sign[data-state='failed']").get('pointer-events')).toBe('auto')
  })

  it('is at most 258 px wide, one control high, and stands where its measure says', () => {
    const sign = declarations(own, '.app__overlay > .agent-sign')
    expect([sign.get('max-width'), sign.get('height'), sign.get('right'), sign.get('bottom')]).toEqual(['min(258px, 100% - 2 * var(--sp-3))', 'var(--control-h)', 'var(--agent-sign-right, var(--sp-3))', 'var(--agent-sign-foot, var(--sp-3))'])
  })
})
