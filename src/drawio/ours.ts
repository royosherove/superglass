import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, CONCEPTS, SHIPPED_PACKS } from '../model/defaults'
import type { ConceptSpec } from '../model/defaults'

/**
 * The clouds whose services a draw.io file draws as icons that the catalogue has shapes of its own for: the sets of
 * icons that a style names such an icon in, the words that the ids of our shapes of that cloud begin with, and the
 * words of the maker, which either name may leave out.
 */
const CLOUDS = [
  { sets: ['mxgraph.aws4.', 'mxgraph.aws3.', 'mxgraph.aws3d.'], ours: 'aws-', maker: ['amazon', 'aws'] },
  { sets: ['mxgraph.azure.'], ours: 'azure-', maker: ['microsoft', 'azure'] },
  { sets: ['mxgraph.gcp2.'], ours: 'gcp-', maker: ['google', 'gcp'] },
] as const

type Cloud = (typeof CLOUDS)[number]

/** Characters of the name of an icon that are read. */
const MOST = 80

/**
 * The keys that a name is found by, whatever its case and the marks between its words, without the words of the
 * maker: its words whatever their order, and its letters run together, which finds a name that a set writes with
 * no mark between its words (`elasticLoadBalancing`). None for a name of no words.
 */
function keysOf(name: string, { maker }: Cloud): string[] {
  const all: string[] = name.slice(0, MOST).toLowerCase().match(/[a-z0-9]+/g) ?? []
  const words = all.filter((word) => !(maker as readonly string[]).includes(word))
  return words.length === 0 ? [] : [[...words].sort().join(' '), words.join('')]
}

/**
 * A name without the figure that ends it, a version or a year (`auto_scaling2`): tried where the name as it is
 * written finds nothing. It finds a service or a general shape, never a part of a service, which a looser name
 * would name too easily.
 */
const unnumbered = (name: string): string => name.slice(0, MOST).replace(/\d+$/, '')

/** The pack of the app whose shapes are the general parts of software: a database, a queue, storage. */
const GENERAL_PACK = 'architecture'

/** The general shapes, in the order of the catalogue. */
function generalShapes(): ConceptSpec[] {
  const ids = new Set(SHIPPED_PACKS.find((pack) => pack.id === GENERAL_PACK)?.shapes.map((shape) => shape.id))
  return CONCEPTS.filter((concept) => ids.has(concept.id))
}

/**
 * Every name that an icon of a cloud is found by, with the id of our shape that has it: of a shape its id, its
 * whole name, its label and what people call it for short.
 *
 * THE RULE OF TIES, by which a name finds the same shape at every load. A service of the cloud has its names
 * first. Then a general shape has its own, so that "database" is the general Database and never the part Database
 * of one service. Then a part of a service. Then the everyday words that the file of a shape says it is also found
 * by (`words`: "mobile" finds Client app), a service's before a general shape's. Among the shapes of one rank the
 * first of the catalogue has a name. The catalogue is the lists that the app comes with, in the order that their
 * files say: a pack that a person copied is in none of them, and changes no name.
 */
function namesOf(cloud: Cloud): Names {
  const names = new Map<string, string>()
  const ofTheCloud = (concepts: readonly ConceptSpec[]): ConceptSpec[] => concepts.filter((concept) => concept.id.startsWith(cloud.ours))
  const services = ofTheCloud([...AWS_CONCEPTS, ...CONCEPTS])
  const general = generalShapes()
  const parts = ofTheCloud(AWS_RESOURCE_CONCEPTS)
  const lay = (rank: readonly ConceptSpec[], namesOfOne: (concept: ConceptSpec) => readonly string[]): void => {
    for (const concept of rank) for (const name of namesOfOne(concept)) for (const key of keysOf(name, cloud)) if (!names.has(key)) names.set(key, concept.id)
  }
  const own = (concept: ConceptSpec): string[] => [concept.id.startsWith(cloud.ours) ? concept.id.slice(cloud.ours.length) : concept.id, concept.name, concept.label, concept.aws?.short ?? '']
  const everyday = (concept: ConceptSpec): string[] => concept.words?.split(' ') ?? []
  for (const rank of [services, general, parts]) lay(rank, own)
  for (const rank of [services, general]) lay(rank, everyday)
  return { ids: names, parts: new Set(parts.map((concept) => concept.id)) }
}

/** The names of a cloud: the id of the shape that each key finds, and which of those ids are parts of a service. */
interface Names {
  ids: Map<string, string>
  parts: Set<string>
}

/** The names of each cloud, made when the first icon of it is met. */
const names = new Map<Cloud, Names>()

/**
 * The id of our own shape that the icon of a draw.io style names (`mxgraph.aws4.lambda`), found by the name alone:
 * the shape of that service, or the general shape where the name is a general one (`mxgraph.aws4.database`). The
 * catalogue's own names and everyday words are the table, and no icon is read. Nothing where the name is of no
 * cloud here, or no shape of ours has it.
 */
export function ourShapeOf(icon: string): string | undefined {
  for (const cloud of CLOUDS) {
    const set = cloud.sets.find((one) => icon.startsWith(one))
    if (!set) continue
    let known = names.get(cloud)
    if (!known) names.set(cloud, (known = namesOf(cloud)))
    const name = icon.slice(set.length)
    for (const spelling of [name, unnumbered(name)]) {
      for (const key of keysOf(spelling, cloud)) {
        const id = known.ids.get(key)
        if (id && (spelling === name || !known.parts.has(id))) return id
      }
    }
    return undefined
  }
  return undefined
}
