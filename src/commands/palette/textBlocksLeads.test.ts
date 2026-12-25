// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { conceptById, CONCEPTS } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { awsForLibrary, searchWithAws } from '../../ui/rail/aws'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import { packGroups } from '../../ui/rail/packGroups'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { AS_LONG_AS_IT_TAKES, hintTypingsOf, leadsTo, ledElsewhere, ledInTheLibrary, typingsOf } from './packLeads'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * WHAT LED BEFORE THE PACK “TEXT BLOCKS” CAME STILL LEADS. Every beginning of the names of its three shapes, Title, Code block and Terminal,
 * of every word of their hints and of their everyday words, typed into the list of commands and into the Library. Walked on the real registry, in the classic and the simple
 * UI, in AI factory and in Basic, with the list opened for anything and by “/” to add a shape. A typing leads to its first row, or to the
 * first row that can run where the first is greyed; scattered letters alone lead to nothing.
 *
 * The command that renames a layer led for “title”: it leads still where the list is opened for anything, and the shape stands right under
 * it. After “/” the shape leads, as every shape whose name is typed does. The row that adds the outline of a text led for “heading”, for
 * “caption” and for “text”: it leads still, and a Title is found under it by “heading”, an everyday word of its file. Nothing led for
 * “headline” and for “monospace”: a Title leads for them.
 *
 * Two whole names lead anew. Nothing led for “code block”: the Code block leads. “terminal” led with the shape Terminal agent: it is the whole
 * name of the Terminal, which leads for it, and Terminal agent stands right under it. A typing that goes on behind the word, “terminal agent”,
 * “terminal session”, “data transfer terminal”, leads where it led, and so does every beginning of either name.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface outlives a test: every other file of the folder reads the classic UI's list.
afterEach(() => chooseShell('full'))

const c = (shape: string) => `insert.concept.${shape}`
const TITLE = 'text-blocks-title'
const CODE_BLOCK = 'text-blocks-code-block'
const TERMINAL = 'text-blocks-terminal'
const TEXT_BLOCKS: readonly string[] = CONCEPTS.filter((spec) => spec.id.startsWith('text-blocks-')).map((spec) => spec.id)
const STATES: readonly [Shell, ListState][] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]
const DOORS: readonly [door: string, toAddAShape: boolean][] = [
  ['for anything', false],
  ['to add a shape', true],
]
/** The command that led for the whole name before the pack came, in every list: it leads still where the list is opened for anything. */
const A_COMMAND_LED = 'layer.rename'
/** What begins the name, the words of the hint and the words of a text and a note, each with the row that led in every list: it leads there still. */
const STILL_LEADS: Readonly<Record<string, string>> = {
  t: 'insert.text',
  te: 'insert.text',
  text: 'insert.text',
  headi: 'insert.text',
  heading: 'insert.text',
  caption: 'insert.text',
  words: 'insert.text',
  note: 'insert.note',
  label: 'view.labels',
  head: c('kiro-headless'),
  headl: c('kiro-headless'),
  mono: 'look.icons.mono.all',
  large: 'settings.drawingTextSizes',
  line: 'tool.connect',
  font: 'settings.textSize',
  name: 'select.byName',
  drawing: 'help.tutorial.drawing',
  part: 'focus.next',
  block: 'insert.block',
  code: c('code-push'),
  cod: c('code-push'),
  'code push': c('code-push'),
  'code step': c('code-step'),
  'code review': c('code-review'),
  termina: c('terminal-agent'),
  'terminal a': c('terminal-agent'),
  'terminal agent': c('terminal-agent'),
  'terminal session': c('programs-terminal-session'),
  'data transfer terminal': c('aws-data-transfer-terminal'),
  'aws data transfer terminal': c('aws-data-transfer-terminal'),
  console: c('agent-console'),
  shell: c('strands-shell'),
  prompt: 'agent.connect',
  source: c('source-control'),
  'command line': c('aws-command-line-interface'),
}
/** The two whole names that lead anew, in any capitals: nothing led for the first, and the shape Terminal agent led for the second and stands right under it. */
const WHOLE_NAMES: ReadonlyArray<readonly [typed: string, rows: readonly string[]]> = [
  ['code block', [c(CODE_BLOCK)]],
  ['Code Block', [c(CODE_BLOCK)]],
  ['terminal', [c(TERMINAL), c('terminal-agent')]],
  ['Terminal', [c(TERMINAL), c('terminal-agent')]],
  ['TERMINAL', [c(TERMINAL), c('terminal-agent')]],
]
/** The commands that led on the way to the name before the pack came: each leads still where the list is opened for anything. */
const ON_THE_WAY_TO_THE_NAME: Readonly<Record<string, string>> = { tit: 'settings.drawingTextSizes', titl: A_COMMAND_LED }
/** The typings that found nothing before the pack came: a Title leads for each. */
const NOTHING_LED: readonly string[] = ['monos', 'monospace']
/** The everyday words of the file that found nothing, from the letters at which nothing else is found: the classic UI's list of Basic does not read them. */
const EVERYDAY_WORDS: readonly string[] = ['headli', 'headline']

describe.each(STATES)('the list of commands of the %s UI in the state %s, with the pack “Text blocks”', (shell, state) => {
  const enterList = () => {
    chooseShell(shell)
    enter(state)
    return offered()
  }
  const leads = (typed: string, toAddAShape: boolean) => leadsTo(enterList(), typed, toAddAShape).to?.id
  const rows = (typed: string, toAddAShape: boolean) => listed(enterList(), typed, [], toAddAShape).map((row) => row.command.id)
  // The classic UI's list of Basic finds a shape by its name and its hint, not by the everyday words of its file.
  const readsEverydayWords = !(shell === 'full' && state === 'BASIC')

  it('holds the three shapes of the pack, under the names Title, Code block and Terminal', () => {
    expect(TEXT_BLOCKS).toEqual([TITLE, CODE_BLOCK, TERMINAL])
    expect(TEXT_BLOCKS.map((id) => conceptById(id)?.name)).toEqual(['Title', 'Code block', 'Terminal'])
  })

  it.each(DOORS)('leads with a Code block for “code block” and with a Terminal for “terminal”, each typed whole in any capitals, and the shape Terminal agent stands right under the Terminal, opened %s', (_door, toAddAShape) => {
    for (const [typed, first] of WHOLE_NAMES) {
      expect(rows(typed, toAddAShape).slice(0, first.length), typed).toEqual(first)
      expect(leads(typed, toAddAShape), typed).toBe(first[0])
    }
  })

  it('still leads with the row that led one letter behind the whole word, “terminal s”: the command that connects an agent where the list is opened for anything and the shape Terminal session after “/”, and the Terminal stands right under it', () => {
    expect(rows('terminal s', false).slice(0, 2)).toEqual(['agent.connect', c(TERMINAL)])
    expect(rows('terminal s', true).slice(0, 3)).toEqual([c('programs-terminal-session'), 'agent.connect', c(TERMINAL)])
    expect(['terminal se', 'terminal session'].map((typed) => leads(typed, true))).toEqual([c('programs-terminal-session'), c('programs-terminal-session')])
  })

  it.each(DOORS)('still leads with Title for the name of the pack, from “text blo” to “text blocks”, and the two shapes that came after it stand under it, opened %s', (_door, toAddAShape) => {
    for (const typed of ['text blo', 'text bloc', 'text block', 'text blocks']) expect([leads(typed, toAddAShape), rows(typed, toAddAShape).slice(1, 3).sort()], typed).toEqual([c(TITLE), [c(CODE_BLOCK), c(TERMINAL)]])
  })

  it.each(DOORS)('finds a Code block by “snippet”, which found nothing, where the everyday words of a file are read, opened %s', (_door, toAddAShape) => {
    expect(leads('snippet', toAddAShape)).toBe(readsEverydayWords ? c(CODE_BLOCK) : undefined)
  })

  it('still leads with the command that renames a layer for “title” and “Title”, where the list is opened for anything, and the shape stands right under it', () => {
    for (const typed of ['title', 'Title']) expect(rows(typed, false).slice(0, 2), typed).toEqual([A_COMMAND_LED, c(TITLE)])
  })

  it('lists a Title before every other shape for its whole name, and leads with it, opened to add a shape', () => {
    expect(rows('title', true).filter((id) => id.startsWith('insert.'))[0]).toBe(c(TITLE))
    expect(leads('title', true)).toBe(c(TITLE))
  })

  it.each(DOORS)('still leads where it led for what begins the name and for words of the hint, “t” to the outline of a text, “tit” to the sizes of the text and “large” with it, opened %s', (_door, toAddAShape) => {
    expect(Object.fromEntries(Object.keys(STILL_LEADS).map((word) => [word, leads(word, toAddAShape)]))).toEqual(STILL_LEADS)
  })

  it('still leads with the command that led for “tit” and “titl” where the list is opened for anything; after “/” a Title, whose name is begun, takes the row from a command, as every shape does', () => {
    expect(Object.fromEntries(Object.keys(ON_THE_WAY_TO_THE_NAME).map((typed) => [typed, leads(typed, false)]))).toEqual(ON_THE_WAY_TO_THE_NAME)
    expect(Object.keys(ON_THE_WAY_TO_THE_NAME).map((typed) => leads(typed, true))).toEqual([c(TITLE), c(TITLE)])
  })

  it.each(DOORS)('still leads with the outline of a text for “text” and every beginning of it, and with the outline of a note for “note”, opened %s', (_door, toAddAShape) => {
    for (const typed of ['t', 'te', 'tex', 'text']) expect(leads(typed, toAddAShape), typed).toBe('insert.text')
    expect(leads('note', toAddAShape)).toBe('insert.note')
  })

  it.each(DOORS)('finds a Title by “heading” under the outline of a text, which led for it, where the everyday words of a file are read, opened %s', (_door, toAddAShape) => {
    expect(rows('heading', toAddAShape)[0]).toBe('insert.text')
    expect(rows('heading', toAddAShape).includes(c(TITLE))).toBe(readsEverydayWords)
  })

  it.each(DOORS)('leads to a Title for “monospace”, from the letters at which nothing else was found, opened %s', (_door, toAddAShape) => {
    expect(NOTHING_LED.map((word) => leads(word, toAddAShape))).toEqual(NOTHING_LED.map(() => c(TITLE)))
  })

  it.each(DOORS)('leads to a Title for “headline”, which found nothing, where the everyday words of a file are read, opened %s', (_door, toAddAShape) => {
    expect(EVERYDAY_WORDS.map((word) => leads(word, toAddAShape))).toEqual(EVERYDAY_WORDS.map(() => (readsEverydayWords ? c(TITLE) : undefined)))
  })
})

const ofThePack = (command: Command): boolean => TEXT_BLOCKS.map(c).includes(command.id)
/** Every other shape came before this one: the list as it was holds them all. */
const nothingCameAfter = (): boolean => false
/** Every beginning of the name, of every word of the hint and of the everyday words, and of the words of a text and a note. */
const ON_THE_WAY = [
  ...new Set([
    ...typingsOf(['title', 'code block', 'terminal']),
    ...hintTypingsOf(TEXT_BLOCKS),
    ...typingsOf(['heading', 'headline', 'titles', 'caption', 'banner', 'text', 'text blocks', 'note', 'label', 'header', 'words', 'block', 'blocks', 'mono']),
    ...typingsOf(['snippet', 'console', 'shell', 'prompt', 'source', 'command line', 'terminal agent', 'terminal session', 'data transfer terminal', 'aws data transfer terminal', 'code push', 'code step', 'code review']),
  ]),
]
/** The whole names that lead anew: every other typing on the way leads where it led. */
const LEAD_ANEW = new Set(['terminal'])
const ELSEWHERE = ON_THE_WAY.filter((typed) => !LEAD_ANEW.has(typed))

/** The eight lists: each interface in AI factory and in Basic, opened for anything and then by “/”. */
const LISTS: ReadonlyArray<readonly [shell: Shell, state: ListState, afterTheKey: boolean]> = STATES.flatMap(([shell, state]) => DOORS.map(([, afterTheKey]) => [shell, state, afterTheKey] as const))

describe('the list of commands with the pack “Text blocks”', () => {
  it.each(LISTS)('leads with a shape of the pack only where nothing led before, but for “terminal” typed whole (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey) => {
    expect(ledElsewhere(ELSEWHERE, ofThePack, shell, state, afterTheKey, nothingCameAfter)).toEqual([])
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has no table of who steps aside. A shape of the pack leads there only for a word typed whole: a word of its name or one of its
 * everyday words. A word that is only begun and a word of the hint stay with the shape that led before the pack came. Two whole typings moved,
 * each by the standing rule of the Library that a whole word of a name leads: “terminal”, the name of the Terminal, from the shape Terminal
 * agent, and “block”, a word of the name Code block, from a disk of Google Cloud that holds the word in its hint alone.
 */
const MOVED_IN_THE_LIBRARY: Record<string, readonly string[]> = { 'terminal-agent': ['terminal'], 'gcp-hyperdisk': ['block'] }
/** What the Library led to on the way to the name, for words of the hint and for the words of a text and a note before the pack came: it leads there still. */
const LIBRARY_STILL_LEADS: Readonly<Record<string, string>> = {
  t: 'triage-agent',
  ti: 'programs-timer',
  te: 'telegram',
  text: 'sms',
  note: 'file-context',
  label: 'triage-agent',
  head: 'kiro-headless',
  headl: 'kiro-headless',
  header: 'abstract-definition',
  large: 'gcp-bigquery',
  line: 'terminal-agent',
  name: 'domain-owner',
  part: 'external',
  bloc: 'gcp-hyperdisk',
  code: 'code-push',
  termina: 'terminal-agent',
  'terminal agent': 'terminal-agent',
  'terminal session': 'programs-terminal-session',
  console: 'agent-console',
  shell: 'strands-shell',
}

describe('the Library with the pack “Text blocks”', () => {
  const found = (typed: string) => searchLibrary(libraryEntries(), typed)
  const leads = (typed: string): string | undefined => found(typed).entries[found(typed).best]?.id
  const withAws = (typed: string): string | undefined => {
    const all = searchWithAws(libraryEntries(), awsForLibrary(), typed)
    return all.entries[all.best]?.id
  }

  it('leads with a shape of the pack only where nothing led before, but for “terminal” and “block” typed whole', () => {
    expect(ledInTheLibrary(ON_THE_WAY, (shape) => shape.startsWith('text-blocks-'), nothingCameAfter)).toEqual(MOVED_IN_THE_LIBRARY)
  })

  it('leads to a Title for its whole name and for “heading” and “headline”, which nothing led for', () => {
    expect(['title', 'Title', 'heading', 'headline'].map(leads)).toEqual([TITLE, TITLE, TITLE, TITLE])
  })

  it('lists a Title for “text”, the name of its outline, under the shape that led for it', () => {
    expect(found('text').entries.map((entry) => entry.id)).toContain(TITLE)
    expect(leads('text')).toBe(LIBRARY_STILL_LEADS.text)
  })

  it('still leads where it led on the way to the name, for words of the hint and for “text” and “note”', () => {
    expect(Object.fromEntries(Object.keys(LIBRARY_STILL_LEADS).map((word) => [word, leads(word)]))).toEqual(LIBRARY_STILL_LEADS)
  })

  it('with the shapes of AWS shown, still leads with what led for “text” and “note”; the name, begun from “tit” and typed whole, leads to a Title, as it does without them', () => {
    expect(['text', 'note', 'tit', 'title'].map(withAws)).toEqual(['sms', 'file-context', TITLE, TITLE])
    expect(['tit', 'title'].map(leads)).toEqual([TITLE, TITLE])
  })

  it('leads to a Code block for “code block”, “block” and “snippet” and to a Terminal for “terminal”, in any capitals', () => {
    expect(['code block', 'Code Block', 'block', 'snippet', 'terminal', 'TERMINAL'].map(leads)).toEqual([CODE_BLOCK, CODE_BLOCK, CODE_BLOCK, CODE_BLOCK, TERMINAL, TERMINAL])
    expect(['code block', 'terminal'].map(withAws)).toEqual([CODE_BLOCK, TERMINAL])
  })

  it('shows the pack by pack between “Tests” and “Threat modelling”, with its three shapes, which stand in Architecture by category', () => {
    const packs = packGroups()
    const at = packs.findIndex((pack) => pack.pack === 'text-blocks')
    expect(packs.slice(at - 1, at + 2).map((pack) => pack.group)).toEqual(['Tests', 'Text blocks', 'Threat modelling'])
    expect(packs[at].concepts.map((shape) => shape.id)).toEqual(TEXT_BLOCKS)
    expect(libraryEntries().filter((entry) => TEXT_BLOCKS.includes(entry.id)).map((entry) => entry.group)).toEqual(['Architecture', 'Architecture', 'Architecture'])
  })
})
