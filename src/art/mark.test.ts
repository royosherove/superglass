import { describe, expect, it } from 'vitest'
import { CONCEPTS, SHIPPED_PACKS } from '../model/defaults'
import { markOf } from './mark'
import { parseArtwork, serializeArtwork } from './parse'
import type { Artwork } from './parse'
import { artworkFor, loadOfficialArt, officialConceptIds } from './registry'
import { filesOfSet } from './testing/setFiles'
import { filesHeldBy } from './testing/setSizes'
import { fallbackTile } from './tile'

/** Every picture file of a pack, by its name without the ending, parsed. */
function filesOf(pack: string): Array<{ name: string; artwork: Artwork }> {
  const files = filesOfSet(pack)
  return Object.keys(files)
    .sort()
    .map((name) => ({ name, artwork: parseArtwork(files[name]).artwork as Artwork }))
}

/** A picture shape of "Icon tiles" that names no concept with an official picture: the file alone decides. */
const tile = (artwork: Artwork) => markOf({ kind: 'art', art: 'tiles/a-picture-of-the-pack' }, artwork)
const named = (name: string) => filesOf('tiles').find((file) => file.name === name)?.artwork as Artwork

describe('which pictures have a mark', () => {
  it('"Icon tiles": all the files but two, each in one colour; Person and Traces draw none', () => {
    const files = filesOf('tiles')
    expect(files).toHaveLength(filesHeldBy('tiles'))
    const without = files.filter((file) => tile(file.artwork) === null).map((file) => file.name)
    expect(without).toEqual(['person', 'traces'])
  })

  it('"Icon tiles": the line of a see-through body or of a plate, drawn apart from it, and the inner line of a tile that says its mark are no part of the mark; every other element of no role is', () => {
    const linesApart = filesOf('tiles').flatMap((file) => {
      const mark = tile(file.artwork)
      const apart = file.artwork.elements.filter((e) => e.role === 'detail' && !mark?.elements.includes(e))
      return mark && apart.length > 0 ? [`${file.name}: ${apart.length}`] : []
    })
    // A tile that the tile maker wrote says its mark, the glyph: its inner line stays the tile's, as in a tile made at run time (below).
    // The ids of the pack "Data platforms" share no beginning: they are read from the pack. Its five plain tables and its zone have no tile.
    const ofDataPlatforms = new Set(SHIPPED_PACKS.find((pack) => pack.id === 'data-platforms')?.shapes.map((shape) => shape.id))
    const byBeginning = CONCEPTS.filter((concept) => concept.id.startsWith('abstract-') || concept.id.startsWith('open-factory-') || (concept.id.startsWith('net-') && concept.kind !== 'zone') || concept.id.startsWith('programs-') || concept.id.startsWith('data-parts-') || concept.id.startsWith('identity-parts-') || concept.id.startsWith('business-apps-') || (ofDataPlatforms.has(concept.id) && !concept.plain && concept.kind !== 'zone')).map((concept) => concept.id)
    const made = [...byBeginning, 'gauge', 'metric', 'counter', 'rate', 'threshold', 'jira', 'linear', 'notion', 'e2b', 'grok-bot', 'meta-muse'].map((id) => `${id}: 1`)
    // Claude Code's sign says it is the mark (Claude Platform is that picture): the keys under the screen stay the tile's.
    // So do the signs of Gemini CLI, ChatGPT Desktop, VS Code with Copilot and Cursor: the keys, and the line and the three dots at the head of a window, stay the tile's.
    expect([...linesApart].sort()).toEqual([...made, 'chatgpt-desktop: 2', 'claude-code: 1', 'claude-platform: 1', 'cursor: 2', 'ephemeral-agent: 2', 'gemini-cli: 1', 'preview-environment: 2', 'service-twin: 1', 'vscode-copilot: 2'].sort())
  })

  it('the Ephemeral agent, first on the rail of AI factory: its hourglass is the mark, on the dark plate', () => {
    const mark = tile(named('ephemeral-agent'))
    expect(mark).toMatchObject({ colour: '#d0f3de' })
    expect([mark?.elements.length, mark?.plates.length, mark?.onPlate.size]).toEqual([1, 1, 1])
  })

  // name: [the sign's ink, the pictures with no sign]. "Schematic": none; the four whose edge is a dashed line of
  // its own beside a body with no line (two sessions, a preview, a short memory) have the navy sign as the rest.
  const SIGNED: Record<string, [string, number]> = { notation: ['#ffffff', 3], slate: ['#ffffff', 0], schematic: ['#10233f', 0] }

  it.each(Object.entries(SIGNED))('"%s": the sign in the theme\'s one ink is the mark, and the whole tile beside it the ground', (pack, [ink, unsigned]) => {
    const marks = filesOf(pack).map((file) => ({ file, mark: markOf({ kind: 'art', art: `${pack}/a-picture-of-the-pack` }, file.artwork) }))
    expect(marks).toHaveLength(filesHeldBy(pack))
    expect(marks.filter(({ mark }) => mark !== null)).toHaveLength(filesHeldBy(pack))
    expect(marks.filter(({ mark }) => mark !== null && mark.elements.length > 0)).toHaveLength(filesHeldBy(pack) - unsigned)
    for (const { file, mark } of marks) {
      if (!mark) continue
      expect([mark.colour, mark.plates, mark.onPlate.size], file.name).toEqual([ink, [], 0])
      for (const element of mark.elements) expect([element.role, element.fill ?? ink, element.stroke ?? ink], file.name).toEqual(['detail', ink, ink])
      expect([...mark.ground, ...mark.elements].sort(), file.name).toEqual([...file.artwork.elements].sort())
      // Nothing of the ground is drawn in the sign's ink alone: what is left to it is the tile.
      expect(mark.ground.filter((e) => e.role === 'detail' && [e.fill, e.stroke].every((c) => c === null || c === ink)), file.name).toEqual([])
    }
  })

  it('"Notation": Agent, Conversation and Person have no sign: their mark is the whole tile as the ground and no element', () => {
    const marks = filesOf('notation').map((file) => ({ file, mark: markOf({ kind: 'art', art: 'notation/a-picture-of-the-pack' }, file.artwork) }))
    const unsigned = marks.filter(({ mark }) => mark?.elements.length === 0)
    expect(unsigned.map(({ file }) => file.name)).toEqual(['agent', 'conversation', 'person'])
    for (const { file, mark } of unsigned) expect(mark?.ground, file.name).toEqual(file.artwork.elements)
  })

  it('"Pictograms", "Factory floor" and "Silhouettes": none, by the id of their shape theme', () => {
    // A concept that is drawn with its maker's picture in every theme is not the pack's to answer for.
    const makers = new Set(officialConceptIds())
    for (const pack of ['pictograms', 'factory-floor', 'silhouettes']) {
      const files = filesOf(pack)
      expect(files, pack).toHaveLength(filesHeldBy(pack))
      const marked = files.filter((file) => !makers.has(file.name) && markOf({ kind: 'art', art: `${pack}/${file.name}` }, file.artwork) !== null)
      expect(marked.map((file) => file.name), pack).toEqual([])
    }
    // The id decides, not the file: a tile's own artwork under another theme's id has no mark either.
    expect(markOf({ kind: 'art', art: 'pictograms/model' }, named('model'))).toBeNull()
  })

  it("a maker's official picture: its square is the ground and its sign the mark, white in all 303, in every picture theme", async () => {
    await loadOfficialArt()
    const pictures = new Set<Artwork>()
    for (const concept of officialConceptIds()) {
      for (const theme of ['tiles', 'slate']) {
        const node = { kind: 'art', art: `${theme}/${concept}` } as const
        const picture = artworkFor(node) as Artwork
        pictures.add(picture)
        const mark = markOf(node, picture)
        expect(mark?.ground, node.art).toEqual([picture.elements[0]])
        expect(mark?.ground[0].fill, node.art).toBe(picture.bodyFill)
        expect(mark?.elements, node.art).toEqual(picture.elements.slice(1))
        expect(mark?.elements.length, node.art).toBeGreaterThan(0)
        expect([mark?.colour, mark?.plates, mark?.onPlate.size], node.art).toEqual(['#ffffff', [], 0])
      }
    }
    expect(pictures.size).toBe(303)
  })

  it("a maker's picture whose file has not come yet: the square alone is its ground, and the sign to come is white", () => {
    const node = { kind: 'art', art: 'tiles/aws-braket' } as const
    const whole = artworkFor({ art: 'tiles/aws-lambda' }) as Artwork
    const square: Artwork = { ...whole, elements: whole.elements.slice(0, 1) }
    expect(markOf(node, square)).toEqual({ elements: [], colour: '#ffffff', plates: [], onPlate: new Set(), ground: square.elements })
  })

  it('the ground of a tile is its body', () => {
    for (const name of ['model', 'agent', 'bedrock']) {
      const picture = named(name)
      expect(tile(picture)?.ground, name).toEqual(picture.elements.filter((e) => e.role === 'body'))
    }
  })

  it('none for a shape that is no picture, a missing picture, a picture of a set from outside and one with no body', () => {
    const model = named('model')
    expect(markOf({ kind: 'roundedBox' }, model)).toBeNull()
    expect(markOf({ kind: 'art', art: 'tiles/model' }, null)).toBeNull()
    expect(markOf({ kind: 'art', art: 'x-brought/model' }, model)).toBeNull()
    const bodiless: Artwork = { ...model, elements: model.elements.map((e) => ({ ...e, role: 'detail' as const })) }
    expect(tile(bodiless)).toBeNull()
  })

  describe('a picture a person brought in', () => {
    const OWN = (lines: string) =>
      parseArtwork(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="0" y="0" width="100" height="100" fill="#2fc55e" data-role="body"/>${lines}</svg>`).artwork as Artwork
    const own = (artwork: Artwork) => markOf({ kind: 'art', artSvg: '<svg/>' }, artwork)

    it('whose lines are one colour beside its body: they are its mark, as on an Icon tile', () => {
      const picture = OWN('<path d="M20 20H80" fill="none" stroke="#141b2d"/><circle cx="50" cy="60" r="10" fill="#141b2d"/>')
      expect(own(picture)).toEqual({ elements: picture.elements.slice(1), colour: '#141b2d', plates: [], onPlate: new Set(), ground: [picture.elements[0]] })
    })

    it('whose lines are several colours: none, unless the picture says which is its mark', () => {
      const lines = '<path d="M20 20H80" fill="none" stroke="#141b2d"/><path d="M20 40H80" fill="none" stroke="#ffffff"'
      expect(own(OWN(`${lines}/>`))).toBeNull()
      const said = OWN(`${lines} data-role="mark"/>`)
      // The white line is the mark; the dark one, of no role, is the tile's own line and goes with the ground.
      expect(own(said)).toMatchObject({ elements: [said.elements[2]], colour: '#ffffff', ground: said.elements.slice(0, 2) })
    })
  })

  describe('the role "mark"', () => {
    const SAID = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="0" y="0" width="100" height="100" fill="#2fc55e" data-role="body"/><path d="M20 20H80" fill="none" stroke="#ffffff" data-role="mark"/></svg>'

    it('is read, written and read again as itself', () => {
      const picture = parseArtwork(SAID).artwork as Artwork
      expect(picture.elements.map((e) => e.role)).toEqual(['body', 'mark'])
      expect(serializeArtwork(picture)).toContain('data-role="mark"')
      expect(parseArtwork(serializeArtwork(picture)).artwork).toEqual(picture)
    })

    it('a tile made at run time says its glyph is its mark: the inner line, a second colour, goes with the ground', () => {
      const withTile = CONCEPTS.filter((concept) => concept.glyph !== undefined && concept.kind !== 'zone')
      expect(withTile.length).toBeGreaterThan(40)
      for (const concept of withTile) {
        const made = parseArtwork(fallbackTile(concept) as string).artwork as Artwork
        const [body, inner, glyph] = made.elements
        expect(inner.stroke, concept.id).not.toBe(glyph.stroke)
        expect(markOf({ kind: 'art', art: `pictograms/${concept.id}` }, made), concept.id).toEqual({ elements: [glyph], colour: glyph.stroke, plates: [], onPlate: new Set(), ground: [body, inner] })
      }
    })

    it('says the mark in any shape theme of the app, also one with no rule of its own', () => {
      const picture = parseArtwork(SAID).artwork as Artwork
      for (const theme of ['tiles', 'slate', 'pictograms']) {
        expect(markOf({ kind: 'art', art: `${theme}/a-picture` }, picture)?.elements, theme).toEqual([picture.elements[1]])
      }
    })
  })

  it('answers the same object for the same artwork', () => {
    const artwork = artworkFor({ art: 'tiles/model' }) as Artwork
    expect(markOf({ kind: 'art', art: 'tiles/model' }, artwork)).toBe(markOf({ kind: 'art', art: 'tiles/model' }, artwork))
  })
})

describe('the plates under a mark', () => {
  // A figure's head stands beside the mark; a chip's pins lie under the body the mark stands on.
  const FIGURES = ['developer', 'domain-owner', 'factory-engineer', 'human-in-the-loop', 'on-call', 'product-person', 'reviewer', 'user']
  const CHIPS = ['bedrock', 'embedding-model', 'inference-endpoint', 'llm-gateway', 'llm-inference', 'openrouter', 'sagemaker-endpoint']

  it('36 "Icon tiles" have one; of the 51 with a filled accent and a mark, eight are figures and seven are chips with none', () => {
    const marked = filesOf('tiles').filter((file) => tile(file.artwork) !== null)
    const withAccent = marked.filter((file) => file.artwork.elements.some((e) => e.role === 'accent' && e.fill))
    expect(withAccent).toHaveLength(51)
    const withoutPlate = withAccent.filter((file) => tile(file.artwork)?.plates.length === 0).map((file) => file.name)
    expect(withoutPlate).toEqual([...FIGURES, ...CHIPS].sort())
    expect(marked.filter((file) => (tile(file.artwork)?.plates.length ?? 0) > 0)).toHaveLength(36)
  })

  it.each(CHIPS)("%s: the pins, drawn under the body, are no plate though their box holds the mark's", (name) => {
    const chip = named(name)
    expect(chip.elements.slice(0, 2).map((e) => e.role)).toEqual(['accent', 'body'])
    const mark = tile(chip)
    expect(mark?.elements).toEqual(chip.elements.slice(2))
    expect([mark?.plates.length, mark?.onPlate.size]).toEqual([0, 0])
  })

  // name: [the mark's colour, its elements, the plates, the elements on a plate]
  const BY_HAND: Record<string, [string, number, number, number]> = {
    model: ['#141b2d', 1, 0, 0],
    agent: ['#141b2d', 1, 1, 1],
    // The sign says it is the mark and stands on the screen; the keys under the screen are the tile's.
    'claude-code': ['#ffffff', 1, 1, 1],
    'gemini-cli': ['#ffffff', 1, 1, 1],
    // The sign says it is the mark and stands on the window itself, which has no plate.
    'chatgpt-desktop': ['#ffffff', 1, 0, 0],
    'vscode-copilot': ['#ffffff', 1, 0, 0],
    cursor: ['#ffffff', 2, 0, 0],
    // The head is beside the mark, not under it.
    developer: ['#ffffff', 1, 0, 0],
    user: ['#ffffff', 1, 0, 0],
    decision: ['#141b2d', 2, 1, 2],
    'kill-switch': ['#e5383b', 1, 1, 1],
    // Of several accents only the one under the mark is its plate.
    'merge-queue': ['#141b2d', 1, 1, 1],
    'task-board': ['#141b2d', 1, 1, 1],
    orchestrator: ['#b7e2d4', 1, 1, 1],
  }

  it.each(Object.entries(BY_HAND))('%s', (name, [colour, elements, plates, onPlate]) => {
    const mark = tile(named(name))
    expect(mark).not.toBeNull()
    expect([mark?.colour, mark?.elements.length, mark?.plates.length, mark?.onPlate.size]).toEqual([colour, elements, plates, onPlate])
    for (const plate of mark?.plates ?? []) expect(plate.role).toBe('accent')
  })

  it("a robot's face is the plate its eyes stand on", () => {
    const agent = named('agent')
    const mark = tile(agent)
    expect(mark?.plates).toEqual([agent.elements[1]])
    expect([...(mark?.onPlate ?? [])]).toEqual([agent.elements[2]])
  })
})
