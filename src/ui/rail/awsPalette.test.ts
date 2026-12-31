// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { paletteRows } from '../../commands/palette/model'
import type { PaletteItem } from '../../commands/palette/model'
import { commandUnavailable } from '../../commands/meta'
import { allCommands, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { shapesPastFirstSets } from '../../model/arrivals'
import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS } from '../../model/defaults'
import { useUI } from '../../store/uiStore'
import { AWS_SECTION } from './aws'
import { awsDoorOpen, setAwsDoorOpen } from './awsDoorOpen'
import { forgetLastUsed, lastUsed } from './lastUsed'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * AWS's services in the command palette: a command for each, the command that opens the door, and who stands
 * first when a word finds a service of AWS and something else.
 */

beforeAll(() => {
  registerAllCommands()
  resetApp()
})

afterEach(() => {
  useUI.getState().setTool('select')
  setAwsDoorOpen(false)
  forgetLastUsed()
})

const AWS_COMMAND = /^insert\.concept\.aws-(?!context$)/

/** The palette's rows for what was typed, best first. */
function rows(query: string): PaletteItem[] {
  return paletteRows(allCommands(), query).filter((row): row is PaletteItem => row.type === 'command')
}

/** The first command that adds a concept among the rows for what was typed. */
function firstConcept(query: string): string | undefined {
  return rows(query).find((row) => row.command.id.startsWith('insert.concept.'))?.command.id
}

describe('AWS’s services in the palette', () => {
  it('has a command for every service, titled with AWS’s whole name and found by its short word', () => {
    for (const concept of AWS_CONCEPTS) {
      const command = getCommand(`insert.concept.${concept.id}`)
      expect(command, concept.id).toBeDefined()
      expect(command?.title, concept.id).toBe(concept.name)
      expect(command?.keywords, concept.id).toContain(concept.aws?.short ?? concept.name)
      expect(command?.keywords, concept.id).toContain(' aws ')
    }
    expect(allCommands().filter((command) => AWS_COMMAND.test(command.id))).toHaveLength(AWS_CONCEPTS.length + AWS_RESOURCE_CONCEPTS.length)
  })

  it('arms the service a command names, and remembers it under the slot AWS', () => {
    runCommand('insert.concept.aws-lambda')
    expect(useUI.getState().tool).toBe('place')
    expect(useUI.getState().placing?.concept).toBe('aws-lambda')
    expect(lastUsed()).toEqual({ [AWS_SECTION]: 'aws-lambda' })
  })

  it('opens the door with “AWS services”, once the palette is out of the way', async () => {
    const command = getCommand('insert.aws')
    expect(command?.title).toBe('AWS services')
    expect(command?.group).toBe('Insert')
    for (const word of ['amazon', 'cloud', 'bedrock', 'agentcore']) expect(command?.keywords, word).toContain(word)
    expect(rows('aws services')[0]?.command.id).toBe('insert.aws')
    expect(awsDoorOpen()).toBe(false)
    runCommand('insert.aws')
    // Not yet: the palette that ran it closes and hands the keyboard back first.
    expect(awsDoorOpen()).toBe(false)
    await new Promise((done) => setTimeout(done, 5))
    expect(awsDoorOpen()).toBe(true)
  })

  it('keeps the door off a presentation: presenting hides the rail, and Esc ends that before anything else', async () => {
    const command = getCommand('insert.aws')!
    const was = useUI.getState()
    try {
      // A door that stood open closes when presenting starts.
      setAwsDoorOpen(true)
      useUI.setState({ appMode: 'factory', presenting: true, showUI: false })
      expect(awsDoorOpen()).toBe(false)
      // Its key and its row of the palette do nothing then, and the row says why.
      expect(isEnabled(command)).toBe(false)
      expect(commandUnavailable('insert.aws')).toMatch(/^Stop presenting( \(.+\))? first$/)
      expect(rows('aws services').find((row) => row.command.id === 'insert.aws')?.enabled).toBe(false)
      runCommand('insert.aws')
      await new Promise((done) => setTimeout(done, 5))
      expect(awsDoorOpen()).toBe(false)
      // With the interface hidden and nobody presenting it opens as before.
      useUI.setState({ presenting: false })
      useUI.setState({ showUI: false })
      expect(useUI.getState()).toMatchObject({ presenting: false, showUI: false })
      expect(isEnabled(command)).toBe(true)
      runCommand('insert.aws')
      await new Promise((done) => setTimeout(done, 5))
      expect(awsDoorOpen()).toBe(true)
    } finally {
      useUI.setState({ presenting: false })
      useUI.setState({ appMode: was.appMode, showUI: was.showUI })
    }
  })

  it('lists the service that was typed first of the concepts', () => {
    expect(firstConcept('agentcore')).toBe('insert.concept.aws-bedrock-agentcore')
    expect(firstConcept('agentcore runtime')).toBe('insert.concept.aws-bedrock-agentcore-runtime')
    expect(firstConcept('lambda')).toBe('insert.concept.aws-lambda')
    expect(firstConcept('s3')).toBe('insert.concept.aws-simple-storage-service')
    expect(firstConcept('amazon s3')).toBe('insert.concept.aws-simple-storage-service')
    expect(firstConcept('sqs')).toBe('insert.concept.aws-simple-queue-service')
    expect(firstConcept('nova pro')).toBe('insert.concept.aws-nova-pro')
    expect(firstConcept('guardrails')).toBe('insert.concept.aws-bedrock-guardrails')
    expect(firstConcept('ec2')).toBe('insert.concept.aws-ec2')
  })

  it('still finds a service by what AWS itself calls it: “Amazon” stays a word the list knows', () => {
    expect(getCommand('insert.concept.aws-simple-storage-service')?.title).toBe('AWS Simple Storage Service')
    expect(rows('Amazon S3')[0].command.id).toBe('insert.concept.aws-simple-storage-service')
    expect(rows('amazon simple storage service')[0].command.id).toBe('insert.concept.aws-simple-storage-service')
    expect(rows('amazon sagemaker')[0].command.id).toBe('insert.concept.aws-sagemaker')
    expect(rows('amazon sagemaker ai')[0].command.id).toBe('insert.concept.aws-sagemaker-ai')
    expect(rows('Amazon Bedrock')[0].command.id).toBe('insert.concept.bedrock')
    // And by its words, not only whole: every row found says the old word or the new one in what it is found by.
    expect(rows('amazon sage').map((row) => row.command.id)).toContain('insert.concept.aws-sagemaker-ai')
  })

  it('brings “AWS context” as the first row when it is typed, in capitals or not and while it is still being typed', () => {
    // Every service is said “AWS …” now: the catalogue's own shape must not drown among them.
    for (const typed of ['AWS context', 'aws context', 'aws contex', 'aws con']) expect(rows(typed)[0].command.id, typed).toBe('insert.concept.aws-context')
    expect(getCommand('insert.concept.aws-context')?.title).toBe('AWS context')
  })

  it('lets the vendor’s word typed alone lead to none of AWS’s: “aws” is AWS context, as it was before Bedrock was said “AWS Bedrock”', () => {
    for (const typed of ['aws', 'AWS']) {
      const found = rows(typed).map((row) => row.command.id)
      expect(found[0], typed).toBe('insert.concept.aws-context')
      // The catalogue's own that are AWS's stand with the services, behind what the app itself has for the word.
      expect(found.indexOf('insert.concept.bedrock'), typed).toBeGreaterThan(found.indexOf('insert.aws'))
    }
    // With more typed it is the vendor's word before a name again: “aws bedrock” is Bedrock.
    expect(rows('aws bedrock')[0].command.id).toBe('insert.concept.bedrock')
  })

  it('leaves a concept of the catalogue its lead: Bedrock is the catalogue’s Bedrock', () => {
    expect(firstConcept('bedrock')).toBe('insert.concept.bedrock')
    expect(firstConcept('bedr')).toBe('insert.concept.bedrock')
    expect(firstConcept('queue')).toBe('insert.concept.queue')
    expect(firstConcept('codepipeline')).toBe('insert.concept.codepipeline')
  })

  it('lets a service of AWS typed by its own name lead, unless a row is named with the word or a command of the app holds it; every service that has no word of what is typed gives way to every command that is none, but for a shape that leads only where it is named', () => {
    expect(rows('s3')[0]?.command.id).toBe('insert.concept.aws-simple-storage-service')
    expect(rows('inspector')[0]?.command.id).toBe('view.panel.inspector')
    for (const query of ['connect', 'sms', 'interface', 'queue', 'storage', 'agent', 'ai', 'a']) {
      const found = rows(query)
      const first = found.findIndex((row) => AWS_COMMAND.test(row.command.id) && !row.wholeWord)
      if (first < 0) continue
      // A service with the word whole in its name stands above the rows that only have its letters. After the first other one comes nothing that is none of AWS's and could run here, but for a shape past the first set of its pack: unnamed, it stands behind every row.
      const after = found.slice(first).filter((row) => !AWS_COMMAND.test(row.command.id) && row.enabled && !shapesPastFirstSets().has(row.command.id.replace('insert.concept.', '')))
      expect(after.map((row) => row.command.id), query).toEqual([])
    }
    expect(rows('connect')[0]?.command.id).toBe('tool.connect')
    // A word that finds services of AWS still lists them, after the rest: these three led before the rule.
    expect(rows('connect').some((row) => row.command.id === 'insert.concept.aws-connect')).toBe(true)
    expect(firstConcept('sms')).toBe('insert.concept.sms')
    expect(rows('sms').some((row) => row.command.id === 'insert.concept.aws-sagemaker-ai-jumpstart')).toBe(true)
    expect(AWS_COMMAND.test(rows('interface')[0]?.command.id ?? '')).toBe(false)
    expect(rows('interface').some((row) => row.command.id === 'insert.concept.aws-command-line-interface')).toBe(true)
  })
})
