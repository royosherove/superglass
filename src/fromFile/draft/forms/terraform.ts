import { FACTORY_LIMITS } from '../../../model/validate'
import { COULD_NOT_TELL, LEFT_OUT } from '../../note'
import { JUDGED, MADE_FROM } from '../facts'
import { saidPlain } from './saidPlain'
import type { OtherLines } from './saidPlain'

/** How the name of a Terraform file ends, in any capitals: Terraform's own form, OpenTofu's, and the JSON form of each. */
export const TERRAFORM_ENDINGS = ['.tf', '.tofu', '.tf.json', '.tofu.json'] as const

/** How a resource type ends where the resource only grants or attaches: it is counted on the note, not drawn. */
export const NOT_DRAWN_TYPE_ENDINGS = ['_policy', '_permission', '_attachment', '_association'] as const

/** The most characters of a text that goes from a file into a drawing: an address, a type in a count, the name of a module. */
export const ADDRESS_MOST = 120

const endings = `${NOT_DRAWN_TYPE_ENDINGS.slice(0, -1).join(', ')} or ${NOT_DRAWN_TYPE_ENDINGS.at(-1)}`
/** The two lists of the note by their names, without the colon that the note writes after them. */
const [leftOut, couldNotTell] = [LEFT_OUT, COULD_NOT_TELL].map((words) => words.replace(': ', ''))

/**
 * The guide's paragraph for a Terraform file. A resource is a shape labelled with its address. The catalogue
 * holds no Terraform type, so the concept of an AWS resource is the CloudFormation type that the agent is
 * sure of and is said as judged; any other resource is a plain shape. Three texts go from a file into a
 * drawing, each only where it is letters, digits, underscores and hyphens alone and no longer than
 * `ADDRESS_MOST`: the address of a resource, a type in a count and the name of a module.
 */
export const TERRAFORM: readonly string[] = [
  'If it is a Terraform file (blocks that begin resource, then a type such as "aws_s3_bucket" and a name; OpenTofu and its JSON form too):',
  '- One layer, "Resources". Open no other file, no source of a module and no address that the file names.',
  `- One shape for each resource block, labelled with its address: type, dot, name ("aws_s3_bucket.orders"), where both are simple (letters, digits, underscores and hyphens alone) and the address at most ${ADDRESS_MOST} characters; any other is counted in "${leftOut}", not drawn. With count or for_each: one shape.`,
  `- For a type that begins aws_ the "concept" is its CloudFormation type where you are sure of one ("aws_s3_bucket" is "AWS::S3::Bucket"), not an id of the list above: your judgement, so "${MADE_FROM}" names the block ("an-example.tf, resource aws_s3_bucket.orders") and ends "${JUDGED}"; cut a long address in it: a fact holds ${FACTORY_LIMITS.factValue} characters.`,
  '- Where you are not sure, and for another provider: a plain shape ("kind": "roundedBox", no concept). If the batch is refused for a "concept", take no id that it offers: your one correction draws plain each resource whose type you are not sure of.',
  `- Not drawn, counted by type in "${leftOut}" ("3 aws_iam_role_policy_attachment"): a resource whose type ends ${endings}, whatever it begins with. A type that is not simple or over ${ADDRESS_MOST} characters counts as "1 other type".`,
  '- An "aws_vpc" and an "aws_subnet" are zones: give each "kind": "zone" beside its concept and add them first. Put a subnet "in" the VPC of its vpc_id (the zone label), a resource "in" the subnet that it names where it names exactly one.',
  `- A module block is one plain shape labelled module, a dot and its name ("module.network"), where the name is simple and at most ${ADDRESS_MOST} characters; else counted in "${leftOut}".`,
  '- A connector labelled "refers to" from a resource to each other drawn resource or module whose address it names, in depends_on too: one for a pair, none for what put a shape "in" a zone, none to a variable, a local or a data source.',
  `- The blocks data, variable, output, locals, provider and terraform are not drawn: count them in "${leftOut}" ("2 data sources, 4 variables"). Copy no default, description, comment or value of an argument into a label, a fact or the note.`,
  `- What runs through the resources is not in the file: name in "${couldNotTell}" how much work arrives and what it costs.`,
]

/** The lines that a copy of the app without the list of resource types says another way, by how each begins. */
const PLAIN_LINES: OtherLines = [
  [
    '- For a type that begins aws_ the "concept"',
    `- Each is a plain shape ("kind": "roundedBox", no concept). Its "${MADE_FROM}" names the block ("an-example.tf, resource aws_s3_bucket.orders"), without "${JUDGED}"; cut a long address in it: a fact holds ${FACTORY_LIMITS.factValue} characters.`,
  ],
  ['- Where you are not sure, and for another provider', undefined],
  [
    '- An "aws_vpc" and an "aws_subnet" are zones',
    '- An "aws_vpc" and an "aws_subnet" are zones: "kind": "zone", no concept; add them first. Put a subnet "in" the VPC of its vpc_id (the zone label), a resource "in" the subnet that it names where it names exactly one.',
  ],
]

/** The same paragraph for a copy of the app that holds no resource type of AWS: every resource is a plain shape. */
export const TERRAFORM_PLAIN: readonly string[] = saidPlain(TERRAFORM, PLAIN_LINES)
