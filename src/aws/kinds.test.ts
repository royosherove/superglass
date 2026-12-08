import { describe, expect, it } from 'vitest'
import { conceptById } from '../model/defaults'
import { conceptOfArn, conceptOfType } from './kinds'

/** Every type the table has a row for (a row may hold several), with its concept. */
const TYPES = [
  ['AWS::BedrockAgentCore::Runtime', 'aws-bedrock-agentcore-runtime'],
  ['AWS::BedrockAgentCore::Gateway', 'aws-bedrock-agentcore-gateway'],
  ['AWS::BedrockAgentCore::Memory', 'aws-bedrock-agentcore-memory'],
  ['AWS::ApiGateway::RestApi', 'aws-api-gateway'],
  ['AWS::ApiGateway::Stage', 'aws-api-gateway'],
  ['AWS::ApiGatewayV2::Api', 'aws-api-gateway'],
  ['AWS::Lambda::Function', 'aws-lambda'],
  ['AWS::Events::Rule', 'aws-eventbridge'],
  ['AWS::SQS::Queue', 'aws-simple-queue-service'],
  ['AWS::StepFunctions::StateMachine', 'aws-step-functions'],
  ['AWS::DynamoDB::Table', 'aws-dynamodb'],
  ['AWS::S3::Bucket', 'aws-simple-storage-service'],
] as const

describe('from a kind of AWS resource to a concept', () => {
  it('names only concepts the catalogue has', () => {
    for (const type of [...TYPES.map(([type]) => type), 'AWS::Kinesis::Stream']) expect(conceptById(conceptOfType(type) ?? ''), type).toBeDefined()
  })

  it.each(TYPES)('%s is %s', (type, concept) => {
    expect(conceptOfType(type)).toBe(concept)
  })

  it('reads an ARN by its service word and the beginning of its resource', () => {
    expect(conceptOfArn('arn:aws:bedrock-agentcore:eu-west-1:111122223333:gateway/tools-gw')).toBe('aws-bedrock-agentcore-gateway')
    expect(conceptOfArn('arn:aws:lambda:eu-west-1:111122223333:function:orders')).toBe('aws-lambda')
    expect(conceptOfArn('arn:aws:apigateway:eu-west-1::/restapis/a1b2c3d4e5')).toBe('aws-api-gateway')
    expect(conceptOfArn('arn:aws:s3:::orders-bucket')).toBe('aws-simple-storage-service')
  })

  it('falls back to a plain service for a kind with no row, and says nothing where no kind is said', () => {
    expect(conceptOfType('AWS::Kinesis::Stream')).toBe('service')
    expect(conceptOfArn('arn:aws:kinesis:eu-west-1:111122223333:stream/orders')).toBe('service')
    expect(conceptOfType('')).toBeNull()
    expect(conceptOfArn('id:a1b2c3d4e5')).toBeNull()
  })
})
