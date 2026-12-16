import { describe, expect, it } from 'vitest'
import { AWS_TODAY } from '../../model/aws'
import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, CONCEPT_GROUPS, CONCEPTS } from '../../model/defaults'
import { AWS_SECTION, awsEntries, awsForLibrary, awsPick, isAwsOnly, searchAws, searchWithAws } from './aws'
import { libraryEntries, searchLibrary } from './library'
import type { LibraryEntry } from './library'

const TILES = 'tiles'
/** How many shapes the AWS set holds: AWS's own concepts and the three of the catalogue that are AWS's too. */
const AWS_SET = AWS_CONCEPTS.length + AWS_TODAY.length
const catalogue = libraryEntries(CONCEPTS, CONCEPT_GROUPS, TILES)
const forLibrary = awsForLibrary(TILES)
const leadOf = (found: { entries: LibraryEntry[]; best: number }): string | undefined => found.entries[found.best]?.id
const lead = (query: string): string | undefined => leadOf(searchWithAws(catalogue, forLibrary, query))
const listed = (query: string): string[] => searchWithAws(catalogue, forLibrary, query).entries.map((entry) => entry.id)

describe("AWS's resource icons where shapes are chosen", () => {
  it('are found by name in the search of the Library, in its section "AWS", each with its picture', () => {
    expect(listed('bucket')).toContain('aws-res-simple-storage-service-bucket')
    expect(listed('lambda function')).toContain('aws-res-lambda-lambda-function')
    // Where nothing else is named so, the resource icon leads.
    expect(lead('glue crawler')).toBe('aws-res-glue-crawler')
    const bucket = forLibrary.find((entry) => entry.id === 'aws-res-simple-storage-service-bucket')!
    expect(bucket).toMatchObject({ name: 'Bucket', full: 'AWS Simple Storage Service: Bucket', group: AWS_SECTION, category: 'Storage', art: 'tiles/aws-res-simple-storage-service-bucket' })
    expect(awsPick(bucket).hint).toBe('AWS Simple Storage Service: Bucket. Part of AWS S3')
    expect(listed('s3 bucket')).toContain('aws-res-simple-storage-service-bucket')
    // The vendor's word as AWS writes it is passed over, as it is for a service.
    expect(listed('amazon s3 bucket')).toContain('aws-res-simple-storage-service-bucket')
    for (const concept of AWS_RESOURCE_CONCEPTS) expect(isAwsOnly(concept.id), concept.id).toBe(true)
  })

  it('stand behind the services and take no lead from what led before they came', () => {
    expect(lead('lambda')).toBe('aws-lambda')
    expect(lead('s3')).toBe('aws-simple-storage-service')
    expect(lead('queue')).toBe('queue')
    // Its own word typed whole: the catalogue's shape leads as it did, and the services stand before it.
    for (const word of ['bucket', 'snapshot', 'permissions', 'template', 'instance']) {
      expect(lead(word), word).toBe(leadOf(searchLibrary(catalogue, word)) ?? leadOf(searchAws(awsForLibrary(TILES).filter((entry) => !entry.id.startsWith('aws-res-')), word)))
      const found = searchAws(forLibrary, word).entries.map((entry) => entry.id.startsWith('aws-res-'))
      expect(found.lastIndexOf(false), word).toBeLessThan(found.indexOf(true) < 0 ? found.length : found.indexOf(true))
    }
    // The vendor's word alone lists the services, as it did.
    expect(searchAws(forLibrary, 'aws').entries).toHaveLength(AWS_SET)
    const first = forLibrary.findIndex((entry) => entry.id.startsWith('aws-res-'))
    expect(forLibrary.slice(0, first).some((entry) => entry.id.startsWith('aws-res-'))).toBe(false)
    expect(forLibrary.slice(first).every((entry) => entry.id.startsWith('aws-res-'))).toBe(true)
    expect(forLibrary).toHaveLength(AWS_SET + AWS_RESOURCE_CONCEPTS.length)
  })

  it('are not yet listed in the categories of the door "AWS", which lists the services', () => {
    expect(awsEntries(TILES)).toHaveLength(AWS_SET)
  })
})
