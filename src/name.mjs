/**
 * The product's name, declared once.
 *
 * Every side that runs reads the name from this file: the page, the command line, the server, the MCP server
 * and the scripts. It is plain JavaScript that imports nothing, so each of them loads it as it stands. The
 * launcher of the command line and a release read the package's name instead, which `npm run guard` holds
 * equal to the command that is declared here. A page, a comment and a test write the name as it is. The name
 * is three words (`NAME`, near the foot of this file), and every form of it that a sentence or a line to type
 * needs is made here, by `nameForms`. Running code that says the name takes a form of `NAME`: it does not type
 * the letters.
 *
 * `npm run guard` reads the tracked text files, the builders' two notes apart, and holds what they spell of
 * the name to this file; of a file's own name it holds the spellings that follow the technical word. A change of
 * the name is made by one command:
 * `npm run name -- --to "<the name>" --command <word> --article <a|an>` writes the three words here, keeps
 * the old three in `EARLIER`, and turns the name and the command in the pages, the comments, the tests and the
 * files of data, where a place spells one of them in a shape that says which of the two it is. It lists what
 * it leaves, and ends with what is then done by hand. A name may be its own command, letter for letter: a
 * place then says which of the two it is by its shape, or by a row of the list of bare words, which that
 * command lays itself wherever a shape would say otherwise.
 *
 * The word inside the spellings that files on a person's disk and other programs know by their letters is
 * declared here too, under the name, as `TECH`: a file's ending, a mark inside a file, a key of the browser's
 * storage, a variable, a header, the MCP server's key, the skill's folder, the folder in a person's home, the
 * class and the attribute of an embedded diagram. It is
 * a word of its own, and no form of the name: it changes only when it is given a new one, by
 * `npm run name -- --word <word>`, and the words that it had before are kept, because what was made with them is
 * still read. `techForms` makes the forms of that word.
 * Each form says how it is `written` and every spelling that is `read`, today's first, and running code that
 * needs a form takes it from `TECH`: it does not type the letters. A spelling that has no form here yet stays
 * where its own code declares it.
 */

/** The marks that a reader of the display name takes for more than a letter, by reader. The last is a download's name: the name stands in it. */
const READ_OTHERWISE = [
  ['a shell line in double quotes', '"$`\\'],
  ["a .cmd file's echo", '&|<>^%!()'],
  ['a line of YAML', ':#&*!|>\'"%@`[]{},'],
  ['HTML', '<>&"\''],
  ['a pattern', '\\^$.*+?()[]{}|'],
  ["a file's name", '/\\<>:"|?*'],
]

/** What npm takes for a package and a shell for a command: small letters and digits, with single dashes between them. */
const COMMAND = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** npm's longest name for a package. */
const LONGEST_COMMAND = 214

/** The names that Windows keeps for its devices: no file can have one. */
const WINDOWS_DEVICE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/

const inWords = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)

/** A character's number, as Unicode writes it. */
const numberOf = (character) => `U+${character.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`

/**
 * The characters that are not seen: a control, a format and a private-use character, every character that a
 * reader is meant to pass over (a filler, a joiner, a selector of a variant), the blank of Braille, and the
 * mark that stands where an object is missing.
 */
const NOT_SEEN = /[\p{Cc}\p{Cf}\p{Co}\p{Default_Ignorable_Code_Point}\u2800\uFFFC]/u

/** White space that is no plain space: a tab, the end of a line, and every blank that only looks like a space. */
const OTHER_BLANK = /[^\S ]/u

/** Where a character of a display name stands, for a person who cannot see it: its place among the name's characters, and the character before it, where there is one. */
function placeIn(display, index) {
  const before = [...display.slice(0, index)]
  return `its character ${before.length + 1}${before.length === 0 ? '' : `, behind ${before.at(-1)}`}`
}

/** Why a display name may not be held, or nothing. */
function displayRefused(display) {
  if (!/^\S+(?: \S+)*$/.test(display)) {
    const blank = OTHER_BLANK.exec(display)
    return `The display name is one line of words with single spaces between them, and no space at either end${blank ? `: it holds white space that is no plain space (${numberOf(blank[0])}, ${placeIn(display, blank.index)})` : ''}.`
  }
  const unseen = NOT_SEEN.exec(display)
  if (unseen) return `The display name may not hold a character that is not seen (${numberOf(unseen[0])}, ${placeIn(display, unseen.index)}): a control, a format or a private-use character, or one that a reader's eye passes over, would go unseen into every title, page and file's name that says the name.`
  if (display !== display.normalize('NFC')) return 'The display name is written in its composed form, a letter and its mark as one character: a page that writes the one character would otherwise not be found as the name.'
  for (const mark of display) {
    const readers = READ_OTHERWISE.filter(([, marks]) => marks.includes(mark)).map(([reader]) => reader)
    if (readers.length > 0) return `The display name may not hold ${mark} (${inWords(readers)} ${readers.length === 1 ? 'reads' : 'read'} it as more than a letter).`
  }
  return undefined
}

/** Why a command may not be held, or nothing. */
function commandRefused(command) {
  if (!COMMAND.test(command)) return 'The command is small letters and digits, with single dashes between them: npm takes no other name for a package.'
  if (command.length > LONGEST_COMMAND) return `The command is ${LONGEST_COMMAND} letters at the most: npm takes no longer name for a package.`
  if (WINDOWS_DEVICE.test(command)) return `The command may not be ${command}: Windows keeps that name for a device, so no file can have it.`
  return undefined
}

/** Why three words may not be a name, or nothing. */
function refused({ display, article, command }) {
  if (![display, article, command].every((word) => typeof word === 'string')) return 'A name is three words: the display name, its article and the command.'
  if (article !== 'a' && article !== 'an') return 'The article is "a" or "an".'
  return displayRefused(display) ?? commandRefused(command)
}

/**
 * A word as a pattern needs it. A name that `nameForms` takes holds none of these marks; the forms are escaped
 * all the same, so that a pattern made of the name stays right if the rule above is ever widened.
 */
const escaped = (word) => word.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')

/**
 * Every form of a name, made from its three words: `display`, the name as a person reads it; `article`, "a" or
 * "an"; `command`, what a person types, which is the package's name too. It throws, saying why, where the
 * words may not be held: a display name with a character that is not seen, one that is not written in its
 * composed form, or one with a mark that a shell line, a
 * `.cmd` file, YAML, HTML, a pattern or a file's name reads as more than a letter; a command that npm or
 * Windows would not take. A display name may be the command letter for letter.
 */
export function nameForms({ display, article, command }) {
  const why = refused({ display, article, command })
  if (why) throw new Error(why)
  return Object.freeze({
    display,
    article,
    withArticle: `${article} ${display}`,
    withCapitalArticle: `${article[0].toUpperCase()}${article.slice(1)} ${display}`,
    possessive: `${display}'s`,
    command,
    npx: `npx ${command}`,
    launcher: `./${command}`,
    launcherCmd: `${command}.cmd`,
    failure: `${command}: `,
    pattern: Object.freeze({ display: escaped(display), command: escaped(command) }),
  })
}

/** The names that the product had before this one, each as its three words. `npm run name` puts today's here, and turns what is left of them in the copies. */
export const EARLIER = Object.freeze([
  { display: 'Arch3D', article: 'an', command: 'arch3d' },
])

/** The name: its three words, and every form of them. */
export const NAME = nameForms({
  display: 'Superglass',
  article: 'a',
  command: 'superglass',
})

/**
 * The name of the package at npm: the name under which the release workflow (.github/workflows/release.yml)
 * publishes the app, typed whole and once. It is not made of the command: where the command changes, this name
 * stays until a person turns it here and in the workflow together, and `npm run guard` is red while the two
 * differ. Whatever says the package to a person, or hands it to npm, reads it here. The name of package.json
 * is the command, and is no package of this app.
 */
export const NPM_PACKAGE = '@inceptionstack/superglass'

/** What a variable, a scheme and a property can hold: small letters and digits, with a letter first. */
const TECH_WORD = /^[a-z][a-z0-9]*$/

/** The forms of the technical word, each by its key: how a word is spelled in that form. */
const TECH_SPELLINGS = {
  homeFolder: (word) => `${word}-diagrams`,
  drawing: (word) => `.${word}.json`,
  /** The name that the server's health answers. */
  healthName: (word) => word,
  /** The head of a header that the server and its callers send, in small letters: the header's own name stands behind it. */
  header: (word) => `x-${word}-`,
  /** The head of a mark in the page that the server hands out: the mark's own name stands behind it. */
  pageMark: (word) => `${word}-`,
  // The word by itself, as a mark inside a file has it: what a kind of file adds behind it is its reader's.
  fileMark: (word) => word,
  /** What a key of the browser's storage begins with: the key's own part stands behind it. */
  browserPrefix: (word) => `${word}.`,
  /** What a variable of the environment begins with, in capitals: the variable's own name stands behind it. */
  variable: (word) => `${word.toUpperCase()}_`,
  /** The key under which an agent's program keeps the MCP server: the names that it gives the tools, the scheme of a resource's address, the server's name in its handshake and an agent's profile are made of it. */
  mcpKey: (word) => word,
  /** The name of the agent skill: its folder, in the repository and where an agent's program keeps it, and the name in the head of its first page. */
  skill: (word) => word,
  /** The name of the file by which a starter repository is known. The starter's drawing is spelled with the same word. */
  starterMark: (word) => `.${word}-starter.json`,
  /** The ending of the file of a run that is saved by itself. */
  run: (word) => `.${word}-run.json`,
  /** The name of the note that `start` leaves in a workspace: where its app answers. */
  startNote: (word) => `.${word}-started.json`,
  /** The app's own settings of a person, as a path under their home folder: a folder of the app there, and the file in it. */
  homeSettings: (word) => `.${word}/settings.json`,
  /** The ending of the file of one extension. */
  extension: (word) => `.${word}-ext.json`,
  /** The word in the app's own names in a trace: a name on a span begins with it and a dot, and the word of a span that stands on no shape with it and a colon. */
  traceWord: (word) => word,
  /** The name of the page's handle for a person's script: a property of the window. */
  pageHandle: (word) => word,
  /** The name of the small file at the top of a pack's folder, which says what the pack is called and what it brings. */
  packFile: (word) => `${word}-pack.json`,
  /** The word that begins each name the app makes in the system's temporary folder, with a hyphen and the name's own part behind it. */
  temporary: (word) => word,
  /** The class of the element that holds an embedded diagram in a page of a person's own. */
  embedClass: (word) => word,
  /** The attribute of that element which holds the diagram and its options. */
  embedAttribute: (word) => `data-${word}`,
}

/** Why words may not be the technical words, or nothing. */
function techRefused({ word, earlier, notYet, notYetWord }) {
  const noWord = [word, ...earlier].find((one) => typeof one !== 'string' || !TECH_WORD.test(one))
  if (noWord !== undefined) return `"${noWord}" is no technical word: such a word is small letters and digits, with a letter first, so that a variable, a scheme and a property can hold it.`
  if (earlier.includes(word)) return `"${word}" is today's technical word, so it is no earlier one.`
  const noForm = notYet.find((key) => !Object.hasOwn(TECH_SPELLINGS, key))
  if (noForm !== undefined) return `\`notYet\` names "${noForm}", and the technical word has no such form: its forms are ${inWords(Object.keys(TECH_SPELLINGS))}.`
  if (notYet.length > 0 && earlier.length === 0) return "`notYet` names a form while there is no earlier word: a form that waits is written with the word before today's."
  if (notYetWord !== undefined && !earlier.includes(notYetWord)) return `\`notYetWord\` is "${notYetWord}", which is not one of the earlier words: the forms that \`notYet\` names are written with an earlier technical word.`
  return undefined
}

/**
 * The technical words, and every form of them: `word`, the word inside the spellings that files and programs
 * know; `earlier`, the words that it was before, the newest first; `notYet`, the keys of the forms that are
 * still written with an earlier word; `notYetWord`, that earlier word, which is the newest where none is named.
 * A form is `written` with today's word, or with that earlier one while `notYet` names it, and `read` is its
 * spelling with every word, today's first, whatever `notYet` says: what was made under an earlier word is still
 * found. It throws, saying why, where the words may not be held.
 */
export function techForms({ word, earlier, notYet, notYetWord = earlier[0] }) {
  const why = techRefused({ word, earlier, notYet, notYetWord })
  if (why) throw new Error(why)
  const form = (key, spelled) => Object.freeze({ written: spelled(notYet.includes(key) ? notYetWord : word), read: Object.freeze([word, ...earlier].map(spelled)) })
  return Object.freeze({
    word,
    earlier: Object.freeze([...earlier]),
    notYet: Object.freeze([...notYet]),
    notYetWord,
    ...Object.fromEntries(Object.entries(TECH_SPELLINGS).map(([key, spelled]) => [key, form(key, spelled)])),
  })
}

/** The technical words, and every form of them. */
export const TECH = techForms({
  word: 'superglass',
  earlier: ['arch3d'],
  notYet: [],
})
