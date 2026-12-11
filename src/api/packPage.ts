import type { GoesWithFact, PackFacts, ShapeFacts } from '../model/packFacts'
import { asSentence } from '../model/shapeWords'
import { NAME, TECH } from '../name.mjs'

/**
 * The page of a pack's folder, builtin/<pack>/README.md, as text: what the pack is, where it is found, how a
 * shape of it is added, and each shape with, as an item under it, what a new one is. Made of the pack's facts
 * (src/model/packFacts.ts) and never written by hand: src/api/packPages.test.ts holds every page to this text
 * and writes the pages anew.
 */

/** The one command that writes every page anew from the packs' files. */
export const WRITES_THE_PAGES = 'npx vitest run src/api/packPages.test.ts -u'

/** The interface's words that a page says. This folder may not read the interface: a test under src/ui holds each to the place that says it on the screen. */
export const PAGE_SAYS = { library: 'Library' } as const

/** The most characters of a made line. */
const WIDTH = 160

/** The repository's own pages, from a pack's folder. */
const DOCS = '../../docs/'

/** What an icon set is, from a pack's folder. */
const ICON_SET = '[icon set](../README.md#an-icon-set)'

/** The most shapes that may differ from what is said once of all the others: the sentence names each. */
const MOST_APART = 2

/** How many shapes share what is said once of them for each one that differs, and at the least. */
const SHARING_FOR_ONE_APART = 3

/** What a line is never broken inside: a span of code, a link, or a run of other characters. */
const UNBROKEN = /(?:`[^`]*`|\[[^\]]*\]\([^)]*\)|\S)+/g

/** A text as lines of `WIDTH` characters at the most, the first behind `lead` and each later one behind `indent`; no line for no text. */
function wrapped(text: string, lead = '', indent = lead): string[] {
  const lines: string[] = []
  let line = ''
  for (const piece of text.match(UNBROKEN) ?? []) {
    if (line === '') line = `${lead}${piece}`
    else if (line.length + 1 + piece.length <= WIDTH) line = `${line} ${piece}`
    else {
      lines.push(line)
      line = `${indent}${piece}`
    }
  }
  return line === '' ? lines : [...lines, line]
}

/** Several things as words say them: "a, b and c". */
function inWords(things: readonly string[], last: 'and' | 'or'): string {
  return things.length < 2 ? things.join('') : `${things.slice(0, -1).join(', ')} ${last} ${things[things.length - 1]}`
}

const counted = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`

/** A category as the terminal takes it, in marks of quotation where it has a blank: the first of a line behind the command that lists it. */
const asOption = (group: string, nth = 0): string => `\`${nth === 0 ? `${NAME.command} catalogue ` : ''}--group ${group.includes(' ') ? `"${group}"` : group}\``

function categories(pack: PackFacts): string {
  const [first, ...more] = pack.groups
  if (more.length === 0) return `${pack.shapes.length === 1 ? '' : 'all '}in the category ${first} (${asOption(first)})`
  return `in the categories ${inWords(pack.groups.map((group, nth) => `${group} (${asOption(group, nth)})`), 'and')}`
}

/** One thing that goes with an agent, with the id it is added as: "Memory (`long-term-memory`)", and "a trigger (`trigger`)" for one of several. */
const withItsId = (fact: GoesWithFact): string => `${fact.oneOfSeveral ? `a ${fact.says.toLowerCase()}` : fact.says} (\`${fact.concept}\`)`

const linkTo = ({ id, name }: Pick<PackFacts, 'id' | 'name'>, from: string): string => `[${name}](${from}${id}/README.md)`

/** How the icon sets draw the pack's shapes, where no set has a picture of any: each says `plain` or is a zone. Nothing for any other pack. */
function drawnAlike(shapes: readonly ShapeFacts[]): string[] {
  const zones = shapes.filter((shape) => shape.zone).length
  const plain = shapes.filter((shape) => shape.plain && !shape.zone).length
  if (plain === 0 || plain + zones < shapes.length) return []
  if (zones === 0) return [`In every ${ICON_SET} these ${plain} are plain outlines with their names.`]
  return [`These ${shapes.length} look the same in every ${ICON_SET}: ${plain} are plain outlines with their names, ${zones === 1 ? 'the zone is a region' : `the ${zones} zones are regions`}.`]
}

function bullets(pack: PackFacts): string[] {
  const first = pack.shapes[0].id
  return [
    `Pack \`${pack.id}\`: ${counted(pack.shapes.length, 'shape')}, ${categories(pack)}.`,
    `In the app: the ${PAGE_SAYS.library}, under ${pack.name}.`,
    `By id: \`${NAME.command} add-shape <diagram> --concept ${first}\`, or [the operation](${DOCS}api.md#operations) \`{ "op": "addShape", "concept": "${first}" }\`.`,
    `What can be set on one: \`${NAME.command} add-shape --help\` (label, layer, place, zone, size, colour).`,
    `To join two shapes or put one inside a zone: [Drawing](${DOCS}cli.md#drawing) for the command line, [connect](${DOCS}api.md#connect) and [addShape](${DOCS}api.md#addshape) for an operation.`,
    ...(pack.goesWith.length > 0 ? [`An agent here usually goes with: ${pack.goesWith.map(withItsId).join(', ')}.`] : []),
    ...(pack.alike.length > 0 ? [`Packs with shapes of the same ${pack.groups.length === 1 ? 'category' : 'categories'}: ${pack.alike.map((other) => linkTo(other, '../')).join(', ')}.`] : []),
    ...drawnAlike(pack.shapes),
    'All packs: [The packs](../README.md#the-packs).',
  ]
}

/** Something that many shapes of a pack may share: as a shape's own line says it, and as the words after "Every shape here". */
interface Fact {
  own: string
  ofEvery: string
}

/** What a new shape does when a diagram runs: the words after "Every shape here", and the same as a sentence of its own. */
const whenRun = (does: string): Fact => ({ own: `${does[0].toUpperCase()}${does.slice(1)} when a diagram runs.`, ofEvery: `${does} when a diagram runs` })

/** What the shapes of a pack may share, in the order a shape's line says them: the outline, that it starts work, how work ends at it. */
const SHARED: readonly ((shape: ShapeFacts) => Fact | undefined)[] = [
  (shape) => {
    const outline = shape.zone ? `${shape.outline}, which holds other shapes` : shape.outline
    return { own: `Outline: ${outline}.`, ofEvery: `has the same outline: ${outline}` }
  },
  (shape) => (shape.starts ? whenRun('starts work') : undefined),
  (shape) => (shape.outcomes.length > 0 ? whenRun(`ends as ${inWords(shape.outcomes, 'or')}`) : undefined),
]

/** A sentence over the shapes with what it says in place of each shape that shares it. */
interface SaidOnce {
  sentence: string
  inPlaceOf: string
}

/**
 * What is said once over the shapes and then at no shape that shares it: what every shape of the pack shares,
 * or every shape but one or two, which the sentence names and which keep their own line.
 */
function saidOnce(shapes: readonly ShapeFacts[]): SaidOnce[] {
  return SHARED.flatMap((factOf) => {
    const facts = shapes.map(factOf)
    const sharing = (fact: Fact): number => facts.filter((one) => one?.own === fact.own).length
    const [most] = facts.filter((fact) => fact !== undefined).sort((one, other) => sharing(other) - sharing(one))
    if (most === undefined) return []
    const apart = shapes.filter((_, nth) => facts[nth]?.own !== most.own)
    if (apart.length > MOST_APART || sharing(most) < SHARING_FOR_ONE_APART * Math.max(apart.length, 1)) return []
    const but = apart.length === 0 ? '' : ` but ${inWords(apart.map((shape) => shape.name), 'and')}`
    return [{ sentence: `Every shape here${but} ${most.ofEvery}.`, inPlaceOf: most.own }]
  })
}

/** A shape's line and the item under it: what it is, then what a new one is, without what is said once over the shapes. */
function shapeLines(shape: ShapeFacts, severalCategories: boolean, once: readonly SaidOnce[]): string[] {
  const [outline, ...run] = SHARED.map((factOf) => factOf(shape)?.own).map((own) => (own === undefined || once.some((said) => said.inPlaceOf === own) ? [] : [own]))
  const more = [
    ...outline,
    ...(severalCategories ? [`Category: ${shape.group}.`] : []),
    ...(shape.label === undefined ? [] : [`Label: ${shape.label}.`]),
    ...run.flat(),
    ...(shape.words.length > 0 ? [`Also found in the app by: ${shape.words.join(' ')}.`] : []),
  ]
  return [...wrapped(`**${shape.name}** (\`${shape.id}\`): ${asSentence(shape.hint)}`, '- ', '  '), ...wrapped(more.join(' '), '  - ', '    ')]
}

/** The page of one pack of shapes. */
export function packPage(pack: PackFacts): string {
  const once = saidOnce(pack.shapes)
  const parts = [
    [`# ${pack.name}`],
    wrapped(pack.about),
    wrapped(pack.use === undefined ? '' : `**When to use it.** ${pack.use}`),
    wrapped(pack.together === undefined ? '' : `**How the shapes go together.** ${pack.together}`),
    bullets(pack).flatMap((bullet) => wrapped(bullet, '- ', '  ')),
    ['## Shapes'],
    wrapped(once.map((said) => said.sentence).join(' ')),
    pack.shapes.flatMap((shape) => shapeLines(shape, pack.groups.length > 1, once)),
    [`<!-- Made from this pack's files (${TECH.packFile.written}, shapes/): change those, then \`${WRITES_THE_PAGES}\` writes this page. -->`],
  ]
  return `${parts.filter((lines) => lines.length > 0).map((lines) => lines.join('\n')).join('\n\n')}\n`
}

/** The packs of shapes as the list of builtin/README.md, "The packs": a line a pack, with the link to its page. */
export function packsList(packs: readonly PackFacts[]): string {
  return packs.flatMap((pack) => wrapped(`${linkTo(pack, '')} (\`${pack.id}\`, ${counted(pack.shapes.length, 'shape')}): ${pack.about}`, '- ', '  ')).join('\n')
}
