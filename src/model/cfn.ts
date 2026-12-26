/**
 * AWS CloudFormation's resource types as the app knows them: which names the list holds, what a type is labelled,
 * which AWS concept of the app it runs as and which picture it wears. The list is a file of the pack folder of AWS
 * (builtin/aws/resource-types.json), which `scripts/cfn-types.mjs` writes from AWS's saved documentation; this is
 * the rule that reads it. It imports nothing of the catalogue (`defaults.ts`), and the file is not read before the
 * first question. A file that is not there or holds a fault gives no type and one sentence: nothing throws.
 */
import { readResourceTypes } from '../packs/resourceTypes'
import { shippedResourceTypes } from '../packs/shipped'
import { AWS_FOLDER } from './awsRowsRead'

/** What stands between the words of every type's name ("AWS::S3::Bucket") and in no other id of the app: how a type's name is told from every other name. */
export const BETWEEN_TYPE_WORDS = '::'

/** A resource type of the list. */
export interface CfnType {
  /** AWS's own name of it: "AWS::S3::Bucket". */
  readonly type: string
  /** What stands under a new shape of it: its service's short word, then the type's own words: "S3 Bucket". */
  readonly label: string
  /** The AWS concept it runs as, and wears where it has no picture of its own: the one that IS the type where the app has one, else its service's; null where the app has neither. */
  readonly concept: string | null
  /** The resource icon AWS drew for this very resource (an id of awsResources.ts), which its shapes wear: its own, else the one of its whole namespace; null where AWS drew none. */
  readonly picture: string | null
}

/** AWS's words that a capital in their middle would cut in two. */
const UNCUT = ['CloudFormation', 'CloudWatch', 'EventBridge', 'GitHub', 'OAuth2', 'OAuth', 'OpenZFS', 'OTel', 'FSx', 'IPv4']

/** A word of a type's name: one of AWS's uncut words, a run of capitals with its digits ("DB", "EC2"), or a capital with its small letters. */
const WORD = new RegExp(`${UNCUT.join('|')}|[A-Z]+[0-9]*(?![a-z])|[A-Z]?[a-z0-9]+`, 'g')

/** A type's own words as a person reads them, AWS's capitals kept: "DBInstance" is "DB Instance". */
function wordsOf(name: string): string {
  return (name.match(WORD) ?? [name]).join(' ')
}

/** A type's label. A type named after its service does not say the service twice: AWS::EC2::EC2Fleet is "EC2 Fleet". */
function labelOf(short: string, service: string, last: string): string {
  const saysService = last.startsWith(service) && /^[A-Z0-9]/.test(last.slice(service.length))
  return `${short} ${wordsOf(saysService ? last.slice(service.length) : last)}`
}

/** The list as it was read: every type by its name, and why there is none where the file was refused. */
interface Listed {
  readonly types: ReadonlyMap<string, CfnType>
  readonly fault: string | undefined
}

let listed: Listed | undefined

/** The list, read from the pack's file and made at the first question. */
function list(): Listed {
  if (listed) return listed
  const read = readResourceTypes(shippedResourceTypes(AWS_FOLDER))
  const services = new Map(read.services.map(([namespace, short, concept]) => [namespace, { short, concept }]))
  const typeConcepts = new Map(read.typeConcepts)
  const pictures = new Map(read.pictures)
  const made = new Map<string, CfnType>()
  for (const [namespace, lasts] of read.types) {
    // The reader takes the types of no namespace that has no row of the services.
    const service = services.get(namespace) as { short: string; concept: string }
    const word = namespace.slice(namespace.indexOf(BETWEEN_TYPE_WORDS) + BETWEEN_TYPE_WORDS.length)
    for (const last of lasts.split(' ')) {
      const type = `${namespace}${BETWEEN_TYPE_WORDS}${last}`
      const concept = typeConcepts.get(type) ?? (service.concept === '' ? null : service.concept)
      made.set(type, { type, label: labelOf(service.short, word, last), concept, picture: pictures.get(type) ?? pictures.get(namespace) ?? null })
    }
  }
  listed = { types: made, fault: read.fault }
  return listed
}

/**
 * The resource type of that name, written as AWS writes it ("AWS::S3::Bucket"): undefined for a name the list does
 * not hold. The list is not made for a name that cannot be in it.
 */
export function cfnType(name: string): CfnType | undefined {
  return name.includes(BETWEEN_TYPE_WORDS) ? list().types.get(name) : undefined
}

/** Every resource type of the list, service by service. */
export function cfnTypes(): readonly CfnType[] {
  return [...list().types.values()]
}

/** Why the list holds no type, in one sentence; undefined where its file was read whole. Asking reads the file where nothing has read it yet. */
export function cfnTableFault(): string | undefined {
  return list().fault
}
