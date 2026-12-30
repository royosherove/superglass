// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { bakery } from '../../api/testing/bakeryOfParts'
import { useDoc } from '../../store/docStore'
import { FigureMeaning } from './FigureMeaning'
import { NOTHING_SAID, TAKE_BACK } from './figureMeaningWords'

/** The row "It is a" of a figure of parts: what it is, said on a button, and the list that a press opens. */

let host: HTMLDivElement
let root: Root

const oven = () => useDoc.getState().doc.nodes.oven
const button = () => host.querySelector('button')!
const rowNamed = (name: string) => [...document.querySelectorAll('[role="option"]')].find((row) => row.querySelector('.pick__name')?.textContent === name)

/** The row as the options draw it for the oven: it follows the drawing. */
function Row() {
  const node = useDoc((s) => s.doc.nodes.oven)
  return <FigureMeaning node={node} />
}

async function open(): Promise<void> {
  await act(async () => {
    button().click()
    await import('./FigureMeaningBody')
    await new Promise((done) => setTimeout(done, 0))
  })
}

function press(target: Element): void {
  for (const type of ['pointerdown', 'click']) act(() => void target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true })))
}

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {}
  Element.prototype.hasPointerCapture = () => false
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().setDocument(bakery())
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Row />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the row "It is a" of a figure of parts', () => {
  it('says that nothing is said, and then what was chosen; the figure is drawn as it was', async () => {
    expect(button().textContent).toBe(NOTHING_SAID)
    const before = oven()
    await open()
    press(rowNamed('Service')!)
    expect(oven()).toEqual({ ...before, concept: 'service' })
    expect(button().textContent).toBe('Service')
  })

  it('is one step: Undo takes it back', async () => {
    const before = oven()
    await open()
    press(rowNamed('Service')!)
    act(() => useDoc.getState().undo())
    expect(oven()).toEqual(before)
  })

  it('offers no zone and no basic outline', async () => {
    await open()
    expect(rowNamed('Service')).toBeDefined()
    expect(rowNamed('Trust boundary')).toBeUndefined()
    expect(rowNamed('Rounded box')).toBeUndefined()
  })

  it('takes the word back again', async () => {
    act(() => useDoc.getState().sayWhatItIs(['oven'], 'service'))
    await open()
    press([...document.querySelectorAll('button')].find((one) => one !== button() && one.textContent === TAKE_BACK)!)
    expect(oven().concept).toBeUndefined()
    expect(oven().parts).toBeDefined()
  })
})
