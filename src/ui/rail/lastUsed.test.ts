import { beforeEach, describe, expect, it } from 'vitest'
import { useUI } from '../../store/uiStore'
import { BASIC_SHAPES } from './families'
import { forgetLastUsed, lastUsed, rememberUse } from './lastUsed'

beforeEach(() => {
  useUI.getState().setTool('select')
  forgetLastUsed()
})

describe('what was last used from each rail button', () => {
  it('starts empty and remembers one id per slot', () => {
    expect(lastUsed()).toEqual({})
    rememberUse('Agents', 'orchestrator')
    rememberUse('Agents', 'chief-of-staff')
    rememberUse('People', 'developer')
    expect(lastUsed()).toEqual({ Agents: 'chief-of-staff', People: 'developer' })
  })

  it('hands back the same object until something changes', () => {
    rememberUse('Agents', 'orchestrator')
    const before = lastUsed()
    rememberUse('Agents', 'orchestrator')
    expect(lastUsed()).toBe(before)
    rememberUse('Agents', 'ephemeral-agent')
    expect(lastUsed()).not.toBe(before)
  })

  it('takes note of a factory concept armed from anywhere, under its family', () => {
    useUI.getState().startPlacing({ concept: 'orchestrator' })
    expect(lastUsed()).toEqual({ Agents: 'orchestrator' })
    useUI.getState().startPlacing({ concept: 'developer' })
    expect(lastUsed()).toEqual({ Agents: 'orchestrator', People: 'developer' })
  })

  it('leaves the flow and architecture concepts to the library', () => {
    useUI.getState().startPlacing({ concept: 'database' })
    expect(lastUsed()).toEqual({})
  })

  it('takes note of a basic shape armed from anywhere, but not of pictures or artwork', () => {
    useUI.getState().startPlacing({ kind: 'diamond' })
    expect(lastUsed()).toEqual({ [BASIC_SHAPES]: 'diamond' })
    useUI.getState().startPlacing({ kind: 'image', imageSrc: 'data:image/png;base64,AAAA' })
    useUI.getState().startPlacing({ kind: 'art' })
    expect(lastUsed()).toEqual({ [BASIC_SHAPES]: 'diamond' })
  })

  it('keeps what it knows when the tool is put away', () => {
    useUI.getState().startPlacing({ concept: 'orchestrator' })
    useUI.getState().setTool('select')
    expect(lastUsed()).toEqual({ Agents: 'orchestrator' })
  })
})
