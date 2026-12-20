import { describe, expect, it, vi } from 'vitest'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { ART_LIMITS, parseArtwork, plainMarkup, readArtwork, serializeArtwork } from './parse'
import type { ArtElement, ParsedArtwork } from './parse'
import { middleOf, RUN_LIMITS } from './run'
import type { Run } from './run'

/** A fill that names a gradient of its picture: what the reader keeps of it, what it says, and what the writer writes. */

const svg = (inner: string): string => `<svg viewBox="0 0 100 40">${inner}</svg>`
const stop = (offset: string, colour: string): string => `<stop offset="${offset}" stop-color="${colour}"/>`
const RED_TO_BLUE = stop('0', '#ff0000') + stop('1', '#0000ff')
const ALONG = 'gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0"'
const gradient = (id: string, says = ALONG, stops = RED_TO_BLUE): string => `<linearGradient id="${id}" ${says}>${stops}</linearGradient>`
const rect = (fill: string, rest = ''): string => `<rect width="100" height="40" fill="${fill}"${rest}/>`

const RUN: Run = { kind: 'linear', x1: 0, y1: 0, x2: 100, y2: 0, stops: [{ offset: 0, color: '#ff0000' }, { offset: 1, color: '#0000ff' }] }
const MIDDLE = middleOf(RUN)
const BLACK = '#000000'
const BLACK_SAID = 'A <rect> element had a fill that is not a hex colour; black was used.'
const notReadSaid = (used: string): string => `A <rect> element had a fill that names a gradient past the first ${ART_LIMITS.elements}, which was not read; ${used} was used.`
const NO_UNITS = 'A gradient without gradientUnits="userSpaceOnUse"'
const BORROWS_FAR_SAID = 'A gradient that borrows its stops through more than 5 others is not followed; it paints nothing.'
const middleUsed = (what: string): string => `${what} is not kept; its middle colour was used.`

function read(inner: string): { elements: ArtElement[]; problems: string[] } {
  const { artwork, problems } = parseArtwork(svg(inner))
  return { elements: artwork?.elements ?? [], problems }
}

const written = (inner: string): string => serializeArtwork(parseArtwork(svg(inner)).artwork!)

/** Everything the writer may write: its own words, numbers, colours of six digits and g with a number. */
const NUMBER = '-?\\d+(\\.\\d+)?'
const WRITTEN = new RegExp(
  '^<svg xmlns="http://www\\.w3\\.org/2000/svg" viewBox="0 0 \\d+ \\d+">\\n' +
    `(  <defs>\\n(    <linearGradient id="g\\d+" gradientUnits="userSpaceOnUse" x1="${NUMBER}" y1="${NUMBER}" x2="${NUMBER}" y2="${NUMBER}">` +
    `(<stop offset="${NUMBER}" stop-color="#[0-9a-f]{6}"/>){2,8}</linearGradient>\\n)+  </defs>\\n)?` +
    '(  <rect width="100" height="40" fill="(url\\(#g\\d+\\)|#[0-9a-f]{6}|none)"( stroke="#[0-9a-f]{6}" stroke-width="1" stroke-linecap="round" stroke-linejoin="round")?( data-role="body")?/>\\n)+</svg>\\n$',
)

describe('a fill that names a gradient of its picture', () => {
  it('stands in the middle colour of the gradient, keeps how it runs and says nothing', () => {
    const { elements, problems } = read(`<defs>${gradient('a')}</defs>${rect('url(#a)')}`)
    expect(problems).toEqual([])
    expect(elements).toHaveLength(1)
    expect(elements[0].fill).toBe(MIDDLE)
    expect(MIDDLE).not.toBe(BLACK)
    expect(elements[0].run).toEqual(RUN)
    expect(parseArtwork(svg(`<defs>${gradient('a')}</defs>${rect('url(#a)')}`)).artwork?.bodyFill).toBe(MIDDLE)
  })

  it('is written as one defs with the gradient named g1, and that text reads back as itself', () => {
    const text = written(`<defs>${gradient('paint0_linear')}</defs>${rect('url(#paint0_linear)')}`)
    expect(text).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40">\n' +
        '  <defs>\n' +
        '    <linearGradient id="g1" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff"/></linearGradient>\n' +
        '  </defs>\n' +
        '  <rect width="100" height="40" fill="url(#g1)" data-role="body"/>\n' +
        '</svg>\n',
    )
    const again = parseArtwork(text)
    expect(again.problems).toEqual([])
    expect(again.artwork).toEqual(parseArtwork(svg(`<defs>${gradient('a')}</defs>${rect('url(#a)')}`)).artwork)
    expect(serializeArtwork(again.artwork!)).toBe(text)
  })

  it('reads numbers the way it writes them', () => {
    const rough = gradient('a', 'gradientUnits="userSpaceOnUse" x1="0.00049" y1="-3.14159" x2="99.9996" y2="1e1"', stop('12.3456%', '#F00') + stop('.5', '#00f'))
    const first = parseArtwork(svg(`${rough}${rect('url(#a)')}`))
    expect(first.problems).toEqual([])
    expect(first.artwork!.elements[0].run).toEqual({ kind: 'linear', x1: 0, y1: -3.142, x2: 100, y2: 10, stops: [{ offset: 0.123, color: '#ff0000' }, { offset: 0.5, color: '#0000ff' }] })
    const text = serializeArtwork(first.artwork!)
    expect(parseArtwork(text).artwork).toEqual(first.artwork)
    expect(serializeArtwork(parseArtwork(text).artwork!)).toBe(text)
  })

  it('leaves a picture with no gradient the object and the text that it was', () => {
    const { artwork, problems } = parseArtwork(svg(`${rect('#00ff00')}<circle cx="5" cy="5" r="3" fill="#0000ff" stroke="#111111"/>`))
    expect(problems).toEqual([])
    for (const element of artwork!.elements) expect(Object.keys(element)).not.toContain('run')
    expect(serializeArtwork(artwork!)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40">\n' +
        '  <rect width="100" height="40" fill="#00ff00" data-role="body"/>\n' +
        '  <circle cx="5" cy="5" r="3" fill="#0000ff" stroke="#111111" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>\n' +
        '</svg>\n',
    )
  })

  it('takes SVG own default for an end that is not said: nought, and the whole width for x2', () => {
    const { elements, problems } = read(`${gradient('a', 'gradientUnits="userSpaceOnUse"')}${rect('url(#a)')}`)
    expect(problems).toEqual([])
    expect(elements[0].run).toEqual(RUN)
  })

  it('is tied whether it stands in a defs or not, quoted or not, before its use or after it', () => {
    const quote = String.fromCodePoint(39)
    for (const inner of [
      `${gradient('a')}${rect('url(#a)')}`,
      `${rect('url(#a)')}<defs>${gradient('a')}</defs>`,
      `${rect('#00ff00').repeat(ART_LIMITS.elements + 5).replace('#00ff00', 'url(#a)')}${gradient('a')}`,
      `<defs>${gradient('a')}</defs>${rect(`url(${quote}#a${quote})`)}`,
      `<defs>${gradient('a')}</defs>${rect('URL( #a ) #00ff00')}`,
      `<DEFS><LINEARGRADIENT ID="a" GRADIENTUNITS="userSpaceOnUse" X2="100">${RED_TO_BLUE}</LINEARGRADIENT></DEFS>${rect('url(#a)')}`,
    ]) {
      const { elements } = read(inner)
      expect(elements[0].fill, inner.slice(0, 80)).toBe(MIDDLE)
      expect(elements[0].run, inner.slice(0, 80)).toEqual(RUN)
    }
    expect(read(`<defs>${gradient('a')}</defs>${rect(`url("#a")`).replace(/fill="([^>]*)"\/>/, "fill='$1'/>")}`).elements[0].run).toEqual(RUN)
  })

  it('takes the first gradient of a name', () => {
    const { elements } = read(`${gradient('a')}${gradient('a', ALONG, stop('0', '#00ff00') + stop('1', '#ffff00'))}${rect('url(#a)')}`)
    expect(elements[0].run).toEqual(RUN)
  })

  it('writes no gradient that nothing uses, and says nothing of it', () => {
    const { problems } = read(`<defs>${gradient('a')}<radialGradient id="b" fx="1">${stop('0', 'red')}</radialGradient></defs>${rect('#00ff00')}`)
    expect(problems).toEqual([])
    expect(written(`<defs>${gradient('a')}${gradient('b')}</defs>${rect('#00ff00')}`)).not.toContain('defs')
    expect(written(`<defs>${gradient('a')}${gradient('b', ALONG, stop('0', '#00ff00') + stop('1', '#ffff00'))}</defs>${rect('url(#b)')}`).match(/<linearGradient /g)).toHaveLength(1)
  })

  it('writes two that are alike once, and numbers the others by their first use', () => {
    const green = stop('0', '#00ff00') + stop('1', '#ffff00')
    const text = written(`<defs>${gradient('a', ALONG, green)}${gradient('b')}${gradient('c')}</defs>${rect('url(#c)')}${rect('url(#a)')}${rect('url(#b)')}`)
    expect(text.match(/<linearGradient id="g\d+"/g)).toEqual(['<linearGradient id="g1"', '<linearGradient id="g2"'])
    expect(text.match(/fill="[^"]*"/g)).toEqual(['fill="url(#g1)"', 'fill="url(#g2)"', 'fill="url(#g1)"'])
    expect(text.indexOf('#ff0000')).toBeLessThan(text.indexOf('#00ff00'))
    expect(text).toMatch(WRITTEN)
  })

  it('writes one colour where the colour of the element is no longer the middle of its run', () => {
    const { artwork } = parseArtwork(svg(`${gradient('a')}${rect('url(#a)')}${rect('url(#a)')}`))
    artwork!.elements[0].fill = '#00ff00'
    artwork!.elements[1].fill = MIDDLE.toUpperCase()
    const text = serializeArtwork(artwork!)
    expect(text.match(/fill="[^"]*"/g)).toEqual(['fill="#00ff00"', 'fill="url(#g1)"'])
    expect(serializeArtwork(parseArtwork(text).artwork!)).toBe(text)
  })

  it('writes one colour for a run that a reader would not keep, so that what is written reads back as itself', () => {
    const { artwork } = parseArtwork(svg(`${gradient('a')}${rect('url(#a)')}`))
    const [element] = artwork!.elements
    for (const run of [
      { kind: 'radial', cx: 50, cy: 20, r: 20, stops: RUN.stops },
      { ...RUN, x2: 0 },
      { ...RUN, stops: RUN.stops.slice(0, 1) },
    ] satisfies Run[]) {
      const text = serializeArtwork({ ...artwork!, elements: [{ ...element, run, fill: middleOf(run) }] })
      expect(text).not.toContain('defs')
      expect(text).toContain(`fill="${middleOf(run)}"`)
    }
  })
})

describe('the name of a gradient is tied and forgotten', () => {
  const less = String.fromCodePoint(60)
  const apostrophe = String.fromCodePoint(39)
  const tied = ['__proto__', 'constructor', 'hasOwnProperty', 'g7', 'a.b:c-d', 'n'.repeat(100_000)]
  const loose = [`it${apostrophe}s`, `a${less}script`, 'a b', 'a)b', '']

  it.each(tied.map((name) => [name.slice(0, 20), name]))('a gradient named %s is tied, and the name is nowhere in what is written', (_, name) => {
    const { artwork, problems } = parseArtwork(svg(`<defs>${gradient(name)}</defs>${rect(`url(#${name})`)}`))
    expect(problems).toEqual([])
    expect(artwork!.elements[0].run).toEqual(RUN)
    const text = serializeArtwork(artwork!)
    expect(text).toMatch(WRITTEN)
    expect(text).not.toContain(name)
    expect(JSON.stringify(artwork)).not.toContain(name)
  })

  it.each(loose.map((name) => [name, name]))('a name that no plain url can say (%s) ties nothing, and is nowhere in what is written', (_, name) => {
    const { artwork, problems } = parseArtwork(svg(`<defs>${gradient(name)}</defs>${rect(`url(#${name})`)}${rect('#00ff00')}`))
    const text = serializeArtwork(artwork!)
    expect(text).toMatch(WRITTEN)
    expect(text).not.toContain('defs')
    if (name) expect(`${text}${JSON.stringify(artwork)}${problems.join('')}`).not.toContain(name)
  })

  it.each([
    ['an address', 'url(https://paint.example/p.svg#a)', BLACK, [BLACK_SAID]],
    ['an address in quotes', `url(${apostrophe}https://paint.example/p.svg#a${apostrophe})`, BLACK, [BLACK_SAID]],
    ['a name that is no gradient of the picture', 'url(#nobody)', BLACK, [BLACK_SAID]],
    ['the name of a shape', 'url(#shape)', BLACK, [BLACK_SAID]],
    ['a name that is not closed', 'url(#a', BLACK, [BLACK_SAID]],
    ['no name', 'url(#)', BLACK, [BLACK_SAID]],
    ['two names', 'url(#a) url(#a)', MIDDLE, []],
    ['a name that is no gradient, with a colour after it', 'url(#nobody) #0F0', '#00ff00', []],
    ['a name that is no gradient, with none after it', 'url(#nobody) none', null, []],
    ['a name that is no gradient, with a word after it', 'url(#nobody) red', BLACK, [BLACK_SAID]],
  ] as const)('a fill that says %s is what it was', (_, fill, colour, says) => {
    const { elements, problems } = read(`<defs>${gradient('a')}</defs><rect id="shape" width="5" height="5" fill="#111111"/>${rect(fill, ' stroke="#222222"')}`)
    expect(elements[1].fill).toBe(colour)
    expect(problems).toEqual(says)
    if (colour !== MIDDLE) expect(elements[1].run).toBeUndefined()
    expect(written(`<defs>${gradient('a')}</defs>${rect(fill, ' stroke="#222222"')}`)).not.toMatch(/paint|example|nobody|shape/)
  })

  it('gives a line that names a gradient no line, as before', () => {
    const { elements, problems } = read(`<defs>${gradient('a')}</defs>${rect('#00ff00', ' stroke="url(#a)"')}`)
    expect(elements[0].stroke).toBeNull()
    expect(elements[0].run).toBeUndefined()
    expect(problems).toEqual(['A <rect> element had a stroke that is not a hex colour; it has no stroke.'])
  })
})

describe('a gradient that is not kept is its middle colour and one sentence, never black', () => {
  const radial = `<radialGradient id="a" gradientUnits="userSpaceOnUse" cx="50" cy="20" r="20">${RED_TO_BLUE}</radialGradient>`
  it.each([
    ['is radial', radial, middleUsed('A <radialGradient>')],
    ['runs in the box of its element', gradient('a', 'x1="0%" x2="100%"'), middleUsed('A gradient without gradientUnits="userSpaceOnUse"')],
    ['says the box by name', gradient('a', 'gradientUnits="objectBoundingBox"'), middleUsed('A gradient without gradientUnits="userSpaceOnUse"')],
    ['is moved', gradient('a', `${ALONG} gradientTransform="rotate(45)"`), middleUsed('A gradient with a gradientTransform')],
    ['repeats', gradient('a', `${ALONG} spreadMethod="repeat"`), middleUsed('A gradient with a spreadMethod')],
    ['borrows', `<linearGradient id="b">${RED_TO_BLUE}</linearGradient><linearGradient id="a" ${ALONG} xlink:href="#b"/>`, middleUsed('A gradient that borrows from another (href)')],
    ['has an end that is no number', gradient('a', 'gradientUnits="userSpaceOnUse" x2="wide"'), middleUsed(`A gradient whose x1, y1, x2 or y2 is not a number within ${RUN_LIMITS.reach}`)],
    ['has an end too large to be a number', gradient('a', 'gradientUnits="userSpaceOnUse" x2="1e999"'), middleUsed(`A gradient whose x1, y1, x2 or y2 is not a number within ${RUN_LIMITS.reach}`)],
    ['has an end out of reach', gradient('a', 'gradientUnits="userSpaceOnUse" x2="-10000.5"'), middleUsed(`A gradient whose x1, y1, x2 or y2 is not a number within ${RUN_LIMITS.reach}`)],
    ['has an end in percent', gradient('a', 'gradientUnits="userSpaceOnUse" x2="50%"'), middleUsed(`A gradient whose x1, y1, x2 or y2 is not a number within ${RUN_LIMITS.reach}`)],
    ['has no length', gradient('a', 'gradientUnits="userSpaceOnUse" x1="5" y1="5" x2="5.0001" y2="5"'), middleUsed('A gradient of no length')],
  ])('a gradient that %s', (_, defs, sentence) => {
    const { elements, problems } = read(`<defs>${defs}</defs>${rect('url(#a)')}${rect('url(#a)')}`)
    expect(elements.map((element) => element.fill)).toEqual([MIDDLE, MIDDLE])
    expect(elements.map((element) => element.run)).toEqual([undefined, undefined])
    expect(problems).toEqual([sentence])
    const text = written(`<defs>${defs}</defs>${rect('url(#a)')}`)
    expect(text).toMatch(WRITTEN)
    expect(text).not.toContain('defs')
    expect(parseArtwork(text).problems).toEqual([])
  })

  it('spreadMethod="pad" is how every run is drawn, and is kept', () => {
    expect(read(`${gradient('a', `${ALONG} spreadMethod="pad"`)}${rect('url(#a)')}`)).toMatchObject({ elements: [{ run: RUN }], problems: [] })
  })

  it('follows a borrowed list of stops for the middle colour, and a ring of borrowing ends', () => {
    const chain = `<linearGradient id="a" href="#b"/><linearGradient id="b" xlink:href="#c"/><linearGradient id="c">${RED_TO_BLUE}</linearGradient>`
    expect(read(`${chain}${rect('url(#a)')}`).elements[0].fill).toBe(MIDDLE)
    const ring = read(`<linearGradient id="a" href="#b"/><linearGradient id="b" href="#a"/>${rect('url(#a)', ' stroke="#222222"')}`)
    expect(ring.elements[0].fill).toBeNull()
    expect(ring.problems).toEqual(['A gradient with no <stop> paints nothing.'])
  })

  /** Gradients n0, n1 and so on, each borrowing from the next; the last has `stops`. */
  const borrowing = (count: number, stops: string): string =>
    Array.from({ length: count }, (_, at) => (at < count - 1 ? `<linearGradient id="n${at}" href="#n${at + 1}"/>` : `<linearGradient id="n${at}">${stops}</linearGradient>`)).join('')

  it('follows stops that are five gradients away; six away it says that it borrows too far, not that there is no stop', () => {
    expect(read(`${borrowing(6, RED_TO_BLUE)}${rect('url(#n0)')}`)).toMatchObject({ elements: [{ fill: MIDDLE }], problems: [middleUsed(NO_UNITS)] })
    const far = read(`${borrowing(7, RED_TO_BLUE)}${rect('url(#n0)', ' stroke="#222222"')}${rect('url(#n1)')}`)
    expect(far.elements.map((element) => element.fill)).toEqual([null, MIDDLE])
    expect(far.problems).toEqual([BORROWS_FAR_SAID, middleUsed(NO_UNITS)])
  })

  it('a chain that ends in a gradient of no stop, in a name of nothing or in a ring says that no stop paints nothing, however long it is', () => {
    const nothing = ['A gradient with no <stop> paints nothing.']
    const stroked = rect('url(#n0)', ' stroke="#222222"')
    expect(read(`${borrowing(4, '')}${stroked}`).problems).toEqual(nothing)
    expect(read(`<linearGradient id="n0" href="#nobody"/>${stroked}`).problems).toEqual(nothing)
    expect(read(`<linearGradient id="n0" href="#n1"/><linearGradient id="n1" href="#n2"/><linearGradient id="n2" href="#n1"/>${stroked}`).problems).toEqual(nothing)
    expect(read(`<linearGradient id="n0" href="#n0"/>${stroked}`).problems).toEqual(nothing)
    expect(read(`${borrowing(40, '')}${stroked}`).problems).toEqual([BORROWS_FAR_SAID])
  })
})

describe('the stops of a gradient', () => {
  const hues = ['#000000', '#200000', '#400000', '#600000', '#800000', '#a00000', '#c00000', '#e00000', '#ff0000', '#ff2000']
  const many = (count: number): string => hues.slice(0, count).map((hue, at) => stop(String(at / 10), hue)).join('')

  it('keeps eight, drops the ninth and says so once', () => {
    const { elements, problems } = read(`${gradient('a', ALONG, many(10))}${rect('url(#a)')}`)
    expect(elements[0].run?.stops.map((kept) => kept.color)).toEqual(hues.slice(0, RUN_LIMITS.maxStops))
    expect(problems).toEqual([`A gradient keeps ${RUN_LIMITS.maxStops} colours; later ones were dropped.`])
    expect(read(`${gradient('a', ALONG, many(RUN_LIMITS.maxStops))}${rect('url(#a)')}`).problems).toEqual([])
  })

  it('one stop is that colour, with no word', () => {
    expect(read(`${gradient('a', ALONG, stop('0.2', '#00ff00'))}${rect('url(#a)')}`)).toMatchObject({ elements: [{ fill: '#00ff00' }], problems: [] })
    expect(read(`${gradient('a', ALONG, stop('0.2', '#00ff00'))}${rect('url(#a)')}`).elements[0].run).toBeUndefined()
  })

  it('no stop paints nothing, and says so', () => {
    const { elements, problems } = read(`<linearGradient id="a" ${ALONG}/>${rect('url(#a)', ' stroke="#222222"')}`)
    expect(elements[0].fill).toBeNull()
    expect(problems).toEqual(['A gradient with no <stop> paints nothing.'])
  })

  it('a colour that is no hex colour is black, and said; a stop with no colour is black, as SVG has it', () => {
    const named = read(`${gradient('a', ALONG, stop('0', 'red') + stop('1', 'rgb(0,0,255)') + '<stop offset="1" stop-color="#ffffff"/>')}${rect('url(#a)')}`)
    expect(named.elements[0].run?.stops.map((kept) => kept.color)).toEqual([BLACK, BLACK, '#ffffff'])
    expect(named.problems).toEqual(['A <stop> had a colour that is not a hex colour; black was used.'])
    const bare = read(`${gradient('a', ALONG, '<stop offset="0"/>' + stop('1', '#fff'))}${rect('url(#a)')}`)
    expect(bare.elements[0].run?.stops).toEqual([{ offset: 0, color: BLACK }, { offset: 1, color: '#ffffff' }])
    expect(bare.problems).toEqual([])
  })

  it('reads a stop as opaque, and says so where it was not', () => {
    const faint = read(`${gradient('a', ALONG, '<stop offset="0" stop-color="#ff0000" stop-opacity="0.2"/><stop offset="1" stop-color="#0000ff" stop-opacity="1"/>')}${rect('url(#a)')}`)
    expect(faint.elements[0].run).toEqual(RUN)
    expect(faint.problems).toEqual(['A <stop> had a stop-opacity; it is read as opaque.'])
  })

  it('says what a gradient or a stop holds that the format has no word for, once it is used', () => {
    const styled = gradient('a', `${ALONG} class="k"`, '<stop offset="0" style="stop-color:#ff0000"/>' + stop('1', '#0000ff'))
    expect(read(`${styled}${rect('url(#a)')}`).problems).toEqual([
      'The "class" attribute of a <linearGradient> element is not part of the artwork format and was ignored.',
      'The "style" attribute of a <stop> element is not part of the artwork format and was ignored.',
    ])
    expect(read(`${styled}${rect('#00ff00')}`).problems).toEqual([])
  })

  it('holds each place within the run, at or behind the one before, in numbers or in percent', () => {
    const places = (...offsets: string[]): number[] | undefined =>
      read(`${gradient('a', ALONG, offsets.map((offset) => stop(offset, '#123456')).join(''))}${rect('url(#a)')}`).elements[0].run?.stops.map((kept) => kept.offset)
    expect(places('25%', '0.5', '40%', '7', '1e999', 'far')).toEqual([0.25, 0.5, 0.5, 1, 1, 1])
    expect(places('-1', '-50%', 'x')).toEqual([0, 0, 0])
  })
})

describe('where a defs and a gradient end', () => {
  it('a gradient that closes itself does not own the stop after it', () => {
    const { elements, problems } = read(`<linearGradient id="a" ${ALONG}/>${RED_TO_BLUE}${rect('url(#a)', ' stroke="#222222"')}`)
    expect(elements[0].fill).toBeNull()
    expect(problems).toEqual(['A gradient with no <stop> paints nothing.', '<stop> is not part of the artwork format and was ignored.'])
  })

  it('a stop after a gradient has ended is not of it', () => {
    const { elements, problems } = read(`${gradient('a')}${stop('0.5', '#00ff00')}${rect('url(#a)')}`)
    expect(elements[0].run).toEqual(RUN)
    expect(problems).toEqual(['<stop> is not part of the artwork format and was ignored.'])
  })

  it('a gradient in a gradient has its own stops, and the outer one has those around it', () => {
    const inner = `<linearGradient id="in" ${ALONG}>${stop('0', '#00ff00')}</linearGradient>`
    const nested = `<linearGradient id="out" ${ALONG}>${stop('0', '#ff0000')}${inner}${stop('1', '#0000ff')}</linearGradient>`
    expect(read(`${nested}${rect('url(#out)')}`).elements[0].run).toEqual(RUN)
    expect(read(`${nested}${rect('url(#in)')}`).elements[0].fill).toBe('#00ff00')
  })

  it('a shape inside a defs or a gradient is not drawn, and that is said once', () => {
    const { elements, problems } = read(`<defs><rect id="r" width="5" height="5" fill="#00ff00"/><circle r="2" fill="#00ff00"/>${gradient('a', ALONG, `${RED_TO_BLUE}<path d="M0 0L5 5" stroke="#111111"/>`)}</defs><circle r="3" fill="url(#a)"/>`)
    expect(elements.map((element) => element.tag)).toEqual(['circle'])
    expect(elements[0].run).toEqual(RUN)
    expect(problems).toEqual(['A shape inside <defs> or a gradient is not drawn.'])
  })

  it('a defs that closes itself holds nothing, and one that is never closed holds the rest', () => {
    expect(read(`<defs/>${rect('#00ff00')}`)).toMatchObject({ elements: [{ fill: '#00ff00' }], problems: [] })
    expect(read(`<defs><defs></defs>${rect('#00ff00')}</defs>${rect('#0000ff')}`).elements.map((element) => element.fill)).toEqual(['#0000ff'])
    expect(parseArtwork(svg(`<defs>${gradient('a')}${rect('url(#a)')}`))).toEqual({
      artwork: null,
      problems: ['A shape inside <defs> or a gradient is not drawn.', 'There is nothing to draw in the artwork.'],
    })
  })

  it('an end with nothing open before it ends nothing', () => {
    expect(read(`</defs></linearGradient>${gradient('a')}</radialGradient>${rect('url(#a)')}`)).toMatchObject({ elements: [{ run: RUN }], problems: [] })
  })
})

describe('the walk over gradients finds what the reading by regular expressions finds', () => {
  const texts = [
    svg(`<defs>${gradient('a')}</defs>${rect('url(#a)')}`),
    svg(`${rect('url(#a)')}<defs>${gradient('a')}</defs>`),
    svg(`<defs><radialGradient id="a" cx="5" cy="5" r="4">${RED_TO_BLUE}</radialGradient></defs>${rect('url(#a)')}`),
    svg(`<linearGradient id="a" ${ALONG}/>${RED_TO_BLUE}${rect('url(#a)')}${rect('#00ff00')}`),
    svg(`<linearGradient id="a" ${ALONG} />${RED_TO_BLUE}${rect('url(#a)')}${rect('#00ff00')}`),
    svg(`<linearGradient id="a" ${ALONG} / >${RED_TO_BLUE}</linearGradient>${rect('url(#a)')}`),
    svg(`<linearGradient id="a" ${ALONG} x="/">${RED_TO_BLUE}</linearGradient >${rect('url(#a)')}`),
    svg(`<linearGradient id=a/>${RED_TO_BLUE}${rect('url(#a)')}${rect('#00ff00')}`),
    svg(`<linearGradient id="a/>${RED_TO_BLUE}${rect('url(#a)')}${rect('#00ff00')}`),
    svg(`<defs/>${rect('#00ff00')}`),
    svg(`<defs />${rect('#00ff00')}<defs>${rect('#0000ff')}</defs x="1">${rect('#ff0000')}`),
    svg(`<defs>${gradient('a')}${rect('url(#a)')}`),
    svg(`<DEFS><LinearGradient ID="a" ${ALONG}>${RED_TO_BLUE}</LINEARGRADIENT></Defs>${rect('url(#a)')}`),
    svg(`<defs-x>${rect('#00ff00')}</defs-x><defs->${rect('#0000ff')}</defs:>${rect('#ff0000')}`),
    svg(`<defs>${rect('#00ff00')}</ defs>${rect('#0000ff')}</defs_x>${rect('#ff0000')}</defs`),
    svg(`<linearGradient id="out" ${ALONG}>${stop('0', '#ff0000')}<linearGradient id="in">${stop('0', '#00ff00')}</linearGradient>${stop('1', '#0000ff')}</linearGradient>${rect('url(#out)')}${rect('url(#in)')}`),
    svg(`</defs></linearGradient/></radialGradient junk="1">${gradient('a')}${rect('url(#a)')}`),
    svg(`<defs><!-- </defs> -->${rect('#00ff00')}</defs>${rect('url(#a) #00f')}<?x </defs> ?>`),
    svg(`<linearGradient id="a" ${ALONG}<stop offset="0" stop-color="#ff0000"/></linearGradient>${rect('url(#a)')}${rect('#00ff00')}`),
  ]

  it.each(texts.map((text, at) => [at, text] as const))('text %i', (_, text) => {
    expect(parseArtwork(text)).toEqual(readArtwork(text))
    expect(readArtwork(plainMarkup(text))).toEqual(readArtwork(text))
  })

  it('hands on where a defs and a gradient end, and the end of nothing else', () => {
    expect(plainMarkup('<svg viewBox="0 0 9 9"><defs ><linearGradient id="a" junk /><RadialGradient id="b"></RadialGradient x="1"></defs><g/><g></g><stop/><rect/></rect></svg>')).toBe(
      '<svg viewBox="0 0 9 9"><defs><linearGradient id="a"/><RadialGradient id="b"></RadialGradient></defs><g><g><stop><rect>',
    )
  })
})

describe('a text made of gradients keeps the reader no longer than its length', () => {
  const open = `<linearGradient id="a" ${ALONG}>`
  const texts = (length: number): Record<string, string> => {
    const room = length - 200
    const times = (piece: string): string => piece.repeat(Math.floor(room / piece.length))
    return {
      'gradients that are never closed': svg(`${times(open)}`),
      'gradients of one name': svg(`${times(gradient('a'))}${rect('url(#a)')}`),
      'stops of one gradient': svg(`${open}${times(stop('0.5', '#123456'))}</linearGradient>${rect('url(#a)')}`),
      'stops outside every gradient': svg(`${times(stop('0.5', '#123456'))}${rect('#00ff00')}`),
      'ends with nothing open': svg(`${times('</linearGradient></defs>')}${rect('#00ff00')}`),
      'defs that are never closed': svg(times('<defs>')),
      'a name as long as the text': svg(`${gradient('n'.repeat(room / 2 - 200))}${rect(`url(#${'n'.repeat(room / 2 - 200)})`)}`),
      'a url that is never closed': svg(rect(`url(#${'n'.repeat(room)}`)),
      'a url of blanks': svg(rect(`url(${' '.repeat(room)}`)),
      'a ring of borrowing': svg(`${times('<linearGradient id="a" href="#a"/>')}${rect('url(#a)')}`),
    }
  }

  it('reads the first gradients of thousands and the first stops of thousands, and says each bound once', () => {
    const large = texts(ART_LIMITS.text)
    for (const [name, text] of Object.entries(large)) expect(text.length, name).toBeLessThanOrEqual(ART_LIMITS.text)
    expect(parseArtwork(large['gradients of one name'])).toMatchObject({ artwork: { elements: [{ run: RUN }] }, problems: [`Only the first ${ART_LIMITS.elements} gradients were read.`] })
    const stops = parseArtwork(large['stops of one gradient'])
    expect(stops.artwork?.elements[0].run?.stops).toHaveLength(RUN_LIMITS.maxStops)
    expect(stops.problems).toEqual([`A gradient keeps ${RUN_LIMITS.maxStops} colours; later ones were dropped.`])
    expect(parseArtwork(large['gradients that are never closed']).artwork).toBeNull()
    expect(parseArtwork(large['a name as long as the text']).artwork?.elements[0].run).toEqual(RUN)
    expect(parseArtwork(large['a url that is never closed']).problems).toEqual([BLACK_SAID])
    expect(serializeArtwork(parseArtwork(large['a name as long as the text']).artwork!).length).toBeLessThan(400)
  })

  it('a fill that names the gradient after the last one read is black, and says that the gradient was not read', () => {
    const numbered = Array.from({ length: ART_LIMITS.elements + 1 }, (_, at) => gradient(`n${at}`)).join('')
    const { elements, problems } = read(`<defs>${numbered}</defs>${rect(`url(#n${ART_LIMITS.elements - 1})`)}${rect(`url(#n${ART_LIMITS.elements})`)}`)
    expect(elements.map((element) => element.fill)).toEqual([MIDDLE, BLACK])
    expect(problems).toEqual([`Only the first ${ART_LIMITS.elements} gradients were read.`, notReadSaid('black')])
  })

  it('a name that a gradient among the first has is that gradient, whatever a later one of the name says; a name of nothing stays a name of nothing', () => {
    const numbered = Array.from({ length: ART_LIMITS.elements }, (_, at) => gradient(`n${at}`)).join('')
    const later = `<radialGradient id="n0"/><linearGradient id="late"/>`
    const { elements, problems } = read(`<defs>${numbered}${later}</defs>${rect('url(#n0)')}${rect('url(#late) #00ff00')}${rect('url(#nobody)')}${rect('url(#nobody) #00ff00')}`)
    expect(elements.map((element) => element.fill)).toEqual([MIDDLE, '#00ff00', BLACK, '#00ff00'])
    expect(problems).toEqual([`Only the first ${ART_LIMITS.elements} gradients were read.`, notReadSaid('the colour after it'), BLACK_SAID])
  })

  itByTheClock('four times the text takes about four times as long, not sixteen', () => {
    const small = texts(ART_LIMITS.text / 4)
    const large = texts(ART_LIMITS.text)
    for (const name of Object.keys(large)) {
      const short = quickestOf(5, () => parseArtwork(small[name]), steadyMs)
      const long = quickestOf(5, () => parseArtwork(large[name]), steadyMs)
      expect(long / short, name).toBeLessThan(10)
    }
  })
})

describe('the sentences of a gradient are handed on once, however many elements name it', () => {
  const NOT_OF_THE_FORMAT = ' is not part of the artwork format and was ignored.'
  const ignoredOf = (tag: string, count: number): string[] => Array.from({ length: count }, (_, at) => `The "q${at}" attribute of a <${tag}> element${NOT_OF_THE_FORMAT}`)
  const unknown = (count: number): string => Array.from({ length: count }, (_, at) => `q${at}=""`).join(' ')

  /**
   * A text as it is read, and how often a sentence about an attribute was handed on while it was: the reader
   * asks its set of said sentences once for each. A reader that asks no set counts nought, and the rows fail.
   */
  function handedOn(text: string): { read: ParsedArtwork; times: number } {
    const asked = vi.spyOn(Set.prototype, 'has')
    try {
      const read = parseArtwork(text)
      return { read, times: asked.mock.calls.filter(([value]) => typeof value === 'string' && value.endsWith(NOT_OF_THE_FORMAT)).length }
    } finally {
      asked.mockRestore()
    }
  }

  it('ten thousand rects that name one gradient of no stop: each of its sentences is handed on once', () => {
    const owed = 20
    const bare = '<rect fill="url(#a)"/>'
    const text = svg(`<linearGradient id="a" ${unknown(owed)}/>${bare.repeat(10_000)}${rect('#00ff00')}`)
    expect(text.length).toBeLessThanOrEqual(ART_LIMITS.text)
    const { read, times } = handedOn(text)
    expect(read.artwork?.elements).toHaveLength(1)
    expect(read.problems).toEqual([...ignoredOf('linearGradient', owed), 'A gradient with no <stop> paints nothing.'])
    expect(times).toBeGreaterThan(0)
    expect(times).toBeLessThanOrEqual(2 * owed)
  })

  it('the elements that name one kept gradient: its sentences are handed on once, and each element runs', () => {
    const owed = 5
    const named = ART_LIMITS.elements
    const { read, times } = handedOn(svg(`${gradient('a', `${ALONG} ${unknown(owed)}`)}${rect('url(#a)').repeat(named)}`))
    expect(read.artwork?.elements.map((element) => element.run)).toEqual(Array.from({ length: named }, () => RUN))
    expect(read.problems).toEqual(ignoredOf('linearGradient', owed))
    expect(times).toBe(owed)
  })

  it.each([1000, 2000])('59 gradients that borrow the stops of one whose first stop has %i attributes of no word: once a borrower, by the length', (owed) => {
    const borrowers = ART_LIMITS.elements - 1
    const lender = `<linearGradient id="lender"><stop offset="0" stop-color="#ff0000" ${unknown(owed)}/><stop offset="1" stop-color="#0000ff"/></linearGradient>`
    const borrowing = Array.from({ length: borrowers }, (_, at) => `<linearGradient id="b${at}" href="#lender" ${ALONG}/>${rect(`url(#b${at})`)}`).join('')
    const { read, times } = handedOn(svg(`${lender}${borrowing}`))
    expect(read.artwork?.elements.map((element) => element.fill)).toEqual(Array.from({ length: borrowers }, () => MIDDLE))
    expect(read.problems).toEqual([middleUsed('A gradient that borrows from another (href)'), ...ignoredOf('stop', owed)])
    expect(times).toBeGreaterThan(0)
    expect(times).toBeLessThanOrEqual(borrowers * owed)
  })
})
