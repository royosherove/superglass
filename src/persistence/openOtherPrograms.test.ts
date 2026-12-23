// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { barGoes } from './converting'
import { showPicked } from './files'

const ENDINGS = ['.fbx', '.dae', '.usd', '.usda', '.usdc', '.usdz', '.blend']
const MADE = '#usda 1.0\ndef Xform "Crate"\n{\n}\n'

/** What Open diagram says of a made text under a name, and whether a diagram was opened. */
async function opened(name: string): Promise<{ opened: boolean; said: string[]; tones: string[] }> {
  useUI.setState({ toasts: [] })
  const was = await showPicked({ file: new File([MADE], name, { type: '' }), handle: null })
  const { toasts } = useUI.getState()
  return { opened: was, said: toasts.map((toast) => toast.message.replaceAll(name, 'THE NAME')), tones: toasts.map((toast) => toast.tone) }
}

beforeEach(() => {
  barGoes()
  const doc = createDocument('Test')
  useDoc.setState({ doc })
  useUI.setState({ appMode: 'basic', activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
})

describe('File, Open diagram with a file of another 3D program', () => {
  it('reads its text as the diagram that it may be and says what it says of a name that tells nothing, to the letter', async () => {
    const open = useDoc.getState().doc
    const plain = await opened('crate.made')
    expect([plain.opened, plain.said.length]).toEqual([false, 1])
    for (const ending of ENDINGS) expect([ending, await opened(`crate${ending}`)]).toEqual([ending, plain])
    expect(useDoc.getState().doc).toBe(open)
  })
})
