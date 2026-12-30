// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { quickestOf } from '../testing/time'
import { artworkShapeFromFile, importSvgArtwork } from './importSvg'
import { IN_THE_SET, OF_A_STATE, OUTSIDE_THE_SET } from './testing/selectorForms'
import { brokenBound, countText } from './textCount'

/** The rings that the importer hands over to have each asked of every other, which is how the holes of a filled outline are found. */
const paired = vi.hoisted(() => ({ rings: 0 }))
vi.mock('./flatten', async (original) => {
  const flatten = await original<typeof import('./flatten')>()
  const toRegions: typeof flatten.toRegions = (rings, rule) => {
    paired.rings += rings.length
    return flatten.toRegions(rings, rule)
  }
  return { ...flatten, toRegions }
})

/**
 * What the importer asks of its own reader and matcher of selectors. Of the matcher: the questions, those of them
 * that are asked of an element whose id begins with "t", the elements that were held against a part of a selector
 * (each draws on the budget first) and the steps they drew. Of the reader: the letters of the selectors it was
 * handed, and the letters it asked the text for.
 */
const own = vi.hoisted(() => ({ asked: 0, askedOfT: 0, held: 0, drawn: 0, letters: 0, fetched: 0 }))
vi.mock('./selectors', async (original) => {
  const selectors = await original<typeof import('./selectors')>()
  const selects: typeof selectors.selects = (selector, el, asked) => {
    own.asked += 1
    if (el.getAttribute('id')?.startsWith('t')) own.askedOfT += 1
    const afford: typeof asked.afford = (steps) => {
      const paid = asked.afford(steps)
      if (paid) {
        own.held += 1
        own.drawn += steps
      }
      return paid
    }
    return selectors.selects(selector, el, { ...asked, afford })
  }
  const readSelectors: typeof selectors.readSelectors = (text) => {
    own.letters += text.length
    const letterAt = String.prototype.charCodeAt
    String.prototype.charCodeAt = function (this: string, at: number): number {
      own.fetched += 1
      return letterAt.call(this, at)
    }
    try {
      return selectors.readSelectors(text)
    } finally {
      String.prototype.charCodeAt = letterAt
    }
  }
  return { ...selectors, selects, readSelectors }
})
beforeEach(() => {
  Object.assign(own, { asked: 0, askedOfT: 0, held: 0, drawn: 0, letters: 0, fetched: 0 })
})

/*
 * Pictures within the 200,000 characters that a pack's picture may have, each of which once held the page still
 * for seconds or minutes while it was read. The importer reads a picture in one go, before it answers its
 * promise, so the time of the call is the time of the reading.
 *
 * Where a count can be taken from outside the importer, a case holds the count and not the time, so that a busy
 * machine does not fail it: how often an element is asked for what it says, what an expression is handed, how
 * many numbers are written out, whether the reading says that it stopped.
 */
const OPENS = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="50" height="50" fill="#123456"/>'
const CUT_SHORT = 'The picture asks for too much work; only the first part of it was read.'
const LEFT_OUT = 'Some style rules of the picture could not be read and were left out.'
/** The steps that one picture may draw. */
const BUDGET = 1_000_000
const SIMPLIFIED = 'Very detailed outlines were simplified.'

/** The element of the id "a" drawn a thousand times for each of the `tops`: three groups of ten copies, one in the other. */
const copied = (a: string, tops = 9): string =>
  `${OPENS}<defs>${a}<g id="b">${'<use href="#a"/>'.repeat(10)}</g><g id="c">${'<use href="#b"/>'.repeat(10)}</g><g id="d">${'<use href="#c"/>'.repeat(10)}</g></defs>${'<use href="#d"/>'.repeat(tops)}</svg>`

const real = {
  getAttribute: Element.prototype.getAttribute,
  getAttributeNames: Element.prototype.getAttributeNames,
  attributes: Object.getOwnPropertyDescriptor(Element.prototype, 'attributes') as PropertyDescriptor,
  children: Object.getOwnPropertyDescriptor(Element.prototype, 'children') as PropertyDescriptor,
  exec: RegExp.prototype.exec,
  toFixed: Number.prototype.toFixed,
  hypot: Math.hypot,
  set: Map.prototype.set,
  map: Array.prototype.map,
  sort: Array.prototype.sort,
  textContent: Object.getOwnPropertyDescriptor(Node.prototype, 'textContent') as PropertyDescriptor,
}
afterEach(() => {
  Element.prototype.getAttribute = real.getAttribute
  Element.prototype.getAttributeNames = real.getAttributeNames
  Object.defineProperty(Element.prototype, 'attributes', real.attributes)
  Object.defineProperty(Element.prototype, 'children', real.children)
  RegExp.prototype.exec = real.exec
  Number.prototype.toFixed = real.toFixed
  Math.hypot = real.hypot
  Map.prototype.set = real.set
  Array.prototype.map = real.map
  Array.prototype.sort = real.sort
  Object.defineProperty(Node.prototype, 'textContent', real.textContent)
})

/**
 * Counts how often elements are asked for an attribute by its name, and the element of the id "a" for all that
 * it says. Whoever asks for all asks an element for its names and then for each of them in their order: those
 * are counted as the one pass they are, not under their names.
 */
function countReads(): { named: (name: string) => number; allOfA: () => number } {
  const named = new Map<string, number>()
  let allOfA = 0
  /** The names that the pass at work has still to ask its element for. */
  let pass: { of: Element; names: string[] } | null = null
  Element.prototype.getAttributeNames = function (this: Element): string[] {
    if (real.getAttribute.call(this, 'id') === 'a') allOfA += 1
    const names = real.getAttributeNames.call(this)
    pass = { of: this, names: [...names] }
    return names
  }
  Element.prototype.getAttribute = function (this: Element, name: string): string | null {
    if (pass?.of === this && pass.names[0] === name) pass.names.shift()
    else named.set(name, (named.get(name) ?? 0) + 1)
    return real.getAttribute.call(this, name)
  }
  return { named: (name) => named.get(name) ?? 0, allOfA: () => allOfA }
}

/**
 * Watches all that the element of the id "a" says: how often it is asked how many things it says, and how often
 * for anything else of them (the way through them: by its names, one by its place, one by its name).
 */
function watchSaid(): { counted: () => number; goneThrough: () => number } {
  let counted = 0
  let goneThrough = 0
  Element.prototype.getAttributeNames = function (this: Element): string[] {
    if (real.getAttribute.call(this, 'id') === 'a') goneThrough += 1
    return real.getAttributeNames.call(this)
  }
  Object.defineProperty(Element.prototype, 'attributes', {
    ...real.attributes,
    get(this: Element): NamedNodeMap {
      const said = real.attributes.get?.call(this) as NamedNodeMap
      if (real.getAttribute.call(this, 'id') !== 'a') return said
      return new Proxy(said, {
        get(target, key) {
          if (key === 'length') counted += 1
          else goneThrough += 1
          const value: unknown = Reflect.get(target, key, target)
          return typeof value === 'function' ? value.bind(target) : value
        },
      })
    },
  })
  return { counted: () => counted, goneThrough: () => goneThrough }
}

/**
 * Watches the expressions at work. For each one that is handed a text of a thousand characters or more: how
 * often, and the longest stretch it found. An expression that looks only where it stands is marked "at".
 */
function watchExpressions(): Map<string, { times: number; longest: number }> {
  const seen = new Map<string, { times: number; longest: number }>()
  RegExp.prototype.exec = function (this: RegExp, text: string): RegExpExecArray | null {
    const found = real.exec.call(this, text)
    if (text.length >= 1000) {
      const key = `${this.sticky ? 'at ' : ''}${this.source}`
      const entry = seen.get(key) ?? { times: 0, longest: 0 }
      seen.set(key, { times: entry.times + 1, longest: Math.max(entry.longest, found ? found[0].length : 0) })
    }
    return found
  }
  return seen
}

/** Counts how often a number is written out. */
function countWritten(): () => number {
  let written = 0
  Number.prototype.toFixed = function (this: number, digits?: number): string {
    written += 1
    return real.toFixed.call(this, digits)
  }
  return () => written
}

/** Counts how often the length of a line is asked for, which a point held against one side of an outline asks once. */
function countRoots(): () => number {
  let roots = 0
  Math.hypot = (x: number, y: number): number => {
    roots += 1
    return real.hypot(x, y)
  }
  return () => roots
}

/** Counts how often something is laid down for the property `fill`. */
function countLaid(): () => number {
  let laid = 0
  Map.prototype.set = function (this: Map<unknown, unknown>, key: unknown, value: unknown) {
    if (key === 'fill') laid += 1
    return real.set.call(this, key, value)
  } as typeof real.set
  return () => laid
}

/**
 * Counts the corners that are gone to one by one in lists of exactly `corners` points. Past `most` such a list
 * is handed back empty: a case counts the corners, it does not wait for them.
 */
function countCorners(corners: number, most: number): () => number {
  let gone = 0
  Array.prototype.map = function (this: unknown[], ...args: Parameters<typeof real.map>): unknown[] {
    if (this.length !== corners || typeof (this[0] as { x?: unknown } | null)?.x !== 'number') return real.map.apply(this, args)
    gone += corners
    return gone > most ? [] : real.map.apply(this, args)
  } as typeof real.map
  return () => gone
}

/** Counts the entries of all the lists that are sorted. */
function countSorted(): () => number {
  let sorted = 0
  Array.prototype.sort = function (this: unknown[], ...args: Parameters<typeof real.sort>): unknown[] {
    sorted += this.length
    return real.sort.apply(this, args)
  } as typeof real.sort
  return () => sorted
}

/** An outline of so many points all over the picture that no pass makes simpler: the same points at every run. */
function scribble(points: number): string {
  let seed = 12_345
  const next = (): number => {
    seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff
    return (seed >> 8) % 100
  }
  return `M0 0${Array.from({ length: points }, () => `L${next()} ${next()}`).join('')}`
}

const TRANSFORM = '(matrix|translate'

/**
 * So many rules of one selector, and in <defs> the groups of the ids "t0", "t1"…, each drawn by a <use>. The
 * groups stand after so many empty elements and so deep in others. `apart`: each group has a parent of its own
 * and stands there after its own others, in its own depth. `parent`: what one group around them all says.
 */
const asking = (selector: string, { before = 8000, groups = 10, deep = 0, rules = 2000, apart = false, parent = '' } = {}): string => {
  const ids = Array.from({ length: groups }, (_, i) => `t${i}`)
  const after = (made: string): string => `${'<b/>'.repeat(before)}${'<b>'.repeat(deep)}${made}${'</b>'.repeat(deep)}`
  const made = apart ? ids.map((id) => `<g>${after(`<g id="${id}"/>`)}</g>`).join('') : after(ids.map((id) => `<g id="${id}"/>`).join(''))
  const inDefs = parent ? `<g ${parent}>${made}</g>` : made
  return `${OPENS}<style>${`${selector}{fill:red}`.repeat(rules)}</style><defs>${inDefs}</defs>${ids.map((id) => `<use href="#${id}"/>`).join('')}</svg>`
}

describe('a picture that would hold the page still', () => {
  it('is read within a second where it holds 49,960 comments that never close', () => {
    const picture = `${OPENS}${'<!--'.repeat(49_960)}`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    expect(quickestOf(3, () => void importSvgArtwork(picture))).toBeLessThan(1000)
  })

  it('is read within a second where its style holds 66,000 comments that never close', () => {
    const picture = `${OPENS}<style>${'/* '.repeat(66_000)}</style></svg>`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    expect(quickestOf(3, () => void importSvgArtwork(picture))).toBeLessThan(1000)
  })

  it('reads no rule that names more selectors than the reader takes: one block of 59,000 for 20,000 groups is left out, and that is said', async () => {
    const picture = `${OPENS}<style>${Array.from({ length: 59_000 }, () => 'a').join(',')}{fill:red}</style>${'<g/>'.repeat(20_000)}</svg>`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    const read = await importSvgArtwork(picture)
    expect(own).toMatchObject({ asked: 0, fetched: 0 })
    expect(read?.problems).toEqual([LEFT_OUT])
  }, 120_000)

  it('asks its style rules of its elements a million times at the most: 2,000 rules for 20,000 groups', async () => {
    const picture = `${OPENS}<style>${'a{fill:red}'.repeat(2000)}</style>${'<g/>'.repeat(20_000)}</svg>`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    const read = await importSvgArtwork(picture)
    expect(own.asked).toBeGreaterThan(BUDGET * 0.9)
    expect(own.asked).toBeLessThanOrEqual(BUDGET)
    expect(read?.problems).toContain(CUT_SHORT)
  }, 120_000)

  it.each([
    ['a width of 40,000 digits that end in something else', `<circle r="5"/><rect width="${'1'.repeat(40_000)}!" height="5"/>`],
    ['a fill that names a paint server after 3,000 spaces and never closes', `<rect width="5" height="5" fill="url(${' '.repeat(3000)}x"/>`],
    ['a clip-path that names its outline after 60,000 spaces and never closes', `<g clip-path="url(#${' '.repeat(60_000)}x"><circle r="5"/></g>`],
  ])('is read within a second where it holds %s', (_, part) => {
    expect(quickestOf(3, () => void importSvgArtwork(`${OPENS}${part}</svg>`))).toBeLessThan(1000)
  })
})

describe('an expression over a picture cannot start again from every letter', () => {
  it('hands the expression of a transform nothing after the last closing bracket, where 33,000 brackets open and none closes', async () => {
    const picture = `${OPENS}<g transform="${'scale('.repeat(33_000)}"><circle r="5"/></g></svg>`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    const seen = watchExpressions()
    await importSvgArtwork(picture)
    expect([...seen.keys()].filter((key) => key.startsWith(TRANSFORM))).toEqual([])
  })

  it('takes a name of 199,800 letters on the root whole, though no "=" follows it', async () => {
    const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" ${'a'.repeat(199_800)}><rect width="50" height="50" fill="#123456"/></svg>`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    const seen = watchExpressions()
    await importSvgArtwork(picture)
    const names = [...seen].filter(([key]) => key.startsWith('([A-Za-z_:]'))
    expect(names.map(([, found]) => found.longest)).toEqual([199_800])
  }, 120_000)

  it.each([
    ['40,000 square brackets open in it and none closes', '['.repeat(40_000)],
    ['20,000 pseudo-classes open a bracket in it and none closes', ':a('.repeat(20_000)],
    ['it is of the forms that the reader understands', 'svg > g.a:not(.b) ~ rect[fill="red"]:nth-child(2n+1)'],
  ])('hands no expression a selector, where %s', async (_, selector) => {
    let handed = 0
    RegExp.prototype.exec = function (this: RegExp, text: string): RegExpExecArray | null {
      if (text === selector) handed += 1
      return real.exec.call(this, text)
    }
    await importSvgArtwork(`${OPENS}<style>${selector}{fill:red}</style></svg>`)
    expect(handed).toBe(0)
  })
})

describe('what an element says is read once, however often a picture copies it', () => {
  it('reads a transform of 400 brackets once and not for each of 9,000 copies', async () => {
    const seen = watchExpressions()
    const reads = countReads()
    await importSvgArtwork(copied(`<g id="a" transform="${'scale('.repeat(400)}"/>`))
    expect([...seen.keys()].filter((key) => key.startsWith(TRANSFORM))).toEqual([])
    expect(reads.allOfA()).toBeLessThanOrEqual(2)
  })

  it('reads a transform of 200 parts once: one question for each part and one to find no more', async () => {
    const seen = watchExpressions()
    await importSvgArtwork(copied(`<g id="a" transform="${'scale(1) '.repeat(200)}"/>`))
    const transforms = [...seen].filter(([key]) => key.startsWith(TRANSFORM))
    expect(transforms.map(([, found]) => found.times)).toEqual([201])
  })

  it('reads the outline of a path of 380 segments once, and lays no more copies of it for drawing than the budget pays for', async () => {
    const reads = countReads()
    const written = countWritten()
    const read = await importSvgArtwork(copied(`<path id="a" d="M0 0${' L9 1 L2 8'.repeat(190)}Z" fill="#123456"/>`))
    expect(reads.named('d')).toBe(1)
    // Written out once, 9,000 copies of 381 points are 6.9 million numbers. The budget pays for about 1,300 copies.
    expect(written()).toBeLessThan(2_000_000)
    expect(read?.problems).toContain(CUT_SHORT)
  })

  it('reads a style attribute of 40,000 characters once for its element', async () => {
    const reads = countReads()
    await importSvgArtwork(copied(`<g id="a" style="${'x:y;'.repeat(10_000)}"/>`))
    // The picture has 46 elements, and 20,000 are visited.
    expect(reads.named('style')).toBeLessThanOrEqual(46)
  })

  it('goes through the 256 attributes of an element twice: for what could run, and for what it says', async () => {
    const said = watchSaid()
    await importSvgArtwork(copied(`<g id="a" ${says(255)}/>`))
    expect(said.goneThrough()).toBe(2)
  })

  it('asks each of the 39 <use> elements once what it copies', async () => {
    const reads = countReads()
    await importSvgArtwork(copied('<g id="a"/>'))
    expect(reads.named('href')).toBe(39)
  })

  it('reads a paint once for all the copies that are painted with it', async () => {
    const seen = watchExpressions()
    await importSvgArtwork(copied(`<rect id="a" width="5" height="5" fill="rgb(1, 2, 3${' '.repeat(1000)})"/>`))
    expect(seen.get('^(rgba?|hsla?)\\(([^)]*)\\)$')?.times).toBe(1)
  })

  it('reads the 1,000 stops of a gradient once, however many paints name it', async () => {
    const stops = '<stop offset="0.5" stop-color="#fff"/>'.repeat(1000)
    const painted = Array.from({ length: 3000 }, (_, i) => `<rect width="9" height="9" fill="url(#g) #${i + 4096}"/>`).join('')
    const picture = `${OPENS}<linearGradient id="g">${stops}</linearGradient>${painted}</svg>`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    const reads = countReads()
    await importSvgArtwork(picture)
    expect(reads.named('offset')).toBe(1000)
  }, 120_000)

  it('reads a <clipPath> once for all that are seen through it, and pays for its outline each time it is placed', async () => {
    const clip = `<clipPath id="k"><path d="M0 0${' L9 1 L2 8'.repeat(1000)}Z"/></clipPath>`
    const reads = countReads()
    const read = await importSvgArtwork(copied(`${clip}<g id="a" clip-path="url(#k)"><rect width="9" height="9"/></g>`, 3))
    expect(reads.named('clipPathUnits')).toBe(1)
    expect(read?.problems).toContain(CUT_SHORT)
  }, 120_000)

  it('reads what a stop says once, however many gradients borrow it: 1,400 do, and its style says 14,000 things', async () => {
    const stop = `<stop id="a" offset="0.5" style="${'fill:a;'.repeat(14_000)}stop-color:#123456"/>`
    const borrowers = Array.from({ length: 1400 }, (_, i) => `<linearGradient id="g${i}" href="#b"/>`).join('')
    const painted = Array.from({ length: 700 }, (_, i) => `<rect width="9" height="9" fill="url(#g${2 * i})" stroke="url(#g${2 * i + 1})"/>`).join('')
    const picture = `${OPENS}<defs><linearGradient id="b">${stop}</linearGradient>${borrowers}</defs>${painted}</svg>`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    const reads = countReads()
    await importSvgArtwork(picture)
    // Its attributes are gone through twice: for what could run, and for what it says.
    expect(reads.allOfA()).toBe(2)
    expect(reads.named('offset')).toBe(1)
  }, 120_000)

  it('asks a shape once what it says, however many <clipPath> copy it: 1,300 do, and its style says 14,000 things', async () => {
    const clips = Array.from({ length: 1300 }, (_, i) => `<clipPath id="k${i}"><use href="#a"/></clipPath>`).join('')
    const seen = Array.from({ length: 1300 }, (_, i) => `<g clip-path="url(#k${i})"/>`).join('')
    const picture = `${OPENS}<defs><path id="a" d="M0 0L9 0L9 9Z" style="${'fill:a;'.repeat(14_000)}"/>${clips}</defs>${seen}</svg>`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    const reads = countReads()
    await importSvgArtwork(picture)
    expect(reads.allOfA()).toBe(2)
  }, 120_000)

  it('asks a gradient once which other it borrows its stops from, however many borrow from it in their turn: 300 do', async () => {
    const borrowers = Array.from({ length: 300 }, (_, i) => `<linearGradient id="g${i}" href="#b"/><rect width="9" height="9" fill="url(#g${i})"/>`).join('')
    const reads = countReads()
    await importSvgArtwork(`${OPENS}<linearGradient id="b" href="#none"/>${borrowers}</svg>`)
    // Each of the 300 once, and the one they borrow from once.
    expect(reads.named('href')).toBe(301)
  })

  it('reads a paint once, whatever colour each of the 2,000 shapes painted with it calls its own', async () => {
    const shapes = Array.from({ length: 2000 }, (_, i) => `<rect color="#${i + 4096}" width="5" height="5"/>`).join('')
    const seen = watchExpressions()
    await importSvgArtwork(`${OPENS}<g fill="rgb(1, 2, 3${' '.repeat(1000)})">${shapes}</g></svg>`)
    expect(seen.get('^(rgba?|hsla?)\\(([^)]*)\\)$')?.times).toBe(1)
  })
})

describe('a style sheet that lies inside others', () => {
  it('is read once, not once for each of the 400 it lies in', async () => {
    const seen = watchExpressions()
    await importSvgArtwork(`${OPENS}${'<style>'.repeat(400)}${'a{fill:red}'.repeat(8000)}${'</style>'.repeat(400)}</svg>`)
    expect(seen.get('<!\\[CDATA\\[|\\]\\]>|<!--|-->')?.times).toBe(1)
  }, 120_000)

  it('is asked for its own text, not for the text of everything inside it: 450 sheets, one inside the other', async () => {
    let asked = 0
    Object.defineProperty(Node.prototype, 'textContent', {
      ...real.textContent,
      get(this: Node): string | null {
        asked += 1
        return real.textContent.get?.call(this) as string | null
      },
    })
    const read = await importSvgArtwork(`${OPENS}${'<style>'.repeat(450)}a${'</style>'.repeat(450)}</svg>`)
    expect(asked).toBe(0)
    expect(read?.problems).toEqual([])
  }, 120_000)
})

describe('a style rule whose selector goes beyond the element it is asked of', () => {
  it.each([
    ['an earlier sibling, of ten groups that stand after 8,000 others', 'z~*', {}],
    ['an earlier sibling of an ancestor, of ten groups whose parent stands after 8,000 others', 'z~* *', { deep: 1 }],
    ['an ancestor, of five groups that stand 450 deep', 'z *', { before: 0, groups: 5, deep: 450 }],
  ])('pays for the walk: 2,000 rules that ask for %s are not all asked', async (_, selector, where) => {
    const picture = asking(selector, where)
    expect(picture.length).toBeLessThanOrEqual(200_000)
    const read = await importSvgArtwork(picture)
    // Every rule asked of every group is 20,000 questions, or 10,000 of the five; each holds all that stand before or above.
    expect(own.askedOfT).toBeLessThan(4000)
    expect(own.held).toBeGreaterThan(BUDGET * 0.9)
    expect(own.held).toBeLessThanOrEqual(BUDGET)
    expect(read?.problems).toContain(CUT_SHORT)
  }, 120_000)

  it('leaves out a rule whose walk would start again from every sibling it goes to, and says so: 8,000 times 8,000 for each question, had it been asked', async () => {
    const read = await importSvgArtwork(asking(':is(z~*)~*'))
    expect(own.asked).toBe(0)
    expect(read?.problems).toEqual([LEFT_OUT])
  }, 120_000)

  it('draws one step where the selector stays at the element and one more where it goes to its parent: 50 such rules are asked of each of 3,000 shapes side by side, and the picture is read whole', async () => {
    const rules = Array.from({ length: 50 }, (_, i) => `${i % 2 ? 'svg > ' : ''}.c${i}{fill:#${i + 16}0000}`).join('')
    const shapes = Array.from({ length: 3000 }, (_, i) => `<rect class="c${i % 50}" x="${i % 97}" y="${i % 89}" width="1" height="1"/>`).join('')
    const read = await importSvgArtwork(`${OPENS}<style>${rules}</style>${shapes}</svg>`)
    // Every rule is asked of every shape, of the rectangle and of the picture itself. One rule selects each shape, and every second rule then looks at its parent.
    expect(own.asked).toBe(3002 * 50)
    expect(own.held).toBe(3002 * 50 + 1500)
    expect(own.drawn).toBe(own.held)
    expect(read?.problems).not.toContain(CUT_SHORT)
  }, 120_000)

  it('draws a step for every eight elements of the picture when a selector first asks where one stands: 40,000 more elements that no rule goes to leave the walks 5,000 steps fewer', async () => {
    const picture = asking('z~*')
    const read = await importSvgArtwork(picture)
    const drawn = own.drawn
    const more = await importSvgArtwork(picture.replace('</defs>', `<g>${'<b/>'.repeat(39_999)}</g></defs>`))
    expect(read?.problems).toContain(CUT_SHORT)
    expect(more?.problems).toContain(CUT_SHORT)
    expect(drawn - (own.drawn - drawn)).toBe(5_000)
  }, 120_000)
})

/** The reading stopped short and nothing of what it read can stand: no picture, and the file is said to be too big. */
const tooBig = async (picture: string): Promise<void> => {
  expect(picture.length).toBeLessThanOrEqual(200_000)
  expect(await importSvgArtwork(picture)).toBeNull()
  const outcome = await artworkShapeFromFile(new File([picture], 'scribble.svg'))
  expect(outcome).toEqual({ failure: 'too-big', message: expect.stringContaining('“scribble.svg” is too big to turn into a shape.') })
}

describe('a picture that asks for more work than the budget has', () => {
  const stopped = async (picture: string): Promise<void> => {
    expect(picture.length).toBeLessThanOrEqual(200_000)
    expect((await importSvgArtwork(picture))?.problems).toContain(CUT_SHORT)
  }

  it('is not asked which of the 20,000 rings of one path lies in which other', async () => {
    await stopped(`${OPENS}<path d="${'M0 0h1v1z'.repeat(20_000)}" fill="#654321"/></svg>`)
  }, 120_000)

  it('is not asked about every tooth of sixty combs that lie between each other: the drawing order decides the heights', async () => {
    const comb = (at: number): string => `<path d="M${at} 0${'v80h.9v-80h59.1'.repeat(150)}" fill="#${at + 16}4321"/>`
    const combs = Array.from({ length: 60 }, (_, i) => comb(i)).join('')
    await stopped(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9100 100"><g transform="translate(1 1)">${combs}</g></svg>`)
  }, 120_000)

  it('pays for every look at the 8,000 children of a gradient that 1,900 others borrow their stops from', async () => {
    const borrowers = Array.from({ length: 1900 }, (_, i) => `<linearGradient id="g${i}" href="#none"/><rect width="9" height="9" fill="url(#g${i})"/>`).join('')
    await stopped(`${OPENS}<linearGradient id="none">${'<g/>'.repeat(8000)}</linearGradient>${borrowers}</svg>`)
  }, 120_000)

  it('stops at a million copies of a group that draws nothing', async () => {
    let copies = '<g id="l0"/>'
    for (let i = 1; i <= 6; i++) copies += `<g id="l${i}">${`<use href="#l${i - 1}"/>`.repeat(10)}</g>`
    await stopped(`${OPENS}<defs>${copies}</defs><use href="#l6"/></svg>`)
  }, 120_000)

  it('reads no selector of more letters than the reader takes: one of 98,000 is left out, and that is said', async () => {
    const read = await importSvgArtwork(`${OPENS}<style>g${':not(b)'.repeat(14_000)}{fill:red}</style>${'<g/>'.repeat(20_000)}</svg>`)
    expect(own).toMatchObject({ asked: 0, fetched: 0 })
    expect(read?.problems).toEqual([LEFT_OUT])
  }, 120_000)

  it('asks a rule the fewer times the longer its selector is: one of 981 letters draws 123 steps for each of the groups it is asked of', async () => {
    await stopped(`${OPENS}<style>g${':not(b)'.repeat(140)}{fill:red}</style>${'<g/>'.repeat(20_000)}</svg>`)
    expect(own.drawn).toBe(own.held * 123)
    expect(own.asked).toBeLessThan(BUDGET / 123)
  }, 120_000)

  it('simplifies an outline no further than the budget pays for, where every cut of its 12,000 points is lopsided', async () => {
    const zigzag = Array.from({ length: 12_000 }, (_, i) => `L${i} ${i % 2 ? i : -i}`).join('')
    const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -12000 12000 24000"><path d="M0 0${zigzag}" fill="none" stroke="#123456"/></svg>`
    // The outline is still longer than the format takes and is left out: the plate it stood on is no picture.
    await tooBig(picture)
  }, 120_000)

  it('reads no deeper than 500 elements inside each other, where a copy stands that deep: 300 groups hold a copy of 300 groups', async () => {
    const groups = (inside: string): string => `${'<g>'.repeat(300)}${inside}${'</g>'.repeat(300)}`
    await stopped(`${OPENS}<defs><g id="deep">${groups('<circle r="5"/>')}</g></defs>${groups('<use href="#deep"/>')}</svg>`)
  }, 120_000)

  it('pays for going to an element before it finds it too deep: a group of a thousand children that stands 500 deep is gone through a hundred times, not 46,656 times', async () => {
    const copies = (id: string, of: string): string => `<g id="${id}">${`<use href="#${of}"/>`.repeat(36)}</g>`
    const parts = `<g id="l0">${'<a/>'.repeat(1000)}</g>${copies('l1', 'l0')}${copies('l2', 'l1')}${copies('l3', 'l2')}`
    const childless = document.createElement('i')
    let lists = 0
    Object.defineProperty(Element.prototype, 'children', {
      ...real.children,
      get(this: Element): HTMLCollection {
        lists += 1
        // Past the bound a list is empty here: the case counts the lists, it does not wait for what is in them.
        return real.children.get?.call(lists > 1000 ? childless : this) as HTMLCollection
      },
    })
    const read = await importSvgArtwork(`${OPENS}<defs>${parts}</defs>${'<g>'.repeat(492)}<use href="#l3"/>${'</g>'.repeat(492)}</svg>`)
    expect(lists).toBeLessThan(1000)
    expect(read?.problems).toContain(CUT_SHORT)
  }, 120_000)

  it('lays the last thing a rule says of a property, where the rule says 14,000 things to each of 25,000 elements', async () => {
    const picture = `${OPENS}<style>*{${'fill:a;'.repeat(14_000)}}</style>${'<a/>'.repeat(25_000)}</svg>`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    const laid = countLaid()
    await importSvgArtwork(picture)
    // Once for each element. Every saying laid for every element would be 350 million.
    expect(laid()).toBeLessThan(100_000)
  }, 120_000)

  it('pays for what its rules say to an element: 2,000 rules that each say 16 things are laid for fewer than 200 elements', async () => {
    const names = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'fill-opacity', 'stroke-opacity']
    const said = names.map((name) => `${name}:a;${name}:b!important;`).join('')
    const laid = countLaid()
    // A block names a hundred selectors at the most: twenty blocks make the 2,000 rules.
    const block = `${Array.from({ length: 100 }, () => 'a').join(',')}{${said}}`
    await stopped(`${OPENS}<style>${block.repeat(20)}</style>${'<a/>'.repeat(600)}</svg>`)
    // Each rule lays two sayings of the fill for each element it matches.
    expect(laid()).toBeLessThan(200 * 2000 * 2)
  }, 120_000)

  it('writes an outline out again no more often than the budget pays for, where no pass takes a point of its 6,000 away, and leaves it out of the picture', async () => {
    const picture = `${OPENS}<defs><path id="p" d="${scribble(6000)}" fill="none" stroke="#123456"/></defs>${'<use href="#p"/>'.repeat(60)}</svg>`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    const written = countWritten()
    const read = await importSvgArtwork(picture)
    // The 60 copies are written out twice as they are placed: 1.4 million numbers. Fifteen passes over all of them would write 10.8 million more.
    expect(written()).toBeLessThan(3_000_000)
    // The format takes 60 parts and the rectangle is the least of the 61: with the outlines left out, nothing stands.
    expect(read).toBeNull()
  }, 120_000)

  it('does not call an outline simplified that it leaves out: 30 copies of one that no pass makes simpler, beside a rectangle that stays', async () => {
    const read = await importSvgArtwork(`${OPENS}<defs><path id="p" d="${scribble(6000)}" fill="none" stroke="#123456"/></defs>${'<use href="#p"/>'.repeat(30)}</svg>`)
    expect(read?.svg).toContain('<rect')
    expect(read?.svg).not.toContain('<path')
    expect(read?.problems).toContain(CUT_SHORT)
    expect(read?.problems).not.toContain(SIMPLIFIED)
  }, 120_000)

  /** Sixty copies of an outline that no pass makes simpler, and nothing else. */
  const scribbles = (points: number): string =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><path id="p" d="${scribble(points)}" fill="none" stroke="#123456"/></defs>${'<use href="#p"/>'.repeat(60)}</svg>`

  it('answers nothing where every outline is left out and only the plate under them would stand, and the file is said to be too big', async () => {
    await tooBig(scribbles(6000))
  }, 120_000)

  it('leaves out the outlines that the format has no room for, where every pass is paid and they still do not fit, and says that the picture is not whole', async () => {
    const read = await importSvgArtwork(scribbles(500))
    const outlines = read?.svg.match(/<path /g)?.length ?? 0
    expect(outlines).toBeGreaterThan(0)
    expect(outlines).toBeLessThan(60)
    expect(read?.problems).toContain(CUT_SHORT)
  }, 120_000)

  /** One filled path of so many squares, one inside the other, beside a small rectangle. */
  const squares = (count: number): string => {
    const side = 4 * count + 20
    let d = ''
    for (let i = 1; i <= count; i++) d += `M${i} ${i}H${side - i}V${side - i}H${i}Z`
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}"><rect width="50" height="50" fill="#654321"/><path d="${d}" fill="#123456" fill-rule="evenodd"/></svg>`
  }

  it('weighs asking every ring of a filled outline of every other: 7,000 squares, one inside the other, are not handed over to be asked', async () => {
    paired.rings = 0
    await stopped(squares(7000))
    // 49 million questions, had they been handed over. The rectangle beside them is.
    expect(paired.rings).toBeLessThan(7000)
  }, 120_000)

  it('finds the ring that a hole is cut out of in one pass over the rings around it, without sorting them: 2,000 squares, one inside the other', async () => {
    const sorted = countSorted()
    await importSvgArtwork(squares(2000))
    // Sorting the rings around each of the thousand holes would hand half a million entries to be sorted.
    expect(sorted()).toBeLessThan(100_000)
  }, 120_000)

  it('goes to no corner of a clip for a piece that has no point: 10,000 such pieces inside 480 clips of 500 corners', async () => {
    const round = Array.from({ length: 500 }, (_, i) => `${(50 + 45 * Math.cos((i / 500) * Math.PI * 2)).toFixed(5)},${(50 + 45 * Math.sin((i / 500) * Math.PI * 2)).toFixed(5)}`).join(' ')
    const parts = `<clipPath id="k"><polygon points="${round}"/></clipPath><path id="z" d="M50 50L50 50"/><g id="u">${'<use href="#z"/>'.repeat(100)}</g>`
    const picture = `${OPENS}<defs>${parts}</defs>${'<g clip-path="url(#k)">'.repeat(480)}${'<use href="#u"/>'.repeat(100)}${'</g>'.repeat(480)}</svg>`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    const gone = countCorners(500, 1_000_000)
    const read = await importSvgArtwork(picture)
    // The corners of each clip are gone through as it is read, where it stands. Every piece seen through every clip would be 2,400 million more.
    expect(gone()).toBeLessThan(1_000_000)
    expect(read?.problems).not.toContain(CUT_SHORT)
  }, 120_000)

  it('places the corners of a clip once for all the pieces that are seen through it: 100 squares inside four clips of 500 corners', async () => {
    const round = Array.from({ length: 500 }, (_, i) => `${(50 + 45 * Math.cos((i / 500) * Math.PI * 2)).toFixed(5)},${(50 + 45 * Math.sin((i / 500) * Math.PI * 2)).toFixed(5)}`).join(' ')
    const parts = `<clipPath id="k"><polygon points="${round}"/></clipPath><rect id="z" x="40" y="40" width="9" height="9" fill="#654321"/>`
    const picture = `${OPENS}<defs>${parts}</defs>${'<g clip-path="url(#k)">'.repeat(4)}${'<use href="#z"/>'.repeat(100)}${'</g>'.repeat(4)}</svg>`
    const gone = countCorners(500, 1_000_000)
    await importSvgArtwork(picture)
    // Placed again for every square, the four clips would be gone through a hundred times: 200,000 corners.
    expect(gone()).toBeLessThan(20_000)
  }, 120_000)

  it('pays for writing out what the frame of the picture leaves of an outline: 20 copies of one of 100,000 points are not all written', async () => {
    const loops = 'c40 0 40 40 0 40c-40 0-40-40 0-40'.repeat(2000)
    // The outline says its own height, so that no copy is asked whether it lies on another.
    const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><path id="p" d="M50 5${loops}L150 50L150 60Z" fill="#123456" data-raise="1"/></defs>${'<use href="#p"/>'.repeat(20)}</svg>`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    const written = countWritten()
    await importSvgArtwork(picture)
    // The 20 copies are written out twice as they are placed: a million numbers. Cut at the frame, each would be written out once more, point by point: four million more.
    expect(written()).toBeLessThan(2_000_000)
  }, 120_000)

  it('weighs a point held against the sides of a clip as a cut along them: five copies of a polygon of 8,000 points inside a round clip of 3,000 corners are not all asked about', async () => {
    const round = Array.from({ length: 3000 }, (_, i) => `${(50 + 45 * Math.cos((i / 3000) * Math.PI * 2)).toFixed(5)},${(50 + 45 * Math.sin((i / 3000) * Math.PI * 2)).toFixed(5)}`).join(' ')
    const star = Array.from({ length: 8000 }, (_, i) => `${(50 + (i % 2 ? 30 : 20) * Math.cos((i / 8000) * Math.PI * 2)).toFixed(2)},${(50 + (i % 2 ? 30 : 20) * Math.sin((i / 8000) * Math.PI * 2)).toFixed(2)}`).join(' ')
    const parts = `<clipPath id="k"><polygon points="${round}"/></clipPath><polygon id="s" points="${star}" fill="#123456" clip-path="url(#k)"/>`
    const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>${parts}</defs>${'<use href="#s"/>'.repeat(5)}</svg>`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    const roots = countRoots()
    await importSvgArtwork(picture)
    // One root for each of the 24 million pairs of a point and a side, for each copy that is asked about.
    expect(roots()).toBeLessThan(40_000_000)
  }, 120_000)

  /** Five thin frames of 20,000 points each around 21 zigzag lines: 987 corners of line work over the frames. */
  const framed = (): string => {
    const step = (100 / 5000).toFixed(4).slice(1)
    const frame = `M0 0${`h${step}`.repeat(5000)}${`v${step}`.repeat(5000)}${`h-${step}`.repeat(5000)}${`v-${step}`.repeat(5000)}ZM1 1L1 99L99 99L99 1Z`
    const zigzag = Array.from({ length: 47 }, (_, i) => `${(30 + i * 0.8).toFixed(1)},${i % 2 ? 45 : 55}`).join(' ')
    const parts = `<path id="f" d="${frame}" fill="#123456" fill-rule="evenodd"/><polyline id="m" points="${zigzag}" fill="none" stroke="#654321"/>`
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>${parts}</defs>${'<use href="#f"/>'.repeat(5)}${'<use href="#m"/>'.repeat(21)}</svg>`
  }

  it('weighs what it costs to ask whether a filled piece holds a point: 987 corners of line work are not all held against five frames of 20,000 points', async () => {
    const roots = countRoots()
    const read = await importSvgArtwork(framed())
    // Every corner held against every side of every frame asks for 99 million roots.
    expect(roots()).toBeLessThan(30_000_000)
    expect(read?.problems).toContain(CUT_SHORT)
  }, 120_000)

  it('still fits the outlines of a picture to the format when the budget was spent before: the five frames are in it', async () => {
    const read = await importSvgArtwork(framed())
    expect(read?.problems).toContain(CUT_SHORT)
    expect(read?.svg.match(/<path [^>]*fill="#123456"/g)).toHaveLength(5)
  }, 120_000)
})

describe('an outline of very many points', () => {
  it('is cut along the frame of the picture, though a stretch of it has more points than one call can take', async () => {
    const loops = 'c40 0 40 40 0 40c-40 0-40-40 0-40'.repeat(5900)
    const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 5${loops}L150 50L150 60Z" fill="#123456"/></svg>`
    expect(picture.length).toBeLessThanOrEqual(200_000)
    await expect(importSvgArtwork(picture)).resolves.toBeDefined()
  }, 120_000)
})

describe('a large picture as a drawing tool writes it', () => {
  it('is read whole: 5,000 shapes that a hundred style rules paint', async () => {
    const rules = Array.from({ length: 100 }, (_, i) => `.c${i}{fill:#${i + 16}0000}`).join('')
    const shapes = Array.from({ length: 5000 }, (_, i) => `<path class="c${i % 100}" d="M${i % 97} ${i % 89}c1 0 2 1 2 2s-1 2-2 2-2-1-2-2 1-2 2-2z"/>`).join('')
    const read = await importSvgArtwork(`${OPENS}<style>${rules}</style>${shapes}</svg>`)
    // Every rule is asked of every shape, of the rectangle and of the picture itself.
    expect(own.asked).toBe(5002 * 100)
    expect(read?.problems).not.toContain(CUT_SHORT)
  }, 120_000)
})

describe('no selector of a picture is handed to the engine', () => {
  const ENGINE = ['matches', 'querySelector', 'querySelectorAll', 'closest', 'webkitMatchesSelector']
  /** Each way the engine can be asked for a selector, where an element, a document or a part of one keeps it. */
  const ways = [Element.prototype, Document.prototype, DocumentFragment.prototype].flatMap((holder) =>
    ENGINE.filter((name) => Object.hasOwn(holder, name)).map((name) => ({ holder, name, real: Object.getOwnPropertyDescriptor(holder, name) as PropertyDescriptor })),
  )
  afterEach(() => {
    for (const { holder, name, real } of ways) Object.defineProperty(holder, name, real)
  })

  /** Every time the engine is asked from now on, with what it is handed. */
  const watchEngine = (): string[] => {
    const asked: string[] = []
    for (const { holder, name, real } of ways) {
      Object.defineProperty(holder, name, {
        ...real,
        value(this: unknown, selector: string): unknown {
          asked.push(`${name} ${selector}`)
          return (real.value as (selector: string) => unknown).call(this, selector)
        },
      })
    }
    return asked
  }

  const SHAPES = '<g id="a" class="one two"><rect class="one" width="9" height="9" fill="red"/><circle id="c" r="4"/><g><path d="M0 0h9v9z"/></g></g><use href="#c"/>'
  /** A sheet of every form the reader understands, of forty it does not, and of ten states. */
  const SHEET = [...IN_THE_SET, ...OUTSIDE_THE_SET, ...OF_A_STATE].map((selector) => `${selector}{stroke:red}`).join('\n')

  it('watches each of the five ways', () => {
    expect(new Set(ways.map(({ name }) => name))).toEqual(new Set(ENGINE))
  })

  it('asks the engine for every element by a word of its own, once, and for nothing else', async () => {
    const asked = watchEngine()
    const read = await importSvgArtwork(`${OPENS}<style>${SHEET}</style>${SHAPES}</svg>`)
    expect(asked).toEqual(['querySelectorAll *'])
    expect(own.asked).toBeGreaterThan(1000)
    expect(read?.problems).toContain(LEFT_OUT)
  })

  it('finds the picture in a page by a walk of the text, and asks the engine for nothing more, where the file is not a well-formed picture', async () => {
    const asked = watchEngine()
    const read = await importSvgArtwork(`<p>a picture & its page</p>${OPENS}<style>${SHEET}</style>${SHAPES}</svg>`)
    expect(asked).toEqual(['querySelectorAll *'])
    expect(read?.problems).toContain(LEFT_OUT)
  })

  it('holds a class and an id to the letter in such a file too, where an engine would take a capital for a small letter', async () => {
    const shapes = '<rect class="Plate" width="50" height="50" fill="#111111"/><rect id="Mark" x="50" width="50" height="50" fill="#222222"/>'
    const rules = '.plate{fill:#ff0000}#mark{fill:#00ff00}.Plate{fill:#0000ff}#Mark{fill:#ff00ff}'
    const read = await importSvgArtwork(`<p>a picture & its page</p><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>${rules}</style>${shapes}</svg>`)
    expect(read?.svg.match(/fill="#[0-9a-f]{6}"/g)).toEqual(['fill="#0000ff"', 'fill="#ff00ff"'])
  })
})

/** So many attributes that say nothing. */
const says = (attributes: number): string => Array.from({ length: attributes }, (_, i) => `a${i.toString(36)}=""`).join(' ')

/** So many rules of one selector, and a group of the id "a" that says so many other things, with so many empty groups in it. */
const fat = (rules: number, selector: string, attributes: number, children: number): string =>
  `${OPENS}<style>${`${selector}{fill:red}`.repeat(rules)}</style><g ${says(attributes)} id="a">${'<g/>'.repeat(children)}</g></svg>`

/** A selector of a thousand letters that names the id "a" 495 times and then one that the group does not have. */
const NAMES_OFTEN = `g${'#a'.repeat(495)}#b>*`

describe('a rule that names an id or an attribute', () => {
  it.each([
    ['2,000 rules "g#a#a#b>*" that go from each of 240 groups to their parent of 256 attributes', 2000, 'g#a#a#b>*', 240],
    ['60 rules of a thousand letters that name the id 496 times, for 128 groups in a parent of 256 attributes', 60, NAMES_OFTEN, 128],
  ])('asks an element once for all that it says, whatever its rules ask: %s', async (_, rules, selector, children) => {
    // First with rules that go to the same parent and name nothing of it: what the reader itself asks an element.
    const plain = countReads()
    await importSvgArtwork(fat(rules, 'z>*', 255, children))
    const [ids, all] = [plain.named('id'), plain.allOfA()]
    const [questions, steps] = [own.asked, own.drawn]

    const reads = countReads()
    const read = await importSvgArtwork(fat(rules, selector, 255, children))
    expect(own.asked - questions).toBe(questions)
    expect(reads.named('id')).toBe(ids)
    expect(reads.allOfA()).toBe(all + 1)
    expect(own.drawn - steps).toBeLessThanOrEqual(BUDGET)
    expect(read?.problems).not.toContain(CUT_SHORT)
  }, 120_000)

  it('weighs a value with "#" in it as part of its attribute, not as an id: of [fill="#fff"] and a class after it, the class paints', async () => {
    const read = await importSvgArtwork(`${OPENS}<style>[fill="#fff"]{stroke:#00f}.lit{stroke:#f00}</style><rect class="lit" x="60" width="30" height="30" fill="#fff"/></svg>`)
    expect(read?.svg.match(/stroke="#[0-9a-f]{6}"/g)).toEqual(['stroke="#ff0000"'])
  })
})

/** The colours that the picture is filled with, each once. */
const fills = (read: { svg: string } | null): string[] => [...new Set(read?.svg.match(/fill="#[0-9a-f]{6}"/g))].sort()

describe('an element that could run or load something', () => {
  const SCRIPTS = 'Scripts and embedded web content were removed.'
  const INSIDE = '<rect width="9" height="9" fill="#ff0000"/>'

  it('takes no node out of the document: such an element is passed over where it stands, with all that is in it', async () => {
    const taken = [vi.spyOn(Element.prototype, 'remove'), vi.spyOn(Node.prototype, 'removeChild')]
    const read = await importSvgArtwork(`${OPENS}${`<script/><foreignObject>${INSIDE}</foreignObject>`.repeat(150)}<rect x="60" width="30" height="30" fill="#abcdef"/></svg>`)
    const calls = taken.map((spy) => spy.mock.calls.length)
    taken.forEach((spy) => spy.mockRestore())
    expect(calls).toEqual([0, 0])
    expect(read?.problems).toEqual([SCRIPTS])
    expect(fills(read)).toEqual(['fill="#123456"', 'fill="#abcdef"'])
  })

  it.each([
    ['a style sheet in it is not read', '<foreignObject><style>.a{fill:#ff0000}</style></foreignObject><rect class="a" x="60" width="30" height="30" fill="#abcdef"/>', ['fill="#123456"', 'fill="#abcdef"']],
    ['a shape in it is not found by its id', '<foreignObject><rect id="in" width="9" height="9" fill="#ff0000"/></foreignObject><use href="#in" x="60"/>', ['fill="#123456"']],
    ['a picture in it is not drawn', `<foreignObject><svg viewBox="0 0 9 9">${INSIDE}</svg></foreignObject>`, ['fill="#123456"']],
    [
      'it is not counted among the children of its parent',
      '<style>g>rect:first-child{fill:#00ff00}script+rect{fill:#ff0000}rect:nth-child(2){fill:#0000ff}</style><g><script/><rect x="60" width="30" height="30"/><rect y="60" width="30" height="30"/></g>',
      ['fill="#0000ff"', 'fill="#00ff00"', 'fill="#123456"'],
    ],
    ['it is no shape of a clip path, whose one shape still cuts', '<clipPath id="c"><script/><rect width="20" height="20"/></clipPath><rect clip-path="url(#c)" width="60" height="60" fill="#abcdef"/>', ['fill="#123456"', 'fill="#abcdef"']],
  ])('reads the rest as if it were not there: %s', async (_, inside, filled) => {
    const read = await importSvgArtwork(`${OPENS}${inside}</svg>`)
    expect(read?.problems).toEqual([SCRIPTS])
    expect(fills(read)).toEqual(filled)
  })

  it('pays a step of the walk for each, at every copy that comes to it: a group of 20 drawn 9,000 times ends the reading, where a group of 2 leaves it whole', async () => {
    const drawn = (scripts: number): string => copied(`<g id="a">${'<script/>'.repeat(scripts)}</g>`)
    expect((await importSvgArtwork(drawn(2)))?.problems).toEqual([SCRIPTS])
    expect((await importSvgArtwork(drawn(20)))?.problems).toEqual([SCRIPTS, CUT_SHORT])
  }, 120_000)
})

describe('an element that says more than the reader goes through', () => {
  /** The picture is refused whole: nothing of it is read, and the file is told why, on the road of one that is too big. */
  const refused = async (picture: string): Promise<void> => {
    expect(await importSvgArtwork(picture)).toBeNull()
    const outcome = await artworkShapeFromFile(new File([picture], 'scribble.svg'))
    const why = '“scribble.svg” cannot be turned into a shape: one of its elements has more than 256 attributes.'
    expect(outcome).toEqual({ failure: 'too-big', message: expect.stringContaining(why) })
  }

  it.each([
    ['2,000 rules "g#a#a#b>*" and a group of 20,000 attributes with 240 groups in it', 2000, 'g#a#a#b>*', 20_000, 240],
    ['60 rules of a thousand letters and a group of 14,000 attributes with 128 groups in it', 60, NAMES_OFTEN, 14_000, 128],
  ])('refuses the picture whole, and nothing goes through what it says: %s', async (_, rules, selector, attributes, children) => {
    const said = watchSaid()
    expect(await importSvgArtwork(fat(rules, selector, attributes, children))).toBeNull()
    expect(said.goneThrough()).toBe(0)
    expect(said.counted()).toBe(1)
    // The refusal comes before a rule is read: none is asked of anything, and no step is drawn.
    expect(own.asked).toBe(0)
    expect(own.drawn).toBe(0)
  }, 120_000)

  it('reads an element of 256 attributes as before, and refuses a picture with one of 257', async () => {
    const around = (attributes: number): string =>
      `${OPENS}<g ${says(attributes)}><rect x="60" width="30" height="30" fill="#abcdef"/></g><rect y="60" width="30" height="30" fill="#fedcba"/></svg>`
    const whole = await importSvgArtwork(around(256))
    expect(whole?.problems).toEqual([])
    expect(fills(whole)).toEqual(['fill="#123456"', 'fill="#abcdef"', 'fill="#fedcba"'])
    await refused(around(257))
  })

  it.each([
    ['the picture itself', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" ${says(257)}><rect width="50" height="50" fill="#123456"/></svg>`],
    ['its last element, after all that could be drawn', `${OPENS}<rect x="60" width="30" height="30" fill="#abcdef"/><g ${says(257)}/></svg>`],
    ['an element that nothing draws', `${OPENS}<defs><g ${says(257)}/></defs></svg>`],
    ['the second child of a group that is drawn twice', `${OPENS}<g id="b"><rect x="60" width="30" height="30" fill="#abcdef"/><rect ${says(257)}/></g><use href="#b" y="40"/></svg>`],
  ])('refuses it wherever such an element stands, so that nothing half is drawn: %s', async (_, picture) => {
    await refused(picture)
  })

  it.each([
    ['its id', 'div#a .late'],
    ['its class', 'div.k .late'],
  ])('reads nothing of a web page around the picture, so a rule that names such an element of the page for %s finds none', async (_, selector) => {
    const said = watchSaid()
    const read = await importSvgArtwork(`<div ${says(300)} id="a" class="k">${OPENS}<style>${selector}{fill:red}</style><rect class="late" x="60" width="30" height="30" fill="#abcdef"/></svg>`)
    // The page is left out before a parser reads the picture: its element is asked nothing, and nothing is cut short.
    expect(said.goneThrough()).toBe(0)
    expect(said.counted()).toBe(0)
    expect(read?.problems).toEqual([])
    expect(fills(read)).toEqual(['fill="#123456"', 'fill="#abcdef"'])
  })
})

describe('a picture whose text asks a parser for more than it is handed', () => {
  /** A rectangle with so many groups around it, in the picture. */
  const nested = (groups: number): string => `${OPENS}${'<g>'.repeat(groups)}<rect x="60" width="30" height="30" fill="#abcdef"/>${'</g>'.repeat(groups)}</svg>`
  /** A picture with a DOCTYPE that declares so much between its square brackets. */
  const declaring = (declared: string): string => `<?xml version="1.0"?><!DOCTYPE svg [${declared}]>${OPENS}<rect x="60" width="30" height="30" fill="#abcdef"/></svg>`

  it.each([
    ['of more than 50,000 elements', `${OPENS}${'<g/>'.repeat(49_999)}</svg>`, 'it has more than 50,000 elements'],
    ['whose elements stand more than 500 deep', nested(500), 'its elements stand more than 500 deep, one in the other'],
    ['whose DOCTYPE makes elements of a name', declaring('<!ENTITY a "<g/><g/>">'), 'its DOCTYPE declares more than names for plain texts'],
    ['whose DOCTYPE names a text that names another', declaring('<!ENTITY a "x"><!ENTITY b "&a;&a;">'), 'its DOCTYPE declares more than names for plain texts'],
    ['whose DOCTYPE gives attributes to every element of a name', declaring('<!ATTLIST rect a CDATA "v">'), 'its DOCTYPE declares more than names for plain texts'],
    ['whose DOCTYPE names a text that is kept in another file', declaring('<!ENTITY a SYSTEM "http://example.com/a.txt">'), 'its DOCTYPE declares more than names for plain texts'],
  ])('refuses a picture %s, and no parser is handed its text', async (_, picture, why) => {
    const handed = vi.spyOn(DOMParser.prototype, 'parseFromString')
    expect(await importSvgArtwork(picture)).toBeNull()
    const outcome = await artworkShapeFromFile(new File([picture], 'scribble.svg'))
    const times = handed.mock.calls.length
    handed.mockRestore()
    expect(times).toBe(0)
    // Its own kind of failure: a caller adds a file that is too big as a flat picture, and that would hand this text to a parser.
    expect(outcome).toEqual({ failure: 'unparsed', message: `“scribble.svg” was not read: ${why}. Save a simpler copy of it from a drawing tool, or save it as a PNG.` })
  })

  it.each([
    ['of 50,000 elements', `${OPENS}${'<g/>'.repeat(49_998)}</svg>`, ['fill="#123456"']],
    ['whose deepest element has 500 around it', nested(499), ['fill="#123456"', 'fill="#abcdef"']],
    ['whose DOCTYPE names plain texts, as a drawing tool writes it', declaring('<!ENTITY ns_ai "http://ns.adobe.com/AdobeIllustrator/10.0/">'), ['fill="#123456"', 'fill="#abcdef"']],
    ['with a "<" before a letter in its style sheet and in a comment', `${OPENS}<style><![CDATA[/* a<b */ rect{stroke:none}]]></style><!-- <g> --><rect x="60" width="30" height="30" fill="#abcdef"/></svg>`, ['fill="#123456"', 'fill="#abcdef"']],
  ])('hands a picture %s to the parser, and reads it whole', async (_, picture, filled) => {
    const read = await importSvgArtwork(picture)
    expect(read?.problems).toEqual([])
    expect(fills(read)).toEqual(filled)
  })
})

describe('a picture whose text is not well-formed XML', () => {
  /** The start of a picture that an XML parser refuses at its first attribute, which has no quotation marks; one rectangle is in it. */
  const LOOSE = '<svg x=1 viewBox="0 0 10 10"><rect width="10" height="10" fill="#f00"/>'
  const SECOND = '<rect x="60" width="30" height="30" fill="#abcdef"/>'
  /** Elements of a name that an HTML parser copies, each with an attribute of its own: it would make each anew after every later paragraph. */
  const copied = (count: number): string => Array.from({ length: count }, (_, i) => `<b a="${i}"/>`).join('')

  /**
   * What the browser's parsers are handed while a picture is read: the kind of each, the elements of the document
   * it made and the elements that the count reads in the text. An HTML parser is handed an empty text here, so a
   * reader that asks one ends at once.
   */
  function watchParsers(): { handed: { type: string; made: number; counted: number }[]; restore: () => void } {
    const handed: { type: string; made: number; counted: number }[] = []
    const real = DOMParser.prototype.parseFromString
    const spy = vi.spyOn(DOMParser.prototype, 'parseFromString').mockImplementation(function (this: DOMParser, text: string, type: DOMParserSupportedType) {
      const one = { type, made: 0, counted: countText(text).elements }
      handed.push(one)
      const document = real.call(this, type === 'text/html' ? '' : text, type)
      one.made = document.getElementsByTagName('*').length
      return document
    })
    return { handed, restore: () => spy.mockRestore() }
  }

  it.each([
    ['1,000 copied names before 1,000 paragraphs', `${LOOSE}</svg><p/>${copied(1000)}${'<p/>x'.repeat(1000)}`],
    ['2,000 copied names before 2,500 paragraphs', `${LOOSE}</svg><p/>${copied(2000)}${'<p/>x'.repeat(2500)}`],
    ['3,000 end tags of a copied name', `${LOOSE}</svg>${copied(100)}${'<div/>'.repeat(300)}${'</b>'.repeat(3000)}`],
    ['20,000 end tags of a paragraph', `${LOOSE}</svg>${'</p>'.repeat(20_000)}`],
    ['3,000 blocks inside the picture, which an HTML parser would nest', `${LOOSE}<foreignObject>${'<div/>'.repeat(3000)}</foreignObject></svg>`],
    ['300 copied names before 300 paragraphs inside the picture', `${LOOSE}<foreignObject><p/>${copied(300)}${'<p/>x'.repeat(300)}</foreignObject></svg>`],
  ])('hands a text built to make an HTML parser copy elements to the XML parser alone, which makes no more of it than was counted: %s', async (_, picture) => {
    const parsers = watchParsers()
    const read = await importSvgArtwork(picture)
    parsers.restore()
    expect(parsers.handed.map((one) => one.type)).toEqual(['image/svg+xml', 'image/svg+xml'])
    for (const one of parsers.handed) expect(one.made).toBeLessThanOrEqual(one.counted)
    expect(fills(read)).toEqual(['fill="#ff0000"'])
  })

  it.each([
    ['a blank line before its declaration', `\n<?xml version="1.0" encoding="UTF-8"?>\n${OPENS}${SECOND}</svg>`],
    ['a prefix that nobody declared, as an icon copied out of a page has it', `${OPENS}<defs><g id="tile">${SECOND}</g></defs><use xlink:href="#tile"/></svg>`],
    ['a bare "&" and names that only HTML knows', `${OPENS}<rect x="60" width="30" height="30" fill="#abcdef" data-says="salt & pepper&nbsp;&copy"/><desc>this & that&nbsp;</desc></svg>`],
    ['a "<" that begins no tag', `${OPENS}<desc>fewer < more <5</desc><rect x="60" width="30" height="30" fill="#abcdef" data-says="a<b"/></svg>`],
    ['values without quotation marks and an attribute without a value', '<svg viewBox="0 0 100 100" focusable><rect width=50 height=50 fill=#123456 /><rect x=60 width=30 height=30 fill=#abcdef/></svg>'],
    ['line breaks and hard blanks as a page writes them', `${OPENS}<foreignObject><div>one<br>two&nbsp;three<img src="a.png"></div></foreignObject>${SECOND}</svg>`],
  ])('mends a picture with %s, and reads it whole from the XML parser', async (_, picture) => {
    const parsers = watchParsers()
    const read = await importSvgArtwork(picture)
    parsers.restore()
    expect(parsers.handed.map((one) => one.type)).toEqual(['image/svg+xml', 'image/svg+xml'])
    expect(fills(read)).toEqual(['fill="#123456"', 'fill="#abcdef"'])
  })

  it('reads on after an element of a web page that stands in the picture itself, where an HTML parser ended the picture', async () => {
    expect(fills(await importSvgArtwork(`${OPENS}<br>${SECOND}</svg>`))).toEqual(['fill="#123456"', 'fill="#abcdef"'])
  })

  it.each([
    ['an end tag is left out', `${OPENS}<g>${SECOND}</svg>`],
    ['an end tag is of another name', `${OPENS}<g>${SECOND}</G></svg>`],
    ['an attribute is said twice', `${OPENS}<g><rect x="60" x="70" width="30" height="30" fill="#abcdef"/></g></svg>`],
    ['a comment holds two hyphens', `${OPENS}<!-- a -- b --><g>${SECOND}</g></svg>`],
    ['the picture never ends', `${OPENS}<g>${SECOND}</g>`],
    ['it uses 17 prefixes that it does not declare', `${OPENS}${Array.from({ length: 17 }, (_, i) => `<p${i}:mark/>`).join('')}</svg>`],
  ])('refuses a picture whole where %s, and hands its text to no HTML parser', async (_, picture) => {
    const parsers = watchParsers()
    expect(await importSvgArtwork(picture)).toBeNull()
    const outcome = await artworkShapeFromFile(new File([picture], 'scribble.svg'))
    parsers.restore()
    expect(parsers.handed.filter((one) => one.type !== 'image/svg+xml')).toEqual([])
    // Its own kind of failure: a flat picture is read as XML too, so no caller adds this file as one.
    expect(outcome).toEqual({ failure: 'not-xml', message: '“scribble.svg” was not read: it is not well-formed XML. Save a plain copy of it from a drawing tool, or save it as a PNG.' })
  })

  it('reads a picture in the format of the app itself as that format says, where it is no XML and cannot be mended', async () => {
    const parsers = watchParsers()
    const read = await importSvgArtwork(`${OPENS}${SECOND}`)
    parsers.restore()
    expect(parsers.handed.map((one) => one.type)).toEqual(['image/svg+xml'])
    expect(fills(read)).toEqual(['fill="#123456"', 'fill="#abcdef"'])
  })

  it('counts the mended text again, and refuses what a value without quotation marks hid from the first count', async () => {
    // The first count reads on from the value's quotation mark to the next one, far behind; the mended tag ends where it says.
    const picture = `${OPENS}<g a=b"c>${'<g>'.repeat(600)}${'</g>'.repeat(600)}</g><g a="x"/></svg>`
    expect(brokenBound(picture)).toBeNull()
    const parsers = watchParsers()
    const outcome = await artworkShapeFromFile(new File([picture], 'scribble.svg'))
    parsers.restore()
    expect(parsers.handed.map((one) => one.type)).toEqual(['image/svg+xml'])
    expect(outcome).toEqual({ failure: 'unparsed', message: '“scribble.svg” was not read: its elements stand more than 500 deep, one in the other. Save a simpler copy of it from a drawing tool, or save it as a PNG.' })
  })
})

describe('style rules that the reader passes over', () => {
  const sheet = (css: string): string => `${OPENS}<style>${css}</style><rect class="a" x="60" width="30" height="30" fill="#abcdef"/></svg>`
  const problems = async (css: string): Promise<string[] | undefined> => (await importSvgArtwork(sheet(css)))?.problems

  it('says that rules were left out where a sheet has more than 2,000 of them, and nothing where it has 2,000', async () => {
    expect(await problems('.a{fill:#fedcba}'.repeat(2000))).toEqual([])
    expect(await problems('.a{fill:#fedcba}'.repeat(2001))).toEqual([LEFT_OUT])
  })

  it('says so where one block names more selectors than the sheet has room for', async () => {
    expect(await problems(`${'.a{fill:#fedcba}'.repeat(1999)}.a,.b{fill:#fedcba}`)).toEqual([LEFT_OUT])
  })

  it('says so of a rule that holds under a condition, and nothing of an at-rule that holds no rule', async () => {
    expect(await problems('@media screen{.a{fill:#fedcba}}')).toEqual([LEFT_OUT])
    expect(await problems('@MEDIA (min-width:1px){.a{fill:#fedcba}}')).toEqual([LEFT_OUT])
    expect(await problems('@font-face{font-family:x}.a{fill:#fedcba}')).toEqual([])
  })
})

describe('the pictures that three readings for safety made of selectors', () => {
  /** A list in brackets of so many selectors that each walk. */
  const list = (walks: number, holder = ':is'): string => `${holder}(${Array.from({ length: walks }, () => 'z~*').join(',')})`
  const alone = (selector: string): string => `${OPENS}<style>${selector}{fill:red}</style></svg>`
  /** One rule, asked of so many empty elements that lie in twenty groups, one in the other. */
  const within = (selector: string): string => `${OPENS}<style>${selector}{fill:red}</style>${'<g>'.repeat(20)}<defs>${'<b/>'.repeat(2000)}</defs>${'</g>'.repeat(20)}</svg>`
  /** The second reading's picture: 2,000 rules of the selector, asked of ten groups that stand after 8,000 others. */
  const second = (selector: string): [string, () => string] => [`2,000 rules "${selector}", asked of ten groups after 8,000 others`, () => asking(selector)]

  const PICTURES: Array<[name: string, picture: () => string, said: 'cut' | 'left out' | 'whole']> = [
    // The third reading, grave 1: reading one selector cost the square of its length.
    ['24,000 brackets that open one inside the other in one selector and never close', () => alone(':is('.repeat(24_000)), 'left out'],
    ['48,000 such brackets, as many as a picture of a pack has room for', () => alone(':is('.repeat(48_000)), 'left out'],
    ['12,000 such brackets, closed', () => alone(`${':is('.repeat(12_000)}z${')'.repeat(12_000)}`), 'left out'],
    ['6,000 counts "of", one inside the other', () => alone(':nth-child(n of '.repeat(6000)), 'left out'],
    ['3,000 such brackets, which kept the engine itself busy for a minute', () => alone(':is('.repeat(3000)), 'left out'],
    ['250 such brackets: a selector of the thousand letters that are read', () => alone(':is('.repeat(250)), 'left out'],
    // Grave 2: a list in brackets was weighed as one walk.
    ['one rule of a list of 500 walks in brackets, asked of 20 groups after 4,000 others', () => asking(list(500), { before: 4000, groups: 20, rules: 1 }), 'left out'],
    ['one rule of a list of 1,000 walks in brackets, asked of 40 groups after 8,000 others', () => asking(list(1000), { before: 8000, groups: 40, rules: 1 }), 'left out'],
    ['one rule of a list of 500 walks in the brackets of :not', () => asking(list(500, ':not'), { before: 4000, groups: 20, rules: 1 }), 'left out'],
    ['one rule of a list of 240 walks in brackets: fewer than a thousand letters', () => asking(list(240), { before: 4000, groups: 20, rules: 1 }), 'left out'],
    // Grave 3: the letters of an attribute that a selector reads were not weighed.
    ['2,000 rules that look for two letters in an attribute of 30,000, the parent of 80 groups', () => asking('[a*=zy]>*', { before: 0, groups: 80, parent: `a="${'zz'.repeat(15_000)}"` }), 'left out'],
    ['2,000 rules that look for a word in such an attribute', () => asking('[a~=z]>*', { before: 0, groups: 20, parent: `a="${'zz '.repeat(10_000)}"` }), 'left out'],
    ['2,000 rules that hold a value against such an attribute: the two lengths differ', () => asking('[a=zy]>*', { before: 0, groups: 80, parent: `a="${'zz'.repeat(15_000)}"` }), 'whole'],
    // Grave 4: what stands inside :has was not read.
    ...[':has(z)', ':has(:is(z~*))', ':has(z~*)', ':has(:not(z~*):not(*))', ':has(*:nth-last-child(n+9999))'].map((selector): [string, () => string, 'left out'] => [
      `one rule "${selector}", asked of 2,000 elements in twenty groups`,
      () => within(selector),
      'left out',
    ]),
    // Small 2, 3 and 4, and what was weighed too light.
    [...second('[a="]"]~*'), 'cut'],
    ['2,000 rules "z~b~b~*", asked of 100 groups that each stand after 31 others', () => asking('z~b~b~*', { before: 31, groups: 100, apart: true }), 'cut'],
    ['2,000 rules "z b b b", asked of 100 groups that each stand eleven deep: a group is no <b>', () => asking('z b b b', { before: 0, groups: 100, deep: 11, apart: true }), 'whole'],
    ['2,000 rules "z b b *", asked of the same 100 groups', () => asking('z b b *', { before: 0, groups: 100, deep: 11, apart: true }), 'cut'],
    ['2,000 rules "!", which no engine reads, asked of 470 groups', () => asking('!', { before: 0, groups: 470, apart: true }), 'left out'],
    ['2,000 rules "z~*", asked of 470 groups that each stand after 31 others', () => asking('z~*', { before: 31, groups: 470, apart: true }), 'cut'],
    ['2,000 rules "z", asked of the same 470 groups and of the 470 that draw them: 1.9 million questions', () => asking('z', { before: 31, groups: 470, apart: true }), 'cut'],
    ['2,000 rules "z", asked of 200 such groups and of the 200 that draw them', () => asking('z', { before: 31, groups: 200, apart: true }), 'whole'],
    ['2,000 rules "z *", asked of 470 groups that each stand ten deep', () => asking('z *', { before: 0, groups: 470, deep: 10, apart: true }), 'cut'],
    ['2,000 rules "*:nth-last-child(n+99)", asked of 470 groups among 30 others', () => asking('*:nth-last-child(n+99)', { before: 30, groups: 470, apart: true }), 'cut'],
    ['one rule of 300 counts in one compound', () => asking(`*${':nth-child(n+2)'.repeat(300)}`, { before: 4000, groups: 20, rules: 1 }), 'left out'],
    ['one rule of 60 counts in one compound: 901 letters', () => asking(`*${':nth-child(n+2)'.repeat(60)}`, { before: 4000, groups: 20, rules: 1 }), 'whole'],
    // Selectors of a hundred thousand letters, and sheets of a million.
    ...['a', '[', '\\', '(', ':', '~', '",', 'a,', ':zz(', ':not(a)'].map((letters): [string, () => string, 'left out'] => [
      `a selector of 100,000 letters: ${letters} over and over`,
      () => alone(letters.repeat(100_000 / letters.length)),
      'left out',
    ]),
    ...['{', 'a{'].map((letters): [string, () => string, 'whole'] => [`a sheet of a million letters: ${letters} over and over`, () => alone(letters.repeat(1_000_000 / letters.length)), 'whole']),
    ['a sheet of a million letters: } over and over, which stand where a selector does', () => alone('}'.repeat(1_000_000)), 'left out'],
    // The second reading's picture and what the third reading turned it into.
    ...['z~*', 'z ~ * ', 'z /**/~ *'].map((selector): [string, () => string, 'cut'] => [...second(selector), 'cut']),
    ...['z+*', 'z~b c', ':not(z)~*', '*:nth-last-child(2)', '[a="~"]', 'z>*'].map((selector): [string, () => string, 'whole'] => [...second(selector), 'whole']),
    ...[':is(z~*)~*', '*:nth-child(n of z~*)', '*|*:not(z)~*', ':NOT(z~*)', ':where(z~*)', ':is(:is(:is(z~*)))', '*:not(:not(z~*))', 'z\\]~*', '\\[~*', ':has(z)', ':zzz(z)', ':empty', ':\\6eot(z~*)', '[a~="b"]', 'z\\~*'].map(
      (selector): [string, () => string, 'left out'] => [...second(selector), 'left out'],
    ),
    ['2,000 rules "z~*", asked of ten groups after 40,000 others: as large as a picture of a pack may be', () => asking('z~*', { before: 40_000 }), 'cut'],
    ['2,000 rules "z *", asked of ten groups that stand 450 deep', () => asking('z *', { before: 0, deep: 450 }), 'cut'],
  ]

  it.each(PICTURES)('%s', async (_, picture, said) => {
    const read = await importSvgArtwork(picture())
    // Every letter of a selector is asked for once at the most, and every element that is held drew a step first.
    expect(own.fetched).toBeLessThanOrEqual(own.letters)
    expect(own.held).toBeLessThanOrEqual(own.drawn)
    expect(own.drawn).toBeLessThanOrEqual(BUDGET)
    const problems = read?.problems ?? []
    expect(problems.includes(CUT_SHORT) ? 'cut' : problems.includes(LEFT_OUT) ? 'left out' : 'whole').toBe(said)
  }, 120_000)
})

describe('a large picture as a person draws it, with rules that look around', () => {
  const CAPPED = 'Only the 60 largest parts were kept.'
  const PLATE = 'The picture is line art, so it was put on a plate that takes the shape colour.'
  const two = (value: number): string => value.toFixed(2)

  /** A map of 3,000 regions side by side in one group: each a closed outline of twelve points with classes. */
  const map = (rules: string): string => {
    const regions = Array.from({ length: 3000 }, (_, i) => {
      const [x, y] = [2 + (i % 60) * 1.6, 2 + Math.floor(i / 60) * 1.9]
      const outline = Array.from({ length: 12 }, (__, k) => {
        const turn = (k / 12) * Math.PI * 2
        const reach = 0.7 + 0.15 * Math.sin(turn * 3 + i)
        return `${k === 0 ? 'M' : 'L'}${two(x + reach * Math.cos(turn))} ${two(y + reach * Math.sin(turn))}`
      }).join('')
      return `<path class="region r${i % 9}${i % 50 === 0 ? ' capital' : ''}" id="r${i}" d="${outline}Z"/>`
    })
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>${rules}</style><g id="land" class="land">${regions.join('')}</g></svg>`
  }
  const REGIONS = `.region{fill:#cde;stroke:#345;stroke-width:.05}${Array.from({ length: 9 }, (_, i) => `.r${i}{fill:#${(i * 300 + 1000).toString(16).slice(0, 3)}}`).join('')}`
  /** Thirty rules as the sheet of a map might say them: classes, states, an ancestor, a parent, an element before, a count. */
  const OF_A_MAP = `${REGIONS}.region:hover{fill:#fc0}.land .region{stroke-linejoin:round}.land > .county > .region{stroke:#234}.county:first-child .region{fill:#eef}.capital{stroke-width:.15}.region + .capital{fill:#c33}.region:nth-child(even){fill-opacity:.9}path.region:focus{stroke:#000}g.county:hover .region{fill:#ff8}${[1, 2, 3, 4, 5, 6].map((i) => `.c${i} .region{fill:#${10 - i}ab}`).join('')}#r7{fill:#0a0}#r8{fill:#0b0}.region:active{fill:#f00}.land path{fill-rule:evenodd}svg .land{fill:none}`
  const COUNTED = `${REGIONS}.region:nth-child(odd){fill:#dde}.region:nth-child(even){fill:#eef}.region:nth-child(3n){stroke:#000}.region:nth-child(5n){stroke:#111}`

  /** 1,500 symbols of four shapes each, with ten rules that look at what stands before. */
  const icons = (): string => {
    const rules = '.bg{fill:#eee;stroke:#999;stroke-width:.05}.dot{fill:#369}.mark{stroke:#fff;stroke-width:.2;fill:none}.bg + .dot{fill:#258}.dot ~ .mark{stroke:#ffe}.icon:hover .bg{fill:#ddd}.icon:first-child .bg{fill:#fec}.icon + .icon .bg{stroke:#888}.icon:nth-child(odd) .bg{fill:#f4f4f4}.mark:last-child{stroke-linecap:round}'
    const symbol = (i: number): string =>
      `<g class="icon" transform="translate(${(i % 25) * 4} ${Math.floor(i / 25) * 5})"><rect class="bg" width="3" height="3" rx=".4"/><circle class="dot" cx="1.5" cy="1.5" r=".8"/><path class="mark" d="M.6 1.5h1.8"/><path class="mark" d="M1.5 .6v1.8"/></g>`
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>${rules}</style>${Array.from({ length: 1500 }, (_, i) => symbol(i)).join('')}</svg>`
  }

  /** 2,000 bars side by side in one group, striped by five rules that count. */
  const chart = (): string => {
    const rules = '.bar{fill:#369}.bars > .bar:nth-child(2n+1){fill:#58b}.bars > .bar:nth-child(2n){fill:#47a}.bar:first-child{fill:#000}.bar:last-child{fill:#111}.bar + .bar{stroke:#fff;stroke-width:.01}'
    const bar = (i: number): string => `<rect class="bar" x="${two(i / 20)}" y="${two(90 - ((i * 37) % 80))}" width="${two(0.04)}" height="${two(((i * 37) % 80) + 1)}"/>`
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>${rules}</style><g class="bars">${Array.from({ length: 2000 }, (_, i) => bar(i)).join('')}</g><path class="axis" d="M0 91H100" stroke="#000" fill="none"/></svg>`
  }

  /** So many bars side by side after a title, painted by one rule, and one more rule that looks back along them. */
  const titled = (bars: number, selector: string): string => {
    const bar = (i: number): string => `<rect class="bar" x="${(i * 100) / bars}" y="${90 - ((i * 37) % 80)}" width="${80 / bars}" height="${((i * 37) % 80) + 1}"/>`
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>.bar{fill:#369}${selector}{fill:#58b}</style><g class="bars"><path class="title" d="M0 0h9v2z"/>${Array.from({ length: bars }, (_, i) => bar(i)).join('')}</g></svg>`
  }

  it.each([
    [2000, '.title ~ .bar', 1],
    [2000, '.missing ~ .bar', 2000],
    [20_000, '.title ~ .bar', 1],
    [20_000, '.missing ~ .bar', 20_000],
  ])('is read whole: a chart of %i bars side by side with a rule for "%s", whose walks back hold %i elements in all', async (bars, selector, walked) => {
    const read = await importSvgArtwork(titled(bars, selector))
    expect(read?.problems).toEqual([CAPPED])
    // Each of the two rules is asked of the picture, the group, the title and every bar: a bar is held three times at the most.
    expect(own.asked).toBe(2 * (bars + 3))
    expect(own.held).toBe(own.asked + walked)
    expect(own.drawn).toBeLessThan(BUDGET / 10)
  }, 120_000)

  it.each([
    ['a map of 3,000 regions side by side with thirty rules', () => map(OF_A_MAP), [CAPPED]],
    ['the same map with four rules that count', () => map(COUNTED), [CAPPED]],
    ['1,500 symbols of four shapes with ten rules', icons, [CAPPED]],
    ['a chart of 2,000 bars with five rules', chart, [CAPPED, PLATE]],
  ])('is read whole: %s', async (_, picture, problems) => {
    const read = await importSvgArtwork(picture())
    expect(read?.problems).toEqual(problems)
    expect(own.drawn).toBeLessThan(BUDGET / 2)
  }, 120_000)
})
