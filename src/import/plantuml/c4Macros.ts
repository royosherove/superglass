/**
 * The macros of the C4 model that a reader reads, by their public names, each with what it makes: a shape or a
 * zone of the pack of the C4 model, a relation, the end of a zone, a row of properties, the way the drawing runs, a
 * look, or nothing. The table holds the names alone: no file, no line and no picture of a library, and a reader needs none.
 */

/** What an argument of a line says, by its place from the left. `step`: the number of a step, which is not carried. */
export type C4Place = 'alias' | 'label' | 'technology' | 'description' | 'type' | 'from' | 'to' | 'step'

type Places = readonly C4Place[]

/**
 * `concept`: the shape of the pack, by its id. `kind`: the word in square brackets under the name. `head`: the end
 * that the arrow points at. `end`: the line ends the zone that was last written with no brace. `property`: the
 * line is a row of the next shape, zone or relation. `look`: the line sets a tag or a style, which says how shapes,
 * relations or boundaries look and which a drawing does not carry: it counts as such a line.
 */
export type C4Macro =
  | { makes: 'shape' | 'zone'; concept: string; kind?: string; places: Places }
  | { makes: 'relation'; head: 'second' | 'first' | 'both'; places: Places }
  | { makes: 'end' }
  | { makes: 'property' }
  | { makes: 'direction'; runs: 'right' | 'down' }
  | { makes: 'look' }
  | { makes: 'nothing' }

/** A macro that draws: its line says arguments by their places. */
export type C4Drawing = Extract<C4Macro, { places: Places }>

/** What the arguments of a line say, by their places. */
export type C4Said = Partial<Record<C4Place, string>>

const OF_A_SYSTEM: Places = ['alias', 'label', 'description']
const OF_A_CONTAINER: Places = ['alias', 'label', 'technology', 'description']
const OF_A_NODE: Places = ['alias', 'label', 'type', 'description']
const OF_A_RELATION: Places = ['from', 'to', 'label', 'technology']
const OF_A_STEP: Places = ['step', ...OF_A_RELATION]

const MACROS = new Map<string, C4Macro>()

const lay = (names: readonly string[], macro: C4Macro): void => names.forEach((name) => MACROS.set(name, macro))

/**
 * A shape, alone and with `_Ext`. The external one is the shape of `external` where the pack has one; where it
 * has none it is the same shape and says External before its kind.
 */
function shapes(name: string, concept: string, kind: string, places: Places, external?: string): void {
  lay([name], { makes: 'shape', concept, kind, places })
  lay([`${name}_Ext`], { makes: 'shape', concept: external ?? concept, kind: external === undefined ? `External ${kind.toLowerCase()}` : kind, places })
}

const LEVELS: ReadonlyArray<[name: string, kind: string, places: Places]> = [
  ['System', 'Software system', OF_A_SYSTEM],
  ['Container', 'Container', OF_A_CONTAINER],
  ['Component', 'Component', OF_A_CONTAINER],
]

shapes('Person', 'c4-person', 'Person', OF_A_SYSTEM)
shapes('System', 'c4-software-system', 'Software system', OF_A_SYSTEM, 'c4-external-system')
shapes('Container', 'c4-container', 'Container', OF_A_CONTAINER)
shapes('Component', 'c4-component', 'Component', OF_A_CONTAINER)
for (const [name, kind, places] of LEVELS) {
  shapes(`${name}Db`, 'c4-database', kind, places)
  shapes(`${name}Queue`, 'c4-queue', kind, places)
}

lay(['Boundary'], { makes: 'zone', concept: 'c4-boundary', places: ['alias', 'label', 'type'] })
lay(['Enterprise_Boundary'], { makes: 'zone', concept: 'c4-boundary', kind: 'Enterprise', places: ['alias', 'label'] })
lay(['System_Boundary'], { makes: 'zone', concept: 'c4-boundary', kind: 'Software system', places: ['alias', 'label'] })
lay(['Container_Boundary'], { makes: 'zone', concept: 'c4-boundary', kind: 'Container', places: ['alias', 'label'] })
lay(['Boundary_End'], { makes: 'end' })
lay(['Deployment_Node', 'Deployment_Node_L', 'Deployment_Node_R', 'Node', 'Node_L', 'Node_R'], { makes: 'zone', concept: 'c4-deployment-node', kind: 'Deployment node', places: OF_A_NODE })

/** The endings that say where a relation runs on the page. None is carried: the app lays the drawing out. */
const WAYS = ['', '_U', '_Up', '_D', '_Down', '_L', '_Left', '_R', '_Right', '_Neighbor']
lay(WAYS.map((way) => `Rel${way}`), { makes: 'relation', head: 'second', places: OF_A_RELATION })
lay(WAYS.map((way) => `BiRel${way}`), { makes: 'relation', head: 'both', places: OF_A_RELATION })
lay(WAYS.map((way) => `RelIndex${way}`), { makes: 'relation', head: 'second', places: OF_A_STEP })
lay(['Rel_Back', 'Rel_Back_Neighbor'], { makes: 'relation', head: 'first', places: OF_A_RELATION })
lay(['RelIndex_Back', 'RelIndex_Back_Neighbor'], { makes: 'relation', head: 'first', places: OF_A_STEP })

lay(['AddProperty'], { makes: 'property' })

lay(['LAYOUT_LEFT_RIGHT', 'LAYOUT_LANDSCAPE'], { makes: 'direction', runs: 'right' })
lay(['LAYOUT_TOP_DOWN'], { makes: 'direction', runs: 'down' })

// Where two shapes stand to one another, the legend, the header of the properties and what a whole drawing shows:
// the app lays a drawing out in its own way.
lay(['Lay_U', 'Lay_Up', 'Lay_D', 'Lay_Down', 'Lay_L', 'Lay_Left', 'Lay_R', 'Lay_Right', 'Lay_Distance'], { makes: 'nothing' })
lay(
  [
    'LAYOUT_WITH_LEGEND', 'LAYOUT_AS_SKETCH', 'SET_SKETCH_STYLE', 'SHOW_LEGEND', 'SHOW_FLOATING_LEGEND', 'HIDE_STEREOTYPE', 'SHOW_PERSON_SPRITE',
    'SHOW_PERSON_PORTRAIT', 'SHOW_PERSON_OUTLINE', 'HIDE_PERSON_SPRITE', 'SHOW_ELEMENT_DESCRIPTIONS', 'SHOW_FOOT_BOXES', 'SHOW_INDEX', 'UpdateLegendTitle',
    'SetPropertyHeader', 'WithoutPropertyHeader',
  ],
  { makes: 'nothing' },
)

/** What a tag is added for, and what a style is updated of. */
const TAGGED = ['Element', 'Rel', 'Boundary', 'Person', 'ExternalPerson', 'System', 'ExternalSystem', 'Container', 'ExternalContainer', 'Component', 'ExternalComponent', 'Node']
const STYLED = ['Element', 'Rel', 'Boundary', 'EnterpriseBoundary', 'SystemBoundary', 'ContainerBoundary']
lay([...TAGGED.map((of) => `Add${of}Tag`), ...STYLED.map((of) => `Update${of}Style`)], { makes: 'look' })

/** Every name of the table. */
export const C4_MACRO_NAMES: readonly string[] = [...MACROS.keys()]

/** The macro of a name, told to the letter; nothing for a name that the table does not hold. */
export const c4Macro = (name: string): C4Macro | undefined => MACROS.get(name)

/** The keywords of an argument that say what a place says, with that place. */
const KEYWORDS: ReadonlyMap<string, C4Place> = new Map<string, C4Place>([
  ['label', 'label'],
  ['techn', 'technology'],
  ['descr', 'description'],
  ['type', 'type'],
])

/**
 * What a line says: its arguments by the places of its macro, and a keyword on the place that it names where no
 * argument stands there. `lost`: the line gives more than is carried (a further place, a sprite, tags, a link,
 * any other keyword), and the kind that it counts as, once: a link where it gives one, a look otherwise.
 */
export function c4Said(macro: C4Drawing, placed: readonly string[], named: ReadonlyMap<string, string>): { said: C4Said; lost?: 'links' | 'styles' } {
  const said: C4Said = {}
  let more = false
  for (let at = 0; at < placed.length; at++) {
    if (at < macro.places.length) said[macro.places[at]] = placed[at]
    else if (placed[at] !== '') more = true
  }
  for (const [keyword, value] of named) {
    const place = KEYWORDS.get(keyword)
    if (place !== undefined && macro.places.includes(place) && !said[place]) said[place] = value
    else more = true
  }
  if (!more) return { said }
  return { said, lost: named.has('link') ? 'links' : 'styles' }
}

/** A line under the lines above it, where it says anything. */
const under = (above: string, line: string | undefined): string => (line ? (above ? `${above}\n${line}` : line) : above)

const inBrackets = (words: string | undefined): string | undefined => (words ? `[${words}]` : undefined)

/**
 * The words of a shape or a zone: its name, the alias where it says none; under it its kind in square brackets,
 * with its technology or its type after a colon; under that its description. A zone with no kind of its own says
 * its type alone. The words of a relation: its label and, on a second line, its technology in square brackets.
 */
export function c4Words(macro: C4Drawing, said: C4Said): string {
  if (macro.makes === 'relation') return under(said.label ?? '', inBrackets(said.technology))
  const detail = said.technology || said.type
  return under(under(said.label || said.alias || '', inBrackets(macro.kind && detail ? `${macro.kind}: ${detail}` : macro.kind || detail)), said.description)
}
