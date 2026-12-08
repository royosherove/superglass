/**
 * AWS CloudFormation's resource types as the app knows them: which names the list holds, what a type is labelled,
 * which AWS concept of the app it runs as and which picture it wears. `scripts/cfn-types.mjs` writes the two tables
 * from AWS's saved documentation; this is the rule that reads them. It imports nothing of the catalogue
 * (`defaults.ts`), and nothing is made from the tables before the first question.
 */
import { CFN_PICTURES, CFN_SERVICES, CFN_TYPE_CONCEPTS } from './cfnServices'
import { CFN_TYPES } from './cfnTypes'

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

let listed: ReadonlyMap<string, CfnType> | undefined

/** Every type of the list by its name, made at the first question. */
function list(): ReadonlyMap<string, CfnType> {
  if (listed) return listed
  const services = new Map(CFN_SERVICES.map(([namespace, short, concept]) => [namespace, { short, concept }]))
  const typeConcepts = new Map(CFN_TYPE_CONCEPTS)
  const pictures = new Map(CFN_PICTURES)
  const made = new Map<string, CfnType>()
  for (const [namespace, lasts] of CFN_TYPES) {
    const service = services.get(namespace)
    if (!service) throw new Error(`cfnTypes.ts names ${namespace}, which cfnServices.ts has no row for: lay both again with scripts/cfn-types.mjs`)
    const word = namespace.slice(namespace.indexOf(BETWEEN_TYPE_WORDS) + BETWEEN_TYPE_WORDS.length)
    for (const last of lasts.split(' ')) {
      const type = `${namespace}${BETWEEN_TYPE_WORDS}${last}`
      const concept = typeConcepts.get(type) ?? (service.concept === '' ? null : service.concept)
      made.set(type, { type, label: labelOf(service.short, word, last), concept, picture: pictures.get(type) ?? pictures.get(namespace) ?? null })
    }
  }
  listed = made
  return made
}

/**
 * The resource type of that name, written as AWS writes it ("AWS::S3::Bucket"): undefined for a name the list does
 * not hold. The list is not made for a name that cannot be in it.
 */
export function cfnType(name: string): CfnType | undefined {
  return name.includes(BETWEEN_TYPE_WORDS) ? list().get(name) : undefined
}

/** Every resource type of the list, service by service. */
export function cfnTypes(): readonly CfnType[] {
  return [...list().values()]
}
