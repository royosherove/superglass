// @vitest-environment jsdom
import { act, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handNow } from '../../remote/hand'
import { useUI } from '../../store/uiStore'
import { DialogsRegion } from './DialogsRegion'
import { keepPressed } from './pressed'
import { NOT_OPENED, RELOAD_PAGE } from './versionNow'

/** The region of the dialogs in a page whose files are being replaced: a dialog that is fetched for the first time is not there. */

const Missing = lazy(() => Promise.reject<{ default: () => null }>(new TypeError('Failed to fetch dynamically imported module')))

/** Two dialogs as the app has them: one whose file is gone, and one that was fetched before. */
function Dialogs({ broken = false }: { broken?: boolean }) {
  const dialog = useUI((s) => s.dialog)
  if (broken) throw new Error('a menu of the region')
  return (
    <>
      {dialog === 'extensions' && (
        <Suspense fallback={null}>
          <Missing />
        </Suspense>
      )}
      {dialog === 'export' && <p role="dialog">Export</p>}
    </>
  )
}

let host: HTMLDivElement
let root: Root
const show = (broken = false): Promise<void> => act(async () => root.render(<DialogsRegion><Dialogs broken={broken} /></DialogsRegion>))
const opens = (dialog: 'extensions' | 'export'): Promise<void> => act(async () => useUI.getState().openDialog(dialog))
const messages = () => useUI.getState().toasts.map(({ message, action }) => ({ message, action }))

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  useUI.setState({ dialog: null, toasts: [] })
  keepPressed(null)
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a dialog whose files cannot be fetched', () => {
  it('is closed, so that nothing holds the load of the page back; what it says has the button that loads the page', async () => {
    await show()
    await opens('extensions')
    expect([useUI.getState().dialog, handNow()]).toEqual([null, 'free'])
    expect(messages()).toEqual([{ message: NOT_OPENED.otherwise, action: RELOAD_PAGE }])
    expect(host.querySelector('[role=alert]')).toBeNull()
  })

  it('in the page that was pressed says that it opens after the update', async () => {
    keepPressed({ version: '2.0.0', then: [] })
    await show()
    await opens('extensions')
    expect(messages()).toEqual([{ message: NOT_OPENED.updating, action: undefined }])
  })

  it('leaves the other dialogs working, and says the same when it is opened once more', async () => {
    await show()
    await opens('extensions')
    await opens('export')
    expect(host.querySelector('[role=dialog]')?.textContent).toBe('Export')
    await opens('extensions')
    expect(useUI.getState().dialog).toBeNull()
    expect(host.querySelector('[role=alert]')).toBeNull()
  })
})

it('a part of the region that fails with no dialog open is shown as every region shows it, and is not drawn again and again', async () => {
  await show(true)
  expect(host.querySelector('[role=alert]')?.textContent).toContain('Dialogs stopped working')
  expect(messages()).toEqual([])
})
