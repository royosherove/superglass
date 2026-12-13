import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * A page names a keyboard shortcut for both keyboards, in one form: the Windows and Linux keys, then the Mac's in
 * a bracket: "Ctrl+K (Cmd+K on a Mac)". The first time a shortcut stands on a page it says both; after that the
 * Windows keys alone may stand. A key held with the pointer says both as well: "with Ctrl held (Cmd on a Mac)".
 *
 * What is read: README.md and the pages of docs/ for people who use the app. Not read: the two pages for people
 * who change the code (they spell a shortcut as the code does), the changelog and the design documents.
 *
 * A shortcut, here, is keys joined by "+" with Ctrl, Alt, Cmd, Option or Mod among them. "Shift+5" and "Enter" are
 * the same on every keyboard and are not read.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const NOT_READ = /^docs\/(?:ARCHITECTURE\.md|ui-kit\.md|changelog\.md|design\/)/
const READ = (file: string) => (file === 'README.md' || /^docs\/.+\.md$/.test(file)) && !NOT_READ.test(file)

/** The held keys in the order a page writes them. The app shows them in the same two orders: `formatChord` of src/commands/registry.ts. */
const WINDOWS_ORDER = ['Ctrl', 'Alt', 'Shift']
const MAC_ORDER = ['Ctrl', 'Option', 'Shift', 'Cmd']
const ON_A_MAC: Record<string, string> = { Ctrl: 'Cmd', Alt: 'Option' }
const ON_WINDOWS: Record<string, string> = { Cmd: 'Ctrl', Option: 'Alt', Mod: 'Ctrl' }
/** A key that a sentence would take for its own mark is written by its name. */
const NAMED: Record<string, string> = { ',': 'Comma', '.': 'Period' }

/** A phrase that keeps its keys as they are. Each stands once on its page and is taken out before the page is read. */
const ALLOWED = [
  { file: 'docs/cli.md', text: 'Ctrl+C stops the agent', why: 'the key that stops a program in a terminal, on a Mac too' },
  { file: 'docs/running.md', text: 'Ctrl+C while `start` is still starting', why: 'the key that stops a program in a terminal, on a Mac too' },
  { file: 'docs/cli.md', text: 'after Ctrl+D or a', why: 'the key that ends the input of a terminal, on a Mac too' },
  { file: 'docs/cli.md', text: '(Ctrl+D, a closed terminal) is not a no', why: 'the key that ends the input of a terminal, on a Mac too' },
  { file: 'docs/agent.md', text: 'on a Mac Shift+Cmd+Ctrl+4 for an area', why: 'the screenshot key of a Mac: no other computer has it' },
  { file: 'docs/agent.md', text: 'Option+Space on a Mac', why: 'how a Mac types a no-break space: no other computer has it' },
]

interface Page {
  file: string
  text: string
}

interface Shortcut {
  keys: string
  /** The shortcut in the bracket straight after it, the one that ends "on a Mac". */
  mac?: string
  at: number
}

const SHORTCUT = /(?<![\w+])[A-Za-z0-9]+(?:\+(?:[A-Za-z0-9]+|[/,.]))+/g
const HELD = ['Ctrl', 'Alt', 'Cmd', 'Option', 'Mod']
const MAC_BRACKET = /\s+\((\S+)\s+on\s+a\s+Mac\)/y
const SAYS_ON_A_MAC = /on\s+a\s+Mac/
/** Cmd, Option or Return as a key by itself: not the word of "Option 2" or of a table's head. */
const MAC_KEY = /(?<!\+)\b(?:Cmd|Option|Return)\b(?!\+|\s+\d|\s*\|)/g
const FUNCTION_KEY = /\bF(?:[1-9]|1[0-2])\b/
const SENTENCE_END = /[.?!](?=\s)|\n\s*\n/g

/** The shortcuts of a text, in their order. One in a Mac bracket is read as `mac` of the shortcut before it. */
function shortcutsOf(text: string): Shortcut[] {
  const found: Shortcut[] = []
  let bracketEnd = 0
  for (const match of text.matchAll(SHORTCUT)) {
    if (match.index < bracketEnd || !match[0].split('+').some((key) => HELD.includes(key))) continue
    MAC_BRACKET.lastIndex = match.index + match[0].length
    const bracket = MAC_BRACKET.exec(text)
    if (bracket) bracketEnd = MAC_BRACKET.lastIndex
    found.push({ keys: match[0], mac: bracket?.[1], at: match.index })
  }
  return found
}

function written(keys: string, names: Record<string, string>, order: string[]): string {
  const held = keys.split('+')
  const key = held.pop() ?? ''
  const named = held.map((name) => names[name] ?? name)
  return [...order.filter((name) => named.includes(name)), NAMED[key] ?? key].join('+')
}

const onWindows = (keys: string) => written(keys, ON_WINDOWS, WINDOWS_ORDER)
const onAMac = (keys: string) => written(keys, ON_A_MAC, MAC_ORDER)
const both = (keys: string) => `${onWindows(keys)} (${onAMac(onWindows(keys))} on a Mac)`
const isMacs = ({ keys }: Shortcut) => /\b(?:Cmd|Option)\b/.test(keys)

/** Where the sentence around a place begins, and its words: it ends at a full stop before a blank or at an empty line. */
function sentenceAt(text: string, at: number): { from: number; words: string } {
  let from = 0
  for (const end of text.matchAll(SENTENCE_END)) {
    if (end.index >= at) return { from, words: text.slice(from, end.index) }
    from = end.index + end[0].length
  }
  return { from, words: text.slice(from) }
}

const where = (page: Page, at: number) => `${page.file}:${page.text.slice(0, at).split('\n').length}`

/** What a page breaks of one rule: a line for each place, with the page, the line and what to write. */
type Rule = (page: Page) => string[]

const macShortcutOnlyInItsBracket: Rule = (page) =>
  shortcutsOf(page.text)
    .filter(isMacs)
    .map(({ keys, at }) => `${where(page, at)}: ${keys} stands without its Windows shortcut: write ${both(keys)}`)

const firstTimeSaysBoth: Rule = (page) => {
  const said = new Set<string>()
  return shortcutsOf(page.text)
    .filter((shortcut) => !isMacs(shortcut) && !said.has(shortcut.keys) && said.add(shortcut.keys) && shortcut.mac === undefined)
    .map(({ keys, at }) => `${where(page, at)}: ${keys} is first named here: write ${both(keys)}`)
}

const oneOrder: Rule = (page) =>
  shortcutsOf(page.text)
    .filter((shortcut) => !isMacs(shortcut))
    .filter(({ keys, mac }) => keys !== onWindows(keys) || (mac !== undefined && mac !== onAMac(keys)))
    .map(({ keys, mac, at }) => `${where(page, at)}: ${mac === undefined ? keys : `${keys} (${mac} on a Mac)`}: write ${both(keys)}`)

const macKeyOnlyOnAMac: Rule = (page) =>
  [...page.text.matchAll(MAC_KEY)]
    .filter(({ index }) => !SAYS_ON_A_MAC.test(sentenceAt(page.text, index).words))
    .map(({ 0: key, index }) => `${where(page, index)}: ${key} is a key of a Mac: ${key === 'Return' ? 'write Enter' : `name the Windows key, then (${key} on a Mac)`}`)

const functionKeySecond: Rule = (page) => {
  const shortcuts = shortcutsOf(page.text).filter(({ keys }) => !FUNCTION_KEY.test(keys))
  return [...page.text.matchAll(new RegExp(FUNCTION_KEY, 'g'))]
    .filter(({ index }) => !shortcuts.some(({ at }) => at >= sentenceAt(page.text, index).from && at < index))
    .map(({ 0: key, index }) => `${where(page, index)}: ${key} is the only key named: name a shortcut without a function key first, then ", or ${key}"`)
}

function pages(): Page[] {
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'README.md', 'docs'], { cwd: ROOT, encoding: 'utf8' })
  return listed
    .split('\0')
    .filter((file) => READ(file) && existsSync(join(ROOT, file)))
    .map((file) => ({
      file,
      text: ALLOWED.filter((allowed) => allowed.file === file).reduce((text, allowed) => text.split(allowed.text).join(''), readFileSync(join(ROOT, file), 'utf8')),
    }))
}

const madeUp = (text: string): Page => ({ file: 'made-up.md', text })
const inThePages = (rule: Rule) => pages().flatMap(rule)

describe('a page names a shortcut for Windows and for a Mac', () => {
  it('reads a shortcut out of a page with the Mac bracket after it, over a line end too', () => {
    const text = 'Press Ctrl+K (Cmd+K\n  on a Mac), then Shift+5 or Enter. Ctrl+Alt+/ opens it; Option 2 is no key, Mod+Z is one.'
    expect(shortcutsOf(text)).toEqual([
      { keys: 'Ctrl+K', mac: 'Cmd+K', at: 6 },
      { keys: 'Ctrl+Alt+/', mac: undefined, at: 56 },
      { keys: 'Mod+Z', mac: undefined, at: 97 },
    ])
  })

  it('a shortcut with Cmd or Option stands only in a bracket that ends with on a Mac, straight after its Windows shortcut', () => {
    expect(macShortcutOnlyInItsBracket(madeUp('Open it with Cmd+J.\nOr Cmd+K (Ctrl+K), or Option+Cmd+N.'))).toEqual([
      'made-up.md:1: Cmd+J stands without its Windows shortcut: write Ctrl+J (Cmd+J on a Mac)',
      'made-up.md:2: Cmd+K stands without its Windows shortcut: write Ctrl+K (Cmd+K on a Mac)',
      'made-up.md:2: Option+Cmd+N stands without its Windows shortcut: write Ctrl+Alt+N (Option+Cmd+N on a Mac)',
    ])
    expect(inThePages(macShortcutOnlyInItsBracket)).toEqual([])
  })

  it('the first time a shortcut with Ctrl or Alt stands on a page, its Mac bracket follows', () => {
    const page = madeUp('Ctrl+K (Cmd+K on a Mac) finds a command.\nCtrl+K again. Alt+R runs it. Later Alt+R (Option+R on a Mac).')
    expect(firstTimeSaysBoth(page)).toEqual(['made-up.md:2: Alt+R is first named here: write Alt+R (Option+R on a Mac)'])
    expect(inThePages(firstTimeSaysBoth)).toEqual([])
  })

  it('the Mac shortcut is the Windows one with Cmd for Ctrl and Option for Alt, in the order Ctrl, Option, Shift, Cmd', () => {
    const page = madeUp(
      ['Ctrl+Alt+N (Cmd+Option+N on a Mac)', 'Shift+Ctrl+Z (Shift+Cmd+Z on a Mac)', 'Mod+Z', 'Ctrl+, (Cmd+, on a Mac)', 'Ctrl+K (Ctrl+K on a Mac)', 'Ctrl+Alt+/ (Option+Cmd+/ on a Mac)'].join('\n'),
    )
    expect(oneOrder(page)).toEqual([
      'made-up.md:1: Ctrl+Alt+N (Cmd+Option+N on a Mac): write Ctrl+Alt+N (Option+Cmd+N on a Mac)',
      'made-up.md:2: Shift+Ctrl+Z (Shift+Cmd+Z on a Mac): write Ctrl+Shift+Z (Shift+Cmd+Z on a Mac)',
      'made-up.md:3: Mod+Z: write Ctrl+Z (Cmd+Z on a Mac)',
      'made-up.md:4: Ctrl+, (Cmd+, on a Mac): write Ctrl+Comma (Cmd+Comma on a Mac)',
      'made-up.md:5: Ctrl+K (Ctrl+K on a Mac): write Ctrl+K (Cmd+K on a Mac)',
    ])
    expect(inThePages(oneOrder)).toEqual([])
  })

  it('Cmd, Option and Return are named only in a sentence that says on a Mac', () => {
    const page = madeUp(
      ['A click with Ctrl or Cmd held opens it.', 'A drag with Alt held (Option', 'on a Mac) copies it. Return sends it.', 'Cmd/Ctrl+C copies.', '| Option | Default |', '"Option 2 removed." Ctrl+K (Cmd+K on a Mac).'].join('\n'),
    )
    expect(macKeyOnlyOnAMac(page)).toEqual([
      'made-up.md:1: Cmd is a key of a Mac: name the Windows key, then (Cmd on a Mac)',
      'made-up.md:3: Return is a key of a Mac: write Enter',
      'made-up.md:4: Cmd is a key of a Mac: name the Windows key, then (Cmd on a Mac)',
    ])
    expect(inThePages(macKeyOnlyOnAMac)).toEqual([])
  })

  it('a function key is named only after a shortcut without one', () => {
    const page = madeUp('Ctrl+Alt+/ (Option+Cmd+/ on a Mac), or F1, opens the tutorials.\nF6 goes to the next part. Ctrl+F5, or F5.')
    expect(functionKeySecond(page)).toEqual([
      'made-up.md:2: F6 is the only key named: name a shortcut without a function key first, then ", or F6"',
      'made-up.md:2: F5 is the only key named: name a shortcut without a function key first, then ", or F5"',
      'made-up.md:2: F5 is the only key named: name a shortcut without a function key first, then ", or F5"',
    ])
    expect(inThePages(functionKeySecond)).toEqual([])
  })

  it('the pages are read, and every allowed text still stands on its page', () => {
    const read = pages().map(({ file }) => file)
    expect(read).toEqual(expect.arrayContaining(['README.md', 'docs/agent.md', 'docs/api.md']))
    expect(read.filter((file) => !READ(file))).toEqual([])
    const times = ALLOWED.map(({ file, text, why }) => ({ file, text, why, times: readFileSync(join(ROOT, file), 'utf8').split(text).length - 1 }))
    expect(times.filter((allowed) => allowed.times !== 1 || allowed.why === '')).toEqual([])
  })
})
