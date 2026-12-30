// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { SENT_TEXT_SAYS, wordsAsPaths } from '../api/sentArtwork'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { flattenElement } from './flatten'
import { artworkShapeFromFile, importSvgArtwork, importSvgWithWords } from './importSvg'
import { LETTERS_SAY } from './lettersPath'
import { parseArtwork } from './parse'
import type { ArtElement } from './parse'
import robot from './testing/robot.svg?raw'

/**
 * The words of an SVG file that a person drops, adds or pastes (`artworkShapeFromFile` of src/art/importSvg.ts):
 * its `<text>` elements become paths of their letters by the reader that lays them for a picture an operation
 * sends, and a person is told in fixed sentences what became of them.
 */

const SVG = 'xmlns="http://www.w3.org/2000/svg"'
/** A white sheet that fills a 100 x 100 picture, so everything else is scaled by exactly 1.2. */
const SHEET = '<rect width="100" height="100" fill="#ffffff"/>'
const DRAWN = "Words were drawn in the app's monospace font. For the exact lettering, convert them to outlines in a drawing tool."
const LEFT_OUT = 'Text was left out. Convert it to outlines in a drawing tool to keep it.'
const WORD = '<text x="10" y="60" font-size="20" fill="#223344">Depot</text>'

function picture(inside: string): string {
  return `<svg ${SVG} viewBox="0 0 100 100">${SHEET}${inside}</svg>`
}

/** The shape that a dropped file became, as its kept picture reads, and what a person was told. */
async function dropped(text: string): Promise<{ elements: ArtElement[]; svg: string; told: string[] }> {
  const outcome = await artworkShapeFromFile(new File([text], 'depot.svg', { type: 'image/svg+xml' }))
  if (!('id' in outcome)) throw new Error(`the file did not become a shape: ${outcome.failure}`)
  const svg = useDoc.getState().doc.nodes[outcome.id].artSvg ?? ''
  const parsed = parseArtwork(svg)
  expect(parsed.problems).toEqual([])
  if (!parsed.artwork) throw new Error('the kept picture is not artwork')
  return { elements: parsed.artwork.elements, svg, told: useUI.getState().toasts.map((toast) => toast.message) }
}

/** How far the outline of an element reaches from left to right. */
function reach(element: ArtElement): { left: number; right: number } {
  const across = flattenElement(element.tag, element.geometry).flatMap((ring) => ring.points.map((point) => point.x))
  return { left: Math.min(...across), right: Math.max(...across) }
}

/** An empty drawing that takes a shape, and nothing said yet. */
function freshDrawing(): void {
  const doc = createDocument('Test')
  useDoc.setState({ doc })
  useUI.setState({ activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
}

describe('the words of a dropped SVG file', () => {
  beforeEach(freshDrawing)

  it('keeps a word as a path of its letters, where it stood and in its colour, and says in which font', async () => {
    const { elements, told } = await dropped(picture(WORD))
    expect(elements.map((element) => element.tag)).toEqual(['rect', 'path'])
    expect(elements[1].fill).toBe('#223344')
    // Five letters of 20 units from x = 10, in a picture that is drawn 1.2 times as large.
    const { left, right } = reach(elements[1])
    expect(left).toBeGreaterThan(12)
    expect(left).toBeLessThan(16)
    expect(right).toBeGreaterThan(72)
    expect(right).toBeLessThan(86)
    expect(told).toEqual([DRAWN])
  })

  it('makes a shape of a file that holds words alone', async () => {
    const { elements, told } = await dropped(`<svg ${SVG} viewBox="0 0 100 100">${WORD}</svg>`)
    expect(elements.map((element) => element.tag)).toContain('path')
    expect(told).toEqual([DRAWN])
  })

  it('draws what the reader of a sent picture lays: as many outlines as that reader writes for the word', async () => {
    const laid = wordsAsPaths(picture(WORD)).text
    expect(laid).not.toContain('<text')
    const outlines = (d: string): number => d.split('M').length - 1
    const written = /<path d="([^"]*)"/.exec(laid)?.[1] ?? ''
    expect(outlines(written)).toBeGreaterThan(4)
    expect(outlines((await dropped(picture(WORD))).elements[1].geometry.d)).toBe(outlines(written))
  })

  it('says the fixed sentence of an element that was left out, and nothing of its words', async () => {
    const { elements, told } = await dropped(picture('<text y="50"><tspan>Depot</tspan></text>'))
    expect(elements.map((element) => element.tag)).toEqual(['rect'])
    expect(told).toEqual([`${LEFT_OUT} ${LETTERS_SAY.child}`])
    expect(told.join(' ')).not.toContain('Depot')
  })

  it('says a word that was drawn and why another was left out, the reason behind the note', async () => {
    const long = `<text y="80" font-size="4">${'w'.repeat(41)}</text>`
    const { elements, told } = await dropped(picture(`${WORD}${long}`))
    expect(elements.map((element) => element.tag)).toEqual(['rect', 'path'])
    expect(told).toEqual([`${DRAWN} ${LETTERS_SAY.long}`])
  })

  it.each([
    ['inside an element that is not drawn', `<defs>${WORD}</defs>`, SENT_TEXT_SAYS.notDrawn],
    ['that says display none', WORD.replace('<text', '<text display="none"'), SENT_TEXT_SAYS.hidden],
    ['with a character reference by number', '<text y="50">&#68;epot</text>', LETTERS_SAY.reference],
  ])('leaves out a word %s, by the sentence of the reader of a sent picture', async (_what, inside, sentence) => {
    const { elements, told } = await dropped(picture(inside))
    expect(elements.map((element) => element.tag)).toEqual(['rect'])
    expect(told).toEqual([`${LEFT_OUT} ${sentence}`])
  })

  it('places a word by what its group says, and passes on neither the count for an agent nor the sentence of a group', async () => {
    const alone = await dropped(picture(WORD))
    useUI.setState({ toasts: [] })
    const moved = await dropped(picture(`<g transform="translate(5 0)">${WORD}</g>`))
    expect(reach(moved.elements[1]).left - reach(alone.elements[1]).left).toBeCloseTo(6, 1)
    expect(moved.told).toEqual([DRAWN])
  })

  it('leaves the words out, and says so, of a picture too large for the reader of words', async () => {
    const wide = `<svg ${SVG} viewBox="0 0 3000 3000"><rect width="3000" height="3000" fill="#ffffff"/><text x="300" y="1500" font-size="600">Depot</text></svg>`
    const { elements, told } = await dropped(wide)
    expect(elements.map((element) => element.tag)).toEqual(['rect'])
    expect(told).toEqual([LEFT_OUT])
  })

  it('reads a file without a text element as before: the reader of words hands it back as it came', async () => {
    const plain = [robot, picture('<circle cx="50" cy="50" r="20" fill="#cc3311"/>'), picture('<!-- a note --><g><path d="M10 10h30v30z" fill="#225588"/></g>')]
    for (const file of plain) expect(wordsAsPaths(file).text).toBe(file)
    expect((await dropped(robot)).svg).toBe((await importSvgArtwork(robot))?.svg)
  })

  it('leaves the words of a picture that is read for a pack out, as before', async () => {
    const read = await importSvgArtwork(picture(WORD))
    expect(parseArtwork(read?.svg ?? '').artwork?.elements.map((element) => element.tag)).toEqual(['rect'])
    expect(read?.problems).toEqual([LEFT_OUT])
  })

  it('lays out no more letters for texts outside the frame than for a sent picture, and says so', async () => {
    const outside = '<text x="500" y="50" font-size="8">wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww</text>'
    const { elements, told } = await dropped(picture(outside.repeat(9)))
    expect(elements.map((element) => element.tag)).toEqual(['rect'])
    expect(told).toEqual([`${LEFT_OUT} ${LETTERS_SAY.frame} (5 times) ${SENT_TEXT_SAYS.unkept} (4 times)`])
  })
})

describe('the height of a word of a dropped SVG file', () => {
  beforeEach(freshDrawing)

  /** A disc and a bar on the sheet, clear of each other, with room for a word under them. */
  const PARTS = '<circle cx="25" cy="25" r="15" fill="#ddaa22"/><rect x="50" y="15" width="40" height="15" fill="#22aa66"/>'
  /** Forty letters that take more than one path, across the sheet under the parts. */
  const LONG = `<text x="2" y="80" font-size="4" fill="#223344">${'%'.repeat(40)}</text>`
  const raises = (elements: readonly ArtElement[]): Array<number | null> => elements.map((element) => element.raise ?? null)
  const letters = (elements: readonly ArtElement[]): ArtElement[] => elements.filter((element) => element.fill === '#223344')

  it('leaves the other parts of the file at the heights that the reader gives them where it leaves the word out', async () => {
    const file = picture(`${PARTS}${LONG}`)
    const wordLeftOut = parseArtwork((await importSvgArtwork(file))?.svg ?? '').artwork?.elements ?? []
    expect(raises(wordLeftOut)).toEqual([0, 1, 1])
    expect(raises((await dropped(file)).elements).slice(0, 3)).toEqual([0, 1, 1])
  })

  it('stands a word that says no raise one step above what it lies on, every path of it at that one height', async () => {
    const onSheet = letters((await dropped(picture(`${PARTS}${LONG}`))).elements)
    expect(onSheet.length).toBeGreaterThan(1)
    expect(new Set(raises(onSheet))).toEqual(new Set([1]))
    // The bar lies under the last letters alone.
    const bar = '<rect x="60" y="70" width="38" height="15" fill="#22aa66"/>'
    const onBar = (await dropped(picture(`${bar}${LONG}`))).elements
    expect(raises(onBar).slice(0, 2)).toEqual([0, 1])
    expect(new Set(raises(letters(onBar)))).toEqual(new Set([2]))
  })

  it('keeps the raise that a word says, and stacks the file as any file that says a raise', async () => {
    const said = (await dropped(picture(`${PARTS}${LONG.replace('<text', '<text data-raise="5"')}`))).elements
    const asPart = (await dropped(picture(`${PARTS}<rect x="2" y="76" width="96" height="4" fill="#223344" data-raise="5"/>`))).elements
    expect(new Set(raises(letters(said)))).toEqual(new Set([5]))
    expect(raises(said).slice(0, 3)).toEqual(raises(asPart).slice(0, 3))
  })

  it('gives a word that says no raise one height in a file that says raises: one step above the highest part before it', async () => {
    const before = '<circle cx="25" cy="25" r="15" fill="#ddaa22" data-raise="3"/>'
    const after = '<rect x="50" y="15" width="40" height="15" fill="#22aa66" data-raise="6"/>'
    const { elements } = await dropped(picture(`${before}${LONG}${after}`))
    expect(letters(elements).length).toBeGreaterThan(1)
    expect(new Set(raises(letters(elements)))).toEqual(new Set([4]))
  })
})

/** A red square beside the word. */
const SQUARE = '<rect x="20" y="20" width="30" height="30" fill="#cc3311"/>'
/** The name of the element that runs, from its code points. */
const RUNS = String.fromCharCode(115, 99, 114, 105, 112, 116)

/** What became of a file that was handed in and is no shape. */
async function refused(text: string): Promise<string> {
  const outcome = await artworkShapeFromFile(new File([text], 'depot.svg', { type: 'image/svg+xml' }))
  if ('id' in outcome) throw new Error('the file became a shape')
  return outcome.message
}

describe('a dropped SVG file that says more than tags', () => {
  beforeEach(freshDrawing)

  const declares = (declarations: string, inside: string): string => `<!DOCTYPE svg [${declarations}]>${picture(inside)}`

  it.each([
    ['an element', declares(`<!ENTITY e "<rect x='20' y='20' width='30' height='30' fill='#cc3311'/>">`, `&e;${WORD}`)],
    ['an element that runs', declares(`<!ENTITY e "<${RUNS}>go()</${RUNS}>">`, `&e;${SQUARE}${WORD}`)],
    [
      'names of names',
      declares('<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">', `${SQUARE}<desc>&c;</desc>${WORD}`),
    ],
    ['a name for another file', declares('<!ENTITY e SYSTEM "depot.txt">', `${SQUARE}<desc>&e;</desc>${WORD}`)],
    ['a name for its own declarations', declares('<!ENTITY % p SYSTEM "depot.dtd"> %p;', `${SQUARE}${WORD}`)],
    ['a name that ends the document type early', declares(`<!ENTITY e "><rect x='60' y='0' width='40' height='40' fill='#225588'/><desc ">`, `${SQUARE}${WORD}`)],
  ])('refuses a file whose document type declares %s, with or without a word in it', async (_what, file) => {
    expect(await importSvgArtwork(file)).toBeNull()
    expect(await importSvgWithWords(file)).toBeNull()
    expect(await refused(file)).toContain('its DOCTYPE declares more than names for plain texts')
  })

  it('reads a colour by a name that the document type declares, and leaves the words of such a file out', async () => {
    const file = declares('<!ENTITY c "#11aa33">', `<circle fill="&c;" cx="70" cy="70" r="12"/>${WORD}`)
    const { elements, told } = await dropped(file)
    expect(elements.map((element) => [element.tag, element.fill])).toEqual([
      ['rect', '#ffffff'],
      ['circle', '#11aa33'],
    ])
    expect(told).toEqual([LEFT_OUT])
    expect(await importSvgWithWords(file)).toEqual(await importSvgArtwork(file))
  })

  it('reads a style sheet that stands in a CDATA section inside a comment, and leaves the words of such a file out', async () => {
    const sheet = '<style type="text/css"><![CDATA[<!--\n.st0{fill:#11aa33;}\n-->]]></style>'
    const file = picture(`${sheet}<circle class="st0" cx="70" cy="70" r="12"/>${WORD}`)
    const { elements, told } = await dropped(file)
    expect(elements.map((element) => [element.tag, element.fill])).toEqual([
      ['rect', '#ffffff'],
      ['circle', '#11aa33'],
    ])
    expect(told).toEqual([LEFT_OUT])
    expect(await importSvgWithWords(file)).toEqual(await importSvgArtwork(file))
  })

  it('keeps the words of a file whose document type declares nothing', async () => {
    const plain = `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">${picture(WORD)}`
    const { elements, told } = await dropped(plain)
    expect(elements.map((element) => element.tag)).toEqual(['rect', 'path'])
    expect(told).toEqual([DRAWN])
  })
})

describe('a dropped SVG file that the reader of words cannot write as a picture', () => {
  beforeEach(freshDrawing)

  it.each([
    ['a text inside a text', picture(`${SQUARE}<text x="10" y="60" font-size="20">De<text x="10" y="80" font-size="20">p</text>ot</text>`)],
    ['a text element inside a quoted value', picture(`<rect id="${WORD.replace(/"/g, "'")}" x="20" y="20" width="30" height="30" fill="#cc3311"/>`)],
    ['the opener of a document type inside a CDATA section', picture(`<desc><![CDATA[<!DOCTYPE]]></desc>${SQUARE}${WORD}`)],
    ['the opener of a comment inside a CDATA section', picture(`<desc><![CDATA[<!--]]></desc><desc><![CDATA[//-->]]></desc>${SQUARE}${WORD}`)],
  ])('reads a file with %s as it came, its words left out', async (_what, file) => {
    const asItCame = await importSvgArtwork(file)
    expect(asItCame).not.toBeNull()
    expect(await importSvgWithWords(file)).toEqual(asItCame)
    expect((await dropped(file)).svg).toBe(asItCame?.svg)
  })
})

describe('what a person is told of the words of a dropped SVG file', () => {
  beforeEach(freshDrawing)

  it.each([
    ['a style sheet of the file hides every path', `<style>path{display:none}</style>${WORD}`],
    ['the word stands in a group that is not shown', `<g display="none">${WORD}</g>`],
  ])('says that text was left out where %s: no letter stands in the shape', async (_what, inside) => {
    const { elements, told } = await dropped(picture(inside))
    expect(elements.map((element) => element.tag)).toEqual(['rect'])
    expect(told).toEqual([LEFT_OUT])
  })

  it('says why text was left out where a group throws the word out of the frame', async () => {
    const { elements, told } = await dropped(picture(`<g transform="translate(500 0)">${WORD}</g>`))
    expect(elements.map((element) => element.tag)).toEqual(['rect'])
    expect(told).toEqual([`${LEFT_OUT} ${LETTERS_SAY.frame}`])
  })

  it('says that words were drawn where one word is kept and another is thrown out of the frame', async () => {
    const { elements, told } = await dropped(picture(`${WORD}<g transform="translate(500 0)">${WORD}</g>`))
    expect(elements.map((element) => element.tag)).toEqual(['rect', 'path'])
    expect(told).toEqual([`${DRAWN} ${LETTERS_SAY.frame}`])
  })

  it('says that words were drawn of a word that says its own raise', async () => {
    const { elements, told } = await dropped(picture(WORD.replace('<text', '<text data-raise="2"')))
    expect(elements.map((element) => element.tag)).toEqual(['rect', 'path'])
    expect(told).toEqual([DRAWN])
  })
})
