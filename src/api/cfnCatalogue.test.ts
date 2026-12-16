import { describe, expect, it, vi } from 'vitest'
import { AWS_TODAY } from '../model/aws'
import { cfnTypes } from '../model/cfn'
import { namesCfnType, soughtCfnTypes } from '../model/cfnFind'
import { AWS_CONCEPTS } from '../model/defaults'
import { catalogue, cfnTypeCount, conceptAbout, findCfnTypes, findConcepts, isAwsConcept, TYPES_IN_AN_ANSWER } from './catalogue'
import { findConcept } from './conceptNamed'
import { closest, distance } from './fields'

/**
 * AWS CloudFormation's resource types as the catalogue answers them: listed only where a search is written as AWS
 * writes a type's name, forty at the most, and named where a concept is asked for by a type's name with a slip.
 */

// What a search and a refusal cost is counted, never timed: the model's two readers of a written name and the API's
// two measures by letters, wrapped and otherwise as they are.
vi.mock('../model/cfnFind', async (original) => {
  const actual = await original<typeof import('../model/cfnFind')>()
  return { ...actual, namesCfnType: vi.fn(actual.namesCfnType), soughtCfnTypes: vi.fn(actual.soughtCfnTypes) }
})
vi.mock('./fields', async (original) => {
  const actual = await original<typeof import('./fields')>()
  return { ...actual, closest: vi.fn(actual.closest), distance: vi.fn(actual.distance) }
})

const names = (query: string, theme?: string): string[] => findCfnTypes(query, theme).types.map((type) => type.id)
const ofService = (service: string): string[] =>
  cfnTypes()
    .map(({ type }) => type)
    .filter((type) => type.startsWith(`${service}::`))

describe('the resource types a search of the catalogue names', () => {
  it('lists the types of one service where the search is that service as AWS writes it', () => {
    expect(ofService('AWS::S3').length).toBeGreaterThan(5)
    for (const written of ['AWS::S3', 'aws::s3', ' AWS::S3:: ']) expect(names(written), written).toEqual(ofService('AWS::S3'))
    expect(findCfnTypes('AWS::S3').more).toBe(0)
  })

  it('lists every type whose name holds a part of a name', () => {
    expect(names('AWS::S3::Buck')).toEqual(['AWS::S3::Bucket', 'AWS::S3::BucketPolicy'])
    const buckets = names('::Bucket')
    expect(buckets).toContain('AWS::S3::Bucket')
    expect(buckets).toContain('AWS::S3Express::BucketPolicy')
    expect(buckets.every((name) => name.includes('::Bucket'))).toBe(true)
  })

  it('finds none by words, with nothing written, or where no name is begun', () => {
    for (const written of ['', 's3 bucket', 'lambda function', 'aws', 'AWS::', '::', 'AWS::S3::Bukcet']) expect(findCfnTypes(written), written).toEqual({ types: [], more: 0 })
  })

  it('answers forty at the most, as AWS lists them, and says how many more there are', () => {
    expect(TYPES_IN_AN_ANSWER).toBe(40)
    const ec2 = ofService('AWS::EC2')
    const found = findCfnTypes('AWS::EC2')
    expect(found.types.map((type) => type.id)).toEqual(ec2.slice(0, 40))
    expect(found.more).toBe(ec2.length - 40)
  })

  it('answers a text too long to be a type’s name with none, before anything is asked of it', () => {
    // AWS's longest name has 67 letters; a text of up to 200 is read, its closing colons dropped.
    expect(Math.max(...cfnTypes().map(({ type }) => type.length))).toBeLessThan(200)
    expect(names(`AWS::S3${':'.repeat(193)}`)).toEqual(ofService('AWS::S3'))
    vi.mocked(namesCfnType).mockClear()
    vi.mocked(soughtCfnTypes).mockClear()
    // Colons that do not reach the end: a pattern for the closing ones would begin again at each of them.
    for (const written of [`AWS::S3${':'.repeat(194)}`, `${':'.repeat(100_000)}a`, `AWS::S3${':'.repeat(100_000)}x`]) {
      expect(findCfnTypes(written), `${written.length} letters`).toEqual({ types: [], more: 0 })
    }
    expect(vi.mocked(namesCfnType)).not.toHaveBeenCalled()
    expect(vi.mocked(soughtCfnTypes)).not.toHaveBeenCalled()
  })

  it('answers a type as a concept of AWS: its name for an id, sized and coloured as the theme draws it', () => {
    const [bucket] = findCfnTypes('AWS::S3::Bucket').types
    expect(bucket).toMatchObject({ id: 'AWS::S3::Bucket', name: 'S3 Bucket', label: 'S3 Bucket', hint: 'AWS::S3::Bucket', category: 'Storage', short: 'S3 Bucket', picture: true })
    expect(isAwsConcept(bucket)).toBe(true)
    expect(conceptAbout(bucket)).toBe('S3 Bucket (AWS CloudFormation, Storage)')
    expect(findCfnTypes('AWS::S3::Bucket', 'classic').types[0]).toMatchObject({ id: 'AWS::S3::Bucket', picture: false })
  })

  it('leaves the catalogue what it was: no type in any of its lists, nor in a search by words', () => {
    const full = catalogue()
    expect(full.aws.concepts).toHaveLength(AWS_CONCEPTS.length + AWS_TODAY.length)
    expect(JSON.stringify(full)).not.toContain('::')
    expect(findConcepts('AWS::S3').some((concept) => concept.id.includes('::'))).toBe(false)
    expect(cfnTypeCount()).toBe(cfnTypes().length)
    expect(cfnTypeCount()).toBe(1843)
  })
})

describe('a concept asked for by a resource type’s name that the list does not hold', () => {
  const refused = (written: string): string => {
    try {
      findConcept((message) => {
        throw new Error(message)
      }, written)
    } catch (error) {
      return (error as Error).message
    }
    throw new Error(`${written} was not refused`)
  }
  const TAIL = ' Search the concepts with the catalogue command ("superglass catalogue --search …"), the get_catalogue tool or GET /api/catalogue.'

  it('is answered with the type that was meant: a slip of the pen, or another case', () => {
    expect(refused('AWS::S3::Bukcet')).toBe(`"concept" "AWS::S3::Bukcet" is not in the catalogue. Did you mean "AWS::S3::Bucket"?${TAIL}`)
    expect(refused('aws::s3::bucket')).toBe(`"concept" "aws::s3::bucket" is not in the catalogue. Did you mean "AWS::S3::Bucket"?${TAIL}`)
    expect(refused('AWS::LAMBDA::FUNCTION')).toContain('Did you mean "AWS::Lambda::Function"?')
  })

  it('names three at the most, the nearest first', () => {
    const meant = refused('AWS::EC2::Instanc').match(/Did you mean ([^?]*)\?/)?.[1] ?? ''
    const named = [...meant.matchAll(/"([^"]+)"/g)].map((hit) => hit[1])
    expect(named[0]).toBe('AWS::EC2::Instance')
    expect(named.length).toBeLessThanOrEqual(3)
    expect(named.every((name) => name.startsWith('AWS::'))).toBe(true)
  })

  it('names no type where none is near', () => {
    expect(refused('AWS::Qqqqqqqqqqqq::Zzzzzzzzzzzz')).not.toContain('Did you mean')
  })

  it('measures no name for a text far too long to be one', () => {
    // What a refusal measures by letters: every name handed to `closest`, and every call of `distance` beside it.
    const measured = (written: string): number => {
      vi.mocked(closest).mockClear()
      vi.mocked(distance).mockClear()
      expect(refused(written)).toContain('is not in the catalogue.')
      return vi.mocked(closest).mock.calls.reduce((sum, [, candidates]) => sum + candidates.length, 0) + vi.mocked(distance).mock.calls.length
    }
    expect(measured('AWS::S3::Bukcet')).toBeGreaterThan(0)
    expect(measured(`AWS::S3::${'x'.repeat(10_000)}`)).toBe(0)
  })

  it('is the type itself where the name is written exactly', () => {
    expect(findConcept(() => { throw new Error('refused') }, 'AWS::S3::Bucket').id).toBe('AWS::S3::Bucket')
  })
})
