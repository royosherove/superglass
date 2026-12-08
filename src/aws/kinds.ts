/**
 * From a kind of AWS resource to a concept of the catalogue (docs/live-aws.md, "The rule"): a CloudFormation type,
 * or the service word of an ARN with the beginning of its resource. A table of its own, so that the catalogue's
 * rows (`src/model/aws.ts`) do not move. The first four types are the ones spans themselves name.
 */
const KINDS: ReadonlyArray<readonly [types: readonly string[], service: readonly string[], resource: string, concept: string]> = [
  [['AWS::BedrockAgentCore::Runtime'], ['bedrock-agentcore'], 'runtime/', 'aws-bedrock-agentcore-runtime'],
  [['AWS::BedrockAgentCore::Gateway'], ['bedrock-agentcore'], 'gateway/', 'aws-bedrock-agentcore-gateway'],
  [['AWS::BedrockAgentCore::Memory'], ['bedrock-agentcore'], 'memory/', 'aws-bedrock-agentcore-memory'],
  [['AWS::ApiGateway::RestApi', 'AWS::ApiGateway::Stage', 'AWS::ApiGatewayV2::Api'], ['apigateway', 'execute-api'], '', 'aws-api-gateway'],
  [['AWS::Lambda::Function'], ['lambda'], 'function:', 'aws-lambda'],
  [['AWS::Events::Rule', 'AWS::Events::EventBus'], ['events'], '', 'aws-eventbridge'],
  [['AWS::SQS::Queue'], ['sqs'], '', 'aws-simple-queue-service'],
  [['AWS::StepFunctions::StateMachine'], ['states'], '', 'aws-step-functions'],
  [['AWS::DynamoDB::Table'], ['dynamodb'], 'table/', 'aws-dynamodb'],
  [['AWS::S3::Bucket'], ['s3'], '', 'aws-simple-storage-service'],
]

/** The concept of a kind this table has no row for: a plain service. The catalogue has no lookup from a service's word. */
const ANY_KIND = 'service'

/** The concept a CloudFormation type names: null where no type is said. */
export function conceptOfType(type: string): string | null {
  const said = type.trim().toLowerCase()
  if (said === '') return null
  return KINDS.find(([types]) => types.some((known) => known.toLowerCase() === said))?.[3] ?? ANY_KIND
}

/** The concept an ARN names by its service word and the beginning of its resource: null for a text that is no ARN. */
export function conceptOfArn(arn: string): string | null {
  const [word, , service, , , ...rest] = arn.trim().toLowerCase().split(':')
  if (word !== 'arn' || !service) return null
  const resource = rest.join(':')
  return KINDS.find(([, services, begins]) => services.includes(service) && resource.startsWith(begins))?.[3] ?? ANY_KIND
}
