import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { applyOps, createFromOps } from '../src/api/ops'
import { FONT_LIMITS } from '../src/files/fontRead'
import { sha256 } from '../src/files/sha256'
import { madeTtf } from '../src/files/testing/fontMade'
import { BRAND_LIMITS } from '../src/look/brandRead'
import { CRUMB, file, HEAVY_PICTURE, SPOKE } from '../src/look/testing/brandsMadeUp'
import { startServer } from './app'
import type { RunningServer } from './app'
import { listBrands, putBrand, removeBrand, saveBrand, saveFont, showBrand } from './brandDoor'
import { brandFile, brandsOf } from './brands'
import { Workspace, WorkspaceError } from './workspace'

let root: string
let dir: string
let running: RunningServer
let made = 0

beforeAll(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'brand-door-'))
  dir = path.join(root, 'workspace')
  const appDir = path.join(root, 'app')
  mkdirSync(dir)
  mkdirSync(appDir)
  writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir, port: 0, appDir, watch: false })
})
afterAll(async () => {
  await running.close()
  rmSync(root, { recursive: true, force: true })
})
beforeEach(() => rmSync(path.join(dir, 'brands'), { recursive: true, force: true }))

interface Answer {
  status: number
  body: any
}

async function ask(method: string, address: string, body?: unknown): Promise<Answer> {
  const response = await fetch(`${running.url}${address}`, { method, ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
  return { status: response.status, body: JSON.parse(await response.text()) }
}

/** A folder of its own, with a workspace that no server serves. */
function folder(): Workspace {
  const at = path.join(root, `folder-${++made}`)
  mkdirSync(at)
  return new Workspace(at)
}

/** What a refusal says, with its code. */
async function refusal(run: () => unknown): Promise<string> {
  try {
    await run()
  } catch (error) {
    if (error instanceof WorkspaceError) return `${error.code}: ${error.message}`
    throw error
  }
  return 'nothing was refused'
}

const wearing = (id: string, brand: unknown): object => ({ name: id, id, ops: [{ op: 'addShape', id: 'oven', kind: 'box' }, { op: 'setSettings', brand }] })

describe('/api/brands', () => {
  it('keeps a brand, lists it, shows it as it was sent and removes it', async () => {
    const none = await ask('GET', '/api/brands')
    expect(none).toMatchObject({ status: 200, body: { brands: [], more: false } })
    expect(none.body.text).toContain('This workspace has no brand yet.')
    const kept = await ask('PUT', '/api/brands/crumb', CRUMB)
    expect(kept).toMatchObject({ status: 201, body: { id: 'crumb', name: 'Crumb & Kettle', rules: 3, replaced: false, changed: true, wornAsItWas: [] } })
    expect(kept.body.text).toBe('Kept the brand "crumb": "Crumb & Kettle", 4 colours, 3 rules.\nOn a whole drawing: { "op": "setSettings", "brand": "crumb" }')
    const list = await ask('GET', '/api/brands')
    expect(list.body.brands).toEqual([{ id: 'crumb', name: 'Crumb & Kettle', colours: 4, rules: 3, font: 'Kettle Sans' }])
    expect((await ask('GET', '/api/brands/crumb')).body.brand).toEqual(CRUMB)
    const gone = await ask('DELETE', '/api/brands/crumb')
    expect(gone).toMatchObject({ status: 200, body: { id: 'crumb', deleted: true } })
    expect((await ask('DELETE', '/api/brands/crumb')).status).toBe(404)
  })

  it('replaces one that stands only with ?replace=true, and names the diagrams that wear the earlier one', async () => {
    await ask('PUT', '/api/brands/crumb', CRUMB)
    const worn = await ask('POST', '/api/diagrams', wearing('morning', 'crumb'))
    expect(worn.status).toBe(201)
    const refused = await ask('PUT', '/api/brands/crumb', SPOKE)
    expect(refused).toMatchObject({ status: 409 })
    expect(refused.body.error).toContain('There is a brand "crumb" already')
    expect((await ask('GET', '/api/brands/crumb')).body.brand).toEqual(CRUMB)
    const same = await ask('PUT', '/api/brands/crumb?replace=true', CRUMB)
    expect(same).toMatchObject({ status: 200, body: { changed: false, wornAsItWas: [] } })
    const other = await ask('PUT', '/api/brands/crumb?replace=true', { ...SPOKE, name: 'Crumb' })
    expect(other).toMatchObject({ status: 200, body: { replaced: true, changed: true, wornAsItWas: ['morning'] } })
    expect(other.body.text).toContain('1 diagram wears it as it was: "morning".')
    await ask('DELETE', '/api/diagrams/morning')
  })

  it('refuses a brand with a fault, an id that is none, an address below one and a body that is no brand', async () => {
    const fault = await ask('PUT', '/api/brands/crumb', { ...CRUMB, shapes: [{ where: {}, style: { fill: 'plumm' } }] })
    expect(fault.status).toBe(400)
    expect(fault.body.error).toContain('got "plumm"')
    const near = await ask('PUT', `/api/brands/${encodeURIComponent('Crumb & Kettle')}`, CRUMB)
    expect(near.status).toBe(400)
    expect(near.body.error).toContain('Use "crumb-kettle".')
    expect((await ask('PUT', `/api/brands/${encodeURIComponent('../crumb')}`, CRUMB)).status).toBe(400)
    expect((await ask('GET', '/api/brands/crumb/colours')).status).toBe(404)
    expect((await ask('PUT', '/api/brands/crumb', [])).status).toBe(400)
    expect((await ask('POST', '/api/brands', CRUMB)).status).toBe(405)
    const large = await ask('PUT', '/api/brands/crumb', { ...CRUMB, name: 'x'.repeat(5 * BRAND_LIMITS.bytes) })
    expect(large.status).toBe(413)
    expect((await ask('GET', '/api/brands')).body.brands).toEqual([])
  })
})

describe('a brand out of a diagram', () => {
  const STYLED = [{ op: 'addShape', id: 'oven', kind: 'box', style: { fill: '#4a1d3f' } }, { op: 'addShape', id: 'rack', kind: 'box', style: { fill: '#4a1d3f' } }, { op: 'setSettings', background: '#f7f1e5' }]

  it('is kept with what it took and what it left, on the server and in a folder in the same words', async () => {
    await ask('POST', '/api/diagrams', { name: 'Orders', id: 'orders', ops: STYLED })
    const kept = await ask('PUT', '/api/brands/crumb', { from: 'orders', name: 'Crumb & Kettle' })
    expect(kept).toMatchObject({ status: 201, body: { name: 'Crumb & Kettle', colours: 2, rules: 1, took: ['background #f7f1e5', '"box": fill #4a1d3f'], left: [] } })
    expect(kept.body.text).toBe('Kept the brand "crumb": "Crumb & Kettle", 2 colours, 1 rule.\nTaken from the diagram:\n- background #f7f1e5\n- "box": fill #4a1d3f\nOn a whole drawing: { "op": "setSettings", "brand": "crumb" }')
    const own = folder()
    await own.create({ name: 'Orders', id: 'orders', ops: STYLED })
    expect(await putBrand(own, 'crumb', { from: 'orders', name: 'Crumb & Kettle' }, false)).toEqual(kept.body)
    const before = (await ask('GET', '/api/diagrams/orders')).body.document
    await ask('POST', '/api/diagrams/orders/ops', { ops: [{ op: 'setSettings', brand: 'crumb' }] })
    const { document } = (await ask('GET', '/api/diagrams/orders')).body
    expect([document.nodes, document.edges, document.layers]).toEqual([before.nodes, before.edges, before.layers])
    await ask('DELETE', '/api/diagrams/orders')
  })

  it('takes a logo with it, judged as every picture is, and keeps the one that stands', async () => {
    const LOGO = '<svg viewBox="0 0 40 20"><rect width="40" height="20" fill="#4a1d3f"/></svg>'
    await ask('POST', '/api/diagrams', { name: 'Orders', id: 'orders', ops: STYLED })
    expect((await ask('PUT', '/api/brands/crumb', { from: 'orders', logo: LOGO })).body.took).toContain('the logo that was sent')
    const { pictures } = (await ask('GET', '/api/brands/crumb')).body.brand
    expect(pictures.logo).toContain('#4a1d3f')
    expect((await ask('GET', '/api/brands')).body).toMatchObject({ brands: [{ id: 'crumb', logo: true }], text: expect.stringContaining(', a logo') })
    const again = await ask('PUT', '/api/brands/crumb?replace=true', { from: 'orders', name: 'Crumb & Kettle' })
    expect(again.body.took).toContain('of the brand that stood here its pictures: "logo"')
    expect((await ask('GET', '/api/brands/crumb')).body.brand.pictures).toEqual(pictures)
    expect(await ask('PUT', '/api/brands/plain', { from: 'orders', logo: 7 })).toMatchObject({ status: 400, body: { error: '"logo" must be a text: the logo of the brand as SVG.' } })
    expect((await ask('PUT', '/api/brands/plain', { from: 'orders', logo: '<svg viewBox="0 0 9 9"><script>x</script></svg>' })).body.error).toContain('"pictures.logo" cannot be used:')
    expect((await ask('GET', '/api/brands')).body.brands).toHaveLength(1)
    // An operation takes it from the brand that the drawing wears.
    const laid = await ask('POST', '/api/diagrams/orders/ops', { ops: [{ op: 'setSettings', brand: 'crumb' }] })
    expect(laid.body.results[0].say).toContain('{ "op": "addShape", "artSvg": "brand:logo" }')
    await ask('POST', '/api/diagrams/orders/ops', { ops: [{ op: 'addShape', id: 'mark', artSvg: 'brand:logo' }] })
    expect((await ask('GET', '/api/diagrams/orders')).body.document.nodes.mark).toMatchObject({ kind: 'art', artSvg: pictures.logo })
    await ask('DELETE', '/api/diagrams/orders')
  })

  it('says so where the brand whose place it takes cannot be read, and what is lost with it', async () => {
    await ask('POST', '/api/diagrams', { name: 'Orders', id: 'orders', ops: STYLED })
    mkdirSync(path.join(dir, 'brands'))
    writeFileSync(path.join(dir, brandFile('crumb')), JSON.stringify({ ...CRUMB, settings: { background: 'oats' }, pictures: { logo: '<svg viewBox="0 0 9 9"><rect width="9" height="9" fill="#4a1d3f"/></svg>' } }))
    const { status, body } = await ask('PUT', '/api/brands/crumb?replace=true', { from: 'orders' })
    expect([status, body.replaced, body.warnings]).toEqual([200, true, [expect.stringMatching(/^The brand that stood here could not be read, so a logo or another picture in it did not come along: .*background/)]])
    expect(Object.keys(body)).not.toContain('lost')
    expect((await ask('PUT', '/api/brands/crumb?replace=true', { from: 'orders' })).body.warnings).toEqual([])
    await ask('DELETE', '/api/diagrams/orders')
  })

  it('is refused where the diagram wears the usual look, is not there, or more is sent beside it', async () => {
    await ask('POST', '/api/diagrams', { name: 'Plain', id: 'plain', ops: [{ op: 'addShape', id: 'oven', kind: 'box' }] })
    expect((await ask('PUT', '/api/brands/crumb', { from: 'plain' })).body.error).toBe('There is no brand to take from "Plain". It wears the usual look, so there is nothing to take. Style it until it looks right, then ask again.')
    expect((await ask('PUT', '/api/brands/crumb', { from: 'plane' })).status).toBe(404)
    for (const body of [{ from: 'plain', shapes: [] }, { from: 7 }, { from: 'plain', name: 7 }]) expect((await ask('PUT', '/api/brands/crumb', body)).status).toBe(400)
    expect((await ask('GET', '/api/brands')).body.brands).toEqual([])
    await ask('DELETE', '/api/diagrams/plain')
  })
})

describe('the font of a brand', () => {
  const put = async (address: string, bytes: Uint8Array): Promise<Answer> => {
    const response = await fetch(`${running.url}/api/brands/${address}`, { method: 'PUT', body: Buffer.from(bytes) })
    return { status: response.status, body: JSON.parse(await response.text()) }
  }

  it('is sent as its bytes, and a drawing that takes the brand keeps the widths of its letters', async () => {
    await ask('PUT', '/api/brands/spoke', SPOKE)
    const given = await put('spoke/font', madeTtf())
    expect(given).toMatchObject({ status: 200, body: { id: 'spoke', font: 'Kettle Sans', cut: 'regular', file: 'brands/spoke.regular.ttf', letters: 95, changed: true, wornAsItWas: [], warnings: [] } })
    expect(given.body.text.split('\n')).toEqual([
      'The brand "spoke" has the font "Kettle Sans", regular: brands/spoke.regular.ttf, 95 letters measured.',
      'You need the right to use this font: its licence says what you may do with it.',
      'The font "Kettle Sans" is kept with the widths of its letters. Slides (export --format pptx) are set in it, and whoever opens them needs the font; nothing else is drawn in it yet.',
      'On a whole drawing: { "op": "setSettings", "brand": "spoke" }',
    ])
    await ask('POST', '/api/diagrams', wearing('noon', 'spoke'))
    const { font } = (await ask('GET', '/api/diagrams/noon')).body.document.settings.brand
    expect(font).toMatchObject({ name: 'Kettle Sans', regular: 'spoke.regular.ttf', cuts: { regular: { hash: sha256(madeTtf()) } } })
    expect((await put('spoke/font?cut=bold&name=Spoke%20Sans', madeTtf({ allows: 4 }))).body).toMatchObject({ font: 'Spoke Sans', wornAsItWas: ['noon'], warnings: [expect.stringContaining('fsType 4')] })
    expect((await ask('DELETE', '/api/brands/spoke')).body.text).toContain('Files of its font are left where they are, in the folder "brands": spoke.regular.ttf, spoke.bold.ttf.')
    await ask('DELETE', '/api/diagrams/noon')
  })

  it('is refused with what would pass, on the server and in a folder in the same words', async () => {
    const own = folder()
    await saveBrand(own, 'spoke', SPOKE, false)
    await ask('PUT', '/api/brands/spoke', SPOKE)
    const same = async (cut: 'regular' | 'bold', bytes: Uint8Array, id = 'spoke'): Promise<string> => {
      const { status, body } = await put(`${id}/font?cut=${cut}`, bytes)
      const code = { 400: 'invalid', 404: 'not-found', 409: 'exists' }[status]
      expect(await refusal(() => saveFont(own, id, cut, bytes, undefined, false))).toBe(`${code}: ${body.error}`)
      return body.error
    }
    expect(await same('regular', madeTtf({ allows: 2 }))).toBe('The font was not taken, and the brand is as it was. This font says that it may not be put into files (fsType 2). Use one that may, or ask its maker for such a licence.')
    expect(await same('regular', new Uint8Array())).toContain('The file is empty.')
    expect(await same('bold', madeTtf())).toContain('has no regular font yet')
    expect(await same('regular', madeTtf({ family: ' ' }))).toContain('Say what it is called')
    expect(await same('regular', madeTtf(), 'crumb')).toContain('There is no brand "crumb".')
    await saveFont(own, 'spoke', 'regular', madeTtf(), undefined, false)
    await put('spoke/font', madeTtf())
    expect(await same('regular', madeTtf({ width: () => 610 }))).toContain('has a regular font file already, and it was left as it is. To put this one in its place, with no undo: --replace')
    expect((await put('spoke/font', new Uint8Array(FONT_LIMITS.bytes + 1))).status).toBe(413)
    expect((await put('spoke/font?cut=slanted', madeTtf())).status).toBe(400)
    expect((await ask('GET', '/api/brands/spoke/font')).status).toBe(405)
  })
})

describe('a brand by its name', () => {
  it('is laid by an operation, and the drawing keeps which one it is', async () => {
    await ask('PUT', '/api/brands/crumb', CRUMB)
    await ask('POST', '/api/diagrams', { name: 'Evening', id: 'evening', ops: [{ op: 'addShape', id: 'oven', kind: 'box' }] })
    const laid = await ask('POST', '/api/diagrams/evening/ops', { ops: [{ op: 'setSettings', brand: 'crumb' }] })
    expect(laid.status).toBe(200)
    const { document } = (await ask('GET', '/api/diagrams/evening')).body
    expect(document.settings.brand).toMatchObject({ id: 'crumb', name: 'Crumb & Kettle' })
    expect(document.nodes.oven.style.fill).toBe('#4a1d3f')
    await ask('DELETE', '/api/diagrams/evening')
  })

  it('that no brand has is refused with the nearest and those there are, and nothing is made', async () => {
    const none = await ask('POST', '/api/diagrams', wearing('noon', 'crumb'))
    expect(none.status).toBe(400)
    expect(none.body.error).toContain('"brand" "crumb": this workspace has no brand yet. "superglass brand from <diagram> --as <id>" takes one')
    await ask('PUT', '/api/brands/crumb', CRUMB)
    await ask('PUT', '/api/brands/spoke', SPOKE)
    const near = await ask('POST', '/api/diagrams', wearing('noon', 'crumbs'))
    expect(near.body.error).toContain('"brand" "crumbs" is not a brand of this workspace. Did you mean "crumb"? Its brands: "crumb", "spoke".')
    expect((await ask('GET', '/api/diagrams/noon')).status).toBe(404)
  })

  it('whose file has a fault, or names a shape that is not here, says so', () => {
    const { dir: at } = folder()
    mkdirSync(path.join(at, 'brands'))
    writeFileSync(path.join(at, brandFile('torn')), '{')
    writeFileSync(path.join(at, brandFile('ahead')), JSON.stringify(file({ shapes: [{ where: { concept: 'bread-slicer' }, style: { bold: true } }] })))
    const { doc } = createFromOps('Bakery', [{ op: 'addShape', id: 'oven', kind: 'box' }])
    expect(() => applyOps(doc, [{ op: 'setSettings', brand: 'torn' }], { brands: brandsOf(at) })).toThrow('"brand" "torn" cannot be laid')
    const { results } = applyOps(doc, [{ op: 'setSettings', brand: 'ahead' }], { brands: brandsOf(at) })
    expect(JSON.stringify(results[0])).toContain('bread-slicer')
  })
})

describe('a folder without a server', () => {
  it('answers each question with the words of the server', async () => {
    const own = folder()
    expect(await saveBrand(own, 'crumb', CRUMB, false)).toEqual((await ask('PUT', '/api/brands/crumb', CRUMB)).body)
    expect(listBrands(own.dir)).toEqual((await ask('GET', '/api/brands')).body)
    expect(showBrand(own.dir, 'crumb')).toEqual((await ask('GET', '/api/brands/crumb')).body)
    const stands = await ask('PUT', '/api/brands/crumb', SPOKE)
    expect(await refusal(() => saveBrand(own, 'crumb', SPOKE, false))).toBe(`exists: ${stands.body.error}`)
    const unknown = await ask('GET', '/api/brands/crumbs')
    expect(await refusal(() => showBrand(own.dir, 'crumbs'))).toBe(`not-found: ${unknown.body.error}`)
    expect(removeBrand(own.dir, 'crumb')).toEqual((await ask('DELETE', '/api/brands/crumb')).body)
  })

  it('a link under the name of the folder is said, and nothing is read or written there', async () => {
    const own = folder()
    const outside = path.join(root, `outside-${made}`)
    mkdirSync(outside)
    symlinkSync(outside, path.join(own.dir, 'brands'))
    for (const run of [() => listBrands(own.dir), () => showBrand(own.dir, 'crumb'), () => saveBrand(own, 'crumb', CRUMB, true), () => removeBrand(own.dir, 'crumb')]) {
      expect(await refusal(run)).toContain('unreadable: "brands" in this workspace is no folder of its own')
    }
  })

  it('the list says that a brand has a logo and judges none, which can take a second each; whoever asks for the brand is told what is wrong with it', async () => {
    const workspace = folder()
    mkdirSync(path.join(workspace.dir, 'brands'))
    writeFileSync(path.join(workspace.dir, brandFile('crumb')), JSON.stringify({ ...CRUMB, pictures: { logo: 'no picture' } }))
    expect(listBrands(workspace.dir).brands).toEqual([expect.objectContaining({ id: 'crumb', logo: true })])
    expect(await refusal(() => showBrand(workspace.dir, 'crumb'))).toMatch(/^unreadable: .*logo/)
  })

  it('a brand of pictures that are too much together is kept, shown and laid without some, and each answer names them', async () => {
    const workspace = folder()
    const heavy = { ...CRUMB, pictures: { p1: HEAVY_PICTURE, p2: HEAVY_PICTURE, p3: HEAVY_PICTURE, logo: HEAVY_PICTURE } }
    const said = expect.stringMatching(/pictures? of the brand (is|are) left out: .*"p3"\. Together its pictures ask for more work/)
    expect((await saveBrand(workspace, 'kept', heavy, false)).warnings).toEqual(expect.arrayContaining([said]))
    writeFileSync(path.join(workspace.dir, brandFile('crumb')), JSON.stringify(heavy))
    expect(showBrand(workspace.dir, 'crumb').text).toEqual(said)
    const wears = createFromOps('Orders', [{ op: 'setSettings', brand: 'crumb' }], { brands: brandsOf(workspace.dir) })
    expect(wears.results[0].say).toEqual(said)
    expect(() => applyOps(wears.doc, [{ op: 'addShape', artSvg: 'brand:p3' }], { brands: brandsOf(workspace.dir) })).toThrow('"p3" cannot be used. ')
    // What was kept is light: the next reading leaves nothing out.
    expect(showBrand(workspace.dir, 'kept').text).not.toEqual(said)
  })

  it('no brand has the id "none", which takes a brand off a drawing: a file of that name is passed by', async () => {
    const workspace = folder()
    mkdirSync(path.join(workspace.dir, 'brands'))
    writeFileSync(path.join(workspace.dir, 'brands', brandFile('crumb').replace(/^.*crumb/, 'none')), JSON.stringify(CRUMB))
    expect(listBrands(workspace.dir).brands).toEqual([])
    const said = 'invalid: No brand can have the id "none": { "op": "setSettings", "brand": "none" } takes the brand off a drawing. Use another, such as "plain".'
    expect(await refusal(() => saveBrand(workspace, 'none', CRUMB, false))).toBe(said)
    expect(await refusal(() => removeBrand(workspace.dir, 'none'))).toBe(said)
  })

  it('words of a stranger in a file cannot end their line', () => {
    const own = folder()
    mkdirSync(path.join(own.dir, 'brands'))
    const marks = [0x202e, 0x2028, 0x0a]
    writeFileSync(path.join(own.dir, brandFile('crumb')), JSON.stringify(file({ name: `Crumb${marks.map((mark) => String.fromCodePoint(mark)).join('')}Now` })))
    const texts = [listBrands(own.dir).text.split('\n')[0], showBrand(own.dir, 'crumb').text]
    for (const mark of [0x202e, 0x2028]) for (const said of texts) expect(said).not.toContain(String.fromCodePoint(mark))
  })
})

describe('the line under the list of brands', () => {
  it('names a brand that can be laid: none that cannot be read, and not what lies there as "none"', async () => {
    const workspace = folder()
    mkdirSync(path.join(workspace.dir, 'brands'))
    writeFileSync(path.join(workspace.dir, brandFile('none')), JSON.stringify(CRUMB))
    writeFileSync(path.join(workspace.dir, brandFile('a-torn')), '{')
    expect(listBrands(workspace.dir).text).not.toContain('On a whole drawing')
    await putBrand(workspace, 'spoke', SPOKE, false)
    expect(listBrands(workspace.dir).text).toContain('"brand": "spoke"')
  })
})
