// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { key, mount, type, unmountAll } from '../factory/build/panel/testkit'
import { LabelField } from './fields'

afterEach(unmountAll)

describe('the field of a name while an input method puts a word together', () => {
  it('keeps nothing on the Enter that ends the word, marked as composing or by key code 229; the Enter after it keeps the name', () => {
    const onCommit = vi.fn()
    const field = mount(<LabelField value="" onCommit={onCommit} placeholder="Name" />).querySelector('textarea')!
    type(field, 'にほん')
    for (const ofInputMethod of [{ isComposing: true }, { keyCode: 229 }]) key(field, 'Enter', ofInputMethod)
    expect(onCommit).not.toHaveBeenCalled()
    key(field, 'Enter')
    expect(onCommit).toHaveBeenCalledWith('にほん')
  })
})
