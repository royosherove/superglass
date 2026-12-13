// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { NameChip } from './NameChip'

let host: HTMLDivElement
let root: Root

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const drawn = (name: string): HTMLElement => {
  act(() => root.render(<p>Pack <NameChip name={name} /> came</p>))
  return host.querySelector('p')!
}

describe('a name that a stranger wrote, in a sentence of the app', () => {
  it('is the whole text of one chip, and is read between two curly marks that stand beside the chip', () => {
    const line = drawn('Hello pack')
    expect([...line.querySelectorAll('.k-namechip')].map((chip) => chip.textContent)).toEqual(['Hello pack'])
    expect([...line.querySelectorAll('.k-namechip-mark')].map((mark) => mark.textContent)).toEqual(['“', '”'])
    expect(line.textContent).toBe('Pack “Hello pack” came')
  })

  it('stays the text it is where it is written as markup, and keeps its blanks', () => {
    const line = drawn('<b>a</b>   <img src=x onerror=alert(1)>')
    expect(line.querySelector('.k-namechip')!.textContent).toBe('<b>a</b>   <img src=x onerror=alert(1)>')
    expect(line.querySelectorAll('b, img')).toHaveLength(0)
  })

  it('is a name and nothing else: it takes no press and no keyboard, and nothing of the name becomes an attribute', () => {
    const line = drawn('Hello" title="pack')
    const parts = [...line.querySelectorAll('span')]
    expect(parts.map((part) => part.getAttributeNames())).toEqual([['class'], ['class'], ['class']])
    expect(line.querySelectorAll('button, a, input, [tabindex], [role], [title]')).toHaveLength(0)
  })
})
