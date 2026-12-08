import { describe, expect, it } from 'vitest'
import { cfnTypes } from './cfn'
import { cfnTypesByName, cfnTypesByWords, soughtBy, soughtCfnTypes } from './cfnFind'

const types = soughtCfnTypes()
const byName = (typed: string) => cfnTypesByName(types, typed).map(({ type }) => type)
const byWords = (typed: string, fewestLetters = 2) => cfnTypesByWords(types, typed, fewestLetters).map(({ type }) => type)

describe("AWS CloudFormation's resource types by what was typed", () => {
  it('seeks a type by its own name and by its label, in small letters, a space before each word', () => {
    expect(soughtBy('AWS::Lambda::Function', 'Lambda Function')).toEqual({ name: 'aws::lambda::function', words: ' lambda function' })
  })

  it('holds every type of the list once, as AWS lists them, and is made once', () => {
    expect(types.map(({ type }) => type)).toEqual(cfnTypes().map(({ type }) => type))
    expect(types.find(({ type }) => type === 'AWS::Lambda::Function')).toEqual({ type: 'AWS::Lambda::Function', name: 'aws::lambda::function', words: ' lambda function' })
    expect(soughtCfnTypes()).toBe(types)
  })

  it('finds a type by a part of its own name, in the order of the list', () => {
    expect(byName('aws::s3::bucket')).toEqual(['AWS::S3::Bucket', 'AWS::S3::BucketPolicy'])
    const lambda = byName('::lambda::')
    expect(lambda.length).toBeGreaterThan(5)
    expect(lambda.every((type) => type.startsWith('AWS::Lambda::'))).toBe(true)
    expect(byName('aws::s3::bukcet')).toEqual([])
  })

  it('finds a type by its words: each typed word begins a word of its label, in any order', () => {
    expect(byWords('lambda function')[0]).toBe('AWS::Lambda::Function')
    expect(byWords('s3 bucket')).toContain('AWS::S3::Bucket')
    expect(byWords('buck s3')).toEqual(byWords('s3 bucket'))
    expect(byWords('ucket')).toEqual([])
  })

  it("passes over the vendor's words, which alone find none", () => {
    expect(byWords('aws lambda function')).toEqual(byWords('lambda function'))
    expect(byWords('amazon s3 bucket')).toEqual(byWords('s3 bucket'))
    expect(byWords('aws')).toEqual([])
    expect(byWords('amazon aws')).toEqual([])
  })

  it('finds none by fewer letters than its caller asks for', () => {
    expect(byWords('', 2)).toEqual([])
    expect(byWords('s', 2)).toEqual([])
    expect(byWords('s 3', 3)).toEqual([])
    expect(byWords('s3', 3)).toEqual([])
    expect(byWords('s3', 2).length).toBeGreaterThan(0)
  })
})
