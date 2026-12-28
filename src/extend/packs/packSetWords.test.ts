import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { laidSentence, wordsAsPaths } from '../../api/sentArtwork'
import { pictureChecked, readIconSet, SET_RULES } from '../../art/check'
import { LETTERS_LIMITS, LETTERS_SAY } from '../../art/lettersPath'
import { sheetSaid } from '../icons/work'
import { packIconSet, setChecked } from './packIconSet'

/** A word in a picture of the icon set of a pack: kept as paths of its letters, or the picture is left. */

const AGENT = readFileSync(new URL('../../../builtin/slate/iconSet/agent.svg', import.meta.url), 'utf8')

/** The picture with one more thing before its end. */
const withInside = (inside: string): string => AGENT.replace('</svg>', `${inside}</svg>`)

/** A text element of the picture: its attributes as given, or a small white word in the middle. */
const text = (inside: string, attributes = 'x="52" y="60" font-size="12" fill="#ffffff" text-anchor="middle"'): string => `<text ${attributes}>${inside}</text>`

const setOf = (svg: string) => packIconSet({ grammar: null, pictures: [{ name: 'agent', svg }] })

const LEFT = '"iconSet/agent.svg" is left, because a set keeps a picture only with all its words as paths.'

describe('a word in a picture of the icon set of a pack', () => {
  it('is kept as paths of its letters, and the picture is the one that the check writes out of those paths', () => {
    const svg = withInside(text('Made up'))
    const read = setOf(svg)
    expect(read.problems).toEqual([])
    expect(read.laid).toEqual({ texts: 1, paths: 1, letters: 7 })
    const kept = read.content?.pictures.agent ?? ''
    expect(kept).not.toMatch(/<text|Made|up</)
    expect(kept).toBe(pictureChecked('agent', wordsAsPaths(svg).text).written)
    expect(kept.match(/<path/g)?.length).toBe((setOf(AGENT).content?.pictures.agent.match(/<path/g)?.length ?? 0) + 1)
    expect(kept.length).toBeLessThanOrEqual(SET_RULES.picture)
  })

  it('is counted with the words of the other pictures of the set', () => {
    const pictures = [
      { name: 'agent', svg: withInside(text('Made up')) },
      { name: 'database', svg: withInside(text('Two')) },
    ]
    expect(packIconSet({ grammar: null, pictures })).toMatchObject({ problems: [], laid: { texts: 2, paths: 2, letters: 10 } })
  })

  it('reads a set without a text element as the one check of an icon set reads it, and says no word of words', () => {
    const read = packIconSet({ grammar: null, pictures: [{ name: 'agent', svg: AGENT }] })
    expect(read).toEqual(readIconSet({ pictures: { agent: AGENT } }))
    const checked = setChecked([{ file: 'agent.svg', text: AGENT }])
    expect('says' in checked && checked.says).toBe(read.content && sheetSaid(read.content))
    expect(Object.hasOwn(checked, 'words')).toBe(false)
  })

  it('gives the same bytes and counts no word where the pictures that it wrote out are read again', () => {
    const first = setOf(withInside(text('Made up')))
    const again = setOf(first.content?.pictures.agent ?? '')
    expect(again).toEqual({ content: first.content, problems: [] })
  })

  it('says what became of the words of a set that is taken beside what the set holds, which is what its written files say', () => {
    const checked = setChecked([{ file: 'agent.svg', text: withInside(text('Made up')) }, { file: 'queue.svg', text: AGENT.replace('#45db95', '#45db96') }])
    if (!('says' in checked)) throw new Error('the set was left')
    expect(checked.words).toBe("1 <text> element was laid as 1 path of the outlines of 7 letters in the app's monospace font; the words are not kept as text.")
    expect(checked.words).toBe(laidSentence(1, 1, 7))
    expect(checked.says).toMatch(/^2 pictures of its own, \d+ from Icon tiles\.$/)
    expect(setChecked(checked.files.pictures.map(({ name, svg }) => ({ file: `${name}.svg`, text: svg })))).toEqual({ files: checked.files, says: checked.says })
    expect(checked.files.pictures.map(({ svg }) => /<text/.test(svg))).toEqual([false, false])
  })

  const outside = String.fromCodePoint(0xe9)
  const refused: ReadonlyArray<readonly [what: string, inside: string, says: string]> = [
    ['an entity that is not one of the five', text('madeup &copy; word'), LETTERS_SAY.entity],
    ['a character reference by its number', text('madeup &#65; word'), LETTERS_SAY.reference],
    ['a CDATA section', text('<![CDATA[madeup word]]>'), LETTERS_SAY.cdata],
    ['a child element', text('madeup <tspan>word</tspan>'), LETTERS_SAY.child],
    ['10,000 letters', text('madeupword'.repeat(1_000)), LETTERS_SAY.long],
    [`${LETTERS_LIMITS.element + 1} letters`, text('m'.repeat(LETTERS_LIMITS.element + 1)), LETTERS_SAY.long],
    ['a letter outside printable ASCII', text(`madeup${outside}word`), LETTERS_SAY.outside],
    ['a font-size that is no number', text('madeup', 'x="52" y="60" font-size="large"'), LETTERS_SAY.number],
    ['a fill that is no hex colour', text('madeup', 'x="52" y="60" font-size="12" fill="url(#madeupfill)"'), LETTERS_SAY.fill],
    ['an attribute that is not read', text('madeup', 'x="52" y="60" font-size="12" font-family="madeupfont"'), LETTERS_SAY.unread],
    ['letters that reach outside the frame', text('madeup', 'x="90" y="60" font-size="12"'), LETTERS_SAY.cut],
    ['no letters', text('  '), LETTERS_SAY.empty],
    ['more letters than a picture takes', text('m'.repeat(LETTERS_LIMITS.element), 'x="2" y="60" font-size="4"').repeat(LETTERS_LIMITS.picture / LETTERS_LIMITS.element + 1), LETTERS_SAY.picture],
  ]

  it.each(refused)('leaves the picture for %s, in one line that says the bound and nothing of the text', (_what, inside, says) => {
    const read = setOf(withInside(inside))
    expect(read.content).toBeNull()
    expect(read.problems).toHaveLength(1)
    expect(read.problems).toEqual([`${LEFT} ${says}`])
    expect(read.problems[0]).not.toMatch(/madeup|&|CDATA\[/)
    expect(read.problems[0]).not.toContain(outside)
  })

  it('leaves a picture of forty text elements: with their paths it has more elements than a set keeps', () => {
    const read = setOf(withInside(text('m', 'x="2" y="60" font-size="4"').repeat(40)))
    expect(read.content).toBeNull()
    expect(read.problems).toEqual([expect.stringMatching(/^"iconSet\/agent\.svg" is not written as a set keeps a picture once its words are paths of the outlines of their letters: /)])
  })

  it('leaves a picture that passes the bound of a picture only once its word is a path, and says so', () => {
    const word = text('m'.repeat(LETTERS_LIMITS.element), 'x="2" y="60" font-size="4"')
    const svg = withInside(word.repeat(2))
    expect(svg.length).toBeLessThan(SET_RULES.picture)
    expect(pictureChecked('agent', wordsAsPaths(svg).text).written?.length).toBeGreaterThan(SET_RULES.picture)
    const read = setOf(svg)
    expect(read.content).toBeNull()
    expect(read.problems).toEqual([expect.stringMatching(/^"iconSet\/agent\.svg" is not written as a set keeps a picture once its words are paths of the outlines of their letters: .* and 12,000 characters at the most\.$/)])
  })

  it('opens no other door: an icon set that is added as an extension refuses a text as before', () => {
    expect(readIconSet({ pictures: { agent: withInside(text('Made up')) } }).problems.join(' ')).toContain('holds an element outside the format')
  })
})
