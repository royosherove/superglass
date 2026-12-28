import { describe, expect, it, vi } from 'vitest'
import { catalogue } from '../../src/api/catalogue'
import { catalogueText, resolveGroup, selectCatalogue } from './catalogue'

// The catalogue in a copy of the app that does not hold the pack of AWS. What it lists with the pack is held by
// ./catalogue.test.ts and the rows of src/api.
vi.mock('../../src/packs/shipped', async (original) => (await import('../../src/packs/testing/withoutAws')).withoutAws(await original()))

const said = (query: { search?: string; group?: string }): string => catalogueText(selectCatalogue(catalogue(), query), query)

describe('the catalogue of a copy without the pack of AWS', () => {
  it('lists no set of AWS and no category of it', () => {
    expect(catalogue().aws).toEqual({ categories: [], concepts: [] })
    expect(() => resolveGroup(catalogue().groups, 'Storage', catalogue().aws.categories)).toThrow(/^There is no concept section called "Storage"\. Sections: [^:]*\.$/)
  })

  it('says nothing of a set of AWS nor of resource types, with nothing asked and for "aws" alone', () => {
    for (const query of [{}, { search: 'aws' }]) expect(said(query)).not.toMatch(/--group AWS|CloudFormation|ids begin aws-/)
  })

  it("still lists the three concepts of AWS that are the app's own, in their sections", () => {
    const { concepts, groups } = selectCatalogue(catalogue(), {})
    const listed = concepts.filter(({ id }) => ['bedrock', 'codepipeline', 'sagemaker-endpoint'].includes(id))
    expect(listed).toHaveLength(3)
    expect(listed.filter((concept) => !groups.includes(concept.group))).toEqual([])
    expect(said({ search: 'bedrock' })).toMatch(/\nbedrock /)
  })
})
