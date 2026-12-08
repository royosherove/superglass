import { describe, expect, it } from 'vitest'
import { AWS_CONCEPTS, CONCEPT_GROUPS, conceptById, createNode } from '../../model/defaults'
import { groupOf, placeOf, PLACES } from './places'

describe('the layout of a starter', () => {
  it.each(CONCEPT_GROUPS)('has a place for the group %s', (group) => {
    expect(PLACES[group].at).not.toBe('')
  })

  it('has no group that the catalogue has not', () => {
    expect(Object.keys(PLACES).sort()).toEqual([...CONCEPT_GROUPS].sort())
  })

  it('gives an agent and a harness a folder, a pipeline a file, a person a page of the group', () => {
    const at = (concept: string) => placeOf(createNode({ layerId: 'l', concept }))
    expect(at('ephemeral-agent')).toMatchObject({ form: 'folder', at: 'agents' })
    expect(at('claude-code')).toMatchObject({ form: 'folder', at: 'harnesses' })
    expect(at('ci-pipeline')).toMatchObject({ form: 'file', at: 'delivery' })
    expect(at('developer')).toMatchObject({ form: 'page', at: 'people.md' })
  })

  it('reads a shape with no concept as a step', () => {
    expect(placeOf(createNode({ layerId: 'l' }))).toMatchObject({ form: 'page', at: 'steps.md' })
  })

  it('gives every service of AWS the group of the concept it runs like', () => {
    const like = AWS_CONCEPTS.filter((concept) => concept.aws?.like !== undefined)
    expect(like.length).toBeGreaterThan(100)
    for (const concept of like) expect(groupOf(createNode({ layerId: 'l', concept: concept.id })), concept.id).toBe(conceptById(concept.aws?.like)?.group)
  })
})
