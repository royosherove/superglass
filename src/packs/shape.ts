import { describe, EXTENSION_LIMITS, isRecord } from '../extend/format'
import { lineOf, PACK_LIMITS } from '../extend/packs/manifest'
import { cutTo, jsonOf, oneLine } from '../model/line'
import { isPrompt, PROMPT_IS } from '../model/prompt'
import { RUN_FIELDS } from '../model/runRow'
import type { OutcomesRule, RunSaid } from '../model/runRow'
import { SIM_FIELDS } from '../model/simRow'
import type { Color, LabelMode, NodeSim, ShapeDash, ShapeFont, Size3 } from '../model/types'
import { NAME } from '../name.mjs'

/**
 * A shape as a file of a pack, `shapes/<id>.json`: what it is called, its family, its outline, its colour and
 * its size, its data flow, the everyday words it is found by, where it differs from its family in a run and
 * the shape it is like, as data. The file's name is the shape's id, so the file holds none.
 *
 * - A file is data, never code: it names an outline, a family and a glyph by words of lists the app closes.
 *   Whoever reads a file hands those lists in, so this reader loads nothing of the model, and the model can call
 *   it as it loads. What a file may say of a run and of a data flow are tables that load nothing either
 *   (../model/runRow, ../model/simRow).
 * - A file with a fault says each in a sentence and gives no shape. A property the app does not know, or a
 *   glyph it does not have, is left and said, and the shape is taken without it.
 * - The text may be a stranger's: every word of it is one line, cut to a bound, before it is kept or said.
 */

/** The lists a shape's file takes its words from. They are the model's, and closed: a file cannot add to them. */
export interface ShapeLists<Kind extends string, Group extends string> {
  /** The outlines a shape can have. */
  kinds: readonly Kind[]
  /** The families of the Library. */
  groups: readonly Group[]
  /** Whether the app has a glyph of this name. */
  hasGlyph: (name: string) => boolean
  /**
   * A shape that comes with the app, by its id: what a file that says `like` names. Whoever hands none knows no
   * such shape, and a file that says `like` is refused.
   */
  shipped?: (id: string) => Liked<Kind, Group> | undefined
  /**
   * AWS's categories, handed where a file may say that its shape is one of AWS's (`aws`): for the shapes that
   * come with the app, and for no pack a person copied.
   */
  awsCategories?: readonly string[]
  /**
   * Whether a file may say that its shape stays plain in every icon set (`plain`): for the shapes that come
   * with the app, and for no pack a person copied.
   */
  plain?: boolean
  /**
   * Whether the hint may be left empty: for a row of a pack's table, where nobody has written what a service is
   * for yet. Whoever reads a file hands none, and a file says its hint.
   */
  hintMayBeEmpty?: boolean
  /**
   * The most characters of a name, a label and the short word of AWS, where they are longer than a pack's name:
   * for a row of a pack's table, whose names are a vendor's own. Whoever reads a file hands none.
   */
  nameMost?: number
}

/** A shape as its file says it, under the id its file's name gives. */
export interface ShapeSaid<Kind extends string, Group extends string> {
  id: string
  name: string
  group: Group
  kind: Kind
  /** The name under a new shape: the file's `label`, or its name where it gives none. */
  label: string
  hint: string
  style?: { fill?: Color; stroke?: Color; dash?: ShapeDash; font?: ShapeFont; opacity?: number; strokeWidth?: number; fontSize?: number; bold?: boolean; labelMode?: LabelMode; prompt?: string; inks?: string }
  size?: Partial<Size3>
  /** The settings of its data flow in which it differs from any other shape. */
  sim?: Partial<NodeSim>
  glyph?: string
  /** True where its file says so: the shape is its outline in every icon set, and no set draws a picture of it. */
  plain?: true
  /** Everyday words it is also found by, as one line. */
  words?: string
  /** Where it differs from its family in a run; `as` is the family it runs as, where that is not the one it is listed in. */
  run?: RunSaid & { as?: Group }
  /** The id of the shape that comes with the app which it runs as, where its file names one. */
  like?: string
  /** Where AWS shelves it and the short word people say for it, where it is one of AWS's. */
  aws?: { category: string; short?: string }
}

/** What a shape takes from the shape it is like wherever its own file leaves it out; `like` is what that shape itself runs as. */
export type Liked<Kind extends string, Group extends string> = Pick<ShapeSaid<Kind, Group>, 'kind' | 'group' | 'size' | 'sim' | 'like'>

export type ShapeRead<Kind extends string, Group extends string> =
  | {
      ok: true
      shape: ShapeSaid<Kind, Group>
      /** Its place among the shapes, the smaller number first; undefined where the file gives none. */
      order: number | undefined
      /** What of the file was left, and why: a sentence each. */
      left: string[]
    }
  | { ok: false; faults: string[] }

type Raw = Record<string, unknown>

const SHAPE_ID = /^[a-z0-9][a-z0-9-]*$/
const SAID: readonly string[] = ['name', 'hint', 'kind', 'group', 'like', 'label', 'style', 'size', 'sim', 'glyph', 'words', 'run', 'order']
/** The numbers a style can say, each from its least to its most: the bounds the validator holds a drawing's style to. */
const STYLE_NUMBERS = { opacity: [0, 1], strokeWidth: [0, 100], fontSize: [1, 1000] } as const
/** The colours a style can say: what fills the shape and what its line is drawn in. */
const STYLE_COLOURS = ['fill', 'stroke'] as const
/** The dashes a style can say for the line of a zone. A solid line is said by leaving the word out. */
const STYLE_DASHES: readonly ShapeDash[] = ['dashed', 'dotted']
/** The fonts a style can say for the words of a text and of a note. The usual font is said by leaving the word out. */
const STYLE_FONTS: readonly ShapeFont[] = ['mono']
/**
 * The outlines a pack lays a font on: their words are the shape. The rule is `wordsAreAll` of ../model/wordsAreAll,
 * written here a second time because this reader loads nothing of the model. A case holds the two equal.
 */
const FONT_OUTLINES: readonly string[] = ['text', 'note']
/**
 * How a style can say that the name of its shape is shown: lying on the shape, or standing over it and facing
 * the reader in 3D. Left out, the name is shown as the drawing shows its names. The list is `LABEL_MODES` of
 * ../model/choices, written here a second time because this reader loads nothing of the model. A case holds the
 * two equal.
 */
const STYLE_LABEL_MODES: readonly LabelMode[] = ['flat', 'billboard']
/**
 * The words that a style can say for the inks of the label of its shape: the ones that this build draws. The
 * list is `INKS_DRAWN` of ../look/labelInks, written here a second time because this reader loads nothing of
 * the model, and that file reads the model's colours. A case holds the two equal.
 */
const STYLE_INKS: readonly string[] = ['shell', 'code']
const STYLE: readonly string[] = [...STYLE_COLOURS, 'dash', 'font', ...Object.keys(STYLE_NUMBERS), 'bold', 'labelMode', 'prompt', 'inks']
const AWS: readonly string[] = ['category', 'short']
const SIDES = ['width', 'depth', 'height'] as const
const COLOUR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i
const MOST_WORDS = 120
/**
 * How many sentences of one kind the reader writes of one file: the door shows this many and counts the rest
 * (`capProblems`), so one more is written to say that there is a rest, and no file makes the reader write on.
 */
const SAID_MOST = EXTENSION_LIMITS.problems

type Rule = (typeof RUN_FIELDS)[keyof typeof RUN_FIELDS] | (typeof SIM_FIELDS)[keyof typeof SIM_FIELDS]
/** A rule that one value stands by: a number, yes or no, or a word. */
type Plain = Exclude<Rule, OutcomesRule>

/** A property of a file that holds fields with rules: its name, what its fields are of, the fields, and the sentence that names what it can say. */
interface Ruled {
  under: string
  of: string
  rules: Readonly<Record<string, Rule>>
  canSay: string
}

const RUN: Ruled = { under: 'run', of: 'its run', rules: RUN_FIELDS, canSay: `It can say: ${[...Object.keys(RUN_FIELDS), 'as'].join(', ')}.` }
const SIM: Ruled = { under: 'sim', of: 'its data flow', rules: SIM_FIELDS, canSay: `It can say: ${Object.keys(SIM_FIELDS).join(', ')}.` }

/** Whether a text can be a shape's id, which is the name of its file: lower-case letters, digits and hyphens, as long as the name of a pack's file may be. */
export function isShapeId(value: string): boolean {
  return value.length <= PACK_LIMITS.fileName && SHAPE_ID.test(value)
}

function own(raw: Raw, key: string): unknown {
  return Object.hasOwn(raw, key) ? raw[key] : undefined
}

/** A sentence for each property of `raw` that is none of `known`; `under` is the property they lie in, with its dot. */
function unknownIn(raw: Raw, known: readonly string[], under = ''): string[] {
  return Object.keys(raw)
    .filter((key) => !known.includes(key))
    .slice(0, SAID_MOST + 1)
    .map((key) => `Ignored the unknown property ${describe(under + key)}.`)
}

/** A text the file must give, as one line of `most` characters: a fault where it gives none. */
function mustSay(raw: Raw, key: string, most: number, what: string, faults: string[]): string {
  const before = faults.length
  const line = lineOf(raw, key, most, faults)
  if (line === '' && faults.length === before) faults.push(`"${key}" must say ${what}; it is ${own(raw, key) === undefined ? 'not there' : 'empty'}.`)
  return line
}

/** The word of a closed list that the file gives under `key`: a fault where it gives none of them. `under` is the property `raw` lies in, with its dot. */
function oneOf<Word extends string>(raw: Raw, key: string, words: readonly Word[], what: string, faults: string[], under = ''): Word | undefined {
  const value = own(raw, key)
  const word = words.find((known) => known === value)
  if (word === undefined) faults.push(`"${under}${key}" must be one of ${what} (${words.join(', ')}); it is ${describe(value)}.`)
  return word
}

/** The object the file gives under `key`: a fault where what it gives is no object, with `example` for what one looks like. */
function objectOf(raw: Raw, key: string, example: string, faults: string[]): Raw | undefined {
  const value = own(raw, key)
  if (value === undefined || isRecord(value)) return value
  faults.push(`"${key}" must be an object like ${example}; it is ${describe(value)}.`)
  return undefined
}

/** The font the style says, where the shape's outline draws one. On any other outline it is left and said: the shape stands in the usual font. */
function fontOf(value: unknown, kind: string | undefined, faults: string[], left: string[]): ShapeFont | undefined {
  if (value === undefined) return undefined
  const font = STYLE_FONTS.find((one) => one === value)
  if (font === undefined) faults.push(`"style.font" must be ${STYLE_FONTS.map((one) => `"${one}"`).join(' or ')}; it is ${describe(value)}.`)
  else if (kind !== undefined && FONT_OUTLINES.includes(kind)) return font
  else left.push('"style.font" is drawn on a text shape and a note: the shape was taken without it.')
  return undefined
}

/**
 * Of a shape that has a picture of its own: the one sentence for the words of the look of its label that its
 * style says, as the reader took it, in the order of `STYLE`; nothing where the style says none of them. A shape
 * that is placed as that picture is artwork and wears none of the style of its file, and these are the words that
 * a pack says for a label alone. The sentence is fixed: nothing of the file stands in it.
 */
export function ownPictureSays(style: ShapeSaid<string, string>['style']): string | undefined {
  const said = (['font', 'prompt', 'inks'] as const).filter((word) => style?.[word] !== undefined).map((word) => `"style.${word}"`)
  if (said.length === 0) return undefined
  const one = said.length === 1
  const named = one ? said[0] : `${said.slice(0, -1).join(', ')} and ${said.at(-1)}`
  return `${named} ${one ? 'is' : 'are'} for the shape as its outline: a shape placed with its own picture comes without ${one ? 'it' : 'them'}.`
}

/** How the name of the shape is shown, where the style says it: a word of the list, on every outline. */
function labelModeOf(value: unknown, faults: string[]): LabelMode | undefined {
  const mode = STYLE_LABEL_MODES.find((one) => one === value)
  if (mode === undefined && value !== undefined) faults.push(`"style.labelMode" must be ${STYLE_LABEL_MODES.map((one) => `"${one}"`).join(' or ')}; it is ${describe(value)}.`)
  return mode
}

/** The prompt that the label of the shape keeps, where the style says one: as the model reads it (../model/prompt), on every outline. The label of the file is taken as written. */
function promptOf(value: unknown, faults: string[]): string | undefined {
  if (value === undefined || isPrompt(value)) return value
  faults.push(`"style.prompt" must be ${PROMPT_IS}; it is ${describe(value)}.`)
  return undefined
}

/** The inks of the label of the shape, where the style says them: a word of the list, on every outline. */
function inksOf(value: unknown, faults: string[]): string | undefined {
  const inks = STYLE_INKS.find((word) => word === value)
  if (inks === undefined && value !== undefined) faults.push(`"style.inks" must be ${STYLE_INKS.map((word) => `"${word}"`).join(' or ')}; it is ${describe(value)}.`)
  return inks
}

/** The style the file says, for a shape of the outline `kind`. */
function styleOf(raw: Raw, kind: string | undefined, faults: string[], left: string[]): ShapeSaid<string, string>['style'] {
  const value = objectOf(raw, 'style', '{ "fill": "#8e47ff" }', faults)
  if (value === undefined) return undefined
  const style: NonNullable<ShapeSaid<string, string>['style']> = {}
  const dash = own(value, 'dash')
  const bold = own(value, 'bold')
  for (const key of STYLE_COLOURS) {
    const said = own(value, key)
    if (typeof said === 'string' && COLOUR.test(said)) style[key] = said
    else if (said !== undefined) faults.push(`"style.${key}" must be a colour like "#8e47ff"; it is ${describe(said)}.`)
  }
  const dashes = STYLE_DASHES.find((one) => one === dash)
  if (dashes !== undefined) style.dash = dashes
  else if (dash !== undefined) faults.push(`"style.dash" must be "dashed" or "dotted"; it is ${describe(dash)}.`)
  const font = fontOf(own(value, 'font'), kind, faults, left)
  if (font !== undefined) style.font = font
  for (const key of Object.keys(STYLE_NUMBERS) as (keyof typeof STYLE_NUMBERS)[]) {
    const [least, most] = STYLE_NUMBERS[key]
    const said = own(value, key)
    if (typeof said === 'number' && said >= least && said <= most) style[key] = said
    else if (said !== undefined) faults.push(`"style.${key}" must be a number from ${least} to ${most}; it is ${describe(said)}.`)
  }
  if (typeof bold === 'boolean') style.bold = bold
  else if (bold !== undefined) faults.push(`"style.bold" must be true or false; it is ${describe(bold)}.`)
  const labelMode = labelModeOf(own(value, 'labelMode'), faults)
  if (labelMode !== undefined) style.labelMode = labelMode
  const prompt = promptOf(own(value, 'prompt'), faults)
  if (prompt !== undefined) style.prompt = prompt
  const inks = inksOf(own(value, 'inks'), faults)
  if (inks !== undefined) style.inks = inks
  left.push(...unknownIn(value, STYLE, 'style.'))
  return style
}

function sizeOf(raw: Raw, faults: string[], left: string[]): Partial<Size3> | undefined {
  const value = objectOf(raw, 'size', '{ "width": 150, "depth": 84 }', faults)
  if (value === undefined) return undefined
  const size: Partial<Size3> = {}
  for (const side of SIDES) {
    const units = own(value, side)
    if (typeof units === 'number' && Number.isFinite(units) && units > 0) size[side] = units
    else if (units !== undefined) faults.push(`"size.${side}" must be a number greater than 0; it is ${describe(units)}.`)
  }
  left.push(...unknownIn(value, SIDES, 'size.'))
  return size
}

/** The glyph the file names, where the app has it. One it does not have is left and said: the shape stands without a sign. */
function glyphOf(value: unknown, hasGlyph: (name: string) => boolean, faults: string[], left: string[]): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string') faults.push(`"glyph" must be the name of a glyph; it is ${describe(value)}.`)
  else if (hasGlyph(value)) return value
  else left.push(`${NAME.display} has no glyph named ${describe(value)}: the shape was taken without a sign.`)
  return undefined
}

/**
 * Whether the file says that its shape stays plain. What is neither true nor false is a fault, and so is a glyph
 * beside it: the two say opposite things of the shape in an icon set.
 */
function plainOf(raw: Raw, faults: string[]): boolean {
  const value = own(raw, 'plain')
  if (value === undefined || value === false) return false
  if (value !== true) faults.push(`"plain" must be true or false; it is ${describe(value)}.`)
  else if (own(raw, 'glyph') !== undefined) faults.push('A file says "plain" or "glyph", not both: a glyph is the sign on a shape\'s picture, and a shape that stays plain has no picture.')
  return value === true
}

function orderOf(value: unknown, faults: string[]): number | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value
  faults.push(`"order" must be a number, 0 or more; it is ${describe(value)}.`)
  return undefined
}

/** The everyday words the file gives, as one line. What stands past their bound is left, from the end of a word on, and said. */
function wordsOf(raw: Raw, faults: string[], left: string[]): string {
  const line = lineOf(raw, 'words', Infinity, faults)
  if (line.length <= MOST_WORDS) return line
  left.push(`"words" is one line of ${MOST_WORDS} characters at the most: the words past them were left.`)
  const head = line.slice(0, MOST_WORDS + 1)
  const end = head.lastIndexOf(' ')
  return end > 0 ? head.slice(0, end).trim() : cutTo(line, MOST_WORDS)
}

function fits(rule: Plain, value: unknown): boolean {
  if (rule === 'yes or no') return typeof value === 'boolean'
  if ('most' in rule) return typeof value === 'number' && value >= 0 && value <= rule.most && (!rule.whole || Number.isInteger(value))
  return typeof value === 'string' && (rule as readonly string[]).includes(value)
}

/** What a value of a field with this rule must be, for a sentence. */
function mustBe(rule: Plain): string {
  if (rule === 'yes or no') return 'true or false'
  if ('most' in rule) return `a ${rule.whole ? 'whole ' : ''}number from 0 to ${rule.most}`
  return `one of ${rule.join(', ')}`
}

/**
 * Why the outcomes a file gives do not stand, as a sentence that calls them `where`: the first of them that is
 * one too many, has no name an outcome can have, or a share that is none. Undefined where all stand; none at
 * all stand too, for a shape whose work ends one way.
 */
function outcomesFault(where: string, rule: OutcomesRule, said: unknown): string | undefined {
  if (!isRecord(said)) return `"${where}" must be an object like { "passed": 0.8, "failed": 0.2 }; it is ${describe(said)}.`
  const names = Object.keys(said)
  if (names.length > rule.names) return `"${where}" names ${names.length} outcomes; a shape has ${rule.names} at the most.`
  const named = new RegExp(`^\\p{L}[\\p{L}\\p{M}\\p{Nd} ]{0,${rule.letters - 1}}$`, 'u')
  for (const name of names) {
    // Outcomes are the keys of a map, so a word every object has ("constructor") names none.
    if (!named.test(name) || name in Object.prototype) {
      return `"${where}" names ${describe(name)}, which cannot name an outcome: a name is 1 to ${rule.letters} letters, digits or spaces, the first a letter, and no word every object has, such as "constructor".`
    }
    if (!fits(rule.each, said[name])) return `"${where}.${name}" must be ${mustBe(rule.each)}; it is ${describe(said[name])}.`
  }
  return undefined
}

/** Why a value does not stand by its field's rule, as a sentence that calls the field `where`; undefined where it stands. */
function faultOf(where: string, rule: Rule, said: unknown): string | undefined {
  if (typeof rule === 'object' && 'names' in rule) return outcomesFault(where, rule, said)
  return fits(rule, said) ? undefined : `"${where}" must be ${mustBe(rule)}; it is ${describe(said)}.`
}

/** Whether the value a file gives a field stands by the field's rule: a fault where the field is none the property has, or its rule does not take the value. */
function stands({ under, of, rules, canSay }: Ruled, field: string, said: unknown, faults: string[]): boolean {
  const fault = Object.hasOwn(rules, field) ? faultOf(`${under}.${field}`, rules[field], said) : `${describe(`${under}.${field}`)} is nothing a shape's file can say of ${of}. ${canSay}`
  if (fault !== undefined) faults.push(fault)
  return fault === undefined
}

/** What the file says of the shape's run, field by field. A field no file can say, or a value its field does not take, is a fault. */
function runOf<Group extends string>(raw: Raw, groups: readonly Group[], faults: string[]): (RunSaid & { as?: Group }) | undefined {
  const value = objectOf(raw, 'run', '{ "takes": 0.1 }', faults)
  if (value === undefined) return undefined
  const run: Raw = {}
  for (const [field, said] of Object.entries(value)) {
    if (faults.length > SAID_MOST) break
    if (field === 'as') run.as = oneOf(value, field, groups, 'the families of the Library', faults, 'run.')
    else if (stands(RUN, field, said, faults)) run[field] = said
  }
  return run
}

/** What the file says of the shape's data flow, setting by setting, as it says of its run. */
function simOf(raw: Raw, faults: string[]): Partial<NodeSim> | undefined {
  const value = objectOf(raw, 'sim', '{ "delay": 0.4 }', faults)
  if (value === undefined) return undefined
  const sim: Raw = {}
  for (const [field, said] of Object.entries(value)) {
    if (faults.length > SAID_MOST) break
    if (stands(SIM, field, said, faults)) sim[field] = said
  }
  return sim
}

/**
 * The shape the file says it is like, as the reader's caller finds it among the shapes that come with the app,
 * with what both then run as: a fault where the caller finds none.
 */
function likedOf<Kind extends string, Group extends string>(raw: Raw, shipped: ShapeLists<Kind, Group>['shipped'], faults: string[]): (Liked<Kind, Group> & { like: string }) | undefined {
  const value = own(raw, 'like')
  if (value === undefined) return undefined
  const liked = typeof value === 'string' ? shipped?.(value) : undefined
  // A shape that is itself like another runs as that one, and so does whatever is like it.
  if (liked !== undefined && typeof value === 'string') return { ...liked, like: liked.like ?? value }
  faults.push(`"like" must be the id of a shape that comes with ${NAME.display}; it is ${describe(value)}.`)
  return undefined
}

/** Where AWS shelves the shape and the short word for it, where the file says the shape is one of AWS's. */
function awsOf(raw: Raw, categories: readonly string[], most: number, faults: string[], left: string[]): ShapeSaid<string, string>['aws'] {
  const value = objectOf(raw, 'aws', '{ "category": "Storage", "short": "S3" }', faults)
  if (value === undefined) return undefined
  const category = oneOf(value, 'category', categories, "AWS's categories", faults, 'aws.')
  const short = own(value, 'short')
  if (short !== undefined && typeof short !== 'string') faults.push(`"aws.short" must be a text; it is ${describe(short)}.`)
  left.push(...unknownIn(value, AWS, 'aws.'))
  if (category === undefined) return undefined
  return typeof short === 'string' ? { category, short: cutTo(oneLine(short), most).trim() } : { category }
}

/** What only a shape that comes with the app may say, each where its reader was handed the leave: a pack a person copied is handed neither. */
function saidHereOnly(lists: ShapeLists<string, string>): string[] {
  return [...(lists.awsCategories ? ['aws'] : []), ...(lists.plain ? ['plain'] : [])]
}

function looksLike(lists: ShapeLists<string, string>): string {
  return `It looks like { "name": "Router", "hint": "Sends each request to the agent that can answer it", "group": "${lists.groups[0]}", "kind": "${lists.kinds[0]}" }.`
}

/** Why `id` can name no shape, in one sentence; undefined where it can. */
function idFault(id: string): string | undefined {
  if (isShapeId(id)) return undefined
  const length = id.length > PACK_LIMITS.fileName ? `, of ${id.length} characters` : ''
  return `The name of a shape's file is the shape's id: lower-case letters, digits and hyphens, ${PACK_LIMITS.fileName} at the most. This one is ${describe(id)}${length}.`
}

/** Reads the text of a shape's file, whose name without ".json" is `id`. */
export function readShape<Kind extends string, Group extends string>(id: string, text: string, lists: ShapeLists<Kind, Group>): ShapeRead<Kind, Group> {
  // A name that is no id is said before the text is parsed, whatever the file holds.
  const fault = idFault(id)
  if (fault !== undefined) return { ok: false, faults: [fault] }
  let said: unknown
  try {
    said = jsonOf(text)
  } catch {
    return { ok: false, faults: [`The file is not JSON, so no shape was read. ${looksLike(lists)}`] }
  }
  return shapeOfSaid(id, said, lists)
}

/**
 * The shape that `raw` says under the id `id`, where `raw` is what a shape's file holds, parsed already: the
 * one road to a shape, for the text of a file and for a row of a pack's table, which is never written out as
 * text to be read again.
 */
export function shapeOfSaid<Kind extends string, Group extends string>(id: string, raw: unknown, lists: ShapeLists<Kind, Group>): ShapeRead<Kind, Group> {
  const fault = idFault(id)
  if (fault !== undefined) return { ok: false, faults: [fault] }
  if (!isRecord(raw)) return { ok: false, faults: [`A shape's file must be one JSON object; it is ${describe(raw)}. ${looksLike(lists)}`] }

  const faults: string[] = []
  const left = unknownIn(raw, [...SAID, ...saidHereOnly(lists)])
  const nameMost = lists.nameMost ?? PACK_LIMITS.name
  const name = mustSay(raw, 'name', nameMost, 'what the shape is called', faults)
  const hint = lists.hintMayBeEmpty ? lineOf(raw, 'hint', EXTENSION_LIMITS.about, faults) : mustSay(raw, 'hint', EXTENSION_LIMITS.about, 'what the shape is for, in one sentence', faults)
  const liked = likedOf(raw, lists.shipped, faults)
  // A shape that says it is like another takes from that one what its own file leaves out.
  const lent = (key: string): boolean => own(raw, 'like') !== undefined && own(raw, key) === undefined
  const kind = lent('kind') ? liked?.kind : oneOf(raw, 'kind', lists.kinds, 'the outlines', faults)
  const group = lent('group') ? liked?.group : oneOf(raw, 'group', lists.groups, 'the families of the Library', faults)
  const label = lineOf(raw, 'label', nameMost, faults)
  const style = styleOf(raw, kind, faults, left)
  const size = lent('size') ? liked?.size : sizeOf(raw, faults, left)
  const sim = lent('sim') ? liked?.sim : simOf(raw, faults)
  const glyph = glyphOf(own(raw, 'glyph'), lists.hasGlyph, faults, left)
  const plain = lists.plain ? plainOf(raw, faults) : false
  const words = wordsOf(raw, faults, left)
  const run = runOf(raw, lists.groups, faults)
  const aws = lists.awsCategories ? awsOf(raw, lists.awsCategories, nameMost, faults, left) : undefined
  const order = orderOf(own(raw, 'order'), faults)
  if (kind === undefined || group === undefined || faults.length > 0) return { ok: false, faults }

  const shape: ShapeSaid<Kind, Group> = { id, name, group, kind, label: label || name, hint }
  if (style) shape.style = style
  if (size) shape.size = size
  if (sim) shape.sim = sim
  if (glyph) shape.glyph = glyph
  if (plain) shape.plain = true
  if (words) shape.words = words
  if (run) shape.run = run
  if (liked) shape.like = liked.like
  if (aws) shape.aws = aws
  return { ok: true, shape, order, left }
}
