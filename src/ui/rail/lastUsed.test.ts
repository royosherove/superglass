import { beforeEach, describe, expect, it } from 'vitest'
import { useUI } from '../../store/uiStore'
import { BASIC_SHAPES } from './families'
import { forgetLastUsed, lastUsed, lastUsedByPack, lastUsedOf, rememberUse } from './lastUsed'
import { packGroups } from './packGroups'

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

describe('what was last used from each pack', () => {
  const pack = (name: string) => packGroups().find((one) => one.group === name)!

  it('takes note of a shape armed from anywhere under its pack, in a memory of its own beside the one by family: a shape of Kiro under Kiro there, under Harnesses here', () => {
    useUI.getState().startPlacing({ concept: 'kiro-cli' })
    expect(lastUsedByPack()).toEqual({ Kiro: 'kiro-cli' })
    expect(lastUsed()).toEqual({ Harnesses: 'kiro-cli' })
  })

  it('takes note of a shape of Flow or Architecture under its pack too, and of no basic shape and no service of AWS', () => {
    useUI.getState().startPlacing({ concept: 'database' })
    useUI.getState().startPlacing({ kind: 'diamond' })
    useUI.getState().startPlacing({ concept: 'aws-lambda' })
    expect(lastUsedByPack()).toEqual({ Architecture: 'database' })
  })

  it('hands back the same object until something changes, and forgets with the memory by family', () => {
    useUI.getState().startPlacing({ concept: 'c4-person' })
    const before = lastUsedByPack()
    useUI.getState().startPlacing({ concept: 'c4-person' })
    expect(lastUsedByPack()).toBe(before)
    forgetLastUsed()
    expect([lastUsedByPack(), lastUsed()]).toEqual([{}, {}])
  })

  it('answers for a pack the shape last used from it; until one is, what the family of its name remembers, where the pack holds that shape', () => {
    // A bar in use on its first day by pack: only the families remember.
    const families = { Agents: 'orchestrator', Harnesses: 'kiro-cli' }
    expect(lastUsedOf(pack('Agents'), {}, families)).toBe('orchestrator')
    // Kiro CLI is a shape of the pack Kiro: Harnesses does not hold it, and no family is named Kiro.
    expect(lastUsedOf(pack('Harnesses'), {}, families)).toBeUndefined()
    expect(lastUsedOf(pack('Kiro'), {}, families)).toBeUndefined()
    // Once the pack remembers, it answers.
    expect(lastUsedOf(pack('Agents'), { Agents: 'chief-of-staff' }, families)).toBe('chief-of-staff')
    expect(lastUsedOf(pack('Kiro'), { Kiro: 'kiro-cli' }, families)).toBe('kiro-cli')
  })
})
