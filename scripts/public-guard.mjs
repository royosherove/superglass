#!/usr/bin/env node
// Keeps private things out of a public repository: `node scripts/public-guard.mjs` reads every file that git
// tracks and fails where one holds the general shape of something private: a person's home folder, an account
// number, a mailbox, a key or a token, a bucket. It knows shapes, not secrets: no real name, number or key is
// listed here, and what it finds is reported by its place and its kind, never by its value (a log is public
// too). It holds the pages as well, each tracked file whose name ends in `.md`: a page says what a thing is
// and does today, and the guard fails at a sentence of four other kinds, by its page and its line. It fails
// too where the list of parts at the head of a page is not the page's parts, and where `docs/README.md` does
// not link a page of `docs/`. And it fails where a file imports or opens what the list `NOT_PUBLISHED` names,
// and where a page names or links it: a public repository does not hold those files. A test runs there too, so
// the code of a published test does not name them either, unless `TESTS_THAT_MAY_NAME` has the test.
// `node scripts/public-guard.mjs --added <commit>` reads only the lines that the commits since that one add, and
// refuses the notes of the project's builders in them as well. Its test is src/publicGuard.test.ts.

import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, readlinkSync } from 'node:fs'
import { join, posix } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// `some` and `a` are what stands before an escape or a space in the paths of a few tests.
const MADE_UP_PEOPLE = new Set(['ada', 'adam', 'you', 'me', 'someone', 'some', 'a'])
const AWS_EXAMPLE_ACCOUNTS = new Set(['111122223333', '123456789012'])
const EXAMPLE_HOST = /(^|\.)example(\.(com|net|org))?$/i
const EXAMPLE_BUCKET = /example|^amzn-s3-demo-/

/** Whether an `@` is no mailbox's, by its host and by what stands before it (the last 130 characters are enough). */
function noMailbox(host, before) {
  if (EXAMPLE_HOST.test(host)) return true
  // `git@host:owner/repo`: what every forge signs in as.
  if (/(?<![A-Za-z0-9._%+-])git$/.test(before)) return true
  // `owner/repo@v1.lock`: a tag after the last part of a path.
  if (/^v[0-9]/.test(host) && /\/[A-Za-z0-9._%+-]+$/.test(before)) return true
  // `https://me:secret@host/`: a made-up person as the user of an address.
  const user = /\/\/([A-Za-z0-9._%+-]+)(?::[^\s/@]*)?$/.exec(before)?.[1]
  return user !== undefined && MADE_UP_PEOPLE.has(user.toLowerCase())
}

// A tracked file may be one line of megabytes, and each shape reads such a line once. So no shape begins again
// inside a run of letters it has read (a mailbox is found from its `@`, a signed web token from the dot after
// its first part), and none counts to an open end (`{16}` and then `*`, never `{16,}`): an open count costs
// the engine a place on its stack for every character, and a run of millions overflows it.

// Twelve digits inside a checksum (16 or more digits of base sixteen) are a part of it, not an account.
const withoutChecksums = (text) => text.replace(/[0-9a-f]{16}[0-9a-f]*/gi, (sum) => ' '.repeat(sum.length))

/** Each shape reads the whole text; `madeUp` says which of its matches are known examples (none, for a key). */
const SHAPES = [
  {
    kind: 'a home folder',
    instead: 'use a made-up person, such as /home/ada',
    // Only where a path begins: `/srv/data/home/x` and `https://host/home/x` are not home folders.
    shape: /(?<![\w.~-])(?:\/home\/|\/Users\/|[A-Za-z]:\\+Users\\+)([A-Za-z0-9][\w-]*)/g,
    madeUp: ([, person]) => MADE_UP_PEOPLE.has(person.toLowerCase()),
  },
  {
    kind: 'a 12-digit number',
    instead: "if it is an AWS account, use AWS's example, 111122223333",
    shape: /(?<![0-9.])[0-9]{12}(?![0-9])/g,
    reads: withoutChecksums,
    madeUp: ([number]) => AWS_EXAMPLE_ACCOUNTS.has(number),
  },
  {
    kind: 'an email address',
    instead: 'use an example host, such as ada@example.com',
    // From its `@`: a letter of the name before it, and after it a host of 127 labels at the most.
    shape: /(?<=[A-Za-z0-9._%+-])@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+){0,126}\.[A-Za-z][A-Za-z]+)/g,
    madeUp: ({ 1: host, index, input }) => noMailbox(host, input.slice(Math.max(0, index - 130), index)),
  },
  {
    kind: 'a key or a token',
    instead: 'take it out, and revoke it if it was ever real',
    // The head of a key is enough to know it by: the rest is not read.
    shape: new RegExp(
      [
        '(?:AKIA|ASIA)[A-Z0-9]{16}', // an AWS access key
        'BEGIN[ A-Z]{0,40}PRIVATE KEY',
        'gh[pousr]_[A-Za-z0-9]{30}', // GitHub
        'github_pat_[A-Za-z0-9_]{20}',
        'sk-ant-[A-Za-z0-9_-]{8}', // Anthropic
        'xox[abprs]-[A-Za-z0-9-]{10}', // Slack
        'AIza[0-9A-Za-z_-]{35}', // Google
        'npm_[A-Za-z0-9]{36}',
        '\\.(?<=eyJ[A-Za-z0-9_-]*[A-Za-z0-9_-]{8}\\.)eyJ', // a signed web token, from the dot after its first part
      ].join('|'),
      'g',
    ),
  },
  {
    kind: 'an S3 bucket',
    instead: 'use a placeholder, such as s3://<your bucket>',
    shape: /s3:\/\/([a-z0-9][a-z0-9.-]{1,61}[a-z0-9])/g,
    madeUp: ([, bucket]) => EXAMPLE_BUCKET.test(bucket),
  },
]

const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December'

// The notes of those who built this project: in comments and in the titles of tests they named a ruling by its
// number, a builder by a number, a work seat, a checkpoint, a file of their scratch folder, the owner's own
// words. A reader of the repository can look none of them up. They are refused in the lines that a landing
// adds, and not yet in the whole tree, which still holds them.
const BUILDERS_NOTES = [
  { kind: 'a ruling by its number', instead: 'say the rule itself, in plain words', shape: /\brulings? #?[0-9]{1,5}\b/gi },
  {
    kind: 'a builder by a number',
    instead: 'say what the code does, not who wrote it',
    // Not the `M12 3` or the `M12,3` of a drawn path, and not a part of a longer name.
    shape: /(?<![\w"'=.,/-])M[0-9]{2,4}\b(?![.,][0-9]| ?-?[0-9]|[A-Za-z])/g,
  },
  { kind: 'a work seat by its name', instead: 'say what the code does, not who asked for it', shape: /\bowner-[a-z][a-z0-9]*(?:-[a-z0-9]+){1,8}\b/g },
  {
    kind: 'a checkpoint by its number',
    instead: 'say what changed, or name a release',
    // Of two digits or more: "Checkpoint 2" is the second shape of that name on a drawing.
    shape: /\bcheckpoints? [0-9][0-9]+\b/gi,
  },
  { kind: 'a file of the scratch folder', instead: 'name a file that is in the repository', shape: /(?<![\w/.-])tmp\/[a-z][a-z0-9-]*\/[A-Za-z0-9._/-]+/g },
  {
    kind: 'the owner’s words or their date',
    instead: 'say the requirement itself',
    shape: new RegExp(`\\bthe owner(?:'s|’s)?(?:\\b[^"“\\n]{0,60}["“][^"\\n]{12}|,? [a-z ]{0,20}[0-9]{1,2}(?::[0-9][0-9])? (?:on [0-9]{1,2} )?(?:${MONTHS}))`, 'gi'),
  },
]

/** The line each index of a text is on, for indexes in rising order: each line break is looked for once, however many indexes there are. */
export function linesOf(text, indexes) {
  let line = 1
  let nextBreak = text.indexOf('\n')
  return indexes.map((index) => {
    for (; nextBreak !== -1 && nextBreak < index; nextBreak = text.indexOf('\n', nextBreak + 1)) line += 1
    return line
  })
}

/** Every place of a text that one of the shapes finds, in the order it is read. */
function placesOf(text, shapes) {
  const places = []
  for (const { kind, instead, shape, madeUp = () => false, reads = (whole) => whole } of shapes) {
    for (const match of reads(text).matchAll(shape)) {
      if (!madeUp(match)) places.push({ kind, instead, index: match.index })
    }
  }
  places.sort((one, other) => one.index - other.index)
  const lines = linesOf(text, places.map((place) => place.index))
  return places.map(({ kind, instead }, nth) => ({ kind, line: lines[nth], instead }))
}

/** Every private-looking place of a text, in the order it is read. */
export function privateLooking(text) {
  return placesOf(text, SHAPES)
}

/** Every note of the project's builders in a text, in the order it is read. */
export function buildersNotes(text) {
  return placesOf(text, BUILDERS_NOTES)
}

/** One line for each private-looking place of a file: where it is and what to write, never the value. */
export function refusals(path, text) {
  return privateLooking(text).map(({ kind, line, instead }) => `${path}:${line}  ${kind}: ${instead}`)
}

const anyOf = (...shapes) => new RegExp(shapes.map((shape) => shape.source).join('|'), 'g')

// A page of the repository says what a thing is and what it does today. Four kinds of sentence say something
// else: of the page itself, of those who wrote it, of how a thing came to be, of what is to come. Each kind is
// known by the phrases that such sentences are written with, so a form stops those phrases and judges no
// sentence: one of a kind in other words passes it.
const SENTENCES = [
  {
    kind: 'a page that speaks of itself',
    instead: 'say the thing, or link the heading that says it',
    shape: anyOf(
      /\b[Tt]his (?:page|document|README|guide|reference|text) (?:(?:also|only|then|first|now) )?(?:says|is the|is for|is about|was written|is written by|describes|explains|covers|documents|lists|shows|gives|holds|tells|walks|writes|calls|speaks|copies|names them|does not cover|cannot say)\b/,
      /\b[Tt]his (?:part|section|file) (?:says|is the|is for|was written|describes|explains|covers|documents|lists|tells|walks|writes|calls|speaks|copies|does not cover|cannot say)\b/,
      /\b[Tt]his is the reference\b|\b[Oo]n this page\b|\b(?:(?:at|to) the (?:head|top|foot|end) of|(?:everything|nothing|rest|command|commands|part) (?:on|of|in)) this (?:page|document|file)\b/,
      /\bthe commands? by (?:its|their) name\b|\bwrites? the commands?\b|\bas it prints them\b|\bas it is typed after\b|\bare written here\b/,
      /\bit speaks to (?:them|you)\b|\b(?:was|were|is|are) written for (?:the people|people|the designers|those|readers)\b|\bis the page to read\b/,
    ),
  },
  {
    kind: 'the writers of the page',
    instead: 'say the state as a fact, such as "Not tried on a Mac."',
    shape: anyOf(
      /\b[Nn]obody (?:of this project )?has (?:tried|run|seen)\b|\bwas run by nobody\b|\bon no page\b|\b[Nn]o page says\b|\bwritten from [^.]{0,40}documentation\b/,
      /\bthe machine this (?:page )?was written on\b|\bwhere (?:it was measured|they were last run)\b|\bthe (?:design's )?readers (?:found|made)\b/,
      /\bwas seen (?:to|in|for)\b|\b(?:This road|A release) was tried\b|\bhas been run for whole\b/,
    ),
  },
  {
    kind: 'how a thing came to be, and the builders',
    instead: 'say what it does today',
    shape: anyOf(
      new RegExp(String.raw`\b(?:read|written|tried|measured|stood at [0-9:]+) on [0-9]{1,2} (?:${MONTHS})\b|\((?:[0-9]{1,2} and )?[0-9]{1,2} (?:${MONTHS}) 20[0-9]{2}\)|\byour (?:report|module)\b`),
      /\b(?:build|first) wave\b|\b(?:its|a) seat (?:takes|hands)\b|\bbefore there was\b|\bThe need: |\bas it always (?:did|was)\b|\bas before\b/,
    ),
  },
  {
    kind: 'a promise or a denial',
    instead: 'say what is there',
    shape: /\bnot (?:written|built) yet\b|\bfor a later version\b|\bWhat comes next\b|\b[Nn]ot there yet\b|\bWhat is not there\b|\bfor now\b/g,
  },
]

/**
 * A page as a form reads it, so that a phrase is found over a line break and through its marks: `*` and the
 * backtick are taken out, and each run of blanks and line breaks is one blank. Each stretch that is kept says
 * where it begins in the folded text and where it stood in the page.
 */
function folded(page) {
  const stretches = []
  let text = ''
  let from = 0
  const keep = (to) => {
    if (to === from) return
    stretches.push({ folded: text.length, page: from })
    text += page.slice(from, to)
  }
  for (const run of page.matchAll(/[\s*`]+/g)) {
    keep(run.index)
    if (/\s/.test(run[0])) text += ' '
    from = run.index + run[0].length
  }
  keep(page.length)
  return { text, stretches }
}

/** Where in the page each place of its folded text stood, for places in rising order: the stretches are walked once. */
function stoodIn(stretches, places) {
  let nth = 0
  return places.map((place) => {
    while (nth + 1 < stretches.length && stretches[nth + 1].folded <= place) nth += 1
    return stretches[nth].page + place - stretches[nth].folded
  })
}

/**
 * Whether a hit of a folded page lies inside a place where that page says these letters. They are looked for
 * only where they can hold the hit: a page of many hits costs each of them a row's length, not the page's.
 */
function saidWithin(text, letters, { index, end }) {
  return text.slice(Math.max(0, end - letters.length), index + letters.length).includes(letters)
}

/**
 * What a page holds of some kinds of sentence, the four where none are named: each sentence that no row excuses,
 * in the order it is read, and the rows that excused one. A row excuses a hit of its kind that lies inside its
 * letters.
 */
function sentencesLeft(page, rows, kinds = SENTENCES) {
  const { text, stretches } = folded(page)
  const left = []
  const excusing = new Set()
  for (const { kind, instead, shape } of kinds) {
    for (const match of text.matchAll(shape)) {
      const hit = { kind, instead, index: match.index, end: match.index + match[0].length }
      const row = rows.find((one) => one.kind === kind && saidWithin(text, one.letters, hit))
      if (row) excusing.add(row)
      else left.push(hit)
    }
  }
  left.sort((one, other) => one.index - other.index)
  const lines = linesOf(page, stoodIn(stretches, left.map((hit) => hit.index)))
  return { sentences: left.map(({ kind, instead }, nth) => ({ kind, line: lines[nth], instead })), excusing }
}

/** Every sentence of the four kinds in a page, in the order it is read. */
export function sentencesOfAKind(page) {
  return sentencesLeft(page, []).sentences
}

const [OF_ITSELF, OF_ITS_WRITERS, OF_HOW_IT_CAME_TO_BE, OF_WHAT_IS_TO_COME] = SENTENCES.map(({ kind }) => kind)
/** What the guard calls a path of `NOT_PUBLISHED` where a file imports or opens it, or a page names or links it. */
const OF_WHAT_IS_NOT_PUBLISHED = 'a file or a folder that is not published'

/**
 * The sentences that stay. Of the four kinds: a sentence of the app that a page quotes to the letter, and a
 * sentence whose "page" or "file" is not the page that says it. And the one sentence that names what is not
 * published. A row names the page, the kind, and the letters as the folded page has them (see `folded`); it
 * excuses each sentence of its kind inside those letters. A row that excuses nothing fails the guard.
 */
export const ALLOWED_SENTENCES = [
  // What the server answers about its own file of agents (server/agent/harnesses.ts).
  { page: 'docs/agent.md', kind: OF_ITSELF, letters: 'Take the variable out of this file, and move what this file says to' },
  { page: 'docs/agent.md', kind: OF_ITSELF, letters: 'take the recipe out too, or move what this file says to' },
  // What the server answers about an agent program that has not been tried (server/agent/harnesses.ts).
  { page: 'docs/agent.md', kind: OF_ITS_WRITERS, letters: ' may answer without seeing a picture: nobody has tried it, and the chat cannot show whether it looked.' },
  { page: 'docs/agent.md', kind: OF_ITS_WRITERS, letters: 'This was written from its documentation: nobody has tried it with a whole turn yet.' },
  // What opening a saved run answers (src/factory/traces/words.ts).
  { page: 'docs/traces.md', kind: OF_WHAT_IS_TO_COME, letters: 'Opening one again is not built yet.' },
  { page: 'docs/traces.md', kind: OF_WHAT_IS_TO_COME, letters: 'Opening one again is not built yet: play its scenario instead.' },
  // What laying a loop's logic answers where its laps were set by hand (src/factory/build/loopRound.ts).
  { page: 'docs/api.md', kind: OF_HOW_IT_CAME_TO_BE, letters: 'a run takes the connector as before, within that limit' },
  // The page here is the app's own, in the browser.
  { page: 'docs/ARCHITECTURE.md', kind: OF_ITSELF, letters: 'Next to nothing on this page can be selected' },
  // The file here is a source file, which the sentence before it names.
  { page: 'docs/ARCHITECTURE.md', kind: OF_ITSELF, letters: 'this file tells it when the mode takes the panel' },
  // What a comment in the code cites: the folder of the design papers, named for the people who read such a comment.
  { page: 'CONTRIBUTING.md', kind: OF_WHAT_IS_NOT_PUBLISHED, letters: 'Comments in the code name sections of design papers under docs/design/.' },
]

/**
 * Holds the pages of one walk to the four kinds and to what is not published. `read` gives a line for each
 * sentence of a kind in a page and for each line of it that names or links what is not published; `rest` gives
 * a line for each allowed row that excused nothing.
 */
function pagesHeldTo({ allowed }) {
  const idle = new Set(allowed)
  return {
    read(path, page) {
      const barred = barredIn(path)
      const { sentences, excusing } = sentencesLeft(page, allowed.filter((row) => row.page === path), barred.held)
      for (const row of excusing) idle.delete(row)
      return [...new Set([...sentences.map(({ kind, line, instead }) => `${path}:${line}  ${kind}: ${instead}`), ...linkedNotPublished(path, page, barred.leadsTo)])]
    },
    rest: () => [...idle].map(({ page, letters }) => `${page}  an allowed sentence that excuses nothing, "${letters}": take its row out of \`ALLOWED_SENTENCES\` in scripts/public-guard.mjs`),
  }
}

// A page may list its parts at its head, so that a reader sees all of them before the first. A row of such a
// list is a list item that stands before the page's first heading of two hashes and begins with a link to a
// place on the page itself. A link inside a sentence, an item that begins with other words and an item that
// links another page are no rows, and a page with no row has no such list.
const ROW_OF_PARTS = /^\s*(?:[-*+]|[0-9]{1,9}[.)]) +\[[^\]]*\]\(#([^)\s]+)\)/
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/
// No heading is as long as this. A longer line is read as none: a heading's shape and its place are searched
// in the square of a line's length, and a line of megabytes would take minutes.
const LONGEST_HEADING = 1000
// A block of code opens with three or more backticks or tildes, and closes with a line of at least as many.
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/
const OF_THE_PARTS = 'the list of parts at the head of the page'

/** The lines of a page that stand outside a block of code, each with its number. */
function proseOf(page) {
  const prose = []
  let fence = null
  page.split(/\r?\n/).forEach((text, nth) => {
    const [, marks, after] = FENCE.exec(text) ?? []
    if (fence === null && !marks) prose.push({ text, line: nth + 1 })
    else if (fence === null) fence = marks
    else if (marks?.startsWith(fence) && after.trim() === '') fence = null
  })
  return prose
}

/**
 * The place that a heading's words make on its page, as GitHub names it: the words in small letters, without
 * their marks, a hyphen for each blank. `anchorOf` of scripts/name-guard.mjs makes it the same way, and that
 * file reads this one: so the making stands here a second time, and a row of the test holds the two equal.
 */
const placeOf = (words) =>
  words
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\p{Pc} -]/gu, '')
    .replace(/ /g, '-')

/**
 * The headings of a page, each with its place, and the rows of its list of parts, each with the place it links
 * and its line. A second heading of the same words takes its number after its place, as GitHub gives it one.
 */
function headingsAndRows(page) {
  const headings = []
  const rows = []
  const met = new Map()
  let atHead = true
  for (const { text, line } of proseOf(page)) {
    const [, hashes, words] = (text.length <= LONGEST_HEADING && HEADING.exec(text)) || []
    if (hashes) {
      const place = placeOf(words)
      const before = met.get(place) ?? 0
      met.set(place, before + 1)
      headings.push({ level: hashes.length, words, place: before === 0 ? place : `${place}-${before}` })
      if (hashes.length === 2) atHead = false
    } else if (atHead) {
      const place = ROW_OF_PARTS.exec(text)?.[1]
      if (place) rows.push({ place, line })
    }
  }
  return { headings, rows }
}

/**
 * One line for each fault of the list of parts at the head of a page, and none for a page with no such list: a
 * row that links no heading of the page, that names a part a second time, or that names a part after one that
 * the page has behind it; then each part that no row names. Only a heading of two hashes is a part: a row that
 * links a deeper heading is let be.
 */
function listFaults(path, page) {
  const { headings, rows } = headingsAndRows(page)
  if (rows.length === 0) return []
  const byPlace = new Map(headings.map((heading) => [heading.place, heading]))
  // Each part with its number in the page's order.
  const nth = new Map(headings.filter(({ level }) => level === 2).map((part, order) => [part, order]))
  const named = new Set()
  const faults = []
  let above
  for (const { place, line } of rows) {
    const part = byPlace.get(place)
    const fault = (words) => faults.push(`${path}:${line}  ${OF_THE_PARTS} ${words}`)
    if (!part) fault(`links "#${place}", and the page has no such heading: link a heading as the page words it, or take the row out`)
    else if (named.has(part)) fault(`names the part "${part.words}" a second time: take this row out`)
    else if (nth.has(part)) {
      if (above && nth.get(part) < nth.get(above)) fault(`names the part "${part.words}" after "${above.words}", which the page has the other way round: put the rows in the page's order`)
      named.add(part)
      above = part
    }
  }
  const leftOut = [...nth.keys()].filter((part) => !named.has(part))
  return [...faults, ...leftOut.map(({ words }) => `${path}  ${OF_THE_PARTS} leaves out the part "${words}": add its row, in the page's order`)]
}

const DOCS = 'docs/'
const INDEX = `${DOCS}README.md`

/**
 * The files that a page sends its reader to: each `](target)` and each `src="target"` or `href="target"` that is
 * no address and no place on the page itself, from the page's folder, without its `#place`.
 */
export const linkedFiles = (page, text) =>
  [...text.matchAll(/\]\(([^)\s]{1,400})\)|(?:src|href)="([^"\s]{1,400})"/g)]
    .map(([, link, source]) => (link ?? source).split('#')[0])
    .filter((target) => target !== '' && !/^[a-z][a-z0-9+.-]*:/i.test(target))
    .map((target) => posix.join(posix.dirname(page), target).replace(/\/+$/, ''))

/**
 * Holds the index of `docs/` to the pages of one walk: `read` takes each page, and `rest` gives a line for each
 * page under `docs/` that the index does not link. A walk that reads no index asks for no row.
 */
function indexHeld() {
  const under = []
  let linked = null
  return {
    read(path, page) {
      if (path === INDEX) linked = new Set(linkedFiles(path, page))
      else if (path.startsWith(DOCS)) under.push(path)
    },
    rest: () => (linked ? under.filter((path) => !linked.has(path)).map((path) => `${path}  a page of ${DOCS} that ${INDEX} does not link: add its row there, in the table of the people it is for`) : []),
  }
}

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/**
 * The history of the working repository: two notes of its builders, and the folder of its design papers. Not
 * published, and not read: where a checkout tracks any of it, the guard says so.
 */
export const HISTORY = ['HANDOVER.md', 'CHANGELOG.md', 'docs/design/']

/**
 * Packs that are published in a repository of their own, with the tests that hold them: not published with this
 * repository, and read here as every other file.
 */
export const PUBLISHED_ELSEWHERE = ['examples/extra-shapes/', 'src/extend/packs/extraShapes.test.ts', 'src/extend/packs/extraShapesReadme.test.ts', 'cli/commands/extraShapes.test.ts', 'e2e/extra-shapes.spec.ts']

/**
 * What the working repository holds and does not publish: the history, then what is published elsewhere. An
 * entry that ends in "/" is a folder, and stands for every file under it.
 */
export const NOT_PUBLISHED = [...HISTORY, ...PUBLISHED_ELSEWHERE]

/** Whether an entry of a list holds a path: a file by its whole path, a folder by every path under it. */
const holds = (entry, path) => (entry.endsWith('/') ? path.startsWith(entry) : path === entry)

/** Whether a list names a path, or a folder above it. */
const among = (entries) => (path) => entries.some((entry) => holds(entry, path))

/** Whether a path is not published. */
export const isNotPublished = among(NOT_PUBLISHED)

/** Whether a path is history: not published, and not read. */
export const isHistory = among(HISTORY)

// A published checkout holds no file of the list. There a file that imports or opens one breaks, and a page
// that names or links one sends its reader to nothing. The guard knows the shapes of these four and no meaning:
// a path put together from parts passes it, and so does a paper named in other words. A comment that cites a
// section of a paper passes too: a citation has none of the shapes.

/** Whether a path is one of a list, lies under a folder of it, or is that folder. */
const leadsTo = (entries) => (path) => among(entries)(path) || among(entries)(`${path}/`)
const leadsToNotPublished = leadsTo(NOT_PUBLISHED)

/**
 * Whether a path that a file quotes is not published: without its `?…` and its `#…`, read from the file's own
 * folder, and, where it begins with no dot, from the top of the checkout as well.
 */
function quotesNotPublished(file, quoted) {
  const path = quoted.split(/[?#]/)[0]
  return leadsToNotPublished(posix.join(posix.dirname(file), path)) || (!path.startsWith('.') && leadsToNotPublished(posix.normalize(path).replace(/^\/+/, '')))
}

const QUOTED = /(['"`])([^'"`\n]{1,400})\1/g
// An import: `import … from '…'` and `export … from '…'` on one line, the line `} from '…'` that closes a list
// of names, `import '…'`, and `import('…')` and `require('…')` wherever they stand.
const IMPORTED = new RegExp(/(?:^[ \t]*(?:(?:import|export)\b[^'"`\n]{0,400}?\bfrom|\}[ \t]*from|import)|\b(?:import|require)[ \t]*\()[ \t]*/.source + QUOTED.source, 'gm')
// A reader of files, with what follows its bracket on its line: the first 400 letters, which are read for quoted paths.
const READER = /\b(?:readFileSync|readFile|createReadStream|readdirSync|readdir|existsSync|statSync|lstatSync|openSync|accessSync|fetch|new URL)[ \t]*\((?=([^\n]{0,400}))/g
/** An entry's letters as a shape holds them: each mark of a shape's own writing is taken for the letter it is. */
const lettersOf = (entry) => entry.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** The last name of each entry of the list: a text that holds none of them quotes no path of the list. */
const LAST_NAMES = NOT_PUBLISHED.map((entry) => posix.basename(entry))
/** A last name with a quote after it on its line, as a quoted path of the list has it: few files hold one, where many cite a paper in a comment. */
const MAY_QUOTE = new RegExp(`(?:${LAST_NAMES.map(lettersOf).join('|')})[^'"\`\\n]{0,400}['"\`]`)

const LEAVE_IT_OUT = 'leave it out, or use one that is published'
const notPublishedAt = (path, line) => `${path}:${line}  ${OF_WHAT_IS_NOT_PUBLISHED}: ${LEAVE_IT_OUT}`

/** One line for each line of a file that is no page on which code imports or opens what is not published. */
function importedOrOpened(path, text) {
  if (!LAST_NAMES.some((name) => text.includes(name)) || !MAY_QUOTE.test(text)) return []
  const places = []
  for (const { 2: quoted, index } of text.matchAll(IMPORTED)) if (quotesNotPublished(path, quoted)) places.push(index)
  for (const { 1: after, index } of text.matchAll(READER)) {
    if ([...after.matchAll(QUOTED)].some(([, , quoted]) => quotesNotPublished(path, quoted))) places.push(index)
  }
  places.sort((one, other) => one - other)
  return [...new Set(linesOf(text, places))].map((line) => notPublishedAt(path, line))
}

/** Where a path begins: not after a letter, a digit, `_`, `-`, `.` or a folder's name and its slash. */
const PATH_BEGINS = '(?<![\\w.-])(?<![\\w-]/)'
/** Where a name ends: not before more letters of a name. */
const NAME_ENDS = '(?!\\.?[\\w-])'
/** An entry without the slash that says it is a folder. */
const stemOf = (entry) => (entry.endsWith('/') ? entry.slice(0, -1) : entry)
/** The shape of an entry where a path begins: a file by its whole name, a folder with or without its last slash, its letters written by `written`. */
const entryShape = (entry, written = lettersOf) => `${written(stemOf(entry))}${entry.endsWith('/') ? '' : '(?!/)'}`

/**
 * A page names what is not published by the letters of an entry where a path begins: a file by its whole name,
 * a folder with or without its last slash; not after a letter, a digit, `_`, `-`, `.` or a folder's name and its
 * slash, and not before more letters of a name. So `docs/changelog.md` and `docs/design.md` name nothing of it.
 */
const namedOf = (entries) => ({
  kind: OF_WHAT_IS_NOT_PUBLISHED,
  instead: LEAVE_IT_OUT,
  shape: new RegExp(`${PATH_BEGINS}(?:${entries.map((entry) => entryShape(entry)).join('|')})${NAME_ENDS}`, 'g'),
})

// A test of a published checkout runs where no file of the list is: one that reads such a file passes in the
// working repository and fails there. So the code of a test names no entry of the list, whole or in parts that
// a reader joins, unless `TESTS_THAT_MAY_NAME` has the test with its reason. A comment and the title of a case
// open nothing, and pass.

/**
 * The tests that name what is not published, each with its reason: the test asks first whether the path is
 * there, or holds the name as a word of a rule and opens nothing. A row that excuses nothing fails the guard.
 */
export const TESTS_THAT_MAY_NAME = [
  { test: 'cli/host/installed.test.ts', why: 'makes a folder of that name in a repository of its own making' },
  { test: 'server/packShapesHanded.test.ts', why: 'asks whether each folder of examples is there before it copies it' },
  { test: 'src/nameGuard.test.ts', why: 'hands made paths to the rules of names, and makes a checkout of its own that holds such files' },
  { test: 'src/nameWrite.test.ts', why: 'holds the sentence that names the history, and makes a checkout of its own that holds such files' },
  { test: 'src/publicGuard.test.ts', why: 'pins the lists, and makes checkouts of its own that hold such files' },
]

const CODE_FOLDERS = ['src/', 'server/', 'cli/', 'mcp/', 'e2e/', 'scripts/']
/** Whether a path is a published test: a file of the folders of code whose name says `test` or `spec` before its ending. */
export const isPublishedTest = (path) => CODE_FOLDERS.some((folder) => path.startsWith(folder)) && /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path) && !isNotPublished(path)

const blank = (letters) => letters.replace(/[^\n]/g, ' ')
// A comment, or a quoted text: a quote ends with its line, a template where its mark closes it.
const COMMENT_OR_QUOTED = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\[\s\S])*`/g
// The title of a case or of a group: the first quoted text of `describe`, `it` or `test`, also after `.each(…)` and its like, and after a table that closes with `])`.
const TITLE = /(?:\b(?:describe|it|test)(?:\.\w+)*(?:\([^()\n]*\))?|\]\))\(\s*(?:'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\[\s\S])*`)/g
/** The code of a test with its comments and its titles made blank, letter for letter: every line keeps its number. */
const codeAlone = (text) => text.replace(COMMENT_OR_QUOTED, (found) => (found.startsWith('/') ? blank(found) : found)).replace(TITLE, blank)

const QUOTE = '[\'"`]'
/** Where two parts of a path meet: at a slash, or where a quoted part ends and the next begins after a comma or a plus. */
const JOINT = `(?:/|/?${QUOTE}\\s*[,+]\\s*${QUOTE}/?)`
/** A path's letters, each slash a joint. */
const inParts = (path) => path.split('/').map(lettersOf).join(JOINT)
/** After the first parts of a path, a name that stands for the rest: `${name}` in a template, or a name after a plus or a comma. */
const A_NAME_FOLLOWS = `(?:/\\$\\{|/?${QUOTE}\\s*[,+]\\s*[A-Za-z_$])`

/** How a test may name each entry: `whole`, the entry with its parts joined; `cut`, each way to write its first parts before a name, with its other parts as a quoted text begins with them. */
const NAMED_BY_A_TEST = NOT_PUBLISHED.map((entry) => {
  const parts = stemOf(entry).split('/')
  /** The entry from one of its parts on, a folder with its last slash. */
  const from = (nth) => entry.split('/').slice(nth).join('/')
  return {
    entry,
    parts,
    whole: new RegExp(`${PATH_BEGINS}${entryShape(entry, inParts)}${NAME_ENDS}`, 'g'),
    cut: parts.slice(1).map((_, nth) => ({
      first: new RegExp(`${PATH_BEGINS}${inParts(parts.slice(0, nth + 1).join('/'))}${A_NAME_FOLLOWS}`, 'g'),
      rest: new RegExp(`${QUOTE}/?${entryShape(from(nth + 1), inParts)}${NAME_ENDS}`),
    })),
  }
})

/** Each place where the code of a test names an entry of the list, by its line and the entry, in the order of the lines. */
export function namedByATest(text) {
  const named = NAMED_BY_A_TEST.filter(({ parts }) => parts.every((part) => text.includes(part)))
  if (named.length === 0) return []
  const code = codeAlone(text)
  const places = named.flatMap(({ entry, whole, cut }) => {
    const firsts = cut.flatMap(({ first, rest }) => (rest.test(code) ? [...code.matchAll(first)] : []))
    return [...code.matchAll(whole), ...firsts].map(({ index }) => ({ index, entry }))
  })
  places.sort((one, other) => one.index - other.index)
  const lines = linesOf(code, places.map(({ index }) => index))
  return places.map(({ entry }, nth) => ({ line: lines[nth], entry }))
}

const A_ROW_OF_ITS_OWN = 'a test that asks first whether the path is there, or holds its name as a word of a rule, has a row with its reason in `TESTS_THAT_MAY_NAME` of scripts/public-guard.mjs'
/** The file and the line that a refusal begins with, up to the blanks after them. */
const fileAndLine = (refusal) => refusal.slice(0, refusal.indexOf('  ') + 2)
/** One line for a line of a test, with every entry that it names. */
const namedByATestAt = (path, line, entries) =>
  `${path}:${line}  a test that names ${withAnd(entries)}, which ${entries.length === 1 ? 'is' : 'are'} not published: read a file that is published, or one that the test makes; ${A_ROW_OF_ITS_OWN}`

/**
 * Holds the published tests of a walk to a list of those that may name what is not published: `read` says one
 * line for each line of another test that names it, `rest` one for each row that excused nothing.
 */
function testsHeldTo(mayName) {
  const excused = new Set()
  return {
    read(path, text) {
      if (!isPublishedTest(path)) return []
      const named = namedByATest(text)
      if (named.length === 0) return []
      if (mayName.some(({ test }) => test === path)) {
        excused.add(path)
        return []
      }
      const entriesOn = (line) => [...new Set(named.filter((one) => one.line === line).map(({ entry }) => entry))]
      return [...new Set(named.map(({ line }) => line))].map((line) => namedByATestAt(path, line, entriesOn(line)))
    },
    rest: () => mayName.filter(({ test }) => !excused.has(test)).map(({ test }) => `${test}  a row of \`TESTS_THAT_MAY_NAME\` that excuses nothing: take it out of scripts/public-guard.mjs`),
  }
}
/** What a list bars to a page: `held`, the four kinds and a name of an entry, sentence by sentence; `leadsTo`, whether a link leads to an entry. */
const barredBy = (entries) => ({ held: [...SENTENCES, namedOf(entries)], leadsTo: leadsTo(entries) })
const NOTHING_NOT_PUBLISHED = barredBy(NOT_PUBLISHED)
const NO_HISTORY = barredBy(HISTORY)
/** What a page may not name or link: nothing that is not published; a page that is published elsewhere names and links its own files, and none of the history. */
const barredIn = (page) => (among(PUBLISHED_ELSEWHERE)(page) ? NO_HISTORY : NOTHING_NOT_PUBLISHED)

/** One line for each line of a page that links what is barred to it. A link's target stands on one line, so `linkedFiles` is handed the page line by line. */
const linkedNotPublished = (path, page, barred) => page.split(/\r?\n/).flatMap((text, nth) => (linkedFiles(path, text).some(barred) ? [notPublishedAt(path, nth + 1)] : []))

/** The files git tracks in a folder, or null where the folder holds no `.git`: a downloaded archive, not a checkout. */
export function trackedFiles(folder) {
  if (!existsSync(join(folder, '.git'))) return null
  let files = []
  try {
    const listed = execFileSync('git', ['ls-files', '-z'], { cwd: folder, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
    files = listed.split('\0').filter(Boolean)
  } catch {
    // Git that fails and git that lists nothing leave the same nothing to read: both are said below.
  }
  if (files.length === 0) throw new Error('This folder is a git checkout, but git names no tracked file in it, so nothing was read.')
  return files
}

/** A tracked file's bytes, or null for a file that is gone from the folder or is not text (a film, a font). */
export function textBytes(folder, path) {
  const file = join(folder, path)
  let bytes
  try {
    // A link is read as git keeps it, by the path it names: the file behind it may lie outside the checkout.
    bytes = lstatSync(file).isSymbolicLink() ? Buffer.from(readlinkSync(file)) : readFileSync(file)
  } catch {
    return null
  }
  return bytes.subarray(0, 8000).includes(0) ? null : bytes
}

/** What this repository is held to: its sentences that stay, and its tests that may name what is not published. */
const OWN_RULES = { allowed: ALLOWED_SENTENCES, mayName: TESTS_THAT_MAY_NAME }

/**
 * Reads every tracked text file of a checkout but those of `HISTORY`, and says which of those the checkout
 * tracks. Each page that it reads (a file whose name ends in `.md`) is held to the four kinds as well, by this
 * repository's allowed sentences where a caller gives no others, and to its own list of parts; the index of
 * `docs/` is held to the pages under it. No file that it reads imports or opens what is not published, and no
 * page names or links it: a page that is published elsewhere may name and link its own files. No published test
 * names it in its code, but those that the rules list. A folder that is
 * no git checkout is not walked, and the answer says why. A checkout in which git names no file throws: reading
 * nothing is no pass.
 */
export function walkTracked(folder = ROOT, rules = OWN_RULES) {
  const tracked = trackedFiles(folder)
  if (!tracked) return { skipped: 'This folder is not a git checkout, so there are no tracked files to read.' }
  const walked = { tracked, notPublished: tracked.filter(isHistory), read: [], bytes: 0, refusals: [] }
  const pages = pagesHeldTo(rules)
  const tests = testsHeldTo(rules.mayName ?? [])
  const index = indexHeld()
  for (const path of tracked) {
    const bytes = isHistory(path) ? null : textBytes(folder, path)
    if (!bytes) continue
    walked.read.push(path)
    walked.bytes += bytes.length
    const text = bytes.toString('utf8')
    for (const line of refusals(path, text)) walked.refusals.push(line)
    if (!path.endsWith('.md')) {
      const opened = importedOrOpened(path, text)
      // One line for a place: where a line imports or opens such a path, that is said and the name is not said again.
      const named = tests.read(path, text).filter((line) => !opened.some((other) => other.startsWith(fileAndLine(line))))
      for (const line of [...opened, ...named]) walked.refusals.push(line)
      continue
    }
    for (const line of [...pages.read(path, text), ...listFaults(path, text)]) walked.refusals.push(line)
    index.read(path, text)
  }
  for (const line of [...pages.rest(), ...tests.rest(), ...index.rest()]) walked.refusals.push(line)
  return walked
}

const count = (number) => number.toLocaleString('en-US')

/** Names as a sentence lists them: "one", "one and two", "one, two and three". */
export const withAnd = (names) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

/** How much a walk read, and what it left out: each entry of `HISTORY` that held a file, a folder by its own name. */
export function whatWasRead({ tracked, notPublished, read, bytes }) {
  const named = HISTORY.filter((entry) => notPublished.some((path) => holds(entry, path)))
  const leftOut = named.length === 0 ? '' : `, and ${withAnd(named)}, which ${named.length === 1 ? 'is' : 'are'} not published`
  return `Read ${count(read.length)} of ${count(tracked.length)} tracked files (${count(bytes)} bytes). Not read: files that are not text${leftOut}.`
}

/** The lines that a diff adds, each with its file and its number there. It reads what `git diff --unified=0` prints. */
export function addedLines(diff) {
  const added = []
  let path = ''
  let line = 0
  let left = 0 // The rows that the hunk in hand still has to come: those it adds and those it takes away.
  for (const row of diff.split('\n')) {
    if (left === 0) {
      // Between two hunks a row is a header. Inside one the rows are counted, so a line that looks like a header is read as a line.
      const file = /^\+\+\+ "?b\/(.*?)"?$/.exec(row)
      const hunk = /^@@ -[0-9]+(?:,([0-9]+))? \+([0-9]+)(?:,([0-9]+))? @@/.exec(row)
      if (file) path = file[1]
      if (hunk) {
        line = Number(hunk[2])
        left = Number(hunk[1] ?? 1) + Number(hunk[3] ?? 1)
      }
    } else if (row.startsWith('+')) {
      added.push({ path, line, text: row.slice(1) })
      line += 1
      left -= 1
    } else if (row.startsWith('-')) {
      left -= 1
    }
  }
  return added
}

/**
 * Reads the lines that the commits from `base` to HEAD add, by git's own diff of two trees (HEAD's, and that of
 * the commit where the two part), but for the files of `HISTORY`. `base` is taken only as a commit's
 * hexadecimal digits. It throws where `base` is no such text, and where git cannot show the diff.
 */
export function walkAdded(base, folder = ROOT) {
  if (!/^[0-9a-f]{7,40}$/i.test(base)) throw new Error('`--added` takes the commit to read from by seven to forty of its hexadecimal digits.')
  const command = ['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--find-renames', '--unified=0', '--src-prefix=a/', '--dst-prefix=b/', `${base}...HEAD`, '--', '.']
  let diff
  try {
    diff = execFileSync('git', [...command, ...HISTORY.map((path) => `:(exclude)${path}`)], { cwd: folder, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    throw new Error(`Git could not show what the commits from ${base} to HEAD add.`)
  }
  const added = addedLines(diff)
  const refused = added.flatMap(({ path, line, text }) => [...privateLooking(text), ...buildersNotes(text)].map(({ kind, instead }) => `${path}:${line}  ${kind}: ${instead}`))
  return { files: new Set(added.map(({ path }) => path)).size, lines: added.length, refusals: refused }
}

/** `--added <base>`: ends 0 with a count where the added lines hold nothing, and 1 with the places and their kinds. */
function mainAdded(base) {
  const { files, lines, refusals: found } = walkAdded(base)
  const read = `the ${count(lines)} ${lines === 1 ? 'line' : 'lines'} that the commits from ${base} to HEAD add to ${count(files)} ${files === 1 ? 'file' : 'files'}`
  if (found.length === 0) {
    console.log(`public-guard: nothing that looks private, and no note of the builders, in ${read}.`)
    return 0
  }
  console.error(`public-guard: ${count(found.length)} ${found.length === 1 ? 'place' : 'places'} in ${read}. A public repository names no real person, account or key, and holds no note that only its builders can read.`)
  for (const line of found) console.error(`  ${line}`)
  return 1
}

function main([mode, base]) {
  if (mode === '--added') return mainAdded(base)
  const walked = walkTracked()
  if ('skipped' in walked) {
    console.log(`public-guard: skipped. ${walked.skipped}`)
    return 0
  }
  const found = walked.refusals.length
  if (found === 0) {
    console.log(`public-guard: nothing that looks private, and in the pages no phrase of a page that speaks of itself, of its writers, of how a thing came to be or of what is to come. ${whatWasRead(walked)}`)
    return 0
  }
  console.error(`public-guard: ${found} ${found === 1 ? 'place' : 'places'} to put right. A public repository names no real person, account or key, and its pages do not speak of themselves, of their writers, of how a thing came to be or of what is to come.`)
  for (const line of walked.refusals) console.error(`  ${line}`)
  console.error(`public-guard: ${whatWasRead(walked)}`)
  return 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (error) {
    console.error(`public-guard: ${error.message}`)
    process.exitCode = 1
  }
}
