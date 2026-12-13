// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { Dialog } from './Dialog'
import { dialogStands, onDialogs, oneDialogStands } from './focus'

describe('a dialog says when it comes and when it goes', () => {
  it('tells once it stands on the page and once it has left it, a second one over the first too, and the page says which', () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const told: boolean[] = []
    const alone: boolean[] = []
    onDialogs(() => told.push(dialogStands()))
    onDialogs(() => alone.push(oneDialogStands()))
    const draw = (titles: string[]): void => act(() => root.render(titles.map((title) => <Dialog key={title} open onClose={() => {}} title={title} />)))

    draw([])
    expect(told).toEqual([])
    draw(['First'])
    expect(told).toEqual([true])
    draw(['First', 'Second'])
    expect(told).toEqual([true, true])
    // The second has gone and the first still stands; then the last has gone.
    draw(['First'])
    expect(told).toEqual([true, true, true])
    draw([])
    expect(told).toEqual([true, true, true, false])
    // Whether it is the only one on the page, at each telling.
    expect(alone).toEqual([true, false, true, false])

    act(() => root.unmount())
    host.remove()
  })
})
