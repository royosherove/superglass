// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ROW, STANDS_FOR_FACT } from '../../../aws'
import { drawing, id, RUNTIME_ARN } from '../../../aws/testkit'
import { FACTORY_LIMITS } from '../../../model/validate'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { enter, key, leave, mount, prepare, type, undoSteps, unmountAll } from '../../factory/build/panel/testkit'
import { askForRow } from './ask'
import { StandsForRow } from './StandsForRow'

/** The row "Stands for" (docs/live-aws.md, "The binding"), on the real document store. */

let host: HTMLElement
const show = (shape: string | null) => {
  host = mount(<StandsForRow shape={shape === null ? null : id(shape)} />)
}
const field = () => host.querySelector<HTMLInputElement>('input')!
const said = () => host.querySelector('.k-field__hint')!.textContent ?? ''
const fact = (shape: string) => useDoc.getState().doc.nodes[id(shape)].factory?.facts?.[STANDS_FOR_FACT]

beforeEach(() => {
  prepare()
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] } })
  useDoc.getState().setDocument(drawing({ agent: null, tool: 'tool:orders', twin: 'tool:orders', runtime: RUNTIME_ARN }))
})
afterEach(unmountAll)

describe('the row "Stands for"', () => {
  it('is named as the fact is, and says what to type on a shape that stands for nothing', () => {
    show('agent')
    expect(host.querySelector('.k-field__label')!.textContent).toBe('Stands for')
    expect(field().value).toBe('')
    expect(said()).toContain('Paste an ARN, or type one of: stack:, tag:, service:, host:, logs:, tool:, client')
  })

  it('keeps a pasted ARN on Enter in one undo step, says it in words and shows the last four digits of the account alone', () => {
    show('agent')
    const before = undoSteps()
    enter(field(), RUNTIME_ARN)
    expect(fact('agent')).toBe(RUNTIME_ARN)
    expect(undoSteps()).toBe(before + 1)
    expect(field().value).toBe('arn:aws:bedrock-agentcore:eu-west-1:…3333:runtime/support_agent-AbC123')
    expect(said()).toContain('AgentCore Runtime support_agent-AbC123, account …3333, eu-west-1')
    expect(host.textContent).not.toContain('111122223333')
    expect(host.innerHTML).not.toContain('111122223333')
  })

  it('refuses a text that is none of the forms in one sentence and keeps nothing of it', () => {
    show('agent')
    enter(field(), 'the orders API')
    expect(fact('agent')).toBeUndefined()
    expect(host.querySelector('[role="alert"]')!.textContent).toBe('This is not an ARN or one of: stack:, tag:, service:, host:, logs:, tool:, client')
    expect(field().getAttribute('aria-invalid')).toBe('true')
  })

  it('gives the fact back on Escape, whatever was typed', () => {
    show('runtime')
    field().focus()
    type(field(), 'tool:refunds')
    key(field(), 'Escape')
    leave(field())
    expect(fact('runtime')).toBe(RUNTIME_ARN)
    expect(field().value).toContain('…3333')
  })

  it('takes the binding off by Backspace in the empty field, and by a field left empty', () => {
    show('tool')
    field().focus()
    type(field(), '')
    key(field(), 'Backspace')
    expect(fact('tool')).toBeUndefined()
    enter(field(), 'tool:refunds')
    expect(fact('tool')).toBe('tool:refunds')
    enter(field(), '')
    expect(fact('tool')).toBeUndefined()
  })

  it('says its keys while the keyboard is in it', () => {
    show('tool')
    expect(said()).not.toContain(ROW.keys)
    act(() => field().focus())
    expect(said()).toContain('Enter keeps it. Escape gives it back. Backspace in the empty field takes it off.')
  })

  it('says on a shape whose binding another shape holds too that neither gets anything', () => {
    show('tool')
    expect(said()).toContain('2 shapes stand for it, so what AWS says of it goes to none of them.')
  })

  it('is greyed with several shapes selected: one shape at a time', () => {
    show(null)
    expect(field().disabled).toBe(true)
    expect(said()).toBe('One shape at a time')
  })

  it('cannot bind a shape whose map of facts is full, and says why', () => {
    const facts = Object.fromEntries(Array.from({ length: FACTORY_LIMITS.facts }, (_, index) => [`fact ${index}`, 'x']))
    useDoc.getState().updateNodes([id('agent')], () => ({ factory: { facts } }))
    show('agent')
    expect(field().disabled).toBe(true)
    expect(said()).toContain('This shape has 24 facts already: take one off to say what it stands for.')
  })

  it('takes the keyboard when it is asked for its shape, also when the ask came before the row', () => {
    askForRow(id('tool'))
    show('tool')
    expect(document.activeElement).toBe(field())
  })

  it('does not take the keyboard for an ask that no row answered in its second: a view with no row asked, and the row came later', () => {
    vi.useFakeTimers()
    try {
      askForRow(id('tool'))
      vi.advanceTimersByTime(1000)
    } finally {
      vi.useRealTimers()
    }
    show('tool')
    expect(document.activeElement).not.toBe(field())
  })
})
