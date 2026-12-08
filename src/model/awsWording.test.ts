import { describe, expect, it } from 'vitest'
import { AWS_ROWS, awsOwnWords, awsWording } from './aws'
import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, CONCEPTS } from './defaults'

describe('the app’s wording for a name of AWS’s', () => {
  it('says “AWS” where AWS writes “Amazon” before a name, at the head and in the middle', () => {
    expect(awsWording('Amazon Simple Storage Service')).toBe('AWS Simple Storage Service')
    expect(awsWording('Amazon S3')).toBe('AWS S3')
    expect(awsWording('Anthropic Claude in Amazon Bedrock')).toBe('Anthropic Claude in AWS Bedrock')
    expect(awsWording('An AI coding companion in the editor, now part of Amazon Q Developer')).toBe('An AI coding companion in the editor, now part of AWS Q Developer')
  })

  it('leaves a name that begins “AWS” already, and the company its own word', () => {
    expect(awsWording('AWS Lambda')).toBe('AWS Lambda')
    expect(awsWording('Elastic Load Balancing')).toBe('Elastic Load Balancing')
    expect(awsWording('Amazon’s own foundation models, called through Bedrock')).toBe('Amazon’s own foundation models, called through Bedrock')
  })

  it('is what every concept of the three lists is named, labelled and described in', () => {
    for (const concept of [...CONCEPTS, ...AWS_CONCEPTS, ...AWS_RESOURCE_CONCEPTS]) {
      for (const text of [concept.name, concept.label, concept.hint, concept.aws?.short ?? '']) expect(text, concept.id).toBe(awsWording(text))
    }
    expect(AWS_CONCEPTS.filter((concept) => concept.name.startsWith('AWS '))).toHaveLength(317)
  })

  it('leaves the table AWS’s own names, as its icon package writes them', () => {
    expect(AWS_ROWS.filter((row) => row[1].startsWith('Amazon '))).toHaveLength(144)
    expect(AWS_ROWS.filter((row) => row[1].endsWith(' in Amazon Bedrock'))).toHaveLength(8)
  })
})

describe('AWS’s own words for a concept the app words otherwise', () => {
  it('are its name and its label as AWS writes them: what a person who learned them still types', () => {
    expect(awsOwnWords('aws-simple-storage-service')).toEqual({ name: 'Amazon Simple Storage Service', label: 'Amazon S3' })
    expect(awsOwnWords('aws-bedrock-anthropic-claude')).toEqual({ name: 'Anthropic Claude in Amazon Bedrock' })
    expect(awsOwnWords('bedrock')).toEqual({ name: 'Amazon Bedrock' })
  })

  it('are a resource icon’s too: its service before its part, and its label where the part is not the whole name', () => {
    expect(awsOwnWords('aws-res-simple-storage-service-bucket')).toEqual({ name: 'Amazon Simple Storage Service: Bucket' })
    expect(awsOwnWords('aws-res-aurora-instance')).toEqual({ name: 'Amazon Aurora Instance' })
    expect(awsOwnWords('aws-res-msk-amazon-msk-connect')).toEqual({ name: 'Amazon MSK: Amazon MSK Connect', label: 'Amazon MSK Connect' })
  })

  it('are none for a concept whose words are AWS’s, and for one that is not AWS’s', () => {
    expect(awsOwnWords('aws-lambda')).toEqual({})
    expect(awsOwnWords('codepipeline')).toEqual({})
    expect(awsOwnWords('aws-res-lambda-lambda-function')).toEqual({})
    expect(awsOwnWords('queue')).toEqual({})
  })
})
