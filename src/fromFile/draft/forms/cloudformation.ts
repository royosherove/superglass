import { FACTORY_LIMITS } from '../../../model/validate'
import { JUDGED, MADE_FROM } from '../facts'
import { saidPlain } from './saidPlain'
import type { OtherLines } from './saidPlain'

/** How a resource type ends where the resource only grants or attaches: it is counted on the note, not drawn. */
export const NOT_DRAWN_ENDINGS = ['Policy', 'Permission', 'Attachment', 'Association', 'Ingress', 'Egress'] as const

/** How a resource type begins where the catalogue holds no type of that beginning: it is drawn as a plain shape. */
export const PLAIN_BEGINNINGS = ['AWS::Serverless::', 'Custom::'] as const

const quoted = (words: readonly string[]): string => words.map((word) => `"${word}"`).join(' or ')
const endings = `${NOT_DRAWN_ENDINGS.slice(0, -1).join(', ')} or ${NOT_DRAWN_ENDINGS.at(-1)}`

/**
 * The guide's paragraph for a CloudFormation template, JSON or YAML. A resource's type is a concept of the
 * catalogue by its own name, so a shape made from one is sure and not judged. Two texts go from a template
 * into a drawing: a resource's name, where it is letters and digits alone, and a "Type" as the file writes it
 * (a shape's concept, the end of a plain shape's place, a count in the note).
 */
export const CLOUDFORMATION: readonly string[] = [
  'If it is a CloudFormation template (JSON or YAML: "Resources" at the top, its names each with a "Type" such as "AWS::S3::Bucket"; a SAM template too):',
  '- One layer, "Resources". Open no other file and no address that the template names: a nested stack is one shape.',
  `- One shape for each name under "Resources", labelled with it where it is letters and digits alone (any other name is not drawn and is counted in "Left out"). Its "concept" is its "Type" to the letter, not an id of the list above: a fixed word of the form, so its "${MADE_FROM}" names the resource ("an-example.yml, resource Orders") and does not end "${JUDGED}"; cut a long name in it: a fact holds ${FACTORY_LIMITS.factValue} characters at the most.`,
  `- A "Type" that begins ${quoted(PLAIN_BEGINNINGS)} is not in the app's list: draw a plain shape ("kind": "roundedBox", no concept) and end its "${MADE_FROM}" with the type. If the batch is refused for a "concept", the refusal names the first such type alone: take no id that it offers; your one correction draws that resource and every other whose type you are not sure of so.`,
  `- Not drawn, and counted by type in "Left out" ("3 AWS::IAM::Policy"): a resource whose type ends ${endings}, whatever the type begins with.`,
  '- An "AWS::EC2::VPC" and an "AWS::EC2::Subnet" are zones: give each "kind": "zone" beside its concept and add them first. A shape stands in a zone by "in": the label of the zone. Put a subnet "in" the VPC of its "VpcId", and a resource "in" the subnet that it names where it names exactly one.',
  '- A connector labelled "refers to" from a resource to each other drawn resource that it names by "Ref", "Fn::GetAtt", "DependsOn" or inside "Fn::Sub" (in YAML also !Ref, !GetAtt, !Sub): one for a pair, none for what put a shape "in" a zone, none to a parameter or an "AWS::" word.',
  '- "Parameters", "Mappings", "Conditions" and "Outputs" are not drawn: count them in "Left out" ("4 parameters, 2 outputs"). Copy no word of "Description", "Metadata", a comment or a value into a label, a fact or the note.',
  '- What runs through the resources is not in a template: name in "Could not tell" how much work arrives and what it costs.',
]

/** The lines that a copy of the app without the list of resource types says another way, by how each begins. */
const PLAIN_LINES: OtherLines = [
  [
    '- One shape for each name under "Resources"',
    `- One plain shape ("kind": "roundedBox", no concept) for each name under "Resources", labelled with it where it is letters and digits alone (any other name is not drawn and is counted in "Left out"). Its "${MADE_FROM}" names the resource and ends with the "Type" as the file writes it ("an-example.yml, resource Orders, AWS::S3::Bucket"), without "${JUDGED}"; cut a long name in it: a fact holds ${FACTORY_LIMITS.factValue} characters at the most.`,
  ],
  ['- A "Type" that begins ', undefined],
  [
    '- An "AWS::EC2::VPC" and an "AWS::EC2::Subnet" are zones',
    '- An "AWS::EC2::VPC" and an "AWS::EC2::Subnet" are zones: "kind": "zone", no concept; add them first. A shape stands in a zone by "in": the label of the zone. Put a subnet "in" the VPC of its "VpcId", and a resource "in" the subnet that it names where it names exactly one.',
  ],
]

/** The same paragraph for a copy of the app that holds no resource type: every resource is a plain shape that says its type in its place. */
export const CLOUDFORMATION_PLAIN: readonly string[] = saidPlain(CLOUDFORMATION, PLAIN_LINES)
