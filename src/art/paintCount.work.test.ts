import { describe, expect, it } from 'vitest'
import { itByTheClock, quickestOf } from '../testing/time'
import { brokenBytes } from './imageText'
import { PAINT_BOUNDS, PAINT_WEIGHTS, PHOTO_DRAWN_AGAIN, paintOf } from './paintCount'
import type { PaintWork } from './paintCount'
import { unitsLookedAt } from './testing/lookedAt'
import { addressesWithoutColon, allTimesDepth, classTimesRule, dashPatternsBeforeBlanks, namesTimesTwins, namesWithoutEnd, picturesInside, selectorsTimesAddresses } from './testing/longTexts'
import { photoAddress, pngHead } from './testing/madePhotos'
import { svgAddress } from './testing/madePictures'

const svg = (inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inside}</svg>`

/** What a text paints, and the steps that its verdict took. */
function reckoned(text: string): { painted: number | string; steps: number } {
  const work: PaintWork = { steps: 0 }
  return { painted: paintOf(text, () => 0, work), steps: work.steps }
}

/** The most units that the walk looks at for one bracket of a value, with every word that it asks before a bracket in both readings. */
const LOOKS_A_BRACKET = 160

/** The most times that the walk looks at one unit of a style, a label or an address that names a variable or reads a label: the fullest of the rows, quoted texts, takes 56 with the readers of sizes, of the dash, of a stroke's width and of a label. */
const LOOKS_A_UNIT = 60

/** The most units that the walk looks at for one unit of a text that is nothing but one word of a style, again and again: every reader of a style's words asks it once, the reader of a stroke's width among them. */
const LOOKS_A_NAME = 65

/** The most for one unit of such a text where it holds a stroke: the walk reads it twice, as it stands and as a browser reads it without its strokes. */
const LOOKS_A_NAME_WITH_STROKES = 2 * LOOKS_A_NAME

/** The most units that the walk looks at for one unit of an outline's numbers: the walk of the tag, the count of its corners, and the pass that reads each number once for what the outline sweeps. */
const LOOKS_A_NUMBER = 18

/** The units that the reckoning of a picture looks at. */
const lookedAt = (text: string): number => unitsLookedAt(() => void paintOf(text, () => 0))

describe('the work of reckoning a picture', () => {
  it('looks at an attribute of ten times the addresses about ten times as much, not a hundred times', () => {
    expect(lookedAt(addressesWithoutColon(30_000))).toBeLessThan(12 * lookedAt(addressesWithoutColon(3_000)))
  })

  it('looks at a style of ten times the declarations about ten times as much, not a hundred times', () => {
    const style = (count: number): string => svg(`<rect style="fill:var(--c);filter:blur(1px);${'stroke:red;'.repeat(count)}"/>`)
    expect(paintOf(style(3_000), () => 0)).toBe(1 + 1 + 27)
    expect(lookedAt(style(30_000))).toBeLessThan(12 * lookedAt(style(3_000)))
  })

  it('makes the name of a declaration small only at the length of the name of the colour behind a box: a longer name is looked at no more with its colon than without', () => {
    const style = (declaration: string): string => svg(`<rect style="${declaration}"/>`)
    const name = 'b'.repeat(40_000)
    expect(paintOf(style(`${name}:red`), () => 0)).toBe(1 + 1)
    expect(lookedAt(style(`${name}:red`)) - lookedAt(style(`${name}bred`))).toBeLessThan(100)
  })

  it('looks at a style of ten times the variables about ten times as much, and takes about ten times the steps to reckon what they stand for', () => {
    const readers = (count: number): string => svg(`<rect style="--v:a;${Array.from({ length: count }, (_, at) => `--r${at}:var(--v)`).join(';')}"/>`)
    // Each of the 3,000 declarations writes out one unit and the 8 that may stand around it.
    expect(paintOf(readers(3_000), () => 0)).toBe(1 + 1 + 54)
    expect(lookedAt(readers(30_000))).toBeLessThan(12 * lookedAt(readers(3_000)))
    expect(reckoned(readers(30_000)).steps).toBeLessThan(12 * reckoned(readers(3_000)).steps)
  })

  it.each([
    ['a style of nothing but comments behind a variable', (count: number): string => svg(`<rect style="--a:1;${'/**/'.repeat(count)}"/>`)],
    ['a style of nothing but quoted texts behind a variable', (count: number): string => svg(`<rect style="--a:1;${"';'".repeat(count)}"/>`)],
    ['a label of nothing but strokes behind the name of a variable', (count: number): string => svg(`<rect data-said="--a${'\\'.repeat(count)}"/>`)],
    ['a label of nothing but hyphens and blanks', (count: number): string => svg(`<rect data-said="${'- '.repeat(count)}"/>`)],
    ['an address of nothing but names of variables', (count: number): string => svg(`<a href="${'--a '.repeat(count)}"/>`)],
    ['a style of nothing but declarations that read a label', (count: number): string => svg(`<rect style="${'fill:attr(a);'.repeat(count)}"/>`)],
    ['an attribute of nothing but reads of a label', (count: number): string => svg(`<rect fill="${'attr(a) '.repeat(count)}"/>`)],
  ])('looks at %s a fixed number of times a unit: about ten times as much for ten times the text', (_, made) => {
    expect(lookedAt(made(30_000))).toBeLessThan(12 * lookedAt(made(3_000)))
    expect(lookedAt(made(30_000))).toBeLessThan(LOOKS_A_UNIT * made(30_000).length)
  })

  it.each([
    // The style of 28,908 units is one place: it writes out itself, the 5,000 units of the variable and the 8 around it.
    ['names that a style which is not parted gives one value, beside a place that reads a variable of 5,000 units', (count: number): string => svg(`<g style="--long:${'a'.repeat(5_000)}"><rect style="${Array.from({ length: count }, (_, at) => `--n${at}:a`).join(';')};fill:var(--long);}"/></g>`), 1 + 1 + 1 + 67],
    ['variables that are each made of the one before, the first of the last', (count: number): string => svg(`<rect style="${Array.from({ length: count }, (_, at) => `--n${at}:var(--n${(at + count - 1) % count})`).join(';')}"/>`), 'hidden'],
  ])('looks about ten times as much, and takes about ten times the steps, for ten times the %s', (_, made, painted) => {
    expect(reckoned(made(3_000)).painted).toBe(painted)
    expect(lookedAt(made(30_000))).toBeLessThan(12 * lookedAt(made(3_000)))
    expect(reckoned(made(30_000)).steps).toBeLessThan(12 * reckoned(made(3_000)).steps)
  })

  it.each([
    // The 8 units that may stand around each of the 5,000 are all that the declaration writes out: 40,000.
    ['places that read a variable in one declaration', (count: number): string => svg(`<rect style="fill:${'var(--a)'.repeat(count)}"/>`), 1 + 1 + 80],
    // A style that is not parted writes out its own 40,005 units too.
    ['places that begin to read a variable and never close', (count: number): string => svg(`<rect style="fill:${'var(--a '.repeat(count)}"/>`), 1 + 1 + 160],
    ['names of a variable before a colon, one after the other', (count: number): string => svg(`<rect style="${'--a:'.repeat(count)}"/>`), 1 + 1],
    ['names of a variable before a colon in a style that is not parted', (count: number): string => svg(`<rect style="${'--a:'.repeat(count)}}"/>`), 1 + 1],
    // The value's own 20,000 units, and 8 around each name.
    ['names of a variable in an attribute that is no style', (count: number): string => svg(`<rect fill="${'--a '.repeat(count)}"/>`), 1 + 1 + 120],
  ])('looks at a style of ten times the %s about ten times as much, not a hundred times', (_, made, painted) => {
    expect(paintOf(made(5_000), () => 0)).toBe(painted)
    expect(lookedAt(made(50_000))).toBeLessThan(12 * lookedAt(made(5_000)))
  })

  it('looks at a list of ten times the photos inside a picture about ten times as much, not a hundred times', () => {
    const photos = (count: number): Uint8Array => new TextEncoder().encode(svg(`<rect style="background:${Array.from({ length: count }, (_, at) => `url(${photoAddress(pngHead(1, 1 + at))})`).join(',')}"/>`))
    const looked = (count: number): number => unitsLookedAt(() => void brokenBytes(photos(count)))
    expect(brokenBytes(photos(3_000))).toBeNull()
    expect(looked(3_000)).toBeLessThan(12 * looked(300))
  })

  it('looks at a list of ten times the namings of one photo about ten times as much: a photo is told from those before it by a key that is made once a naming', () => {
    const address = photoAddress(Uint8Array.from([...pngHead(8, 8), ...new Uint8Array(6_000)]))
    const named = (count: number): Uint8Array => new TextEncoder().encode(svg(`<image href="${address}"/>`.repeat(count)))
    const looked = (count: number): number => unitsLookedAt(() => void brokenBytes(named(count)))
    expect(brokenBytes(named(300))).toBeNull()
    expect(looked(300)).toBeLessThan(12 * looked(30))
  })

  it.each([
    ['of a PNG', 'image/png', 2, 206],
    ['of an image whose name holds the letters of an SVG picture', 'image/x-svg-like', 5, 506],
    ['that says an SVG picture with blanks and capital letters inside', 'image/S V G+xml', 5, 506],
  ])('asks a photo of an href at its first two namings, and an address that may be an SVG picture at every naming: five images of one address under a type %s', (_, type, asked, painted) => {
    let calls = 0
    expect(paintOf(svg(`<image href="data:${type};base64,AAAA"/>`.repeat(5)), () => ((calls += 1), 100))).toBe(painted)
    expect(calls).toBe(asked)
  })

  it.each([
    ['three copies of it: the photo twice on the picture', (part: string): string => `<defs>${part}</defs>${'<use href="#part"/>'.repeat(3)}`, PHOTO_DRAWN_AGAIN * 1_000],
    ['three wearings of a pattern that holds it: the photo once on the picture and once a wearing', (part: string): string => `<defs><pattern id="worn">${part}</pattern></defs>${'<rect fill="url(#worn)"/>'.repeat(3)}`, (1 + 3 * PAINT_WEIGHTS.pattern) * 1_000],
  ])('weighs a part that sweeps an area and names a photo for both, the area at every drawing of the part: under %s', (_, drawn, photo) => {
    const paints = (inside: string): number => Number(paintOf(svg(inside), () => 1_000))
    const part = (says: string): string => `<image id="part"${says}/>`
    const [outline, href] = [' d="M0 0H10V10H0z"', ' href="data:image/png;base64,AAAA"']
    /** What the outline weighs at one drawing of the part: the area that it may sweep. */
    const area = paints(part(outline)) - paints(part(''))
    expect(area).toBeGreaterThanOrEqual(PAINT_WEIGHTS.swept)
    const [bare, swept, named, both] = ['', outline, href, outline + href].map((says) => paints(drawn(part(says))))
    // The part is drawn where it stands and three times more.
    expect(swept - bare).toBe(4 * area)
    expect(named - bare).toBe(photo)
    expect(both - bare).toBe(4 * area + photo)
  })

  it('keeps a class once: 10,000 of one class against a rule of 10,000 addresses take a step for every four units of the rule and one for every eight more, thirteen an address, and two more an address', () => {
    const { painted, steps } = reckoned(classTimesRule(10_000))
    expect(painted).toBe(3)
    expect(steps).toBeLessThan(6.9 * 10_000)
  })

  it('refuses an animation of 10,000 names for 10,000 parts before it looks one part up: a step for every four units of the names, nine a name, and one for what it writes them into, is all that it takes', () => {
    expect(reckoned(namesTimesTwins(10_000))).toEqual({ painted: 'paints-too-much', steps: (9 * 10_000) / 4 + 1 })
  })

  it.each([
    ['a rule of 100,000 addresses for every element, on groups as deep as they may stand', allTimesDepth(100_000)],
    ['a rule of 10,000 selectors with 10,000 addresses', selectorsTimesAddresses(10_000)],
  ])('refuses %s within the steps that the reckoning has', (_, text) => {
    const { painted, steps } = reckoned(text)
    expect(painted).toBe('paints-too-much')
    expect(steps).toBeLessThanOrEqual(PAINT_BOUNDS.steps)
  })

  it('counts a picture and the pictures inside it on one count of steps', () => {
    const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
    // Each inner picture takes more than 1,800,000 steps and paints 202: one is within both bounds, and two are not within the steps.
    expect(brokenBytes(bytes(picturesInside(1, 9_000)))).toBeNull()
    expect(brokenBytes(bytes(picturesInside(2, 9_000)))).toBe('paints-too-much')
  })

  /** A shape with one attribute of `count` brackets after a stroke: every reader of a value asks each of them again. */
  const brackets = (count: number): string => svg(`<rect mask="\\${'('.repeat(count)}"/>`)

  it.each([10_000, 100_000, 900_000])('looks at each unit of a value of %i brackets a fixed number of times, whatever its length', (count) => {
    expect(reckoned(brackets(count))).toEqual({ painted: 2, steps: 2 * (count + 1) + 3 })
    expect(lookedAt(brackets(count))).toBeLessThan(LOOKS_A_BRACKET * count)
  })

  it.each([
    ['a value of a million brackets after a stroke', brackets(1_000_000)],
    ['a style sheet of a million brackets and a stroke', svg(`<style>\\${'('.repeat(1_000_000)}</style>`)],
    ['a style of a million escapes and one', svg(`<rect style="${'\\61 '.repeat(1_000_001)}"/>`)],
  ])('refuses %s before anything reads it: each bracket and each stroke is two steps of the reckoning', (_, text) => {
    expect(paintOf(text, () => 0)).toBe('paints-too-much')
    expect(lookedAt(text)).toBeLessThan(4 * text.length)
  })

  it('counts the brackets of a picture and of the pictures inside it on one count of steps', () => {
    const inside = svgAddress(brackets(300_000))
    const holding = (count: number): Uint8Array => new TextEncoder().encode(svg(`<image href="${inside}"/>`.repeat(count)))
    expect(brokenBytes(holding(3))).toBeNull()
    expect(brokenBytes(holding(4))).toBe('paints-too-much')
  })

  it('looks at the letters of a text of ten times the length about ten times as much, and reads a reference no further than the longest name', () => {
    const text = (inside: string): string => svg(`<text>${inside}</text>`)
    expect(lookedAt(text('a&amp;'.repeat(50_000)))).toBeLessThan(12 * lookedAt(text('a&amp;'.repeat(5_000))))
    const names = text(`${'&'.repeat(200_000)};`)
    expect(paintOf(names, () => 0)).toBe(1 + 1 + 20_000)
    expect(lookedAt(names)).toBeLessThan(4 * names.length)
    expect(lookedAt(text('&'.repeat(200_000)))).toBeLessThan(12 * lookedAt(text('&'.repeat(20_000))))
  })

  it('looks at the numbers of a dashed outline of ten times the corners about ten times as much, and reads no number for its reach where the picture says no dash', () => {
    const outline = (corners: number): string => `M0 0${'l1.5-2.5'.repeat(corners)}`
    const dashed = (corners: number): string => svg(`<path d="${outline(corners)}" stroke-dasharray="4 2"/>`)
    expect(lookedAt(dashed(50_000))).toBeLessThan(12 * lookedAt(dashed(5_000)))
    const plain = svg(`<path d="${outline(50_000)}"/><polyline points="${'1.5,2.5 '.repeat(50_000)}"/>`)
    const withDash = plain.replace('<polyline', '<polyline stroke-dasharray="4 2"')
    expect(lookedAt(withDash) - lookedAt(plain)).toBeGreaterThan(outline(50_000).length + 8 * 50_000)
  })

  it('looks at the numbers of an outline of ten times the pieces about ten times as much for what the outline sweeps, at each unit a fixed number of times, and takes a step for every eight units', () => {
    const outline = (pieces: number): string => `M0 0${'l1.5-2.5'.repeat(pieces)}`
    const drawn = (pieces: number): string => svg(`<path d="${outline(pieces)}"/>`)
    expect(lookedAt(drawn(50_000))).toBeLessThan(12 * lookedAt(drawn(5_000)))
    expect(lookedAt(drawn(50_000))).toBeLessThan(LOOKS_A_NUMBER * drawn(50_000).length)
    expect(reckoned(drawn(50_000)).steps - reckoned(svg(`<path e="${outline(50_000)}"/>`)).steps).toBe(Math.ceil(outline(50_000).length / 8))
  })

  /** An outline whose numbers are over a megabyte. */
  const megabyte = (): string => svg(`<path d="M0 0${'l1.5-2.5'.repeat(125_000)}"/>`)

  it('an outline of over a megabyte of numbers is said to paint too much', () => {
    const text = megabyte()
    expect(text.length).toBeGreaterThan(1_000_000)
    expect(paintOf(text, () => 0)).toBe('paints-too-much')
  })

  itByTheClock('reads a megabyte of the numbers of an outline for what it sweeps in less than a second', () => {
    const text = megabyte()
    expect(quickestOf(3, () => void paintOf(text, () => 0))).toBeLessThan(1000)
  })

  it('reads what a style writes once: 10,000 names of the property that writes letters, with no end between them, are looked at a fixed number of times a unit, in a sheet and in a style', () => {
    const names = 'content:'.repeat(10_000)
    const tenfold = 'content:'.repeat(100_000)
    const sheet = (text: string): string => svg(`<style>p{${text}}</style>`)
    const style = (text: string): string => svg(`<p style="${text}"/>`)
    expect(paintOf(sheet(names), () => 0)).toBe(2)
    // The two letters after the last name are written once, however many names stand before them.
    expect(paintOf(style(`${names}'ab'`), () => 0)).toBeCloseTo(2.2)
    expect(paintOf(sheet(`${names}"ab"`).replace('</svg>', '<p/></svg>'), () => 0)).toBeCloseTo(2 + 1.2)
    expect(lookedAt(sheet(tenfold))).toBeLessThan(12 * lookedAt(sheet(names)))
    expect(lookedAt(style(tenfold))).toBeLessThan(12 * lookedAt(style(names)))
  })

  it.each([
    ['the property that says a font size', 'font-size:'],
    ['the property that says it among other things', 'font:'],
  ])('reads what a style says of font sizes once: ten times the names of %s, with no end between them, are looked at about ten times as much, in a sheet and in a style', (_, name) => {
    const sheet = (names: number): string => svg(`<style>text{${name.repeat(names)}}</style>`)
    const style = (names: number): string => svg(`<text style="${name.repeat(names)}"/>`)
    expect(lookedAt(sheet(5_000))).toBeLessThan(12 * lookedAt(sheet(500)))
    expect(lookedAt(style(5_000))).toBeLessThan(12 * lookedAt(style(500)))
  })

  it('reads what a style says of bullets once: ten times the names of the property, with no end between them, are looked at about ten times as much', () => {
    const style = (names: number): string => svg(`<ul style="${'list-style:'.repeat(names)}"/>`)
    expect(lookedAt(style(5_000))).toBeLessThan(12 * lookedAt(style(500)))
    // Each unit of the values is looked at: the reading is one that the count of looks sees.
    expect(lookedAt(style(5_000)) - lookedAt(svg(`<ul style="${'kist-style:'.repeat(5_000)}"/>`))).toBeGreaterThan(5_000 * 'list-style:'.length)
  })

  it.each([
    ['the property that holds the quotation marks of a language', 'quotes:'],
    ['the property that holds what stands where a word is broken', 'hyphenate-character:'],
    ['that property under its older name', '-webkit-hyphenate-character:'],
    ['the property that clips by an outline', 'clip-path:'],
    ['the property that moves a shape along an outline', 'offset-path:'],
    ['the property that says such a way among other things', 'offset:'],
  ])('reads the values of %s once: ten times the names, with no end between them, are looked at about ten times as much, and each unit a fixed number of times', (_, name) => {
    const style = (names: number): string => svg(`<p style="${name.repeat(names)}"/>`)
    expect(lookedAt(style(5_000))).toBeLessThan(12 * lookedAt(style(500)))
    expect(lookedAt(style(5_000))).toBeLessThan(LOOKS_A_NAME * style(5_000).length)
  })

  it('looks once at each unit of what a style says among other things of a font for a bracket before its first quoted text, and no further than that text', () => {
    const style = (name: string, value: string): string => svg(`<text style="${name}:${value}"/>`)
    const words = 'a '.repeat(20_000)
    const looks = (value: string): number => lookedAt(style('font', value)) - lookedAt(style('fond', value))
    expect(looks(`${words}'`) - looks(`'${words}`)).toBeGreaterThan(words.length - 8)
    expect(looks(`${words}'`) - looks(`'${words}`)).toBeLessThan(words.length + 8)
  })

  it('refuses a style of six million units of dash patterns before it is read for them, and takes a step for every eight units of an outline whose numbers it reads for the reach of a dash', () => {
    const patterns = svg(`<rect style="${'stroke-dasharray:1 1;'.repeat(300_000)}"/>`)
    expect(paintOf(patterns, () => 0)).toBe('paints-too-much')
    expect(lookedAt(patterns)).toBeLessThan(3.5 * patterns.length)
    const outline = `M0 0${'l0 0'.repeat(20_000)}`
    const steps = (dash: string): number => reckoned(svg(`<path d="${outline}"${dash}/>`)).steps
    expect(steps(' stroke-dasharray="4 2"') - steps('')).toBe(Math.ceil(outline.length / 8))
  })

  it('reckons a picture inside once where two readings of a value share its address, and reads an href as it stands', () => {
    const asked: string[] = []
    const inner = (address: string): number => asked.push(address) && 3
    // A style with an escape has two readings, and the address of its photo is the same in both.
    const shared = `<rect style="font-family:'\\66';fill:url(data:image/png;base64,AAAA)"/>`
    expect(paintOf(svg(shared), inner)).toBe(1 + 1 + 3)
    expect(asked).toEqual(['data:image/png;base64,AAAA'])
    expect(paintOf(svg('<image href="data:image/svg+xml;base64,AA\\41 AA"/>'), inner)).toBe(1 + 1 + 3)
    expect(asked).toEqual(['data:image/png;base64,AAAA', 'data:image/svg+xml;base64,AA\\41 AA'])
    // The most that a picture inside may paint beside the two elements around it: counted twice, it was refused.
    expect(paintOf(svg(shared), () => 49_998)).toBe(50_000)
    expect(paintOf(svg('<image href="data:image/svg+xml;base64,AA\\41 AA"/>'), () => 49_998)).toBe(50_000)
  })

  it('takes a step for each brace of a style sheet, and refuses a sheet of nothing but braces before it has read them all', () => {
    const braces = (count: number): string => svg(`<style>${'{}'.repeat(count / 2)}</style>`)
    // A thousand braces, a quarter of the sheet's thousand units, and an eighth of them for what the sheet says of dashes.
    expect(reckoned(braces(1_000)).steps - reckoned(braces(0)).steps).toBe(1_000 + 250 + 125)
    expect(paintOf(braces(4_000_000), () => 0)).toBe('paints-too-much')
    expect(lookedAt(braces(4_000_000))).toBeLessThan(3 * lookedAt(braces(1_000_000)))
  })

  it('takes a step for every four units of a text that is read for effects, and one for every eight of a style that is read for its dashes, before anything reads it', () => {
    const style = (letters: number): string => svg(`<rect style="${'b'.repeat(letters)}"/>`)
    expect(reckoned(style(40_000)).steps - reckoned(style(0)).steps).toBe(10_000 + 5_000)
    // A value with an escape has two readings.
    expect(reckoned(svg(`<rect style="\\62${'b'.repeat(39_997)}"/>`)).steps - reckoned(style(0)).steps).toBe(2 * (10_000 + 5_000))
    expect(reckoned(svg(`<rect class="${'b'.repeat(40_000)}"/>`)).steps).toBeLessThan(10)
    expect(paintOf(style(8_000_004), () => 0)).toBe('paints-too-much')
    // The walk finds the end of the value, asks it for a reference and counts its marks: three looks a unit, and no reader after them.
    expect(lookedAt(style(8_000_004))).toBeLessThan(3.5 * 8_000_004)
    // A mask of 3.2 million units that holds a picture with a style of 2.4 million: 1.7 million steps for the two.
    const inside = svgAddress(style(2_400_000))
    const holding = (count: number): Uint8Array => new TextEncoder().encode(svg(`<rect mask="${inside}"/>`.repeat(count)))
    expect(brokenBytes(holding(1))).toBeNull()
    expect(brokenBytes(holding(2))).toBe('paints-too-much')
  })

  it.each([
    ['a style sheet of the name of a size beside a dash', (count: number) => svg(`<style>rect{${'width:'.repeat(count)}}</style><rect width="1" height="1" stroke-dasharray="1 1"/>`)],
    ['a style sheet of the name of a size', (count: number) => svg(`<style>rect{${'height: '.repeat(count)}}</style><rect width="1" height="1"/>`)],
    ['the own style of a shape of the name of a size', (count: number) => svg(`<rect style="${'width:'.repeat(count)}" width="1" height="1"/>`)],
  ])('looks at each unit of %s, written 13,000 times with no end, a fixed number of times: each value is read once', (_, names) => {
    const text = names(13_000)
    expect(lookedAt(text)).toBeLessThan(LOOKS_A_NAME * text.length)
  })

  it.each([
    ['the name of an easing and its bracket', 'linear('],
    ['an easing that stays between its ends', 'linear(0,1) '],
    ['the mark before the name of a rule', '@'],
    ['the name of keyframes', '@keyframes '],
    ['keyframes that open and do not close', '@keyframes k{'],
    ['keyframes that write a pattern of dashes', '@keyframes k{to{stroke-dasharray:1 1}}'],
    ['the name of a size along the line of writing', 'inline-size:'],
    ['the older name of a size along the line of writing', '-webkit-logical-width:'],
    ['the name of the property that says every other', 'all:'],
    ['keyframes that open brackets and do not close them', '@keyframes k{(['],
    ['keyframes that hold a closing brace inside a bracket', '@keyframes k{(}'],
  ])('looks at each unit of a style sheet of %s, written again and again beside a dash, a fixed number of times', (_, word) => {
    const text = svg(`<style>rect{${word.repeat(Math.round(80_000 / word.length))}}</style><rect width="1" height="1" stroke-dasharray="1 1"/>`)
    expect(lookedAt(text)).toBeLessThan(LOOKS_A_NAME * text.length)
  })

  it.each([1_000, 10_000])('looks at each unit of a style sheet of %i names of a size that each hold a stroke a fixed number of times: such a text is read twice', (count) => {
    const text = svg(`<style>rect{${'wid\\74 h:1px;'.repeat(count)}}</style><rect width="1" height="1" stroke-dasharray="1 1"/>`)
    expect(lookedAt(text)).toBeLessThan(LOOKS_A_NAME_WITH_STROKES * text.length)
  })

  it('looks at an instruction that says nothing to a browser once, to find its end, however long it is', () => {
    const withInstruction = (body: string): string => `<?mso-application ${body}?>${svg('<rect/>')}`
    expect(lookedAt(withInstruction('x'.repeat(5_000))) - lookedAt(withInstruction('x'))).toBeLessThan(1.5 * 5_000)
  })

  it('refuses unread an instruction of XML that is longer than a tool writes one', () => {
    expect(paintOf(`<?xml version="1.0" ${' '.repeat(200)}?>${svg('<rect/>')}`, () => 0)).toBe('hidden')
  })

  /**
   * Sixteen times the text is looked at sixteen times as much by its length and 256 times by its square. The two
   * texts are looked at 15.864 and 15.745 times as much; a reader that looks from every mark to the end of the
   * text, over 240 times.
   */
  it.each([
    ['the dash patterns that an animation writes before blanks', (units: number) => dashPatternsBeforeBlanks(units / 16)],
    ['the names that a DOCTYPE begins and does not end', (units: number) => namesWithoutEnd(units / 128)],
  ])('looks at sixteen times %s about sixteen times as much, not 256 times', (_, write) => {
    const few = lookedAt(write(16_384))
    expect(few).toBeGreaterThan(0)
    expect(lookedAt(write(16 * 16_384))).toBeLessThan(17 * few)
  })
})
