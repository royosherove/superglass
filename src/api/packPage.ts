import type { GoesWithFact, PackFacts, SetFacts, ShapeFacts } from '../model/packFacts'
import { asSentence } from '../model/shapeWords'
import { NAME, TECH } from '../name.mjs'

/**
 * The page of a pack's folder, builtin/<pack>/README.md, as text: what the pack is, where it is found, how a
 * shape of it is added, and each shape with, as an item under it, what a new one is. And the page of an icon
 * set's folder: what the set looks like, how a diagram is switched to it, and how many shapes it draws. Made
 * of the facts of src/model/packFacts.ts and never written by hand: src/api/packPages.test.ts holds every page
 * to this text and writes the pages anew.
 */

/** The one command that writes every page anew from the packs' files. */
export const WRITES_THE_PAGES = 'npx vitest run src/api/packPages.test.ts -u'

/** The interface's words that a page says. This folder may not read the interface: a test under src/ui holds each to the place that says it on the screen. */
export const PAGE_SAYS = { library: 'Library', iconSet: 'Icon set' } as const

/** The most characters of a made line. */
const WIDTH = 160

/** The repository's own pages, from a pack's folder. */
const DOCS = '../../docs/'

/** What an icon set is, from a pack's folder. */
const ICON_SET = '[icon set](../README.md#an-icon-set)'

/** The list of every pack and every set, from a pack's or a set's folder. */
const THE_PACKS = '[The packs](../README.md#the-packs)'

/** The file beside a set's page that says what the set's outlines, colours and signs mean, where a set has one. */
const GRAMMAR = 'GRAMMAR.md'

/** What an icon set is and does, on every set's page. */
const A_SET = `An icon set changes how the shapes of a diagram look. A diagram has one set at a time. Switching it redraws every shape and keeps every name, line and place. A shape's size can change with its picture: run \`${NAME.command} check <diagram>\` afterwards.`

/** How every set draws the shapes that no set has a picture of. */
const IN_EVERY_SET = "No set has a picture of a zone: a zone looks the same in every set. A shape that its pack's page calls a plain outline is drawn as that outline, with its name. A shape that stands for an AWS service, or for a part of one, is drawn with AWS's own icon of that service: the file that the folder holds for it is not shown."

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

/** A page's last line, which GitHub does not show: where its words live and the command that writes it. */
const madeFrom = (whose: string, files: string): string => `<!-- Made from this ${whose}'s files (${TECH.packFile.written}, ${files}): change those, then \`${WRITES_THE_PAGES}\` writes this page. -->`

/** The parts of a page, a blank line between two: a part with no line is left out. */
const asPage = (parts: readonly string[][]): string => `${parts.filter((lines) => lines.length > 0).map((lines) => lines.join('\n')).join('\n\n')}\n`

/** How the icon sets draw the pack's shapes, where no set has a picture of any: each says `plain` or is a zone. Nothing for any other pack. */
function drawnAlike(shapes: readonly ShapeFacts[]): string[] {
  const zones = shapes.filter((shape) => shape.zone).length
  const plain = shapes.filter((shape) => shape.plain && !shape.zone).length
  if (plain === 0 || plain + zones < shapes.length) return []
  if (zones === 0) return [`In every ${ICON_SET} these ${plain} are plain outlines with their names.`]
  return [`These ${shapes.length} look the same in every ${ICON_SET}: ${plain} are plain outlines with their names, and no set has a picture of ${zones === 1 ? 'the zone' : `the ${zones} zones`}.`]
}

function bullets(pack: PackFacts): string[] {
  const first = pack.shapes[0].id
  return [
    `Pack \`${pack.id}\`: ${counted(pack.shapes.length, 'shape')}, ${categories(pack)}.`,
    `In the app: the ${PAGE_SAYS.library}, under ${pack.name}.`,
    `By id: \`${NAME.command} add-shape <diagram> --concept ${first}\`, or [the operation](${DOCS}api.md#operations) \`{ "op": "addShape", "concept": "${first}" }\`.`,
    `What can be set on one: \`${NAME.command} add-shape --help\` (label, layer, place, zone, size, colour).`,
    `To join two shapes or put one inside a zone: [Drawing](${DOCS}cli.md#drawing) for the command line, [connect](${DOCS}api.md#connect) and [addShape](${DOCS}api.md#addshape) for an operation.`,
    ...(pack.shapes.some((shape) => IN_A_RUN.some((factOf) => factOf(shape) !== undefined)) ? [`To run a diagram, which sends simulated work through its shapes: \`${NAME.command} run <diagram>\` ([Factories and scenarios](${DOCS}cli.md#factories-and-scenarios)).`] : []),
    ...(pack.goesWith.length > 0 ? [`An agent here usually goes with: ${pack.goesWith.map(withItsId).join(', ')}.`] : []),
    ...(pack.alike.length > 0 ? [`Packs with shapes of the same ${pack.groups.length === 1 ? 'category' : 'categories'}: ${pack.alike.map((other) => linkTo(other, '../')).join(', ')}.`] : []),
    ...drawnAlike(pack.shapes),
    `All packs: ${THE_PACKS}.`,
  ]
}

/** Something that many shapes of a pack may share: as a shape's own line says it, and as the words after "Every shape here". */
interface Fact {
  own: string
  ofEvery: string
}

/** What a new shape does when a diagram runs: the words after "Every shape here", and the same as a sentence of its own. */
const whenRun = (does: string): Fact => ({ own: `${does[0].toUpperCase()}${does.slice(1)} when a diagram runs.`, ofEvery: `${does} when a diagram runs` })

type FactOf = (shape: ShapeFacts) => Fact | undefined

const outlineOf: FactOf = (shape) => {
  const outline = shape.zone ? `${shape.outline}, which holds other shapes` : shape.outline
  return { own: `Outline: ${outline}.`, ofEvery: `has the same outline: ${outline}` }
}

const categoryOf: FactOf = (shape) => ({ own: `Category: ${shape.group}.`, ofEvery: `is in the category ${shape.group}` })

/** What a new shape does when a diagram runs, in the order a shape's line says them: that it starts work, how work ends at it. */
const IN_A_RUN: readonly FactOf[] = [
  (shape) => (shape.starts ? whenRun('starts work') : undefined),
  (shape) => (shape.outcomes.length > 0 ? whenRun(`ends as ${inWords(shape.outcomes, 'or')}`) : undefined),
]

/** What the shapes of a pack may share, in the order a shape's line says them: the outline, the category in a pack of several, what it does in a run. */
const shared = (severalCategories: boolean): FactOf[] => [outlineOf, ...(severalCategories ? [categoryOf] : []), ...IN_A_RUN]

/** A sentence over the shapes with what it says in place of each shape that shares it. */
interface SaidOnce {
  sentence: string
  inPlaceOf: string
}

/**
 * What is said once over the shapes and then at no shape that shares it: what every shape of the pack shares,
 * or every shape but one or two, which the sentence names and which keep their own line.
 */
function saidOnce(shapes: readonly ShapeFacts[], severalCategories: boolean): SaidOnce[] {
  return shared(severalCategories).flatMap((factOf) => {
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
  const own = (factOf: FactOf): string[] => {
    const says = factOf(shape)?.own
    return says === undefined || once.some((said) => said.inPlaceOf === says) ? [] : [says]
  }
  const more = [
    ...own(outlineOf),
    ...(severalCategories ? own(categoryOf) : []),
    ...(shape.label === undefined ? [] : [`Label: ${shape.label}.`]),
    ...IN_A_RUN.flatMap(own),
    ...(shape.words.length > 0 ? [`Also found in the app by: ${shape.words.join(' ')}.`] : []),
  ]
  return [...wrapped(`**${shape.name}** (\`${shape.id}\`): ${asSentence(shape.hint)}`, '- ', '  '), ...wrapped(more.join(' '), '  - ', '    ')]
}

/** The page of one pack of shapes. */
export function packPage(pack: PackFacts): string {
  const severalCategories = pack.groups.length > 1
  const once = saidOnce(pack.shapes, severalCategories)
  return asPage([
    [`# ${pack.name}`],
    wrapped(pack.about),
    wrapped(pack.use === undefined ? '' : `**When to use it.** ${pack.use}`),
    wrapped(pack.together === undefined ? '' : `**How the shapes go together.** ${pack.together}`),
    bullets(pack).flatMap((bullet) => wrapped(bullet, '- ', '  ')),
    ['## Shapes'],
    wrapped(once.map((said) => said.sentence).join(' ')),
    pack.shapes.flatMap((shape) => shapeLines(shape, severalCategories, once)),
    [madeFrom('pack', 'shapes/')],
  ])
}

/** The page of one icon set. */
export function setPage(set: SetFacts): string {
  const starts = set.usual === undefined ? 'A new diagram starts with this set.' : `A new diagram starts with another set, ${linkTo(set.usual, '../')}.`
  const wearing = set.wearing.map(({ pack, shapes }) => `${shapes} of ${pack}`).join(', ')
  return asPage([
    [`# ${set.name}`],
    wrapped(set.about),
    wrapped(A_SET),
    [
      ...(set.grammar ? [`How to read its pictures: [${GRAMMAR}](${GRAMMAR}).`] : []),
      `Its id is \`${set.id}\`. ${starts}`,
      `In the app: the ${PAGE_SAYS.library}, "${PAGE_SAYS.iconSet}".`,
      `From a terminal: \`${NAME.command} catalogue --theme ${set.id}\` lists every shape at the size this set draws it.`,
      `To switch a diagram to it: \`echo '[{"op":"setSettings","shapeTheme":"${set.id}"}]' | ${NAME.command} apply <diagram> -\` ([setSettings](${DOCS}api.md#setsettings)).`,
    ].flatMap((bullet) => wrapped(bullet, '- ', '  ')),
    ['## What it draws'],
    [
      `It has a picture of its own for ${counted(set.pictures, 'shape')}, one file a shape: \`iconSet/<shape id>.svg\`.`,
      IN_EVERY_SET,
      ...(wearing === '' ? [] : [`Every other shape is drawn with the set's picture of the shape most like it. By pack: ${wearing}.`]),
    ].flatMap((bullet) => wrapped(bullet, '- ', '  ')),
    wrapped(`What a shape means is on the page of its pack: ${THE_PACKS}.`),
    [madeFrom('set', 'iconSet/')],
  ])
}

/** The packs of shapes, then the icon sets, as the list of builtin/README.md, "The packs": a line a folder, with the link to its page. */
export function packsList(packs: readonly PackFacts[], sets: readonly SetFacts[]): string {
  const lines = [
    ...packs.map((pack) => `${linkTo(pack, '')} (\`${pack.id}\`, ${counted(pack.shapes.length, 'shape')}): ${pack.about}`),
    ...sets.map((set) => `${linkTo(set, '')} (\`${set.id}\`, icon set): ${set.about}`),
  ]
  return lines.flatMap((line) => wrapped(line, '- ', '  ')).join('\n')
}
