// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { CONCEPTS } from '../../model/defaults'
import { itByTheClock, quickestOf } from '../../testing/time'
import { filterSections, shortcutSections } from '../cheatsheet/model'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, getCommand } from '../registry'
import { commandDefs, registerAllCommands } from './index'
import { resetApp } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(() => {
  registerAllCommands()
  resetApp()
})

/** The ids of the commands the palette lists for a query, best first. */
function found(query: string): string[] {
  return paletteRows(allCommands(), query)
    .filter((row): row is PaletteItem => row.type === 'command')
    .map((row) => row.command.id)
}

describe('the concept catalogue in the palette', () => {
  it('has a command for each of the hundred and more concepts, with ids that do not clash', () => {
    expect(CONCEPTS.length).toBeGreaterThan(100)
    const ids = CONCEPTS.map((c) => `insert.concept.${c.id}`)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(getCommand(id), id).toBeDefined()
  })

  it('puts a concept first when its name is typed', () => {
    expect(found('bedrock')[0]).toBe('insert.concept.bedrock')
    expect(found('slack')[0]).toBe('insert.concept.slack')
    expect(found('webhook')[0]).toBe('insert.concept.webhook')
    expect(found('claude code')[0]).toBe('insert.concept.claude-code')
    expect(found('github actions')[0]).toBe('insert.concept.github-actions')
  })

  it('lists a family of concepts together, ahead of anything that only mentions the word', () => {
    const rows = found('kiro')
    const family = rows.filter((id) => id.startsWith('insert.concept.kiro-'))
    expect(family).toEqual(expect.arrayContaining(['cli', 'ide', 'power', 'web', 'crew', 'mobile', 'vscode', 'acp'].map((one) => `insert.concept.kiro-${one}`)))
    expect(rows.slice(0, family.length)).toEqual(family)
    expect(found('kiro cli')[0]).toBe('insert.concept.kiro-cli')
  })

  it('finds a concept while its name is still being typed', () => {
    expect(found('bedr')[0]).toBe('insert.concept.bedrock')
    expect(found('webh')[0]).toBe('insert.concept.webhook')
    expect(found('sla')[0]).toBe('insert.concept.slack')
    expect(found('kir')[0]).toMatch(/^insert\.concept\.kiro-/)
  })

  it('finds a concept by what is written on the shape and by the short name in its id', () => {
    expect(found('sms')[0]).toBe('insert.concept.sms')
    expect(found('e2e')[0]).toBe('insert.concept.e2e-tests')
    expect(found('rag')[0]).toBe('insert.concept.rag-db')
    expect(found('mcp')[0]).toBe('insert.concept.mcp-server')
  })

  // One search for every concept of the catalogue: some twenty seconds on a quiet machine, so it has a bound of its own.
  it('finds every concept by its own name, at or near the top', () => {
    for (const concept of CONCEPTS) {
      const top = found(concept.name).slice(0, 3)
      expect(top, concept.name).toContain(`insert.concept.${concept.id}`)
    }
  }, 180_000)

  it('still puts the plain shapes and the everyday commands first for their names', () => {
    expect(found('diamond')[0]).toBe('insert.diamond')
    expect(found('undo')[0]).toBe('edit.undo')
    expect(found('zoom to fit')[0]).toBe('view.fit')
    expect(found('dive')[0]).toBe('view.dive')
    expect(found('focus').slice(0, 2)).toEqual(['layer.solo', 'layer.focus'])
  })

  it('finds the switch that reveals lower layers by the words people use for it', () => {
    expect(found('reveal')[0]).toBe('view.reveal')
    expect(found('fog of war')[0]).toBe('view.reveal')
    expect(found('appear')[0]).toBe('view.reveal')
    expect(found('lower layers')[0]).toBe('view.reveal')
    expect(found('layers appear into view')[0]).toBe('view.reveal')
    expect(found('zoom in deep enough')[0]).toBe('view.reveal')
    // Next to the dive it goes with, when the layers are what is asked for.
    expect(found('zoom through layers').slice(0, 2).sort()).toEqual(['view.dive', 'view.reveal'])
    expect(found('fade layers')[0]).toBe('view.dive')
  })

  it('finds adding artwork by what it is made from and what it makes', () => {
    expect(found('artwork')[0]).toBe('insert.artwork')
    expect(found('svg file')[0]).toBe('insert.artwork')
    expect(found('add svg')[0]).toBe('insert.artwork')
    // "svg" alone is first of all the format to export to; adding one comes right with it.
    expect(found('svg').slice(0, 3)).toContain('insert.artwork')
    expect(found('icon')).toContain('insert.artwork')
    // A picture that stays a picture is still the image command.
    expect(found('image')[0]).toBe('insert.image')
  })

  it('finds the diagram commands by the words people use for them', () => {
    expect(found('explode')[0]).toBe('diagram.open')
    expect(found('open the diagram inside')).toContain('diagram.open')
    expect(found('collapse')).toContain('diagram.close')
    expect(found('main diagram')[0]).toBe('diagram.root')
    expect(found('same colour')[0]).toBe('diagram.applySimilar.colour')
    expect(found('same text')[0]).toBe('diagram.applySimilar.text')
    expect(found('same type')[0]).toBe('diagram.applySimilar.type')
    expect(found('same shape')[0]).toBe('diagram.applySimilar.shape')
    expect(found('create diagram')).toContain('diagram.create')
  })
})

describe('speed with the whole catalogue', () => {
  // Budgets are many times what these take on a laptop: they are there to catch an accidental quadratic, not to time.
  itByTheClock('builds and registers every command quickly', () => {
    expect(allCommands().length).toBeGreaterThan(300)
    expect(quickestOf(5, () => commandDefs())).toBeLessThan(50)
    expect(quickestOf(5, () => registerAllCommands())).toBeLessThan(50)
  })

  itByTheClock('answers a palette query, and lists everything, quickly', () => {
    const commands = allCommands()
    // 120 ms for 866 commands (it was 60 for 528): AWS's services are commands of the
    // palette too, a query takes about twice as long, and on a server shared with a wave of engineers the old budget
    // was inside its reach (82 ms). On a laptop a query still takes a small part of it. THE BUDGET GROWS WITH THE
    // LIST, as that ruling grew it: 120 ms for each 866 commands (144 ms for the 1,038 of 30 November). Measured
    // that day on the wave's server, the quickest of five goings of "webhook" came in two heaps on main and on the
    // line alike, about 40 to 55 ms and about 105 to 125 ms, by the process that ran it: a fixed 120 was red in a
    // long check by a third of a millisecond with one command more than main. A list that
    // takes twice as long for each command it gains is still caught.
    const budget = Math.ceil((commands.length / 866) * 120)
    for (const query of ['b', 'be', 'bedrock', 'slack', 'webhook', 'kiro', 'agent loop', 'apply the diagram to shapes']) {
      expect(quickestOf(5, () => paletteRows(commands, query)), `${query} (the budget for ${commands.length} commands: ${budget} ms)`).toBeLessThan(budget)
    }
    expect(quickestOf(5, () => paletteRows(commands, ''))).toBeLessThan(30)
  })

  itByTheClock('builds and filters the cheat sheet quickly, and keeps concepts off it', () => {
    const commands = allCommands()
    expect(quickestOf(5, () => shortcutSections(commands))).toBeLessThan(30)
    const sections = shortcutSections(commands)
    expect(quickestOf(5, () => filterSections(sections, 'shift'))).toBeLessThan(30)
    // Concepts have no shortcuts, so the sheet stays one screen of keys however large the catalogue grows.
    const rows = sections.reduce((n, section) => n + section.rows.length, 0)
    // 180 (it was 160): the connectors, Unwrap and the fifth view brought chords
    // of their own; what the bound guards is the line above (no concept on the sheet), not a count of commands.
    // 190 (it was 180): the diagrams' tabs brought three rows of keys ("New tab", "Open diagram
    // in a new tab", "Go to an open diagram") and "Put in…" one, and with them the sheet has 180.
    // 195 since a shape's options open on Enter.
    // 200 since "Add a loop" has a key.
    // 202 since the reach of a shape is stepped through by two keys.
    expect(rows).toBeLessThan(202)
    expect(sections.flatMap((s) => s.rows).some((row) => row.key.startsWith('insert.concept.'))).toBe(false)
  })
})
