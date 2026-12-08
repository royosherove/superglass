import { describe, expect, it } from 'vitest'
import { cfnTypes } from '../../model/cfn'
import { CONCEPT_GROUPS, CONCEPTS, conceptById, conceptLook } from '../../model/defaults'
import { AWS_SECTION, awsForLibrary, awsPick, awsSearched, awsTypesFound, moreTypesLine, searchAws, searchWithAws, TYPES_DRAWN, withTypes } from './aws'
import { libraryEntries } from './library'

/** AWS CloudFormation's resource types as the Library's search and the door "AWS" list them. */

const THEME = 'tiles'
const found = (typed: string) => awsTypesFound(typed, THEME, AWS_SECTION)
const ids = (typed: string) => found(typed).entries.map((entry) => entry.id)

describe('the resource types a typing finds', () => {
  it("finds a type by AWS's own name of it and by its words, whatever the capitals and the spaces", () => {
    expect(ids('AWS::S3::Bucket')).toEqual(['AWS::S3::Bucket', 'AWS::S3::BucketPolicy'])
    expect(ids('s3 bucket')).toContain('AWS::S3::Bucket')
    expect(ids('  Lambda   Function ')[0]).toBe('AWS::Lambda::Function')
    expect(ids('amazon s3 bucket')).toEqual(ids('s3 bucket'))
  })

  it('lists a type from two letters on, and none with nothing typed or for the vendor’s words alone', () => {
    for (const typed of ['', '  ', 's', 'q', 'aws', 'Amazon']) expect(found(typed), typed).toEqual({ entries: [], more: 0, named: false })
    expect(ids('s3').length).toBeGreaterThan(0)
    expect(ids('ec').length).toBeGreaterThan(0)
  })

  it('shows a type as a service is shown: its label, AWS’s name of it to be read, and the picture a new shape of it wears', () => {
    const bucket = found('s3 bucket').entries.find((entry) => entry.id === 'AWS::S3::Bucket')
    expect(bucket).toMatchObject({ name: 'S3 Bucket', full: 'S3 Bucket', hint: 'AWS::S3::Bucket', group: AWS_SECTION, category: '' })
    const look = conceptLook(conceptById('AWS::S3::Bucket')!, THEME)
    expect(look.art).toBeDefined()
    expect(bucket?.art).toBe(look.art)
    expect(awsPick(bucket!)).toMatchObject({ id: 'AWS::S3::Bucket', name: 'S3 Bucket', hint: 'S3 Bucket. AWS::S3::Bucket', art: look.art })
  })

  it('stands under the heading it is asked for', () => {
    expect(awsTypesFound('s3 bucket', THEME, 'A heading').entries.every((entry) => entry.group === 'A heading')).toBe(true)
  })

  it('draws sixty at the most and says how many more there are', () => {
    expect(TYPES_DRAWN).toBe(60)
    const every = found('::')
    expect(every.entries).toHaveLength(60)
    expect(every.more).toBe(cfnTypes().length - 60)
    expect(every.entries.map((entry) => entry.id)).toEqual(
      cfnTypes()
        .slice(0, 60)
        .map(({ type }) => type),
    )
    const ec2 = found('ec2')
    expect(ec2.entries).toHaveLength(60)
    expect(ec2.entries.length + ec2.more).toBe(cfnTypes().filter(({ label }) => ` ${label.toLowerCase()}`.includes(' ec2')).length)
    expect(found('s3 bucket').more).toBe(0)
  })

  it('says in one line how many it did not draw', () => {
    expect(moreTypesLine(1)).toBe('1 more resource type matches. Type more to narrow them.')
    expect(moreTypesLine(1783)).toBe('1,783 more resource types match. Type more to narrow them.')
  })
})

describe('where the types stand in a search', () => {
  const catalogue = libraryEntries(CONCEPTS, CONCEPT_GROUPS, THEME)
  const library = (typed: string) => searchWithAws(catalogue, awsForLibrary(THEME), typed)
  const door = (typed: string) => searchAws(awsSearched(THEME), typed)

  it('stands after everything the Library found, and whatever led keeps the lead it had', () => {
    for (const typed of ['s3', 'lambda', 'queue', 'bedrock', 'database', 's3 bucket', 'lambda function', 'bucket']) {
      const before = library(typed)
      const after = withTypes(before, found(typed))
      expect(before.best, typed).toBeGreaterThanOrEqual(0)
      expect(after.best, typed).toBe(before.best)
      expect(after.entries.slice(0, before.entries.length), typed).toEqual(before.entries)
      expect(after.entries.length, typed).toBeGreaterThan(before.entries.length)
      expect(after.entries.slice(before.entries.length).every((entry) => cfnTypes().some(({ type }) => type === entry.id)), typed).toBe(true)
    }
  })

  it('stands after everything the door found, and the service that led keeps its lead', () => {
    for (const typed of ['s3', 'lambda', 'dynamodb', 'sqs queue']) {
      const before = door(typed)
      const after = withTypes(before, found(typed))
      expect(before.best, typed).toBeGreaterThanOrEqual(0)
      expect(after.best, typed).toBe(before.best)
      expect(after.entries.slice(0, before.entries.length), typed).toEqual(before.entries)
      expect(after.entries.length, typed).toBeGreaterThan(before.entries.length)
    }
  })

  it('leads where nothing else was found', () => {
    const before = door('glue crawler')
    expect(before).toEqual({ entries: [], best: -1 })
    const after = withTypes(before, found('glue crawler'))
    expect(after.entries[after.best]?.id).toBe('AWS::Glue::Crawler')
  })

  it('leads where AWS’s own name of a type was typed, which can mean nothing but a type', () => {
    for (const [typed, type] of [
      ['aws::lambda::function', 'AWS::Lambda::Function'],
      ['AWS::S3::Bucket', 'AWS::S3::Bucket'],
    ]) {
      // The letters of a type's name meet a service or two by chance: those stand first, and the type is lit.
      for (const before of [library(typed), door(typed)]) {
        expect(before.entries.length, typed).toBeGreaterThan(0)
        const after = withTypes(before, found(typed))
        expect(after.entries.slice(0, before.entries.length), typed).toEqual(before.entries)
        expect(after.entries[after.best]?.id, typed).toBe(type)
      }
    }
  })

  it('is the search as it was where no type is found', () => {
    for (const typed of ['zzzz', 's']) {
      const before = library(typed)
      expect(withTypes(before, found(typed)), typed).toEqual({ ...before, moreTypes: 0 })
    }
  })
})
