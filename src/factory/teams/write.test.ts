import { describe, expect, it } from 'vitest'
import { readFactory } from '../engine'
import { teamsOf } from './team'
import { threeTeams } from './testkit'
import { giveTeam, renameTeam } from './write'

describe('giving shapes a team', () => {
  it('writes the one fact and leaves every other fact and number of the shape as it was', () => {
    const { doc } = threeTeams()
    doc.nodes.lonely.factory = { ...doc.nodes.lonely.factory, workers: 3, facts: { 'Stands for': 'arn:aws:lambda', 'intended.noSource': 'yes' } }
    giveTeam(doc, ['lonely', 'deploy', 'gone'], 'Operations')
    expect(doc.nodes.lonely.factory).toMatchObject({ workers: 3, facts: { 'Stands for': 'arn:aws:lambda', 'intended.noSource': 'yes', team: 'Operations' } })
    expect(doc.nodes.deploy.factory?.facts).toEqual({ team: 'Operations' })
  })

  it('takes the team away, and with it a bag of facts left empty', () => {
    const { doc } = threeTeams()
    doc.nodes.plain = { ...doc.nodes.intake, id: 'plain', factory: { facts: { team: 'Platform' } } }
    giveTeam(doc, ['intake', 'plain'], null)
    expect(doc.nodes.intake.factory?.facts).toBeUndefined()
    expect(doc.nodes.intake.factory?.role).toBe('work')
    expect(doc.nodes.plain.factory).toBeUndefined()
  })
})

describe('renaming a team', () => {
  it('writes the new name on every shape and zone that carries the old one in any spelling, in every diagram', () => {
    const { doc } = threeTeams()
    renameTeam(doc, 'PLATFORM', 'Core')
    expect([doc.nodes.intake, doc.nodes.agent, doc.nodes.holder].map((node) => node.factory?.facts?.team)).toEqual(['Core', 'Core', 'Core'])
    renameTeam(doc, 'security', 'Trust')
    expect(doc.diagrams?.inner.nodes.step2.factory?.facts?.team).toBe('Trust')
    expect(teamsOf(doc, readFactory(doc)).list.map((team) => team.name)).toEqual(['Core', 'Trust', 'Operations'])
  })

  it('joins two teams where the new name is another team’s', () => {
    const { doc } = threeTeams()
    renameTeam(doc, 'Operations', 'Security')
    expect(teamsOf(doc, readFactory(doc)).list.map((team) => `${team.name} ${team.count}`)).toEqual(['Platform 4', 'Security 6'])
  })

  it('reaches the diagram underneath while a diagram inside is open', () => {
    const { doc } = threeTeams()
    const inner = doc.diagrams?.inner
    if (!inner) throw new Error('the fixture has a diagram inside')
    const { layers, groundLayerId, nodes, edges, views } = doc
    const open = { ...doc, ...inner, openDiagramId: 'inner', trail: [{ layers, groundLayerId, nodes, edges, views, diagramId: null, viaNodeId: 'holder' }] }
    renameTeam(open, 'Security', 'Trust')
    expect(open.nodes.step2.factory?.facts?.team).toBe('Trust')
    expect(open.trail[0].nodes.reviewer.factory?.facts?.team).toBe('Trust')
  })
})
