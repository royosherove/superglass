import { awsPackLaysShapes } from '../model/defaults'
import { OWN_STYLE, STYLE_OF_AWS } from './agentStyle'

/*
 * What an agent is told of the shapes of AWS before it draws: once for the chat of the app and once for an agent that
 * comes by MCP; and what the tools say of the set. A copy of the app without the pack of AWS has none of them and
 * refuses their ids, so there an agent is told what to draw in their place, and no text speaks of the set.
 */

/** What is said of the pack where it is not. */
export const AWS_PACK_AWAY = "the pack of AWS's services is not in this copy of the app"

/** What stands in place of a shape of AWS. */
const IN_THEIR_PLACE = `${AWS_PACK_AWAY} and a batch that names one of its concepts ("aws-lambda", "AWS::S3::Bucket") is refused: draw each service as the general concept of what it is (function, storage, queue, database) and name the service in its label. AWS Bedrock is the concept bedrock.`

/** The line of the chat's standing instructions. */
export const AWS_IN_THE_CHAT: string = awsPackLaysShapes()
  ? '- When the person draws on AWS or names one of its services, use the AWS concepts (get_catalogue with group "AWS", a category such as "Artificial Intelligence", or search): each is drawn with AWS\'s own icon, the parts of Bedrock and AgentCore (Runtime, Memory, Gateway…) and the models Bedrock serves are concepts of their own, and such a shape takes no fill and no rotation. The parts of a service have icons too: a search finds them ("s3 bucket").'
  : `- When the person draws on AWS or names one of its services: ${IN_THEIR_PLACE}`

/** The sentences of the first step of the instructions of the MCP server. */
export const AWS_BY_MCP: string = awsPackLaysShapes()
  ? 'For a system on AWS: its services are concepts with AWS\'s own icons (group "AWS", a category such as "Artificial Intelligence", or search). The parts of a service (a bucket, a role, a table\'s item) have AWS\'s icons too and stand in no group: a search finds them ("s3 bucket", "iam role").'
  : `For a system on AWS: ${IN_THEIR_PLACE}`

/** A part of a text for agents that speaks of AWS's set alone: left out where the pack is not. */
const ofTheSet = (text: string): string => (awsPackLaysShapes() ? text : '')

/** What the tool get_catalogue says of the set, before it speaks of the packs. */
export const AWS_IN_THE_CATALOGUE: string = ofTheSet(
  'AWS\'s services and their parts (AWS Bedrock and the models it serves, AgentCore, Nova, Lambda, S3…) are concepts too, each drawn with AWS\'s own icon; the overview names them in one line and lists none: ask with group "AWS" for their ids by category, with a category for what each is, or with "search". The parts of a service (a bucket, a role, a table\'s item) have AWS\'s icons too and stand in no group: "search" finds them ("s3 bucket"). ',
)

/** What the field "group" of that tool takes beside the sections. */
export const AWS_IN_GROUPS: string = ofTheSet(' Or "AWS": the ids of AWS\'s services, by category. Or one of AWS\'s categories, such as "Artificial Intelligence", "Compute", "Storage" or "Security & Identity": what each of its concepts is.')

/** What the first step of the prompt "draw_architecture" adds to a search. */
export const AWS_IN_THE_FIRST_STEP: string = ofTheSet(', or with group "AWS" or one of its categories where the system runs on AWS')

/** The app's own style guide as this copy of the app tells it. */
export const STYLE_HERE: string = awsPackLaysShapes()
  ? OWN_STYLE
  : OWN_STYLE.split('\n')
      .filter((point) => point !== STYLE_OF_AWS)
      .join('\n')
