import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { builtInFolderConcepts, checkIconSet, checkShapePicture, readIconSet, SET_RULES, setCounts } from './check'
import { drawableConcepts } from './grammar'
import { parseArtwork, ROOT_SAYS, serializeArtwork } from './parse'
import { packArtwork, registerShapeTheme, shapeThemes } from './registry'
import { filesOfSet } from './testing/setFiles'
import { DRAWABLE, filesHeldBy, MORE_IN_ICON_TILES } from './testing/setSizes'
import { wearsPictureOf } from './wears'

/**
 * The check an icon set passes at the door: the eight
 * sets the app ships pass the very check an added set passes, and every fault is a sentence that names the
 * concept and says what is allowed.
 */

/** The small file of each pack the app ships. */
const PACK_FILES = import.meta.glob('../../builtin/*/superglass-pack.json', { import: 'default', eager: true }) as Record<string, object>

const BLUE = '#0b3d91'
const picture = (inside = '', root = 'viewBox="0 0 100 100"', fill = BLUE) =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${root}><rect x="1" y="1" width="98" height="98" fill="${fill}" data-role="body"/>${inside}</svg>`
const GRAMMAR = { paper: BLUE, ink: '#ffffff' }
/** A text made from the numbers of its marks. */
const marks = (...units: number[]): string => String.fromCharCode(...units)

describe('the rules a picture is held to', () => {
  it('are the numbers of the contract of an icon set, number 1', () => {
    expect(SET_RULES).toEqual({ maxElements: 24, minSide: 40, maxSide: 260, picture: 12_000, set: 600_000, contrast: 3 })
  })
})

describe('the files a built-in folder holds', () => {
  it('are those of the concepts a set can draw, but for the ones that wear another\'s picture, and the four that are kept and never shown, in the catalogue\'s order', () => {
    const ids = builtInFolderConcepts().map((concept) => concept.id)
    const drawable = drawableConcepts().map((concept) => concept.id)
    expect(ids.filter((id) => !drawable.includes(id)).sort()).toEqual(['aws-context', 'bedrock', 'codepipeline', 'sagemaker-endpoint'])
    expect(ids.filter((id) => drawable.includes(id))).toEqual(drawable.filter((id) => wearsPictureOf(id) === undefined))
    expect(Object.keys(filesOfSet('slate')).sort()).toEqual([...ids].sort())
  })

  it('are, in Icon tiles, those and one more for each shape of Kiro, of Strands, of the abstract bindings and of the Open Factory Spec: shapes that it has drawn and that wear another\'s picture in a set that has not drawn them', () => {
    const ids = builtInFolderConcepts().map((concept) => concept.id)
    const files = Object.keys(filesOfSet('tiles'))
    expect(ids.filter((id) => !files.includes(id))).toEqual([])
    const more = files.filter((id) => !ids.includes(id)).sort()
    expect(more).toEqual(MORE_IN_ICON_TILES)
    for (const id of more) expect(wearsPictureOf(id), id).toBeDefined()
  })
})

describe('the eight sets the app ships', () => {
  const sets = shapeThemes().filter((theme) => theme.id !== 'classic')

  it('pass the check an added set passes: Icon tiles with the files of a built-in folder and those it holds more, every other set with the files of a built-in folder', () => {
    expect(sets.map((theme) => theme.id)).toEqual(['tiles', 'notation', 'schematic', 'slate', 'pictograms', 'factory-floor', 'silhouettes', 'hand-drawn'])
    for (const theme of sets) {
      const pictures = filesOfSet(theme.id)
      expect(Object.keys(pictures), theme.id).toHaveLength(filesHeldBy(theme.id))
      expect(checkIconSet({ pictures }, { builtIn: true }), theme.id).toEqual([])
    }
  })

  // A set's name, its sentence and its place among the sets are held by the kept list of the sets (./kept.test.ts).
  it('are each a pack: the small file says the format and its version, and an icon set of contract 1 as what the pack brings', () => {
    for (const theme of sets) {
      const said = PACK_FILES[`../../builtin/${theme.id}/superglass-pack.json`]
      expect(said, theme.id).toMatchObject({ format: 'superglass-pack', version: 1, release: '1.0.0', brings: { iconSet: { contract: 1 } } })
      expect(Object.keys(said).sort(), theme.id).toEqual(['about', 'brings', 'format', 'name', 'release', 'version'])
    }
  })

  it('are refused as an added set for the four files they keep and never show, and for nothing else', () => {
    for (const theme of sets) {
      const problems = checkIconSet({ pictures: filesOfSet(theme.id) })
      // Icon tiles, with the four kept, holds no more files than there are concepts a set can draw.
      expect(problems, theme.id).toEqual([
        'AWS\'s own icon is drawn for "aws-context" in every set: a set has no picture for it.',
        'AWS\'s own icon is drawn for "bedrock" in every set: a set has no picture for it.',
        'AWS\'s own icon is drawn for "codepipeline" in every set: a set has no picture for it.',
        'AWS\'s own icon is drawn for "sagemaker-endpoint" in every set: a set has no picture for it.',
      ])
    }
  })
})

describe('a set that is added', () => {
  const said = (content: unknown): string => checkIconSet(content).join('\n')

  it('passes with pictures, with a grammar, and with both; what is read is fresh and whole', () => {
    expect(checkIconSet({ pictures: { inbox: picture() } })).toEqual([])
    expect(checkIconSet({ grammar: GRAMMAR })).toEqual([])
    const read = readIconSet({ pictures: { inbox: picture() }, grammar: { ...GRAMMAR, frames: { agents: 'hexagon', else: 'square' } } })
    expect(read.problems).toEqual([])
    expect(read.content?.grammar).toEqual({ paper: BLUE, ink: '#ffffff', pen: 2, dash: false, corner: 6, frames: { Agents: 'hexagon', else: 'square' }, sign: 'glyph' })
    expect(Object.keys(read.content?.pictures ?? {})).toEqual(['inbox'])
    expect(setCounts(read.content!)).toEqual({ own: 1, rest: DRAWABLE - 1, all: DRAWABLE })
  })

  it('names the concept and the rule in every refusal', () => {
    expect(said({ pictures: { agnt: picture() } })).toBe('There is no concept "agnt". Did you mean "agent"?')
    // A resource type of CloudFormation is a concept by its name, and still none that a set has a picture for.
    expect(said({ pictures: { 'AWS::S3::Bucket': picture() } })).toBe('There is no concept "AWS::S3::Bucket".')
    expect(said({ pictures: { bedrock: picture() } })).toBe('AWS\'s own icon is drawn for "bedrock" in every set: a set has no picture for it.')
    expect(said({ pictures: { tenant: picture() } })).toBe('"tenant" is a zone, which stays a region in every shape theme: a set has no picture for it.')
    expect(said({ pictures: { 'c4-person': picture() } })).toBe('"c4-person" stays a plain shape in every shape theme: a set has no picture for it.')
    expect(said({ pictures: { inbox: 7 } })).toBe('The picture for "inbox" is not text: a picture is artwork text.')
    expect(said({ pictures: { inbox: picture('<script>alert(1)</script>') } })).toContain('The picture for "inbox" is not clean artwork: ')
    expect(said({ pictures: { inbox: picture('<script>alert(1)</script>') } })).toContain('script')
    expect(said({ pictures: { inbox: picture('<circle cx="50" cy="50" r="9" fill="#ffffff" onclick="alert(1)"/>') } })).toContain('The "onclick" attribute of a <circle> element is not part of the artwork format')
    expect(said({ pictures: { inbox: picture('<image href="https://example.com/x.png" width="10" height="10"/>') } })).toContain('The picture for "inbox" holds an element outside the format')
    expect(said({ pictures: { inbox: picture('<circle cx="50" cy="50" r="9" fill="#ffffff" transform="rotate(45)"/>') } })).toContain('The picture for "inbox" has a transform')
    const many = Array.from({ length: 79 }, (_, i) => `<circle cx="${10 + (i % 10) * 8}" cy="${10 + Math.floor(i / 10) * 8}" r="2" fill="#ffffff"/>`).join('')
    expect(said({ pictures: { inbox: picture(many) } })).toContain('elements: 24 at most.')
    // A side the format itself refuses is said with the SET's bound: an agent that mends to the format's 2000 would be refused again.
    expect(said({ pictures: { inbox: picture('', 'viewBox="0 0 3000 100"') } })).toBe('The picture for "inbox" is 3,000 units wide: a side is 40 to 260 units.')
    expect(said({ pictures: { inbox: picture('', 'viewBox="0 0 300 100"') } })).toBe('The picture for "inbox" is 300 units wide: a side is 40 to 260 units.')
    expect(said({ pictures: { inbox: picture().replace(' data-role="body"', '') } })).toBe(
      'The picture for "inbox" has no body: mark the element that takes the shape\'s own colour with data-role="body".',
    )
    expect(said({ pictures: { inbox: picture(), queue: picture() } })).toBe('"inbox" and "queue" are the same picture: no two pictures of a set are alike.')
  })

  it('refuses what the parser drops without a word: an attribute of the root that the format has no word for, and a declaration', () => {
    expect(said({ pictures: { inbox: picture('', 'viewBox="0 0 100 100" onload="alert(1)"') } })).toBe(
      'The picture for "inbox" has "onload" on its root: a root says xmlns, viewBox, data-height and data-label, and nothing else.',
    )
    expect(said({ pictures: { inbox: `<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>${picture()}` } })).toContain('The picture for "inbox" has a declaration (a document type, an entity): the format has none.')
    // What the app itself writes on a root passes, and so does a comment.
    expect(said({ pictures: { inbox: picture('<!-- a note -->', 'viewBox="0 0 100 100" data-height="20" data-label="face"') } })).toBe('')
  })

  it('lets a root say what the app itself writes on one: the one list of the format, held to what is written', () => {
    const written = serializeArtwork(parseArtwork(picture('', 'viewBox="0 0 100 100" data-height="20" data-label="face"')).artwork!)
    const root = written.slice(0, written.indexOf('>'))
    expect([...root.matchAll(/ ([-\w:]+)="/g)].map((found) => found[1])).toEqual([...ROOT_SAYS])
  })

  /** What the parser steps over without a word, each in a picture that is clean but for it. */
  const STEPPED_OVER: ReadonlyArray<readonly [what: string, text: string, gone: string]> = [
    ['a handler on the root with no quotes', picture('', 'viewBox="0 0 100 100" onload=alert(1)'), 'alert'],
    ['a comment that holds a script element', picture('<!-- <script>alert(1)</script> -->'), 'script'],
    ['a processing instruction before the root', `<?xml-stylesheet href="http://x.example/a.css"?>${picture()}`, 'x.example'],
    ['text between the tags', picture('javascript:alert(1)'), 'javascript'],
    ['text after the root', `${picture()}fetch("http://x.example")`, 'fetch'],
  ]

  it.each(STEPPED_OVER)('is read as each picture as the app writes it out, with nothing of %s', (_what, text, gone) => {
    const read = readIconSet({ pictures: { inbox: text } })
    expect(read.problems).toEqual([])
    const kept = read.content?.pictures.inbox
    expect(kept).toBe(serializeArtwork(parseArtwork(picture()).artwork!))
    expect(kept).not.toContain(gone)
  })

  it('reads what it answered as itself: a set that is kept passes again, to the character', () => {
    const first = readIconSet({ pictures: { inbox: picture('<!-- a note -->') }, grammar: GRAMMAR })
    expect(readIconSet(first.content)).toEqual(first)
  })

  it('holds a grammar to its ranges, its frames, its families and its ink', () => {
    expect(said({ grammar: { paper: '#808080', ink: '#777777' } })).toBe(
      'The grammar\'s ink (#777777) stands 1.1 to 1 against its paper (#808080): 3 to 1 at least, or the lines cannot be seen.',
    )
    expect(said({ grammar: { ...GRAMMAR, pen: 9 } })).toBe('The grammar\'s "pen" is a number from 1 to 4.')
    expect(said({ grammar: { ...GRAMMAR, corner: -1 } })).toBe('The grammar\'s "corner" is a number from 0 to 16.')
    expect(said({ grammar: { ...GRAMMAR, dash: 'yes' } })).toBe('The grammar\'s "dash" is true or false.')
    expect(said({ grammar: { ...GRAMMAR, paper: 'blue' } })).toBe('The grammar\'s "paper" is not a colour: write it as #rrggbb.')
    expect(said({ grammar: { ...GRAMMAR, frames: { Agents: 'star' } } })).toBe(
      'The frame of "Agents" is not a frame. Frames: square, rounded, circle, hexagon, diamond, shield, cylinder, cloud, tab, person.',
    )
    expect(said({ grammar: { ...GRAMMAR, frames: { agent: 'hexagon' } } })).toContain('There is no family of concepts "agent". Did you mean "Agents"? Families: Agents, Agent processes, People')
    expect(said({ grammar: { ...GRAMMAR, colours: {} } })).toBe('The grammar has no field "colours". Its fields: paper, ink, pen, dash, corner, frames, sign.')
    expect(said({ grammar: { ...GRAMMAR, sign: 'none' } })).toContain('as one picture: with "sign": "none" nothing tells the concepts of a frame apart.')
  })

  it('refuses what is no set, an unknown field and a set over its size', () => {
    expect(said(null)).toBe('A shape theme\'s content is an object with "pictures", a "grammar", or both.')
    expect(said({})).toContain('A shape theme gives pictures, a grammar, or both: this one gives neither.')
    expect(said({ pictures: { inbox: picture() }, colours: {} })).toBe('A shape theme\'s content has no field "colours". Its fields: pictures, grammar.')
    expect(said({ pictures: [] })).toBe('"pictures" is an object from a concept\'s id to its picture as artwork text.')
    const heavy = picture(`<path d="M0 0${'L1 1'.repeat(60_000)}" fill="none" stroke="#ffffff"/>`)
    expect(heavy.length).toBeGreaterThan(200_000)
    const problems = said({ pictures: { inbox: heavy, queue: heavy.replace('M0 0', 'M0 1'), topic: heavy.replace('M0 0', 'M0 2') } })
    expect(problems).toContain('characters in all: 600,000 at most.')
  })

  it.each<[string, string, string]>([
    ['a line break', `no such thing a${marks(10)}ops[0] done.`, 'no such thing a\\nops[0] done.'],
    ['an escape and a colour', `no such thing a${marks(27)}[31mb`, 'no such thing a\\u001b[31mb'],
    ['a mark of direction', `no such thing a${marks(0x202e)}b`, 'no such thing a\\u202eb'],
    ['a separator of lines', `no such thing a${marks(0x2028)}b`, 'no such thing a\\u2028b'],
    ['a next-line character', `no such thing a${marks(0x85)}b`, 'no such thing a\\u0085b'],
    ['a space that is not seen', `no such thing a${marks(0x200b)}b`, 'no such thing a\\u200bb'],
    ['half of a pair', `no such thing a${marks(0xd800)}b`, 'no such thing a\\ud800b'],
    ['a quotation mark', 'no such thing a"b', 'no such thing a\\"b'],
    ['5,000 letters', 'k'.repeat(5_000), `${'k'.repeat(60)}${marks(0x2026)}`],
  ])('names a field and a concept that are none as show names a text, on one line, sixty of it at the most, its marks written out: %s', (_what, text, shown) => {
    expect(said({ pictures: { inbox: picture() }, [text]: {} })).toBe(`A shape theme's content has no field "${shown}". Its fields: pictures, grammar.`)
    expect(said({ pictures: { [text]: picture() } })).toBe(`There is no concept "${shown}".`)
    expect(said({ grammar: { ...GRAMMAR, [text]: 1 } })).toContain(`The grammar has no field "${shown}". Its fields: `)
  })

  it('refuses a picture that brings a script, and nothing of the script would be drawn were it registered all the same', () => {
    const hostile = picture('<script>alert(1)</script><foreignObject><b onclick="x()">hi</b></foreignObject><image href="https://example.com/x.png"/>')
    expect(checkIconSet({ pictures: { inbox: hostile } }).length).toBeGreaterThan(0)
    // The registry draws a text only through the parser, which keeps the format's seven kinds of element: here the one rect.
    const giveBack = registerShapeTheme({ id: 'x-hostile', name: 'Hostile', description: '' }, { inbox: hostile })
    const drawn = packArtwork('x-hostile/inbox')
    expect(drawn?.elements.map((element) => element.tag)).toEqual(['rect'])
    expect(serializeArtwork(drawn!)).not.toMatch(/script|onclick|foreignObject|image|href|alert/)
    giveBack()
  })
})

describe('a picture that a pack brings beside a shape', () => {
  /** Each `builtin/<pack>/shapes/<id>.svg`, by its path from this folder. */
  const BESIDE = import.meta.glob('../../builtin/*/shapes/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
  const idOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1, -'.svg'.length)

  it('is held to the rules of a picture of a built-in set: clean artwork with a body, 24 elements at most and sides of 40 to 260 units', () => {
    expect(checkShapePicture('made-up-store', picture())).toEqual([])
    expect(checkShapePicture('made-up-store', picture('', 'viewBox="0 0 300 100"'))).toEqual(['The picture for "made-up-store" is 300 units wide: a side is 40 to 260 units.'])
    expect(checkShapePicture('made-up-store', '<svg viewBox="0 0 100 100"><rect x="1" y="1" width="98" height="98" fill="#0b3d91"/></svg>')).toEqual([
      'The picture for "made-up-store" has no body: mark the element that takes the shape\'s own colour with data-role="body".',
    ])
    expect(checkShapePicture('made-up-store', picture('<circle cx="50" cy="50" r="3" fill="#ffffff"/>'.repeat(SET_RULES.maxElements)))).toEqual([
      `The picture for "made-up-store" has ${SET_RULES.maxElements + 1} elements: ${SET_RULES.maxElements} at most.`,
    ])
    expect(checkShapePicture('made-up-store', 'no picture at all').length).toBeGreaterThan(0)
  })

  it('every picture under the shapes of a pack that comes with the app passes them, and stands beside the file of its shape', () => {
    const faults = Object.entries(BESIDE).flatMap(([path, text]) => checkShapePicture(idOf(path), text))
    expect(faults).toEqual([])
    expect(Object.keys(BESIDE).filter((path) => !existsSync(resolve(import.meta.dirname, `${path.slice(0, -'.svg'.length)}.json`)))).toEqual([])
  })
})
