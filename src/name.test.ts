import { readFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { describe, expect, it } from 'vitest'
import { COMMANDS } from '../cli/run'
import { EARLIER, NAME, nameForms, NPM_PACKAGE, TECH, techForms, type NameWords, type TechWords } from './name.mjs'

/** A made-up name that may be held: each case below changes one word of it. */
const MADE_UP: NameWords = { display: 'Made Up', article: 'a', command: 'made-up' }

/** Each mark that a display name may not hold, with those who read it as more than a letter. */
const MARKS: [mark: string, readers: string][] = [
  ['"', "a shell line in double quotes, a line of YAML, HTML and a file's name read"],
  ['$', 'a shell line in double quotes and a pattern read'],
  ['`', 'a shell line in double quotes and a line of YAML read'],
  ['\\', "a shell line in double quotes, a pattern and a file's name read"],
  ['&', "a .cmd file's echo, a line of YAML and HTML read"],
  ['|', "a .cmd file's echo, a line of YAML, a pattern and a file's name read"],
  ['<', "a .cmd file's echo, HTML and a file's name read"],
  ['>', "a .cmd file's echo, a line of YAML, HTML and a file's name read"],
  ['^', "a .cmd file's echo and a pattern read"],
  ['%', "a .cmd file's echo and a line of YAML read"],
  ['!', "a .cmd file's echo and a line of YAML read"],
  ['(', "a .cmd file's echo and a pattern read"],
  [')', "a .cmd file's echo and a pattern read"],
  [':', "a line of YAML and a file's name read"],
  ['#', 'a line of YAML reads'],
  ['*', "a line of YAML, a pattern and a file's name read"],
  ["'", 'a line of YAML and HTML read'],
  ['@', 'a line of YAML reads'],
  ['[', 'a line of YAML and a pattern read'],
  [']', 'a line of YAML and a pattern read'],
  ['{', 'a line of YAML and a pattern read'],
  ['}', 'a line of YAML and a pattern read'],
  [',', 'a line of YAML reads'],
  ['.', 'a pattern reads'],
  ['+', 'a pattern reads'],
  ['?', "a pattern and a file's name read"],
  ['/', "a file's name reads"],
]

describe('what the three words of the name may hold', () => {
  it('takes the name of today', () => {
    expect(nameForms({ display: NAME.display, article: NAME.article, command: NAME.command })).toEqual(NAME)
  })

  it.each(MARKS)('refuses a display name that holds %s, and says who reads it otherwise', (mark, readers) => {
    expect(() => nameForms({ ...MADE_UP, display: `Made${mark}Up` })).toThrow(`The display name may not hold ${mark} (${readers} it as more than a letter).`)
  })

  it.each([
    ['a space at its beginning', ' Made Up'],
    ['a space at its end', 'Made Up '],
    ['two spaces together', 'Made  Up'],
    ['a tab', 'Made\tUp'],
    ['a line break', 'Made\nUp'],
    ['no letter', ''],
  ])('refuses a display name with %s', (_what, display) => {
    expect(() => nameForms({ ...MADE_UP, display })).toThrow('one line of words with single spaces between them')
  })

  it.each([
    ['a tab', 'Made\tUp', 'U+0009, its character 5, behind e'],
    ['a space that does not break', 'Made\u00a0Up', 'U+00A0, its character 5, behind e'],
    ['a wide blank', 'Made Up\u3000', 'U+3000, its character 8, behind p'],
    ['a narrow space that does not break', 'Made\u202fUp', 'U+202F, its character 5, behind e'],
    ['the mark of a file’s byte order at its beginning', '\ufeffMade', 'U+FEFF, its character 1'],
  ])('names, by its number and its place, %s: white space that is no plain space, which a person takes for one', (_what, display, where) => {
    expect(() => nameForms({ ...MADE_UP, display })).toThrow(`The display name is one line of words with single spaces between them, and no space at either end: it holds white space that is no plain space (${where}).`)
  })

  it.each([
    ['a zero-width space', '\u200b', 'U+200B'],
    ['a bell', '\u0007', 'U+0007'],
    ['a mark of direction', '\u202e', 'U+202E'],
    ['the control that ends a line, U+0085', '\u0085', 'U+0085'],
    ['a soft hyphen', '\u00ad', 'U+00AD'],
    ['a joiner of two letters', '\u200d', 'U+200D'],
    // What a reader's eye passes over: no control and no format character, and not seen all the same.
    ['a joiner of graphemes', '\u034f', 'U+034F'],
    ['the selector that makes a sign a picture', '\ufe0f', 'U+FE0F'],
    ['a selector of a variant', '\ufe00', 'U+FE00'],
    ['a selector of a variant beyond the first plane', '\u{e0100}', 'U+E0100'],
    ['a filler of Hangul, U+115F', '\u115f', 'U+115F'],
    ['a filler of Hangul, U+1160', '\u1160', 'U+1160'],
    ['a filler of Hangul, U+3164', '\u3164', 'U+3164'],
    ['a filler of Hangul at half width', '\uffa0', 'U+FFA0'],
    ['a vowel of Khmer that is not written', '\u17b5', 'U+17B5'],
    ['the blank of Braille', '\u2800', 'U+2800'],
    ['a private-use character', '\ue000', 'U+E000'],
    ['the mark that stands where an object is missing', '\ufffc', 'U+FFFC'],
  ])('refuses a display name that holds %s, which is not seen, and says its number, its place and the character before it', (_what, unseen, number) => {
    expect(() => nameForms({ ...MADE_UP, display: `Made${unseen}Up` })).toThrow(
      `The display name may not hold a character that is not seen (${number}, its character 5, behind e): a control, a format or a private-use character, or one that a reader's eye passes over, would go unseen into every title, page and file's name that says the name.`,
    )
  })

  it('says which sign carries a character that is not seen: a heart as a keyboard gives it holds the selector behind it', () => {
    expect(() => nameForms({ ...MADE_UP, display: 'Zorb \u2764\ufe0f' })).toThrow('The display name may not hold a character that is not seen (U+FE0F, its character 7, behind \u2764): ')
    expect(nameForms({ ...MADE_UP, display: 'Zorb \u2764' }).display).toBe('Zorb \u2764')
  })

  it('refuses a display name that writes a letter and its mark as two characters: a page that writes the one character would not be found', () => {
    expect(() => nameForms({ ...MADE_UP, display: 'Cafe\u0301' })).toThrow('The display name is written in its composed form, a letter and its mark as one character')
    expect(nameForms({ ...MADE_UP, display: 'Caf\u00e9' }).display).toBe('Caf\u00e9')
  })

  it.each(['\u00c9tage', 'Zorb 🚀', 'Made Up 2', 'Made-Up', 'Made \u2013 Up'])('takes the display name "%s": letters of any script, a picture, a digit and a dash are seen', (display) => {
    expect(nameForms({ ...MADE_UP, display }).display).toBe(display)
  })

  it('takes a display name that is the command letter for letter, as one that differs by a capital: a name in small letters may be its own command', () => {
    expect(nameForms({ display: 'made-up', article: 'a', command: 'made-up' })).toMatchObject({ display: 'made-up', command: 'made-up', withArticle: 'a made-up', failure: 'made-up: ' })
    expect(nameForms({ display: 'Made-up', article: 'a', command: 'made-up' }).display).toBe('Made-up')
  })

  it.each(['Made-Up', 'made_up', 'made up', 'made.up', '-made', 'made-', 'made--up', ''])('refuses the command "%s": npm takes small letters, digits and single dashes', (command) => {
    expect(() => nameForms({ ...MADE_UP, command })).toThrow('The command is small letters and digits, with single dashes between them')
  })

  it('takes a command of 214 letters, npm’s longest name, and none of 215', () => {
    expect(nameForms({ ...MADE_UP, command: 'm'.repeat(214) }).command).toHaveLength(214)
    expect(() => nameForms({ ...MADE_UP, command: 'm'.repeat(215) })).toThrow('214 letters at the most')
  })

  it.each(['con', 'prn', 'aux', 'nul', 'com1', 'lpt9'])('refuses the command "%s": Windows keeps the name for a device', (command) => {
    expect(() => nameForms({ ...MADE_UP, command })).toThrow(`The command may not be ${command}`)
  })

  it('has a command that is none of the command line’s own words, and no module of Node', () => {
    const words = COMMANDS.map((command) => command.name)
    // Reading no word is no pass.
    expect(words).toEqual(expect.arrayContaining(['serve', 'new', 'mcp']))
    expect(words).not.toContain(NAME.command)
    expect(builtinModules).not.toContain(NAME.command)
  })

  it.each(['the', 'An', 'a ', ''])('refuses the article "%s": it is "a" or "an"', (article) => {
    expect(() => nameForms({ ...MADE_UP, article })).toThrow('The article is "a" or "an".')
  })

  it('refuses a name that lacks one of its three words', () => {
    expect(() => nameForms({ display: 'Made Up', article: 'a' } as NameWords)).toThrow('A name is three words')
  })

  it('keeps as earlier names only names that may be held, and never the name of today', () => {
    expect(EARLIER.map((earlier) => nameForms(earlier).display)).not.toContain(NAME.display)
  })
})

describe('the forms of a name', () => {
  it('makes every form of a short made-up name', () => {
    expect(nameForms({ display: 'Kit', article: 'a', command: 'kit' })).toEqual({
      display: 'Kit',
      article: 'a',
      withArticle: 'a Kit',
      withCapitalArticle: 'A Kit',
      possessive: "Kit's",
      command: 'kit',
      npx: 'npx kit',
      launcher: './kit',
      launcherCmd: 'kit.cmd',
      failure: 'kit: ',
      pattern: { display: 'Kit', command: 'kit' },
    })
  })

  it('makes every form of a long made-up name with a space in it', () => {
    expect(nameForms({ display: 'Open Orchard Studio 9', article: 'an', command: 'open-orchard-studio-9' })).toEqual({
      display: 'Open Orchard Studio 9',
      article: 'an',
      withArticle: 'an Open Orchard Studio 9',
      withCapitalArticle: 'An Open Orchard Studio 9',
      possessive: "Open Orchard Studio 9's",
      command: 'open-orchard-studio-9',
      npx: 'npx open-orchard-studio-9',
      launcher: './open-orchard-studio-9',
      launcherCmd: 'open-orchard-studio-9.cmd',
      failure: 'open-orchard-studio-9: ',
      pattern: { display: 'Open Orchard Studio 9', command: 'open-orchard-studio-9' },
    })
  })

  it('gives each word as a pattern needs it: a pattern made of it finds the word, whole', () => {
    for (const forms of [NAME, nameForms(MADE_UP)]) {
      expect(new RegExp(`^${forms.pattern.display}$`).test(forms.display)).toBe(true)
      expect(new RegExp(`^${forms.pattern.command}$`).test(forms.command)).toBe(true)
    }
  })

  it('lets no form of the name be changed', () => {
    expect([Object.isFrozen(NAME), Object.isFrozen(NAME.pattern), Object.isFrozen(EARLIER)]).toEqual([true, true, true])
  })
})

describe('the forms of the technical word', () => {
  it('makes every form of a made-up technical word', () => {
    expect(techForms({ word: 'kit', earlier: [], notYet: [] })).toEqual({
      word: 'kit',
      earlier: [],
      notYet: [],
      homeFolder: { written: 'kit-diagrams', read: ['kit-diagrams'] },
      drawing: { written: '.kit.json', read: ['.kit.json'] },
      healthName: { written: 'kit', read: ['kit'] },
      header: { written: 'x-kit-', read: ['x-kit-'] },
      pageMark: { written: 'kit-', read: ['kit-'] },
      fileMark: { written: 'kit', read: ['kit'] },
      browserPrefix: { written: 'kit.', read: ['kit.'] },
      variable: { written: 'KIT_', read: ['KIT_'] },
      mcpKey: { written: 'kit', read: ['kit'] },
      skill: { written: 'kit', read: ['kit'] },
      starterMark: { written: '.kit-starter.json', read: ['.kit-starter.json'] },
      run: { written: '.kit-run.json', read: ['.kit-run.json'] },
      startNote: { written: '.kit-started.json', read: ['.kit-started.json'] },
      homeSettings: { written: '.kit/settings.json', read: ['.kit/settings.json'] },
      extension: { written: '.kit-ext.json', read: ['.kit-ext.json'] },
      traceWord: { written: 'kit', read: ['kit'] },
      pageHandle: { written: 'kit', read: ['kit'] },
      packFile: { written: 'kit-pack.json', read: ['kit-pack.json'] },
      temporary: { written: 'kit', read: ['kit'] },
      embedClass: { written: 'kit', read: ['kit'] },
      embedAttribute: { written: 'data-kit', read: ['data-kit'] },
    })
  })

  it('writes a form that is named in notYet with the earlier word, and reads both, today’s first', () => {
    const read = ['kit-diagrams', 'quib2-diagrams', 'zed-diagrams']
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: ['homeFolder'] }).homeFolder).toEqual({ written: 'quib2-diagrams', read })
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: [] }).homeFolder).toEqual({ written: 'kit-diagrams', read })
  })

  it('writes a form that waits with the word that notYetWord names, and with the newest earlier word where it names none: one more earlier word in front leaves a waiting form as it was written, and a form that follows is written with today’s word whatever it names', () => {
    const notYet = ['healthName', 'fileMark']
    const written = ({ notYetWord, healthName, fileMark, homeFolder }: ReturnType<typeof techForms>) => [notYetWord, healthName.written, fileMark.written, homeFolder.written]
    expect(written(techForms({ word: 'kit', earlier: ['quib', 'zed'], notYet }))).toEqual(['quib', 'quib', 'quib', 'kit-diagrams'])
    // The word changes once more, and the declaration names the word that its waiting forms have: they are written as they were.
    const renamed = techForms({ word: 'nib', earlier: ['kit', 'quib', 'zed'], notYet, notYetWord: 'quib' })
    expect(written(renamed)).toEqual(['quib', 'quib', 'quib', 'nib-diagrams'])
    expect(renamed.healthName.read).toEqual(['nib', 'kit', 'quib', 'zed'])
    // Where it names none, a waiting form takes the newest earlier word; it may name an older one too.
    expect(written(techForms({ word: 'nib', earlier: ['kit', 'quib', 'zed'], notYet }))).toEqual(['kit', 'kit', 'kit', 'nib-diagrams'])
    expect(written(techForms({ word: 'nib', earlier: ['kit', 'quib', 'zed'], notYet, notYetWord: 'zed' }))).toEqual(['zed', 'zed', 'zed', 'nib-diagrams'])
  })

  it('keeps the first technical word as an earlier word of today’s declaration', () => {
    expect(TECH.earlier).toContain('arch3d')
  })

  it('writes the ending of a drawing’s file with today’s word, and reads it under every word, today’s first', () => {
    const ending = (word: string): string => `.${word}.json`
    expect(TECH.drawing).toEqual({ written: ending(TECH.word), read: [TECH.word, ...TECH.earlier].map(ending) })
  })

  it('writes what a key of the browser begins with with today’s word, and reads it under every word, today’s first', () => {
    const prefix = (word: string): string => `${word}.`
    expect(TECH.browserPrefix).toEqual({ written: prefix(TECH.word), read: [TECH.word, ...TECH.earlier].map(prefix) })
  })

  it('today’s declaration writes the health’s name, the head of a header and the head of a mark of the page with today’s word, and reads each under every word', () => {
    for (const key of ['healthName', 'header', 'pageMark'] as const) {
      expect(TECH.notYet, key).not.toContain(key)
      expect(TECH[key].written, key).toBe(TECH[key].read[0])
      expect(TECH[key].read.length, key).toBe(1 + TECH.earlier.length)
    }
    expect(TECH.healthName.written).toBe(TECH.word)
  })

  it('spells the mark inside a file as the word itself: written with the earlier word while notYet names it, read with every word, today’s first', () => {
    const read = ['kit', 'quib2', 'zed']
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: ['fileMark'] }).fileMark).toEqual({ written: 'quib2', read })
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: [] }).fileMark).toEqual({ written: 'kit', read })
    // Today's declaration: no form waits, so a file says today's word inside, and every word is read.
    expect(TECH.notYet).toEqual([])
    expect(TECH.fileMark).toEqual({ written: TECH.word, read: [TECH.word, ...TECH.earlier] })
  })

  it('spells the MCP server’s key as the word itself: written with the earlier word while notYet names it, read with every word, today’s first', () => {
    const read = ['kit', 'quib2', 'zed']
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: ['mcpKey'] }).mcpKey).toEqual({ written: 'quib2', read })
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: [] }).mcpKey).toEqual({ written: 'kit', read })
    // Today's declaration: an agent's program is handed the server under today's word, and every word is read.
    expect(TECH.mcpKey).toEqual({ written: TECH.word, read: [TECH.word, ...TECH.earlier] })
  })

  it('spells the skill’s name as the word itself: written with the earlier word while notYet names it, read with every word, today’s first', () => {
    const read = ['kit', 'quib2', 'zed']
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: ['skill'] }).skill).toEqual({ written: 'quib2', read })
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: [] }).skill).toEqual({ written: 'kit', read })
    // Today's declaration: the skill's folder and the name in its head say today's word, and every word is read.
    expect(TECH.skill).toEqual({ written: TECH.word, read: [TECH.word, ...TECH.earlier] })
  })

  it('spells the word of a trace’s own names as the word itself: written with the earlier word while notYet names it, read with every word, today’s first', () => {
    const read = ['kit', 'quib2', 'zed']
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: ['traceWord'] }).traceWord).toEqual({ written: 'quib2', read })
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: [] }).traceWord).toEqual({ written: 'kit', read })
    // Today's declaration: the app writes its own names in a trace with today's word, and every word is read.
    expect(TECH.traceWord).toEqual({ written: TECH.word, read: [TECH.word, ...TECH.earlier] })
  })

  it('spells the name of the page’s handle as the word itself: written with the earlier word while notYet names it, read with every word, today’s first', () => {
    const read = ['kit', 'quib2', 'zed']
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: ['pageHandle'] }).pageHandle).toEqual({ written: 'quib2', read })
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: [] }).pageHandle).toEqual({ written: 'kit', read })
    // Today's declaration: the app says the handle with today's word, and the page answers under every word.
    expect(TECH.pageHandle).toEqual({ written: TECH.word, read: [TECH.word, ...TECH.earlier] })
  })

  it('spells the head of a variable as the word in capitals and an underscore: written with the earlier word while notYet names it, read with every word, today’s first', () => {
    const read = ['KIT_', 'QUIB2_', 'ZED_']
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: ['variable'] }).variable).toEqual({ written: 'QUIB2_', read })
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: [] }).variable).toEqual({ written: 'KIT_', read })
    // Today's declaration: a variable is said with today's word, and every word is read.
    const head = (word: string): string => `${word.toUpperCase()}_`
    expect(TECH.variable).toEqual({ written: head(TECH.word), read: [TECH.word, ...TECH.earlier].map(head) })
  })

  it('spells the name of a starter’s mark file as a dot, the word and -starter.json: written with the earlier word while notYet names it, read with every word, today’s first', () => {
    const name = (word: string): string => `.${word}-starter.json`
    const read = ['kit', 'quib2', 'zed'].map(name)
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: ['starterMark'] }).starterMark).toEqual({ written: name('quib2'), read })
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: [] }).starterMark).toEqual({ written: name('kit'), read })
    // Today's declaration: a new starter's mark file is named with today's word, and every word is read.
    expect(TECH.starterMark).toEqual({ written: name(TECH.word), read: [TECH.word, ...TECH.earlier].map(name) })
  })

  it('spells the ending of a run’s file as a dot, the word and -run.json: written with the earlier word while notYet names it, read with every word, today’s first', () => {
    const ending = (word: string): string => `.${word}-run.json`
    const read = ['kit', 'quib2', 'zed'].map(ending)
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: ['run'] }).run).toEqual({ written: ending('quib2'), read })
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: [] }).run).toEqual({ written: ending('kit'), read })
    // Today's declaration: a run that is saved as a file gets the ending of today's word, and every word's ending is read.
    expect(TECH.run).toEqual({ written: ending(TECH.word), read: [TECH.word, ...TECH.earlier].map(ending) })
  })

  it('spells the note of start as a dot, the word and -started.json: written with the earlier word while notYet names it, read with every word, today’s first', () => {
    const name = (word: string): string => `.${word}-started.json`
    const read = ['kit', 'quib2', 'zed'].map(name)
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: ['startNote'] }).startNote).toEqual({ written: name('quib2'), read })
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: [] }).startNote).toEqual({ written: name('kit'), read })
    // Today's declaration: `start` names its note with today's word, and every word is read.
    expect(TECH.startNote).toEqual({ written: name(TECH.word), read: [TECH.word, ...TECH.earlier].map(name) })
  })

  it('spells the ending of an extension’s file as a dot, the word and -ext.json: written with the earlier word while notYet names it, read with every word, today’s first', () => {
    const ending = (word: string): string => `.${word}-ext.json`
    const read = ['kit', 'quib2', 'zed'].map(ending)
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: ['extension'] }).extension).toEqual({ written: ending('quib2'), read })
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: [] }).extension).toEqual({ written: ending('kit'), read })
    // Today's declaration: a new extension's file gets the ending of today's word, and every word's ending is read.
    expect(TECH.extension).toEqual({ written: ending(TECH.word), read: [TECH.word, ...TECH.earlier].map(ending) })
  })

  it('spells the name of a pack’s small file as the word and -pack.json: written with the earlier word while notYet names it, read with every word, today’s first', () => {
    const name = (word: string): string => `${word}-pack.json`
    const read = ['kit', 'quib2', 'zed'].map(name)
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: ['packFile'] }).packFile).toEqual({ written: name('quib2'), read })
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: [] }).packFile).toEqual({ written: name('kit'), read })
    // Today's declaration: a pack's small file is written with today's word, and it is read under every word's name.
    expect(TECH.packFile).toEqual({ written: name(TECH.word), read: [TECH.word, ...TECH.earlier].map(name) })
  })

  it('spells the word of a name in the temporary folder as the word itself: written with the earlier word while notYet names it, read with every word, today’s first', () => {
    const read = ['kit', 'quib2', 'zed']
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: ['temporary'] }).temporary).toEqual({ written: 'quib2', read })
    expect(techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: [] }).temporary).toEqual({ written: 'kit', read })
    // Today's declaration: what the app makes in the temporary folder is named with today's word.
    expect(TECH.temporary).toEqual({ written: TECH.word, read: [TECH.word, ...TECH.earlier] })
  })

  it('spells the class of the element of an embedded diagram as the word itself and its attribute as data- and the word: read with every word, today’s first', () => {
    const made = techForms({ word: 'kit', earlier: ['quib2', 'zed'], notYet: [] })
    expect(made.embedClass).toEqual({ written: 'kit', read: ['kit', 'quib2', 'zed'] })
    expect(made.embedAttribute).toEqual({ written: 'data-kit', read: ['data-kit', 'data-quib2', 'data-zed'] })
    // Today's declaration: a block is written with today's word, and one of an earlier word is still a block.
    expect(TECH.embedClass).toEqual({ written: TECH.word, read: [TECH.word, ...TECH.earlier] })
    expect(TECH.embedAttribute).toEqual({ written: `data-${TECH.word}`, read: [TECH.word, ...TECH.earlier].map((word) => `data-${word}`) })
  })

  it('refuses a technical word that holds a dash or begins with a digit, an earlier word that is today’s, a key of notYet that names no form, a form that waits while there is no earlier word, and a word of the waiting forms that is none of the earlier ones', () => {
    const made = (words: Partial<TechWords>) => () => techForms({ word: 'kit', earlier: ['quib'], notYet: [], ...words })
    const NO_WORD = 'is no technical word: such a word is small letters and digits, with a letter first, so that a variable, a scheme and a property can hold it.'
    expect(made({ word: 'kit-two' })).toThrow(`"kit-two" ${NO_WORD}`)
    expect(made({ word: '3kit' })).toThrow(`"3kit" ${NO_WORD}`)
    expect(made({ earlier: ['quib', 'Zed'] })).toThrow(`"Zed" ${NO_WORD}`)
    expect(made({ earlier: ['quib', 'kit'] })).toThrow(`"kit" is today's technical word, so it is no earlier one.`)
    expect(made({ notYet: ['homeFolder', 'ending'] })).toThrow('`notYet` names "ending", and the technical word has no such form: its forms are homeFolder, drawing, healthName, header, pageMark, fileMark, browserPrefix, variable, mcpKey, skill, starterMark, run, startNote, homeSettings, extension, traceWord, pageHandle, packFile, temporary, embedClass and embedAttribute.')
    expect(made({ earlier: [], notYet: ['homeFolder'] })).toThrow("`notYet` names a form while there is no earlier word: a form that waits is written with the word before today's.")
    expect(made({ earlier: ['quib', 'zed'], notYet: ['homeFolder'], notYetWord: 'nib' })).toThrow('`notYetWord` is "nib", which is not one of the earlier words: the forms that `notYet` names are written with an earlier technical word.')
  })

  it('lets no form of the technical word be changed', () => {
    expect([TECH, TECH.earlier, TECH.notYet, TECH.homeFolder, TECH.homeFolder.read].map(Object.isFrozen)).toEqual([true, true, true, true, true])
  })
})

describe('the declaration of the name', () => {
  it('imports nothing, so that every side can load it as it stands', () => {
    const text = readFileSync(new URL('./name.mjs', import.meta.url), 'utf8')
    expect(text.match(/^\s*import\b|\bimport\s*\(|\brequire\s*\(|^\s*export\b[^\n]*\bfrom\s*['"]/gm)).toBeNull()
    // Reading nothing is no pass: this is the file that declares the name.
    expect(text).toContain('export const NAME = nameForms(')
  })
})

describe('the name of the package at npm', () => {
  it('is one scoped name, typed whole and once in the declaration: it is not made of the command', () => {
    expect(NPM_PACKAGE).toBe('@inceptionstack/superglass')
    expect(NPM_PACKAGE).toMatch(/^@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/)
    const declaration = readFileSync(new URL('./name.mjs', import.meta.url), 'utf8')
    expect(declaration.split(NPM_PACKAGE)).toHaveLength(2)
    expect(declaration).toContain(`export const NPM_PACKAGE = '${NPM_PACKAGE}'`)
  })
})
