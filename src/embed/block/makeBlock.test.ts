import { describe, expect, it } from 'vitest'
import { loadedWith } from '../../testing/imports'
import { everyCodePoint } from '../../testing/marks'
import { VIEWER_ADDRESS } from './blockAddress.mjs'
import { BLOCK_ATTRIBUTE, BLOCK_BOUND, BLOCK_CLASS } from './blockForm'
import type { BlockOptions } from './blockOptions'
import { blockOf, diagramWith, EQUALS, HOSTILE, marks, WRITTEN_AS_TEXT } from './blockTestkit'
import { asciiJson, htmlText } from './blockText'
import { makeBlock, SCRIPT_LINE } from './makeBlock'

const DIAGRAM = { format: 'made-up', name: 'Orders', nodes: [{ id: 'n1', label: 'Till' }] }

/** What the element of a block begins with, before the text of its attribute. */
const OPENS = `<div class="${BLOCK_CLASS.written}" ${BLOCK_ATTRIBUTE.written}='`

/** The text of the attribute of a block, by its place in the element. */
const attributeOf = (diagram: object, options?: BlockOptions): string => {
  const { div, length } = blockOf(diagram, options)
  return div.slice(OPENS.length, OPENS.length + length)
}

it('leaves out what a diagram inside a shape remembers of its original: a page is in no workspace', () => {
  const copy = { id: 'g1', name: 'Oven', nodes: { dough: { label: 'Dough' } } }
  const drawing = { ...DIAGRAM, diagrams: { g1: { ...copy, copyOf: 'made-in-march', copyPhase: 'Later', copyPrint: 'n:salary=3a3653bf' }, g2: { ...copy, id: 'g2', copyLevel: 'g7', copyPrint: 'n:x=00000000' } } }
  expect(blockOf(drawing).block).toBe(blockOf({ ...DIAGRAM, diagrams: { g1: copy, g2: { ...copy, id: 'g2' } } }).block)
  expect(drawing.diagrams.g1.copyOf).toBe('made-in-march')
})

/** What no text of the attribute writes as itself: the five marks that HTML reads as more than a letter, then the dollar sign, the backtick and the percent sign. */
const READ_AS_MORE = new RegExp(`[${marks(0x26, 0x27, 0x3c, 0x3e, 0x3d, 0x24, 0x60, 0x25)}]`)

/** A made-up drawing whose name, label, note and explanation each hold a word or a mark. */
const drawingWith = (word: string) => ({ format: 'made-up', name: `Stock ${word} counted`, nodes: [{ id: 'n1', label: `in ${word} out`, note: `a${word}b`, explanation: `${word}${word} twice` }], edges: [{ id: 'e1', label: `${word}3` }] })

/** How many equals signs a text holds. */
const equalsIn = (text: string): number => text.split(EQUALS).length - 1

const [OPEN, CLOSE] = [marks(0x7b), marks(0x7d)]

/** How many objects a value of JSON holds, itself among them. */
const objectsIn = (value: unknown): number => (typeof value !== 'object' || value === null ? 0 : (Array.isArray(value) ? 0 : 1) + Object.values(value).reduce<number>((sum, inner) => sum + objectsIn(inner), 0))

/** Whether the curly brackets of a text of JSON are those of its objects alone, an opening one before a quotation mark or a closing one. */
const curlyOfObjectsAlone = (written: string): boolean => {
  const objects = objectsIn(JSON.parse(written))
  return written.split(OPEN).length - 1 === objects && written.split(CLOSE).length - 1 === objects && !new RegExp(`\\${OPEN}[^"${CLOSE}]`).test(written)
}

describe('the block of a diagram', () => {
  it('is the element with one JSON object in single quotation marks and a sentence, then the script line, which is async; the two parts stand apart too', () => {
    const made = blockOf(DIAGRAM)
    expect(made.div).toBe(`${OPENS}{"diagram":${JSON.stringify(DIAGRAM)}}'>The diagram &#x201c;Orders&#x201d; shows here when this page runs its script&#x2e;</div>`)
    expect(made.scriptLine).toBe(`<script async src="${VIEWER_ADDRESS}"></script>`)
    expect(made.scriptLine).toBe(SCRIPT_LINE)
    expect(made.block).toBe(`${made.div}\n${made.scriptLine}`)
    expect(made.length).toBe(JSON.stringify({ diagram: DIAGRAM }).length)
  })

  it('writes an option only where it is set and the table knows it, after the diagram and in the order of the table', () => {
    const plain = attributeOf(DIAGRAM)
    const withOptions = (written: string) => `${plain.slice(0, -1)}${written}}`
    expect(attributeOf(DIAGRAM, {})).toBe(plain)
    expect(attributeOf(DIAGRAM, { view: '3d' })).toBe(withOptions(',"view":"3d"'))
    expect(attributeOf(DIAGRAM, { height: 480, view: '2d' })).toBe(withOptions(',"view":"2d","height":480'))
    expect(attributeOf(DIAGRAM, { theme: 'dark', diagram: 'another' } as BlockOptions)).toBe(plain)
    expect(attributeOf(DIAGRAM, { view: '4d', height: 12.5 } as unknown as BlockOptions)).toBe(plain)
  })

  it.each(HOSTILE)('writes a diagram with %s in plain ASCII without a mark that a page, a shell or a template reads, and as the same JSON', (_what, text) => {
    const attribute = attributeOf(diagramWith(text), { view: '3d' })
    expect(attribute).toMatch(/^[ -~]*$/)
    expect(attribute).not.toMatch(READ_AS_MORE)
    expect(curlyOfObjectsAlone(attribute)).toBe(true)
    expect(JSON.parse(attribute)).toEqual({ diagram: diagramWith(text), view: '3d' })
    // Whatever the text holds, the element still ends where its maker ended it.
    const { div } = blockOf(diagramWith(text), { view: '3d' })
    expect(div.slice(OPENS.length + attribute.length, OPENS.length + attribute.length + 2)).toBe("'>")
    expect(div.slice(OPENS.length + attribute.length + 2)).toMatch(new RegExp(`^${WRITTEN_AS_TEXT}</div>$`))
  })

  it('writes every character there is, as a key and as a value, in plain ASCII and as the same JSON', () => {
    const all = everyCodePoint().join('')
    const written = asciiJson({ [all]: all })
    expect(/^[ -~]*$/.test(written) && !READ_AS_MORE.test(written) && curlyOfObjectsAlone(written)).toBe(true)
    const [[key, value]] = Object.entries(JSON.parse(written) as Record<string, string>)
    expect(key === all && value === all).toBe(true)
  })

  it('writes the equals sign of a text by its number, as a key and as a value, and the text reads back to the letter', () => {
    const text = `a${EQUALS}b ${EQUALS}${EQUALS} c${EQUALS}`
    const written = asciiJson({ [text]: [text] })
    expect(equalsIn(written)).toBe(0)
    expect(written.split('\\u003d').length - 1).toBe(2 * equalsIn(text))
    expect(JSON.parse(written)).toEqual({ [text]: [text] })
  })

  it('holds an equals sign only where the block itself writes one, whatever the names, labels, notes and explanations of the drawing hold', () => {
    const own = equalsIn(blockOf(drawingWith('is'), { view: '3d', height: 480 }).block)
    expect(own).toBeGreaterThan(0)
    expect(equalsIn(blockOf(drawingWith(EQUALS), { view: '3d', height: 480 }).block)).toBe(own)
  })

  it('keeps the curly brackets of the JSON itself and writes those of a text by number, as a key and as a value, however the objects nest', () => {
    const text = `${OPEN}${OPEN}a${CLOSE}${CLOSE}${OPEN}${marks(0x25, 0x24)}${OPEN}${CLOSE}`
    const diagram = { [text]: {}, list: [{}, [{ [OPEN]: [text, {}] }]], [CLOSE]: { [`${OPEN}${CLOSE}`]: text } }
    const attribute = attributeOf(diagram)
    expect(attribute.startsWith(`${OPEN}"diagram":${OPEN}"`) && attribute.endsWith(`"${CLOSE}${CLOSE}${CLOSE}`)).toBe(true)
    expect(curlyOfObjectsAlone(attribute)).toBe(true)
    expect(objectsIn(JSON.parse(attribute))).toBe(7)
    expect(JSON.parse(attribute)).toEqual({ diagram })
  })

  it('writes every character there is as the text of a page: itself where it is a letter of ASCII, a digit or a blank, and by its number otherwise', () => {
    const written = htmlText(everyCodePoint().join(''))
    expect(new RegExp(`^${WRITTEN_AS_TEXT}$`).test(written)).toBe(true)
    // A control and a half of a pair cannot be named by a number in a page: the mark of a character that cannot be shown stands there.
    expect(written).not.toMatch(/&#x(?:[0-9a-f]|1[0-9a-f]|7f|[89][0-9a-f]|d[89a-f][0-9a-f]{2});/)
  })

  it('makes a block whose attribute is as long as the bound, and refuses one that is a character longer, saying both lengths', () => {
    expect(BLOCK_BOUND).toBeGreaterThanOrEqual(2 * 1024 * 1024)
    const named = (letters: number) => ({ name: 'a'.repeat(letters) })
    const room = BLOCK_BOUND - blockOf(named(0)).length
    expect(blockOf(named(room)).length).toBe(BLOCK_BOUND)
    expect(makeBlock(named(room + 1))).toEqual({ refused: 'too long', length: BLOCK_BOUND + 1, bound: BLOCK_BOUND })
  })
})

describe('what the block loads', () => {
  const loads = (entry: string) => {
    const { files, packages, others } = loadedWith(entry)
    return { files, packages: [...packages.keys()], others: [...others.keys()].sort() }
  }

  it('the reader loads its own folder and the declaration of the name: no validator, no interface, no package', () => {
    expect(loads('src/embed/block/readBlock.ts')).toEqual({
      files: ['src/embed/block/blockFonts.ts', 'src/embed/block/blockForm.ts', 'src/embed/block/blockOptions.ts', 'src/embed/block/readBlock.ts'],
      packages: [],
      others: ['src/name.mjs'],
    })
  })

  it('the maker loads one leaf of the model beside that, for the rule of a name on one line', () => {
    expect(loads('src/embed/block/makeBlock.ts')).toEqual({
      files: ['src/embed/block/blockFonts.ts', 'src/embed/block/blockForm.ts', 'src/embed/block/blockOptions.ts', 'src/embed/block/blockText.ts', 'src/embed/block/makeBlock.ts', 'src/model/line.ts'],
      packages: [],
      others: ['src/embed/block/blockAddress.mjs', 'src/name.mjs'],
    })
  })
})
