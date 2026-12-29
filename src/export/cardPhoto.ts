import type { FilmCardLaid } from '../store/filmCardLaid'
import type { StageHeld } from './filmCard'
import { drawMapDots, mapStrokes } from './mapDots'
import type { MapBeat, MapStroke } from './mapDots'

/**
 * The card of a film: a photograph of the card of the app (../ui/whatIs/WhatIsCard.tsx), which stands unseen on
 * the page while a film has it laid. The browser draws a copy of the card, with the rules of the sheets that
 * meet it and the letters it is written in, as a picture of its own: an SVG that holds the copy whole.
 *
 * THE PICTURE IS READ FROM A `data:` ADDRESS. A canvas on which a picture from a `blob:` address was drawn gives
 * its pixels to nobody, and no film can be made of it. Each photograph is drawn on a canvas of its own and
 * asked for a pixel there, before the canvas of the film is touched.
 *
 * NOTHING IS PUT TOGETHER AS TEXT. The copy is made of the parts of the page and written by the browser's own
 * writer of XML, so what a person wrote on a card is letters in it, whatever the letters are. The copy is made
 * in a document that loads nothing. A picture or a file of letters that is of this app is written into it; one
 * from anywhere else is left out, and no address outside the page is asked, nor is one that an address of the
 * page points on to.
 *
 * A PHOTOGRAPH THAT IS NOT MADE COSTS NO FILM: `draw` then answers that it drew none, and the film draws the
 * small card in its place (./filmCard.ts). It comes behind `import()`: few films have a card. It takes nothing of
 * the app for itself: whoever asks for it would load a list of what it takes with the page. The dots of the small
 * map come with it and are drawn over the photograph (./mapDots.ts).
 */

const SVG = 'http://www.w3.org/2000/svg'
const XHTML = 'http://www.w3.org/1999/xhtml'

/** The room round the card in its photograph, in pixels of the screen: its shadow reaches this far. */
const ROOM = 48

/** So many photographs are kept: a hand that goes to and fro between a few shapes brings the same cards again. */
const KEPT_MOST = 8

/** The longest that a photograph waits for one picture to be read, in milliseconds. */
const PATIENCE = 3000

/** The most turns of the page that a card gets to come to its size and its place. */
const TURNS = 12

/** The card that stands laid on the page. */
const CARD = '.whatis[data-filmed]'

/** What the card inherits from the page around it. */
const INHERITED = ['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-rendering', '-webkit-font-smoothing', 'direction'] as const

/** Letters that XML has no way to write, and halves of a letter. */
// oxlint-disable-next-line no-control-regex -- these are the letters that are looked for
const NOT_WRITTEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g

/** What is said of a picture that did not come within the patience. */
const LATE = new Error('A picture was not read in its time.')

/** What `made` comes to, or `LATE` once it took longer than the patience. */
function inTime<T>(made: Promise<T>): Promise<T> {
  let timer = 0
  const late = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(LATE), PATIENCE)
  })
  return Promise.race([made, late]).finally(() => window.clearTimeout(timer))
}

/** One turn of the page: it is laid out and what watches sizes has been told. A page that is not seen draws none, and is waited for a moment. */
function turnOfThePage(): Promise<void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, 80)
    requestAnimationFrame(() => {
      window.clearTimeout(timer)
      setTimeout(resolve, 0)
    })
  })
}

/** Whether an address is of this page: its own origin, or bytes that the page holds. */
function ofThisPage(address: string): boolean {
  const { protocol, origin } = new URL(address, document.baseURI)
  return protocol === 'data:' || protocol === 'blob:' || origin === window.location.origin
}

/** Bytes as a `data:` address. */
function asAddress(bytes: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(bytes)
  })
}

/** The bytes at an address of this page, as a `data:` address; null for an address from anywhere else and for one that gives nothing. */
async function written(address: string): Promise<string | null> {
  if (address.startsWith('data:')) return address
  if (!ofThisPage(address)) return null
  try {
    const answer = await inTime(fetch(address, { redirect: 'error' }))
    if (!answer.ok) return null
    const kind = answer.headers.get('content-type')?.split(';')[0] ?? 'application/octet-stream'
    return await asAddress(new Blob([await inTime(answer.arrayBuffer())], { type: kind }))
  } catch {
    return null
  }
}

/** A query for the colours that a person has their computer force on every page: they are of the person at the page and in no film. */
const FORCED_COLOURS = /forced-colors\s*:\s*active/

/** Every rule of the sheets of the page that holds now: those of a query that is met and of a support that is there, in their order. A sheet from elsewhere, which the browser gives to nobody, is passed over. */
function* rulesOfThePage(): Generator<{ rule: CSSRule; sheet: CSSStyleSheet }> {
  function* among(rules: CSSRuleList, sheet: CSSStyleSheet): Generator<{ rule: CSSRule; sheet: CSSStyleSheet }> {
    for (const rule of rules) {
      if (rule instanceof CSSMediaRule && (FORCED_COLOURS.test(rule.conditionText) || !window.matchMedia(rule.conditionText).matches)) continue
      if (rule instanceof CSSSupportsRule && !CSS.supports(rule.conditionText)) continue
      if (rule instanceof CSSMediaRule || rule instanceof CSSSupportsRule) yield* among(rule.cssRules, sheet)
      else yield { rule, sheet }
    }
  }
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      continue
    }
    yield* among(rules, sheet)
  }
}

/** The parts of a selector that no element answers to when it is asked: what stands before or after it, and what a hand does to it. */
const NOT_ASKED = /::?(?:before|after|placeholder|marker|selection|backdrop|-webkit-[\w-]+|focus-visible|focus-within|focus|hover|active)\b/g

/** The rules that meet the card, a part of it or the root of the page, whose colours and sizes the card reads. */
function rulesThatMeet(card: Element): string {
  const root = document.documentElement
  const meets = ({ selectorText }: CSSStyleRule): boolean => {
    const asked = selectorText.replace(NOT_ASKED, '')
    try {
      return card.matches(asked) || card.querySelector(asked) !== null || root.matches(asked)
    } catch {
      return false
    }
  }
  const out: string[] = []
  for (const { rule } of rulesOfThePage()) if (rule instanceof CSSStyleRule && meets(rule)) out.push(rule.cssText)
  return out.join('\n')
}

/** Whether a range of letters as a sheet says it (`U+0-FF, U+2000-206F`) holds one of these. */
function holdsOneOf(range: string, letters: ReadonlySet<number>): boolean {
  if (range === '') return true
  const spans = range.split(',').map((span) => {
    const [from, to = from] = span.trim().slice(2).split('-')
    return [Number.parseInt(from.replace(/\?/g, '0'), 16), Number.parseInt(to.replace(/\?/g, 'f'), 16)]
  })
  return [...letters].some((letter) => spans.some(([from, to]) => letter >= from && letter <= to))
}

const bare = (family: string): string => family.replace(/["']/g, '').trim()

/** The faces of the page's own letters that the card is written in, with their files in them. `files`: what this film has read of them. */
async function facesOf(card: Element, files: Map<string, Promise<string | null>>): Promise<string> {
  await document.fonts.ready
  const letters = new Set([...(card.textContent ?? '')].map((letter) => letter.codePointAt(0) ?? 0))
  const families = new Set([card, ...card.querySelectorAll('*')].flatMap((part) => getComputedStyle(part).fontFamily.split(',').map(bare)))
  const faceOf = (family: string, weight: string, style: string, range: string): string => [bare(family), weight || '400', style || 'normal', range.toLowerCase().replace(/\s/g, '')].join('|')
  const loaded = new Set([...document.fonts].filter((face) => face.status === 'loaded').map((face) => [bare(face.family), face.weight, face.style].join('|')))
  const faces: Array<Promise<string>> = []
  const seen = new Set<string>()
  for (const { rule, sheet } of rulesOfThePage()) {
    if (!(rule instanceof CSSFontFaceRule)) continue
    const says = (what: string): string => rule.style.getPropertyValue(what)
    const [family, weight, style, range] = ['font-family', 'font-weight', 'font-style', 'unicode-range'].map(says)
    const face = faceOf(family, weight, style, range)
    const address = /url\(\s*(?:"([^"]+)"|'([^']+)'|([^)\s]+))\s*\)/.exec(says('src'))?.slice(1).find(Boolean)
    if (!address || seen.has(face) || !families.has(bare(family)) || !loaded.has(face.split('|', 3).join('|')) || !holdsOneOf(range, letters)) continue
    seen.add(face)
    const at = new URL(address, sheet.href ?? document.baseURI).href
    if (!files.has(at)) files.set(at, written(at))
    faces.push(files.get(at)!.then((file) => (file ? `@font-face{font-family:${family};font-weight:${weight || '400'};font-style:${style || 'normal'};src:url(${file})${range ? `;unicode-range:${range}` : ''}}` : '')))
  }
  return (await Promise.all(faces)).join('\n')
}

/** The pictures of the copy, each with its bytes in it; one that is not of this page is taken out. */
async function withItsPictures(copy: Element): Promise<void> {
  const parts = [...copy.querySelectorAll('img, image')]
  await Promise.all(
    parts.map(async (part) => {
      const name = part.localName === 'img' ? 'src' : part.hasAttribute('href') ? 'href' : 'xlink:href'
      const address = part.getAttribute(name)
      const bytes = address ? await written(new URL(address, document.baseURI).href) : null
      if (bytes) part.setAttribute(name, bytes)
      else part.remove()
    }),
  )
}

/** The copy of the card as a picture of its own, in the size of the card with the room round it. */
async function copyOf(card: HTMLElement, theme: FilmCardLaid['theme'], files: Map<string, Promise<string | null>>): Promise<{ text: string; width: number; height: number }> {
  const box = card.getBoundingClientRect()
  const [width, height] = [Math.ceil(box.width) + 2 * ROOM, Math.ceil(box.height) + 2 * ROOM]
  // A document that is shown nowhere: a picture in a copy that is made there asks for no address.
  const paper = document.implementation.createHTMLDocument('')
  const copy = paper.importNode(card, true)
  copy.setAttribute('data-filmed', 'seen')
  for (const [name, value] of [['position', 'absolute'], ['left', `${ROOM}px`], ['top', `${ROOM}px`], ['width', `${box.width}px`], ['height', `${box.height}px`]]) copy.style.setProperty(name, value)
  await withItsPictures(copy)

  const root = paper.createElementNS(SVG, 'svg')
  for (const [name, value] of Object.entries({ width, height, viewBox: `0 0 ${width} ${height}`, 'data-theme': theme })) root.setAttribute(name, String(value))
  const sheet = paper.createElementNS(SVG, 'style')
  // A photograph is of one moment: nothing in it moves, and nothing in it is on its way. It has its own colours.
  sheet.textContent = [await facesOf(card, files), rulesThatMeet(card), '*{animation:none!important;transition:none!important;forced-color-adjust:none!important}'].join('\n')
  const held = paper.createElementNS(SVG, 'foreignObject')
  held.setAttribute('width', String(width))
  held.setAttribute('height', String(height))
  const page = paper.createElementNS(XHTML, 'div') as HTMLElement
  const around = getComputedStyle(card.parentElement ?? document.body)
  page.style.setProperty('position', 'relative')
  for (const name of INHERITED) page.style.setProperty(name, around.getPropertyValue(name))
  page.append(copy)
  held.append(page)
  root.append(sheet, held)
  return { text: new XMLSerializer().serializeToString(root).replace(NOT_WRITTEN, '\ufffd'), width, height }
}

/** The picture that a text of an SVG draws, `scale` times as large, on a canvas of its own whose pixels can be read. */
async function drawnOf({ text, width, height }: { text: string; width: number; height: number }, scale: number): Promise<{ canvas: HTMLCanvasElement; pen: CanvasRenderingContext2D }> {
  const picture = new Image()
  picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`
  await inTime(picture.decode())
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  const pen = canvas.getContext('2d')
  if (!pen) throw new Error('This browser gives no canvas for the picture of a card.')
  pen.drawImage(picture, 0, 0, width * scale, height * scale)
  // Where the browser keeps the pixels to itself this throws, and the canvas of the film is not touched.
  pen.getImageData(0, 0, 1, 1)
  return { canvas, pen }
}

/** Whether this browser draws a part of a page as a picture and gives its pixels: tried once before a film, on a small one. */
async function drawsPages(): Promise<boolean> {
  try {
    const { pen } = await drawnOf({ text: `<svg xmlns="${SVG}" width="8" height="8"><foreignObject width="8" height="8"><div xmlns="${XHTML}" style="width:8px;height:8px;background:#0f0"></div></foreignObject></svg>`, width: 8, height: 8 }, 1)
    const [red, green, , alpha] = pen.getImageData(4, 4, 1, 1).data
    return red < 64 && green > 192 && alpha > 192
  } catch {
    return false
  }
}

/** Waits while the card holds an empty plate in the place of the small picture of a diagram inside: the card loads its maker by itself. False where the picture did not come in its time. */
async function pictureInside(card: HTMLElement): Promise<boolean> {
  const latest = performance.now() + PATIENCE
  while (card.querySelector('span.whatis__picture')) {
    if (performance.now() > latest) return false
    await turnOfThePage()
  }
  return true
}

/** Whether a picture of the page was read in its time; one that cannot be read says so at once, and is not waited for. */
const readInTime = (picture: HTMLImageElement): Promise<boolean> => inTime(picture.decode()).then(() => true, (error: unknown) => error !== LATE)

/** Resolves once the card has come to its size and its place and, where it `waits` for them, its pictures are there. False where one of them did not come in its time: the rest are waited for no longer. */
async function settled(card: HTMLElement, waits: boolean): Promise<boolean> {
  let came = waits
  let was = ''
  for (let turn = 0; turn < TURNS; turn++) {
    await turnOfThePage()
    if (came) came = (await Promise.all([...card.querySelectorAll('img')].map(readInTime))).every(Boolean)
    const is = card.outerHTML
    if (is === was) break
    was = is
  }
  return came
}

/** Resolves with `made`, or at once where `signal` is aborted before that. */
function untilStopped(made: Promise<void>, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const over = (): void => {
      signal.removeEventListener('abort', over)
      resolve()
    }
    signal.addEventListener('abort', over)
    void made.then(over, over)
  })
}

/** A photograph of a card, with the strokes of its small map as they lay in it. */
interface Photo {
  readonly canvas: HTMLCanvasElement
  readonly strokes: readonly MapStroke[]
}

/** The photographs of the cards of one film. */
export interface CardPhotos {
  /** For the picture that is being made: photographs the card that stands laid on the page, or finds none. It never rejects, and resolves at once where the film is stopped. The page takes turns in it. */
  look: (laid: FilmCardLaid | null) => Promise<void>
  /** Draws the card of the last look where it stands on the stage, with the dots of its small map at this beat; false where there is no photograph of it. */
  draw: (pen: CanvasRenderingContext2D, held: StageHeld, beat: MapBeat | null) => boolean
}

/** The photographer of one film, whose pictures hold the stage as `scale` says; null where this browser draws no page as a picture. `stage`: the canvas on the page, by whose corner a card stands. `signal`: aborted where the film is stopped. */
export async function cardPhotos(stage: HTMLElement, scale: number, signal: AbortSignal): Promise<CardPhotos | null> {
  if (!(await drawsPages())) return null
  const files = new Map<string, Promise<string | null>>()
  /** The photographs by what the card holds, its theme and its size, the last one that was asked for last. */
  const kept = new Map<string, Photo>()
  /** A film waits for the pictures of its cards until one did not come in its time, and then no longer. */
  let patient = true
  let now: { photo: Photo; left: number; top: number } | null = null

  async function photoOf(card: HTMLElement, theme: FilmCardLaid['theme'], size: DOMRect): Promise<Photo> {
    const key = [theme, size.width, size.height, card.innerHTML].join('\n')
    const photo = kept.get(key) ?? { strokes: mapStrokes(card), canvas: (await drawnOf(await copyOf(card, theme, files), scale)).canvas }
    kept.delete(key)
    kept.set(key, photo)
    for (const oldest of kept.keys()) if (kept.size > KEPT_MOST) kept.delete(oldest)
    return photo
  }

  async function photograph(card: HTMLElement, theme: FilmCardLaid['theme']): Promise<void> {
    try {
      patient &&= await pictureInside(card)
      patient = await settled(card, patient)
      if (card.style.opacity === '0') throw new Error('The card found no place.')
      const [box, on] = [card.getBoundingClientRect(), stage.getBoundingClientRect()]
      const photo = await photoOf(card, theme, box)
      now = { photo, left: box.left - on.left, top: box.top - on.top }
    } catch {
      // The small card stands in for this one.
    }
  }

  return {
    async look(laid) {
      now = null
      const card = laid && document.querySelector<HTMLElement>(CARD)
      if (card && !signal.aborted) await untilStopped(photograph(card, laid.theme), signal)
    },
    draw(pen, held, beat) {
      if (!now) return false
      const { photo, left, top } = now
      pen.drawImage(photo.canvas, held.left + (left - ROOM) * held.scale, held.top + (top - ROOM) * held.scale)
      if (beat) drawMapDots(pen, photo.strokes, beat, { scale: held.scale, left: held.left + left * held.scale, top: held.top + top * held.scale })
      return true
    },
  }
}
