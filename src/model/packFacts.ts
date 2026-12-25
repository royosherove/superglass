import { defaultShapeTheme, isOfficialArt, packArtIds, packPictureId, themeArtId } from '../art/registry'
import { SHIPPED_SETS } from '../art/shippedSets'
import { wearsPictureOf } from '../art/wears'
import { ROWS_FILE } from '../packs/serviceRows'
import { AWS_FOLDER, AWS_PART_ROWS, AWS_SERVICE_ROWS } from './awsRowsRead'
import { CONCEPT_GROUPS, CONCEPTS, createDocument, createNode, KINDS, SHIPPED_PACKS, SHIPPED_ROW_PACKS } from './defaults'
import type { ConceptGroup, ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { GOES_WITH, goesWithKind } from './goesWith'
import type { Row } from './goesWith'
import { productFacts } from './productFacts'
import type { ProductFacts } from './productFacts'
import type { ArchDocument } from './types'

/**
 * What the app knows of each pack of shapes that comes with it, as plain fields: the pack's own words, and of
 * each shape what its file says and how a new shape of it runs. And of each icon set: its own words, and how
 * many shapes it draws. The page of a pack's or a set's folder is made of these and of nothing else
 * (src/api/packPage.ts), so a page says what the files say.
 */

/** One shape of a pack. */
export interface ShapeFacts {
  /** Its file's name, which a drawing and an agent name it by. */
  id: string
  name: string
  /** What it is, as its file says it. */
  hint: string
  /** Its outline's name, in small letters; "its own picture" where its pack draws it. */
  outline: string
  /** True for a zone, which holds other shapes. */
  zone: boolean
  /** Its category of the Library. */
  group: ConceptGroup
  /** The name under a new shape; nothing where that is the shape's name. */
  label?: string
  /** True where a new shape of it starts work in a run. */
  starts: boolean
  /** True where a new shape of it takes no part in a run. */
  takesNoPart: boolean
  /** How work ends at a new shape of it, where it ends in two ways or more. */
  outcomes: string[]
  /** The everyday words it is also found by, without the words of its pack's name, of its own name and of its label. */
  words: string[]
  /** True where no icon set draws a picture of it: it keeps its outline. */
  plain: boolean
  /** What the product is and where its maker's page is, where the shape is a named product. */
  product?: ProductFacts
}

/** Something that usually goes with a kind of shape. */
export interface GoesWithFact {
  /** What a page calls the kind of shape it goes with, where its sentence begins: "An agent". */
  host: string
  /** The word the app offers it by. */
  says: string
  /** The id of the shape it is added as; for one of several, of the shape that stands for them all. */
  concept: string
  /** True where it is one of several shapes to choose from. */
  oneOfSeveral: boolean
}

/** One pack of shapes. */
export interface PackFacts {
  /** Its folder's name under builtin/. */
  id: string
  name: string
  /** What it is, in one sentence. */
  about: string
  /** When to use it, where its small file says so. */
  use?: string
  /** How its shapes go together, where its small file says so. */
  together?: string
  /** What it owes the owners of the names it uses, where its small file says so. */
  notice?: string
  /** Its shapes in the catalogue's order. */
  shapes: ShapeFacts[]
  /** The categories its shapes are of, in the Library's order. */
  groups: ConceptGroup[]
  /** What usually goes with a shape of it, in the order the app offers them: with an agent, with an LLM gateway, with a Tool gateway, with an Inbox, and in the pack Open Factory Spec with a worker and with a stage; empty where the app offers nothing beside any of its shapes. */
  goesWith: GoesWithFact[]
  /** The other packs that have shapes of its categories, in the order of their folders' names. */
  alike: { id: string; name: string }[]
}

/** A pack that holds its shapes as rows of one table: its own words, and its rows counted. */
export interface RowsPackFacts extends Pick<PackFacts, 'id' | 'name' | 'about' | 'use' | 'together' | 'notice'> {
  /** The name of the table in the pack's folder. */
  table: string
  /** The rows that are services. */
  services: number
  /** The rows that are parts of services. */
  parts: number
  /** The categories that hold a row. */
  categories: number
  /** The id of the first service. */
  first: string
}

/** One icon set. */
export interface SetFacts {
  /** Its folder's name under builtin/, which a diagram names it by. */
  id: string
  name: string
  /** What its pictures look like, in one sentence. */
  about: string
  /** The set that a new diagram starts with; nothing where that is this set. */
  usual?: { id: string; name: string }
  /** How many shapes it draws with a picture of its own. */
  pictures: number
  /** The shapes whose pictures its page shows: the same in every set. */
  shown: { id: string; name: string }[]
  /** How many files its folder holds for shapes that are drawn with AWS's own icon: no diagram shows them. */
  notShown: number
  /** The shapes that it has no picture of and that wear its picture of the shape most like them, counted by pack: the most first. */
  wearing: { pack: string; shapes: number }[]
  /** How many shapes it has no picture of that have a sign of their own: each is drawn as a tile made from the shape's file. */
  made: number
  /** True where its folder holds GRAMMAR.md: what its outlines, colours and signs mean. */
  grammar: boolean
}

type Shipped = (typeof SHIPPED_PACKS)[number]

/** A name's words in small letters: what is left of it between its blanks and its marks. */
function wordsOf(name: string): string[] {
  return name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '')
}

/** What a page says in place of the outline of a shape that its pack draws itself. */
export const OWN_PICTURE = 'its own picture'

/** What a page says of a shape's outline: the outline's name in small letters, or that its pack draws the shape itself. */
export function outlineWord(shape: Pick<ConceptSpec, 'id' | 'kind'>): string {
  return packPictureId(shape.id) !== null ? OWN_PICTURE : KINDS[shape.kind].name.toLowerCase()
}

function shapeFacts(shape: ConceptSpec, packWords: readonly string[], doc: ArchDocument): ShapeFacts {
  const run = resolveNodeFactory(doc, createNode({ concept: shape.id, layerId: 'layer' }))
  const outcomes = Object.keys(run.outcomes)
  const said = [...packWords, ...wordsOf(shape.name), ...wordsOf(shape.label)]
  const product = productFacts(shape.id)
  return {
    id: shape.id,
    name: shape.name,
    hint: shape.hint,
    outline: outlineWord(shape),
    zone: shape.kind === 'zone',
    group: shape.group,
    ...(shape.label !== shape.name && { label: shape.label }),
    starts: run.role === 'source',
    takesNoPart: run.role === 'none',
    outcomes: outcomes.length > 1 ? outcomes : [],
    words: (shape.words ?? '').split(' ').filter((word) => word !== '' && !said.includes(word.toLowerCase())),
    plain: shape.plain === true,
    ...(product !== undefined && { product }),
  }
}

function goesWithFact(row: Row): GoesWithFact {
  const host = row.host.called
  return 'opens' in row ? { host, says: row.says, concept: row.picture, oneOfSeveral: true } : { host, says: row.says, concept: row.concept, oneOfSeveral: false }
}

function factsOf(pack: Shipped, packs: readonly Shipped[], doc: ArchDocument): PackFacts {
  const groups = CONCEPT_GROUPS.filter((group) => pack.shapes.some((shape) => shape.group === group))
  const ownWords = wordsOf(pack.name)
  const besideAShape = GOES_WITH.filter((row) => row.first && pack.shapes.some((shape) => goesWithKind({ concept: shape.id, kind: shape.kind }).includes(row)))
  return {
    id: pack.id,
    name: pack.name,
    about: pack.about,
    ...(pack.use !== undefined && { use: pack.use }),
    ...(pack.together !== undefined && { together: pack.together }),
    ...(pack.notice !== undefined && { notice: pack.notice }),
    shapes: pack.shapes.map((shape) => shapeFacts(shape, ownWords, doc)),
    groups,
    goesWith: besideAShape.map(goesWithFact),
    alike: packs.filter((other) => other !== pack && other.shapes.some((shape) => groups.includes(shape.group))).map(({ id, name }) => ({ id, name })),
  }
}

const packsOfShapes = (): Shipped[] => SHIPPED_PACKS.filter((pack) => pack.brings.includes('shapes'))

/** Every pack of shapes that comes with the app, in the order of the folders' names. */
export function packFacts(): PackFacts[] {
  const packs = packsOfShapes()
  const doc = createDocument()
  return packs.map((pack) => factsOf(pack, packs, doc))
}

/** Every pack that holds its shapes as rows of one table, with its rows counted as the model reads them: the table of AWS is the one that it reads. */
export function rowsPackFacts(): RowsPackFacts[] {
  const categories = new Set([...AWS_SERVICE_ROWS.map((row) => row[4]), ...AWS_PART_ROWS.map((row) => row[3])])
  return SHIPPED_ROW_PACKS.filter((pack) => pack.id === AWS_FOLDER).map((pack) => ({
    id: pack.id,
    name: pack.name,
    about: pack.about,
    ...(pack.use !== undefined && { use: pack.use }),
    ...(pack.together !== undefined && { together: pack.together }),
    ...(pack.notice !== undefined && { notice: pack.notice }),
    table: ROWS_FILE,
    services: AWS_SERVICE_ROWS.length,
    parts: AWS_PART_ROWS.length,
    categories: categories.size,
    first: AWS_SERVICE_ROWS[0]?.[0] ?? '',
  }))
}

/** The sets whose folder holds GRAMMAR.md beside the set's page: a script writes their pictures by rules, and the rules are said there. */
const WITH_GRAMMAR: ReadonlySet<string> = new Set(['notation', 'schematic', 'slate', 'hand-drawn'])

/** The most pictures that a set's page shows: one row of them. */
const PICTURES_SHOWN = 8

/**
 * The shapes whose pictures a set's page shows: of each category its first shape that every set draws with a
 * picture of its own, in the Library's order, until the row is full. A shape that is added behind the first
 * of its category moves none of them.
 */
export function shapesShown(shapes: readonly ConceptSpec[], everySetDraws: (id: string) => boolean): ConceptSpec[] {
  return CONCEPT_GROUPS.flatMap((group) => shapes.find((shape) => shape.group === group && everySetDraws(shape.id)) ?? []).slice(0, PICTURES_SHOWN)
}

/** Every icon set that comes with the app, in the order the app offers them. */
export function setFacts(): SetFacts[] {
  const drawn = packArtIds()
  const packs = packsOfShapes()
  const usual = SHIPPED_SETS.find((set) => set.id === defaultShapeTheme())
  const shown = shapesShown(CONCEPTS, (id) => SHIPPED_SETS.every((set) => drawn.includes(`${set.id}/${id}`))).map(({ id, name }) => ({ id, name }))
  return SHIPPED_SETS.map((set) => {
    const own = new Set(drawn.filter((id) => id.startsWith(`${set.id}/`)))
    const undrawn = (shape: ConceptSpec): boolean => !own.has(`${set.id}/${shape.id}`) && wearsPictureOf(shape.id) !== undefined
    // A shape that has a sign of its own is drawn as a tile made from its file and wears no picture (`textOf` of ../art/registry.ts).
    return {
      id: set.id,
      name: set.name,
      about: set.description,
      ...(usual !== undefined && usual !== set && { usual: { id: usual.id, name: usual.name } }),
      pictures: own.size,
      shown,
      notShown: CONCEPTS.filter((shape) => isOfficialArt(themeArtId(set.id, shape.id))).length,
      wearing: packs
        .map((pack) => ({ pack: pack.name, shapes: pack.shapes.filter((shape) => undrawn(shape) && shape.glyph === undefined).length }))
        .filter(({ shapes }) => shapes > 0)
        .sort((one, other) => other.shapes - one.shapes),
      made: CONCEPTS.filter((shape) => undrawn(shape) && shape.glyph !== undefined).length,
      grammar: WITH_GRAMMAR.has(set.id),
    }
  })
}
