#!/usr/bin/env node
// Converts AWS's official service icons and resource icons into the app's artwork format, with form and colours
// unchanged.
//
//   node scripts/aws-icons.mjs <package folder> [--given <folder>] [--check] [--compare] [--cost] [--sheet <folder>]
//
// <package folder> is AWS's "Asset Package" as unpacked (it holds Architecture-Service-Icons_<release>/ and
// Resource-Icons_<release>/ ...). It is
// read as text and nothing else is done with it: no XML library, nothing evaluated, no shell. The package is
// never committed; see builtin/aws/official/NOTICE.md for where it comes from and how a later release is taken in.
//
// The table beside this script (aws-icons.table.json) names every picture: its id, AWS's file, the colour of its
// square and whether it is in the first download; every concept that carries another's picture; and every resource
// icon (`resources`: its id, AWS's file, the colour of its sign). One row of the pictures is not in the package:
// AWS's architecture icon of AWS Context, which the catalogue's concept "AWS context" wears. AWS gave it apart, in
// a folder of its own: its row says "given": true and names the file under the folder of --given, which is read
// exactly as the package is. Without --given the converter stops at that row.
//
// With no option it writes builtin/aws/official/first/<id>.svg, .../rest/<id>.svg, .../resources/<id>.svg and
// .../index.json, and nothing else; the same bytes on every run.
//   --given     the folder that holds what AWS gave apart from the package (AWS-Context_Architecture-Icon/).
//   --check     converts in memory and compares with what is committed; exit code 1 when anything differs.
//   --compare   lists what this package adds, drops or redraws against the table and the committed pictures.
//   --cost      prints the characters and the gzip size (zlib level 9) of the first set, the rest and the index.
//   --sheet     writes contact sheets as HTML pages into a folder outside src/ (the converted picture inline,
//               AWS's own PNG beside it, named by its path and not read).
//
// What a conversion is (NOTICE.md says it to people): every point is AWS's, with the offsets of AWS's groups added
// to the numbers, scaled evenly from 80 to 100 units (times 1.25) and then rounded to three decimals; every colour
// is AWS's, written as lower-case hex. Nothing is redrawn, recoloured, cropped, flipped, turned or simplified.
// A resource icon is AWS's sign alone, on no square, drawn at 48 where a service icon is drawn at 64: by the same
// factor its 48 units become 60, so the two stand beside each other in AWS's own sizes.
//
// It STOPS, writes nothing and names the file and what it met at anything it does not know: a later release that
// brings something new must stop the converter, not be drawn wrong.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TABLE = path.join(ROOT, 'scripts', 'aws-icons.table.json')
const OUT = path.join(ROOT, 'builtin', 'aws', 'official')

/** AWS draws a service icon at 64 on a square of 80 units; the app's square is 100 (an Icon tiles square). */
const SOURCE_SIDE = 80
const SIDE = 100
/** AWS draws a resource icon on 48 units; times the same 1.25 it is 60 of the app's. */
const RESOURCE_SOURCE_SIDE = 48
const RESOURCE_SIDE = 60
/** How tall the square stands in 3D (the root's data-height). */
const HEIGHT = 20
const WHITE = '#ffffff'
/** No icon of the package is near this (the largest service icon is 11,013 bytes, the largest resource icon 13,951). */
const MAX_FILE = 200_000

class Stop extends Error {
  constructor(file, what) {
    super(`${file}: ${what}`)
    this.file = file
    this.what = what
  }
}

/* ------------------------------------------------------------------ numbers */

// A number as it is written in the package: digits, a point, an exponent. Kept exact (an integer and a power of
// ten), so that adding an offset, scaling and rounding lose nothing and give the same text everywhere.
const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y
const WHOLE_NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/

/** { m, e }: the value is m × 10^e. */
function decimal(text) {
  const [mantissa, exponent = '0'] = text.toLowerCase().split('e')
  const negative = mantissa.startsWith('-')
  const digits = mantissa.replace(/^[+-]/, '')
  const [whole, fraction = ''] = digits.split('.')
  const m = BigInt((whole || '0') + fraction)
  return { m: negative ? -m : m, e: Number(exponent) - fraction.length }
}

const ZERO = { m: 0n, e: 0 }

function add(a, b) {
  const e = Math.min(a.e, b.e)
  return { m: a.m * 10n ** BigInt(a.e - e) + b.m * 10n ** BigInt(b.e - e), e }
}

function isZero(a) {
  return a.m === 0n
}

function equals(a, n) {
  const e = Math.min(a.e, 0)
  return a.m * 10n ** BigInt(a.e - e) === BigInt(n) * 10n ** BigInt(-e)
}

/** The decimals a number is written with: the artwork format's own precision. */
const DECIMALS = 3

/**
 * The number times 1.25, to three decimals (a half goes away from zero), as plain text with no exponent. `times`
 * is that scale in hundredths (`drawnIn` says where it comes from).
 * `decimals` is only ever another number for the proof that the rounding moves nothing a person can see
 * (a proof draws the same numbers unrounded): what is written to the tree is DECIMALS.
 */
function scaled(a, decimals, times) {
  // the result in units of 10^-decimals = value × times/100 × 10^decimals (125 hundredths)
  const unit = 10n ** BigInt(decimals)
  let n = a.m * BigInt(times) * unit
  const e = a.e - 2
  if (e > 0) n *= 10n ** BigInt(e)
  else if (e < 0) {
    const d = 10n ** BigInt(-e)
    const negative = n < 0n
    const q = ((negative ? -n : n) * 2n + d) / (2n * d)
    n = negative ? -q : q
  }
  if (n === 0n) return '0'
  const negative = n < 0n
  const abs = negative ? -n : n
  const whole = abs / unit
  const fraction = (abs % unit).toString().padStart(decimals, '0').replace(/0+$/, '')
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`
}

/* ------------------------------------------------------------------ reading the text */

const ELEMENTS = new Set(['svg', 'title', 'g', 'defs', 'clipPath', 'rect', 'path'])
const ATTRIBUTES = {
  svg: new Set(['width', 'height', 'viewBox', 'xmlns', 'version', 'xmlns:xlink', 'fill']),
  title: new Set(),
  g: new Set(['id', 'stroke', 'stroke-width', 'fill', 'fill-rule', 'transform', 'clip-path']),
  defs: new Set(),
  clipPath: new Set(['id']),
  rect: new Set(['id', 'x', 'y', 'width', 'height', 'fill']),
  path: new Set(['d', 'id', 'fill', 'fill-rule', 'clip-rule']),
}

const DECLARATION = /^<\?xml version="1\.0" encoding="UTF-8"\?>\s*/
const TAG = /<(\/?)([A-Za-z][A-Za-z0-9:_-]*)((?:\s+[A-Za-z_:][-A-Za-z0-9_:.]*="[^"<>]*")*)\s*(\/?)>/y
const ATTRIBUTE = /([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"<>]*)"/g

/** The file as a tree of elements: { name, attrs, children, text }. Stops at anything that is not plain markup. */
function readTree(file, source) {
  if (/[^\t\n\r\x20-\x7e]/.test(source)) throw new Stop(file, 'a character that is not plain ASCII')
  let at = 0
  const declaration = DECLARATION.exec(source)
  if (declaration) at = declaration[0].length
  const root = { name: '', attrs: {}, children: [], text: '' }
  const stack = [root]
  while (at < source.length) {
    const open = source.indexOf('<', at)
    const between = source.slice(at, open < 0 ? source.length : open)
    const top = stack[stack.length - 1]
    if (top.name === 'title') {
      // A title is words and is dropped: the one entity AWS writes there is "&amp;".
      if (/&(?!amp;)/.test(between)) throw new Stop(file, 'an entity in a title')
      top.text += between
    } else if (between.trim() !== '') {
      throw new Stop(file, `text outside a title ("${between.trim().slice(0, 30)}")`)
    }
    if (open < 0) break
    TAG.lastIndex = open
    const tag = TAG.exec(source)
    if (!tag || tag.index !== open) throw new Stop(file, `markup the converter does not read ("${source.slice(open, open + 30).replace(/\s+/g, ' ')}")`)
    at = TAG.lastIndex
    const [, closing, name, inside, selfClosing] = tag
    if (closing) {
      if (inside.trim() !== '' || selfClosing) throw new Stop(file, `a closing tag with something in it (</${name}>)`)
      if (stack.length < 2 || top.name !== name) throw new Stop(file, `</${name}> closes nothing that is open`)
      stack.pop()
      continue
    }
    if (!ELEMENTS.has(name)) throw new Stop(file, `an element <${name}>`)
    if (top.name === 'title') throw new Stop(file, 'an element inside a title')
    const attrs = {}
    for (const m of inside.matchAll(ATTRIBUTE)) {
      const [, attribute, value] = m
      if (!ATTRIBUTES[name].has(attribute)) throw new Stop(file, `the attribute "${attribute}" on <${name}>`)
      if (attribute in attrs) throw new Stop(file, `the attribute "${attribute}" twice on <${name}>`)
      // An id is dropped; nothing else may hold an entity.
      if (value.includes('&') && !(attribute === 'id' && !/&(?!amp;)/.test(value))) throw new Stop(file, `an entity in the attribute "${attribute}"`)
      attrs[attribute] = value
    }
    const element = { name, attrs, children: [], text: '' }
    top.children.push(element)
    if (!selfClosing) stack.push(element)
  }
  if (stack.length !== 1) throw new Stop(file, `<${stack[stack.length - 1].name}> is never closed`)
  if (root.children.length !== 1 || root.children[0].name !== 'svg') throw new Stop(file, 'not one <svg> element')
  return root.children[0]
}

function colourOf(file, value, where) {
  const v = value.trim().toLowerCase()
  if (v === 'none') return null
  if (v === 'white') return WHITE
  if (/^#[0-9a-f]{6}$/.test(v)) return v
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`
  throw new Stop(file, `a colour that is neither hex nor "white" (${where}: "${value.slice(0, 30)}")`)
}

function ruleOf(file, value, name) {
  if (value !== 'evenodd' && value !== 'nonzero') throw new Stop(file, `a ${name} that is neither "evenodd" nor "nonzero" ("${value.slice(0, 30)}")`)
  return value
}

const TRANSLATE = /^translate\(\s*([^\s,()]+)(?:\s*,\s*|\s+)?([^\s,()]+)?\s*\)$/

function translationOf(file, value) {
  const m = TRANSLATE.exec(value.trim())
  if (!m || !WHOLE_NUMBER.test(m[1]) || (m[2] !== undefined && !WHOLE_NUMBER.test(m[2]))) {
    throw new Stop(file, `a transform that is not a translation ("${value.slice(0, 40)}")`)
  }
  return { x: decimal(m[1]), y: m[2] === undefined ? ZERO : decimal(m[2]) }
}

function numberOf(file, value, what) {
  if (!WHOLE_NUMBER.test(value.trim())) throw new Stop(file, `${what} that is not a number ("${value.slice(0, 30)}")`)
  return decimal(value.trim())
}

/** A rect with its place and size as exact numbers, the offsets of the groups around it added. */
function rectOf(file, element, offset) {
  const a = element.attrs
  if (a.width === undefined || a.height === undefined) throw new Stop(file, 'a <rect> with no width or height')
  return {
    x: add(a.x === undefined ? ZERO : numberOf(file, a.x, 'a rect x'), offset.x),
    y: add(a.y === undefined ? ZERO : numberOf(file, a.y, 'a rect y'), offset.y),
    width: numberOf(file, a.width, 'a rect width'),
    height: numberOf(file, a.height, 'a rect height'),
  }
}

function isWholePicture(rect, side = SOURCE_SIDE) {
  return isZero(rect.x) && isZero(rect.y) && equals(rect.width, side) && equals(rect.height, side)
}

const PAIRS = { M: 1, L: 1, C: 3 }

/** Path data with the offset added to every point, scaled by `times` hundredths, to three decimals. Absolute M L C Z H V only. */
function pathOf(file, d, offset, decimals, times) {
  let out = ''
  let at = 0
  let command = ''
  let numbers = []
  const flush = () => {
    if (!command) {
      if (numbers.length) throw new Stop(file, 'path data that begins with a number')
      return
    }
    if (command === 'Z') {
      if (numbers.length) throw new Stop(file, 'numbers after a Z in path data')
      out += 'Z'
      return
    }
    const per = command === 'H' || command === 'V' ? 1 : PAIRS[command] * 2
    if (numbers.length === 0 || numbers.length % per !== 0) throw new Stop(file, `a ${command} with ${numbers.length} numbers in path data`)
    for (let i = 0; i < numbers.length; i += per) {
      // After the first pair of an M the pairs that follow are lines, as SVG reads them.
      const letter = command === 'M' && i > 0 ? 'L' : command
      const written = []
      for (let k = 0; k < per; k++) {
        const horizontal = command === 'H' || (command !== 'V' && k % 2 === 0)
        written.push(scaled(add(numbers[i + k], horizontal ? offset.x : offset.y), decimals, times))
      }
      out += letter + written.join(' ')
    }
  }
  while (at < d.length) {
    const c = d[at]
    if (c === ' ' || c === ',' || c === '\t' || c === '\n' || c === '\r') {
      at++
      continue
    }
    if (/[A-Za-z]/.test(c)) {
      // A letter that follows a number without a break and is "e" would have been taken by the number below.
      if (!'MLCZHV'.includes(c)) throw new Stop(file, `a path command "${c}" (only absolute M L C Z H V are known)`)
      flush()
      command = c
      numbers = []
      at++
      continue
    }
    NUMBER.lastIndex = at
    const n = NUMBER.exec(d)
    if (!n || n.index !== at) throw new Stop(file, `path data the converter does not read ("${d.slice(at, at + 20)}")`)
    numbers.push(decimal(n[0]))
    at = NUMBER.lastIndex
  }
  flush()
  if (!out.startsWith('M')) throw new Stop(file, 'path data that does not begin with M')
  return out
}

/**
 * What a file of the package draws, back to front: its rects and paths with the colour each is filled with, the
 * offsets of its groups added and every number scaled. `side` is the side of AWS's picture and `to` the side it
 * has in the app: 80 to 100 for a service icon, 48 to 60 for a resource icon.
 */
function drawnIn(file, source, side, to, decimals) {
  const svg = readTree(file, source)
  const box = (svg.attrs.viewBox ?? '').trim().split(/[\s,]+/).join(' ')
  if (box !== `0 0 ${side} ${side}`) throw new Stop(file, `a view box other than "0 0 ${side} ${side}" ("${box.slice(0, 30)}")`)
  for (const length of ['width', 'height']) {
    const v = svg.attrs[length]
    if (v !== undefined && v !== `${side}` && v !== `${side}px`) throw new Stop(file, `a ${length} of the picture other than ${side} ("${v.slice(0, 30)}")`)
  }
  if (svg.attrs.xmlns !== 'http://www.w3.org/2000/svg') throw new Stop(file, 'an <svg> that is not in the SVG namespace')
  // The scale in hundredths: 125 for a service icon and for a resource icon.
  const times = (to * 100) / side

  // The clips: each must be a rect of the whole picture, which cuts nothing and is dropped.
  const clips = new Set()
  const drawn = []
  const walk = (element, inherited) => {
    const a = element.attrs
    if (element.name === 'title') return
    if (element.name === 'defs') {
      for (const child of element.children) {
        if (child.name !== 'clipPath') throw new Stop(file, `<${child.name}> inside <defs>`)
        const only = child.children.length === 1 && child.children[0].name === 'rect' ? child.children[0] : null
        if (!only || !isWholePicture(rectOf(file, only, { x: ZERO, y: ZERO }), side)) throw new Stop(file, 'a clip that is not the whole picture')
        if (child.attrs.id === undefined) throw new Stop(file, 'a clip with no id')
        clips.add(child.attrs.id)
      }
      return
    }
    if (element.name === 'clipPath') throw new Stop(file, 'a <clipPath> outside <defs>')
    let { fill, rule, x, y, clipped } = inherited
    if (a.stroke !== undefined && a.stroke.trim().toLowerCase() !== 'none') throw new Stop(file, `a stroke ("${a.stroke.slice(0, 30)}")`)
    if (a['stroke-width'] !== undefined) numberOf(file, a['stroke-width'], 'a stroke width')
    if (a.fill !== undefined) fill = colourOf(file, a.fill, `<${element.name}>`)
    if (a['fill-rule'] !== undefined) rule = ruleOf(file, a['fill-rule'], 'fill rule')
    if (a['clip-rule'] !== undefined) ruleOf(file, a['clip-rule'], 'clip rule') // says how a clip is filled: here it paints nothing
    if (a.transform !== undefined) {
      const t = translationOf(file, a.transform)
      x = add(x, t.x)
      y = add(y, t.y)
    }
    if (a['clip-path'] !== undefined) {
      const m = /^url\(#([^()\s]+)\)$/.exec(a['clip-path'].trim())
      if (!m) throw new Stop(file, `a clip the converter does not read ("${a['clip-path'].slice(0, 30)}")`)
      if (!isZero(x) || !isZero(y)) throw new Stop(file, 'a clip on a group that is moved')
      clipped = [...clipped, m[1]]
    }
    if (element.name === 'rect') {
      if (element.children.length) throw new Stop(file, 'an element inside a <rect>')
      drawn.push({ tag: 'rect', fill, rect: rectOf(file, element, { x, y }), raw: rectOf(file, element, { x: ZERO, y: ZERO }), moved: !isZero(x) || !isZero(y) })
      return
    }
    if (element.name === 'path') {
      if (element.children.length) throw new Stop(file, 'an element inside a <path>')
      if (a.d === undefined) throw new Stop(file, 'a <path> with no path data')
      drawn.push({ tag: 'path', fill, rule: rule ?? 'nonzero', d: pathOf(file, a.d, { x, y }, decimals, times) })
      return
    }
    for (const child of element.children) walk(child, { fill, rule, x, y, clipped })
    for (const id of clipped) used.add(id)
  }
  const used = new Set()
  walk(svg, { fill: null, rule: undefined, x: ZERO, y: ZERO, clipped: [] })
  for (const id of used) if (!clips.has(id)) throw new Stop(file, `a clip that is not in the file ("#${id.slice(0, 30)}")`)
  return drawn
}

/**
 * One service icon of the package as the app's artwork text. `row` is its row of the table: the colour its square
 * must have, and `odd` for the four files that are not one square of the whole picture and one sign.
 */
export function convert(file, source, row, decimals = DECIMALS) {
  const drawn = drawnIn(file, source, SOURCE_SIDE, SIDE, decimals)

  // What is drawn: one square of the whole picture in the table's colour, then the sign in white. The table
  // names the four files that differ, and each must differ exactly as it says.
  const odd = row.odd
  let rest = drawn
  if (odd === 'white-square-under') {
    const under = rest[0]
    if (!under || under.tag !== 'rect' || under.fill !== WHITE || !isWholePicture(under.rect) || rest[1]?.tag !== 'rect') {
      throw new Stop(file, 'the table says a white square lies under the coloured one, and the file has none')
    }
    rest = rest.slice(1)
  }
  const square = rest[0]
  if (!square || square.tag !== 'rect') throw new Stop(file, 'a picture that does not begin with its square')
  if (square.fill === null) throw new Stop(file, 'a square with no colour')
  if (square.fill !== row.colour) throw new Stop(file, `a square in ${square.fill} where the table says ${row.colour}`)
  if (odd === 'square-moved') {
    if (!square.moved || !isWholePicture(square.raw)) throw new Stop(file, 'the table says the square is moved off the picture by its group, and in the file it is not')
  } else if (!isWholePicture(square.rect)) {
    throw new Stop(file, 'a square that is not the whole picture')
  }
  const signs = rest.slice(1)
  const wanted = SIGN_PATHS[odd] ?? 1
  if (signs.some((s) => s.tag !== 'path')) throw new Stop(file, odd === 'white-square-under' ? 'more than the one white square under the coloured one' : 'a second square')
  if (signs.length !== wanted) throw new Stop(file, `a sign of ${signs.length} paths where ${wanted} ${wanted === 1 ? 'is' : 'are'} expected`)
  for (const sign of signs) {
    if (sign.fill !== WHITE) throw new Stop(file, `a sign that is not white (${sign.fill ?? 'no fill'})`)
  }

  const lines = [`  <rect x="0" y="0" width="${SIDE}" height="${SIDE}" fill="${square.fill}" data-role="body"/>`]
  for (const sign of signs) lines.push(`  <path d="${sign.d}" fill="${sign.fill}"${sign.rule === 'evenodd' ? ' fill-rule="evenodd"' : ''}/>`)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIDE} ${SIDE}" data-height="${HEIGHT}">\n${lines.join('\n')}\n</svg>\n`
}

/**
 * One resource icon of the package as the app's artwork text: AWS's sign alone, every path of it in the one
 * colour its row of the table names, on no square. The first path is written as the body, which is where the
 * artwork format reads the colour a picture starts with; the app hands an official picture out with no body.
 */
export function convertResource(file, source, row, decimals = DECIMALS) {
  const signs = drawnIn(file, source, RESOURCE_SOURCE_SIDE, RESOURCE_SIDE, decimals)
  if (signs.length === 0) throw new Stop(file, 'a picture that draws nothing')
  for (const sign of signs) {
    if (sign.tag !== 'path') throw new Stop(file, 'a square in a resource icon, which is a sign alone')
    if (sign.fill !== row.colour) throw new Stop(file, `a sign in ${sign.fill ?? 'no fill'} where the table says ${row.colour}`)
  }
  const lines = signs.map((sign, at) => `  <path d="${sign.d}" fill="${sign.fill}"${sign.rule === 'evenodd' ? ' fill-rule="evenodd"' : ''}${at === 0 ? ' data-role="body"' : ''}/>`)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${RESOURCE_SIDE} ${RESOURCE_SIDE}" data-height="${HEIGHT}">\n${lines.join('\n')}\n</svg>\n`
}

/* ------------------------------------------------------------------ the table */

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
/** How many paths a sign is drawn with where its row says it is more than the one. */
const SIGN_PATHS = { 'two-sign-paths': 2, 'three-sign-paths': 3 }
const ODD = new Set(['white-square-under', 'square-moved', ...Object.keys(SIGN_PATHS)])

export function readTable(file = TABLE) {
  const table = JSON.parse(fs.readFileSync(file, 'utf8'))
  const where = path.relative(ROOT, file)
  const bad = (what) => new Stop(where, what)
  if (typeof table.release !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(table.release)) throw bad('no release (a day, as 2026-07-31)')
  if (!Array.isArray(table.pictures) || table.pictures.length === 0) throw bad('no pictures')
  const ids = new Set()
  const files = new Set()
  for (const row of table.pictures) {
    if (typeof row.id !== 'string' || !ID.test(row.id)) throw bad(`an id that is not lower-case words with hyphens ("${String(row.id).slice(0, 40)}")`)
    if (ids.has(row.id)) throw bad(`the id "${row.id}" twice`)
    ids.add(row.id)
    if (row.given !== undefined && row.given !== true) throw bad(`${row.id}: "given" is true or is not there`)
    if (typeof row.file !== 'string' || !row.file.endsWith('_64.svg') || path.isAbsolute(row.file) || row.file.split(/[\\/]/).includes('..')) {
      throw bad(`${row.id}: a file that is not an icon at 64 inside the package (or, for a row that says "given", inside the folder of --given)`)
    }
    if (files.has(row.file)) throw bad(`the file of "${row.id}" twice`)
    files.add(row.file)
    if (typeof row.colour !== 'string' || !/^#[0-9a-f]{6}$/.test(row.colour)) throw bad(`${row.id}: a colour that is not lower-case hex`)
    if (row.first !== undefined && row.first !== true) throw bad(`${row.id}: "first" is true or is not there`)
    if (row.odd !== undefined && !ODD.has(row.odd)) throw bad(`${row.id}: "odd" is one of ${[...ODD].join(', ')}`)
  }
  for (const [concept, picture] of Object.entries(table.carries ?? {})) {
    if (!ID.test(concept)) throw bad(`a concept id that is not lower-case words with hyphens ("${concept.slice(0, 40)}")`)
    if (ids.has(concept)) throw bad(`"${concept}" has a picture of its own and carries another's`)
    if (!ids.has(picture)) throw bad(`"${concept}" carries "${picture}", which is no picture`)
  }
  const taken = new Set([...ids, ...Object.keys(table.carries ?? {})])
  for (const row of table.resources ?? []) {
    if (typeof row.id !== 'string' || !ID.test(row.id)) throw bad(`an id that is not lower-case words with hyphens ("${String(row.id).slice(0, 40)}")`)
    if (taken.has(row.id)) throw bad(`the id "${row.id}" twice`)
    taken.add(row.id)
    if (typeof row.file !== 'string' || !/_48(_Light)?\.svg$/.test(row.file) || path.isAbsolute(row.file) || row.file.split(/[\\/]/).includes('..')) {
      throw bad(`${row.id}: a file that is not a resource icon at 48 inside the package`)
    }
    if (files.has(row.file)) throw bad(`the file of "${row.id}" twice`)
    files.add(row.file)
    if (typeof row.colour !== 'string' || !/^#[0-9a-f]{6}$/.test(row.colour)) throw bad(`${row.id}: a colour that is not lower-case hex`)
  }
  for (const row of table.unused ?? []) {
    if (typeof row.file !== 'string' || files.has(row.file)) throw bad('an unused file that is a picture too')
  }
  return table
}

/** The folder a release keeps its service icons in, whatever its date: "Architecture-Service-Icons_". */
const SERVICE_FOLDER = /^Architecture-Service-Icons_\d+$/
/** And its resource icons: "Resource-Icons_". */
const RESOURCE_FOLDER = /^Resource-Icons_\d+$/
/** The folders the converter writes pictures into, under builtin/aws/official. */
const SETS = ['first', 'rest', 'resources']
/** Where the converter writes: the folder of the pictures, and the folders of its sets inside it. */
export const WRITES = { folder: OUT, sets: SETS }

const byId = (a, b) => (a.id < b.id ? -1 : 1)

function readPackageFile(folder, file) {
  const full = path.join(folder, file)
  let stat
  try {
    stat = fs.lstatSync(full)
  } catch {
    throw new Stop(file, 'is in the table and the package does not have it')
  }
  if (!stat.isFile()) throw new Stop(file, 'is not a plain file')
  if (stat.size > MAX_FILE) throw new Stop(file, `is ${stat.size} bytes: no icon is that large`)
  return fs.readFileSync(full, 'utf8')
}

/** The folder a row's file is read from: the package, or the folder of --given for a row that says "given". */
function folderOf(row, folder, given) {
  if (!row.given) return folder
  if (given === undefined) throw new Stop(row.file, `the picture of "${row.id}" is not in the package: name the folder AWS gave it in with --given <folder>`)
  return given
}

/** Everything the converter writes, in memory: Map of path under builtin/aws/official → text. */
export function convertAll(folder, table, given) {
  const out = new Map()
  for (const row of [...table.pictures].sort(byId)) {
    out.set(`${row.first ? 'first' : 'rest'}/${row.id}.svg`, convert(row.file, readPackageFile(folderOf(row, folder, given), row.file), row))
  }
  for (const row of [...(table.resources ?? [])].sort(byId)) {
    out.set(`resources/${row.id}.svg`, convertResource(row.file, readPackageFile(folder, row.file), row))
  }
  out.set('index.json', indexText(table))
  return out
}

/**
 * The index the app reads at once: the release, each picture's colour and whether it is first, who carries whose,
 * and each resource icon with the colour of its sign (and the side all of them have).
 */
function indexText(table) {
  const pictures = [...table.pictures].sort(byId)
  const carries = Object.entries(table.carries ?? {}).sort((a, b) => (a[0] < b[0] ? -1 : 1))
  const resources = [...(table.resources ?? [])].sort(byId)
  const row = (p) => `    ${JSON.stringify(p.id)}: ${p.first ? `{ "colour": "${p.colour}", "first": true }` : `{ "colour": "${p.colour}" }`}`
  return (
    `{\n  "release": ${JSON.stringify(table.release)},\n  "pictures": {\n${pictures.map(row).join(',\n')}\n  },\n` +
    `  "carries": {\n${carries.map(([concept, picture]) => `    ${JSON.stringify(concept)}: ${JSON.stringify(picture)}`).join(',\n')}\n  },\n` +
    `  "resources": {\n    "side": ${RESOURCE_SIDE},\n    "pictures": {\n${resources.map((p) => `      ${JSON.stringify(p.id)}: "${p.colour}"`).join(',\n')}\n    }\n  }\n}\n`
  )
}

function committed() {
  const have = new Map()
  for (const set of SETS) {
    const dir = path.join(OUT, set)
    if (!fs.existsSync(dir)) continue
    for (const name of fs.readdirSync(dir).sort()) if (name.endsWith('.svg')) have.set(`${set}/${name}`, fs.readFileSync(path.join(dir, name), 'utf8'))
  }
  const index = path.join(OUT, 'index.json')
  if (fs.existsSync(index)) have.set('index.json', fs.readFileSync(index, 'utf8'))
  return have
}

function write(made) {
  for (const set of SETS) {
    const dir = path.join(OUT, set)
    fs.mkdirSync(dir, { recursive: true })
    // A picture the table no longer names (or that moved to the other set) goes: the folders hold the table, no more.
    for (const name of fs.readdirSync(dir)) if (name.endsWith('.svg') && !made.has(`${set}/${name}`)) fs.rmSync(path.join(dir, name))
  }
  for (const [name, text] of made) fs.writeFileSync(path.join(OUT, name), text)
}

function check(made) {
  const have = committed()
  const wrong = []
  for (const [name, text] of made) {
    if (!have.has(name)) wrong.push(`${name}: is not there`)
    else if (have.get(name) !== text) wrong.push(`${name}: differs from what the converter makes`)
  }
  for (const name of have.keys()) if (!made.has(name)) wrong.push(`${name}: is there and the table does not name it`)
  return wrong
}

function gzip(text) {
  return zlib.gzipSync(Buffer.from(text, 'utf8'), { level: 9 }).length
}

function cost(made) {
  const names = [...made.keys()].sort()
  const of = (set) => names.filter((n) => n.startsWith(`${set}/`)).map((n) => made.get(n)).join('')
  const rows = [
    ...SETS.map((set) => [set, of(set), names.filter((n) => n.startsWith(`${set}/`)).length]),
    ['index.json', made.get('index.json'), 1],
  ]
  const n = (v) => v.toLocaleString('en-US')
  for (const [name, text, files] of rows) console.log(`${name.padEnd(11)} ${String(files).padStart(3)} file(s) ${n(text.length).padStart(9)} characters ${n(gzip(text)).padStart(8)} gzip`)
  const first = gzip(rows[0][1]) + gzip(made.get('index.json'))
  console.log(`\nWhat the first paint waits for (the first set and the index): ${n(first)} bytes gzip; the bound is 72,000.`)
  return first
}

/** The one folder of the package that a release keeps a kind of icon in. */
function releaseFolder(folder, pattern, what) {
  const releases = fs.readdirSync(folder).filter((name) => pattern.test(name))
  if (releases.length !== 1) throw new Stop(folder, `${releases.length} folders of ${what}: one is expected`)
  return releases[0]
}

/**
 * The package's icons by the path under the folder of their release: the service icons at 64
 * ("Arch_<Category>/64/<name>") and the resource icons ("Res_<Category>/<name>", the general ones one folder deeper).
 */
function packageIcons(folder) {
  const found = new Map()
  const services = releaseFolder(folder, SERVICE_FOLDER, 'service icons (Architecture-Service-Icons_<release>)')
  const base = path.join(folder, services)
  for (const category of fs.readdirSync(base).sort()) {
    const dir = path.join(base, category, '64')
    if (!category.startsWith('Arch_') || !fs.existsSync(dir) || !fs.lstatSync(dir).isDirectory()) continue
    for (const name of fs.readdirSync(dir).sort()) if (name.endsWith('_64.svg')) found.set(`${category}/64/${name}`, `${services}/${category}/64/${name}`)
  }
  const resources = releaseFolder(folder, RESOURCE_FOLDER, 'resource icons (Resource-Icons_<release>)')
  const under = (dir, key) => {
    for (const name of fs.readdirSync(path.join(folder, resources, dir)).sort()) {
      const inside = `${dir}/${name}`
      if (name.startsWith('Res_') && fs.lstatSync(path.join(folder, resources, inside)).isDirectory()) under(inside, `${key}${name}/`)
      else if (name.startsWith('Res_') && name.endsWith('.svg')) found.set(`${key}${name}`, `${resources}/${inside}`)
    }
  }
  for (const category of fs.readdirSync(path.join(folder, resources)).sort()) {
    if (category.startsWith('Res_') && fs.lstatSync(path.join(folder, resources, category)).isDirectory()) under(category, `${category}/`)
  }
  return found
}

const withoutRelease = (file) => file.split('/').slice(1).join('/')

function compare(folder, table, given) {
  const icons = packageIcons(folder)
  // A picture AWS gave apart from the package is looked for in its own folder, where its row says.
  for (const row of table.pictures) if (row.given && fs.existsSync(path.join(folderOf(row, folder, given), row.file))) icons.set(withoutRelease(row.file), row.file)
  const resources = new Set((table.resources ?? []).map((row) => row.id))
  const named = new Map([...table.pictures, ...(table.resources ?? [])].map((row) => [withoutRelease(row.file), row]))
  const unused = new Set((table.unused ?? []).map((row) => withoutRelease(row.file)))
  const have = committed()
  const added = [...icons.keys()].filter((key) => !named.has(key) && !unused.has(key))
  const dropped = [...named.keys()].filter((key) => !icons.has(key))
  const gone = [...unused].filter((key) => !icons.has(key))
  const redrawn = []
  const stopped = []
  for (const [key, row] of named) {
    const file = icons.get(key)
    if (!file) continue
    try {
      const resource = resources.has(row.id)
      const text = (resource ? convertResource : convert)(file, readPackageFile(folderOf(row, folder, given), file), row)
      const was = have.get(`${resource ? 'resources' : row.first ? 'first' : 'rest'}/${row.id}.svg`)
      if (was !== undefined && was !== text) redrawn.push(`${row.id} (${key})`)
    } catch (error) {
      if (!(error instanceof Stop)) throw error
      stopped.push(`${row.id}: ${error.message}`)
    }
  }
  const list = (title, rows) => console.log(`${title}: ${rows.length}${rows.map((r) => `\n  ${r}`).join('')}`)
  list('Added (in the package, not in the table)', added)
  list('Dropped (in the table, not in the package)', dropped)
  list('Dropped (a file the table sets aside)', gone)
  list('Redrawn (converts to other text than what is committed)', redrawn)
  list('Not converted (the converter stops at it)', stopped)
  return added.length + dropped.length + redrawn.length + stopped.length
}

const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Contact sheets: 48 pictures a page at 96 px, the converted picture and AWS's own PNG side by side. */
function sheets(folder, table, made, target, given) {
  const dir = path.resolve(target)
  const src = path.join(ROOT, 'src')
  if (dir === src || dir.startsWith(src + path.sep)) throw new Stop(target, 'the contact sheets are not written under src/')
  fs.mkdirSync(dir, { recursive: true })
  const rows = [...table.pictures].sort((a, b) => Number(Boolean(b.first)) - Number(Boolean(a.first)) || (a.id < b.id ? -1 : 1))
  const pages = []
  const firsts = rows.filter((r) => r.first)
  const others = rows.filter((r) => !r.first)
  for (let i = 0; i < firsts.length; i += 48) pages.push({ set: 'first', rows: firsts.slice(i, i + 48) })
  for (let i = 0; i < others.length; i += 48) pages.push({ set: 'rest', rows: others.slice(i, i + 48) })
  const written = []
  pages.forEach((page, index) => {
    const cells = page.rows.map((row) => {
      const text = made.get(`${row.first ? 'first' : 'rest'}/${row.id}.svg`)
      // The converted picture is the converter's own text (numbers, path letters and hex colours); AWS's PNG is
      // named by its path for the browser and never read here (the package has one at five times the size, a
      // picture given apart one at its own size).
      const png = pathToFileURL(path.resolve(folderOf(row, folder, given), row.file.replace(/\.svg$/, row.given ? '.png' : '@5x.png'))).href
      const ours = text.replace('<svg ', '<svg width="96" height="96" ')
      return `<figure data-id="${escapeHtml(row.id)}">${ours}<img width="96" height="96" src="${escapeHtml(png)}" alt=""><figcaption>${escapeHtml(row.id)}</figcaption></figure>`
    })
    const name = `sheet-${String(index + 1).padStart(2, '0')}-${page.set}.html`
    fs.writeFileSync(
      path.join(dir, name),
      `<!doctype html>\n<html><head><meta charset="utf-8"><title>AWS icons, page ${index + 1} of ${pages.length} (${page.set})</title>\n<style>\n` +
        'body{margin:0;padding:10px;background:#ffffff;font:10px/1.2 system-ui,sans-serif;color:#222;width:1280px}\n' +
        'main{display:grid;grid-template-columns:repeat(6,206px);gap:8px 7px}\n' +
        'figure{margin:0;display:grid;grid-template-columns:96px 96px;gap:2px 6px;padding:3px;border:1px solid #ddd}\n' +
        'figure svg,figure img{display:block;width:96px;height:96px}\n' +
        'figcaption{grid-column:1/3;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}\n' +
        `</style></head><body>\n<main>\n${cells.join('\n')}\n</main>\n</body></html>\n`,
    )
    written.push(name)
  })
  return written
}

/* ------------------------------------------------------------------ the command line */

function main() {
  const args = process.argv.slice(2)
  const flags = new Set()
  let folder
  let given
  let sheetFolder
  let understood = true
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--sheet') {
      sheetFolder = args[++i]
      if (!sheetFolder || sheetFolder.startsWith('--')) understood = false
    } else if (a === '--given') {
      given = args[++i]
      if (!given || given.startsWith('--')) understood = false
    } else if (a === '--check' || a === '--compare' || a === '--cost') flags.add(a)
    else if (a.startsWith('--') || folder !== undefined) understood = false
    else folder = a
  }
  if (!folder || !understood) {
    console.error('Usage: node scripts/aws-icons.mjs <package folder> [--given <folder>] [--check] [--compare] [--cost] [--sheet <folder>]')
    process.exit(2)
  }
  try {
    for (const named of [folder, given]) if (named !== undefined && (!fs.existsSync(named) || !fs.lstatSync(named).isDirectory())) throw new Stop(named, 'is not a folder')
    const table = readTable()
    if (flags.has('--compare')) {
      const differences = compare(folder, table, given)
      process.exit(differences ? 1 : 0)
    }
    const made = convertAll(folder, table, given)
    if (flags.has('--cost')) cost(made)
    if (sheetFolder) {
      const written = sheets(folder, table, made, sheetFolder, given)
      console.log(`${written.length} contact sheets in ${sheetFolder}: ${written.join(', ')}`)
    }
    if (flags.has('--check')) {
      const wrong = check(made)
      for (const line of wrong) console.log(line)
      console.log(`${made.size - 1} pictures and the index compared with ${path.relative(ROOT, OUT)}: ${wrong.length} difference(s)`)
      process.exit(wrong.length ? 1 : 0)
    }
    if (!flags.size && !sheetFolder) {
      write(made)
      console.log(`${made.size - 1} pictures and index.json written to ${path.relative(ROOT, OUT)}`)
    }
  } catch (error) {
    if (!(error instanceof Stop)) throw error
    console.error(error.message)
    console.error('Stopped: nothing was written.')
    process.exit(1)
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
