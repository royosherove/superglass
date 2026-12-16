import type { Page } from '@playwright/test'
import { chordOf } from './helpers.ts'

/*
 * A chord pressed as a person presses it on Windows (Linux is the same) and on a Mac. The app reads which of
 * the two it is on once, as its page loads (`IS_MAC` of src/commands/registry.ts, from `navigator.platform`), so
 * a case tells the page before it opens it. A chord is written as the registry writes it: 'Alt+U', 'Mod+K'.
 */

export type Platform = 'windows' | 'mac'

/** The key that plays and pauses, by the name Playwright presses it: the app's own word for it, declared once. */
export { PLAY_KEY } from '../src/factory/words/playKey.ts'

const NAVIGATOR_PLATFORM: Record<Platform, string> = { windows: 'Win32', mac: 'MacIntel' }

/** Tells the page, before it loads, which computer it is on. */
export async function tellPlatform(page: Page, platform: Platform): Promise<void> {
  await page.addInitScript((answer) => Object.defineProperty(navigator, 'platform', { get: () => answer }), NAVIGATOR_PLATFORM[platform])
}

/** What a US Mac keyboard types for Option with a letter: the key's event carries this sign, not the letter. */
const OPTION_TYPES: Record<string, string> = { U: 'Dead', X: '≈', C: 'ç', W: '„' }
/** The held keys as the browser's own protocol counts them. */
const HELD_BIT: Record<string, number> = { Alt: 1, Control: 2, Meta: 4, Shift: 8 }

/** The keys of a chord by the names Playwright presses them: Mod is Ctrl on Windows and Cmd on a Mac. */
function keysOf(chord: string, platform: Platform): { held: string[]; key: string } {
  const parts = chord.split('+')
  const key = parts.pop() ?? ''
  const held = parts.map((part) => (part === 'Mod' ? (platform === 'mac' ? 'Meta' : 'Control') : part === 'Ctrl' ? 'Control' : part))
  return { held, key }
}

/**
 * Presses a chord on the page. On a Mac, Option with a letter arrives as it does there: the event names the sign
 * that Option types and the key's place, so the app has to read the place.
 */
export async function pressChord(page: Page, chord: string, platform: Platform): Promise<void> {
  const { held, key } = keysOf(chord, platform)
  const code = /^[A-Z]$/.test(key) ? `Key${key}` : key
  if (!(platform === 'mac' && held.includes('Alt') && code !== key)) {
    await page.keyboard.press([...held, code].join('+'))
    return
  }
  const sign = OPTION_TYPES[key]
  if (sign === undefined) throw new Error(`Say in OPTION_TYPES what Option+${key} types on a Mac.`)
  const event = { modifiers: held.reduce((bits, name) => bits | HELD_BIT[name], 0), key: sign, code, windowsVirtualKeyCode: key.charCodeAt(0) }
  const browser = await page.context().newCDPSession(page)
  for (const name of held) await page.keyboard.down(name)
  await browser.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...event })
  await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event })
  for (const name of [...held].reverse()) await page.keyboard.up(name)
  await browser.detach()
}

/**
 * Runs a command that a case needs only on its way. In the advanced interface it presses the key that the app
 * names for the command. In the simple interface it runs the command itself, so that such a case does not lean
 * on a bare letter being a shortcut there. The page says which interface it is in and which computer it is on.
 */
export async function pressOrRun(page: Page, command: string): Promise<void> {
  const { simple, platform } = await page.evaluate(() => ({
    simple: document.querySelector('.app')?.classList.contains('app--lean') === true,
    platform: navigator.platform,
  }))
  if (simple) {
    if (!(await page.evaluate((id) => window.__app.runCommand(id) as boolean, command))) throw new Error(`The command ${command} did not run.`)
    return
  }
  const chord: string | undefined = await chordOf(page, command).catch(() => undefined)
  if (!chord) throw new Error(`The command ${command} has no key to press.`)
  await pressChord(page, chord, platform === NAVIGATOR_PLATFORM.mac ? 'mac' : 'windows')
}
