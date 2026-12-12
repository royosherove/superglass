#!/usr/bin/env node
// Changes the product's name:
//   npm run name -- --to "<the name as a person reads it>" --command <word> --article <a|an>
//   npm run name -- --word <technical word>
// The name is declared once, in src/name.mjs, and code takes it from there. What still spells it out are the
// copies: pages, comments, tests, files of data, package.json, package-lock.json and index.html. This command
// writes the new three words into the declaration, keeps the old three there as an earlier name, and turns
// the spellings of an earlier name in the copies by their shapes: the name in a sentence with its article, the
// command in a line to type, a heading's anchor with the links to it in the pages. The small word by itself
// it turns only where a row of scripts/name-bare-words.tsv rules it the command, or where its letters are not
// those of the spellings that stay: elsewhere it leaves the word and lists the place. A spelling that follows
// the technical word of the declaration (the folder in a person's home, the ending of a drawing's file, of a
// run's and of an extension's, the note of `start`, the two names of a starter, a pack's small file, the MCP
// server's key, a variable of the environment, the skill's folder, a key of the browser's storage, a trace's
// own words, the page's handle for a script, a header, a mark of the served page, a mark inside a file) it
// turns in the copies as it turns the name: an earlier word becomes today's. `--word` gives the technical word a new one: the command writes it into the declaration,
// keeps today's there as the newest of the earlier words, and leaves a form that `notYet` names written with
// the word that it has. A spelling that it cannot tell by its shape (the health's name, which a row of
// scripts/name-bare-words.tsv rules) it leaves and counts: a person turns it. It never turns a row of the guard's allowed list, code that runs,
// a link, a file that has a second name, a file that is not published, or a person's own diagram (`diagrams/`).
// A new name may be its own command, letter for letter. Its letters then tell no place of the name from one of
// the command, so the command reads its own result as the guard will read it, and lays a row of the list of bare
// words wherever the shape of a place that it turned would say otherwise than the place is; before it writes it
// says how many rows it lays, and how many places no row can tell. A later change from such a name to another
// word turns each place by its row or its shape, and leaves and lists the word between two marks that no row
// rules. A change between such a name and the same word in other capitals is carried both ways: the rows and the
// shapes of the name that is its own command say which place is the name, and the places of the command stay.
// The command stops, and writes nothing, for the two of the kind that it does not carry: where that word is the
// small word of the spellings that stay, and where two names of one command are not one word in other capitals.
// It stops as well where the new name is, letter for letter, a command of the declaration and has another
// command itself: no place of that command by itself could then be told from the new name. `--though` passes
// neither stop, and each says how the name can be had all the same, or that this command cannot give it.
// Where the name is its own command, a sentence that says the name right before one of the command line's own
// words, or the command by itself without marks around it, needs its row in scripts/name-bare-words.tsv.
// Run without `--to` and without `--word` it turns what is left of an earlier name, or of an earlier technical
// word: a branch that was written before the change.
// A second run changes nothing, and says again what is left and what a person does by hand. `--dry` says what
// it would turn and writes nothing. It stops, and writes nothing, where the letters of the new name or of the
// new command already stand in the tree, anywhere and in any capitals, as the guard finds them (a heading's
// anchor apart: a link follows its heading), and where running code still types the old name; `--though` goes
// on. Before it writes a file it says, and goes on, each
// word of a new name that is an ordinary word of the tree (the command list finds the name's titles for that
// word), how many letters longer the new name is (a line that says it grows by as many), and each word that the
// table of first rows types into the list of commands and the letters of the new name or of its command hold,
// with every row of the tests that types it: such a row turns red where a command whose title says the name
// comes among its first rows. The same name with
// another article turns the article alone. Before its first write it sees that each file it would turn can be
// written. It ends with what a person does by hand, in the order of the day: first the files and folders that
// are named with an earlier technical word, each with its `git mv` line, and the lines of code that name one by
// its letters; then the build, the link, the pages whose files are named with the old word, the spellings that
// are kept by design, and the rest.
// The old command keeps working: the command puts the new one first among the keys of `bin` in the two package
// files and keeps the keys that stood there. The list by hand says what npm then asks where the command was
// linked (the package's old name is taken away before the new link is laid), also after a change that kept the
// command while `bin` holds an older one, and how an old command is ended.
// Before it writes it reads the texts as it would leave them the way the guard will. Where a place of the name
// would fail, or a line of the declaration's own files, it stops and writes nothing: it says in how many places,
// the first three in the guard's words, and how to go on. `--though` goes on: the command then writes, says the
// count last with the ways out, and ends with a failure, so that a person sees it on the day, and not at the
// next commit. Where every such place fails for the letters of an earlier name alone, it names one way more:
// taking that name's row out of the declaration. A dry run says the same.
// The shapes are the guard's, scripts/name-guard.mjs. Its test is src/nameWrite.test.ts.

import { execFileSync } from 'node:child_process'
import { accessSync, constants, existsSync, lstatSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { nameForms, techForms } from '../src/name.mjs'
import { anchorsOf, asDeclared, BARE_WORDS, besideTheDeclaration, besideWord, BETWEEN_WORDS, commandWords, DECLARATION, handTurns, isNotRead, isOneWord, KEPT_WORD, linksOf, listsOf, nameFailures, namesLeft, pageOfLink, placesOf, RULED_EITHER, RULED_THE_COMMAND, RULED_THE_NAME, spellingTurns, writerTurns } from './name-guard.mjs'
import { linesOf, NOT_PUBLISHED, textBytes, trackedFiles, withAnd } from './public-guard.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

const count = (number) => number.toLocaleString('en-US')
const times = (number) => `${count(number)} ${number === 1 ? 'time' : 'times'}`
const inPattern = (text) => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')

// The declaration, read and written as text: the command works on the tree that it is given.

const DECLARED_NAME = /(export const NAME = nameForms\(\{\n\s*display: ')([^'\n]*)(',\n\s*article: ')([^'\n]*)(',\n\s*command: ')([^'\n]*)(',\n\}\))/
const DECLARED_EARLIER = /(export const EARLIER = Object\.freeze\(\[)([^\]]*)(\]\))/
const EARLIER_NAME = /\{ display: '([^'\n]*)', article: '([^'\n]*)', command: '([^'\n]*)' \}/g
const DECLARED_TECH = /export const TECH = techForms\(\{\s*word: '([^'\n]*)',\s*earlier: \[([^\]]*)\],\s*notYet: \[([^\]]*)\](?:,\s*notYetWord: '([^'\n]*)')?,?\s*\}\)/
const QUOTED_WORD = /'([^'\n]*)'/g

/** The words of a list, as the declaration's text holds them between its brackets. */
const wordsIn = (list) => [...list.matchAll(QUOTED_WORD)].map(([, word]) => word)

/** Today's three words, the earlier names and the technical words, as the declaration's text holds them: the word that the forms of `notYet` are written with is the one that it names, or else the newest earlier one. */
export function declaredIn(text) {
  const [now, earlier, tech] = [DECLARED_NAME, DECLARED_EARLIER, DECLARED_TECH].map((declared) => declared.exec(text ?? ''))
  if (!now || !earlier || !tech) throw new Error(`${DECLARATION[0]} does not declare the name as this command reads it: \`NAME = nameForms({ display, article, command })\`, \`EARLIER = Object.freeze([ … ])\` and \`TECH = techForms({ word, earlier, notYet })\`.`)
  const wordsBefore = wordsIn(tech[2])
  return {
    now: { display: now[2], article: now[4], command: now[6] },
    earlier: [...earlier[2].matchAll(EARLIER_NAME)].map(([, display, article, command]) => ({ display, article, command })),
    tech: { word: tech[1], earlier: wordsBefore, notYet: wordsIn(tech[3]), notYetWord: tech[4] ?? wordsBefore[0] },
  }
}

/** The declaration's text with these three words for today's name, and these earlier names. */
export function declarationWith(text, { display, article, command }, earlier) {
  const rows = earlier.map((name) => `\n  { display: '${name.display}', article: '${name.article}', command: '${name.command}' },`).join('')
  return text
    .replace(DECLARED_NAME, (_all, toDisplay, _display, toArticle, _article, toCommand, _command, end) => `${toDisplay}${display}${toArticle}${article}${toCommand}${command}${end}`)
    .replace(DECLARED_EARLIER, (_all, open, _rows, close) => `${open}${rows}${rows === '' ? '' : '\n'}${close}`)
}

/** Words as a list of the declaration's text has them between its brackets. */
const quoted = (words) => words.map((word) => `'${word}'`).join(', ')

/** The declaration's text with these technical words, each on its line; the word that the forms of `notYet` are written with stands on a fourth, only where `notYet` names a form and a word is given. */
export function declarationWithTech(text, { word, earlier, notYet, notYetWord }) {
  const fourth = notYet.length > 0 && notYetWord !== undefined ? `\n  notYetWord: '${notYetWord}',` : ''
  return text.replace(DECLARED_TECH, () => `export const TECH = techForms({\n  word: '${word}',\n  earlier: [${quoted(earlier)}],\n  notYet: [${quoted(notYet)}],${fourth}\n})`)
}

/** Whether two names are one name but for the article: the same display name and the same command. */
const oneName = (one, other) => one.display === other.display && one.command === other.command

const same = (one, other) => oneName(one, other) && one.article === other.article

/**
 * What the asked words are beside the declared ones, with the names as the change leaves them: `renamed`, a new
 * name, which makes today's an earlier one, and is itself no earlier name any more, whatever article its row
 * had; `articleWas`, the article that today's name had, where its article
 * alone is new: that is no new name, so no earlier name is kept; `again`, today's name itself, which is asked
 * as no words are.
 */
function askedOf({ now, earlier }, to) {
  if (!to || same(to, now)) return { now, earlier, again: Boolean(to) }
  if (oneName(to, now)) return { now: to, earlier, articleWas: now.article }
  return { now: to, earlier: [...earlier.filter((name) => !oneName(name, to)), now], renamed: true }
}

/**
 * The technical words as a new word leaves them: the word that it replaces is the newest of the earlier ones,
 * and the forms of `notYet` stay written with the word that they have. It throws, as the declaration does,
 * where the word is no technical word.
 */
const techWith = ({ word: was, earlier, notYet, notYetWord }, word) => techForms({ word, earlier: [was, ...earlier], notYet, notYetWord: notYet.length === 0 ? undefined : notYetWord })

/**
 * The twin of a new name among the names of a declaration, if any, the newest first: one that has the new
 * name's command and another display, where one of the two is that word itself. The letters of such a pair
 * tell no place of the name from a place of the command.
 */
const twinOf = ({ now, earlier }, to) => [...earlier, now].findLast((name) => name.command === to.command && name.display !== to.display && (isOneWord(name) || isOneWord(to)))

/** Whether two names are one word in other capitals. */
const inOtherCapitals = (one, other) => one.display !== other.display && one.display.toLowerCase() === other.display.toLowerCase()

/**
 * Whether a change between a new name and its twin is carried: they are one word in other capitals, and that
 * word is not the small word of the spellings that stay. The guard then asks the name that is its own command
 * first, and its shapes and rows say which place is the name. Tests write the kept word by itself for the
 * command and for a spelling that stays, so of that word nothing would tell the name; and a pair that is not one
 * word in other capitals was not tried.
 */
const carries = (to, twin) => inOtherCapitals(to, twin) && to.command !== KEPT_WORD

/**
 * The name of a declaration that stops a new name, if one does: its `twin` that is not carried; or else its
 * `holder`, today's name or the newest earlier one whose command is the new name, letter for letter, while the
 * new name has another command. The guard asks today's name first what a place is, so every place of that
 * command that stands by itself would be read as the new name, and left.
 */
function inTheWay(declared, to) {
  const twin = twinOf(declared, to)
  if (twin && !carries(to, twin)) return { twin }
  const holder = to.command === to.display ? undefined : [...declared.earlier, declared.now].findLast((name) => name.command === to.display)
  return holder && { holder }
}

/**
 * How a name that a stop refused can be had all the same, or that it cannot: `what` is the name as the stop says
 * it, `word` the word whose places cannot be told. The declaration is read as a chain: each name was given once,
 * after the one before it. Going back name by name, the first tree that has the name itself, or that neither
 * stop for a name of the declaration refuses, is the one to go back to: neither speaks again there; the stops
 * for letters that stand in the tree and for running code are not asked. Of the small word of the spellings
 * that stay no tree is free. Where no tree back passes, the declaration's first name stands in the way: with no
 * name beside it there is no change to take back; with others, a way back by this command may have left an
 * older name as today's, which the declaration alone cannot tell.
 */
function wayTo({ now, earlier }, to, what, word) {
  const names = [...earlier, now]
  for (let at = names.length - 1; at > 0; at -= 1) {
    const then = { now: names[at - 1], earlier: names.slice(0, at - 1) }
    const back = at === names.length - 1 ? `take the change to ${now.display} back (git)` : `go back (git) to the tree as it was before ${names[at].display} was given`
    if (same(then.now, to)) return `To have ${what}: ${back}.`
    if (word !== KEPT_WORD && !inTheWay(then, to)) return `To have ${what}: ${back}, and run this command once from the name that the tree then has, ${then.now.display}.`
  }
  const [first] = names
  if (names.length === 1) return `${first.display} is the first name of ${DECLARATION[0]}, so there is no change to take back: this command cannot give ${what}.`
  if (word === KEPT_WORD) return `This command cannot give ${what}, whatever change is taken back: \`${KEPT_WORD}\` is the small word of the spellings that stay, and every tree holds it.`
  return `${first.display} is the first name that ${DECLARATION[0]} lists: where the product had a name before it, go back (git) to the tree as it was before ${first.display} was given, and run this command once from there; where it had none, this command cannot give ${what}.`
}

/** What a stop for a name of the declaration says: why the new name cannot be written, that nothing is, and how it can be had all the same. */
function inTheWaySaid(declared, to, { twin, holder }) {
  if (holder) {
    const why = `${holder.display} has the command \`${holder.command}\`, and the new name is that word, letter for letter, with another command, \`${to.command}\`. No place of that command, standing by itself, can then be told from a place of the new name.`
    return `${why} Nothing is written. ${wayTo(declared, to, `${to.display} with the command \`${to.command}\``, to.display)}`
  }
  const [pair, why] = inOtherCapitals(to, twin)
    ? ['are one word in other capitals with one command', 'That word is also the small word of the spellings that stay, which tests write by itself: there no place of the name can be told from a place of the command or of such a spelling.']
    : [`have one command, \`${to.command}\``, 'No place of the name can then be told from a place of the command: the command carries such a change only between a word and itself in other capitals.']
  return `${to.display} and ${twin.display} ${pair}, and one of them is that word itself. ${why} Nothing is written. ${wayTo(declared, to, to.display, to.command)}`
}

// The tree: its text files by their paths.

/** Every file of a folder by its path from the folder, but for what git and npm keep there. */
function filesIn(folder, under = '') {
  return readdirSync(join(folder, under), { withFileTypes: true }).flatMap((entry) => {
    const path = under === '' ? entry.name : `${under}/${entry.name}`
    if (!entry.isDirectory()) return [path]
    return entry.name === '.git' || entry.name === 'node_modules' ? [] : filesIn(folder, path)
  })
}

/** The text files that the command reads in a folder, by their paths: those that git tracks, or every file where the folder is no checkout. Not those that are not published, and not a person's own diagrams. */
export function textsIn(folder) {
  const texts = new Map()
  for (const path of trackedFiles(folder) ?? filesIn(folder)) {
    const bytes = isNotRead(path) ? null : textBytes(folder, path)
    if (bytes) texts.set(path, bytes.toString('utf8'))
  }
  return texts
}

/** Where a word already stands in the texts as a word of its own, in any capitals, outside the declaration: each as `path:line`. */
function standing(texts, word) {
  const seeker = new RegExp(`(?<![\\p{L}\\p{N}_-])${inPattern(word)}(?![\\p{L}\\p{N}_-])`, 'giu')
  return [...texts]
    .filter(([path]) => !DECLARATION.includes(path))
    .flatMap(([path, text]) =>
      linesOf(
        text,
        [...text.matchAll(seeker)].map(({ index }) => index),
      ).map((line) => `${path}:${line}`),
    )
}

/** How far on each side of a place the word that holds it is read. */
const HOLDER_REACH = 48

/** The word that holds a place of a text: the place with the letters, digits, underscores and dollars right around it. */
function wordAround(text, { index, word }) {
  const before = /[\p{L}\p{N}_$]*$/u.exec(text.slice(Math.max(0, index - HOLDER_REACH), index))[0]
  const after = /^[\p{L}\p{N}_$]*/u.exec(text.slice(index + word.length, index + word.length + HOLDER_REACH))[0]
  return `${before}${word}${after}`
}

/** How many places of a word the stop names before it counts the rest. */
const SHOWN = 20

/**
 * Where the letters of new words stand in a tree's places as the guard reads them, anywhere and in any
 * capitals, outside the declaration: for each such word, in small letters, its places as `path:line`, and the
 * word that holds the `first` of them. Not in a heading's anchor: the guard fails nothing there, and a link to
 * a heading that says the old name follows its heading.
 */
function lettersStanding(texts, placed, words) {
  const standing = new Map(words.map((word) => [word, { places: [], first: undefined }]))
  for (const [path, places] of placed) {
    if (DECLARATION.includes(path)) continue
    for (const place of places) {
      if (place.shape === "a heading's anchor") continue
      const found = standing.get(asDeclared(place.word).toLowerCase())
      if (!found) continue
      found.first ??= asDeclared(wordAround(texts.get(path), place))
      found.places.push(`${path}:${place.line}`)
    }
  }
  return new Map([...standing].filter(([, { places }]) => places.length > 0))
}

/**
 * What the stop says of the words that stand: a line for each, with which of the two words it is, how often it
 * stands and its first places. Where the first place holds the letters inside a longer word, it shows that word:
 * a person who opens the place looks for the letters, and does not see them at once.
 */
function standingSaid(standing, { display, command }) {
  return [...standing].map(([letters, { places, first }]) => {
    const what = letters !== command ? 'the new name' : letters === display.toLowerCase() ? 'the new name and its command' : 'the new command'
    const inside = first.toLowerCase() === letters ? '' : ` (the first inside \`${first}\`)`
    return `The letters of ${what}, "${letters}", stand in the tree already, in ${count(places.length)} ${places.length === 1 ? 'place' : 'places'}${inside}: ${places.slice(0, SHOWN).join(', ')}${places.length > SHOWN ? `, and ${count(places.length - SHOWN)} more` : ''}.`
  })
}

/** The words of a display name, in small letters: what stands between its spaces and its marks. */
const wordsOf = (display) => display.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '')

/** The fewest letters of a word of a name that is looked for by itself in the tree. */
const WORD_LETTERS = 3

/**
 * What a new display name does where one of its words is an ordinary word of the tree: the command list finds
 * the titles that say the name for that word. One line for each such word, with the places where it stands
 * today; `looked` are the words that are not asked: the whole names, and the words of the names until now.
 */
function ordinaryWordsSaid(texts, display, looked) {
  return [...new Set(wordsOf(display))]
    .filter((word) => word.length >= WORD_LETTERS && !looked.has(word))
    .flatMap((word) => {
      const places = standing(texts, word).length
      return places === 0 ? [] : [`"${word}", a word of the new name, is an ordinary word of the tree (${count(places)} ${places === 1 ? 'place' : 'places'}): look at the command list for that word, and run the cases of src/commands/palette.`]
    })
}

/** What a display name that begins with a small letter or a digit does: every sentence that begins with the name begins so too. One line. */
const smallFirstSaid = (display) => (/^[\p{Ll}\p{N}]/u.test(display) ? ['The new name begins with no capital letter: a sentence that begins with the name begins so too, in the pages and in what the app says.'] : [])

/** What a longer display name does: a line of the interface that says the name grows. One line, where the new name is longer than the one it replaces. */
function longerSaid(display, was) {
  const more = display.length - was.length
  return more <= 0 ? [] : [`The new name is ${count(more)} ${more === 1 ? 'letter' : 'letters'} longer than ${was}: look at the export window's list, and run src/export/dialog/settings.test.ts, which holds its longest line.`]
}

// The list of commands: what is typed into it, and the rows of the tests that type it.

/** The table of what is typed into the list of commands and what must come first. */
const TYPED_TABLE = 'src/commands/palette/firstRows.ts'

/** The test that reads each row of the table, and the title that it gives a row. */
export const TYPED_ROWS = { test: 'src/commands/palette/firstRows.test.ts', title: '“$typed” in $state: $rule' }

/** The row of another test that types the whole table. */
export const WHOLE_TABLE_ROW = { test: 'src/commands/palette/cfnTypeRows.test.ts', title: 'leave every typing of the table of first rows with the rows it has, in their order' }

/** What a child Node is asked of the table: of each row what is typed, its state and its rule. */
const TABLE_ASKED = 'const { FIRST_ROWS } = await import(process.argv[1]); process.stdout.write(JSON.stringify(FIRST_ROWS.map(({ typed, state, rule }) => ({ typed, state, rule }))))'

/** Why a child Node failed, in one line: the line of what it wrote that names the error, or how it ended. */
const whyFailed = (error) => /^\S*Error\b.*$/m.exec(String(error.stderr ?? ''))?.[0] ?? error.message.split('\n')[0]

/**
 * The rows of a folder's table of what is typed into the list of commands, as Node reads the file. The table
 * imports nothing, so a child Node loads it as it stands, and this command keeps no copy of it that could go
 * stale. `--experimental-strip-types` is what the oldest Node that the package takes needs to read TypeScript;
 * a newer one takes the flag and no longer needs it. No rows where the folder has no table; `unread` says why
 * where Node could not load it.
 */
export function typedRowsIn(folder) {
  const table = join(folder, TYPED_TABLE)
  if (!existsSync(table)) return { rows: [] }
  try {
    const answered = execFileSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '--eval', TABLE_ASKED, pathToFileURL(table).href], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })
    return { rows: JSON.parse(answered) }
  } catch (error) {
    return { rows: [], unread: whyFailed(error) }
  }
}

/** A row of the table by the title that its test gives it. */
const titleOf = (row) => TYPED_ROWS.title.replace(/\$(typed|state|rule)/g, (_, key) => row[key])

/**
 * What a new name does in the list of commands, said before the change. The list finds a command by letters on
 * end, so a word of the table that the letters of the name or of its command hold then finds each command
 * whose title says the name, and a row of the tests that types the word turns red where such a command comes
 * among its first rows. Which rows turn is for the list's own order to say, which this command does not run:
 * it names every row that types such a word, by its title, and the row that types the whole table. One line
 * where the table could not be read; nothing where the name holds no word of it.
 */
function typedWordsSaid({ rows, unread }, { display, command }) {
  if (unread !== undefined) return [`The command could not read ${TYPED_TABLE}, the table of what is typed into the list of commands (${unread}): it does not say which of its words the new name holds. After the change, run src/commands/palette.`]
  const typing = rows.filter(({ typed }) => [display.toLowerCase(), command].some((letters) => letters.includes(typed.toLowerCase())))
  if (typing.length === 0) return []
  const words = [...new Set(typing.map(({ typed }) => `“${typed}”`))]
  const one = words.length === 1
  return [
    `The letters of the new name or of its command hold ${one ? `${words[0]}, a word that ${TYPED_TABLE} types into the list of commands` : `${count(words.length)} words that ${TYPED_TABLE} types into the list of commands: ${listed(words)}`}. The list finds a command by letters on end, so after the change ${one ? 'that word' : 'each of these words'} finds each command whose title says the name, and a row that types ${one ? 'it' : 'one of them'} turns red where such a command comes among its first rows. After the change, look at the list for ${one ? 'that word' : 'each of these words'}, run src/commands/palette, and turn the rows of the table that are red. The rows that may turn:`,
    ...typing.map((row) => `  ${TYPED_ROWS.test} > ${titleOf(row)}`),
    `  ${WHOLE_TABLE_ROW.test} > ${WHOLE_TABLE_ROW.title}`,
  ]
}

// What is turned.

/** The two manifests of npm: their `name`s are the command, and the keys of their `bin` the command and the commands that it had before. */
const MANIFESTS = ['package.json', 'package-lock.json']

/** A manifest's text with the new command for an old one in its `name`s; `sums.manifest` counts the lines. */
function namesWith(text, old, command, sums) {
  return text.replace(new RegExp(`^(\\s*"name": ")${inPattern(old)}(",?)$`, 'gm'), (_all, before, after) => {
    sums.manifest += 1
    return `${before}${command}${after}`
  })
}

/**
 * A manifest's text with the command first among the keys of the package's own `bin`, before the keys that stood
 * there, all to the one file: the command of an earlier name keeps working until a person takes its line out.
 * The package's own `bin` is the first whose first key is one of the `known` commands. `sums.manifest` counts
 * the lines that a diff shows as new: the command's own at the head, and, where the command stood last, the line
 * that is the last now and lost its comma.
 */
function binWith(text, command, known, sums) {
  const own = new RegExp(`("bin": \\{)(\\s*)"(?:${known.map(inPattern).join('|')})": ("[^"]*")(?:,\\s*"[^"]+": "[^"]*")*(\\s*\\})`)
  return text.replace(own, (all, open, indent, file, close) => {
    const keys = [...all.matchAll(/"([^"]+)": "/g)].map(([, key]) => key)
    if (keys[0] === command) return all
    sums.manifest += keys.length > 1 && keys.at(-1) === command ? 2 : 1
    return `${open}${[command, ...keys.filter((key) => key !== command)].map((key) => `${indent}"${key}": ${file}`).join(',')}${close}`
  })
}

/** The commands of earlier names that the package's `bin` holds beside a command: each keeps working. None, where the text is no manifest. */
function oldCommands(manifest, command) {
  try {
    return Object.keys(JSON.parse(manifest).bin ?? {}).filter((key) => key !== command)
  } catch {
    return []
  }
}

/** An article and what may stand between it and its name: what a hand may write between two words. */
const ARTICLE_BEFORE = new RegExp(`(?<![\\w-])(an?)(${BETWEEN_WORDS})$`, 'i')

/** How far before a name its article is looked for: the article, a line break, and a comment's indentation with its mark. */
const ARTICLE_REACH = 48

/** The article that stands right before a place of the display name, where it is this one: where it begins and how it is written. */
function articleBefore(text, index, article) {
  const found = ARTICLE_BEFORE.exec(text.slice(Math.max(0, index - ARTICLE_REACH), index))
  return found && found[1].toLowerCase() === article ? { index: index - found[2].length - found[1].length, word: found[1] } : undefined
}

/** A word with the capitals of another: all capitals, a first capital, or none. */
const capitalsOf = (as, word) => (as === as.toUpperCase() && as.length > 1 ? word.toUpperCase() : as[0] === as[0].toUpperCase() ? `${word[0].toUpperCase()}${word.slice(1)}` : word)

/** A text with each of its `edits` made: `{ index, word, text }` puts `text` where `word` stands at `index`. */
const edited = (text, edits) => [...edits].sort((one, other) => other.index - one.index).reduce((all, edit) => `${all.slice(0, edit.index)}${edit.text}${all.slice(edit.index + edit.word.length)}`, text)

/** A path as a line to type has it: between single quotation marks where it holds anything but letters, digits, `.`, `_`, `-` and `/`, and an apostrophe of its own as a shell reads one there. */
const typedPath = (path) => (/^[\w./-]+$/.test(path) ? path : `'${path.replaceAll("'", String.raw`'\''`)}'`)

/** The path that a file which is named with an earlier technical word has once `word` spells its name: `places` are the places of the earlier word in its path, as the guard's `namesLeft` gives them. */
const pathWith = ({ path, places }, word) => edited(path, places.map((place) => ({ index: place.index, word: place.word, text: capitalsOf(place.word, word) })))

/**
 * The lines to type that give each file that is named with an earlier technical word (`left`, as the guard's
 * `namesLeft` gives them) the name that `word` spells. From the left, each part of a path that changes is one
 * `git mv` line, under the folders as they are named by then, and no line is said twice: a folder is one line
 * for every file under it.
 */
function renamesOf(left, word) {
  const lines = new Set()
  for (const file of left) {
    const [from, to] = [file.path, pathWith(file, word)].map((whole) => whole.split('/'))
    from.forEach((part, nth) => {
      if (part !== to[nth]) lines.add(`git mv ${typedPath([...to.slice(0, nth), part].join('/'))} ${typedPath(to.slice(0, nth + 1).join('/'))}`)
    })
  }
  return [...lines]
}

/** The widest line that a page's hand wraps its sentences to. */
export const WRAP = 120

/** What the command says of what is not published, which it never reads. */
const HISTORY_SAID = `${withAnd(NOT_PUBLISHED)} are history: this command never turns them, and they keep the names of their time.`

/** The pages whose files are named with an earlier command's letters, each with the pages that name it: a person meets such a name as a link's text and in an address. */
function pagesCarrying(texts, earlier) {
  const pages = [...texts.keys()].filter((path) => path.endsWith('.md'))
  return pages
    .filter((path) => earlier.some(({ command }) => basename(path).toLowerCase().includes(command)))
    .map((path) => ({ path, named: pages.filter((other) => other !== path && texts.get(other).includes(basename(path))) }))
}

/** What was counted, each with its count: the most first, and by their words where two counts are one. */
const mostFirst = (sums) => [...sums].sort(([one, some], [other, more]) => more - some || (one < other ? -1 : 1))

/** The spellings that outlive a name, as the guard counts them in a tree's places: the families of the places of a kept shape outside the allowed list, each with how often it stands, the most first. A shape that follows the technical word is such a spelling only while its form waits in `notYet`. */
function keptForms(placed, { notYet }) {
  const families = new Map()
  for (const places of placed.values()) for (const { shape, kind, form, tech } of places) if (shape === 'a kept shape' && kind !== 'the allowed list' && (tech === undefined || notYet.includes(tech))) families.set(form, (families.get(form) ?? 0) + 1)
  return mostFirst(families)
}

/** The kinds of file that may hold a word that the command left, each with how the command says it, in the order it names them. */
const LEFT_IN = [
  ['a test', 'of tests'],
  ['a page', 'of pages'],
  ['a comment', 'of comments'],
  ['another file', 'of files that are neither source nor a page'],
]

/** Words as a sentence lists them: commas between them, and "and" before the last. */
const listed = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)

/**
 * What the command says of the small word that it left: how often it stands, in which kinds of file (`kinds`),
 * and each file with its count. `ofOneWord` says that some of them are the word of an earlier name that was its
 * own command: such a word may be that name too. Nothing, where none is left.
 */
function leftSaid(left, kinds, ofOneWord) {
  const sum = [...left.values()].reduce((all, some) => all + some, 0)
  if (sum === 0) return []
  const where = listed(LEFT_IN.filter(([kind]) => kinds.has(kind)).map(([, said]) => said))
  const mayBe = ofOneWord ? 'the old name, the old command or a spelling that stays' : 'a spelling that stays'
  return [`Left as it is: the small word by itself, in ${count(sum)} ${sum === 1 ? 'place' : 'places'} ${where}. By its letters it may be ${mayBe}, so read each once:`, ...[...left].map(([path, some]) => `  ${path}  ${some}`)]
}

/** Where a place of a file's text stands once the edits of the file are made. */
const movedBy = (edits, index) => edits.reduce((at, edit) => (edit.index < index ? at + edit.text.length - edit.word.length : at), index)

/**
 * The rows of the list of bare words after its files were turned (`kept`): a row holds the letters beside its
 * word, so where a file was turned its rows follow, and a row that ruled a place and rules none after the change
 * goes. With them: the turned files as the guard will read them once the change is made, each place by where it
 * stands (`read`), and what the kept rows rule (`bare`). `rows` are the list's rows today, `next` the turned
 * texts, `editsOf` their edits and `ruledOf` their ruled places, each by path.
 */
function followedRows({ rows, next, editsOf, ruledOf, words, names, tech }) {
  const followed = new Map()
  for (const [path, ruled] of ruledOf) {
    const edits = editsOf.get(path) ?? []
    for (const place of edits.length === 0 ? [] : ruled) {
      const word = edits.find((edit) => edit.index === place.index)?.text ?? place.word
      const row = `${path}\t${place.ruling}\t${place.by}`
      followed.set(row, [...(followed.get(row) ?? []), `${path}\t${place.ruling}\t${besideWord(next.get(path), movedBy(edits, place.index), word.length)}`])
    }
  }
  const carried = [...new Set(rows.flatMap((row) => followed.get(row) ?? [row]))]
  const { bare } = listsOf((path) => (path === BARE_WORDS ? carried.map((row) => `${row}\n`).join('') : null))
  const read = new Map([...editsOf.keys()].map((path) => [path, new Map(placesOf(path, next.get(path), words, bare, names, tech).map((place) => [place.index, place]))]))
  const ruling = new Set([...read].flatMap(([path, places]) => [...places.values()].filter((place) => place.ruling).map((place) => `${path}\t${place.ruling}\t${place.by}`)))
  const moved = new Set([...followed.values()].flat())
  return { kept: carried.filter((row) => !moved.has(row) || ruling.has(row)), read, bare }
}

/**
 * The rows that tell the name from the command where the new name is its own command: for the places that the
 * change turned and that the guard would read otherwise than they are (the name in the shape of a line to type,
 * either of the two between two marks), by the letters beside the word. `laid` are the rows that say which of
 * the two a place is. Where one file holds the name and the command with the same letters beside the word, or a
 * row rules those letters already, no row can tell: `either` are those letters, each as `path<TAB>letters`, and
 * `untold` their places, each as `path:line`.
 */
function rowsThatTell({ next, editsOf, read, bare }) {
  const [laid, either, untold] = [[], [], []]
  for (const [path, edits] of editsOf) {
    const beside = new Map()
    for (const edit of edits.filter(({ is }) => is)) {
      const index = movedBy(edits, edit.index)
      const place = read.get(path).get(index)
      // A longer name that holds the new word may have taken the place: the guard reads that name there.
      if (!place) continue
      const key = besideWord(next.get(path), index, edit.text.length)
      const group = beside.get(key) ?? { are: new Set(), places: [], amiss: false }
      group.are.add(edit.is)
      group.places.push(place)
      group.amiss ||= place.shape !== edit.is || (place.form === 'bare' && !place.ruling)
      beside.set(key, group)
    }
    for (const [key, { are, places, amiss }] of beside) {
      if (!amiss) continue
      if (are.size === 1 && !bare.get(path)?.has(key)) laid.push(`${path}\t${are.has('the command') ? RULED_THE_COMMAND : RULED_THE_NAME}\t${key}`)
      else {
        either.push(`${path}\t${key}`)
        untold.push(...places.map((place) => `${path}:${place.line}`))
      }
    }
  }
  return { laid, either, untold }
}

/** A row of the list without its second cell: the file and the letters beside the word. */
const lettersOf = (row) => row.split('\t').toSpliced(1, 1).join('\t')

/**
 * The list of bare words as a change leaves it (`rows`): its rows follow their lines, and where the new name is
 * its own command the rows that tell the name from the command are laid (`laid` counts them). Where nothing
 * tells, one row for those letters says so, and a row that ruled them one of the two gives way: `untold` are
 * the places that a later change will leave.
 */
function listAfter(change) {
  const { kept, read, bare } = followedRows(change)
  const { laid, either, untold } = isOneWord(change.names[0]) ? rowsThatTell({ ...change, read, bare }) : { laid: [], either: [], untold: [] }
  const told = kept.filter((row) => !either.includes(lettersOf(row)))
  const eitherRows = either.map((letters) => letters.split('\t').toSpliced(1, 0, RULED_EITHER).join('\t'))
  return { rows: [...new Set([...told, ...laid, ...eitherRows])].sort(), laid: laid.length, untold }
}

/** The rows of the list once a hand has renamed the files that are named with an earlier technical word: a row names its file in its first cell, so it follows its file to the path that the file will have (`paths`, by the path that it has), and the rows stand in their order again. */
const rowsCarried = (rows, paths) => (paths.size === 0 ? rows : rows.map((row) => row.replace(/^[^\t]*/, (path) => paths.get(path) ?? path)).sort())

/** What the command says, before it writes, of a new name that is its own command: the rows that it lays, and the places that a later change of the name will leave. */
function oneWordSaid({ laid, untold }) {
  const left = untold.length === 0 ? 'no place' : `${count(untold.length)} ${untold.length === 1 ? 'place' : 'places'}`
  return `The name and its command are one word: where the shape of a place does not tell the name from the command, a row of ${BARE_WORDS} does, and this change lays ${count(laid)} such ${laid === 1 ? 'row' : 'rows'}. A later change of the name will leave ${left} of this tree for a person, where nothing tells the name from the command${untold.length === 0 ? '' : `: ${untold.join(', ')}; a row says so of each`}.`
}

/** The one page that may say an earlier spelling of a shape that follows the technical word: the guard's allowed list has its row. */
const CHANGELOG = 'docs/changelog.md'

/** What the list says of the earlier spellings that the changelog holds: the command left them, and a person adds the word that was left. Nothing, where it holds none. */
const changelogSaid = (spellings) =>
  spellings === 0 ? [] : [`  - ${CHANGELOG} says ${count(spellings)} earlier ${spellings === 1 ? 'spelling' : 'spellings'} of the technical word, which this command leaves: the page tells which spellings are still read. After a change of the technical word, add there the row of the word that was left.`]

/** What the list says first: the lines to type that rename the files and folders that are named with an earlier technical word. Nothing, where there is none. */
const renamesSaid = (renames) => (renames.length === 0 ? [] : [`  - Rename what is named with an earlier technical word. Run each line as it stands (${count(renames.length)} ${renames.length === 1 ? 'line' : 'lines'}):`, ...renames.map((line) => `    ${line}`)])

/** What the list says of the lines of code that name such a file by its letters, each as `path:line`. Nothing, where there is none. */
const byLettersSaid = (lines) => (lines.length === 0 ? [] : [`  - Change the word in the ${lines.length === 1 ? '1 line of code that names' : `${count(lines.length)} lines of code that name`} such a file by its letters: ${lines.join(', ')}.`])

/**
 * What a person still does by hand after the name has changed, in the order of the day, said with the new
 * command. `renames` are the lines to type for the files and folders that are named with an earlier technical
 * word, `lines` the lines of code that name such a file by its letters, each as `path:line`,
 * `carried` the pages whose files are named with the old word, `kept` the families of the
 * spellings that stay, `logged` how many earlier spellings of the technical word the changelog holds,
 * `regretted` the names that were left for one that the product had before, `was` the
 * command of the name that was left last, which is the name that the package had, `old` the commands of earlier
 * names that `bin` still holds, and `tooLong` the lines of pages that this run pushed past the wrap: a run that
 * turned nothing gives none, and says who named them.
 */
function byHand({ command }, { renames, lines, carried, kept, logged, regretted, tooLong, was, old }) {
  const keptSum = kept.reduce((all, [, sum]) => all + sum, 0)
  return [
    'By hand, after this, in this order:',
    ...renamesSaid(renames),
    ...byLettersSaid(lines),
    '  - Build again (`npm run build`): until then the app and the command say the old name.',
    ...linkSaid(command, was, old),
    ...old.map(endingSaid),
    ...carried.map(({ path, named }) => `  - ${path} carries the old word in its file's name${named.length === 0 ? '' : `, and ${named.join(', ')} ${named.length === 1 ? 'names' : 'name'} it`}: \`git mv\` it, with each line that names it and the row of the allowed list in scripts/name-guard.mjs that names it, or leave it.`),
    ...(keptSum === 0 ? [] : [`  - Kept as they are, by design: ${count(keptSum)} ${keptSum === 1 ? 'place' : 'places'} of spellings that files and other programs know: ${kept.map(([family, sum]) => `${family} ${count(sum)}`).join(', ')}.`]),
    ...changelogSaid(logged),
    ...regrettedSaid(regretted, command),
    ...theSeven(command, tooLong),
  ]
}

/**
 * What the list says of the names that were left for a name that the product had before: where the product never
 * went out under them, their rows may go, with the lines of their commands. Nothing, where the new name is no
 * earlier one.
 */
function regrettedSaid(regretted, command) {
  if (regretted.length === 0) return []
  const [are, they, rows, lines] = regretted.length === 1 ? ['an earlier name', 'it', 'its row', 'the line of its command'] : ['earlier names', 'them', 'their rows', 'the lines of their commands']
  const inBin = regretted.some((name) => name.command !== command)
  return [`  - ${DECLARATION[0]} keeps ${listed(regretted.map(({ display }) => display))} as ${are}: if the product never went out under ${they}, take ${rows} out of \`EARLIER\`${inBin ? `, and ${lines} out of \`bin\`, as said above` : ''}.`]
}

/** Words between backticks, as a list. */
const ticked = (words) => words.map((word) => `\`${word}\``).join(', ')

/**
 * What the list says of the link, where the command was linked: npm lays a link for each key of `bin`, and
 * refuses the whole step where a link of one of those words stands that an older name of the package laid. So
 * while `bin` holds an old command, the package's old name is uninstalled first: the name that it had when it was
 * linked, which is `was` only where that was under the name that was left last, and else another old key of
 * `bin`. Where the name kept its command, the step is owed only if the link is still an older name's: the
 * command cannot know, so it says the step for that case. Nothing, where the name kept its command and `bin`
 * holds no old one: the link is the package's own.
 */
function linkSaid(command, was, old) {
  if (was === undefined || (was === command && old.length === 0)) return []
  const found = `the old command's link runs this folder, and \`${command}\` is not found.`
  if (old.length === 0) return [`  - Run \`npm link\` again where the command was linked: until then ${found}`]
  const others = old.filter((key) => key !== was)
  const [where, named] =
    was === command
      ? ['Where the command was linked under an older name, and not again since', `one of the old keys of \`bin\`: ${ticked(old)}`]
      : ['Where the command was linked', `\`${was}\`, where it was linked under the name that was left last${others.length === 0 ? '' : `; else one of the other old keys of \`bin\`: ${ticked(others)}`}`]
  return [`  - ${where}: first \`npm uninstall -g\` with the name that the package had when it was linked (${named}), then \`npm link\`: npm lays no link over one that an old name laid. Until then ${found}`]
}

/**
 * What the list says of a command of an earlier name that `bin` still holds: it keeps working, and how it is
 * ended, whole. npm takes no link away for a key that left `bin`, and once the key is gone `npx` in the folder
 * looks for the word in npm's registry. What it says of Windows is reckoned from npm's own code, and not tried.
 * A page that says when it ended does not write its letters bare: the guard holds a page to today's name.
 */
const endingSaid = (old) =>
  `  - The old command \`${old}\` keeps working and says the new one: \`npm link\` then lays its link too. To end it: look first whether a package of someone else has the name \`${old}\` on npm (once it is ended, \`npx ${old}\` in this folder asks the registry for it); take its line out of \`bin\` in package.json and in package-lock.json, and where it was the last line there, the comma that then ends the line before it; where it was linked, take its link away too, which npm does not (\`rm "$(npm prefix -g)/bin/${old}"\`; on Windows, reckoned and not tried, the files \`${old}\`, \`${old}.cmd\` and \`${old}.ps1\` in the folder that \`npm prefix -g\` names); and say in ${CHANGELOG} when it ended, without its letters or with a row of the allowed list in scripts/name-guard.mjs: the guard holds a page to today's name, and a later run of this command would turn the word.`

/** The seven things by hand that follow the name wherever it went. */
const theSeven = (command, tooLong) => [
  `  - Wrap again the lines of pages that the new name made longer than ${WRAP} letters: ${tooLong === undefined ? 'this run turned none; the run that changed the name named them' : tooLong.length === 0 ? 'there is none' : tooLong.join(', ')}.`,
  '  - README.md, the section "The name": write it anew or drop it.',
  `  - The warning about npm (README.md, docs/running.md, docs/api.md): look whether a package of someone else has the name \`${command}\` there.`,
  "  - The repositories' addresses: where a repository gets the new name, turn `repository`, `homepage` and `bugs` in package.json; src/publicRepository.test.ts then names the lines of the pages that follow.",
  `  - The skill: install it again wherever an agent has a copy (\`${command} skill install --force\`).`,
  '  - A release: make it anew (`npm run release`): its folder, its file and its launchers carry the command.',
  "  - The tutorials' films: record them again if they show the name (`npm run clips`).",
]

/** The letters by which the guard finds a name: its display name in small letters, and its command. */
const soughtBy = ({ display, command }) => [display.toLowerCase(), command]

/**
 * What the guard will fail once a change is made: the texts that the change turns (`next`) are read as the guard
 * will read them, with the list as the change leaves it, and a text that it does not turn as it was read
 * (`placed`). `places` are the places of the name in the texts, a line for each as the guard says it; `own` the
 * lines of the declaration's own files where a sentence spells a name in letters: the guard names those before
 * any place. `fresh` says that a failing place spells the letters of the first of the names, the one that a
 * change gives. `rows` are the earlier names whose letters alone every failing place spells in no shape, where
 * the guard fails none of the places once their rows are taken out of the declaration; `gone` the commands that
 * no name has then. A text is read under the path that its file will have once a hand has renamed it (`paths`,
 * by the path that it has): the rows of the list that follow the file rule it there. What else the guard holds
 * to the declaration (the two package files, index.html, the links, its allowed list), the guard says itself.
 */
function failuresAfter({ texts, next, placed, words, names, tech, paths }) {
  const after = (path) => next.get(path) ?? texts.get(path) ?? null
  const lists = listsOf(after)
  const readAs = (asked) => [...placed].flatMap(([path, stood]) => (asked === names && !next.has(path) ? stood : placesOf(paths.get(path) ?? path, after(path), words, lists.bare, asked, tech)))
  const read = readAs(names)
  const places = nameFailures({ places: read, halves: [], lists }).failures
  // Which places they are, the guard says of each by itself: only where it fails at all.
  const failed = places.length === 0 ? [] : read.filter((place) => nameFailures({ places: [place], halves: [], lists: { bare: new Map() } }).failures.length > 0)
  const own = DECLARATION.filter((path) => after(path) !== null).flatMap((path) => besideTheDeclaration(path, after(path), names).map((line) => line.split('  ')[0]))
  const [today, ...earlier] = names
  const spelled = [...new Set(failed.map(({ word }) => asDeclared(word).toLowerCase()))]
  const told = { places, own, fresh: spelled.some((letters) => soughtBy(today).includes(letters)) }
  const rows = earlier.filter((name) => soughtBy(name).some((letters) => spelled.includes(letters)))
  const theirsAlone = !told.fresh && failed.length > 0 && failed.length === places.length && failed.every(({ shape }) => shape === 'no shape') && spelled.every((letters) => rows.some((name) => soughtBy(name).includes(letters)))
  const without = names.filter((name) => !rows.includes(name))
  if (!theirsAlone || nameFailures({ places: readAs(without), halves: [], lists }).failures.length > 0) return { ...told, rows: [], gone: [] }
  return { ...told, rows, gone: [...new Set(rows.map(({ command }) => command))].filter((command) => !without.some((name) => name.command === command)) }
}

/** What the command says of the technical word: in how many places it turned an earlier word into today's, by the shapes that follow it, the most first. Nothing, where it turned none. */
function spellingsSaid(turned) {
  const sum = [...turned.values()].reduce((all, some) => all + some, 0)
  return sum === 0 ? [] : [`The technical word: ${count(sum)} ${sum === 1 ? 'place' : 'places'}, in the shapes that follow it: ${mostFirst(turned).map(([form, some]) => `${form} ${count(some)}`).join(', ')}.`]
}

/** What the command says of a new technical word: the word that it replaces stays in the declaration, and under it the forms that are still written with an earlier word, where `notYet` names one. */
const newWordSaid = ({ word, notYet, notYetWord }, was) => [
  `The technical word is \`${word}\` now; \`${was}\` stays in ${DECLARATION[0]} as an earlier word, and what was made with it is still read.`,
  ...(notYet.length === 0 ? [] : [`These forms are still written with \`${notYetWord}\`: ${listed(notYet)} (\`notYet\` in ${DECLARATION[0]}).`]),
]

/** How many of the places that the guard would fail the stop shows. */
const FAILING_SHOWN = 3

/** What is said of the lines of the declaration's own files that the guard will name. */
const ownSaid = (own) => `${count(own.length)} ${own.length === 1 ? 'line' : 'lines'} of the declaration's own files, where a sentence spells a name in letters: ${own.join(', ')}`

/** What is said where every one of so many failing places spells the letters of earlier names alone: which names. Nothing, where it is not so. */
const theirsSaid = (rows, places) => (rows.length === 0 ? [] : [`${places === 1 ? 'It fails' : 'Each of them fails'} for the letters of ${listed(rows.map(({ display }) => display))} alone, ${rows.length === 1 ? 'an earlier name' : 'earlier names'} of ${DECLARATION[0]} once the change is written.`])

/** The way out that such names give: their rows taken out of the declaration, with the commands that no name has then out of `bin`. */
const rowsOutSaid = (rows, gone) => `where the product never went out under ${listed(rows.map(({ display }) => display))}, take ${rows.length === 1 ? 'its row' : 'their rows'} out of \`EARLIER\`${gone.length === 0 ? '' : `, and ${ticked(gone)} out of \`bin\``}`

/**
 * What the command says where it stops because the guard would not pass after the change: in how many places of
 * the name it would fail, the first of them in the guard's words, the declaration's own lines, and how to go on.
 * `renamed` says that a new name was asked: another name is then a way out where it is the new name's letters
 * that fail.
 */
function failingStops({ places, own, fresh, rows, gone }, renamed) {
  const shown = places.length > FAILING_SHOWN ? `The first ${FAILING_SHOWN}` : places.length === 1 ? 'It is' : 'They are'
  const told =
    places.length === 0
      ? [`This change would leave the guard failing at ${ownSaid(own)}.`]
      : [
          `This change would leave ${count(places.length)} ${places.length === 1 ? 'place' : 'places'} of the name in the tree's texts that the guard fails. ${shown}, in the guard's words:`,
          ...places.slice(0, FAILING_SHOWN).map((line) => `  ${line}`),
          ...(own.length === 0 ? [] : [`Before them the guard would name ${ownSaid(own)}.`]),
          ...theirsSaid(rows, places.length),
        ]
  const onward = 'the command then writes, says last what the guard fails, and ends with a failure.'
  const ways = rows.length > 0 ? `Go on with --though: ${onward} After it, ${rowsOutSaid(rows, gone)}: that leaves none of these places failing.` : `${renamed && (fresh || own.length > 0) ? 'Take another name; or go' : 'Go'} on with --though: ${onward}`
  return [...told, `Nothing is written. ${ways}`]
}

/**
 * What the command says last where it went on and the guard will not pass after it: in how many places of the
 * name it fails, the first of them, the declaration's own lines that it names before them, and the ways out.
 * Nothing, where the guard passes.
 */
function failingSaid({ places, own, rows, gone }) {
  if (places.length === 0 && own.length === 0) return []
  const [at, ...what] = (places[0] ?? '').split('  ')
  const told =
    places.length === 0
      ? `at ${ownSaid(own)}.`
      : `in ${count(places.length)} ${places.length === 1 ? 'place' : 'places'} of the name in the tree's texts, the first at ${at} (${what.join('  ')}).${own.length === 0 ? '' : ` Before them it names ${ownSaid(own)}.`}`
  const third = rows.length === 0 ? '' : `, or, ${rowsOutSaid(rows, gone)}, which leaves none of these places failing`
  return [[`Once this change is written the guard fails ${told}`, ...theirsSaid(rows, places.length), `Take the change back (git), or cure the places that \`npm run guard\` names${third}: the command ends with a failure, so that this is seen today.`].join(' ')]
}

/**
 * What a change of the name writes into a tree, and what it says: `texts` are the tree's text files by their
 * paths, `to` the new three words (nothing, to turn only what is left of an earlier name), `words` the command
 * line's own command words, `though` whether to go on where it would stop, `table` the rows of the table of
 * what is typed into the list of commands as `typedRowsIn` reads them, `links` the paths among the texts
 * that are links or files with a second name: git keeps a link as the path that it names, and a write to either
 * would land in a file that may lie outside the tree, so neither is ever turned. It writes nothing itself: `writes` are the new
 * texts by their paths, none where it `stopped`; `guardFails` is set where it went on and the guard will not pass once they are written.
 * An earlier technical word is turned too, in the shapes that follow it: the tree's own declaration says the
 * technical words, and every reading of the tree's places is held to them. `word` is a new technical word
 * (nothing, or today's own, to keep it): the tree is then read by the words as the change leaves them, so that
 * today's word is turned as an earlier one. It stops, with `though` too, before a word that is an earlier
 * technical word, and before one that is the command of an earlier name while today's name has another.
 */
export function nameChange(texts, { to, word, though = false, words = [], links = [], table = { rows: [] } } = {}) {
  const declaration = texts.get(DECLARATION[0])
  const declared = declaredIn(declaration)
  const said = []
  const stopped = (...lines) => ({ writes: new Map(), said: [...said, ...lines], stopped: true })
  if (to) nameForms(to)
  const { now, earlier, again, articleWas, renamed } = askedOf(declared, to)
  if (again) said.push(`The name is ${now.display} already (its article "${now.article}", its command \`${now.command}\`).`)
  const reworded = word !== undefined && word !== declared.tech.word
  if (word !== undefined && !reworded) said.push(`The technical word is \`${word}\` already.`)
  if (reworded && declared.tech.earlier.includes(word)) return stopped(`\`${word}\` is an earlier technical word of ${DECLARATION[0]}: this command sets a new word and does not go back to an earlier one. Nothing is written.`)
  const tech = reworded ? techWith(declared.tech, word) : declared.tech
  if (earlier.length === 0 && articleWas === undefined && tech.earlier.length === 0) return { writes: new Map(), said: [...said, `${DECLARATION[0]} declares no earlier name and no earlier technical word: there is nothing to turn.`], stopped: false }

  const holder = reworded && now.command !== word ? earlier.findLast((name) => name.command === word) : undefined
  if (holder) return stopped(`\`${word}\` is the command of ${holder.display}, an earlier name of ${DECLARATION[0]}: the guard reads that word by itself as the earlier name. Nothing is written.`)

  // The places of every text, read as the guard reads them once the change is made: the new name first, then each earlier one.
  const names = [now, ...earlier]
  const lists = listsOf((path) => texts.get(path) ?? null)
  const placed = new Map([...texts].map(([path, text]) => [path, placesOf(path, text, words, lists.bare, names, tech)]))
  if (renamed) {
    const stopper = inTheWay(declared, to)
    if (stopper) return stopped(inTheWaySaid(declared, to, stopper))
    const known = new Set([declared.now, ...declared.earlier].flatMap(({ display, command }) => [display.toLowerCase(), command]))
    const fresh = [...new Set([to.display.toLowerCase(), to.command])].filter((word) => !known.has(word))
    const standing = lettersStanding(texts, placed, fresh)
    if (standing.size > 0) {
      said.push(...standingSaid(standing, to), 'The guard finds a name by its letters, anywhere and in any capitals: after the change it would read each of these places as the name, and fail at each that is no spelling of it.')
      if (!though) return stopped('Nothing is written. Take another name, or change these places and run the command again. With --though the command goes on: each of these places must then get a shape or a row of the allowed list of scripts/name-guard.mjs, by hand, and a later change of the name, the way back too, will turn each of them that stands by itself.')
    }
    const looked = new Set([...known, ...fresh, ...[declared.now, ...declared.earlier].flatMap(({ display }) => wordsOf(display))])
    said.push(...ordinaryWordsSaid(texts, to.display, looked), ...longerSaid(to.display, declared.now.display), ...smallFirstSaid(to.display), ...typedWordsSaid(table, to))
  }

  const sums = { display: 0, article: 0, command: 0, manifest: 0, links: 0 }
  // By path: the places of running code that type an earlier name, and the small word that is left. By its form: the places of a shape that follows the technical word that are turned.
  const [running, left, spellings] = [new Map(), new Map(), new Map()]
  const one = (sum, key) => sum.set(key, (sum.get(key) ?? 0) + 1)
  // By path: every edit of a file, each where it stands in the file's text as it was read; and the places that a row of the list of bare words rules.
  const [editsOf, ruledOf] = [new Map(), new Map()]
  const linksLeft = []
  const leftIn = new Set()
  let leftOfOneWord = false
  for (const [path, places] of placed) {
    if (links.includes(path)) {
      if (places.some((place) => writerTurns(place) || spellingTurns(place))) linksLeft.push(path)
      continue
    }
    const text = texts.get(path)
    const edits = []
    /** Turns the article right before a place of the display name, where it is the one that the name had. */
    const turnArticle = (place, was) => {
      const article = was === now.article ? undefined : articleBefore(text, place.index, was)
      if (!article) return
      sums.article += 1
      edits.push({ ...article, text: capitalsOf(article.word, now.article) })
    }
    for (const place of places) {
      // An earlier technical word in a shape that follows it becomes today's, in the capitals of the place. Its shape says what it is, so no row of the list of bare words is laid for it.
      if (spellingTurns(place)) {
        one(spellings, place.form)
        edits.push({ index: place.index, word: place.word, text: capitalsOf(place.word, tech.word) })
        continue
      }
      if (place.shape === 'a kept shape' || place.kind === 'the allowed list') continue
      // Today's name stays as it stands, but for its article in a copy where the article alone is new.
      if (!place.earlier) {
        if (articleWas !== undefined && place.kind === 'a copy' && place.shape === 'the display name') turnArticle(place, articleWas)
        continue
      }
      if (place.kind === 'code that runs') one(running, path)
      else if (place.kind !== 'a copy') continue
      // What a manifest holds by its keys is written below, by those keys, whatever its letters.
      else if (place.held) continue
      else if (!writerTurns(place)) {
        one(left, path)
        leftIn.add(place.of)
        if (place.oneWord) leftOfOneWord = true
      }
      else if (place.shape === 'the command') {
        sums.command += 1
        edits.push({ index: place.index, word: place.word, text: now.command, is: place.shape })
      } else {
        sums.display += 1
        edits.push({ index: place.index, word: place.word, text: now.display, is: 'the display name' })
        // A name that came back with another article is read by its newest row.
        turnArticle(place, earlier.findLast((name) => name.display === asDeclared(place.word)).article)
      }
    }
    if (edits.length > 0) editsOf.set(path, edits)
    if (places.some((place) => place.ruling)) ruledOf.set(path, places.filter((place) => place.ruling))
  }

  // A heading that was turned has another anchor: every link to it follows, on whichever page it stands.
  const pages = [...texts.keys()].filter((path) => path.endsWith('.md'))
  const moved = new Map()
  for (const page of pages.filter((path) => editsOf.has(path))) {
    const after = anchorsOf(edited(texts.get(page), editsOf.get(page)))
    const changed = anchorsOf(texts.get(page))
      .map((anchor, nth) => [anchor, after[nth]])
      .filter(([anchor, turned]) => anchor !== turned)
    if (changed.length > 0) moved.set(page, new Map(changed))
  }
  for (const page of moved.size === 0 ? [] : pages) {
    const links = linksOf(texts.get(page))
      .map(({ index, page: named, anchor }) => ({ index, word: anchor, text: moved.get(pageOfLink(page, named))?.get(anchor) }))
      .filter((edit) => edit.text !== undefined)
    if (links.length === 0) continue
    sums.links += links.length
    editsOf.set(page, [...(editsOf.get(page) ?? []), ...links])
  }

  const next = new Map([...editsOf].map(([path, edits]) => [path, edited(texts.get(path), edits)]))
  for (const path of MANIFESTS.filter((manifest) => texts.has(manifest))) {
    const text = next.get(path) ?? texts.get(path)
    const named = earlier.reduce((all, { command }) => (command === now.command ? all : namesWith(all, command, now.command, sums)), text)
    const turned = binWith(named, now.command, names.map(({ command }) => command), sums)
    if (turned !== text) next.set(path, turned)
  }

  // What a change of the technical word leaves to a hand: the files that are named with an earlier word, each with the path that it will have.
  const named = namesLeft([...texts.keys()], names, tech)
  const paths = new Map(named.map((file) => [file.path, pathWith(file, tech.word)]))
  const rows = (texts.get(BARE_WORDS) ?? '').split('\n').filter((row) => row !== '')
  const list = listAfter({ rows, next, editsOf, ruledOf, words, names, tech })
  const carried = rowsCarried(list.rows, paths)
  if (carried.join('\n') !== rows.join('\n')) next.set(BARE_WORDS, carried.map((row) => `${row}\n`).join(''))

  if (running.size > 0) {
    const places = [...running.values()].reduce((all, sum) => all + sum, 0)
    said.push(
      `Running code still types an earlier name, in ${count(places)} ${places === 1 ? 'place' : 'places'} of ${count(running.size)} ${running.size === 1 ? 'file' : 'files'}: ${[...running.keys()].slice(0, 10).join(', ')}${running.size > 10 ? `, and ${count(running.size - 10)} more` : ''}.`,
      `This command turns no code: there the name is taken from ${DECLARATION[0]} (\`npm run guard\` names each place).`,
    )
    if (!though) return stopped('Nothing is written. With --though the command goes on and leaves that code as it is.')
  }
  const withNames = renamed || articleWas !== undefined ? declarationWith(declaration, now, earlier) : declaration
  if (withNames !== declaration || reworded) next.set(DECLARATION[0], reworded ? declarationWithTech(withNames, tech) : withNames)
  // Where the new name is one that the product had before, the names that the declaration lists after it were left for it: their rows may go.
  const returnedTo = renamed ? declared.earlier.findIndex((name) => oneName(name, to)) : -1
  const logged = (placed.get(CHANGELOG) ?? []).filter((place) => place.left && place.kind === 'the allowed list').length
  // The lines to type that rename those files, and the lines of code that name one by its letters.
  const renames = renamesOf(named, tech.word)
  const lines = [...placed.values()].flatMap((places) => places.filter(handTurns).map(({ path, line }) => `${path}:${line}`))
  const hand = { renames, lines, carried: pagesCarrying(texts, earlier), kept: keptForms(placed, tech), logged, regretted: returnedTo === -1 ? [] : [...declared.earlier.slice(returnedTo + 1), declared.now], was: earlier.at(-1)?.command, old: oldCommands(next.get(MANIFESTS[0]) ?? texts.get(MANIFESTS[0]), now.command) }
  const linksSaid =
    linksLeft.length === 0 ? [] : [`Not written, because this command writes through no link and into no file that has a second name: ${linksLeft.join(', ')}. What a link names, and what such a file holds, still says an earlier name: make the link anew, or turn the file, by hand.`]
  // What the guard would fail once the change is written: a change that writes anything stops there, before it writes.
  const failures = failuresAfter({ texts, next, placed, words, names, tech, paths })
  const failing = failingSaid(failures)
  if (failing.length > 0 && next.size > 0 && !though) return stopped(...linksSaid, ...failingStops(failures, Boolean(renamed)))
  const ended = { stopped: false, ...(failing.length === 0 ? {} : { guardFails: true }) }
  if (next.size === 0) return { writes: next, said: [...said, 'No copy says an earlier name in a shape that this command turns: nothing is changed.', ...linksSaid, ...leftSaid(left, leftIn, leftOfOneWord), HISTORY_SAID, ...byHand(now, hand), ...failing], ...ended }

  // By their paths, whatever the order of the writes. A table's row is one line whatever its length: nobody wraps it.
  const tooLong = [...next]
    .filter(([path]) => path.endsWith('.md'))
    .sort(([one], [other]) => (one < other ? -1 : 1))
    .flatMap(([path, text]) => {
      const before = texts.get(path).split('\n')
      return text.split('\n').flatMap((line, nth) => (line.length > WRAP && before[nth].length <= WRAP && !/^\s*\|/.test(line) ? [`${path}:${nth + 1}`] : []))
    })
  if (isOneWord(now) && (renamed || list.laid > 0 || list.untold.length > 0)) said.push(oneWordSaid(list))
  // A tree that declares no earlier name has nothing of a name to turn: there the two sentences of the name would name no name and count nothing.
  const ofTheName = earlier.length > 0 || articleWas !== undefined || Object.values(sums).some((sum) => sum > 0)
  said.push(
    ...(renamed
      ? [`The name is ${now.display} now (its article "${now.article}", its command \`${now.command}\`); ${earlier.at(-1).display} stays in ${DECLARATION[0]} as an earlier name.`]
      : articleWas !== undefined
        ? [`The article of ${now.display} is "${now.article}" now, and was "${articleWas}": the name and its command stay, and ${DECLARATION[0]} gets no earlier name.`]
        : earlier.length > 0
          ? [`Turned what was left of ${earlier.map((name) => name.display).join(', ')} into ${now.display}.`]
          : []),
    ...(ofTheName ? [`In ${count(next.size)} ${next.size === 1 ? 'file' : 'files'}: the display name ${times(sums.display)} (its article ${times(sums.article)}), the command ${times(sums.command)}, ${count(sums.manifest)} ${sums.manifest === 1 ? 'line' : 'lines'} of package.json and package-lock.json, and ${count(sums.links)} ${sums.links === 1 ? 'link' : 'links'} to headings whose anchors changed.`] : []),
    ...(reworded ? newWordSaid(tech, declared.tech.word) : []),
    ...spellingsSaid(spellings),
    ...linksSaid,
    ...leftSaid(left, leftIn, leftOfOneWord),
    HISTORY_SAID,
    ...byHand(now, { ...hand, tooLong }),
    ...failing,
  )
  return { writes: next, said, ...ended }
}

/** The paths among these that the command writes through no more: a link, and a file that has a second name (a hard link). The file behind either may lie outside the tree. */
const linksAmong = (folder, paths) =>
  paths.filter((path) => {
    const found = lstatSync(join(folder, path))
    return found.isSymbolicLink() || found.nlink > 1
  })

/** The paths among these that cannot be written in a folder. */
const closedAmong = (folder, paths) =>
  paths.filter((path) => {
    try {
      accessSync(join(folder, path), constants.W_OK)
      return false
    } catch {
      return true
    }
  })

/** Writes the new texts into a folder. Each path was seen to be writable before the first write; where a write fails all the same, the failure says how far the change came and how the tree is given back. */
function writeInto(folder, writes) {
  let written = 0
  for (const [path, text] of writes) {
    try {
      writeFileSync(join(folder, path), text)
    } catch (error) {
      throw new Error(`${error.message}. ${count(written)} of ${count(writes.size)} files were written before that, so the tree is half turned: \`git checkout -- .\` gives the tree back.`, { cause: error })
    }
    written += 1
  }
}

/**
 * Changes the name in a folder: reads its text files, gives `say` what the change says, and only then writes
 * what the change turns, unless it stopped or `dry` is set. It stops, before the first write, where a file
 * that the change would write cannot be written, and it writes through no link and into no file that has a
 * second name.
 */
export function changeIn(folder, { dry = false, say = () => {}, ...asked } = {}) {
  const texts = textsIn(folder)
  const turned = nameChange(texts, { ...asked, words: commandWords(folder), links: linksAmong(folder, [...texts.keys()]), table: asked.to ? typedRowsIn(folder) : undefined })
  const closed = closedAmong(folder, [...turned.writes.keys()])
  const cannot = `Nothing is written: ${count(closed.length)} of the ${count(turned.writes.size)} files that the change would write cannot be written: ${closed.slice(0, SHOWN).join(', ')}${closed.length > SHOWN ? `, and ${count(closed.length - SHOWN)} more` : ''}.`
  const change = closed.length === 0 ? turned : { writes: new Map(), said: [cannot], stopped: true }
  say(change)
  if (!dry && !change.stopped) writeInto(folder, change.writes)
  return change
}

const USAGE = 'It takes `--to "<display name>" --command <command> --article <a|an>` for a new name, or none of the three to turn what is left of an earlier name; `--word <technical word>` for a new technical word; and `--dry`, `--though`, `--help`.'

/** What the command line asks: the new three words, if any, a new technical word, if any, and the two switches. */
function askedBy(args) {
  const given = {}
  for (let at = 0; at < args.length; at += 1) {
    const option = /^--(to|command|article|word|dry|though)$/.exec(args[at])?.[1]
    if (!option) throw new Error(USAGE)
    if (given[option] !== undefined) throw new Error(`\`--${option}\` is given twice. ${USAGE}`)
    if (option === 'dry' || option === 'though') given[option] = true
    else if (args[at + 1] === undefined) throw new Error(USAGE)
    else if (args[at + 1].startsWith('--')) throw new Error(`\`--${option}\` is followed by \`${args[at + 1]}\`, an option and no word for it. ${USAGE}`)
    else given[option] = args[(at += 1)]
  }
  const words = ['to', 'command', 'article'].filter((option) => given[option] !== undefined)
  if (words.length !== 0 && words.length !== 3) throw new Error(`A new name is three words. ${USAGE}`)
  return { dry: given.dry === true, though: given.though === true, to: words.length === 3 ? { display: given.to, article: given.article, command: given.command } : undefined, word: given.word }
}

function main(args) {
  if (args.includes('--help')) {
    console.log(`name: it changes the product's name. ${USAGE}`)
    return 0
  }
  const asked = askedBy(args)
  const say = ({ said, stopped }) => {
    if (asked.dry && !stopped) console.log('name: --dry: nothing is written. What the command would do:')
    for (const line of said) console.log(line)
  }
  const { stopped, guardFails } = changeIn(ROOT, { ...asked, say })
  return stopped || guardFails ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (error) {
    console.error(`name: ${error.message}`)
    process.exitCode = 1
  }
}
