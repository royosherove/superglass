import { afterEach, describe, expect, it } from 'vitest'
import { cfnTypes } from '../../model/cfn'
import { useUI } from '../../store/uiStore'
import { commandMeta } from '../meta'
import { allCommands, getCommand, onCommandsChanged } from '../registry'
import { cfnTypeCommands, layCfnTypeCommands } from './insertCfn'

const LAMBDA_FUNCTION = 'insert.concept.AWS::Lambda::Function'

describe("CloudFormation's resource types as commands", () => {
  afterEach(() => useUI.getState().setTool('select'))

  // First of the file: nothing has laid them yet.
  it('are not made before they are laid, and are laid once, hidden, in one registration', () => {
    expect(cfnTypeCommands()).toEqual([])
    expect(getCommand(LAMBDA_FUNCTION)).toBeUndefined()
    let told = 0
    const stop = onCommandsChanged(() => told++)
    layCfnTypeCommands()
    layCfnTypeCommands()
    stop()
    expect(told).toBe(1)
    const registered = allCommands().filter((command) => command.id.includes('::'))
    expect(registered).toHaveLength(1843)
    expect(registered.filter((command) => !command.hidden)).toEqual([])
    expect(cfnTypeCommands().map(({ command }) => command.id)).toEqual(cfnTypes().map(({ type }) => `insert.concept.${type}`))
  })

  it("each is named by its label, says AWS's own name of the type and goes by it, and arms its shape", () => {
    layCfnTypeCommands()
    const type = cfnTypeCommands().find(({ command }) => command.id === LAMBDA_FUNCTION)
    expect(type?.command).toMatchObject({ title: 'Lambda Function', group: 'Insert' })
    // The list is handed the command as a row shows it; the registry holds it hidden.
    expect(type?.command.hidden).toBeUndefined()
    expect([type?.name, type?.words]).toEqual(['aws::lambda::function', ' lambda function'])
    expect(commandMeta(LAMBDA_FUNCTION)).toMatchObject({ hint: 'AWS::Lambda::Function', names: ['AWS::Lambda::Function'] })
    getCommand(LAMBDA_FUNCTION)?.run()
    expect(useUI.getState().placing).toMatchObject({ concept: 'AWS::Lambda::Function' })
    expect(type?.command.checked?.()).toBe(true)
  })
})
