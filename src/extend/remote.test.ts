import { afterEach, describe, expect, it, vi } from 'vitest'
import { WorkspaceShelf } from './remote'
import { noSuchExtension } from './shelf'

/*
 * The page's shelf, asked to change an extension under an id that can be no part of an address: it answers as
 * the server answers an extension that is not there, and asks the server nothing.
 */

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('a change asked of the page\'s shelf under an id of dots or of no text', () => {
  it.each([['.'], ['..'], ['...'], ['']])('%j: every change is answered as an extension that is not there, and nothing is asked', async (id) => {
    const asked = vi.fn()
    vi.stubGlobal('fetch', asked)
    const shelf = new WorkspaceShelf('a tab', async () => ({ ok: false, problems: ['Not read in this row.'] }))
    const notThere = { ok: false, status: 404, error: noSuchExtension(id, []) }
    expect(await shelf.setState(id, { on: false }, 'person')).toEqual(notThere)
    expect(await shelf.remove(id, 'person')).toEqual(notThere)
    expect(await shelf.putBack(id)).toEqual(notThere)
    expect(await shelf.putNewer(id)).toEqual(notThere)
    expect(asked).not.toHaveBeenCalled()
  })

  it('a change under an id that is a name is asked of that id\'s own route', async () => {
    const asked = vi.fn(async (_address: string) => new Response(JSON.stringify({ error: 'There is no extension "x-tides". Extensions: none.' }), { status: 404 }))
    vi.stubGlobal('fetch', asked)
    const shelf = new WorkspaceShelf('a tab', async () => ({ ok: false, problems: ['Not read in this row.'] }))
    expect(await shelf.remove('x-tides', 'person')).toEqual({ ok: false, status: 404, error: 'There is no extension "x-tides". Extensions: none.' })
    expect(asked.mock.calls.map(([address]) => address)).toEqual(['/api/extensions/x-tides'])
  })
})
