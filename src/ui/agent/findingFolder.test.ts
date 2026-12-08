// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs/index'
import { paletteRows } from '../../commands/palette/model'
import { commandHint } from '../../commands/meta'
import { allCommands, getCommand } from '../../commands/registry'
import { useUI } from '../../store/uiStore'

/**
 * Finding the command that goes to the folder the agent works in (docs/agent.md, "The folder the agent works
 * in") in the list of commands: where it stands for the words a person types, by the list's own ranking and
 * with every command of the app registered, the shapes of the library among them. The words that are taught
 * are "choose folder"; "folder", typed whole, is the title of a shape and still arms that shape.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

beforeAll(() => {
  registerAllCommands()
})

const FOLDER = 'agent.chooseFolder'
const CHAT = ['agent.chat', 'agent.newChat', 'agent.stop']
const THREE = ['agent.chooseAgent', 'agent.chooseModel', 'agent.chooseEffort']

/** The ids of the commands the list shows for what was typed, best first. */
function found(query: string): string[] {
  return paletteRows(allCommands(), query).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
}

describe.each(['factory', 'basic'] as const)('the command of the agent\'s folder in the list of commands (%s)', (appMode) => {
  beforeAll(() => useUI.setState({ appMode }))

  it('is there, in the Agent group, after the three that choose what answers, with no chord of its own', () => {
    const command = getCommand(FOLDER)
    expect(command?.title).toBe('Agent: choose the folder')
    expect(commandHint(FOLDER)).toBe('Opens the Agent tab on the folder the agent is started in')
    expect(command?.group).toBe('Agent')
    expect(command?.keys ?? []).toEqual([])
    expect(command?.hidden ?? false).toBe(false)
    const ids = allCommands().map((item) => item.id)
    expect(ids.indexOf(FOLDER)).toBe(ids.indexOf('agent.chooseEffort') + 1)
  })

  it('the words that are taught, "choose folder", lead with it, and so does "agent folder"', () => {
    expect(found('choose folder')).toEqual([FOLDER])
    expect(found('Choose folder')[0]).toBe(FOLDER)
    expect(found('agent folder')[0]).toBe(FOLDER)
  })

  it('"folder", typed whole, still leads with the shape "Folder", as it always did; the command is the next row', () => {
    for (const word of ['folder', 'Folder']) {
      const first = paletteRows(allCommands(), word)[0]
      expect(first.type === 'command' && first.command.title, word).toBe('Folder')
      expect(found(word)[0], word).toBe('insert.concept.folder')
      expect(found(word).indexOf(FOLDER), word).toBeGreaterThan(0)
      expect(found(word).indexOf(FOLDER), word).toBeLessThan(6)
    }
  })

  it('is found by what it is about: "codebase" leads with it by its own word; "directory" leads with the shape "Folder", as before, with it the next row; "repository" leads with the shape of that name, as before', () => {
    // On main "directory" led with the shape "Folder" (the word is in that shape's second line): it does again,
    // and the command, which has the word for its own, stands right under it (Enter on "directory" must not end
    // in a sentence that this server takes no folder). "codebase" led with "AWS Bedrock Knowledge Bases"
    // alone (a near word): it is a word of this command now, and a command's own word leads.
    expect(found('directory').slice(0, 2)).toEqual(['insert.concept.folder', FOLDER])
    expect(found('codebase')).toEqual([FOLDER])
    // The owner's own words for it, and the usual ones: each leads with the command, "directory" being its word.
    for (const words of ['start directory', 'working directory', 'set the start directory']) expect(found(words)[0], words).toBe(FOLDER)
    expect(found('checkout')).toContain(FOLDER)
    expect(found('cwd')).toContain(FOLDER)
    expect(found('repository').slice(0, 3)).toEqual(['insert.concept.repo', 'insert.concept.aws-serverless-application-repository', 'insert.concept.aws-codeartifact'])
    expect(found('repository')).not.toContain(FOLDER)
  })

  it('takes no row from the three that choose the agent, its model and its effort, nor from the chat\'s own', () => {
    // Its title begins "Agent", so "agent" finds it: after the chat's three and the three that choose what answers.
    expect(found('agent')).toContain(FOLDER)
    // And "choose agent" finds it by its title's words. Wherever it is found beside one of those six, it stands after it.
    for (const words of ['agent', 'agents', 'model', 'effort', 'choose agent', 'choose model', 'choose effort', 'agent settings', 'agent model effort', 'switch agent', 'which agent', 'opus', 'thinking']) {
      const list = found(words)
      if (!list.includes(FOLDER)) continue
      for (const id of [...CHAT, ...THREE].filter((other) => list.includes(other))) expect(list.indexOf(id), `${words}: ${id}`).toBeLessThan(list.indexOf(FOLDER))
    }
    // None of the words the three are ranked by alone is a word of this command.
    for (const words of ['agents', 'model', 'effort', 'agent settings', 'agent model effort', 'switch agent', 'which agent', 'opus', 'thinking']) expect(found(words), words).not.toContain(FOLDER)
    expect(found('agent settings').slice(0, 3)).toEqual(THREE)
  })
})
