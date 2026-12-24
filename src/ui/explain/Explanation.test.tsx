// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { AS_NOTE, readExplanation } from '../../model/explanationRead'
import type { ReadAs } from '../../model/explanationRead'
import { blocksOfMarks } from '../../model/explanationMarks'
import type { ExplanationBlock } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { HUGE_PHOTO, photoAddress } from '../../art/testing/madePhotos'
import { JPEG_ONE_PIXEL, PNG } from '../../model/testing/pictures'
import { random } from '../../persistence/testing/documents'
import type { Random } from '../../persistence/testing/documents'
import { Explanation } from './Explanation'
import { largeOf, useShownLarge } from './shownLarge'
import { PICTURE_MISSING, PICTURE_TOO_LARGE, PICTURE_UNSIZED } from './words'

/** EVERYTHING the one renderer may ever put on the page: an element, and the attributes it may carry. */
const MAY: Record<string, readonly string[]> = {
  div: ['class'],
  p: ['class', 'dir'],
  ul: ['dir'],
  ol: ['dir'],
  li: [],
  strong: [],
  em: [],
  code: [],
  span: ['class'],
  a: ['href', 'target', 'rel'],
  img: ['src', 'alt', 'decoding', 'style'],
  button: ['type', 'class', 'aria-label'],
  pre: ['class'],
}
/** The only classes it writes: none of them comes from the data. */
const CLASSES = ['explain', 'explain__heading', ...[1, 2, 3].map((size) => `explain__heading explain__heading--${size}`), 'explain__host', 'explain__link', 'explain__picture', 'explain__missing', 'explain__code', 'explain__video', 'explain__video-site']
/** A picture as the page may show one: embedded, of one of four kinds. */
const EMBEDDED = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/

const u = (hex: string): string => String.fromCharCode(Number.parseInt(hex, 16))
const text = (words: string, more: object = {}): unknown[] => [{ block: 'text', runs: [{ text: words, ...more }] }]

/** Draws blocks as they are handed over, and holds every element of the page to `MAY`. */
function page(blocks: unknown, live: boolean, as?: ReadAs): HTMLElement {
  const html = renderToStaticMarkup(<Explanation blocks={blocks as ExplanationBlock[]} live={live} as={as} />)
  const body = new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, 'text/html').body
  for (const el of body.querySelectorAll('*')) {
    const tag = el.tagName.toLowerCase()
    expect(Object.hasOwn(MAY, tag), `a <${tag}> was drawn`).toBe(true)
    for (const { name, value } of [...el.attributes]) {
      expect(MAY[tag], `<${tag}> carries ${name}="${value.slice(0, 60)}"`).toContain(name)
      expect(name.startsWith('on'), `<${tag}> carries a handler ${name}`).toBe(false)
      if (name === 'class') expect(CLASSES).toContain(value)
      if (name === 'dir') expect(value).toBe('auto')
    }
    if (tag === 'a') {
      expect(el.getAttribute('href')).toMatch(/^(https?:\/\/|mailto:)/)
      expect(el.getAttribute('target')).toBe('_blank')
      expect(el.getAttribute('rel')).toBe('noopener noreferrer')
    }
    if (tag === 'img') {
      expect(el.getAttribute('src')).toMatch(EMBEDDED)
      expect(el.getAttribute('decoding')).toBe('async')
      // Its style is its own measure and nothing else: two whole numbers, whatever the data says of a style.
      expect(el.getAttribute('style') ?? '').toMatch(/^(--explain-picture-w:\d+;--explain-picture-h:\d+)?$/)
    }
    if (tag === 'button') {
      expect(el.getAttribute('type')).toBe('button')
      expect(el.getAttribute('aria-label')).toMatch(/^Show larger/)
    }
  }
  return body
}

/** What the reader keeps of what was handed over, drawn where a link can be pressed. */
const drawn = (raw: unknown): HTMLElement => page(readExplanation(raw).blocks, true)

/**
 * The hostile inputs: each is read and drawn, and every element it leaves on the page is held to the table.
 * `pictures` is how many pictures it may leave on the page: none, unless it says so.
 */
const HOSTILE: Array<[name: string, raw: unknown, pictures?: number]> = [
  ['1 a javascript: link', text('Click me', { link: 'javascript:alert(document.cookie)' })],
  ['2 javascript: in other clothes', ['JaVaScRiPt:alert(1)', 'java\tscript:alert(1)', ' javascript:alert(1)', `${u('1')}javascript:alert(1)`].flatMap((link) => text('x', { link }))],
  ['3 a data:text/html link', text('Open', { link: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==' })],
  ['4 vbscript:, file:, blob:, ftp:, no scheme, //', ['vbscript:msgbox(1)', 'file:///etc/passwd', 'blob:https://example.com/1', 'ftp://example.com/a', 'example.com/a', '//evil.example/a', '/api/doc', '#top'].flatMap((link) => text('x', { link }))],
  ['5 https with backslashes', text('x', { link: 'https:\\\\evil.example\\a' })],
  ['6 a name and a password before the host', text('x', { link: 'https://bank.example@evil.example/login' })],
  ['7 a link text that hides its address', text('https://bank.example/login', { link: 'https://evil.example/login' })],
  ['8 a link in plain words', text('Read the runbook', { link: 'https://wiki.example.com/runbook?x=1' })],
  ['9 a host in look-alike letters', text('Sign in', { link: `https://p${u('430')}ypal.com/` })],
  ['10 right-to-left marks in a link', text(`invoice${u('202e')}gnp.exe`, { link: 'https://example.com/a' })],
  ['11 a picture that is SVG with a script', [{ block: 'picture', src: 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+', alt: 'x' }]],
  ['12 an SVG that calls itself a PNG, and a picture that is not base64', [{ block: 'picture', src: 'data:image/png;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxzY3JpcHQ+YWxlcnQoMSk8L3NjcmlwdD48L3N2Zz4=', alt: 'x' }, { block: 'picture', src: 'data:image/png,<svg onload=alert(1)>', alt: 'x' }, { block: 'picture', src: 'data:image/png;base64,iVBORw0KGgo" onerror="alert(1)', alt: 'x' }]],
  ['13 a picture by an address', ['https://tracker.example/pixel.png?who=reader', 'http://169.254.169.254/latest/meta-data/', '/api/documents', 'file:///etc/passwd', '//evil.example/x.png'].map((src) => ({ block: 'picture', src, alt: '' }))],
  ['14 two megabytes of picture', [{ block: 'picture', src: `data:image/png;base64,iVBORw0KGgo${'A'.repeat(2 * 1024 * 1024)}`, alt: 'big' }]],
  ['15 five pictures', Array.from({ length: 5 }, () => ({ block: 'picture', src: PNG, alt: '' })), 4],
  ['16 an on-attribute among the fields of a picture', [{ block: 'picture', src: PNG, alt: '" onerror="alert(1)', title: 'x" onload="alert(1)', onerror: 'alert(1)', style: 'position:fixed;inset:0', srcset: 'https://evil.example/x.png 2x' }], 1],
  ['16 an on-attribute among the fields', [{ block: 'text', runs: [{ text: 'words', link: 'https://example.com/', onclick: 'alert(1)', title: '"><script>alert(1)</script>', target: '_top', rel: 'opener', style: 'position:fixed;inset:0', class: 'x' }], dangerouslySetInnerHTML: { __html: '<script>alert(1)</script>' } }]],
  ['17 markup typed as words', text('<img src=x onerror="alert(1)"><script>alert(1)</script><iframe src="https://evil.example"></iframe>')],
  ['18 a frame to another host', [{ block: 'frame', src: 'https://evil.example/' }, { block: 'video', id: 'k3_Zq-7Lm0p', host: 'evil.example' }, { block: 'html', html: '<iframe src="https://evil.example"></iframe>' }]],
  ['24 too much', Array.from({ length: 5_000 }, (_, i) => ({ block: 'text', runs: [{ text: `line ${i}` }] }))],
  ['25 a reach for the prototype', JSON.parse('[{"block":"text","runs":[{"text":"x","__proto__":{"link":"javascript:alert(1)"}}],"__proto__":{"block":"video"}}]')],
  ['26 a link longer than an address may be', text('x', { link: `https://example.com/${'a'.repeat(3_000)}` })],
  ['29 a mailto with a broken escape', text('Mail the owner', { link: 'mailto:a%@b.example' })],
  ['30 a mailto with a hidden bcc', text('Mail the owner', { link: 'mailto:x@y.example?bcc=thief@evil.example&body=the%20keys' })],
  ['32 the JSON an agent writes first', [{ block: 'list', items: ['one', 'two'] }, { block: 'list', items: [{ text: 'one run' }] }, { block: 'text', runs: 'words' }, { block: 'text', text: 'said another way' }]],
]

describe('the one renderer of an explanation', () => {
  it('draws paragraphs, a heading and lists, every word a text node', () => {
    const body = page(blocksOfMarks('# Gate\n\nA **person** reads *every* `change`.\n\n- one\n- two\n\n1. first').blocks, true)
    expect(body.innerHTML).toBe(
      '<div class="explain"><p class="explain__heading" dir="auto">Gate</p><p dir="auto">A <strong>person</strong> reads <em>every</em> <code>change</code>.</p><ul dir="auto"><li>one</li><li>two</li></ul><ol dir="auto"><li>first</li></ol></div>',
    )
  })

  it('draws a heading in one of three sizes where what is drawn says levels (a note), and a deeper one as the third', () => {
    const blocks = blocksOfMarks('# One\n\n## Two\n\n### Three\n\n##### Five', [], AS_NOTE).blocks
    const sized = (size: number, words: string): string => `<p class="explain__heading explain__heading--${size}" dir="auto">${words}</p>`
    expect(renderToStaticMarkup(<Explanation blocks={blocks} live={false} as={AS_NOTE} />)).toBe(`<div class="explain">${sized(1, 'One')}${sized(2, 'Two')}${sized(3, 'Three')}${sized(3, 'Five')}</div>`)
  })

  it('draws a heading of an explanation as the one heading it is, whatever a store says of its level', () => {
    expect(page([{ block: 'heading', level: 2, runs: [{ text: 'Gate' }] }], true).innerHTML).toBe('<div class="explain"><p class="explain__heading" dir="auto">Gate</p></div>')
  })

  it('where a link can be pressed it is an a to a new tab that says where it goes', () => {
    const body = drawn(text('The runbook', { link: 'https://wiki.example.com/run' }))
    expect(body.innerHTML).toBe('<div class="explain"><p dir="auto"><a href="https://wiki.example.com/run" target="_blank" rel="noopener noreferrer">The runbook</a><span class="explain__host"> (wiki.example.com)</span></p></div>')
  })

  it('a link whose words hold a mark is ONE link that says once where it goes', () => {
    const { blocks } = blocksOfMarks('See [The **run** book](https://wiki.example.com/run) first.')
    expect(page(blocks, true).innerHTML).toBe(
      '<div class="explain"><p dir="auto">See <a href="https://wiki.example.com/run" target="_blank" rel="noopener noreferrer">The <strong>run</strong> book</a><span class="explain__host"> (wiki.example.com)</span> first.</p></div>',
    )
    expect(page(blocks, false).innerHTML).toBe('<div class="explain"><p dir="auto">See <span class="explain__link">The <strong>run</strong> book</span> first.</p></div>')
  })

  it('words of one link that read as an address only together give way to the true address', () => {
    const body = drawn([{ block: 'text', runs: [{ text: 'bank', strong: true, link: 'https://evil.example/login' }, { text: '.example', link: 'https://evil.example/login' }] }])
    expect([...body.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['evil.example/login'])
    expect(body.querySelector('.explain__host')).toBeNull()
  })

  it('where nothing can be pressed (the card) a link is its words in a span, and the host is left out', () => {
    const body = page(readExplanation(text('The runbook', { link: 'https://wiki.example.com/run', strong: true })).blocks, false)
    expect(body.innerHTML).toBe('<div class="explain"><p dir="auto"><span class="explain__link"><strong>The runbook</strong></span></p></div>')
    expect(body.querySelector('a')).toBeNull()
  })

  it.each(HOSTILE)('hostile input %s leaves nothing on the page outside the table', (_name, raw, pictures = 0) => {
    for (const live of [true, false]) {
      const body = page(readExplanation(raw).blocks, live)
      expect(body.querySelectorAll('script, iframe, object, embed, style').length).toBe(0)
      expect(body.querySelectorAll('img').length).toBe(pictures)
      // A picture is pressed where the page is live, and nothing else is a button anywhere.
      expect(body.querySelectorAll('button').length).toBe(live ? pictures : 0)
    }
  })

  it('a picture is a button round the picture where it can be pressed, and the picture alone in the card', () => {
    const blocks = readExplanation([{ block: 'picture', src: PNG, alt: 'The gate' }]).blocks
    // With its own measure, one pixel each way: the room it takes before its bytes are drawn.
    const img = `<img src="${PNG}" alt="The gate" decoding="async" style="--explain-picture-w:1;--explain-picture-h:1">`
    expect(page(blocks, true).innerHTML).toBe(`<div class="explain"><button type="button" class="explain__picture" aria-label="Show larger: The gate">${img}</button></div>`)
    expect(page(blocks, false).innerHTML).toBe(`<div class="explain">${img}</div>`)
    expect(page(readExplanation([{ block: 'picture', src: PNG }]).blocks, true).querySelector('button')?.getAttribute('aria-label')).toBe('Show larger')
  })

  it('what a picture shows is an attribute’s text, whatever it holds', () => {
    const body = drawn(HOSTILE.find(([name]) => name.startsWith('16 an on-attribute among the fields of a picture'))?.[1])
    expect(body.querySelector('img')?.getAttribute('alt')).toBe('" onerror="alert(1)')
    expect([...(body.querySelector('img')?.attributes ?? [])].map((one) => one.name)).toEqual(['src', 'alt', 'decoding', 'style'])
  })

  it('a picture says its own measure as it is laid, before its bytes are drawn, and none where its bytes say none', () => {
    const laid = (src: string) => page(readExplanation([{ block: 'picture', src, alt: '' }]).blocks, true).querySelector('img')
    expect(laid(PNG)?.style.getPropertyValue('--explain-picture-w')).toBe('1')
    expect(laid(PNG)?.style.getPropertyValue('--explain-picture-h')).toBe('1')
    // A PNG that ends before its head says a size: it takes its room as it is drawn.
    expect(laid('data:image/png;base64,iVBORw0KGgo=')?.hasAttribute('style')).toBe(false)
  })

  it('a picture that is not there is a plate with what it showed, and no picture', () => {
    const body = page([{ block: 'picture', alt: 'The gate' }], true)
    expect(body.innerHTML).toBe('<div class="explain"><p class="explain__missing" dir="auto"><strong>The gate</strong><span>This picture is missing.</span></p></div>')
    expect(page([{ block: 'picture', alt: '' }], false).textContent).toBe('This picture is missing.')
  })

  it.each([
    ['whose first bytes say more pixels than a page draws', HUGE_PHOTO, PICTURE_TOO_LARGE],
    ['that is a JPEG whose first bytes say no size', photoAddress(Uint8Array.from([0xff, 0xd8, 0xff, 0xfe, 0, 2, 0x41, 0x42]), 'image/jpeg'), PICTURE_UNSIZED],
  ])('a picture %s is a plate with what it showed and why it is not drawn: no element is handed it and nothing shows it large', (_what, src, says) => {
    const blocks = readExplanation([{ block: 'picture', src, alt: 'The gate' }, { block: 'picture', src: PNG, alt: 'The yard' }]).blocks
    // The reader keeps it, as a picture of one of the four kinds: the page asks its first bytes.
    expect(blocks).toMatchObject([{ src }, { src: PNG }])
    for (const live of [true, false]) {
      const body = page(blocks, live)
      expect(body.querySelector('.explain__missing')?.outerHTML).toBe(`<p class="explain__missing" dir="auto"><strong>The gate</strong><span>${says}</span></p>`)
      expect([...body.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual([PNG])
    }
    expect(largeOf(blocks)).toEqual([{ src: PNG, alt: 'The yard' }])
  })

  it('a press on a picture shows it large in the one viewer, and the page of the explanation stays as it was', () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    act(() => root.render(<Explanation blocks={[{ block: 'picture', src: PNG, alt: 'The gate' }]} live />))
    const before = host.innerHTML
    act(() => host.querySelector('button')?.click())
    expect(useShownLarge.getState().shown).toEqual({ pictures: [{ src: PNG, alt: 'The gate' }], at: 0 })
    expect(host.innerHTML).toBe(before)
    act(() => root.unmount())
    host.remove()
    useShownLarge.setState({ shown: null })
  })

  it('keeps the words of a refused link, shows the true address of one that hides it, and never a hidden bcc', () => {
    expect(drawn(HOSTILE[0][1]).textContent).toBe('Click me')
    expect(drawn(HOSTILE[0][1]).querySelector('a')).toBeNull()
    expect(drawn(HOSTILE[6][1]).querySelector('a')?.textContent).toBe('evil.example/login')
    expect(drawn(HOSTILE[7][1]).textContent).toBe('Read the runbook (wiki.example.com)')
    expect(drawn(HOSTILE[8][1]).textContent).toMatch(/^Sign in \(xn--/)
    expect(drawn(HOSTILE[9][1]).querySelector('a')?.textContent).toBe('invoice gnp.exe')
    expect(drawn(text('Mail the owner', { link: 'mailto:a%@b.example' })).textContent).toBe('Mail the owner')
    expect(drawn(text('Mail the owner', { link: 'mailto:x@y.example?bcc=thief@evil.example&body=the%20keys' })).querySelector('a')?.getAttribute('href')).toBe('mailto:x@y.example')
  })

  it('markup typed as words is the words it is', () => {
    const evil = '<img src=x onerror="alert(1)"><script>alert(1)</script><iframe src="https://evil.example"></iframe>'
    expect(drawn(text(evil)).textContent).toBe(evil)
    expect(page(blocksOfMarks(`${evil}\n\n[this](javascript:alert(1))`).blocks, true).textContent).toBe(`${evil}[this](javascript:alert(1))`)
  })

  it('checks an address again at the moment it is drawn: blocks that no reader has seen are read first', () => {
    const fromAStore = [{ block: 'text', runs: [{ text: 'x', link: 'javascript:alert(1)', onclick: 'alert(1)' }] }, { block: 'html', html: '<b>x</b>' }, null, 7]
    const body = page(fromAStore, true)
    expect(body.innerHTML).toBe('<div class="explain"><p dir="auto">x</p></div>')
  })

  it('every hostile explanation in one drawing: it opens with warnings and never with an error', () => {
    const doc = createDocument()
    const raw = JSON.parse(serializeDocument(doc))
    raw.explanations = { ...Object.fromEntries(HOSTILE.map(([, value], i) => [`x_${i}`, { id: `x_${i}`, blocks: value }])) }
    Object.defineProperty(raw.explanations, '__proto__', { value: { id: '__proto__', blocks: text('p') }, enumerable: true })
    raw.explanations.constructor = { id: 'constructor', blocks: text('c') }
    raw.nodes = Object.fromEntries(HOSTILE.map((_, i) => [`n_${i}`, { ...createNode({ layerId: doc.layers[0].id, id: `n_${i}` }), explainedBy: `x_${i}` }]))
    raw.nodes.n_proto = { ...createNode({ layerId: doc.layers[0].id, id: 'n_proto' }), explainedBy: '__proto__' }
    const parsed = parseDocument(raw)
    expect(parsed.warnings.length).toBeGreaterThan(5)
    expect(parsed.doc.nodes.n_proto.explainedBy).toBeUndefined()
    const kept = Object.values(parsed.doc.explanations ?? {})
    expect(kept.length).toBeGreaterThan(5)
    expect(kept.length).toBeLessThan(HOSTILE.length)
    for (const explanation of kept) page(explanation.blocks, true)
    // What it writes then is read back with no repair.
    expect(parseDocument(serializeDocument(parsed.doc)).repairs).toBe(0)
  })
})

/* ------------------------------------------------------------------- fuzz */

const WORDS = ['block', 'text', 'heading', 'list', 'runs', 'items', 'ordered', 'strong', 'em', 'code', 'link', 'id', 'blocks', '__proto__', 'constructor', 'picture', 'video', 'html', 'onclick']
const SCALARS: unknown[] = [null, true, false, 0, -1, 1.5, 1e21, '', ' ', 'x', 'javascript:alert(1)', 'https://example.com/', 'mailto:a%@b.example', '**a** *b* `c` [d](https://e.example)', '# h', '- i', '1. n', '<script>', u('202e'), '\n\n', '😀', 'a'.repeat(300)]

function value(r: Random, depth: number): unknown {
  const kind = depth > 4 ? 0 : r.int(4)
  if (kind === 1) return Array.from({ length: r.int(4) }, () => value(r, depth + 1))
  if (kind >= 2) return Object.fromEntries(Array.from({ length: r.int(5) }, () => [r.pick(WORDS), r.int(3) === 0 ? r.pick(WORDS) : value(r, depth + 1)]))
  return r.pick(SCALARS)
}

describe('whatever it is handed', () => {
  it('the reader, the marks and the renderer never throw: four thousand random values and strings', () => {
    const r = random(20261124)
    for (let i = 0; i < 4_000; i++) {
      const raw = value(r, 0)
      const read = readExplanation(raw)
      expect(Array.isArray(read.blocks) && Array.isArray(read.notes)).toBe(true)
      page(raw, i % 2 === 0)
      const typed = Array.from({ length: r.int(6) }, () => String(r.pick(SCALARS))).join(r.pick(['', ' ', '\n', '\n\n', '**', '`', '](']))
      page(blocksOfMarks(typed).blocks, true)
    }
  })
})

describe('what a picture says to whoever cannot see it', () => {
  const picture = (alt: string, src = PNG): ExplanationBlock => ({ block: 'picture', alt, src })
  const says = (markup: string): string[] => [...markup.matchAll(/ alt="([^"]*)"/g)].map((found) => found[1])
  const BLOCKS: ExplanationBlock[] = [{ block: 'text', runs: [{ text: 'One' }] }, picture(''), picture('The gate'), picture('', JPEG_ONE_PIXEL)]

  it('is what it shows where its line has words for it, and that it is a picture with its number from the top where it has none', () => {
    expect(says(renderToStaticMarkup(<Explanation blocks={BLOCKS} live={false} />))).toEqual(['Picture 1', 'The gate', 'Picture 3'])
    expect(says(renderToStaticMarkup(<Explanation blocks={BLOCKS} live />))).toEqual(['Picture 1', 'The gate', 'Picture 3'])
  })

  it('counts on from the pictures before it where the blocks are a part of a note', () => {
    expect(says(renderToStaticMarkup(<Explanation blocks={BLOCKS} live={false} as={AS_NOTE} picturesBefore={2} />))).toEqual(['Picture 3', 'The gate', 'Picture 5'])
  })

  it('in the place of a picture that is gone is what it showed and that it is missing, as words of the page', () => {
    const markup = renderToStaticMarkup(<Explanation blocks={[{ block: 'picture', alt: 'The gate' }, { block: 'picture', alt: '' }]} live={false} />)
    expect(markup).toBe(`<div class="explain"><p class="explain__missing" dir="auto"><strong>The gate</strong><span>${PICTURE_MISSING}</span></p><p class="explain__missing" dir="auto"><span>${PICTURE_MISSING}</span></p></div>`)
  })
})

describe('a block of code', () => {
  /** The letters of a web page, a script among them, written by their numbers. */
  const tag = (name: string): string => `${u('3c')}${name}${u('3e')}`
  const MARKUP = `${tag('b')}plums${tag('/b')} ${tag('script')}crates(4)${tag('/script')} ${u('3c')}img src=x onerror=crates(4)${u('3e')} ${u('26')}amp;`
  const code = (text: string): unknown[] => [{ block: 'code', text }]

  it('is one pre with its one class and no attribute from the data, where a note is drawn', () => {
    const body = page(code('plums  4\n\tfigs 3'), true, AS_NOTE)
    const pre = [...body.querySelectorAll('pre')]
    expect(pre).toHaveLength(1)
    expect([...pre[0].attributes].map(({ name, value }) => `${name}=${value}`)).toEqual(['class=explain__code'])
    expect(pre[0].textContent).toBe('plums  4\n\tfigs 3')
    expect(pre[0].parentElement?.className).toBe('explain')
  })

  it('holds the markup of a web page as one text node: no element is made of its letters', () => {
    const pre = page(code(MARKUP), true, AS_NOTE).querySelector('pre')
    expect(pre?.childNodes).toHaveLength(1)
    expect(pre?.firstChild?.nodeType).toBe(3)
    expect(pre?.textContent).toBe(MARKUP)
    expect(pre?.querySelectorAll('*')).toHaveLength(0)
  })

  it('carries nothing of a key beside its text', () => {
    const body = page([{ block: 'code', text: 'plums 4', class: 'x', style: 'color:red', dir: 'rtl', runs: [{ text: 'figs', link: 'https://crates.example/' }] }], true, AS_NOTE)
    expect(body.querySelectorAll('a')).toHaveLength(0)
    expect(body.textContent).toBe('plums 4')
  })

  it('is not drawn on a card, nor wherever an explanation is drawn', () => {
    expect(page(code('plums 4'), false).querySelector('.explain')?.childNodes).toHaveLength(0)
    expect(page([...text('before'), ...code(MARKUP), ...text('after')], true).textContent).toBe('beforeafter')
  })
})
