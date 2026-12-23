import { describe, expect, it } from 'vitest'
import { AWS_TODAY } from '../model/aws'
import { AWS_RESOURCE_ROWS } from '../model/awsResources'
import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { catalogue, conceptAbout, findAwsResources, findConcepts, LONGEST_SEARCH, moreAwsResources, searchedSays, TYPES_IN_AN_ANSWER } from './catalogue'
import { Fields } from './fields'
import { readShapeFilter } from './filterRead'
import { applyOps, createFromOps } from './ops'

/**
 * AWS's resource icons (a bucket, a role, a table) for an agent: no list of the catalogue holds them, a search
 * by words finds them, the nearest first and forty at the most, and an operation and a filter take one by its id
 * or by its name. Every text of a row is a cell of the app's own table of them.
 */

const found = (search: string): string[] => findAwsResources(search).resources.map((icon) => icon.id)
const HEAD = 'aws-res-'
const without = (ids: readonly string[]): string[] => ids.map((id) => id.slice(HEAD.length))

describe('a search by words finds AWS\'s resource icons', () => {
  it.each([
    ['s3 bucket', 'simple-storage-service-bucket'],
    ['iam role', 'identity-access-management-role'],
    ['dynamodb table', 'dynamodb-table'],
    ['dynamodb item', 'dynamodb-item'],
    ['lambda function', 'lambda-lambda-function'],
    ['sqs queue', 'simple-queue-service-queue'],
    ['ec2 instance', 'ec2-instance'],
    ['vpc nat gateway', 'vpc-nat-gateway'],
    ['Amazon S3 Bucket', 'simple-storage-service-bucket'],
  ])('"%s" finds its own icon first: an icon is found by its service\'s short word too', (search, icon) => {
    expect(without(found(search))[0]).toBe(icon)
  })

  it('finds those of which every word of the search names a word, and puts the one whose part is named whole first', () => {
    expect(without(found('s3 bucket'))).toEqual(['simple-storage-service-bucket', 'simple-storage-service-bucket-with-objects', 'simple-storage-service-directory-bucket'])
    expect(without(found('bucket'))).toEqual(without(found('s3 bucket')))
    expect(without(found('iam role'))).toEqual(['identity-access-management-role', 'identity-access-management-iam-roles-anywhere'])
    // One word that names nothing of an icon, and the icon is not found.
    expect(found('s3 role')).toEqual([])
    expect(found('bucket of water')).toEqual([])
  })

  it('takes a word of three letters or more where it begins a word, and one of one or two letters only where it is a word', () => {
    expect(without(found('dyn tab'))[0]).toBe('dynamodb-table')
    expect(found('s3').length).toBeGreaterThan(20)
    expect(found('s')).toEqual([])
    expect(found('ec instance')).toEqual([])
  })

  it('passes over the vendor\'s words and the word that begins every icon\'s id: alone they find none', () => {
    for (const search of ['aws', 'amazon', 'res', 'aws res', 'aws-res', 'AWS-RES-']) expect(found(search), search).toEqual([])
    expect(found('aws s3 bucket')).toEqual(found('s3 bucket'))
    // "ress" is asked as "res" too: it begins a word of six icons (rescue, resolver, resource) and is no word of every icon's id.
    expect(findAwsResources('ress')).toMatchObject({ resources: { length: 6 }, more: 0 })
  })

  it('passes over the small words of a person\'s sentence and the possessive\'s mark: alone they find none', () => {
    for (const search of ['an iam role', 'the icons of iam roles']) expect(without(found(search))[0], search).toBe('identity-access-management-role')
    for (const search of ['s3 bucket icon', 'bucket of s3', 'bucket in s3', 'bucket to s3', "AWS's bucket", 'Amazon’s S3 bucket', "the s3's buckets"]) expect(found(search), search).toEqual(found('s3 bucket'))
    for (const search of ['a', 'an', 'the', 'of', 'in', 'to', 'icon', 'icons', 'the icon of a', "aws's icons"]) expect(found(search), search).toEqual([])
  })

  it('asks for a small word that is a word of an icon as for any other: "for", "on" and "with" are not passed over', () => {
    expect(without(found('with'))).toEqual(['ec2-instance-with-cloudwatch', 'simple-storage-service-bucket-with-objects'])
    expect(found('on')).toHaveLength(4)
    expect(without(found('for'))).toContain('glue-aws-glue-for-ray')
    expect(found('bucket for objects')).toEqual([])
  })

  it('finds an icon by the words of its service\'s name where AWS files it under the service\'s label, and by the short word where under its name', () => {
    expect(without(found('virtual private cloud nat gateway'))[0]).toBe('vpc-nat-gateway')
    expect(without(found('s3 bucket'))[0]).toBe('simple-storage-service-bucket')
  })

  it('finds every icon first by its id typed whole, and by its name as a row says it', () => {
    expect(AWS_RESOURCE_CONCEPTS).toHaveLength(419)
    for (const icon of AWS_RESOURCE_CONCEPTS) {
      expect(found(icon.id)[0], icon.id).toBe(icon.id)
      expect(found(icon.name)[0], icon.name).toBe(icon.id)
    }
  })

  it('puts the icon whose name the search is first, without the vendor\'s word too, and one that holds a word before one whose word it only begins', () => {
    expect(without(found('ec2 instances')).slice(0, 2)).toEqual(['ec2-instances', 'ec2-instance'])
    expect(without(found('ec2 instance')).slice(0, 2)).toEqual(['ec2-instance', 'ec2-instances'])
    expect(without(found('lens'))).toEqual(['simple-storage-service-s3-storage-lens', 'textract-analyze-lending'])
    expect(without(found('bus'))).toEqual(['eventbridge-custom-event-bus', 'eventbridge-default-event-bus', 'datazone-business-data-catalog'])
  })

  it('asks a plural as its singular, in "s", in "es" and in "ies", and leaves a word of three letters its "s"', () => {
    const sorted = (ids: readonly string[]): string[] => [...ids].sort()
    for (const [plural, singular] of [
      ['s3 buckets', 's3 bucket'],
      ['ec2 instances', 'ec2 instance'],
      ['iam roles', 'iam role'],
      ['dynamodb items', 'dynamodb item'],
      ['addresses', 'address'],
      ['indexes', 'index'],
      ['policies', 'policy'],
      ['proxies', 'proxy'],
    ]) {
      expect(sorted(found(plural)), plural).toEqual(sorted(found(singular)))
      expect(found(plural).length, plural).toBeGreaterThan(0)
    }
    expect(without(found('sqs queue'))[0]).toBe('simple-queue-service-queue')
    expect(found('ips')).toEqual([])
  })

  it('takes what a plural in "es" or in "ies" is the plural of only as a whole word of an icon, not as the beginning of one', () => {
    expect(without(found('buses'))).toEqual(['eventbridge-custom-event-bus', 'eventbridge-default-event-bus'])
    for (const search of ['advises', 'poses', 'thermoses']) expect(found(search), search).toEqual([])
  })

  it('finds none for a search written as AWS writes a resource type, for an empty one and for one too long to be read', () => {
    for (const search of ['AWS::S3::Bucket', 'AWS::S3', '::Bucket', '', '   ', `bucket ${'x'.repeat(LONGEST_SEARCH)}`]) expect(findAwsResources(search), search).toEqual({ resources: [], more: 0 })
  })

  it('lists forty at the most, and says how many more there are', () => {
    const ofIot = AWS_RESOURCE_ROWS.filter(([, service]) => service === 'AWS IoT').length
    expect(ofIot).toBeGreaterThan(TYPES_IN_AN_ANSWER)
    const iot = findAwsResources('iot')
    expect(iot.resources).toHaveLength(TYPES_IN_AN_ANSWER)
    expect(iot.resources.length + iot.more).toBeGreaterThanOrEqual(ofIot)
    expect(moreAwsResources(12)).toBe("12 more of AWS's resource icons match. Write another word of the one you look for to see it.")
  })

  it('finds the two parts that wear the icon of their service as it finds every part: first by the short word of the service with the part', () => {
    for (const search of ['direct connect gateway', 'gateway of direct connect', 'AWS Direct Connect gateways']) expect(without(found(search))[0], search).toBe('direct-connect-gateway')
    for (const search of ['s3 express one zone', 'express one zone', "Amazon S3's express zone"]) expect(without(found(search))[0], search).toBe('simple-storage-service-s3-express-one-zone')
    const [gateway] = findAwsResources('direct connect gateway').resources
    expect(gateway).toMatchObject({ id: 'aws-res-direct-connect-gateway', name: 'AWS Direct Connect: Gateway', label: 'Gateway', category: 'Networking & Content Delivery', picture: true })
    expect(conceptAbout(gateway)).toBe('AWS Direct Connect: Gateway (AWS resource icon, Networking & Content Delivery)')
    const [storage] = findAwsResources('s3 express one zone').resources
    expect(storage).toMatchObject({ id: 'aws-res-simple-storage-service-s3-express-one-zone', name: 'AWS Simple Storage Service: S3 Express One Zone', label: 'S3 Express One Zone', category: 'Storage', picture: true })
  })
})

describe('what a row of a resource icon says', () => {
  it('its name, that it is a resource icon, and where AWS shelves it', () => {
    const [bucket] = findAwsResources('s3 bucket').resources
    expect(bucket).toMatchObject({ id: 'aws-res-simple-storage-service-bucket', name: 'AWS Simple Storage Service: Bucket', label: 'Bucket', category: 'Storage', picture: true })
    expect(conceptAbout(bucket)).toBe('AWS Simple Storage Service: Bucket (AWS resource icon, Storage)')
  })

  it('is, for each of the 419, cells of the app\'s own table: an id of a plain alphabet and a name of letters, digits, blanks and four marks, each within its bound', () => {
    const rows = new Map(AWS_RESOURCE_ROWS.map((row) => [row[0], row]))
    for (const icon of AWS_RESOURCE_CONCEPTS) {
      const [said] = findAwsResources(icon.id).resources
      const [id, , , category] = rows.get(icon.id) ?? []
      expect(said.id).toBe(id)
      expect(said.id).toMatch(/^aws-res-[a-z0-9-]{1,61}$/)
      expect(said.name).toBe(icon.name)
      expect(said.name).toMatch(/^[A-Za-z0-9 &.:-]{1,66}$/)
      expect(conceptAbout(said)).toBe(`${icon.name} (AWS resource icon, ${category})`)
    }
  })

  it('the heading of a search says that the icons follow the other rows, only where the answer lists one', () => {
    const [bucket] = findAwsResources('s3 bucket').resources
    const [service] = findConcepts('s3')
    expect(searchedSays('s3 bucket', [service, bucket])).toBe('Concepts matching "s3 bucket", best first; then AWS\'s resource icons that match, the nearest first')
    expect(searchedSays('s3', [service])).toBe('Concepts matching "s3", best first')
  })
})

describe('the catalogue is what it was', () => {
  it('holds no resource icon in any list, nor in the search of its concepts', () => {
    const full = catalogue()
    const icons = new Set(AWS_RESOURCE_ROWS.map(([id]) => id))
    expect([...full.concepts, ...full.aws.concepts].filter((concept) => icons.has(concept.id))).toEqual([])
    expect(full.aws.concepts).toHaveLength(AWS_CONCEPTS.length + AWS_TODAY.length)
    for (const search of ['s3 bucket', 'bucket', 'iam role', 'lambda function']) expect(findConcepts(search).filter((concept) => icons.has(concept.id)), search).toEqual([])
  })
})

describe('an operation and a filter take a resource icon', () => {
  const blank = (): ArchDocument => createFromOps('Blank', []).doc

  it('by its id and by its name, as the app words it and as AWS does, in any case', () => {
    const made = applyOps(blank(), [
      { op: 'addShape', id: 'a', concept: 'aws-res-simple-storage-service-bucket' },
      { op: 'addShape', id: 'b', concept: 'AWS Simple Storage Service: Bucket' },
      { op: 'addShape', id: 'c', concept: 'amazon simple storage service: BUCKET' },
      { op: 'addShape', id: 'd', concept: 'AWS Lambda: Lambda Function' },
    ]).doc
    expect(Object.values(made.nodes).map((node) => node.concept)).toEqual(['aws-res-simple-storage-service-bucket', 'aws-res-simple-storage-service-bucket', 'aws-res-simple-storage-service-bucket', 'aws-res-lambda-lambda-function'])
  })

  it('takes a part that wears the icon of its service by its id and by its name, and lays it under the name of the part', () => {
    const made = applyOps(blank(), [
      { op: 'addShape', id: 'p', concept: 'aws-res-direct-connect-gateway' },
      { op: 'addShape', id: 'q', concept: 'aws direct connect: gateway' },
      { op: 'addShape', id: 'r', concept: 'aws-res-simple-storage-service-s3-express-one-zone' },
      { op: 'addShape', id: 's', concept: 'Amazon Simple Storage Service: S3 Express One Zone' },
    ]).doc
    expect(Object.values(made.nodes).map((node) => [node.concept, node.label])).toEqual([
      ['aws-res-direct-connect-gateway', 'Gateway'],
      ['aws-res-direct-connect-gateway', 'Gateway'],
      ['aws-res-simple-storage-service-s3-express-one-zone', 'S3 Express One Zone'],
      ['aws-res-simple-storage-service-s3-express-one-zone', 'S3 Express One Zone'],
    ])
  })

  it('by its name with the colon left out, set tight or set apart: each of the 419, but the one that is then a service\'s own name', () => {
    const written = AWS_RESOURCE_CONCEPTS.flatMap((icon) => [icon.name.replace(': ', ' '), icon.name.replace(': ', ':'), icon.name.replace(': ', ' : ')])
    const made = applyOps(blank(), written.map((concept, index) => ({ op: 'addShape', id: `s${index}`, concept }))).doc
    const meant = Object.values(made.nodes).map((node) => node.concept)
    expect(meant).toHaveLength(3 * 419)
    // A service comes before an icon: "AWS EC2 Auto Scaling" is the service, as it was, and "AWS EC2: Auto Scaling" the icon.
    expect(written.flatMap((name, at) => (meant[at] === AWS_RESOURCE_CONCEPTS[Math.floor(at / 3)].id ? [] : [[name, meant[at]]]))).toEqual([['AWS EC2 Auto Scaling', 'aws-ec2-auto-scaling']])
  })

  it('a text written as AWS writes a resource type means no icon, though its words are an icon\'s name: the nearest type is named', () => {
    expect(() => applyOps(blank(), [{ op: 'addShape', id: 'a', concept: 'AWS::EC2::Instances' }])).toThrow(/"concept" "AWS::EC2::Instances" is not in the catalogue\. Did you mean "AWS::EC2::Instance" or "AWS::/)
  })

  it('a refusal names the icon whose name the written words say, before the service', () => {
    for (const concept of ['DynamoDB Table', 'aws-dynamodb-table', 'aws_dynamodb_table']) {
      expect(() => applyOps(blank(), [{ op: 'addShape', id: 'a', concept }]), concept).toThrow(/Did you mean "aws-res-dynamodb-table"(?: or "table")? or "aws-dynamodb"(?: or "table")?\?/)
    }
    // Where a service is called exactly so, the service comes first, as where a name is found.
    expect(() => applyOps(blank(), [{ op: 'addShape', id: 'a', concept: 'EC2 Auto Scaling' }])).toThrow(/Did you mean "aws-ec2-auto-scaling" or "aws-res-ec2-auto-scaling"\?/)
  })

  it('a service is still meant where a name is a service\'s, and a part alone names no icon of a service', () => {
    const made = applyOps(blank(), [{ op: 'addShape', id: 'a', concept: 'AWS Simple Storage Service' }]).doc
    expect(made.nodes.a.concept).toBe('aws-simple-storage-service')
    expect(() => applyOps(blank(), [{ op: 'addShape', id: 'a', concept: 'Directory bucket' }])).toThrow(/"concept" "Directory bucket" is not in the catalogue\./)
  })

  it('a filter takes an icon by its name as it takes it by its id', () => {
    const fail = (message: string): never => {
      throw new Error(message)
    }
    const read = (written: object) => readShapeFilter(new Fields(written as Record<string, unknown>, fail, 'shapes.'), fail, 'shapes.')
    expect(read({ concept: 'AWS DynamoDB: Table' })).toStrictEqual(read({ concept: 'aws-res-dynamodb-table' }))
    expect(read({ concept: 'AWS DynamoDB: Table' })).toStrictEqual({ concept: ['aws-res-dynamodb-table'] })
  })
})
