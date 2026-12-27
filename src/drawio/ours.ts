import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, conceptById, CONCEPTS, SHIPPED_PACKS } from '../model/defaults'
import type { ConceptSpec } from '../model/defaults'
import { AZURE_FILE_NAMES, GOOGLE_FILE_NAMES } from './fileIconNames'

/**
 * The clouds whose services a draw.io file draws as icons that the catalogue has shapes of its own for: the sets of
 * icons that a style names such an icon in, those of them that write a group before the name (`grouped`), the folders
 * of the libraries whose icons a file draws as pictures, the words that the ids of our shapes of that cloud begin
 * with, the words of the maker, which either name may leave out, and the names that the files write for services
 * whose shape the catalogue names otherwise.
 */
const CLOUDS = [
  { sets: ['mxgraph.aws4.', 'mxgraph.aws3.', 'mxgraph.aws3d.'], grouped: [], folders: [], ours: 'aws-', maker: ['amazon', 'aws'], fileNames: new Map<string, string>() },
  { sets: ['mxgraph.azure.'], grouped: ['mxgraph.mscae.'], folders: ['azure2', 'mscae'], ours: 'azure-', maker: ['microsoft', 'azure'], fileNames: AZURE_FILE_NAMES },
  { sets: ['mxgraph.gcp2.'], grouped: ['mxgraph.gcp.'], folders: ['gcp', 'gcp2'], ours: 'gcp-', maker: ['google', 'gcp'], fileNames: GOOGLE_FILE_NAMES },
] as const satisfies ReadonlyArray<Record<'sets' | 'grouped' | 'folders' | 'maker', readonly string[]> & { ours: string; fileNames: ReadonlyMap<string, string> }>

type Cloud = (typeof CLOUDS)[number]

/** Characters of the name of an icon that are read. */
const MOST = 80

/** The words of a name, in small letters, whatever stands between them. */
const wordsOf = (name: string): string[] => name.toLowerCase().match(/[a-z0-9]+/g) ?? []

/**
 * The keys that a name is found by, whatever its case and the marks between its words, without the words of the
 * maker: its words whatever their order, and its letters run together, which finds a name that a set writes with
 * no mark between its words (`elasticLoadBalancing`). None for a name of no words.
 */
function keysOf(name: string, { maker }: Cloud): string[] {
  const words = wordsOf(name.slice(0, MOST)).filter((word) => !(maker as readonly string[]).includes(word))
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

/** The name of an icon as a file writes it, and the cloud that it is of. */
interface Named {
  cloud: Cloud
  name: string
}

/** The name of an icon that a style names by the word of its set: what follows the set, or the last word where the set writes a group before it. */
function namedInSet(icon: string): Named | undefined {
  for (const cloud of CLOUDS) {
    const set = cloud.sets.find((one) => icon.startsWith(one))
    if (set) return { cloud, name: icon.slice(set.length) }
    if (cloud.grouped.some((one) => icon.startsWith(one))) return { cloud, name: icon.slice(icon.lastIndexOf('.') + 1) }
  }
  return undefined
}

/** The folder of draw.io's own libraries of pictures, with the most characters of a path in it and the most parts after it that are read. */
const LIBRARIES = { folder: 'img/lib/', characters: 200, parts: 6 }

const PICTURE_ENDINGS: readonly string[] = ['.svg', '.png']

/** Marks of a path that no icon of these libraries has. */
const NO_ICON = /[\\%]/

/**
 * The name of an icon that a file draws as a picture out of a library of draw.io
 * (`img/lib/azure2/compute/Function_Apps.svg`): the last part of the path without its ending. The path is read as a
 * name alone: no picture is opened or fetched. Any other path or address names nothing.
 */
function namedByPath(path: string): Named | undefined {
  if (path.length > LIBRARIES.characters || !path.startsWith(LIBRARIES.folder) || NO_ICON.test(path)) return undefined
  const parts = path.slice(LIBRARIES.folder.length).split('/')
  if (parts.length > LIBRARIES.parts || parts.some((part) => part === '' || part === '.' || part === '..')) return undefined
  const cloud = CLOUDS.find(({ folders }) => (folders as readonly string[]).includes(parts[0]))
  const file = parts[parts.length - 1]
  const point = file.lastIndexOf('.')
  if (!cloud || point < 1 || point > MOST || !PICTURE_ENDINGS.includes(file.slice(point))) return undefined
  return { cloud, name: file.slice(0, point) }
}

/** The id of the shape that has a name in the catalogue. */
function inCatalogue({ cloud, name }: Named): string | undefined {
  let known = names.get(cloud)
  if (!known) names.set(cloud, (known = namesOf(cloud)))
  for (const spelling of [name, unnumbered(name)]) {
    for (const key of keysOf(spelling, cloud)) {
      const id = known.ids.get(key)
      if (id && (spelling === name || !known.parts.has(id))) return id
    }
  }
  return undefined
}

/**
 * The id of our own shape that the icon of a draw.io style names (`mxgraph.aws4.lambda`), found by the name alone:
 * the shape of that service, or the general shape where the name is a general one (`mxgraph.aws4.database`). The
 * catalogue's own names and everyday words are the table, and no icon is read. Nothing where the name is of no
 * cloud here, or no shape of ours has it.
 */
export function ourShapeOf(icon: string): string | undefined {
  const named = namedInSet(icon)
  return named && inCatalogue(named)
}

/** The id of the shape that a name of the files is laid to: the whole name, its words in their order. */
const inFiles = ({ cloud, name }: Named): string | undefined => (name.length > MOST ? undefined : cloud.fileNames.get(wordsOf(name).join(' ')))

/**
 * The id of our own shape for an icon as a file writes it: by the word of its set, or by the path of the picture
 * that it is drawn as. The names of the catalogue are asked first, then those of the files. A picture is never a
 * zone, which is the frame of a group.
 */
export function iconShapeOf(icon: { word: string } | { path: string }): string | undefined {
  const named = 'word' in icon ? namedInSet(icon.word) : namedByPath(icon.path)
  const shape = conceptById(named && (inCatalogue(named) ?? inFiles(named)))
  return 'path' in icon && shape?.kind === 'zone' ? undefined : shape?.id
}
