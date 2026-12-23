import { describe, expect, it } from 'vitest'
import { AWS_ROWS } from './aws'
import { AWS_RESOURCE_ROWS } from './awsResources'
import { CLASSIC_THEME, shapeThemes } from '../art'
import { AWS_CATEGORIES, AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, CONCEPTS, conceptById, createNode, runsLike } from './defaults'

/** The two parts that have no picture of their own in the app, each with the service whose picture it wears. */
const WEAR_THEIR_SERVICE = [
  ['aws-res-direct-connect-gateway', 'aws-direct-connect'],
  ['aws-res-simple-storage-service-s3-express-one-zone', 'aws-simple-storage-service'],
] as const

describe("AWS's resource icons as concepts", () => {
  it('are 419 concepts beside the services, each with an id of its own that begins "aws-res-"', () => {
    expect(AWS_RESOURCE_CONCEPTS).toHaveLength(419)
    expect(AWS_RESOURCE_ROWS).toHaveLength(419)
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

  it('names a gateway of AWS Direct Connect and S3 Express One Zone as it names every part, each run as a service', () => {
    expect(conceptById('aws-res-direct-connect-gateway')).toMatchObject({
      name: 'AWS Direct Connect: Gateway',
      label: 'Gateway',
      hint: 'Part of AWS Direct Connect',
      group: 'Architecture',
      aws: { category: 'Networking & Content Delivery', like: 'service', short: 'Gateway' },
    })
    expect(conceptById('aws-res-simple-storage-service-s3-express-one-zone')).toMatchObject({
      name: 'AWS Simple Storage Service: S3 Express One Zone',
      label: 'S3 Express One Zone',
      hint: 'Part of AWS S3',
      group: 'Architecture',
      aws: { category: 'Storage', like: 'service', short: 'S3 Express One Zone' },
    })
    for (const [part, service] of WEAR_THEIR_SERVICE) {
      expect(conceptById(part)?.aws?.category, part).toBe(conceptById(service)?.aws?.category)
      expect(runsLike(part), part).toBe(runsLike('aws-res-lambda-lambda-function'))
    }
  })

  it('draws a new shape of either with the picture of its service in an icon set that has pictures, and as the plain shape in one that has none', () => {
    for (const [part, service] of WEAR_THEIR_SERVICE) {
      for (const { id: theme } of shapeThemes()) {
        const [made, worn] = [part, service].map((concept) => createNode({ layerId: 'ground', concept, theme }))
        // The picture is asked by the part's own id: the set answers with what the part carries.
        const drawn = worn.art === undefined ? [conceptById(part)?.kind, undefined] : ['art', `${theme}/${part}`, worn.size]
        expect([made.kind, made.art, made.size].slice(0, drawn.length), `${part} in ${theme}`).toEqual(drawn)
        expect(made.label, part).toBe(conceptById(part)?.label)
      }
      expect(createNode({ layerId: 'ground', concept: part, theme: 'tiles' }), part).toMatchObject({ kind: 'art', art: `tiles/${part}` })
      const plain = createNode({ layerId: 'ground', concept: part, theme: CLASSIC_THEME })
      expect([plain.kind, plain.art], part).toEqual([conceptById(part)?.kind, undefined])
    }
  })
})
