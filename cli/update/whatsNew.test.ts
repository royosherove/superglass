import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { MOST_LETTERS, MOST_LINES, MOST_RELEASES, newsBetween, readNewsPage, readWhatsNew, whatsNewField } from './whatsNew'
import type { ReleaseNews } from './whatsNew'

/** What is new in a release: the page that says it, the field of the package that carries it, and how the field is read. */

const PAGE = readFileSync(fileURLToPath(new URL('../../docs/whats-new.md', import.meta.url)), 'utf8')
const release = (version: string, ...lines: string[]): ReleaseNews => ({ version, lines: lines.length > 0 ? lines : [`A line of ${version}.`] })
const THREE = [release('0.6.0', 'Boats have sails.', 'Oars float.'), release('0.5.1'), release('0.5.0')]
const pageOf = (releases: ReleaseNews[]): string => ["# What's new", ...releases.flatMap(({ version, lines }) => ['', `## ${version}`, '', ...lines.map((line) => `- ${line}`)]), ''].join('\n')
/** A letter by its number. */
const letter = (code: number): string => String.fromCodePoint(code)

describe('the page docs/whats-new.md', () => {
  it('has the one form that is read, with lines for each release from 0.9.0 to 0.13.0', () => {
    const { releases, wrong } = readNewsPage(PAGE)
    expect(wrong).toEqual([])
    expect(releases.map(({ version }) => version)).toEqual(expect.arrayContaining(['0.13.0', '0.12.0', '0.11.0', '0.10.0', '0.9.0']))
    for (const { version, lines } of releases) {
      expect(lines.length, version).toBeGreaterThan(0)
      expect(lines.length, version).toBeLessThanOrEqual(MOST_LINES)
      for (const line of lines) expect(line.length, line).toBeLessThanOrEqual(MOST_LETTERS)
    }
  })

  it('has lines for the version in package.json: a new version is raised together with them', () => {
    const { version } = JSON.parse(readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8')) as { version: string }
    expect(whatsNewField(PAGE, version).says, `Write "## ${version}" at the top of docs/whats-new.md, with 1 to ${MOST_LINES} short lines under it.`).toEqual([])
  })

  it('gives a field that the reader of the answer takes whole, through JSON', () => {
    const { whatsNew } = whatsNewField(PAGE, '0.13.0')
    expect(whatsNew).toHaveLength(MOST_RELEASES)
    expect(readWhatsNew(JSON.parse(JSON.stringify(whatsNew)))).toEqual(whatsNew)
  })
})

describe('readNewsPage', () => {
  it('reads the releases in their order, each with its lines', () => {
    expect(readNewsPage(pageOf(THREE))).toEqual({ releases: THREE, wrong: [] })
  })

  it.each<[what: string, page: string, says: string]>([
    ['another title', pageOf(THREE).replace("What's new", 'News'), 'Line 1: the page begins with "# What\'s new".'],
    ['a heading that is no version', pageOf(THREE).replace('## 0.6.0', '## Next'), 'Line 3: a heading is "## " and a version.'],
    ['an older release above a newer one', pageOf([THREE[1], THREE[0]]), 'Line 7: the newest release stands first, and each stands once.'],
    ['a release twice', pageOf([THREE[1], THREE[1]]), 'Line 7: the newest release stands first, and each stands once.'],
    ['a line that goes on under itself', pageOf(THREE).replace('Oars float.', 'Oars\n  float.'), 'Line 7: under a heading stand lines that begin with "- ", each on one line of the page.'],
    ['a line above the first heading', "# What's new\n\n- Early.\n", 'Line 3: a line stands under the heading of its release.'],
    ['a line of a letter too many', pageOf([release('0.6.0', 'x'.repeat(MOST_LETTERS + 1))]), `Line 5: ${MOST_LETTERS + 1} letters, and a line has ${MOST_LETTERS} at the most.`],
    ['a line with a letter that is not seen', pageOf([release('0.6.0', `Oars${letter(0x200b)} float.`)]), 'Line 5: a letter that is not seen, or a blank at an end.'],
    ['a line with markup', pageOf([release('0.6.0', 'Oars **float**.')]), 'Line 5: a sign of markup. A line is shown as it is written.'],
    ['a release without a line', "# What's new\n\n## 0.6.0\n", `0.6.0 has 0 lines: a release has 1 to ${MOST_LINES}.`],
    ['a release with a line too many', pageOf([release('0.6.0', ...'abcdefg')]), `0.6.0 has 7 lines: a release has 1 to ${MOST_LINES}.`],
  ])('says where the page has another form: %s', (_what, page, says) => {
    expect(readNewsPage(page).wrong).toContain(says)
  })
})

describe('whatsNewField', () => {
  it('holds the release and those before it, five at the most, and says nothing', () => {
    const seven = [9, 8, 7, 6, 5, 4, 3].map((minor) => release(`0.${minor}.0`))
    expect(whatsNewField(pageOf(seven), '0.8.0')).toEqual({ whatsNew: seven.slice(1, 6), says: [] })
  })

  it('says that a release has no lines, and holds those of the releases before it', () => {
    expect(whatsNewField(pageOf(THREE), '0.7.0')).toEqual({ whatsNew: THREE, says: ['There is no heading for 0.7.0: nobody is told what is new in it.'] })
  })

  it('is empty where the page has another form, and says what', () => {
    expect(whatsNewField('Hello', '0.6.0')).toEqual({ whatsNew: [], says: ['Line 1: the page begins with "# What\'s new".'] })
  })
})

describe('readWhatsNew', () => {
  it('takes one release to five, each with one line to six of up to 160 letters, and drops a build part', () => {
    const most = [5, 4, 3, 2, 1].map((major) => release(`${major}.0.0`, ...Array.from({ length: MOST_LINES }, () => 'x'.repeat(MOST_LETTERS))))
    for (const said of [THREE, THREE.slice(0, 1), most]) expect(readWhatsNew(said)).toEqual(said)
    expect(readWhatsNew([release('1.0.0+build.5', 'One.')])).toEqual([release('1.0.0', 'One.')])
  })

  it('takes letters of any language, and signs that are markup elsewhere, as the text they are', () => {
    const lines = ['Größer, 更多, أكثر, עוד', '<b>bold</b> [a](https://example.com) & "so"', letter(0x1f389)]
    expect(readWhatsNew([release('1.0.0', ...lines)])).toEqual([release('1.0.0', ...lines)])
  })

  it('hands on two keys of a release and no other', () => {
    expect(readWhatsNew([{ ...release('1.0.0'), link: 'https://example.com', extra: { deep: true } }])).toEqual([release('1.0.0')])
  })

  it.each<[what: string, said: unknown]>([
    ['nothing', undefined],
    ['null', null],
    ['a text', 'Boats have sails.'],
    ['an object', { 0: release('1.0.0'), length: 1 }],
    ['no release', []],
    ['six releases', [6, 5, 4, 3, 2, 1].map((major) => release(`${major}.0.0`))],
    ['a release that is a text', ['1.0.0']],
    ['a release that is a list', [['1.0.0', ['One.']]]],
    ['a release that is null', [null]],
    ['a release without a version', [{ lines: ['One.'] }]],
    ['a release without lines', [{ version: '1.0.0' }]],
    ['a version of another form', [release('v1.0.0', 'One.')]],
    ['a version that is a number', [{ version: 1, lines: ['One.'] }]],
    ['an older release above a newer one', [release('1.0.0'), release('2.0.0')]],
    ['a release twice', [release('1.0.0'), release('1.0.0+again')]],
    ['lines that are a text', [{ version: '1.0.0', lines: 'One.' }]],
    ['an empty list of lines', [{ version: '1.0.0', lines: [] }]],
    ['seven lines', [release('1.0.0', ...'abcdefg')]],
    ['a line that is a number', [{ version: '1.0.0', lines: ['One.', 2] }]],
    ['a line of 161 letters', [release('1.0.0', 'x'.repeat(161))]],
    ['an empty line', [release('1.0.0', '')]],
    ['a blank at an end', [release('1.0.0', 'One. ')]],
  ])('takes nothing of a field of another form: %s', (_what, said) => {
    expect(readWhatsNew(said)).toEqual([])
    // One release of another form behind a good one: the good one is not taken either.
    if (Array.isArray(said) && said.length > 0) expect(readWhatsNew([release('9.0.0'), ...(said as unknown[])])).toEqual([])
  })

  it.each([
    ...[0x00, 0x07, 0x09, 0x0a, 0x0d, 0x1b, 0x7f, 0x85, 0x9b, 0xa0, 0xad, 0x034f, 0x061c, 0x115f, 0x200b, 0x200d, 0x200e, 0x200f, 0x2003, 0x2028, 0x2029, 0x202a, 0x202e, 0x2060, 0x2066, 0x2069, 0x2800, 0x0378, 0x3000, 0x3164, 0xfe0f, 0xfeff, 0xe000, 0xfffe, 0xe0041],
  ].map((code) => [code.toString(16), code] as const))('takes nothing where a line holds the letter %s: a control, a mark of direction, one that is not seen or another blank', (_name, code) => {
    for (const line of [`One${letter(code)}two`, `${letter(code)}One`, `One${letter(code)}`]) expect(readWhatsNew([release('1.0.0', 'Fine.', line)])).toEqual([])
  })

  it('takes nothing where a line holds half of a letter', () => {
    for (const half of [0xd83c, 0xdf89]) expect(readWhatsNew([release('1.0.0', `One${String.fromCharCode(half)}two`)])).toEqual([])
  })
})

describe('newsBetween', () => {
  const versions = (installed: string, latest: string, ...said: string[]): string[] => newsBetween(said.map((version) => release(version)), { installed, latest }).map(({ version }) => version)

  it('keeps the releases that are newer than the installed one and not newer than the latest, in their order', () => {
    expect(versions('0.4.0', '0.6.0', '0.7.0', '0.6.0', '0.5.1', '0.4.0', '0.3.0')).toEqual(['0.6.0', '0.5.1'])
    expect(versions('0.6.0', '0.6.0', '0.6.0', '0.5.0')).toEqual([])
  })

  it('keeps a pre-release only for a copy that is one itself, and never one after the latest', () => {
    expect(versions('0.5.0', '0.6.0', '0.6.0', '0.6.0-rc.1')).toEqual(['0.6.0'])
    expect(versions('0.6.0-rc.0', '0.6.0', '0.6.1-rc.1', '0.6.0', '0.6.0-rc.1')).toEqual(['0.6.0', '0.6.0-rc.1'])
  })

  it('is empty where either is no version', () => {
    expect(versions('a copy', '0.6.0', '0.6.0')).toEqual([])
    expect(versions('0.5.0', 'latest', '0.6.0')).toEqual([])
  })
})
