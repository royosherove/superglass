// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dataUrl } from '../../files/base64'
import { addEntry, entry, factsOf } from '../../files/table'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { downloadFileOf } from './download'

const PDF = new TextEncoder().encode('%PDF-1.4\n%%EOF\n')
const doc = () => useDoc.getState().doc

/** A file shape on the stage whose file is inside the drawing (`inside`), or named by an entry that holds no bytes. */
function fileShape(inside: boolean, name = 'spec.pdf'): string {
  const facts = factsOf(PDF)
  const { files, id: file } = addEntry(doc().files, entry(name, facts, inside ? { data: dataUrl(facts.type, PDF) } : {}))!
  const id = useDoc.getState().addNode({ kind: 'image', layerId: doc().layers[0].id, label: 'Spec' })
  useDoc.getState().apply((draft) => {
    draft.files = files
    draft.nodes[id].file = file
  })
  return id
}

/** What the page saved: the name each download was given, and its blob. */
function saved(): Array<{ name: string; blob: Blob }> {
  const blobs = new Map<string, Blob>()
  const taken: Array<{ name: string; blob: Blob }> = []
  let next = 0
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => (blobs.set(`blob:test/${++next}`, blob), `blob:test/${next}`), revokeObjectURL: () => {} }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    taken.push({ name: this.download, blob: blobs.get(this.href)! })
  })
  return taken
}

beforeEach(() => {
  useDoc.getState().newDocument('Shop')
  useUI.setState({ toasts: [] })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('"Download the file" on a shape that names a file', () => {
  it('saves the file under its own name, as bytes of a type no browser draws', async () => {
    const taken = saved()
    await downloadFileOf(fileShape(true))
    expect(taken.map((one) => one.name)).toEqual(['spec.pdf'])
    expect(taken[0].blob.type).toBe('application/octet-stream')
    expect(taken[0].blob.size).toBe(PDF.length)
  })

  it('says that the file is not here where neither the drawing nor a server holds it, and saves nothing', async () => {
    const taken = saved()
    await downloadFileOf(fileShape(false))
    expect(taken).toEqual([])
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['File not here: “spec.pdf” is neither inside this drawing nor on the Superglass server.'])
  })

  it('says the name of a file that is not here as a sentence says a name: cut at 40 characters, and without a mark that turns the direction of the words after it', async () => {
    await downloadFileOf(fileShape(false, `invoice\u202egpj.exe\u202c\u2028${'a'.repeat(300)}.txt`))
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([`File not here: “invoicegpj.exe${'a'.repeat(25)}…” is neither inside this drawing nor on the Superglass server.`])
  })

  it('does nothing for a shape that names no file', async () => {
    const taken = saved()
    const id = useDoc.getState().addNode({ kind: 'box', layerId: doc().layers[0].id })
    await downloadFileOf(id)
    expect(taken).toEqual([])
    expect(useUI.getState().toasts).toEqual([])
  })
})
