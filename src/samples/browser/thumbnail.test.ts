import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderSvg } from '../../export/svg'
import { drawingOfPictures, entriesOf, fillsNamed, idsOf, kite, lantern, ROSE_TO_NAVY, TEAL_TO_OCHRE } from '../../export/testing/lanterns'
import { scenariosOf } from '../../model/factory'
import { loadSample, SAMPLES } from '../index'
import { BLANK, exampleCards, loadThumbnails } from './catalog'
import { prepareInlineSvg, thumbnailMarkup } from './thumbnail'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('prepareInlineSvg', () => {
  const exported = [
    '<?xml version="1.0"?>',
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">',
    '  <title>My diagram</title>',
    '  <defs><clipPath id="clip"><rect width="10" height="10"/></clipPath><marker id="arrow"/></defs>',
    '  <g id="layer-1-workflow" data-name="Workflow">',
    '    <path d="M0 0L10 10" clip-path="url(#clip)" marker-end="url(#arrow)"/>',
    '    <use href="#clip"/><use xlink:href="#arrow"/><a href="#elsewhere">x</a>',
    '  </g>',
    '</svg>',
    '',
  ].join('\n')

  it('gives every id a prefix and rewrites the references to it', () => {
    const out = prepareInlineSvg(exported, 'ex-one')!
    expect(out).toContain('id="ex-one-layer-1-workflow"')
    expect(out).toContain('id="ex-one-clip"')
    expect(out).toContain('clip-path="url(#ex-one-clip)"')
    expect(out).toContain('marker-end="url(#ex-one-arrow)"')
    expect(out).toContain('<use href="#ex-one-clip"/>')
    expect(out).toContain('xlink:href="#ex-one-arrow"')
    // A reference to something outside the picture is not the thumbnail's to rename.
    expect(out).toContain('href="#elsewhere"')
    expect(out).not.toMatch(/\sid="(clip|arrow|layer-1-workflow)"/)
  })

  it('keeps two thumbnails of the same diagram apart', () => {
    const a = prepareInlineSvg(exported, 'ex-a')!
    const b = prepareInlineSvg(exported, 'ex-b')!
    const ids = (svg: string) => [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
    expect(ids(a).filter((id) => ids(b).includes(id))).toEqual([])
  })

  it('drops the title, so the card does not grow a second tooltip', () => {
    expect(prepareInlineSvg(exported, 'ex')).not.toContain('<title>')
  })

  it('starts at the svg element and hides it from assistive technology', () => {
    const out = prepareInlineSvg(exported, 'ex')!
    expect(out.startsWith('<svg aria-hidden="true" focusable="false" ')).toBe(true)
    expect(out.endsWith('</svg>')).toBe(true)
    expect(out).toContain('viewBox="0 0 200 100"')
  })

  it('leaves an svg without ids as it is, apart from the root attributes', () => {
    const plain = '<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>'
    expect(prepareInlineSvg(plain, 'ex')).toBe('<svg aria-hidden="true" focusable="false" viewBox="0 0 1 1"><path d="M0 0"/></svg>')
  })

  it('refuses anything that is not an svg document', () => {
    expect(prepareInlineSvg('', 'ex')).toBeNull()
    expect(prepareInlineSvg('<div>not a picture</div>', 'ex')).toBeNull()
    expect(prepareInlineSvg('</svg><svg>', 'ex')).toBeNull()
  })
})

describe('thumbnailMarkup', () => {
  const doc = loadSample('tiny')!

  it('asks the renderer for the diagram with some room around it', () => {
    const render = vi.fn(() => ({ svg: '<svg viewBox="0 0 1 1"></svg>' }))
    expect(thumbnailMarkup(doc, render, 'ex-tiny')).toContain('<svg')
    expect(render).toHaveBeenCalledTimes(1)
    const [drawn, options] = render.mock.calls[0] as unknown as [unknown, { padding: number }]
    expect(drawn).toBe(doc)
    expect(options.padding).toBeGreaterThan(0)
  })

  it('has no picture, and says why, when the renderer fails', () => {
    const failure = vi.spyOn(console, 'error').mockImplementation(() => {})
    const render = () => {
      throw new Error('boom')
    }
    expect(thumbnailMarkup(doc, render, 'ex-tiny')).toBeNull()
    expect(failure).toHaveBeenCalledTimes(1)
  })

  it('has no picture when the renderer returns something else than an svg', () => {
    expect(thumbnailMarkup(doc, () => ({ svg: 'nope' }), 'ex-tiny')).toBeNull()
  })
})

describe('the cards of the examples browser', () => {
  const cards = exampleCards()
  // The order itself is pinned once, in the kept list ../kept/examples.txt: here every example of the registry that is not for testing has its card.
  const examples = SAMPLES.filter((s) => !s.testing).map((s) => s.id)

  it('lists every example once in the registry’s order, the reference first, then a blank diagram, and none of the diagrams kept for testing', () => {
    expect(cards.map((c) => c.id)).toEqual([...examples, BLANK])
    // A card names the category of its example; the blank diagram is of none.
    expect(cards.filter((c) => c.category === null).map((c) => c.id)).toEqual([BLANK])
    expect(cards.find((c) => c.id === 'line-to-finish')).toMatchObject({
      name: 'A line to finish',
      description: 'A ticket line with three things left to fix. Open the panel under the drawing and fix them.',
      meta: '1 layer, 11 shapes',
      category: 'ai-factories',
    })
    const forTesting = SAMPLES.filter((s) => s.testing).map((s) => s.id)
    expect(forTesting).toEqual(['tiny', 'kitchen', 'art-test', 'loops', 'loops-nested', 'loops-play', 'loops-two-flows', 'loops-through'])
    for (const id of forTesting) expect(cards.some((c) => c.id === id), id).toBe(false)
  })

  it('has one card for every example, and the blank diagram', () => {
    expect(cards).toHaveLength(examples.length + 1)
    expect(cards.filter((c) => c.id !== BLANK)).toHaveLength(examples.length)
    expect(cards[0].id).toBe('agent-platform-2027')
    expect(cards[cards.length - 1].id).toBe(BLANK)
  })

  it('names every card like the diagram it opens, the mail and the alarm as the specification names them', () => {
    for (const card of cards) {
      if (card.id === BLANK) continue
      expect(loadSample(card.id)?.name, card.id).toBe(card.name)
    }
    expect(cards.find((c) => c.id === 'emails-filtered')?.name).toBe('Every email, filtered, answered')
    expect(cards.find((c) => c.id === 'alarm-at-night')?.name).toBe('An alarm at 2 a.m.')
    // The alarm fires at two, on its card as in its scenario.
    expect(cards.find((c) => c.id === 'alarm-at-night')?.description).toMatch(/^A production alarm at two in the morning/)
  })

  it('counts on a card only what its diagram has: a number of layers or of scenarios is the document\'s', () => {
    const NUMBERS: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 }
    /** The numbers a sentence gives of a thing: "eight layers", "a single layer", "9 scenarios". */
    const said = (sentence: string, thing: string): number[] =>
      [...sentence.toLowerCase().matchAll(new RegExp(`\\b(\\d+|[a-z]+)(?: single)? ${thing}s?\\b`, 'g'))]
        .map((match) => (/^\d+$/.test(match[1]) ? Number(match[1]) : NUMBERS[match[1]]))
        .filter((n): n is number => n !== undefined)
    let checked = 0
    for (const sample of SAMPLES) {
      const doc = loadSample(sample.id)
      if (!doc) continue
      for (const n of said(sample.description, 'layer')) {
        expect(n, `${sample.id}: layers`).toBe(doc.layers.length)
        checked++
      }
      for (const n of said(sample.description, 'scenario')) {
        expect(n, `${sample.id}: scenarios`).toBe(doc.factory?.scenarios?.length ?? 0)
        checked++
      }
    }
    // The reference, the delivery workflow twice, the software factory, the whiteboard, the shop and two for testing.
    expect(checked).toBeGreaterThanOrEqual(8)
    expect(said('A platform in eight layers, with six scenarios and a single layer of 3 scenarios.', 'layer')).toEqual([8, 1])
    expect(said('A platform in eight layers, with six scenarios and a single layer of 3 scenarios.', 'scenario')).toEqual([6, 3])
  })

  it('promises scenarios on the reference\'s card without counting them, and the reference has scenarios of its own', () => {
    const reference = SAMPLES.find((sample) => sample.id === 'agent-platform-2027')
    expect(reference?.description).toMatch(/ with scenarios that show its ideas\.$/)
    expect(reference?.description).not.toMatch(/\b(\d+|two|three|four|five|six|seven|eight|nine|ten) scenarios\b/)
    const doc = loadSample('agent-platform-2027')
    // More than the one every drawing plays: the built-in scenario comes after its own.
    expect(doc && scenariosOf(doc).length).toBeGreaterThan(1)
  })

  it('has a card for the shape pack, and none for a sample that is not listed', () => {
    expect(cards.find((c) => c.id === 'factory-pack')).toMatchObject({ name: 'Shape pack', background: '#0f2440' })
    expect(SAMPLES.find((s) => s.id === 'art-test')?.unlisted).toBe(true)
    expect(cards.some((c) => c.id === 'art-test')).toBe(false)
  })

  it('gives every card a name and a sentence, and every example its size', () => {
    for (const card of cards) {
      expect(card.name.length).toBeGreaterThan(0)
      expect(card.description).toMatch(/\.$/)
      if (card.id !== BLANK) expect(card.meta).toMatch(/^(\d+ phases?, )?\d+ layers?, \d+ shapes?(, \d+ diagrams? inside)?$/)
      expect(card.background).toMatch(/^#[0-9a-f]{6}$/)
    }
    expect(cards.find((c) => c.id === 'workflow-3d')?.meta).toBe('3 layers, 20 shapes, 3 diagrams inside')
    expect(cards.find((c) => c.id === 'dev-workflow')?.meta).toBe('1 layer, 20 shapes, 3 diagrams inside')
    expect(cards.find((c) => c.id === 'whiteboard-workflow')?.meta).toBe('3 layers, 25 shapes, 3 diagrams inside')
    expect(cards.find((c) => c.id === 'ai-software-factory')?.meta).toBe('4 layers, 42 shapes, 3 diagrams inside')
    expect(cards.find((c) => c.id === 'layered-system')?.meta).toMatch(/^3 layers, \d+ shapes$/)
    // An empty sheet has nothing to count.
    expect(cards.find((c) => c.id === BLANK)?.meta).toBe('')
  })

  it('shows each card on the background of its own diagram', () => {
    expect(cards.find((c) => c.id === 'workflow-3d')?.background).toBe('#f3f5f9')
    expect(cards.find((c) => c.id === 'layered-system')?.background).toBe('#0f2440')
    expect(cards.find((c) => c.id === 'ai-software-factory')?.background).toBe('#0f2440')
  })

  it('is worked out once', () => {
    expect(exampleCards()).toBe(cards)
  })
})

describe('thumbnails drawn by the real SVG exporter', () => {
  it('pictures every sample that has a card, with ids that do not clash between cards', async () => {
    const thumbnails = await loadThumbnails()
    const seen = new Set<string>()
    for (const sample of SAMPLES.filter((s) => !s.unlisted)) {
      const svg = thumbnails.get(sample.id)
      expect(svg, sample.id).toBeTruthy()
      expect(svg).toMatch(/^<svg aria-hidden="true"/)
      expect(svg).toContain('viewBox="')
      for (const match of svg!.matchAll(/\sid="([^"]+)"/g)) {
        expect(seen.has(match[1]), `${match[1]} appears once`).toBe(false)
        seen.add(match[1])
      }
    }
    expect(thumbnails.has(BLANK)).toBe(false)
    expect(thumbnails.has('art-test')).toBe(false)
  })

  it('pictures the example to finish: its eleven shapes and ten connectors on its blueprint, the gap before Staging left open', async () => {
    const svg = (await loadThumbnails()).get('line-to-finish') ?? ''
    expect(svg).toContain('fill="#0f2440"')
    const ids = [...svg.matchAll(/\sid="ex-line-to-finish-([^"]+)"/g)].map((match) => match[1])
    expect(ids.filter((id) => id.startsWith('shape-'))).toHaveLength(11)
    const connectors = ids.filter((id) => id.startsWith('connector-'))
    expect(connectors).toHaveLength(10)
    expect(connectors).toContain('connector-staging-to-production')
    expect(connectors.filter((id) => id.endsWith('-to-staging'))).toEqual([])
    // Wider than it is high: one line, west to east.
    const [, , width, height] = (svg.match(/viewBox="([^"]+)"/)?.[1] ?? '').split(' ').map(Number)
    expect(width).toBeGreaterThan(height * 3)
  })

  it('draws them once and hands out the same pictures afterwards', async () => {
    expect(await loadThumbnails()).toBe(await loadThumbnails())
  })
})

describe('two cards of one drawing whose pictures run, side by side in one page', () => {
  it('share no id, and each fill names a gradient of its own card', () => {
    const doc = drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE) }, { text: kite(TEAL_TO_OCHRE) }])
    const scopes = ['ex-first', 'ex-second']
    const cards = scopes.map((scope) => thumbnailMarkup(doc, renderSvg, scope) ?? '')
    const ids = cards.flatMap(idsOf)
    expect(new Set(ids).size).toBe(ids.length)
    cards.forEach((card, at) => {
      const [rose, teal] = [`${scopes[at]}-run-fill`, `${scopes[at]}-run-fill-2`]
      expect(entriesOf(card).map(({ id }) => id)).toEqual([rose, teal])
      expect(fillsNamed(card)).toEqual([rose, teal, teal])
    })
  })
})
