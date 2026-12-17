import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, CONCEPTS } from '../model/defaults'

/**
 * The clouds whose services a draw.io file draws as icons that the catalogue has shapes of its own for: the sets of
 * icons that a style names such an icon in, the words that the ids of our shapes of that cloud begin with, and the
 * words of the maker, which either name may leave out.
 */
const CLOUDS = [
  { sets: ['mxgraph.aws4.', 'mxgraph.aws3.'], ours: 'aws-', maker: ['amazon', 'aws'] },
  { sets: ['mxgraph.azure.'], ours: 'azure-', maker: ['microsoft', 'azure'] },
  { sets: ['mxgraph.gcp2.'], ours: 'gcp-', maker: ['google', 'gcp'] },
] as const

type Cloud = (typeof CLOUDS)[number]

/** Characters of the name of an icon that are read. */
const MOST = 80

/** A name as its words, whatever their order, their case and the marks between them, without the words of the maker. */
function wordsOf(name: string, { maker }: Cloud): string {
  const words: string[] = name.slice(0, MOST).toLowerCase().match(/[a-z0-9]+/g) ?? []
  return words
    .filter((word) => !(maker as readonly string[]).includes(word))
    .sort()
    .join(' ')
}

/**
 * Every name of our own shapes of a cloud, with the id of the shape: its id, its whole name, its label and what
 * people call it for short. Where two shapes have a name, the first of the catalogue has it: a service before its
 * parts.
 */
function namesOf(cloud: Cloud): Map<string, string> {
  const names = new Map<string, string>()
  for (const concept of [...AWS_CONCEPTS, ...AWS_RESOURCE_CONCEPTS, ...CONCEPTS]) {
    if (!concept.id.startsWith(cloud.ours)) continue
    for (const name of [concept.id.slice(cloud.ours.length), concept.name, concept.label, concept.aws?.short ?? '']) {
      const words = wordsOf(name, cloud)
      if (words && !names.has(words)) names.set(words, concept.id)
    }
  }
  return names
}

/** The names of each cloud, made when the first icon of it is met. */
const names = new Map<Cloud, Map<string, string>>()

/**
 * The id of our own shape of the service that the icon of a draw.io style names (`mxgraph.aws4.lambda`), found by
 * the name of the service alone: the catalogue's own names are the table, and no icon is read. Nothing where the
 * name is of no cloud here, or no shape of ours has it.
 */
export function ourShapeOf(icon: string): string | undefined {
  for (const cloud of CLOUDS) {
    const set = cloud.sets.find((one) => icon.startsWith(one))
    if (!set) continue
    let known = names.get(cloud)
    if (!known) names.set(cloud, (known = namesOf(cloud)))
    return known.get(wordsOf(icon.slice(set.length), cloud))
  }
  return undefined
}
