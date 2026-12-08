import { describe, expect, it } from 'vitest'
import { contrast } from '../../model/colors'
import { GREYS, READY_MADE, STANDS_OUT, WHEEL, lostOn } from '../../styles/testing/canvases'
import { declarations, declared, inside, layers, lineOf, outlineOf, rules, sheet, sheets } from '../../styles/testing/sheet'
import type { Line } from '../../styles/testing/sheet'
import { THEMES, colourOf } from '../../styles/testing/themes'
import type { Theme } from '../../styles/testing/themes'

/**
 * The line round the tutorial's card, as the sheets say it. The card that walks a person through the tasks is the
 * one floating thing with a line of its own, so that it is plain which card to follow: the theme's
 * `--tutorial-line`, a heavy line with a dark hairline outside it, painted over the edge every floating thing has.
 * What a page paints of it (the card's box, the line's pixels) is measured in the running app.
 */
const SHEET = 'ui/tutorials/tutorials.css'
const CSS = sheet(SHEET)
/** The tutorial's own card, and not the offer of a first run, which wears the card's class too. */
const CARD = '.tutorial-card[data-tutorial-card]'
const CARD_GROUND = declarations(CSS, '.tutorial-card').get('background') ?? ''
/** The token that says what the line is: each theme says it once, and the card's own rule reads it. */
const TOKEN = '--tutorial-line'

/** Every rule of every sheet of the app, with the sheet it stands in. */
const RULES = sheets().flatMap((path) => rules(sheet(path)).map((rule) => ({ path, ...rule })))

/** A value that reads the token. A sheet may write `var` in capitals and leave room inside its brackets: a page reads the token all the same. */
const READS = new RegExp(String.raw`var\(\s*${TOKEN}(?![\w-])`, 'i')
/** Every declaration of every sheet of the app that reads the token: where it stands, and what it sets. */
const READERS = RULES.flatMap(({ path, head, body }) =>
  declared(body)
    .filter(([, value]) => READS.test(value))
    .map(([property]) => `${path} | ${head} | ${property}`),
)
/** What the token is said to be, by every rule of every sheet of the app that says it. */
const SAID = RULES.flatMap(({ body }) => declared(body).flatMap(([property, value]) => (property === TOKEN ? [value] : [])))

/**
 * A selector for the card itself, in the head of a rule: the card's class or its mark, with whatever narrows it
 * (an attribute, a state, a second class), as the last thing the selector names. A selector for a thing inside
 * the card names that thing last, and is none.
 */
const THE_CARD_ITSELF = /(?:\.tutorial-card(?![\w-])|\[data-tutorial-card(?![\w-])[^\]]*\])(?:\[[^\]]*\]|\([^)]*\)|[^\s>+~,[()])*\s*(?:,|$)/

/**
 * The rules of every sheet of the app that set, on the card itself, a property `named` matches: where each stands.
 * A rule that reaches the card without naming it is not among them: what a page computes is read in the running app.
 */
const settingOnTheCard = (named: RegExp): string[] =>
  RULES.filter(({ head, body }) => THE_CARD_ITSELF.test(head) && declared(body).some(([property]) => named.test(property))).map(({ path, head }) => `${path} | ${head}`)

/** A word of a transition that is no property: how long, how, and after how long. */
const TIMING = /^(?:[\d.]+m?s|ease(?:-in|-out|-in-out)?|linear|step-(?:start|end)|[\w-]+\(\))$/

/** The properties a rule's transitions ease: each item's own name, and `all` for an item that names none. */
const easedBy = (body: string): string[] =>
  declared(body)
    .filter(([property]) => property === 'transition' || property === 'transition-property')
    .flatMap(([, value]) =>
      layers(value).map(
        (item) =>
          item
            .replace(/\([^)]*\)/g, '()')
            .split(/\s+/)
            .find((word) => !TIMING.test(word)) ?? 'all',
      ),
    )

/** What the rules of every sheet of the app ease on the card itself. */
const EASED_ON_THE_CARD = RULES.filter(({ head }) => THE_CARD_ITSELF.test(head)).flatMap(({ body }) => easedBy(body))

/** The lines the token lists in a theme, the first painted on top: the card's line, then the hairline beside it. */
const linesOf = (theme: Theme): Line[] =>
  layers(THEMES[theme].get(TOKEN) ?? '')
    .map(lineOf)
    .filter((line) => line !== null)

/** What a person sees at the card's edge in a theme, as colours: its line, the hairline beside it, its own ground. */
function edgeOf(theme: Theme) {
  const [line, beside] = linesOf(theme)
  return { line: colourOf(theme, line?.colour ?? ''), beside: colourOf(theme, beside?.colour ?? ''), ground: colourOf(theme, CARD_GROUND) }
}

const BOTH = ['dark', 'light'] as const

describe("the line round the tutorial's card", () => {
  it('is read by the card alone: no other rule of any sheet of the app has it', () => {
    expect(READERS).toEqual([`${SHEET} | ${CARD} | box-shadow`])
  })

  it('is what the two themes say it is and nothing else: no other rule of any sheet says the token again', () => {
    expect(SAID).toEqual(BOTH.map((theme) => THEMES[theme].get(TOKEN)))
  })

  it('is painted over the edge every floating thing has, which the card keeps under it', () => {
    expect(layers(declarations(CSS, CARD).get('box-shadow') ?? '')).toEqual([`var(${TOKEN})`, 'var(--shadow-pop)'])
  })

  it('is kept by the card: no other rule of any sheet sets the shadow of the card itself', () => {
    expect(settingOnTheCard(/^box-shadow$/)).toEqual([`${SHEET} | .tutorial-card`, `${SHEET} | ${CARD}`])
  })

  it.each(BOTH)('%s theme: is 2 px or more, where the edge of every other floating thing is a line of 1 px', (theme) => {
    expect(linesOf(theme)[0]?.width).toBeGreaterThanOrEqual(2)
  })

  it.each(BOTH)('%s theme: the hairline beside it is seen: it reaches further out than the line', (theme) => {
    const [line, beside] = linesOf(theme)

    expect(beside?.width).toBeGreaterThan(line?.width ?? Infinity)
  })

  it.each(BOTH)("%s theme: stands out against the card's own ground", (theme) => {
    const { line, ground } = edgeOf(theme)

    expect(contrast(line, ground)).toBeGreaterThanOrEqual(STANDS_OUT)
  })

  it.each(BOTH)('%s theme: stands out against the hairline beside it, so it is a line of its own where the canvas has its colour', (theme) => {
    const { line, beside } = edgeOf(theme)

    expect(contrast(line, beside)).toBeGreaterThanOrEqual(STANDS_OUT)
  })

  it.each(BOTH)('%s theme: the line or the hairline stands out on every ready-made canvas colour', (theme) => {
    const { line, beside } = edgeOf(theme)

    expect(lostOn([line, beside], READY_MADE)).toEqual([])
  })

  it('dark theme: the line or the hairline stands out on a canvas of any colour', () => {
    const { line, beside } = edgeOf('dark')

    expect(lostOn([line, beside])).toEqual([])
  })

  it("light theme: on a canvas of a person's own between two dark greys neither stands out", () => {
    const { line, beside } = edgeOf('light')
    const lost = lostOn([line, beside], GREYS)

    expect([lost[0], lost.at(-1)]).toEqual(['#3e3e3e', '#6b6b6b'])
  })

  it("light theme: nor on a coloured canvas as dark as those greys: 291 of the wheel's 1,728 colours", () => {
    const { line, beside } = edgeOf('light')

    expect([lostOn([line, beside], WHEEL).length, WHEEL.length]).toEqual([291, 1728])
  })

  it("light theme: there the card's own light ground stands out, so the card's edge is found on a canvas of any colour", () => {
    const { line, beside, ground } = edgeOf('light')

    expect(lostOn([line, beside, ground])).toEqual([])
  })

  it("dark theme: is the ring's own colour, so that one colour says the tutorial twice: the card to follow, the ring to press", () => {
    const ring = outlineOf(declarations(CSS, '.tutorial-ring').get('outline') ?? '')

    expect(edgeOf('dark').line).toBe(colourOf('dark', ring.colour))
  })

  it('is still: no rule animates the card, and none eases its shadow or its outline: the ring is what pulses, and two things that pulse would fight', () => {
    expect(settingOnTheCard(/^animation/)).toEqual([])
    expect(EASED_ON_THE_CARD.filter((property) => /^(all|box-shadow|outline)/.test(property))).toEqual([])
  })

  it('reads what a transition eases: each item by its own name, and all for an item that names none', () => {
    expect(easedBy('transition: left 250ms var(--ease), top 0.25s cubic-bezier(0.2, 0, 0, 1) 10ms; transition-property: box-shadow')).toEqual(['left', 'top', 'box-shadow'])
    expect(easedBy('transition: 250ms ease-out')).toEqual(['all'])
  })

  it('under forced colours, which drop every shadow, an outline of 2 px or more stands in for it', () => {
    const forced = declarations(inside(CSS, '@media (forced-colors: active)'), CARD)

    expect(outlineOf(forced.get('outline') ?? '').width).toBeGreaterThanOrEqual(2)
  })

  it('under forced colours that outline is kept by the card: no other rule of any sheet sets the outline of the card itself', () => {
    expect(settingOnTheCard(/^outline/)).toEqual([`${SHEET} | ${CARD}`])
  })
})
