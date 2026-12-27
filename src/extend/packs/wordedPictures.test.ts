import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SENT_TEXT_SAYS } from '../../api/sentArtwork'
import { LETTERS_LIMITS, LETTERS_SAY } from '../../art/lettersPath'
import { parseArtwork } from '../../art/parse'
import { IN_A_GROUP, laidSaid, pictureWorded, wordsOfBoth } from './wordedPictures'

/**
 * The words in the picture of a shape or of a picture to place of a pack (`pictureWorded`): a picture without a
 * `<text>` element is answered as the very same text, one whose every word is laid comes with paths and counts,
 * and one with a word that is not kept whole is answered by the fixed sentence of the walk alone.
 */

const SVG = 'xmlns="http://www.w3.org/2000/svg"'
const PLATE = '<rect x="4" y="4" width="92" height="92" fill="#e8eef5"/>'
const picture = (inside: string): string => `<svg ${SVG} viewBox="0 0 100 100">${PLATE}${inside}</svg>`
const word = (letters: string, more = ''): string => `<text x="10" y="60" font-size="12" fill="#1c2733"${more}>${letters}</text>`
const KILN = word('Kiln')
/** A character by its number: no hostile mark is typed. */
const mark = (code: number): string => String.fromCodePoint(code)

/** Every `.svg` file under a folder of the repository. */
function picturesUnder(folder: string): string[] {
  return (fs.readdirSync(folder, { recursive: true }) as string[]).filter((name) => name.toLowerCase().endsWith('.svg')).map((name) => path.join(folder, name))
}

describe('a picture of a pack without a text element', () => {
  it('is answered as the very same text', () => {
    const plain = picture('<circle cx="50" cy="50" r="20" fill="#93a4b8"/>')
    const answer = pictureWorded(plain)
    expect(answer.words).toBe('none')
    expect('text' in answer && answer.text).toBe(plain)
  })

  // It reads every picture that comes with the app and with the examples, some thousands of files: its bound is 240 seconds.
  it('is so for every .svg file under builtin and examples', { timeout: 240_000 }, () => {
    const files = [...picturesUnder('builtin'), ...picturesUnder('examples')]
    const differ = files.filter((file) => {
      const text = fs.readFileSync(file, 'utf8')
      const answer = pictureWorded(text)
      return answer.words !== 'none' || answer.text !== text
    })
    expect(files.length).toBeGreaterThan(0)
    expect(differ).toEqual([])
  })

  it.each([
    ['is past the characters that the walk reads', picture(`${KILN}<!--${'k'.repeat(300_000)}-->`)],
    ['holds a CDATA section', picture(`<desc><![CDATA[plain]]></desc>${KILN}`)],
    ['has a document type with declarations of its own', `<!DOCTYPE svg [<!ENTITY glaze "#225577">]>${picture(KILN)}`],
    ['holds its text element inside a comment', picture(`<!-- ${KILN} -->`)],
    ['holds asides that nest', picture(`<!-<!-- -->- ${KILN} -->${KILN}`)],
  ])('answers a picture as it came where it %s', (_what, text) => {
    expect(pictureWorded(text)).toEqual({ words: 'none', text })
  })
})

describe('a picture of a pack whose every word is laid', () => {
  it('comes with paths and no text element, and with how many were laid', () => {
    const answer = pictureWorded(picture(KILN))
    if (answer.words !== 'laid') throw new Error(`the word was not laid: ${answer.words}`)
    expect(answer.text).not.toMatch(/<text|Kiln/)
    expect(answer.text).toContain('<path d="')
    expect(answer.laid).toEqual({ texts: 1, paths: answer.text.split('<path ').length - 1, letters: 4 })
    expect(parseArtwork(answer.text).problems).toEqual([])
  })

  it('reads a named entity as its letter', () => {
    const answer = pictureWorded(picture(word('A&amp;B')))
    expect(answer.words === 'laid' && answer.laid.letters).toBe(3)
  })

  it('lays a picture of one word and nothing else', () => {
    const answer = pictureWorded(`<svg ${SVG} viewBox="0 0 100 100">${KILN}</svg>`)
    expect(answer.words === 'laid' && parseArtwork(answer.text).artwork?.elements.length).toBeGreaterThan(0)
  })

  it('lays forty text elements of five letters, the most letters of a picture', () => {
    const answer = pictureWorded(picture(word('Glaze').repeat(LETTERS_LIMITS.picture / 5)))
    expect(answer.words === 'laid' && answer.laid).toMatchObject({ texts: 40, letters: LETTERS_LIMITS.picture })
  })

  it('gives a word that says no raise its height above the parts before it, in one answer', () => {
    const raised = pictureWorded(picture(`<rect x="10" y="10" width="40" height="40" fill="#aabbcc" data-raise="3"/>${KILN}`))
    const bare = pictureWorded(picture(KILN))
    const raiseOf = (answer: ReturnType<typeof pictureWorded>): string | undefined => (answer.words === 'laid' ? /<path d="[^"]*" fill="#1c2733" data-raise="(\d+)"/.exec(answer.text)?.[1] : undefined)
    expect(Number(raiseOf(raised))).toBe(Number(raiseOf(bare)) + 3)
  })

  it('lays a word beside a group, and leaves the group as it came', () => {
    const group = '<g transform="translate(5 5)"><circle cx="50" cy="50" r="9" fill="#93a4b8"/></g>'
    const answer = pictureWorded(picture(`${group}${KILN}`))
    expect(answer.words === 'laid' && answer.text).toContain(`${group}<path d="`)
  })

  it('lays a word inside a group that says nothing: it stands where it would stand alone', () => {
    expect(pictureWorded(picture(`<g>${KILN}</g>`)).words).toBe('laid')
  })

  it('sums the counts of two pictures and says them in the sentence of the walk', () => {
    const one = { texts: 1, paths: 2, letters: 4 }
    expect(wordsOfBoth(undefined, one)).toEqual(one)
    expect(wordsOfBoth(one, { texts: 2, paths: 3, letters: 9 })).toEqual({ texts: 3, paths: 5, letters: 13 })
    expect(laidSaid({ texts: 3, paths: 5, letters: 13 })).toBe("3 <text> elements were laid as 5 paths of the outlines of 13 letters in the app's monospace font; the words are not kept as text.")
  })
})

describe('a picture of a pack with a word that is not kept whole', () => {
  it.each([
    ['of 41 letters', word('k'.repeat(LETTERS_LIMITS.element + 1)), LETTERS_SAY.long],
    ['of 10,000 letters', word('k'.repeat(10_000)), LETTERS_SAY.long],
    ['with a character reference by number', word('A&#66;C'), LETTERS_SAY.reference],
    ['with an entity that XML does not know', word('A&glaze;C'), LETTERS_SAY.entity],
    ['with a child element', word('Ki<tspan>l</tspan>n'), LETTERS_SAY.child],
    ['with a letter outside ASCII', word(`Kil${mark(0x144)}`), LETTERS_SAY.outside],
    ['with a mark that turns the direction of writing', word(`Kil${mark(0x202e)}n`), LETTERS_SAY.outside],
    ['that is never closed', '<text x="10" y="60" font-size="12">Kiln', SENT_TEXT_SAYS.unclosed],
    ['inside defs', `<defs>${KILN}</defs>`, SENT_TEXT_SAYS.notDrawn],
    ['inside a mask', `<mask id="m">${KILN}</mask>`, SENT_TEXT_SAYS.notDrawn],
    ['beside an attribute that begins with on', word('Kiln', ` on${'load'}="1"`), LETTERS_SAY.unread],
    ['past the letters of a picture', word('Glaze').repeat(LETTERS_LIMITS.picture / 5 + 1), LETTERS_SAY.picture],
  ])('answers the fixed sentence of the walk and nothing of the element for a word %s', (_what, inside, sentence) => {
    expect(pictureWorded(picture(inside))).toEqual({ words: 'notKept', says: sentence })
  })

  it.each([
    ['moves it', `<g transform="translate(5 5)">${KILN}</g>`],
    ['scales it', `<g transform="scale(0.5)">${KILN}</g>`],
    ['says a colour', `<g fill="#7a2f1b">${KILN}</g>`],
    ['moves it from around another group', `<g transform="translate(5 5)"><g>${KILN}</g></g>`],
  ])('answers one fixed sentence for a word inside a group that %s', (_what, inside) => {
    expect(pictureWorded(picture(inside))).toEqual({ words: 'notKept', says: IN_A_GROUP })
  })

  it('answers a word whose letters are cut at the frame as not kept whole', () => {
    const answer = pictureWorded(picture('<text x="80" y="60" font-size="12">Kilnyard</text>'))
    expect(answer).toEqual({ words: 'notKept', says: LETTERS_SAY.cut })
  })

  it('is not kept whole though another word of the picture could be laid', () => {
    expect(pictureWorded(picture(`${KILN}${word('A&#66;C')}`)).words).toBe('notKept')
  })
})
