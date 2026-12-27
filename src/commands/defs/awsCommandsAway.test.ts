// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { awsPackLaysShapes, CONCEPTS } from '../../model/defaults'
import { allCommands, getCommand, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { resetApp } from './testkit'

/*
 * The commands of a copy of the app that does not hold the pack of AWS: the door of the packs hands the model no
 * table and no list of resource types of AWS, in every row of this file. What the commands are with the pack is
 * held where they are laid (./registration.test.ts).
 */

vi.mock('../../packs/shipped', async (original) => {
  const real = await original<typeof import('../../packs/shipped')>()
  return {
    ...real,
    shippedTable: (folder: string) => (folder === 'aws' ? undefined : real.shippedTable(folder)),
    shippedResourceTypes: (folder: string) => (folder === 'aws' ? undefined : real.shippedResourceTypes(folder)),
  }
})
vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

/** The registry's command of AWS's door. */
const AWS_DOOR = 'insert.aws'

beforeEach(() => {
  resetApp()
  registerAllCommands()
})

describe('the commands where the pack of AWS brought no shape', () => {
  it('answers that the pack lays no shape', () => {
    expect(awsPackLaysShapes()).toBe(false)
  })

  it('holds no command of the door and none of a service or of a part of one', () => {
    expect(getCommand(AWS_DOOR)).toBeUndefined()
    // "AWS context" is a shape of the app that begins as the ids of the pack do: it stays.
    const ofTheApp = new Set(CONCEPTS.map((concept) => `insert.concept.${concept.id}`))
    expect(allCommands().filter((command) => command.id.startsWith('insert.concept.aws-') && !ofTheApp.has(command.id))).toEqual([])
    expect(['aws-lambda', 'aws-simple-storage-service', 'AWS::S3::Bucket'].map((id) => getCommand(`insert.concept.${id}`))).toEqual([undefined, undefined, undefined])
  })

  it('leaves the chord of the door to no command, and a run of the door does nothing', () => {
    expect(allCommands().filter((command) => command.keys?.includes('Alt+A'))).toEqual([])
    expect(runCommand(AWS_DOOR)).toBe(false)
  })

  it('still lays the three shapes of AWS that are shapes of the app', () => {
    expect(['bedrock', 'codepipeline', 'sagemaker-endpoint'].map((id) => getCommand(`insert.concept.${id}`)?.title)).toEqual(['AWS Bedrock', 'AWS CodePipeline', 'SageMaker endpoint'])
  })
})
