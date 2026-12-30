import { MORE, MORE_ICON_SET, SHAPE } from '../factory/words/leanNamed.ts'
import { FULL_UI, SIMPLE_UI } from '../factory/words/uiNames.ts'
import { KINDS } from '../model/defaults'
import { OWN_PICTURE } from '../model/packFacts'
import type { GoesWithFact, PackFacts, RowsPackFacts, SetFacts, ShapeFacts } from '../model/packFacts'
import { MAKERS_PAGE } from '../model/productFacts'
import { NOTATION_SHAPES, NOTATIONS } from '../model/notations'
import { asSentence } from '../model/shapeWords'
import { wordsAreAll } from '../model/wordsAreAll'
import { NAME, TECH } from '../name.mjs'

/**
 * The page of a pack's folder, builtin/<pack>/README.md, as text: what the pack is, where it is found, how a
 * shape of it is added, and each shape with, as an item under it, what a new one is. And the page of an icon
 * set's folder: what the set looks like, how a diagram is switched to it, and how many shapes it draws. Made
 * of the facts of src/model/packFacts.ts and never written by hand: src/api/packPages.test.ts holds every page
 * to this text and writes the pages anew.
 */

/** The one command that writes every page anew from the packs' files. */
export const WRITES_THE_PAGES = 'npm run packs:make'

/** The interface's words that a page says. This folder may not read the interface: a test under src/ui holds each to the place that says it on the screen. */
export const PAGE_SAYS = { library: 'Library', iconSet: 'Icon set' } as const

/** The tools of the MCP server that a pack's page names. This folder may not read the server: a test under mcp holds each to the server's own list. */
export const PAGE_TOOLS = { catalogue: 'get_catalogue', add: 'add_shapes' } as const

/** What the command that adds a shape can set on it, as its help orders them. This folder may not read the commands: a test under cli holds the list to the command's own options. */
export const SET_ON_A_SHAPE = ['kind', 'label', 'layer', 'at', 'zone', 'size', 'fill', 'id', 'in'] as const

/** A shape that starts work wherever it stands, and its pack: what a page names where no shape of its own pack starts work. A test holds both to the packs' files. */
export const STARTS_WORK = { shape: { id: 'trigger', name: 'Trigger' }, pack: { id: 'triggers', name: 'Triggers' } } as const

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

/** The folder of a set's own pictures, from the set's folder. */
const PICTURES = 'iconSet/'

/** What an icon set is and does, with what a reader does once a diagram's set has changed. */
const aSet = (check: string): string =>
  `An icon set changes how the shapes of a diagram look. A diagram has one set at a time. Switching it redraws every shape and keeps every name, line and place. A shape's size can change with its picture: ${check} afterwards.`

/** How every set draws the shapes that no set has a picture of. */
const IN_EVERY_SET = `No set has a picture of a zone: a zone looks the same in every set. A shape that its pack's page calls a plain outline is drawn as that outline, with its name, and one that the page calls ${OWN_PICTURE} as that picture. A shape that stands for an AWS service, or for a part of one, is drawn with AWS's own icon of that service`

/** The files of a set's folder that are never shown, one for each shape that is drawn with AWS's icon: nothing where the folder holds none. */
const neverShown = (files: number): string => (files === 0 ? '' : `: the ${counted(files, 'file')} that \`${PICTURES}\` holds for such shapes ${files === 1 ? 'is' : 'are'} never shown`)

/** How tall a picture stands on a set's page, in pixels. */
const PICTURE_HEIGHT = 48

/** A picture of a set's page: the set's own file of a shape, with the shape's name for who cannot see it and for a pointer that rests on it. */
const picture = ({ id, name }: SetFacts['shown'][number]): string => `<img src="${PICTURES}${id}.svg" alt="${name}" title="${name}" height="${PICTURE_HEIGHT}">`

/** The most shapes that may differ from what is said once of all the others: the sentence names each. */
const MOST_APART = 2

/** How many shapes share what is said once of them for each one that differs, and at the least. */
const SHARING_FOR_ONE_APART = 3

/** What a line is never broken inside: a span of code, a link, a picture, or a run of other characters. */
const UNBROKEN = /(?:`[^`]*`|\[[^\]]*\]\([^)]*\)|<[^>]*>|\S)+/g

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

/** What the option of a category lists: more than the pack's own shapes. */
const WHOLE_CATEGORY = '`--group` lists a whole category, from every pack.'

/** One thing that goes with an agent, with the id it is added as: "Memory (`long-term-memory`)", and "a trigger (`trigger`)" for one of several. */
const withItsId = (fact: GoesWithFact): string => `${fact.oneOfSeveral ? `a ${fact.says.toLowerCase()}` : fact.says} (\`${fact.concept}\`)`

const linkTo = ({ id, name }: Pick<PackFacts, 'id' | 'name'>, from: string): string => `[${name}](${from}${id}/README.md)`

/** A page's last line, which GitHub does not show: where its words live and the command that writes it. */
const madeOf = (files: string): string => `<!-- Made from ${files}: change those, then \`${WRITES_THE_PAGES}\` writes this page. -->`
const madeFrom = (whose: string, files: string): string => madeOf(`this ${whose}'s files (${TECH.packFile.written}, ${files})`)

/** The items of a list, each behind its dash. */
const items = (list: readonly string[]): string[] => list.flatMap((item) => wrapped(item, '- ', '  '))

/** The parts of a page, a blank line between two: a part with no line is left out. */
const asPage = (parts: readonly string[][]): string => `${parts.filter((lines) => lines.length > 0).map((lines) => lines.join('\n')).join('\n\n')}\n`

/** What a page calls the outlines whose words are the shape, a text and a note: such a shape bears no name beside an outline. */
const ALL_WORDS: ReadonlySet<string> = new Set(Object.values(KINDS).filter(wordsAreAll).map((kind) => kind.name.toLowerCase()))

/** How the icon sets draw the pack's shapes, where no set has a picture of any: each says `plain`, is drawn by its pack or is a zone. Nothing for any other pack. */
function drawnAlike(shapes: readonly ShapeFacts[]): string[] {
  const zones = shapes.filter((shape) => shape.zone).length
  const own = shapes.filter((shape) => !shape.zone && shape.outline === OWN_PICTURE).length
  const plain = shapes.filter((shape) => !shape.zone && shape.plain && shape.outline !== OWN_PICTURE).length
  if (plain + own === 0 || plain + own + zones < shapes.length) return []
  // One plain shape alone is no count of outlines: a pack of one line of words says what a reader sees.
  if (plain === 1 && shapes.length === 1) return [`In every ${ICON_SET} this shape looks the same: no set draws a picture of it.`]
  // Plain shapes that are all words have no outline with a name on it either.
  if (plain === shapes.length && shapes.every((shape) => ALL_WORDS.has(shape.outline))) return [`In every ${ICON_SET} these ${plain} look the same: no set draws a picture of them.`]
  const said = [
    ...(plain > 0 ? [`${plain} are plain outlines with their names`] : []),
    ...(own > 0 ? [own === 1 ? "1 is the pack's own picture" : `${own} are the pack's own pictures`] : []),
    ...(zones > 0 ? [`no set has a picture of ${zones === 1 ? 'the zone' : `the ${zones} zones`}`] : []),
  ]
  if (said.length === 1) return [`In every ${ICON_SET} these ${said[0]}.`]
  return [`These ${shapes.length} look the same in every ${ICON_SET}: ${said.slice(0, -1).join(', ')}, and ${said.at(-1)}.`]
}

/**
 * What usually stands beside a shape of the pack, each with the id it is added as: a sentence for each kind of
 * shape that something goes with, all on one line. Nothing for a pack where the app offers nothing beside a shape.
 */
function besideAShape(pack: PackFacts): string[] {
  const hosts = [...new Set(pack.goesWith.map((fact) => fact.host))]
  const sentences = hosts.map((host) => `${host} here usually goes with: ${pack.goesWith.filter((fact) => fact.host === host).map(withItsId).join(', ')}.`)
  return sentences.length > 0 ? [sentences.join(' ')] : []
}

/** The item of a pack's page that names the command which prints the page. */
const printsThisPage = (folder: string): string => `From a terminal: \`${NAME.command} catalogue --pack ${folder}\` prints this page.`

/**
 * How a diagram is run, on a page that says anything of a run. Where a shape of the pack takes part and none
 * starts work, the item goes on to say what to add so that work starts.
 */
function howToRun(pack: PackFacts): string[] {
  if (!pack.shapes.some((shape) => OF_A_RUN.some((factOf) => factOf(shape) !== undefined))) return []
  const needsAStart = pack.shapes.some((shape) => !shape.takesNoPart) && !pack.shapes.some((shape) => shape.starts)
  const toStart = `No shape of this pack starts work: add one that does, such as ${STARTS_WORK.shape.name} (\`${STARTS_WORK.shape.id}\`) of the pack ${linkTo(STARTS_WORK.pack, '../')}, and connect it to the shape that works first.`
  return [`To run a diagram, which sends simulated work through its shapes: \`${NAME.command} run <diagram>\` ([Factories and scenarios](${DOCS}cli.md#factories-and-scenarios)).${needsAStart ? ` ${toStart}` : ''}`]
}

/** The item that says how a shape is added by its id, with the id of one shape. */
const addsById = (id: string): string => `To add a shape by its id: \`${NAME.command} add-shape <diagram> --concept ${id}\`. \`<diagram>\` is a diagram's id or name, or a file; \`${NAME.command} new <name>\` makes one.`

/** The item of the packs that a drawing can be turned into: the operation that does it. */
function turnsADrawing(pack: PackFacts): string[] {
  const to = NOTATIONS.find((notation) => pack.shapes.some((shape) => shape.id === NOTATION_SHAPES.app[notation]) && notation === pack.id)
  return to === undefined ? [] : [`To turn a drawing that exists into these shapes: \`{ "op": "setNotation", "to": "${to}" }\`; \`"to": "none"\` turns it back ([setNotation](${DOCS}api.md#setnotation)).`]
}

function bullets(pack: PackFacts): string[] {
  const first = pack.shapes[0].id
  return [
    `Pack \`${pack.id}\`: ${counted(pack.shapes.length, 'shape')}, ${categories(pack)}. ${WHOLE_CATEGORY}`,
    `In the ${SIMPLE_UI}: the button "${SHAPE}", under ${pack.name}.`,
    `In the ${FULL_UI}: the ${PAGE_SAYS.library}, under ${pack.name}.`,
    printsThisPage(pack.id),
    addsById(first),
    `As an [operation](${DOCS}api.md#operations) from a terminal: \`echo '[{"op":"addShape","concept":"${first}"}]' | ${NAME.command} apply <diagram> -\`.`,
    ...turnsADrawing(pack),
    `With the MCP server: \`${PAGE_TOOLS.catalogue}\` with \`"pack": "${pack.id}"\` answers this pack and \`${PAGE_TOOLS.add}\` adds its shapes ([mcp.md](${DOCS}mcp.md)).`,
    `What can be set on one: ${SET_ON_A_SHAPE.map((option) => `\`--${option}\``).join(', ')} (\`${NAME.command} add-shape --help\` says each).`,
    `To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](${DOCS}cli.md#drawing) for the command line, [connect](${DOCS}api.md#connect) and [addShape](${DOCS}api.md#addshape) for an operation.`,
    ...howToRun(pack),
    ...besideAShape(pack),
    ...(pack.alike.length > 0 ? [`Packs with shapes of the same ${pack.groups.length === 1 ? 'category' : 'categories'}: ${pack.alike.map((other) => linkTo(other, '../')).join(', ')}.`] : []),
    ...drawnAlike(pack.shapes),
    `A pack of your own: [Packs](${DOCS}api.md#packs).`,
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

/** That a new shape takes no part when a diagram runs: said of a shape that is no zone, since nobody expects a zone to work. */
const takesNoPart: FactOf = (shape) => (shape.takesNoPart && !shape.zone ? whenRun('takes no part') : undefined)

/** A zone that takes no part goes with the shapes that take none: its own line does not say so, and a sentence over the shapes does not name it apart. */
const goesUnsaid = (factOf: FactOf, shape: ShapeFacts): boolean => factOf === takesNoPart && shape.zone && shape.takesNoPart

/** Everything a shape's line says of a run, in its order. A page that says one of them says how a diagram is run. */
const OF_A_RUN: readonly FactOf[] = [...IN_A_RUN, takesNoPart]

/** What the shapes of a pack may share, in the order a shape's line says them: the outline, the category in a pack of several, what it does in a run. */
const shared = (severalCategories: boolean): FactOf[] => [outlineOf, ...(severalCategories ? [categoryOf] : []), ...OF_A_RUN]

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
    const apart = shapes.filter((shape, nth) => facts[nth]?.own !== most.own && !goesUnsaid(factOf, shape))
    if (apart.length > MOST_APART || sharing(most) < SHARING_FOR_ONE_APART * Math.max(apart.length, 1)) return []
    const but = apart.length === 0 ? '' : ` but ${inWords(apart.map((shape) => shape.name), 'and')}`
    return [{ sentence: `Every shape here${but} ${most.ofEvery}.`, inPlaceOf: most.own }]
  })
}

/** A shape's line and the items under it: what it is; for a named product what the product is and the address of its maker's page; then what a new one is, without what is said once over the shapes. */
function shapeLines(shape: ShapeFacts, severalCategories: boolean, once: readonly SaidOnce[]): string[] {
  const own = (factOf: FactOf): string[] => {
    const says = factOf(shape)?.own
    return says === undefined || once.some((said) => said.inPlaceOf === says) ? [] : [says]
  }
  const more = [
    ...own(outlineOf),
    ...(severalCategories ? own(categoryOf) : []),
    ...(shape.label === undefined ? [] : [`Label: ${shape.label}.`]),
    ...OF_A_RUN.flatMap(own),
    ...(shape.words.length > 0 ? [`Also found by: ${shape.words.join(' ')}.`] : []),
  ]
  // The address ends its item, so that no full stop and no next word stands against it.
  const product = shape.product === undefined ? '' : `${shape.product.is} ${MAKERS_PAGE}: ${shape.product.page}`
  return [...wrapped(`**${shape.name}** (\`${shape.id}\`): ${asSentence(shape.hint)}`, '- ', '  '), ...wrapped(product, '  - ', '    '), ...wrapped(more.join(' '), '  - ', '    ')]
}

/** How a page begins: the name, then the sentence. */
const opening = ({ name, about }: Pick<PackFacts, 'name' | 'about'>): string[][] => [[`# ${name}`], wrapped(about)]

/** What a pack is, when it is used and how its shapes go together: the last two where its small file says them. */
const aboutPack = (pack: Pick<PackFacts, 'name' | 'about' | 'use' | 'together'>): string[][] => [
  ...opening(pack),
  wrapped(pack.use === undefined ? '' : `**When to use it.** ${pack.use}`),
  wrapped(pack.together === undefined ? '' : `**How the shapes go together.** ${pack.together}`),
]

/** The shapes of a pack under their heading: what is said once over them, then each shape. */
function shapesOf(pack: PackFacts): string[][] {
  const severalCategories = pack.groups.length > 1
  const once = saidOnce(pack.shapes, severalCategories)
  return [['## Shapes'], wrapped(once.map((said) => said.sentence).join(' ')), pack.shapes.flatMap((shape) => shapeLines(shape, severalCategories, once))]
}

/** The page of one pack of shapes. It ends with the pack's notice, where its small file says one. */
export function packPage(pack: PackFacts): string {
  return asPage([...aboutPack(pack), items(bullets(pack)), ...shapesOf(pack), wrapped(pack.notice ?? ''), [madeFrom('pack', 'shapes/')]])
}

/** What a pack of rows holds and where: its rows counted, the table, and how a shape of it is added by its id. */
function rowsItems(pack: RowsPackFacts): string[] {
  return [
    `Pack \`${pack.id}\`: ${counted(pack.services, 'service')} and ${counted(pack.parts, 'part')} of services, in ${pack.categories} categories.`,
    `Each service and each part is one row of \`${pack.table}\` in this folder, and a new one is a new row there. The id of a row is never changed.`,
    ...(pack.first === '' ? [] : [addsById(pack.first)]),
  ]
}

/** The page of one pack that holds its shapes as rows of a table. It ends with the pack's notice, where its small file says one. */
export function rowsPackPage(pack: RowsPackFacts): string {
  return asPage([...aboutPack(pack), items(rowsItems(pack)), wrapped(pack.notice ?? ''), [madeOf(`${TECH.packFile.written} and ${pack.table}`)]])
}

/** A set's id, and the set that a new diagram starts with. */
const idOf = (set: SetFacts): string => `Its id is \`${set.id}\`. ${set.usual === undefined ? 'A new diagram starts with this set.' : `A new diagram starts with another set, ${linkTo(set.usual, '../')}.`}`

const toSwitch = (how: string): string => `To switch a diagram to it: ${how}.`

/** The heading over what a set draws. */
const DRAWS = '## What it draws'

const ownPictures = (set: SetFacts): string => `It has a picture of its own for ${counted(set.pictures, 'shape')}`

/** The shapes that the set draws as a tile made from the shape's file: nothing where there is none. */
function madeTiles(set: SetFacts): string[] {
  return set.made === 0 ? [] : [`It draws ${counted(set.made, 'shape')} as a tile in the shape's own colour with its sign: each has a sign of its own and no picture in this set.`]
}

/** The shapes that wear the set's picture of another shape, by pack: nothing where none does. */
function worn(set: SetFacts): string[] {
  const wearing = set.wearing.map(({ pack, shapes }) => `${shapes} of ${pack}`).join(', ')
  return wearing === '' ? [] : [`Every other shape is drawn with the set's picture of the shape most like it. By pack: ${wearing}.`]
}

const onItsPack = (listed: string): string => `What a shape means is on the page of its pack: ${listed}.`

/** The page of one icon set. */
export function setPage(set: SetFacts): string {
  return asPage([
    ...opening(set),
    wrapped(set.shown.map(picture).join(' ')),
    wrapped(aSet(`run \`${NAME.command} check <diagram>\``)),
    items([
      ...(set.grammar ? [`How to read its pictures: [${GRAMMAR}](${GRAMMAR}).`] : []),
      idOf(set),
      `In the app: "${MORE}", then "${MORE_ICON_SET}" in the ${SIMPLE_UI}; the ${PAGE_SAYS.library}, "${PAGE_SAYS.iconSet}" in the ${FULL_UI}.`,
      `From a terminal: \`${NAME.command} catalogue --theme ${set.id}\` lists every shape at the size this set draws it.`,
      toSwitch(`\`echo '[{"op":"setSettings","shapeTheme":"${set.id}"}]' | ${NAME.command} apply <diagram> -\` ([setSettings](${DOCS}api.md#setsettings))`),
    ]),
    [DRAWS],
    items([`${ownPictures(set)}, one file a shape: \`${PICTURES}<shape id>.svg\`.`, `${IN_EVERY_SET}${neverShown(set.notShown)}.`, ...madeTiles(set), ...worn(set)]),
    wrapped(onItsPack(THE_PACKS)),
    [madeFrom('set', PICTURES)],
  ])
}

/** A link of a made page: its words, and where it leads from the page's folder. */
const LINK = /\[([^\]]*)\]\(([^)]*)\)/g

/** Where a path of the page of builtin/<folder>/ leads, from the repository's root. */
const fromRoot = (folder: string, to: string): string =>
  to.split('/').reduce<string[]>((path, part) => (part === '..' ? path.slice(0, -1) : [...path, part]), ['builtin', folder]).join('/')

/**
 * The parts of a made page as plain text: each paragraph and each item on one line, without the marks of a
 * heading and of bold, without the pictures and without the line that GitHub does not show. A link to the page
 * of another pack is that pack's name and its folder, and any other link is its words and, in square brackets,
 * the file it leads to from the repository's root.
 */
function plain(page: string, folder: string): string[] {
  const said = (words: string, to: string): string => {
    const file = fromRoot(folder, to)
    const pack = file.match(/^builtin\/([^/]+)\/README\.md$/)?.[1]
    return pack !== undefined ? `${words} (\`${pack}\`)` : words === to ? file : `${words} [${file}]`
  }
  const onOneLine = (part: string): string => part.replace(/\n *(?! |- )/g, ' ').replace(/^#+ /, '').replaceAll('**', '')
  return page
    .trimEnd()
    .split('\n\n')
    .filter((part) => !part.startsWith('<'))
    .map((part) => onOneLine(part).replace(LINK, (_, words: string, to: string) => said(words, to)))
}

/** The command's own word where a made page writes a command: at the beginning of a span of code, and behind a pipe in one. */
const COMMAND = new RegExp(`(?<=\`|\\| )${NAME.command}(?= )`, 'g')

/** Whose folder the files are in that a printed page names. */
const WHOSE_FILES = `Files in square brackets, and paths that begin builtin/, are in the ${NAME.display} folder, which is not always the folder you are in.`

/**
 * A made page as a terminal prints it: its plain text, with the list of the packs as the command that prints
 * it, each command as `typed` writes it in the folder the person stands in, the folder of a set's pictures from
 * the repository's root, and without the item that names the command which printed the page. Its last line
 * says whose folder the files are in that it names.
 */
export function asText(page: string, folder: string, typed: string): string {
  const printed = (part: string): string =>
    part
      .split('\n')
      .filter((line) => line !== `- ${printsThisPage(folder)}`)
      .join('\n')
      .replace(COMMAND, () => typed)
      .replaceAll(`\`${PICTURES}`, `\`${fromRoot(folder, PICTURES)}`)
  return [...plain(page.replaceAll(THE_PACKS, `\`${NAME.command} catalogue --packs\``), folder).map(printed), WHOSE_FILES].join('\n\n')
}

/** What a set's answer says in the tools' own words, to a reader who has the tools and neither a terminal nor a file of the repository. */
export interface ToolsSay {
  /** What the reader does once a diagram's set has changed. */
  check: string
  /** How a diagram is switched to the set. */
  switchTo: string
  /** How the list of the packs is asked for. */
  packs: string
}

/**
 * One pack of shapes as the tools answer it, in plain text: what it is, when to use it, how its shapes go
 * together, what usually stands beside an agent of it, that its shapes are plain outlines in every icon set
 * where they are (a set's answer sends a reader to that sentence; here it has no link), `add` (how a shape of
 * it is added with the tools), and each shape. None of the page's other items: they are commands of a terminal
 * and files of the repository.
 */
export function packForTools(pack: PackFacts, add: string): string {
  const alike = drawnAlike(pack.shapes).map((line) => line.replace(ICON_SET, 'icon set'))
  return plain(asPage([...aboutPack(pack), besideAShape(pack), alike, [add], ...shapesOf(pack)]), pack.id).join('\n\n')
}

/**
 * One icon set as the tools answer it, in plain text: what it looks like, what a switch does, its id, how a
 * diagram is switched to it and what it draws. No picture and no file of the set's folder.
 */
export function setForTools(set: SetFacts, say: ToolsSay): string {
  const page = asPage([
    ...opening(set),
    [aSet(say.check)],
    items([idOf(set), toSwitch(say.switchTo)]),
    [DRAWS],
    items([`${ownPictures(set)}.`, `${IN_EVERY_SET}.`, ...worn(set)]),
    [onItsPack(say.packs)],
  ])
  return plain(page, set.id).join('\n\n')
}

/**
 * The packs of shapes, then the icon sets, as the list of builtin/README.md, "The packs": a line a folder, with the
 * link to its page. Under the list stands the notice of each pack that says one.
 */
export function packsList(packs: readonly PackFacts[], sets: readonly SetFacts[]): string {
  const lines = [
    ...packs.map((pack) => `${linkTo(pack, '')} (\`${pack.id}\`, ${counted(pack.shapes.length, 'shape')}): ${pack.about}`),
    ...sets.map((set) => `${linkTo(set, '')} (\`${set.id}\`, icon set): ${set.about}`),
  ]
  const notices = packs.flatMap((pack) => (pack.notice === undefined ? [] : ['', ...wrapped(pack.notice)]))
  return [...lines.flatMap((line) => wrapped(line, '- ', '  ')), ...notices].join('\n')
}
