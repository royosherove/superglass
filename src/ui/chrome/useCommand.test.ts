import { describe, expect, it } from 'vitest'
import { registerCommands } from '../../commands/registry'
import { commandSnapshot } from './useCommand'

describe('commandSnapshot', () => {
  it('reports an unknown id as unregistered and disabled, without throwing', () => {
    expect(commandSnapshot('test.chrome.nobody')).toEqual({
      id: 'test.chrome.nobody',
      registered: false,
      title: undefined,
      chord: undefined,
      enabled: false,
      checked: undefined,
    })
  })

  it('reads title, primary chord, enabled and checked from the registry', () => {
    let on = false
    let allowed = true
    registerCommands([
      {
        id: 'test.chrome.toggle',
        title: 'Test toggle',
        group: 'View',
        keys: ['Shift+G', 'Mod+G'],
        run: () => {},
        enabled: () => allowed,
        checked: () => on,
      },
    ])
    expect(commandSnapshot('test.chrome.toggle')).toEqual({
      id: 'test.chrome.toggle',
      registered: true,
      title: 'Test toggle',
      chord: 'Shift+G',
      enabled: true,
      checked: false,
    })
    on = true
    allowed = false
    expect(commandSnapshot('test.chrome.toggle')).toMatchObject({ enabled: false, checked: true })
  })

  it('hands back the same object until something about the command changes', () => {
    let on = false
    registerCommands([{ id: 'test.chrome.stable', title: 'Stable', group: 'View', run: () => {}, checked: () => on }])
    const first = commandSnapshot('test.chrome.stable')
    expect(commandSnapshot('test.chrome.stable')).toBe(first)
    on = true
    const second = commandSnapshot('test.chrome.stable')
    expect(second).not.toBe(first)
    expect(commandSnapshot('test.chrome.stable')).toBe(second)
  })

  it('notices a command that is registered later, or replaced', () => {
    const before = commandSnapshot('test.chrome.late')
    expect(before.registered).toBe(false)
    registerCommands([{ id: 'test.chrome.late', title: 'Late', group: 'File', run: () => {} }])
    expect(commandSnapshot('test.chrome.late')).toMatchObject({ registered: true, title: 'Late', enabled: true })
    registerCommands([{ id: 'test.chrome.late', title: 'Later', group: 'File', run: () => {} }])
    expect(commandSnapshot('test.chrome.late').title).toBe('Later')
  })

  it('treats a command whose state functions throw as disabled and not a toggle', () => {
    registerCommands([
      {
        id: 'test.chrome.broken',
        title: 'Broken',
        group: 'Edit',
        run: () => {},
        enabled: () => {
          throw new Error('boom')
        },
        checked: () => {
          throw new Error('boom')
        },
      },
    ])
    expect(commandSnapshot('test.chrome.broken')).toMatchObject({ registered: true, enabled: false, checked: undefined })
  })
})
