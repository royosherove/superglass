import { crc32, deflateRawSync } from 'node:zlib'
import type { Page } from '@playwright/test'

/**
 * What the browser files of the 3D model forms share: a zip made here, byte by byte; the shapes that stand; what
 * the app said; a file chosen with the keys; what a drawing keeps of it; and what is drawn of it, by its triangles
 * and by the colours of the page.
 */

/** A zip of these files, each deflated, as a program writes one. */
export function zipOf(entries: ReadonlyArray<readonly [name: string, text: string]>): Buffer {
  const body: Buffer[] = []
  const directory: Buffer[] = []
  let at = 0
  for (const [name, text] of entries) {
    const packed = deflateRawSync(Buffer.from(text))
    // What both an entry's own head and its line of the directory say: deflated, its check sum, its two sizes, its name's length.
    const said = Buffer.alloc(26)
    said.writeUInt16LE(20, 0)
    said.writeUInt16LE(8, 4)
    said.writeUInt32LE(crc32(text), 10)
    said.writeUInt32LE(packed.length, 14)
    said.writeUInt32LE(Buffer.byteLength(text), 18)
    said.writeUInt16LE(name.length, 22)
    const listed = Buffer.alloc(46)
    listed.writeUInt32LE(0x02014b50, 0)
    listed.writeUInt16LE(20, 4)
    said.copy(listed, 6)
    listed.writeUInt32LE(at, 42)
    directory.push(listed, Buffer.from(name))
    const head = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), said, Buffer.from(name)])
    body.push(head, packed)
    at += head.length + packed.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(Buffer.concat(directory).length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...body, ...directory, end])
}

export interface Stood {
  id: string
  kind: string
  label: string
  file?: string
  width: number
  depth: number
  height: number
}

export const shapes = (page: Page): Promise<Stood[]> =>
  page.evaluate(() => {
    const { nodes } = (window.__arch3d.useDoc.getState() as { doc: { nodes: Record<string, { id: string; kind: string; label: string; file?: string; size: { width: number; depth: number; height: number } }> } }).doc
    return Object.values(nodes).map((node) => ({ id: node.id, kind: node.kind, label: node.label, file: node.file, ...node.size }))
  })

/** Every sentence the app has said since `listen`, in the order it said them. */
export const saidSoFar = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { saidSoFar: string[] }).saidSoFar)

/** Begins to keep what the app says from now on: what is up already was said before. */
export async function listen(page: Page): Promise<void> {
  await page.evaluate(() => {
    type Said = { toasts: Array<{ message: string }> }
    const heard: string[] = ((window as unknown as { saidSoFar: string[] }).saidSoFar = [])
    const before = new Set((window.__arch3d.useUI.getState() as unknown as Said).toasts.map((toast) => toast.message))
    window.__arch3d.useUI.subscribe((state: Said) => {
      for (const { message } of state.toasts) if (!before.has(message) && !heard.includes(message)) heard.push(message)
    })
  })
}

/** Chooses a file with Insert, From a file, Any file…, as a person does with the keys. */
export async function choose(page: Page, name: string, buffer: Buffer, mimeType = 'model/3mf'): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => window.__arch3d.runCommand('insert.file'))])
  await chooser.setFiles([{ name, mimeType, buffer }])
}

/** What a drawing keeps of a shape's file. */
export const keptOf = (page: Page, file: string): Promise<{ name: string; bytes: number; triangles?: number; plain?: boolean; inside: boolean }> =>
  page.evaluate((name) => {
    const entry = (window.__arch3d.useDoc.getState() as { doc: { files: Record<string, { name: string; bytes: number; data?: string; solid?: { triangles: number; plain?: boolean } }> } }).doc.files[name]
    return { name: entry.name, bytes: entry.bytes, triangles: entry.solid?.triangles, plain: entry.solid?.plain, inside: entry.data !== undefined }
  }, file)

/** How many triangles of a shape's solid are drawn: none where it does not stand. */
export const trianglesDrawn = (page: Page, id: string): Promise<number> =>
  page.evaluate((nodeId) => {
    type Drawn = { geometry?: { getAttribute(name: string): { count: number } | undefined } }
    let triangles = 0
    window.__arch3d.bridge.root!.scene.getObjectByName(`node:${nodeId}`)?.traverse((object: unknown) => {
      const { geometry } = object as Drawn
      const colours = geometry?.getAttribute('color')
      // The solid is the one mesh of the shape that holds a colour and a normal for each of its corners.
      if (colours && geometry?.getAttribute('normal') && colours.count >= 72) triangles = colours.count / 3
    })
    return triangles
  }, id)

/** The mean red, green and blue of a small square of the page around a point of a shape: `across` to the right of the middle of its base, `up` above it. */
export async function colourAt(page: Page, id: string, across: number, up: number): Promise<{ red: number; green: number; blue: number }> {
  const at = await page.evaluate(
    ({ nodeId, across, up }) => {
      const { useDoc, bridge } = window.__arch3d
      const node = useDoc.getState().doc.nodes[nodeId] as { position: { x: number; z: number } }
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const v = camera.position.clone().set(node.position.x + across, up, node.position.z).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    },
    { nodeId: id, across, up },
  )
  const shot = await page.screenshot({ clip: { x: Math.round(at.x) - 3, y: Math.round(at.y) - 3, width: 6, height: 6 } })
  return page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 6
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, 6, 6)
    const mean = (channel: number): number => data.filter((_, n) => n % 4 === channel).reduce((sum, value) => sum + value, 0) / 36
    return { red: mean(0), green: mean(1), blue: mean(2) }
  }, shot.toString('base64'))
}

export const view = (page: Page, mode: '2d' | '3d'): Promise<unknown> => page.evaluate((to) => window.__arch3d.runCommand(`view.${to}`), mode)
