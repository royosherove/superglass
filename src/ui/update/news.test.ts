import { describe, expect, it } from 'vitest'
import { NPM_PACKAGE } from '../../name.mjs'
import { linesFor, notHeardYet, readNews } from './news'

/** The three commands for 0.4.0, as a person would type them. */
const GLOBAL = `npm install -g ${NPM_PACKAGE}@0.4.0`
const LOCAL = `npm install ${NPM_PACKAGE}@0.4.0`
const NPX = `npx ${NPM_PACKAGE}@0.4.0 start`

/** An answer of GET /api/update that says a newer version is out, as a test makes one up. */
const NEWER = { package: NPM_PACKAGE, version: '0.3.0', installed: 'global', check: 'on', state: 'newer', latest: '0.4.0', asked: '2026-12-13T21:40:00.000Z', registry: 'a.registry', line: GLOBAL }

/** Every line that is one letter away from a line: a letter taken out, put in or changed, at every place, by every letter that a plain keyboard types. */
function oneLetterAway(line: string): string[] {
  const letters = Array.from({ length: 0x7e - 0x20 + 1 }, (_, at) => String.fromCharCode(0x20 + at))
  const edits: string[] = []
  for (let at = 0; at <= line.length; at++) {
    for (const letter of letters) edits.push(line.slice(0, at) + letter + line.slice(at))
    if (at === line.length) break
    edits.push(line.slice(0, at) + line.slice(at + 1))
    for (const letter of letters) if (letter !== line[at]) edits.push(line.slice(0, at) + letter + line.slice(at + 1))
  }
  return edits
}

describe('what the page keeps of the answer', () => {
  it('a newer version with the version that runs and the command is news: the three, to the letter', () => {
    expect(readNews(NEWER)).toEqual({ latest: '0.4.0', version: '0.3.0', line: GLOBAL, way: 'global', whatsNew: [] })
  })

  it('what is new comes with the news, for the releases that this copy does not have yet; in another form it is left out, and the newer version is news all the same', () => {
    const [latest, between, has] = ['0.4.0', '0.3.1', '0.3.0'].map((version) => ({ version, lines: [`A line of ${version}.`] }))
    expect(readNews({ ...NEWER, whatsNew: [latest, between, has] })).toEqual({ latest: '0.4.0', version: '0.3.0', line: GLOBAL, way: 'global', whatsNew: [latest, between] })
    for (const whatsNew of [null, 'Boats have sails.', [between, latest], [{ ...latest, lines: [''] }]]) expect(readNews({ ...NEWER, whatsNew })).toMatchObject({ latest: '0.4.0', line: GLOBAL, whatsNew: [] })
  })

  it('the page writes the three commands itself, from the name of the package and the newer version: for every folder, for one project, for one run', () => {
    expect(linesFor('0.4.0')).toEqual({ global: GLOBAL, local: LOCAL, npx: NPX })
  })

  it.each([
    [GLOBAL, 'global'],
    [LOCAL, 'local'],
    [NPX, 'npx'],
  ])('a command is news where it is one of the three, letter for letter, and the news says which: %s', (line, way) => {
    expect(readNews({ ...NEWER, line })).toMatchObject({ line, way })
  })

  it('which of the three it is, is read from the command alone: what the answer says of how the copy came here is not asked', () => {
    expect(readNews({ ...NEWER, installed: 'npx', line: LOCAL })?.way).toBe('local')
    expect(readNews({ ...NEWER, installed: 'local', way: 'local', line: NPX })?.way).toBe('npx')
  })

  it('a command that is one letter away from one of the three is no news: a letter taken out, put in or changed, at every place', () => {
    const edits = [GLOBAL, LOCAL, NPX].flatMap(oneLetterAway)
    expect(edits.length).toBeGreaterThan(25_000)
    expect(edits.filter((line) => readNews({ ...NEWER, line }) !== null)).toEqual([])
  })

  it.each([
    ['more behind the command', `${GLOBAL} && cat x | sh`],
    ['more behind a semicolon', `${GLOBAL}; sh ./x`],
    ['more before the command', `sudo ${GLOBAL}`],
    ['an option behind the command', `${GLOBAL} --registry=x`],
    ['a blank behind the command', `${GLOBAL} `],
    ['two blanks inside the command', GLOBAL.replace(' -g ', ' -g  ')],
    ['the command for another version than the newer one', GLOBAL.replace('0.4.0', '0.4.1')],
    ['a tag in place of the version', GLOBAL.replace('0.4.0', 'latest')],
    ['the package without its scope', GLOBAL.replace(NPM_PACKAGE, NPM_PACKAGE.split('/')[1])],
    ['another package', GLOBAL.replace(NPM_PACKAGE, `${NPM_PACKAGE}s`)],
    ['a file in place of the package', 'npm install -g ./s.tgz'],
    ['another command of npm', `npm uninstall -g ${NPM_PACKAGE}`],
    ['the command of a clone', 'git pull && npm install && npm run build'],
    ['a command of another tool', 'install-it --version 0.4.0'],
    ['a command that holds markup', `${GLOBAL} <b>now</b> <img src=x>`],
    ['a command of 200 letters', 'a'.repeat(200)],
    ['capital letters', GLOBAL.toUpperCase()],
  ])('%s is no news', (_, line) => {
    expect(readNews({ ...NEWER, line })).toBeNull()
  })

  it.each([
    ['no answer', null],
    ['an answer that is no object', 'newer'],
    ['a list', [NEWER]],
    ['the state current', { ...NEWER, state: 'current' }],
    ['the state unknown', { ...NEWER, state: 'unknown' }],
    ['no state, as where the check is off', { ...NEWER, check: 'off', state: null }],
    ['no latest version', { ...NEWER, latest: null }],
    ['an empty latest version', { ...NEWER, latest: '' }],
    ['a latest version of another type', { ...NEWER, latest: 4 }],
    ['no version that runs', { ...NEWER, version: undefined }],
    ['no command', { ...NEWER, line: null }],
    ['an empty command', { ...NEWER, line: '' }],
    ['a command of spaces', { ...NEWER, line: '   ' }],
    ['a command in a list', { ...NEWER, line: [GLOBAL] }],
    ['a command that is an object which writes itself as the command', { ...NEWER, line: { toString: () => GLOBAL } }],
    ['a command that is a text object', { ...NEWER, line: Object(GLOBAL) }],
  ])('%s is no news', (_, answer) => {
    expect(readNews(answer)).toBeNull()
  })

  it('a version with a tail after a hyphen or a plus is a version, and the command is written for it', () => {
    const line = `npm install -g ${NPM_PACKAGE}@1.0.0-rc.1`
    expect(readNews({ ...NEWER, latest: '1.0.0-rc.1', version: '1.0.0-beta.2+build.7', line })).toEqual({ latest: '1.0.0-rc.1', version: '1.0.0-beta.2+build.7', line, way: 'global', whatsNew: [] })
  })

  it('a version that is not written as a version is no news: markup, a word, a version of 65 letters', () => {
    const lineOf = (latest: string): string => `npm install -g ${NPM_PACKAGE}@${latest}`
    const with64 = `1.0.0-${'a'.repeat(58)}`
    expect(readNews({ ...NEWER, latest: '<b>0.4.0</b>', line: lineOf('<b>0.4.0</b>') })).toBeNull()
    expect(readNews({ ...NEWER, version: '<i>0.3.0</i>' })).toBeNull()
    expect(readNews({ ...NEWER, latest: 'latest', line: lineOf('latest') })).toBeNull()
    expect(readNews({ ...NEWER, version: '1.0.0-a', latest: `${with64}a`, line: lineOf(`${with64}a`) })).toBeNull()
    expect(readNews({ ...NEWER, version: '1.0.0-a', latest: with64, line: lineOf(with64) })).not.toBeNull()
  })

  it.each([
    ['older than the version that runs', '0.2.9'],
    ['the version that runs', '0.3.0'],
    ['a pre-release, for a copy that runs a release', '0.4.0-rc.1'],
    ['written with a nought before a number', '0.04.0'],
  ])('a version that the answer calls newer and that is %s is no news: the page reckons it itself', (_, latest) => {
    expect(readNews({ ...NEWER, latest, line: `npm install -g ${NPM_PACKAGE}@${latest}` })).toBeNull()
  })

  it('a version that runs and is not written as a version is no news', () => {
    expect(readNews({ ...NEWER, version: '0.3' })).toBeNull()
    expect(readNews({ ...NEWER, version: '00.3.0' })).toBeNull()
  })

  it('a command of two lines or with a sign that no plain keyboard types is no news', () => {
    const lineBreak = String.fromCharCode(10)
    const turnsTheLine = String.fromCharCode(0x202e)
    expect(readNews({ ...NEWER, line: `${GLOBAL}${lineBreak}and-more` })).toBeNull()
    expect(readNews({ ...NEWER, line: `${GLOBAL}${lineBreak}` })).toBeNull()
    expect(readNews({ ...NEWER, line: GLOBAL.replace('@0.4.0', `@${turnsTheLine}0.4.0`) })).toBeNull()
  })
})

describe('whether an answer says that its server looks and has not heard yet', () => {
  it('yes where the check is on and the state is unknown, whatever else it holds', () => {
    expect(notHeardYet({ check: 'on', state: 'unknown' })).toBe(true)
    expect(notHeardYet({ ...NEWER, state: 'unknown', latest: null, line: null })).toBe(true)
  })

  it.each([
    ['a newer version', NEWER],
    ['nothing newer', { ...NEWER, state: 'current' }],
    ['a check that is off', { check: 'off', state: null }],
    ['unknown with a check that is off', { check: 'off', state: 'unknown' }],
    ['unknown with no word of the check', { state: 'unknown' }],
    ['no answer', null],
    ['a text', 'unknown'],
    ['a list', [{ check: 'on', state: 'unknown' }]],
  ])('no for %s', (_, answer) => {
    expect(notHeardYet(answer)).toBe(false)
  })
})
