import { describe, expect, it } from 'vitest'
import { CONCEPTS } from '../../model/defaults'
import type { ShapeKind } from '../../model/types'
import { isAwsEntry } from '../rail/aws'
import { awsOffered, chooserList, choiceOf, chosenName, entryOf, firstChoice, inSight, isBasic, offered, ownText, rowId } from './chooser'

const factory = offered('classic', false)
const basic = offered('classic', true)

describe('what the wrap offers as the new shape', () => {
  it('offers every concept and basic shape but zones, text, note and picture', () => {
    const concepts = factory.filter((entry) => !isBasic(entry))
    const zones = CONCEPTS.filter((concept) => concept.kind === 'zone')
    expect(zones.length).toBeGreaterThan(0)
    expect(concepts).toHaveLength(CONCEPTS.length - zones.length)
    for (const zone of zones) expect(concepts.some((entry) => entry.id === zone.id), zone.id).toBe(false)
    const basics = factory.filter(isBasic).map((entry) => entry.kind)
    expect(basics).toContain('roundedBox')
    expect(basics).toContain('diamond')
    for (const kind of ['zone', 'text', 'note', 'image', 'art']) expect(basics).not.toContain(kind)
    // No row is another's double.
    expect(new Set(factory.map(rowId)).size).toBe(factory.length)
  })

  it('lists the basic shapes last in AI factory and first in Basic', () => {
    expect(isBasic(factory[0])).toBe(false)
    expect(isBasic(factory[factory.length - 1])).toBe(true)
    expect(isBasic(basic[0])).toBe(true)
    expect(isBasic(basic[basic.length - 1])).toBe(false)
    expect(basic).toHaveLength(factory.length)
  })

  it('chooses the kind of the last wrap first, else Step in AI factory and the rounded box in Basic', () => {
    expect(firstChoice(factory, null, false)).toEqual({ concept: 'step' })
    expect(firstChoice(basic, null, true)).toEqual({ kind: 'roundedBox' })
    expect(firstChoice(factory, { concept: 'ci-pipeline' }, false)).toEqual({ concept: 'ci-pipeline' })
    expect(firstChoice(basic, { kind: 'diamond' }, true)).toEqual({ kind: 'diamond' })
    // A kind that is not offered (it left the catalogue) is no choice.
    expect(firstChoice(factory, { concept: 'no-such-concept' }, false)).toEqual({ concept: 'step' })
    expect(firstChoice(factory, { kind: 'zone' }, false)).toEqual({ concept: 'step' })
  })

  it('names a new shape after its kind until a person types', () => {
    expect(ownText(entryOf(factory, { concept: 'step' }))).toBe('Step')
    expect(ownText(entryOf(factory, { concept: 'ci-pipeline' }))).toBe('CI pipeline')
    expect(ownText(entryOf(factory, { kind: 'roundedBox' }))).toBe('Box')
    expect(choiceOf(entryOf(factory, { kind: 'diamond' })!)).toEqual({ kind: 'diamond' })
    expect(choiceOf(entryOf(factory, { concept: 'queue' })!)).toEqual({ concept: 'queue' })
  })
})

describe('the list, its search and what Enter chooses', () => {
  it('with nothing typed has the highlight on the chosen kind, so that Enter alone keeps it', () => {
    const list = chooserList(factory, [], '', { concept: 'step' })
    expect(list.rows).toHaveLength(factory.length)
    expect(list.rows[list.best].id).toBe('step')
    expect(list.sections[list.sections.length - 1].title).toBe('Basic shapes')
    const boxes = chooserList(basic, [], '', { kind: 'roundedBox' })
    expect(boxes.best).toBe(0)
    expect(boxes.sections[0].title).toBe('Basic shapes')
  })

  it('lists what was used lately first, a second time, and keeps the highlight on the chosen kind’s first row', () => {
    const list = chooserList(factory, ['ci-pipeline', 'step', 'gone'], '', { concept: 'step' })
    expect(list.sections[0].title).toBe('Recently used')
    expect(list.sections[0].rows.map((row) => row.entry.id)).toEqual(['ci-pipeline', 'step'])
    expect(list.rows).toHaveLength(factory.length + 2)
    expect(list.best).toBe(1)
  })

  it('opens on the chosen kind’s row in its own section where the list is asked to, past its copy among the recently used', () => {
    const list = chooserList(factory, ['ci-pipeline', 'step'], '', { concept: 'ci-pipeline' }, undefined, { inItsSection: true })
    expect(list.rows[0].id).toBe('ci-pipeline')
    expect(list.best).toBe(list.rows.lastIndexOf(list.rows[0]))
    expect(list.best).toBeGreaterThan(1)
    // In Basic the basic shapes come first, and a basic shape has one row.
    expect(chooserList(basic, ['step'], '', { kind: 'diamond' }, undefined, { inItsSection: true }).best).toBe(basic.findIndex((entry) => isBasic(entry) && entry.kind === 'diamond'))
  })

  it('with nothing chosen (shapes of several sorts, a picture) has the highlight on no row until a search finds one, and no entry of its own', () => {
    expect(entryOf(factory, null, 'classic')).toBeUndefined()
    expect(chooserList(factory, ['step'], '', null, 'classic', { inItsSection: true }).best).toBe(-1)
    expect(chooserList(basic, [], '', null).best).toBe(-1)
    expect(chooserList([], [], '', null).best).toBe(-1)
    const found = chooserList(factory, ['step'], 'queue', null, 'classic', { inItsSection: true })
    expect(found.rows[found.best].id).toBe('queue')
    // A chosen kind the list no longer has is not "nothing chosen": the first row, as the wrap's dialog has it.
    expect(chooserList(factory, [], '', { concept: 'left-the-catalogue' }).best).toBe(0)
  })

  it('heads the list with a service of AWS as the one row of its own section, where the list opens on what a shape is', () => {
    const lambda = { concept: 'aws-lambda' }
    const list = chooserList(factory, ['step'], '', lambda, 'classic', { inItsSection: true })
    expect(list.sections.slice(0, 2).map((section) => section.title)).toEqual(['AWS', 'Recently used'])
    expect(list.sections[0].rows.map((row) => row.entry.id)).toEqual(['aws-lambda'])
    expect(list.best).toBe(0)
    expect(list.rows).toHaveLength(factory.length + 2)
    // Every row's place in the sections is its place in the list the arrow keys walk.
    for (const section of list.sections) for (const row of section.rows) expect(rowId(list.rows[row.index])).toBe(row.entry.id)
    // In Basic too, ahead of the basic shapes; and the wrap's dialog, which does not ask, has the catalogue alone.
    expect(chooserList(basic, [], '', lambda, 'classic', { inItsSection: true }).sections.slice(0, 2).map((section) => section.title)).toEqual(['AWS', 'Basic shapes'])
    expect(chooserList(factory, ['step'], '', lambda, 'classic').sections[0].title).toBe('Recently used')
  })

  it('offers the basic shapes a list of its own asks for in the place of the four that hold no diagram', () => {
    const kinds = (leftOut?: readonly ShapeKind[]) => offered('classic', false, leftOut).filter(isBasic).map((entry) => entry.kind)
    expect(kinds().filter((kind) => ['zone', 'text', 'note', 'image'].includes(kind))).toEqual([])
    expect(kinds(['image']).slice(-3)).toEqual(['note', 'text', 'zone'])
    expect(kinds(['image'])).toHaveLength(kinds().length + 3)
  })

  it('in Basic keeps the basic shapes first, with what was used lately after them', () => {
    const list = chooserList(basic, ['ci-pipeline'], '', { kind: 'roundedBox' })
    expect(list.sections.slice(0, 2).map((section) => section.title)).toEqual(['Basic shapes', 'Recently used'])
    expect(list.best).toBe(0)
    // Every row's place in the sections is its place in the list the arrow keys walk.
    for (const section of list.sections) for (const row of section.rows) expect(rowId(list.rows[row.index])).toBe(row.entry.id)
    expect(list.sections.flatMap((section) => section.rows.map((row) => row.index))).toEqual(list.rows.map((_, i) => i))
  })

  it('narrows to what is typed, with the best match as the row Enter chooses', () => {
    const list = chooserList(factory, ['step'], 'ci pipeline', { concept: 'step' })
    expect(list.rows.length).toBeLessThan(factory.length / 4)
    expect(list.rows[list.best].id).toBe('ci-pipeline')
    expect(list.sections.some((section) => section.title === 'Recently used')).toBe(false)
    expect(choiceOf(list.rows[list.best])).toEqual({ concept: 'ci-pipeline' })
  })

  it('has no row for a search that matches nothing', () => {
    const list = chooserList(factory, [], 'CI checks of mine', { concept: 'step' })
    expect(list.rows).toEqual([])
    expect(list.best).toBe(-1)
    // Nor with AWS's services looked through.
    expect(chooserList(factory, [], 'CI checks of mine', { concept: 'step' }, 'classic').rows).toEqual([])
  })

  it('calls a row in sight while its middle lies in the list’s window: what the wheel took further is out of sight', () => {
    const window = { top: 100, bottom: 500 }
    expect(inSight({ top: 100, bottom: 184 }, window)).toBe(true)
    // More than half of it is seen at either edge.
    expect(inSight({ top: 60, bottom: 144 }, window)).toBe(true)
    expect(inSight({ top: 456, bottom: 540 }, window)).toBe(true)
    // Less than half, or none of it.
    expect(inSight({ top: 50, bottom: 134 }, window)).toBe(false)
    expect(inSight({ top: 470, bottom: 554 }, window)).toBe(false)
    expect(inSight({ top: 900, bottom: 984 }, window)).toBe(false)
  })
})

describe('a search finds AWS’s services too (the owner: wrap an agent, its tools and its memory as AgentCore Runtime)', () => {
  const RUNTIME = 'aws-bedrock-agentcore-runtime'
  const step = { concept: 'step' }

  it('lists the catalogue alone until something is typed, and without a shape theme', () => {
    const list = chooserList(factory, [], '', step, 'classic')
    expect(list.rows).toHaveLength(factory.length)
    expect(list.rows.some(isAwsEntry)).toBe(false)
    expect(list.rows[list.best].id).toBe('step')
    // No theme handed in: the search is the catalogue's own, as before.
    expect(chooserList(factory, [], 'agentcore', step).rows).toEqual([])
  })

  it('finds a service by its short word, its name or a part of it, in one last section "AWS"', () => {
    const list = chooserList(factory, [], 'agentcore', step, 'classic')
    expect(list.rows.length).toBeGreaterThan(1)
    expect(list.rows.every(isAwsEntry)).toBe(true)
    expect(list.sections.map((section) => section.title)).toEqual(['AWS'])
    expect(list.rows[list.best].id).toBe('aws-bedrock-agentcore')
    // A tile shows the short word; the whole name and what it is for are its hint.
    const tile = list.sections[0].rows.find((row) => row.entry.id === RUNTIME)?.entry
    expect(tile?.name).toBe('AgentCore Runtime')
    expect(tile?.hint).toMatch(/^AWS Bedrock AgentCore Runtime\. /)
    // Typed whole, with or without "Amazon", it leads.
    for (const typed of ['agentcore runtime', 'Amazon Bedrock AgentCore Runtime', 'AWS Bedrock AgentCore Runtime']) {
      const whole = chooserList(factory, [], typed, step, 'classic')
      expect(whole.rows[whole.best]?.id, typed).toBe(RUNTIME)
      expect(choiceOf(whole.rows[whole.best])).toEqual({ concept: RUNTIME })
    }
    // In Basic too, where the basic shapes come first.
    const inBasic = chooserList(basic, [], 'agentcore runtime', { kind: 'roundedBox' }, 'classic')
    expect(inBasic.rows[inBasic.best]?.id).toBe(RUNTIME)
  })

  it('leaves the lead with a concept of the catalogue that the words name, and lists AWS’s matches after it', () => {
    const queue = chooserList(factory, [], 'queue', step, 'classic')
    expect(queue.rows[queue.best].id).toBe(chooserList(factory, [], 'queue', step).rows[chooserList(factory, [], 'queue', step).best].id)
    const lambda = chooserList(factory, [], 'lambda', step, 'classic')
    expect(lambda.rows[lambda.best].id).toBe('aws-lambda')
    expect(lambda.rows.map((row) => row.id)).toContain('function')
    expect(lambda.sections[lambda.sections.length - 1].title).toBe('AWS')
    // Every row's place in the sections is its place in the list the arrow keys walk.
    expect(lambda.sections.flatMap((section) => section.rows.map((row) => row.index))).toEqual(lambda.rows.map((_, i) => i))
  })

  it('lists each concept once: the three the catalogue has itself are not AWS’s rows as well, and no region is offered', () => {
    const aws = awsOffered('classic')
    expect(aws.length).toBeGreaterThan(300)
    expect(awsOffered('classic')).toBe(aws)
    expect(new Set([...factory, ...aws].map(rowId)).size).toBe(factory.length + aws.length)
    for (const id of ['bedrock', 'codepipeline', 'sagemaker-endpoint']) {
      expect(aws.some((entry) => entry.id === id), id).toBe(false)
      expect(factory.some((entry) => entry.id === id), id).toBe(true)
    }
    const bedrock = chooserList(factory, [], 'bedrock', step, 'classic')
    expect(bedrock.rows[bedrock.best].id).toBe('bedrock')
    expect(bedrock.rows.filter((row) => row.id === 'bedrock')).toHaveLength(1)
    expect(new Set(bedrock.rows.map(rowId)).size).toBe(bedrock.rows.length)
  })

  it('keeps a service that a search found as the choice: its entry, its name, and the kind of the next wrap', () => {
    const choice = { concept: RUNTIME }
    expect(entryOf(factory, choice)).toBeUndefined()
    const entry = entryOf(factory, choice, 'classic')
    expect(entry?.id).toBe(RUNTIME)
    expect(ownText(entry)).toBe('AWS Bedrock AgentCore Runtime')
    expect(chosenName(entry!)).toBe('AWS Bedrock AgentCore Runtime')
    expect(chosenName(entryOf(factory, step)!)).toBe('Step')
    expect(firstChoice(factory, choice, false, 'classic')).toEqual(choice)
    expect(firstChoice(factory, choice, false)).toEqual(step)
    expect(firstChoice(factory, { concept: 'aws-no-such-service' }, false, 'classic')).toEqual(step)
    // With the search emptied the list is the catalogue again and no row is the chosen kind's.
    const list = chooserList(factory, [], '', choice, 'classic')
    expect(list.rows).toHaveLength(factory.length)
    expect(list.best).toBe(-1)
  })
})
