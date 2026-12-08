import { describe, expect, it } from 'vitest'
import { IS_MAC } from '../../commands/registry'
import { ariaKeyShortcut } from './chord'
import { cx } from './cx'

describe('cx', () => {
  it('joins class names and skips falsy values', () => {
    expect(cx('a', 'b')).toBe('a b')
    expect(cx('a', false, null, undefined, '', 'b')).toBe('a b')
    expect(cx()).toBe('')
    expect(cx(false, undefined)).toBe('')
  })
})

describe('ariaKeyShortcut', () => {
  it('writes a registry chord the way aria-keyshortcuts wants it', () => {
    // Mod is the platform's command key: Meta on macOS, Control elsewhere.
    expect(ariaKeyShortcut('Shift+Mod+Z')).toBe(IS_MAC ? 'Shift+Meta+Z' : 'Shift+Control+Z')
    expect(ariaKeyShortcut('v')).toBe('V')
    expect(ariaKeyShortcut('Alt+ArrowUp')).toBe('Alt+ArrowUp')
    expect(ariaKeyShortcut('Ctrl+Space')).toBe('Control+Space')
  })
})
