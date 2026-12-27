import { describe, expect, it, vi } from 'vitest'

/** Whether the door of the packs hands the model the table of rows and the list of resource types of AWS. */
const handed = vi.hoisted(() => ({ pack: true }))

// The example is made by the maker of shapes, which asks the model: here a row takes the table and the list of the
// pack of AWS away, and everything else of the packs is as it is.
vi.mock('../../packs/shipped', async (original) => {
  const real = await original<typeof import('../../packs/shipped')>()
  return {
    ...real,
    shippedTable: (folder: string) => (folder === 'aws' && !handed.pack ? undefined : real.shippedTable(folder)),
    shippedResourceTypes: (folder: string) => (folder === 'aws' && !handed.pack ? undefined : real.shippedResourceTypes(folder)),
  }
})

/** The concepts of the shapes of the example as a copy with the pack, or without it, makes it. */
async function conceptsMade(pack: boolean): Promise<Array<string | undefined>> {
  handed.pack = pack
  vi.resetModules()
  const { agentcoreOnAws } = await import('./agentcoreOnAws')
  return Object.values(agentcoreOnAws().nodes).map((shape) => shape.concept).sort()
}

const OF_THE_EXAMPLE = ['aws-api-gateway', 'aws-bedrock-agentcore-gateway', 'aws-bedrock-agentcore-runtime', 'aws-lambda', 'user']

describe('the example of an agent on AWS, made by a copy that does not hold the pack of AWS', () => {
  it('holds its five shapes, four of them with their ids of AWS', async () => {
    expect(await conceptsMade(false)).toEqual(OF_THE_EXAMPLE)
  })

  it('names the same five where the pack is in the copy', async () => {
    expect(await conceptsMade(true)).toEqual(OF_THE_EXAMPLE)
  })
})
