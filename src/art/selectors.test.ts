// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { scanSource } from '../solid/model/testing/scan'
import { isCarried } from '../solid/model/testing/sourceRules'
import { classNames, MOST, readSelectors, selects, standings } from './selectors'
import type { Asked } from './selectors'
import { IN_THE_SET, OF_A_STATE, OUTSIDE_THE_SET } from './testing/selectorForms'

const charCodeAt = String.prototype.charCodeAt
afterEach(() => {
  String.prototype.charCodeAt = charCodeAt
})

const SVG = 'xmlns="http://www.w3.org/2000/svg"'

/** A picture as the reader of pictures parses one: its elements, the top one first. */
function elementsOf(text: string): Element[] {
  const top = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement
  return [top, ...Array.from(top.getElementsByTagName('*'))]
}

/** What a selector is asked in, with a budget that never ends; `drawn` counts the steps. */
function unbounded(root: Element): Asked & { drawn: number } {
  const found = standings(root, new Set())
  return {
    drawn: 0,
    afford(steps) {
      this.drawn += steps
      return true
    },
    standing: (el) => found.get(el),
    classes: (el) => classNames(el.getAttribute('class') ?? ''),
    attribute: (el, name) => el.getAttribute(name),
  }
}

/** The elements of the list that the selectors select, by the reader's own matcher. */
function selected(text: string, elements: Element[]): Element[] {
  const { selectors } = readSelectors(text)
  const asked = unbounded(elements[0])
  return elements.filter((el) => selectors.some((one) => selects(one, el, asked)))
}

const TREE = `<svg ${SVG} id="top" class="pic"><title>t</title>
  <g id="a" class="one two" data-k="v w">
    <rect class="one" width="1" fill="red"/><rect class="two big" data-k="v w"/><circle id="c" class="one" r="2"/>
    <g class="inner"><path d="M0 0"/><path class="one" d="M1 1" fill="none"/><text>x</text><g><path id="deep" class="two"/></g></g>
  </g>
  <g id="b"><rect/><rect class="one"/><rect class="two"/><rect/><rect class="one two" fill="none"/><circle/></g>
  <path id="last" class="two" fill="#fff"/>
</svg>`

describe('the selectors of a picture are read', () => {
  it.each(IN_THE_SET)('%s is of the set', (text) => {
    const read = readSelectors(text)
    expect(read.outside).toBe(false)
    expect(read.selectors.length).toBeGreaterThan(0)
  })

  it.each(OUTSIDE_THE_SET)('%s is outside the set: it is left out, and that is said', (text) => {
    expect(readSelectors(text)).toEqual({ selectors: [], outside: true })
  })

  it.each(OF_A_STATE)('%s asks for a state that a still picture never has: it is left out, and nothing is said', (text) => {
    expect(readSelectors(text)).toEqual({ selectors: [], outside: false })
  })

  it('leaves out the one selector of a list that is outside the set, and keeps the others', () => {
    const read = readSelectors('rect, .one:is(.two), circle:hover, #c')
    expect(read.outside).toBe(true)
    expect(read.selectors).toHaveLength(2)
    expect(selected('rect, .one:is(.two), circle:hover, #c', elementsOf(TREE)).map((el) => el.localName)).toEqual(['rect', 'rect', 'circle', 'rect', 'rect', 'rect', 'rect', 'rect'])
  })

  it.each([
    ['a comma in brackets', 'title, :is(rect, circle), #c'],
    ['a comma in quotation marks', 'title, [fill*="a,b"], #c'],
    ['a comma after a backslash', 'title, a\\,b, #c'],
    ['a quotation mark after a backslash, in a value', 'title, [a="x\\"],rect,[b="], #c'],
  ])('does not end a selector that is outside the set at %s', (_, text) => {
    expect(selected(text, elementsOf(TREE)).map((el) => el.localName)).toEqual(['title', 'circle'])
  })

  it('passes over a selector that says nothing, as before', () => {
    expect(readSelectors('rect,, circle,')).toMatchObject({ outside: false, selectors: [{}, {}] })
    expect(readSelectors('   ')).toEqual({ selectors: [], outside: false })
  })

  it.each([
    ['more than 1,000 letters', `${'.a'.repeat(500)}b`, `${'.a'.repeat(500)}`],
    ['more than 32 compounds in one selector', Array(33).fill('g').join(' '), Array(32).fill('g').join(' ')],
    ['more than 100 selectors', Array(101).fill('g').join(','), Array(100).fill('g').join(',')],
  ])('leaves out a rule that names %s, and reads one at the bound', (_, over, at) => {
    expect(readSelectors(over)).toEqual({ selectors: [], outside: true })
    expect(readSelectors(at).outside).toBe(false)
  })

  it.each([
    ['rect', 1],
    ['*', 0],
    ['g > rect + circle ~ path text', 5],
    ['.one', 100],
    ['rect.one.two', 201],
    ['#c', 10_000],
    ['g#a.one > rect[fill]', 10_202],
    ['[fill]', 100],
    ['[fill="red"]', 100],
    [':first-child', 100],
    [':only-child', 100],
    [':nth-child(2n+1)', 100],
    ['rect:nth-last-child(odd)', 101],
    [':root', 100],
    [':not(rect)', 1],
    [':not(.one)', 100],
    ['g:not(#a.one)', 10_101],
    [':not(:first-child)', 100],
    ['svg .one:not([fill]) > path:last-child', 302],
  ])('counts %s as the cascade does: %i', (text, specificity) => {
    expect(readSelectors(text).selectors.map((one) => one.specificity)).toEqual([specificity])
  })
})

describe('reading selectors goes through their letters once', () => {
  /** The places of the text that the reading asks for, in the order it asks. */
  const placesAsked = (text: string): number[] => {
    const places: number[] = []
    String.prototype.charCodeAt = function (this: string, at: number): number {
      if (String(this) === text) places.push(at)
      return charCodeAt.call(this, at)
    }
    readSelectors(text)
    String.prototype.charCodeAt = charCodeAt
    return places
  }

  it.each([
    ['every form of the set, in one list', IN_THE_SET.slice(0, 40).join(',')],
    ['a list whose every selector is outside the set', OUTSIDE_THE_SET.join(',')],
    ['250 brackets that open and never close', ':is('.repeat(250)],
    ['brackets inside each other, closed', `${':not('.repeat(100)}z${')'.repeat(100)}`],
    ['a count with 900 digits', `:nth-child(${'9'.repeat(900)}n+1)`],
    ['quotation marks that never close', `[a="${'x,'.repeat(400)}`],
    ['backslashes alone', '\\'.repeat(1000)],
    ['signs that join and nothing between them', '~'.repeat(1000)],
  ])('asks for each letter once, and never goes back: %s', (_, text) => {
    expect(text.length).toBeLessThanOrEqual(MOST.letters)
    const places = placesAsked(text)
    expect(places.length).toBeLessThanOrEqual(text.length)
    expect(places.every((at, i) => i === 0 || at > places[i - 1])).toBe(true)
  })

  it('asks for no letter of a rule over the bound', () => {
    expect(placesAsked(':is('.repeat(48_000))).toEqual([])
  })
})

describe('the reader\'s own matcher answers as a browser\'s does', () => {
  const tree = elementsOf(TREE)

  it.each(IN_THE_SET)('%s selects the elements of a small picture that the engine says it does', (text) => {
    expect(selected(text, tree)).toEqual(tree.filter((el) => el.matches(text)))
  })

  /** Every 68th of the app's own pictures: twenty of them. */
  const own = ((): string[] => {
    const under = (folder: string): string[] =>
      readdirSync(folder).flatMap((entry) => {
        const path = join(folder, entry)
        return statSync(path).isDirectory() ? under(path) : entry.endsWith('.svg') ? [path] : []
      })
    return under('builtin')
      .sort()
      .filter((_, i) => i % 68 === 5)
      .slice(0, 20)
  })()
  const ASKED_OF_PICTURES = [
    ...['path', '*', 'svg > *', 'svg path', 'g > path', 'g g', '* > * > *', '[fill]', '[fill="none"]', '[stroke-width]', '[d]', 'path[fill][stroke]'],
    ...['path:first-child', 'path:last-child', '*:only-child', 'path + path', 'path ~ path', 'g ~ path', 'circle ~ *', 'rect + *', ':root', ':root > g', ':not(path)'],
    ...['path:not([fill])', '*:nth-child(2n+1)', '*:nth-last-child(2)', 'g path:nth-child(odd)', 'rect, circle', 'svg > :not(g) ~ * + *', ':not(:first-child):not(:last-child)'],
  ]

  it('there are twenty of the app\'s own pictures to ask', () => {
    expect(own).toHaveLength(20)
  })

  it.each(ASKED_OF_PICTURES)('%s selects the elements of twenty of the app\'s own pictures that the engine says it does', (text) => {
    for (const path of own) {
      const picture = elementsOf(readFileSync(path, 'utf8'))
      expect(selected(text, picture).length, path).toBe(picture.filter((el) => el.matches(text)).length)
    }
  })

  /** One row of forty shapes after a title: every third is a circle, and two classes come round at their own paces. */
  const row = elementsOf(
    `<svg ${SVG}><g id="a"><title>t</title>${Array.from({ length: 40 }, (_, i) => `<${i % 3 === 2 ? 'circle' : 'rect'} class="${i % 7 === 3 ? 'one' : ''} ${i % 5 === 1 ? 'two' : ''}"/>`).join('')}</g><g><path class="two"/></g></svg>`,
  )
  /** Twenty selectors that look back along a row: plain, with a walk of its own on the left, with two `~`, and with `:not()` on either side. */
  const LOOKING_BACK = [
    ...['rect ~ rect', '.one ~ .two', '.two ~ .one', 'title ~ *', 'circle ~ *', '.missing ~ rect'],
    ...['g rect ~ circle', '#a .one ~ .two', 'g > .one ~ rect', 'svg > g ~ g rect ~ .two', 'g g ~ * path', 'rect + rect ~ rect', '.one ~ rect + rect'],
    ...['rect ~ rect ~ rect', 'title ~ g ~ path', '.one ~ .two ~ .one ~ *', ':not(.one) ~ rect', 'rect ~ :not(.one)', 'rect:not(.two) ~ :not(rect):not(g)', ':not(title) ~ :not(g) ~ :not(.two)'],
  ]
  /** The same elements in three orders: as they stand, from the last to the first, and every second one before the others. */
  const orders = (elements: Element[]): Element[][] => [elements, [...elements].reverse(), [...elements.filter((_, i) => i % 2 === 1), ...elements.filter((_, i) => i % 2 === 0).reverse()]]

  it('there are twenty selectors that look back along a row', () => {
    expect(LOOKING_BACK).toHaveLength(20)
  })

  it.each(LOOKING_BACK)('%s selects what the engine says it does, in whatever order the elements are asked', (text) => {
    for (const picture of [tree, row]) {
      const engine = picture.flatMap((el, i) => (el.matches(text) ? [i] : []))
      for (const order of orders(picture)) {
        const mine = new Set(selected(text, order))
        expect(picture.flatMap((el, i) => (mine.has(el) ? [i] : []))).toEqual(engine)
      }
    }
  })
})

describe('every element draws on the budget before it is held against a compound', () => {
  /** Twenty groups side by side, each ten deep in groups of its own, with a leaf at the bottom. */
  const rows = elementsOf(`<svg ${SVG}>${`${'<g>'.repeat(10)}<b/>${'</g>'.repeat(10)}`.repeat(20)}</svg>`)
  const leaves = rows.filter((el) => el.localName === 'b')
  const localName = Object.getOwnPropertyDescriptor(Element.prototype, 'localName') as PropertyDescriptor
  afterEach(() => {
    Object.defineProperty(Element.prototype, 'localName', localName)
  })

  /** Asks the selector of the last leaf with so many steps to draw: the steps drawn, and how often an element was held against a tag. */
  const asking = (text: string, steps: number): { drawn: number; held: number; refused: number } => {
    const count = { drawn: 0, held: 0, refused: 0 }
    const found = standings(rows[0], new Set())
    Object.defineProperty(Element.prototype, 'localName', {
      ...localName,
      get(this: Element): string {
        count.held += 1
        return localName.get?.call(this) as string
      },
    })
    const asked: Asked = {
      afford(wanted) {
        if (count.drawn + wanted > steps) {
          count.refused += 1
          return false
        }
        count.drawn += wanted
        return true
      },
      standing: (el) => found.get(el),
      classes: () => new Set(),
      attribute: (el, name) => el.getAttribute(name),
    }
    const [one] = readSelectors(text).selectors
    expect(selects(one, leaves[leaves.length - 1], asked)).toBe(false)
    return count
  }

  it.each([
    ['an ancestor that is not there', 'z b', 12],
    ['an ancestor of an ancestor of an ancestor, each time over', 'z g g g b', 562],
    ['an element before an ancestor', 'z ~ g b', 31],
    ['an element before an element before an ancestor', 'z ~ g ~ g b', 49],
  ])('holds an element as often as it drew a step, where a selector looks for %s', (_, text, holds) => {
    const count = asking(text, Number.POSITIVE_INFINITY)
    expect(count.held).toBe(holds)
    expect(count.drawn).toBe(holds)
  })

  it.each(['z b', 'z g g g b', 'z ~ g b', 'z ~ g ~ g b'])('holds nothing more once the budget says no: %s with five steps to draw', (text) => {
    expect(asking(text, 5)).toEqual({ drawn: 5, held: 5, refused: 1 })
  })

  it('draws more for a compound the longer it is: a step for every eight letters', () => {
    const [one] = readSelectors(`b${':not(z)'.repeat(100)}`).selectors
    const asked = unbounded(rows[0])
    expect(selects(one, leaves[0], asked)).toBe(true)
    expect(asked.drawn).toBe(1 + Math.floor(701 / 8))
  })
})

describe('a selector that looks back along a row (~) walks no stretch of the row twice', () => {
  /** The picture, a group, a title in it, and then so many bars side by side. */
  const chart = (bars: number): Element[] => elementsOf(`<svg ${SVG}><g><path class="title"/>${'<rect class="bar"/>'.repeat(bars)}</g></svg>`)

  /** What the walks have written down with the rows of these elements. */
  const writtenDown = (asked: Asked, elements: Element[]): number => {
    const rows = new Set(elements.map((el) => asked.standing(el)?.row))
    return [...rows].reduce((sum, row) => sum + (row?.walked?.size ?? 0), 0)
  }

  /** Asks the selector of the elements in their order, with one budget: how many it selects, the elements held beyond the one of each question, and what was written down. */
  const walks = (text: string, elements: Element[]): { selected: number; beyond: number; written: number } => {
    const [one] = readSelectors(text).selectors
    const budget = unbounded(elements[0])
    let held = 0
    const asked: Asked = {
      ...budget,
      afford(steps) {
        held += 1
        return budget.afford(steps)
      },
    }
    const selected = elements.filter((el) => selects(one, el, asked)).length
    return { selected, beyond: held - elements.length, written: writtenDown(asked, elements) }
  }

  it.each([
    [2000, '.title ~ .bar', 2000, 1],
    [2000, '.missing ~ .bar', 0, 2000],
    [20_000, '.title ~ .bar', 20_000, 1],
    [20_000, '.missing ~ .bar', 0, 20_000],
    [20_000, '.bar ~ .bar', 19_999, 2],
    [20_000, 'g .title ~ .bar', 20_000, 2],
    [20_000, 'svg > g > .title ~ .bar ~ .bar', 19_999, 5],
  ])('asks %i bars side by side for "%s": it selects %i, and the walks hold %i elements in all', (bars, text, selected, beyond) => {
    const found = walks(text, chart(bars))
    expect(found).toMatchObject({ selected, beyond })
    expect(found.written).toBeGreaterThan(0)
    expect(found.written).toBeLessThanOrEqual(found.beyond)
  })

  it.each(['.title ~ .bar', '.missing ~ .bar', '.bar ~ .bar'])('holds each element of a row once at the most, where the last is asked first: 2,000 bars for "%s"', (text) => {
    const found = walks(text, chart(2000).reverse())
    expect(found.beyond).toBeGreaterThan(0)
    expect(found.beyond).toBeLessThanOrEqual(2000)
  })

  it('walks no further than to the element it looks for, though a thousand others stand before that', () => {
    const elements = elementsOf(`<svg ${SVG}>${'<rect/>'.repeat(1000)}<circle/><path/><path/></svg>`)
    expect(walks('circle ~ path', elements)).toEqual({ selected: 2, beyond: 1, written: 1 })
  })

  it('writes nothing down for an element that has none before it', () => {
    const alone = elementsOf(`<svg ${SVG}><g><g><path/></g></g></svg>`)
    expect(walks('g ~ path', alone)).toEqual({ selected: 0, beyond: 0, written: 0 })
    expect(walks('* ~ * ~ *', alone)).toEqual({ selected: 0, beyond: 0, written: 0 })
  })

  it('writes nothing down where the budget ends the walk', () => {
    const elements = chart(2000)
    const found = standings(elements[0], new Set())
    let left = 10
    const asked: Asked = { ...unbounded(elements[0]), afford: (steps) => (left -= steps) >= 0, standing: (el) => found.get(el) }
    const [one] = readSelectors('.missing ~ .bar').selectors
    expect(selects(one, elements[elements.length - 1], asked)).toBe(false)
    expect(left).toBeLessThan(0)
    expect(writtenDown(asked, elements)).toBe(0)
  })
})

describe('the sources of the reader of pictures', () => {
  const FOLDER = 'src/art/'
  const ENGINE = ['matches', 'querySelector', 'querySelectorAll', 'closest', 'webkitMatchesSelector', 'getElementsByTagName', 'getElementsByTagNameNS', 'getElementsByClassName']
  /** The two places that ask the engine, each with one typed word of the reader's own: for what the parser says of a file it refused, and for every element. */
  const TYPED: Record<string, string[]> = { 'importSvg.ts': ["getElementsByTagName('___________')", "querySelectorAll('_')"] }
  const sources = readdirSync(FOLDER, { recursive: true, encoding: 'utf8' }).filter(isCarried).sort()

  /** Each place of the code where one of the engine's names stands, with what it is handed. */
  const named = new RegExp(`\\b(${ENGINE.join('|')})\\b(\\([^)]*\\))?`, 'g')
  const asksOfTheEngine = (code: string): string[] => [...code.matchAll(named)].map(([found]) => found)

  it('are found', () => {
    expect(sources).toEqual(expect.arrayContaining(['importSvg.ts', 'selectors.ts', 'parse.ts']))
  })

  it.each(sources)('%s hands the engine no selector', (file) => {
    expect(asksOfTheEngine(scanSource(readFileSync(FOLDER + file, 'utf8')).code)).toEqual(TYPED[file] ?? [])
  })

  it('hand a text to a parser of the browser at one place, which asks for XML: an HTML parser builds what no count of a text binds', () => {
    const handed = sources.flatMap((file) => [...readFileSync(FOLDER + file, 'utf8').matchAll(/\bparseFromString\(([^)]*)\)/g)].map(([, said]) => `${file}: ${said}`))
    expect(handed).toEqual(["importSvg.ts: text, 'image/svg+xml'"])
  })

  it('the file that reads selectors runs no pattern', () => {
    const { patterns, code } = scanSource(readFileSync(`${FOLDER}selectors.ts`, 'utf8'))
    expect(patterns).toEqual([])
    expect(code).not.toContain('RegExp')
  })

  it('the file that reads selectors asks no element for an attribute: the picture hands it what the element says', () => {
    expect(scanSource(readFileSync(`${FOLDER}selectors.ts`, 'utf8')).code).not.toContain('getAttribute')
  })

  it.each([
    ['el.matches(selector)', ['matches(selector)']],
    ['root.querySelector(said)', ['querySelector(said)']],
    ['el.closest(text) ?? el.webkitMatchesSelector(text)', ['closest(text)', 'webkitMatchesSelector(text)']],
    ['xml.getElementsByTagName(named).length + xml.getElementsByClassName(said).length', ['getElementsByTagName(named)', 'getElementsByClassName(said)']],
    ['const matching = selects(rule.selector, el, asked)', []],
  ])('the rule finds what it looks for: %s', (code, found) => {
    expect(asksOfTheEngine(code)).toEqual(found)
  })
})
