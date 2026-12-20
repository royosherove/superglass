import { show } from '../api/fields'
import { cfnType } from '../model/cfn'
import { CONCEPTS, conceptById } from '../model/defaults'
import type { ConceptSpec } from '../model/defaults'
import { ELSE_FRAME, familyNamed, GRAMMAR_DEFAULTS, grammarFamilies, hasOfficialPicture, ICON_FRAMES, drawableConcepts, makeSet } from './grammar'
import type { IconFrame, IconGrammar } from './grammar'
import { parseArtwork, plainMarkup, ROOT_SAYS, serializeArtwork } from './parse'
import { colourContrast } from './tile'
import { wearsPictureOf } from './wears'

/**
 * The check an icon set passes at the door: the contract of a set, number 1, with every fault as a sentence that
 * names the concept and says what is allowed.
 *
 * ONE check: a set a person or an agent adds passes it before it reaches the registry (`registerShapeTheme`
 * looks at nothing), the sets the app ships pass it in a test (`{ builtIn: true }`), and
 * `scripts/art-check.mjs` calls it on a folder. Pure: it reads text and returns sentences.
 *
 * A set gives `pictures` (concept id to artwork text), a `grammar` (./grammar.ts), or both. Held to:
 * - every key is a concept a set can draw: a concept of the catalogue that is no zone, does not stay plain and
 *   has no maker's own picture (AWS's icon is drawn for such a concept in every set);
 * - the parser has NOTHING to say of a picture, and nothing of its text is outside the format: no element, no
 *   attribute of the root and no declaration that the format has no word for (the parser drops an attribute of
 *   the root and a document type without a word);
 * - a picture has a body, 24 elements at most, sides of 40 to 260 units and 12,000 characters as the app writes
 *   it out (the rules the built-in sets are held to);
 * - no two pictures of the set are the same picture, the grammar's among them;
 * - the grammar's ink stands 3 to 1 against its paper, its numbers are in their ranges, its frames are of the
 *   closed list and its families are families;
 * - no more pictures than there are concepts a set can draw, and 600,000 characters at most in all.
 *
 * What a set that passes is READ AS is each picture as the app writes it out (`serializeArtwork`), never the text
 * it came as: that is what the registry is handed and what is kept, so nothing of the text survives but numbers,
 * path letters and colours. What the parser steps over without a word (a comment, text between the tags, a name
 * with no quoted value) is gone with it.
 *
 * The one thing a built-in folder is let through with: the three files the sets had drawn before AWS's own
 * pictures came (`bedrock`, `codepipeline`, `sagemaker-endpoint`), which are kept and never shown.
 */

/** The rules a picture of a set is held to, on top of what the format itself requires. */
export const SET_RULES = {
  maxElements: 24,
  minSide: 40,
  maxSide: 260,
  /** Characters of one picture as the app writes it out. */
  picture: 12_000,
  /** Characters of the whole set as it came. */
  set: 600_000,
  /** How well the grammar's ink stands against its paper, at least. */
  contrast: 3,
} as const

/** The files a built-in folder keeps for concepts that are drawn with AWS's own picture: never shown. */
const KEPT_IN_BUILT_IN: ReadonlySet<string> = new Set(['bedrock', 'codepipeline', 'sagemaker-endpoint', 'aws-context'])

/**
 * The concepts every built-in folder holds a file for, in the catalogue's order: those a set can draw, but for
 * the ones that wear another's picture where a set has not drawn them (./wears.ts), and the four kept. A folder
 * may hold one more file for each of those it has drawn, as Icon tiles does.
 */
export function builtInFolderConcepts(): ConceptSpec[] {
  const drawn = new Set(drawableConcepts().filter((concept) => wearsPictureOf(concept.id) === undefined))
  return CONCEPTS.filter((concept) => drawn.has(concept) || KEPT_IN_BUILT_IN.has(concept.id))
}

/** A set as it is once it is read: fresh objects, each picture as the app writes it out, every field of the grammar filled. */
export interface IconSetContent {
  pictures: Record<string, string>
  grammar?: IconGrammar
}

export interface CheckOptions {
  /** A folder the app ships: the three kept files are let through. */
  builtIn?: boolean
  /**
   * Pictures that the asker put through `pictureChecked` and found without a fault, from the text as it came
   * to the picture as the app writes it out: such a text is not read a second time.
   */
  checked?: ReadonlyMap<string, string>
}

export interface ReadIconSet {
  /** Null when there is a fault. */
  content: IconSetContent | null
  problems: string[]
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const OUTSIDE_FORMAT = /<\s*(g|text|defs|use|style|image|linearGradient|radialGradient|clipPath|mask|filter)\b/i
const TRANSFORM = /\btransform\s*=/
const BODY = /data-role\s*=\s*["']body["']/
const ELEMENT = /<(?:path|rect|circle|ellipse|polygon|polyline|line)\b/gi
/** A document type, an entity and the like: anything that opens "<!" and is no comment. */
const DECLARATION = /<!(?!--)/
/** What the root of a picture may say, in lower case: what the app itself writes there (`ROOT_SAYS` of ./parse.ts). */
const ROOT_MAY_SAY: ReadonlySet<string> = new Set(ROOT_SAYS.map((name) => name.toLowerCase()))
/** The same as a sentence names them: "xmlns, viewBox, data-height and data-label". */
export const ROOT_SAYS_LISTED = `${ROOT_SAYS.slice(0, -1).join(', ')} and ${ROOT_SAYS[ROOT_SAYS.length - 1]}`
const ROOT_ATTRIBUTE = / ([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
const ALLOWED = 'A picture is a root <svg viewBox="0 0 W D"> whose children are path, rect, circle, ellipse, polygon, polyline and line, with colours as #rrggbb.'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function count(n: number): string {
  return n.toLocaleString('en-US')
}

function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    previous = row
  }
  return previous[b.length]
}

/** " Did you mean "agent"?", or nothing when no name is near. */
function didYouMean(written: string, names: readonly string[]): string {
  const wanted = written.toLowerCase().slice(0, 80)
  const allowed = Math.max(2, Math.floor(wanted.length / 3))
  let best: string | null = null
  let bestDistance = allowed + 1
  for (const name of names) {
    const d = distance(wanted, name.toLowerCase())
    if (d < bestDistance) {
      best = name
      bestDistance = d
    }
  }
  return best === null ? '' : ` Did you mean "${best}"?`
}

function hex(value: string): string {
  const v = value.toLowerCase()
  return v.length === 4 ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}` : v
}

/** The grammar read field by field, or null with its faults said. */
function readGrammar(value: unknown, problems: string[]): IconGrammar | null {
  if (!isRecord(value)) {
    problems.push('The grammar is not an object: it says "paper", "ink", "pen", "dash", "corner", "frames" and "sign".')
    return null
  }
  const before = problems.length
  const known = ['paper', 'ink', 'pen', 'dash', 'corner', 'frames', 'sign']
  for (const key of Object.keys(value)) {
    if (!known.includes(key)) problems.push(`The grammar has no field ${show(key)}. Its fields: ${known.join(', ')}.`)
  }
  const colour = (key: 'paper' | 'ink'): string | null => {
    const written = value[key]
    if (typeof written === 'string' && HEX.test(written)) return hex(written)
    problems.push(`The grammar's "${key}" is not a colour: write it as #rrggbb.`)
    return null
  }
  const paper = colour('paper')
  const ink = colour('ink')
  if (paper && ink) {
    const stands = colourContrast(paper, ink)
    if (stands < SET_RULES.contrast) {
      problems.push(`The grammar's ink (${ink}) stands ${stands.toFixed(1)} to 1 against its paper (${paper}): ${SET_RULES.contrast} to 1 at least, or the lines cannot be seen.`)
    }
  }
  const number = (key: 'pen' | 'corner', min: number, max: number, fallback: number): number => {
    const written = value[key]
    if (written === undefined) return fallback
    if (typeof written === 'number' && Number.isFinite(written) && written >= min && written <= max) return written
    problems.push(`The grammar's "${key}" is a number from ${min} to ${max}.`)
    return fallback
  }
  const pen = number('pen', 1, 4, GRAMMAR_DEFAULTS.pen)
  const corner = number('corner', 0, 16, GRAMMAR_DEFAULTS.corner)
  let dash: boolean = GRAMMAR_DEFAULTS.dash
  if (value.dash !== undefined) {
    if (typeof value.dash === 'boolean') dash = value.dash
    else problems.push('The grammar\'s "dash" is true or false.')
  }
  let sign: IconGrammar['sign'] = GRAMMAR_DEFAULTS.sign
  if (value.sign !== undefined) {
    if (value.sign === 'glyph' || value.sign === 'none') sign = value.sign
    else problems.push('The grammar\'s "sign" is "glyph" (the concept\'s sign stands in the middle) or "none".')
  }
  const frames: Record<string, IconFrame> = {}
  if (value.frames !== undefined) {
    if (!isRecord(value.frames)) problems.push('The grammar\'s "frames" is an object from a family of concepts, or "else", to a frame.')
    else {
      const taken = new Set<string>()
      for (const [key, frame] of Object.entries(value.frames)) {
        const family = key === ELSE_FRAME ? ELSE_FRAME : familyNamed(key)
        if (family === undefined) {
          problems.push(`There is no family of concepts ${show(key)}.${didYouMean(key, grammarFamilies())} Families: ${grammarFamilies().join(', ')}; and "else" for the rest.`)
          continue
        }
        if (typeof frame !== 'string' || !(ICON_FRAMES as readonly string[]).includes(frame)) {
          problems.push(`The frame of ${show(key)} is not a frame. Frames: ${ICON_FRAMES.join(', ')}.`)
          continue
        }
        if (taken.has(family)) {
          problems.push(`The family ${show(family)} has two frames: give it one.`)
          continue
        }
        taken.add(family)
        frames[family] = frame as IconFrame
      }
    }
  }
  if (problems.length > before || !paper || !ink) return null
  return { paper, ink, pen, dash, corner, frames, sign }
}

/** The attributes of a picture's root as the parser finds them, by name in lower case. */
function rootAttributes(text: string): Map<string, string> {
  const plain = plainMarkup(text)
  const said = new Map<string, string>()
  for (const found of plain.slice(0, plain.indexOf('>') + 1).matchAll(ROOT_ATTRIBUTE)) said.set(found[1].toLowerCase(), found[2] ?? found[3] ?? '')
  return said
}

/** The sides a root's viewBox says, or null where it says none that can be read. */
function sidesOf(root: ReadonlyMap<string, string>): readonly [width: number, depth: number] | null {
  const box = (root.get('viewbox') ?? '').trim().split(/[\s,]+/).map(Number)
  return box.length === 4 && box.every(Number.isFinite) ? [box[2], box[3]] : null
}

/** A sentence for each side that is outside the set's bound. */
function sideFaults(named: string, width: number, depth: number): string[] {
  const faults: string[] = []
  for (const [side, word] of [[width, 'wide'], [depth, 'deep']] as const) {
    if (side < SET_RULES.minSide || side > SET_RULES.maxSide) faults.push(`${named} is ${count(side)} units ${word}: a side is ${SET_RULES.minSide} to ${SET_RULES.maxSide} units.`)
  }
  return faults
}

/** One picture held to the rules; what it is as the app writes it out, or null when it is no picture. */
function checkPicture(concept: string, text: string, problems: string[]): string | null {
  const named = `The picture for ${show(concept)}`
  const root = rootAttributes(text)
  for (const name of root.keys()) {
    if (!ROOT_MAY_SAY.has(name)) problems.push(`${named} has ${show(name)} on its root: a root says ${ROOT_SAYS_LISTED}, and nothing else.`)
  }
  if (DECLARATION.test(text)) problems.push(`${named} has a declaration (a document type, an entity): the format has none. ${ALLOWED}`)
  const parsed = parseArtwork(text)
  const artwork = parsed.artwork
  const sides = artwork ? ([artwork.width, artwork.depth] as const) : sidesOf(root)
  const outOfBound = sides ? sideFaults(named, sides[0], sides[1]) : []
  // The format's own bound of a side is wider than a set's: a picture it refuses for its size is told the set's.
  const parserSays = artwork || outOfBound.length === 0 ? parsed.problems : []
  for (const problem of parserSays.slice(0, 2)) problems.push(`${named} is not clean artwork: ${problem} ${ALLOWED}`)
  if (parserSays.length > 2) problems.push(`${named} has ${count(parserSays.length - 2)} more such faults.`)
  if (!artwork) {
    problems.push(...outOfBound)
    return null
  }
  if (OUTSIDE_FORMAT.test(text)) problems.push(`${named} holds an element outside the format (a group, a text, a style, an image, a gradient, a mask and the like). ${ALLOWED}`)
  if (TRANSFORM.test(text)) problems.push(`${named} has a transform: write every number where it is drawn, the format moves and turns nothing.`)
  if (!BODY.test(text)) problems.push(`${named} has no body: mark the element that takes the shape's own colour with data-role="body".`)
  // Counted in the text as it came: the parser keeps the first sixty and says so.
  const elements = Math.max(artwork.elements.length, text.match(ELEMENT)?.length ?? 0)
  if (elements > SET_RULES.maxElements) problems.push(`${named} has ${count(elements)} elements: ${SET_RULES.maxElements} at most.`)
  problems.push(...outOfBound)
  const written = serializeArtwork(artwork)
  if (written.length > SET_RULES.picture) {
    problems.push(`${named} is ${count(written.length)} characters as the app writes it out: ${count(SET_RULES.picture)} at most. Draw it with fewer points.`)
  }
  return written
}

/**
 * The faults of a picture that a pack of the app brings beside a shape (builtin/<pack>/shapes/<id>.svg), each a
 * sentence; empty for one that passes. It is held to what a picture of a built-in set is held to.
 */
export function checkShapePicture(shape: string, text: string): string[] {
  return pictureChecked(shape, text).problems
}

/** One picture through the check of a set's picture: its faults, and what it is as the app writes it out, or null when it is no picture. */
export function pictureChecked(concept: string, text: string): { written: string | null; problems: string[] } {
  const problems: string[] = []
  return { written: checkPicture(concept, text, problems), problems }
}

/**
 * Reads a set's content: own properties only, one known field at a time, into fresh objects, every fault a
 * sentence. `content` is null when there is a fault.
 */
export function readIconSet(input: unknown, options: CheckOptions = {}): ReadIconSet {
  const problems: string[] = []
  if (!isRecord(input)) return { content: null, problems: ['A shape theme\'s content is an object with "pictures", a "grammar", or both.'] }
  for (const key of Object.keys(input)) {
    if (key !== 'pictures' && key !== 'grammar') problems.push(`A shape theme's content has no field ${show(key)}. Its fields: pictures, grammar.`)
  }
  const hasPictures = Object.hasOwn(input, 'pictures') && input.pictures !== undefined
  const hasGrammar = Object.hasOwn(input, 'grammar') && input.grammar !== undefined
  if (!hasPictures && !hasGrammar) {
    problems.push('A shape theme gives pictures, a grammar, or both: this one gives neither. Begin with a grammar: it draws every concept in one look.')
    return { content: null, problems }
  }

  const grammar = hasGrammar ? readGrammar(input.grammar, problems) : undefined
  /** Each picture as the app writes it out: what is kept, and what tells two that are one. */
  const pictures: Record<string, string> = {}
  let size = 0
  if (hasPictures) {
    if (!isRecord(input.pictures)) problems.push('"pictures" is an object from a concept\'s id to its picture as artwork text.')
    else {
      const entries = Object.entries(input.pictures)
      const most = drawableConcepts().length + (options.builtIn ? KEPT_IN_BUILT_IN.size : 0)
      if (entries.length === 0 && !hasGrammar) problems.push('"pictures" is empty: a set with no grammar draws one concept at least.')
      if (entries.length > most) problems.push(`The set has ${count(entries.length)} pictures: there are ${count(most)} concepts a set can draw.`)
      const ids = CONCEPTS.map((concept) => concept.id)
      for (const [concept, text] of entries.slice(0, most + 20)) {
        if (typeof text !== 'string') {
          problems.push(`The picture for ${show(concept)} is not text: a picture is artwork text.`)
          continue
        }
        size += text.length
        // A resource type of CloudFormation wears its service's picture: a set has none under the type's name.
        const spec = cfnType(concept) ? undefined : conceptById(concept)
        if (!spec) {
          problems.push(`There is no concept ${show(concept)}.${didYouMean(concept, ids)}`)
          continue
        }
        if (spec.kind === 'zone') {
          problems.push(`${show(concept)} is a zone, which stays a region in every shape theme: a set has no picture for it.`)
          continue
        }
        if (spec.plain) {
          problems.push(`${show(concept)} stays a plain shape in every shape theme: a set has no picture for it.`)
          continue
        }
        if (hasOfficialPicture(concept) && !(options.builtIn && KEPT_IN_BUILT_IN.has(concept))) {
          problems.push(`AWS's own icon is drawn for ${show(concept)} in every set: a set has no picture for it.`)
          continue
        }
        const canonical = options.checked?.get(text) ?? checkPicture(concept, text, problems)
        if (canonical !== null) pictures[concept] = canonical
      }
    }
  }
  if (size > SET_RULES.set) problems.push(`The set's pictures are ${count(size)} characters in all: ${count(SET_RULES.set)} at most.`)

  // No two pictures of the set are the same picture: its own, and what its grammar makes of the rest.
  const first = new Map<string, string>()
  const alike = (concept: string, canonical: string): boolean => {
    const other = first.get(canonical)
    if (other === undefined) {
      first.set(canonical, concept)
      return false
    }
    problems.push(`${show(other)} and ${show(concept)} are the same picture: no two pictures of a set are alike.`)
    return true
  }
  let same = 0
  for (const [concept, canonical] of Object.entries(pictures)) if (alike(concept, canonical)) same++
  if (grammar && same === 0) {
    const make = makeSet(grammar)
    let said = 0
    for (const concept of drawableConcepts()) {
      if (Object.hasOwn(pictures, concept.id)) continue
      const text = make(concept.id)
      if (!text) continue
      const canonical = checkPicture(concept.id, text, problems)
      if (canonical === null) continue
      const other = first.get(canonical)
      if (other === undefined) {
        first.set(canonical, concept.id)
        continue
      }
      if (said++ === 0) {
        problems.push(
          `The grammar draws ${show(other)} and ${show(concept.id)} as one picture` +
            (grammar.sign === 'none' ? ': with "sign": "none" nothing tells the concepts of a frame apart. Give "sign": "glyph", or draw them by hand.' : ': draw one of them by hand.'),
        )
      }
    }
    if (said > 1) problems.push(`The grammar draws ${count(said - 1)} more concepts like another.`)
  }

  if (problems.length > 0) return { content: null, problems }
  return { content: grammar ? { pictures, grammar } : { pictures }, problems }
}

/** The faults of a set, each a sentence; empty for a set that passes. */
export function checkIconSet(input: unknown, options: CheckOptions = {}): string[] {
  return readIconSet(input, options).problems
}

/** How many concepts a set drew by hand, and how many are left to its grammar or to Icon tiles. */
export function setCounts(content: IconSetContent): { own: number; rest: number; all: number } {
  const all = drawableConcepts().length
  const own = Object.keys(content.pictures).filter((id) => !KEPT_IN_BUILT_IN.has(id) || !hasOfficialPicture(id)).length
  return { own, rest: all - own, all }
}
