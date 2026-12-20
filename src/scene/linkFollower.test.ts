import { describe, expect, it, vi } from 'vitest'
import { loadedWith } from '../testing/imports'
import { addressesAreAskedBy, askAboutAddress, followLinkOf, linksAreFollowedBy } from './linkFollower'

describe('who follows the link of a Diagram shape', () => {
  const node = { linkedDiagram: 'payments.superglass.json' }

  it('is nobody until someone is said: nothing happens', async () => {
    vi.resetModules()
    const untold = await import('./linkFollower')

    await expect(untold.followLinkOf(node)).resolves.toBeUndefined()
  })

  it('is whoever was said last, and is handed the shape', async () => {
    const first = vi.fn(async () => undefined)
    const last = vi.fn(async () => undefined)
    linksAreFollowedBy(first)
    linksAreFollowedBy(last)

    await followLinkOf(node)

    expect([first.mock.calls, last.mock.calls]).toEqual([[], [[node]]])
  })
})

describe('who asks a person about a link that is an address of the web', () => {
  it('is whoever was said last, and is handed the address and the shape that was pressed', () => {
    const address = { address: 'https://diagrams.example/d.json', host: 'diagrams.example' }
    const first = vi.fn()
    const last = vi.fn()
    addressesAreAskedBy(first)
    addressesAreAskedBy(last)

    askAboutAddress(address, 'sheet')

    expect([first.mock.calls, last.mock.calls]).toEqual([[], [[address, 'sheet']]])
  })
})

describe('what going into a diagram loads', () => {
  it('nothing of the tabs, nothing of the link to the workspace: a run and a connector’s card load it too', () => {
    const { files } = loadedWith('src/scene/diagramTransition.ts')

    expect(files.filter((file) => file.startsWith('src/ui/docTabs/') || file.startsWith('src/remote/'))).toEqual([])
  })
})
