import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, packArtwork } from '../../art'
import { officialSetOf, officialText } from '../../art/official/loader'
import { awsRowArt } from './awsRowArt'

/**
 * Which rows of the list of commands show AWS's own picture in place of a colour chip: the rule alone. That the
 * list draws it is held where the list is drawn (AwsRowSign.test.tsx) and in the running app (e2e/aws-context.spec.ts).
 */

const PICTURES = 'tiles'

describe('the picture on a row of the list of commands', () => {
  it('is AWS’s own icon of AWS Context for the row that adds “AWS context”, in an icon set with pictures', () => {
    const art = awsRowArt('aws-context', PICTURES)
    expect(art).toBe('tiles/aws-context')
    expect(packArtwork(art)?.bodyFill).toBe('#825cf6')
  })

  it('is the icon of its service for a service the page starts with, and for a part that carries its service’s', () => {
    expect(awsRowArt('aws-simple-storage-service', PICTURES)).toBe('tiles/aws-simple-storage-service')
    expect(awsRowArt('bedrock', PICTURES)).toBe('tiles/bedrock')
    expect(awsRowArt('aws-bedrock-anthropic-claude', PICTURES)).toBe('tiles/aws-bedrock-anthropic-claude')
  })

  it('is none in “Classic shapes”, where the shape placed is the plain one: the row keeps its chip', () => {
    expect(awsRowArt('aws-context', CLASSIC_THEME)).toBeNull()
    expect(awsRowArt('aws-simple-storage-service', CLASSIC_THEME)).toBeNull()
  })

  it('is none for a picture that comes later, and asking fetches nothing', () => {
    expect(officialSetOf('aws-braket')).toBe('rest')
    expect(awsRowArt('aws-braket', PICTURES)).toBeNull()
    expect(officialSetOf('aws-res-simple-storage-service-bucket')).toBe('resources')
    expect(awsRowArt('aws-res-simple-storage-service-bucket', PICTURES)).toBeNull()
    // The square alone still stands in for it: its set was not sent for.
    expect(officialText('aws-braket')).not.toContain('<path')
  })

  it('is none for a shape that wears no picture of AWS’s, and for a row that adds no shape', () => {
    expect(awsRowArt('reviewer-agent', PICTURES)).toBeNull()
    expect(awsRowArt(undefined, PICTURES)).toBeNull()
    expect(awsRowArt('no-such-concept', PICTURES)).toBeNull()
  })
})
