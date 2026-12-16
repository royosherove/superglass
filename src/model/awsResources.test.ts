import { describe, expect, it } from 'vitest'
import { AWS_ROWS } from './aws'
import { AWS_RESOURCE_ROWS } from './awsResources'
import { AWS_CATEGORIES, AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, CONCEPTS, conceptById } from './defaults'

describe("AWS's resource icons as concepts", () => {
  it('are 417 concepts beside the services, each with an id of its own that begins "aws-res-"', () => {
    expect(AWS_RESOURCE_CONCEPTS).toHaveLength(417)
    expect(AWS_RESOURCE_ROWS).toHaveLength(417)
    const ids = AWS_RESOURCE_CONCEPTS.map((concept) => concept.id)
    expect(new Set(ids).size).toBe(ids.length)
    const others = new Set([...CONCEPTS, ...AWS_CONCEPTS].map((concept) => concept.id))
    for (const id of ids) {
      expect(id, id).toMatch(/^aws-res-[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(others.has(id), id).toBe(false)
      expect(conceptById(id)?.id, id).toBe(id)
    }
    // The services stay the list they were: what an agent is told of AWS does not name the resource icons yet.
    expect(AWS_CONCEPTS).toHaveLength(AWS_ROWS.length)
  })

  it('are named by the service and the part, labelled by the part, and shelved where AWS shelves them', () => {
    expect(conceptById('aws-res-lambda-lambda-function')).toMatchObject({
      name: 'AWS Lambda: Lambda Function',
      label: 'Lambda Function',
      hint: 'Part of AWS Lambda',
      group: 'Architecture',
      aws: { category: 'Compute', like: 'service', short: 'Lambda Function' },
      style: { fill: '#ed7100' },
    })
    // In the app's wording, as its service is. Whose part it is, as the service is called under a shape: what
    // "s3 bucket" finds the bucket by.
    expect(conceptById('aws-res-simple-storage-service-bucket')).toMatchObject({ name: 'AWS Simple Storage Service: Bucket', hint: 'Part of AWS S3' })
    // An icon AWS names with no service.
    expect(conceptById('aws-res-aurora-instance')).toMatchObject({ name: 'AWS Aurora Instance', label: 'AWS Aurora Instance', hint: '', aws: { category: 'Databases' } })
    // The one name of the package that is spelled as AWS spells the thing itself.
    expect(conceptById('aws-res-elastic-container-service-copiiot-cli')?.name).toBe('AWS Elastic Container Service: Copilot CLI')
    const categories = new Set(AWS_CATEGORIES.map((category) => category.name))
    const names = new Set<string>()
    for (const concept of AWS_RESOURCE_CONCEPTS) {
      expect(categories.has(concept.aws?.category ?? ''), concept.id).toBe(true)
      expect(concept.label, concept.id).toBe(concept.aws?.short)
      expect(concept.name.endsWith(concept.label), concept.id).toBe(true)
      expect(names.has(concept.name), concept.name).toBe(false)
      names.add(concept.name)
    }
  })
})
