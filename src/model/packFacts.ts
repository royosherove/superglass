import { CONCEPT_GROUPS, createDocument, createNode, KINDS, SHIPPED_PACKS } from './defaults'
import type { ConceptGroup, ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'
import { GOES_WITH, goesWithKind } from './goesWith'
import type { Row } from './goesWith'
import type { ArchDocument } from './types'

/**
 * What the app knows of each pack of shapes that comes with it, as plain fields: the pack's own words, and of
 * each shape what its file says and how a new shape of it runs. The page of a pack's folder is made of these
 * and of nothing else (src/api/packPage.ts), so a page says what the files say.
 */

/** One shape of a pack. */
export interface ShapeFacts {
  /** Its file's name, which a drawing and an agent name it by. */
  id: string
  name: string
  /** What it is, as its file says it. */
  hint: string
  /** Its outline's name, in small letters. */
  outline: string
  /** True for a zone, which holds other shapes. */
  zone: boolean
  /** Its category of the Library. */
  group: ConceptGroup
  /** The name under a new shape; nothing where that is the shape's name. */
  label?: string
  /** True where a new shape of it starts work in a run. */
  starts: boolean
  /** How work ends at a new shape of it, where it ends in two ways or more. */
  outcomes: string[]
  /** The everyday words it is also found by, without the words of its pack's name, of its own name and of its label. */
  words: string[]
  /** True where no icon set draws a picture of it: it keeps its outline. */
  plain: boolean
}

/** Something that usually goes with an agent. */
export interface GoesWithFact {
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
  /** Its shapes in the catalogue's order. */
  shapes: ShapeFacts[]
  /** The categories its shapes are of, in the Library's order. */
  groups: ConceptGroup[]
  /** What usually goes with an agent of it, in the order the app offers them; empty where none of its shapes runs as an agent. */
  goesWith: GoesWithFact[]
  /** The other packs that have shapes of its categories, in the order of their folders' names. */
  alike: { id: string; name: string }[]
}

type Shipped = (typeof SHIPPED_PACKS)[number]

/** A name's words in small letters: what is left of it between its blanks and its marks. */
function wordsOf(name: string): string[] {
  return name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '')
}

function shapeFacts(shape: ConceptSpec, packWords: readonly string[], doc: ArchDocument): ShapeFacts {
  const run = resolveNodeFactory(doc, createNode({ concept: shape.id, layerId: 'layer' }))
  const outcomes = Object.keys(run.outcomes)
  const said = [...packWords, ...wordsOf(shape.name), ...wordsOf(shape.label)]
  return {
    id: shape.id,
    name: shape.name,
    hint: shape.hint,
    outline: KINDS[shape.kind].name.toLowerCase(),
    zone: shape.kind === 'zone',
    group: shape.group,
    ...(shape.label !== shape.name && { label: shape.label }),
    starts: run.role === 'source',
    outcomes: outcomes.length > 1 ? outcomes : [],
    words: (shape.words ?? '').split(' ').filter((word) => word !== '' && !said.includes(word.toLowerCase())),
    plain: shape.plain === true,
  }
}

function goesWithFact(row: Row): GoesWithFact {
  return 'opens' in row ? { says: row.says, concept: row.picture, oneOfSeveral: true } : { says: row.says, concept: row.concept, oneOfSeveral: false }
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
    shapes: pack.shapes.map((shape) => shapeFacts(shape, ownWords, doc)),
    groups,
    goesWith: besideAShape.map(goesWithFact),
    alike: packs.filter((other) => other !== pack && other.shapes.some((shape) => groups.includes(shape.group))).map(({ id, name }) => ({ id, name })),
  }
}

/** Every pack of shapes that comes with the app, in the order of the folders' names. */
export function packFacts(): PackFacts[] {
  const packs = SHIPPED_PACKS.filter((pack) => pack.brings.includes('shapes'))
  const doc = createDocument()
  return packs.map((pack) => factsOf(pack, packs, doc))
}
