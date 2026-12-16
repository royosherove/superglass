// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { convert } from '../../persistence/converting'
import type { Conversion } from '../../persistence/converting'
import { ConvertingBar } from './ConvertingBar'

/**
 * The bar of a file that is being converted, as the stage draws it from the one place that knows of a
 * conversion: there only while one is, and read to a screen reader once.
 */

let host: HTMLDivElement
let root: Root
let reading: Conversion

const bar = () => host.querySelector('[data-testid="converting"]')
const label = () => host.querySelector('.k-progress__label')?.textContent
const percent = () => host.querySelector('.k-progress__value')?.textContent ?? null
/** The text of every region that a screen reader reads by itself. */
const readAloud = () => Array.from(host.querySelectorAll('[role="status"], [role="alert"], [aria-live]'), (region) => region.textContent)

const indeterminate = () => host.querySelector('.k-progress')?.classList.contains('is-indeterminate')

/** A file is taken: nothing of it is read yet. */
function taken(): void {
  act(() => void (reading = convert('plan.drawio', 'Converting “plan.drawio”', { frame: async () => undefined, rest: async () => undefined, now: () => 0 })))
}

/** A file is being read: its first report has come. */
async function begun(): Promise<void> {
  taken()
  await act(() => reading.tell({ label: 'Converting “plan.drawio”', value: 0 }))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<ConvertingBar />))
})

afterEach(async () => {
  await act(() => reading?.ends(false))
  act(() => root.unmount())
  host.remove()
})

describe('the bar of a file that is being converted', () => {
  it('leaves no element in a page where no file is converted, and none after a file that was not opened', async () => {
    expect(host.innerHTML).toBe('')
    await begun()
    expect(bar()).not.toBeNull()
    await act(() => reading.ends(false))
    expect(host.innerHTML).toBe('')
  })

  it('stands from the moment that a file is taken, before anything of it is read: its first words, which a screen reader is told, and activity with no per cent', () => {
    taken()
    expect([label(), percent(), indeterminate(), readAloud()]).toEqual(['Converting “plan.drawio”', null, true, ['Converting “plan.drawio”']])
  })

  it('is the bar of the kit with its words and its per cent, and shows activity with no per cent while the diagram is drawn', async () => {
    await begun()
    expect([label(), percent(), host.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')]).toEqual(['Converting “plan.drawio”', '0%', '0'])
    await act(() => reading.tell({ label: 'Converting “plan.drawio”: 12 shapes, 3 connectors', value: 0.45 }))
    expect([label(), percent()]).toEqual(['Converting “plan.drawio”: 12 shapes, 3 connectors', '45%'])
    await act(() => reading.tell({ label: 'Drawing the diagram of “plan.drawio”', value: null }))
    expect([label(), percent(), indeterminate()]).toEqual(['Drawing the diagram of “plan.drawio”', null, true])
  })

  it('tells a screen reader once that the file is being converted: from the first report of twenty to the last the text of the regions that are read by themselves changes at none', async () => {
    await begun()
    const first = readAloud()
    expect(first).toEqual(['Converting “plan.drawio”'])
    let changes = 0
    for (let report = 1; report <= 20; report++) {
      await act(() => reading.tell(report < 20 ? { label: `Converting “plan.drawio”: ${report} shapes`, value: report / 20 } : { label: 'Drawing the diagram of “plan.drawio”', value: null }))
      if (readAloud().join() !== first.join()) changes += 1
    }
    expect(changes).toBe(0)
    // The words that change stand in no such region.
    expect(host.querySelector('.k-progress')?.closest('[role="status"], [aria-live]')).toBeNull()
  })

  it('takes no press and no focus', async () => {
    await begun()
    expect(bar()!.querySelectorAll('button, a, input, [tabindex]')).toHaveLength(0)
  })
})
