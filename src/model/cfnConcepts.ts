/**
 * AWS CloudFormation's resource types as concepts. A type the list holds (`cfn.ts`) is a concept by AWS's own
 * name of it, "AWS::S3::Bucket". It is no row of any list of concepts: it is made when its name is first asked
 * and is the same object from then on. What it is in a factory is the concept it runs as (its service's, or the
 * part of the app that IS the type): shelved, shaped, coloured and run as that one, under names of its own. It
 * wears the picture AWS drew for that very resource where the list names one, else that concept's picture.
 */
import { AWS_CATEGORY_TABLE } from './aws'
import { BETWEEN_TYPE_WORDS, cfnType } from './cfn'
import type { CfnType } from './cfn'
import type { ConceptSpec } from './defaults'

/** A concept of the catalogue or of AWS's set by its id: the catalogue hands itself in, so this file needs nothing of it but a type. */
type ConceptOf = (id: string) => ConceptSpec | undefined

/** The concept of the catalogue a type runs as where the app has no concept for it to wear: a plain service. */
const PLAIN = 'service'

/** Where AWS shelves what it drew no service's icon for. The shelf's colour is AWS's dark one. */
const NO_ICON = 'General Icons'

const made = new Map<string, ConceptSpec>()

/** The concept of the resource type of that name, written as AWS writes it; undefined for a name the list does not hold. */
export function cfnConcept(name: string, conceptOf: ConceptOf): ConceptSpec | undefined {
  // Whatever a file or a request held may be asked here: a value that is no text is no concept, and nothing is thrown.
  if (typeof name !== 'string' || !name.includes(BETWEEN_TYPE_WORDS)) return undefined
  const kept = made.get(name)
  if (kept) return kept
  const type = cfnType(name)
  if (!type) return undefined
  const concept = asConcept(type, conceptOf)
  made.set(name, concept)
  return concept
}

/**
 * A type as a concept. With a concept to run as it is that one in group, shape, colour, size and behaviour, on
 * that one's shelf; with none it is a plain service on the shelf and in the colour of AWS's general icons. It
 * wears its own picture, else that concept's, else none. Its label is its name, and what it is for says AWS's own
 * name of the type.
 */
function asConcept({ type, label, concept, picture }: CfnType, conceptOf: ConceptOf): ConceptSpec {
  // A type runs as a concept of the catalogue. A row that named a type would ask the list in a ring: it runs as none.
  const runsAs = concept === null || concept.includes(BETWEEN_TYPE_WORDS) ? undefined : conceptOf(concept)
  const as = runsAs ?? conceptOf(PLAIN)
  const wears = picture ?? runsAs?.id
  const spec: ConceptSpec = {
    id: type,
    name: label,
    group: as?.group ?? 'Architecture',
    kind: as?.kind ?? 'roundedBox',
    label,
    hint: type,
    aws: {
      // It runs as that concept runs, as `runsLike` of defaults.ts reads that for an id.
      ...(runsAs ? { category: runsAs.aws?.category ?? NO_ICON, like: runsAs.aws?.like ?? runsAs.like ?? runsAs.id } : { category: NO_ICON, like: PLAIN }),
      short: label,
      ...(wears === undefined ? {} : { wears }),
    },
  }
  const dark = AWS_CATEGORY_TABLE.find(([category]) => category === NO_ICON)?.[1]
  const style = runsAs ? runsAs.style : dark && { fill: dark }
  if (style) spec.style = style
  if (as?.size) spec.size = as.size
  if (as?.sim) spec.sim = as.sim
  return spec
}
