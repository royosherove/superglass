import type { Platform } from './registry'

/*
 * THE KEYS THAT A BROWSER OR THE SYSTEM USES ITSELF, in one table. The tests hold every command to it
 * (./defs/platformKeys.test.ts), so a new command cannot land on a key that a person's computer keeps.
 *
 * What a row says of its chord:
 * - 'never': the page never hears the key. No command stands on it.
 * - 'leave': the page hears it first, and a person needs what the browser does with it. No command stands on it.
 * - 'take': the browser has a use for it, and a command of the app takes the key and cancels the browser's.
 * - 'loss': a system or another program takes it on some computers. Only the commands in `only` stand on it:
 *   each has a second way that works there.
 * A chord with no row is free.
 *
 * Nothing here was pressed on a Windows computer. `sure` says how each row is known. `exists` is 'know' where the
 * maker's own page of keyboard shortcuts names the chord (Chrome's, Edge's, Firefox's, ChromeOS's, GNOME's,
 * NVDA's, Windows Magnifier's, as they read in December 2026) and 'guess' where it comes from memory or from
 * somebody else's page. `pageFirst` is 'know' where a source says who gets the key first, the page or the
 * browser, and 'guess' where that is believed.
 *
 * What a row cannot say, because a row is one chord:
 * - The Windows key with any other key is the system's.
 * - Alt with a letter can open a menu of the browser: Chrome and Edge use D, E and F, and Firefox's letters change
 *   with its language.
 * - Alt pressed and let go with no other key in between hands the keyboard to the browser's menu. After a drag
 *   with Alt held, the next key may go there. Whether the pointer's press in between prevents it is not known.
 * - On some Linux desktops a drag with Alt held moves the window, and the page never sees that drag.
 * - 'take' is true on the drawing. In a text field a command that does not run from a field cancels nothing, so
 *   the browser acts: Ctrl+D in the chat's box is the browser's bookmark.
 */

type PageSays = 'never' | 'leave' | 'take' | 'loss'
type Sure = 'know' | 'guess'

export interface BrowserKey {
  /** One chord, written as the registry writes it (`canonicalChord`). */
  chord: string
  /** Who uses the chord, and for what. */
  use: string
  page: PageSays
  sure: { exists: Sure; pageFirst: Sure }
  /** On a row that is true of one system alone. It narrows what the row says, not which commands the row holds. */
  where?: 'windows' | 'linux' | 'chromeos'
  /** On a 'loss' row: the commands that stand on the chord all the same. */
  only?: string[]
}

type Row = Omit<BrowserKey, 'chord'>

/** The maker's page names the chord, and a source says who gets it first. */
const SAID: Row['sure'] = { exists: 'know', pageFirst: 'know' }
/** The maker's page names the chord; who gets it first is believed. */
const SEEN: Row['sure'] = { exists: 'know', pageFirst: 'guess' }
const GUESS: Row['sure'] = { exists: 'guess', pageFirst: 'guess' }

/** One row for each chord of `chords`, which are separated by a space. */
const rows = (page: PageSays, chords: string, use: string, sure: Row['sure'], where?: Row['where']): BrowserKey[] =>
  chords.split(' ').map((chord) => ({ chord, use, page, sure, ...(where && { where }) }))
const never = (chords: string, use: string, sure: Row['sure'], where?: Row['where']): BrowserKey[] => rows('never', chords, use, sure, where)
const leave = (chords: string, use: string, sure: Row['sure']): BrowserKey[] => rows('leave', chords, use, sure)
const take = (chords: string, use: string, sure: Row['sure'], where?: Row['where']): BrowserKey[] => rows('take', chords, use, sure, where)
const loss = (chord: string, where: Row['where'], use: string, sure: Row['sure'], only: string): BrowserKey => ({ ...rows('loss', chord, use, sure, where)[0], only: [only] })

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const digits = (held: string): string => DIGITS.map((digit) => `${held}+${digit}`).join(' ')

export const BROWSER_KEYS: Record<Platform, readonly BrowserKey[]> = {
  mac: [
    ...never('Mod+N Mod+T Mod+W Shift+Mod+N Shift+Mod+W', 'The browser: a new window, a new tab, close the tab, a private window, close the window', SEEN),
    ...never('Shift+Mod+T Mod+Q', 'The browser: the closed tab again, quit', GUESS),
    ...never('Mod+H Mod+M', 'macOS: hide the app, put the window in the Dock', GUESS),
    ...leave('Mod+L Mod+R', 'The browser: the address bar, reload', SEEN),
  ],
  other: [
    ...never('Mod+N Mod+T Mod+W', 'The browser: a new window, a new tab, close the tab', SAID),
    ...never('Shift+Mod+N Shift+Mod+T Shift+Mod+W', 'The browser: a private window, the closed tab again, close the window', SEEN),
    ...never('Mod+Tab', 'The browser: the next tab', SAID),
    ...never('Shift+Mod+Tab Mod+PageUp Mod+PageDown', 'The browser: the previous and the next tab', SEEN),
    ...never('Mod+F4', 'The browser: close the tab', SEEN),
    ...never('Mod+Q', 'Quit: Firefox on Linux, and Chrome when it is held', SEEN),
    ...never('Shift+Mod+Q', 'Quit Firefox on Windows; sign out of a Chromebook', SEEN),
    ...never('Alt+F4 Alt+Space', "The system: close the window, the window's menu", SEEN),
    ...never('Alt+Tab', 'The system: another window', GUESS),
    ...never('Alt+Escape', 'The system: another window', SEEN),
    ...never('Mod+Escape Shift+Mod+Escape', 'Windows: the Start menu, the Task Manager', GUESS, 'windows'),
    ...never('Alt+Mod+Delete', 'The system: the security screen of Windows, the power-off dialog of GNOME', SEEN),

    ...leave('Mod+L Alt+D', 'The address bar', SEEN),
    ...leave('Mod+R Shift+Mod+R F5 Mod+F5 Shift+F5', 'Reload', SEEN),
    ...leave('Mod+F F3', 'Find on the page, find the next', SEEN),
    ...leave('Mod+H Mod+P Mod+U', "History, print, the page's source", SEEN),
    ...leave('Shift+Mod+Delete', 'Clear the browsing data', SEEN),
    ...leave('Shift+Mod+I Shift+Mod+J Shift+Mod+C F12', "The browser's tools for developers", SEEN),
    ...leave(digits('Mod'), 'Go to a tab', SEEN),
    ...leave('F11 Alt+Home Shift+Escape', "Full screen, the home page, the browser's task manager", SEEN),
    ...leave('Alt+F Alt+E', "Chrome's and Edge's menu", SEEN),
    ...leave('Shift+Mod+B', 'The bookmarks bar', SEEN),
    ...leave('Shift+Mod+M', "Edge: another profile; Firefox: a phone's view of the page", SEEN),
    ...leave('Shift+Mod+P', 'Firefox: a private window', SEEN),
    ...leave('Shift+Mod+V', 'Paste as plain text', GUESS),

    ...take('Mod+S', 'Save the page', SAID),
    ...take('Mod+O Mod+D Mod+K', 'Open a file, bookmark the page, search', SEEN),
    ...take('Mod+A', 'Select the whole page', GUESS),
    ...take('Mod+E Mod+G Shift+Mod+G Mod+J', 'Search, find the next and the previous, downloads', SEEN),
    ...take('Mod+B Mod+I', "Firefox: the bookmarks at the side, the page's info", SEEN),
    ...take('Mod+= Mod+- Mod+0', "The browser's zoom", SEEN),
    ...take('Shift+Mod+= Shift+Mod+- Shift+Mod+0', "The browser's zoom", GUESS),
    ...take('Shift+Mod+A Shift+Mod+O', "Chrome's search of tabs and Firefox's add-ons; the bookmarks", SEEN),
    ...take('Shift+Mod+S', 'Firefox and Edge: a screenshot', SEEN),
    ...take('Shift+Mod+E Shift+Mod+L', 'Edge: search at the side, paste and search', SEEN),
    ...take('Shift+Mod+. Shift+Mod+,', 'Edge: Copilot, tabs at the side', GUESS),
    ...take('Alt+ArrowLeft Alt+ArrowRight', 'Back, Forward', SEEN),
    ...take('Mod+[ Mod+]', 'Firefox: Back, Forward', SEEN, 'linux'),
    ...take(digits('Alt'), 'Go to a tab', SEEN, 'linux'),
    ...take('Alt+B Alt+H Alt+S Alt+T Alt+V', 'A menu of Firefox in English', GUESS),
    ...take('Alt+Shift+T Alt+Shift+B Alt+Shift+A', "Chrome and Edge: the keyboard to the browser's row of buttons, to the bookmarks bar, to a dialog that waits", SEEN),
    ...take('F1', 'Help', SEEN),
    ...take('F6 Shift+F6', "The next and the previous part of the browser's window", SEEN),
    ...take('F7', 'Move through the page with a caret', SEEN),
    ...take('F9', 'Firefox on Windows and Edge: the reader view', GUESS),
    ...take('Shift+F10', 'The right-click menu', SEEN),

    loss('Alt+Mod+N', 'windows', 'NVDA, the free screen reader, starts on it', SEEN, 'file.new'),
    loss('Alt+Mod+ArrowUp', 'windows', 'Windows Magnifier moves its view while it runs; old Intel drivers turn the screen', SEEN, 'insert.connected.above'),
    loss('Alt+Mod+ArrowDown', 'windows', 'Windows Magnifier moves its view while it runs; old Intel drivers turn the screen', SEEN, 'insert.connected.below'),
    loss('Alt+R', 'windows', "The overlay of NVIDIA's and of AMD's software", GUESS, 'suggest.open'),
    loss('Alt+Mod+ArrowUp', 'linux', 'Some desktops go to another workspace', GUESS, 'insert.connected.above'),
    loss('Alt+Mod+ArrowDown', 'linux', 'Some desktops go to another workspace', GUESS, 'insert.connected.below'),
    loss('Alt+Mod+T', 'linux', 'Ubuntu opens a terminal', GUESS, 'tabs.new'),
    loss('Alt+Mod+T', 'chromeos', 'A Chromebook opens its terminal', GUESS, 'tabs.new'),
    loss('Alt+Mod+Z', 'chromeos', 'A Chromebook turns its screen reader on and off', SEEN, 'file.reopenPrevious'),
    loss('Alt+Mod+/', 'chromeos', 'A Chromebook shows its list of shortcuts', GUESS, 'help.tutorials'),
    loss('Alt+[', 'chromeos', 'A Chromebook puts the window at the left', SEEN, 'layer.reorderDown'),
    loss('Alt+]', 'chromeos', 'A Chromebook puts the window at the right', GUESS, 'layer.reorderUp'),
    loss('Alt+=', 'chromeos', 'A Chromebook makes the window as large as the screen', GUESS, 'layer.spreadMore'),
    loss('Alt+-', 'chromeos', 'A Chromebook puts the window away', GUESS, 'layer.spreadLess'),
    ...DIGITS.map((digit) => loss(`Alt+${digit}`, 'chromeos', 'A Chromebook opens an app of its shelf', SEEN, `view.saved.${digit}`)),
  ],
}
