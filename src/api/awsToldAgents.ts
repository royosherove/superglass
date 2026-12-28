import { awsPackLaysShapes } from '../model/defaults'

/*
 * What an agent is told of the shapes of AWS before it draws: once for the chat of the app and once for an agent that
 * comes by MCP. A copy of the app without the pack of AWS has none of them and refuses their ids, so there an agent is
 * told what to draw in their place.
 */

/** What stands in place of a shape of AWS. */
const IN_THEIR_PLACE = 'the pack of AWS\'s services is not in this copy of the app and a batch that names one of its concepts ("aws-lambda", "AWS::S3::Bucket") is refused: draw each service as the general concept of what it is (function, storage, queue, database) and name the service in its label. AWS Bedrock is the concept bedrock.'

/** The line of the chat's standing instructions. */
export const AWS_IN_THE_CHAT: string = awsPackLaysShapes()
  ? '- When the person draws on AWS or names one of its services, use the AWS concepts (get_catalogue with group "AWS", a category such as "Artificial Intelligence", or search): each is drawn with AWS\'s own icon, the parts of Bedrock and AgentCore (Runtime, Memory, Gateway…) and the models Bedrock serves are concepts of their own, and such a shape takes no fill and no rotation. The parts of a service have icons too: a search finds them ("s3 bucket").'
  : `- When the person draws on AWS or names one of its services: ${IN_THEIR_PLACE}`

/** The sentences of the first step of the instructions of the MCP server. */
export const AWS_BY_MCP: string = awsPackLaysShapes()
  ? 'For a system on AWS: its services are concepts with AWS\'s own icons (group "AWS", a category such as "Artificial Intelligence", or search). The parts of a service (a bucket, a role, a table\'s item) have AWS\'s icons too and stand in no group: a search finds them ("s3 bucket", "iam role").'
  : `For a system on AWS: ${IN_THEIR_PLACE}`
