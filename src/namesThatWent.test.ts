import { readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from './testing/imports'
import { withoutComments } from './testing/quotedTexts'

/*
 * Play starts a run on every drawing, so no door asks whether a press would start none and no door says a
 * sentence for that case. The names of those questions and the ends of those sentences stay out of the sources:
 * one that comes back would bring a question whose answer is always no.
 *
 * The code that says what rests while nothing in a drawing says how work runs bears names that say so. No source
 * names it by a path of the names it bore before, in an import or in a comment. Another file of the same last
 * name in another folder is told apart by its folder.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** The sources that are no test: the app, the command line, the server, the tools and the browser cases. */
const SOURCES = ['src', 'cli', 'server', 'mcp', 'e2e'].flatMap(sourcesOf)

/** The questions, the wrappers of a door and the sentences that went: each a name that no other file bears. */
const NAMES = [
  'runHasNoPlace',
  'playStartsNoRun',
  'playStartsNoRunHere',
  'usePlayStartsNoRunHere',
  'useNotMeantToRun',
  'playFirstOrInStory',
  'sayOfPicture',
  'unlessFirstRunOfPicture',
  'takeRunOffAPicture',
  'ensureRunWhereItWasLeft',
  'PLAYS_NO_RUN_WHILE_QUIET',
  'PLAY_STARTS_NO_RUN',
  'A_PICTURE_PLAYS_IN_STORY',
  'STORIES_PLAY',
  'STORIES_PLAY_IN_STORY',
  'STORIES_PLAY_SAID',
  'SAID_OF_A_PICTURE',
]

/** The ends of the sentences that went, each joined from two parts. */
const ENDS = [
  ['not a', 'factory'],
  ['stories play', 'in'],
  ['Play starts', 'no run'],
  ['played or stepped', 'in Build'],
].map((parts) => parts.join(' '))

const WENT = new RegExp(`\\b(?:${NAMES.join('|')})\\b|${ENDS.join('|')}`)

/** A source as its code alone: the comments made blank. */
function codeOf(file: string): string {
  return withoutComments(file, readFileSync(`${ROOT}${file}`, 'utf8'))
}

/** Where the code that took a new name stood, from the root and without the ending of a file. */
const STOOD_AT = ['src/ui/factory/picture', 'src/factory/picture', 'src/model/notMeantToRun']

/** A path as a source writes it, in an import or in a comment: from its own folder or from the root. */
const PATH = /(?<![\w@/.-])(?:(?:\.\.?\/)+|src\/)[\w./-]+/g

/** The place that a written path names, from the root, without the ending of a file. */
function placeOf(file: string, written: string): string {
  const fromRoot = written.startsWith('src/') ? written : posix.join(posix.dirname(file), written)
  return posix.normalize(fromRoot).replace(/\.+$/, '').replace(/(?:\.(?:test|spec))?\.(?:tsx?|mjs|css)$/, '')
}

/** True where a source names, by its path, one of the places that stood before or a file inside one. */
function namesWhereItStood(file: string): boolean {
  const places = (readFileSync(`${ROOT}${file}`, 'utf8').match(PATH) ?? []).map((written) => placeOf(file, written))
  return places.some((place) => STOOD_AT.some((stood) => place === stood || place.startsWith(`${stood}/`)))
}

describe('the questions whose answer was always no, and the sentences that stood behind them', () => {
  it('are in no source: neither one of their names nor the end of one of their sentences', () => {
    expect(SOURCES.length).toBeGreaterThan(1000)
    expect(SOURCES.filter((file) => WENT.test(codeOf(file)))).toEqual([])
  })
})

describe('the code that says what rests while nothing in a drawing says how work runs', () => {
  it('is named by no source at a path that it left, in an import or in a comment', () => {
    expect(SOURCES.filter(namesWhereItStood)).toEqual([])
  })

  it('is told apart from a file of the same last name in another folder', () => {
    expect(placeOf('src/ui/factory/build/dock/BuildDock.tsx', '../../picture/words')).toBe('src/ui/factory/picture/words')
    expect(placeOf('src/hereMarker/place.ts', './picture.ts.')).toBe('src/hereMarker/picture')
    expect(placeOf('e2e/some.spec.ts', '../src/factory/picture.test.ts')).toBe('src/factory/picture')
    expect(placeOf('server/render.ts', 'src/model/saysWork.ts')).toBe('src/model/saysWork')
  })
})
