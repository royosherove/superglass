// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { notOpenAgain } from '../../docTabs/words'

/*
 * The hearer of the simple UI's place line as a page begins on a workspace diagram. Such a page starts on the
 * drawing this browser kept, and the diagram its address names takes the stage a moment later: that is the
 * page beginning, not a person going to another drawing, so what the app has said by then stays where it
 * stands. A hearer starts once in a page: each case loads the modules anew, at the address it names.
 */

/** What a page says as it starts in its own turn, before the line listens: a kept drawing that was repaired, a tab whose diagram this browser no longer has. */
const BEFORE_THE_LINE = ['Restored your diagram. 2 problems were repaired.', notOpenAgain(['browser'])]
/** What the tabs say when the workspace has answered for them, in the forms that are left: no answer, two tabs, one tab. */
const NOT_AGAIN = notOpenAgain(['workspace'])
const AFTER_IT = [notOpenAgain(['unanswered']), notOpenAgain(['workspace', 'workspace']), NOT_AGAIN]

/** The end of the turn that runs: the hearer's own count moves on. */
const turn = () => new Promise<void>((resolve) => queueMicrotask(resolve))

/** A page in the simple UI at `address`, its stores and hearer loaded anew and not started yet. */
async function pageAt(address: string) {
  vi.resetModules()
  window.history.replaceState(null, '', address)
  localStorage.clear()
  const { useUI } = await import('../../store/uiStore')
  const { useDoc } = await import('../../store/docStore')
  const { useRemote } = await import('../../remote/status')
  const { createDocument } = await import('../../model/defaults')
  const { startShell } = await import('../../store/shellChoice')
  const { folderHasCome } = await import('../chrome/leanStands')
  const { startHearer, useSaid } = await import('./hearer')
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null })
  startShell('lean')
  const said = () => useSaid.getState().said
  return {
    say: (words: string) => useUI.getState().toast(words),
    /** The folder comes: the hearer starts and the line speaks. */
    listen: () => {
      startHearer()
      folderHasCome()
    },
    /** The workspace gives the diagram `id` to the stage, as it does when the page opens it. */
    workspaceLays: (id: string) => {
      useRemote.setState({ connected: true, documentId: id, state: 'loading' })
      useDoc.getState().setDocument(createDocument(id))
      useRemote.setState({ state: 'saved', revision: 1 })
    },
    linked: (id: string) => useRemote.setState({ connected: true, documentId: id, state: 'saved', revision: 1 }),
    /** The words that stand at the right of the line; null where nothing stands. */
    right: () => said().rows.find((row) => row.key === said().standing?.key)?.asSaid ?? null,
    rows: () => said().rows.map((row) => `${row.asSaid} x${row.times}`),
    held: () => useUI.getState().toasts.map((one) => one.message),
  }
}

afterEach(() => window.history.replaceState(null, '', '/'))

describe('the hearer of the place line as a page begins on a workspace diagram', () => {
  it('keeps at the right what the app said before the diagram of the address took the stage, raised before the line listened or after: each said once, the newest standing, every one a row of “Said earlier”, and the store still holds what stands', async () => {
    const page = await pageAt('/?doc=alpha')
    for (const words of BEFORE_THE_LINE) page.say(words)
    page.listen()
    expect(page.right()).toBe(BEFORE_THE_LINE[1])
    for (const words of AFTER_IT) {
      await turn()
      page.say(words)
    }
    expect(page.right()).toBe(NOT_AGAIN)
    await turn()
    page.workspaceLays('alpha')
    await turn()
    expect([page.right(), page.rows()]).toEqual([NOT_AGAIN, [...BEFORE_THE_LINE, ...AFTER_IT].map((words) => `${words} x1`)])
    expect(page.held()).toContain(NOT_AGAIN)
  })

  it('takes what stands off the line for every drawing that comes to the front after that one, the same workspace diagram opened again too: the page begins once', async () => {
    const page = await pageAt('/?doc=alpha')
    page.listen()
    page.workspaceLays('alpha')
    await turn()
    page.say(NOT_AGAIN)
    await turn()
    page.workspaceLays('alpha')
    expect(page.right()).toBeNull()
  })

  it('takes what stands off the line for a workspace diagram that the address does not name: a person opened it', async () => {
    const page = await pageAt('/')
    page.listen()
    page.say(NOT_AGAIN)
    await turn()
    page.workspaceLays('alpha')
    expect(page.right()).toBeNull()
  })

  it('finds the page begun where it starts later, with the diagram of the address on the stage already: the next drawing in front takes what stands off the line', async () => {
    const page = await pageAt('/?doc=alpha')
    page.linked('alpha')
    page.listen()
    page.say(NOT_AGAIN)
    await turn()
    page.workspaceLays('alpha')
    expect(page.right()).toBeNull()
  })
})
