// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { CRUMB, SPOKE } from '../../look/testing/brandsMadeUp'
import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { brandShelf, noShelf } from '../../remote/brandShelfTestkit'
import { askBrands, useBrands } from '../../remote/brandsKept'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { commandUnavailable } from '../meta'
import { allCommands, getCommand, isEnabled, runCommand } from '../registry'
import { followBrands } from './brandCommands'
import { BRAND_LOGO_COMMAND, BRAND_OFF_COMMAND, brandLaidSaid, brandNotRead, brandOffSaid, brandRows, brandStandsSaid, brandTitle, LAYS_BRAND, layBrandCommand, logoHint, logoNotRead, NO_BRAND_ON, NONE_ROW, OWN_BRAND } from './brandWords'
import { registerAllCommands } from './index'
import { doc, resetApp, toasts } from './testkit'

/** How long a row waits for what the page loads when it is first asked for. */
const SOON = { timeout: 20_000 }

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const PLUM = '#4a1d3f'
const crumb = { ...CRUMB, start: undefined }

const bakery = (): ArchDocument =>
  applyOps(createDocument('Bakery'), [
    { op: 'addShape', id: 'oven', kind: 'box', label: 'Oven' },
    { op: 'addShape', id: 'till', kind: 'box', label: 'Till', style: { fill: '#2e7d5b' } },
    { op: 'addShape', id: 'flour', concept: 'database', label: 'Flour' },
    { op: 'connect', id: 'bake', from: 'oven', to: 'flour' },
    { op: 'createSubDiagram', shape: 'oven', name: 'In the oven' },
    { op: 'addShape', id: 'tray', kind: 'box', label: 'Tray', diagram: 'In the oven' },
  ]).doc

const steps = (): number => useDoc.getState().past.length
const brandIds = (): string[] => allCommands().map(({ id }) => id).filter((id) => id.startsWith(LAYS_BRAND))
const settled = async (): Promise<void> => {
  for (let at = 0; at < 4; at++) {
    await vi.dynamicImportSettled()
    await new Promise((done) => setTimeout(done, 0))
  }
}
async function press(id: string): Promise<void> {
  runCommand(id)
  await vi.waitFor(() => expect(toasts().length).toBeGreaterThan(0), SOON)
  await settled()
}

let stop: () => void = () => {}
beforeAll(() => registerAllCommands())
beforeEach(() => resetApp(bakery()))
afterEach(() => {
  noShelf()
  stop()
  vi.unstubAllGlobals()
})

/** The page beside a workspace that keeps the two brands. */
async function beside(files: Record<string, Record<string, unknown>> = { crumb, spoke: SPOKE }) {
  const shelf = brandShelf(files)
  stop = followBrands()
  await askBrands()
  return shelf
}

describe('a brand that is chosen by hand', () => {
  it('has one command for each brand of the workspace, by its name', async () => {
    const { files } = await beside()
    expect(brandIds().sort()).toEqual([layBrandCommand('crumb'), layBrandCommand('spoke')])
    expect(getCommand(layBrandCommand('crumb'))?.title).toBe('Brand: Crumb & Kettle')
    delete files.spoke
    useUI.getState().openDialog('palette')
    await vi.waitFor(() => expect(brandIds()).toEqual([layBrandCommand('crumb')]), SOON)
  })

  it('does what the operation does, on every diagram, in one step of Undo', async () => {
    await beside()
    const [before, drawn] = [steps(), doc()]
    await press(layBrandCommand('crumb'))
    const asked = applyOps(drawn, [{ op: 'setSettings', brand: crumb }]).doc
    expect(doc().nodes).toEqual(asked.nodes)
    expect(doc().edges).toEqual(asked.edges)
    expect(doc().diagrams).toEqual(asked.diagrams)
    expect(doc().settings.brand).toEqual({ id: 'crumb', ...asked.settings.brand })
    expect(doc().nodes.oven.style.fill).toBe(PLUM)
    expect(doc().nodes.till.style.fill).toBe('#2e7d5b')
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(doc()).toEqual(drawn)
  })

  it('leaves the diagram open that a person is in', async () => {
    await beside()
    useDoc.getState().enterDiagram('oven')
    await press(layBrandCommand('crumb'))
    expect(doc().nodes.tray.style.fill).toBe(PLUM)
    useDoc.getState().exitDiagram()
    expect(doc().nodes.oven.style.fill).toBe(PLUM)
  })

  it('says how many changed, what stayed as it was chosen, and the way back', async () => {
    await beside()
    await press(layBrandCommand('crumb'))
    expect(toasts()).toEqual(['Brand: Crumb & Kettle. The background, 4 shapes, 1 connector and 2 layers changed. 1 shape keeps the look chosen for it. Undo (Ctrl+Z) brings the old look back.'])
    expect(getCommand(layBrandCommand('crumb'))?.checked?.()).toBe(true)
    const stood = steps()
    await press(layBrandCommand('crumb'))
    expect(toasts()).toEqual(['Brand: Crumb & Kettle. The drawing wears it already.'])
    expect(steps()).toBe(stood)
  })

  it('goes from one brand to the next and off, each said once', async () => {
    await beside()
    const usual = doc().nodes.oven.style.fill
    await press(layBrandCommand('crumb'))
    await press(layBrandCommand('spoke'))
    expect(doc().nodes.oven.style.fill).toBe('#2e7d5b')
    expect(toasts()).toHaveLength(1)
    await press(BRAND_OFF_COMMAND)
    expect(doc().nodes.oven.style.fill).toBe(usual)
    expect(doc().settings.brand).toBeUndefined()
    expect(toasts()).toEqual([expect.stringMatching(/^The brand Spoke & Wheel is off\. .* have the usual look again\. Undo \(Ctrl\+Z\) brings it back\.$/)])
  })

  it('lays a brand without looking at its pictures: the drawing keeps none', async () => {
    const { files } = await beside()
    files.crumb = { ...files.crumb, pictures: { logo: 'no picture' } }
    await press(layBrandCommand('crumb'))
    expect(doc().settings.brand).toMatchObject({ id: 'crumb' })
    expect(doc().settings.brand).not.toHaveProperty('pictures')
  })

  it('of two that are asked in a row the later one is laid', async () => {
    await beside()
    runCommand(layBrandCommand('crumb'))
    runCommand(layBrandCommand('spoke'))
    await vi.waitFor(() => expect(doc().settings.brand?.id).toBe('spoke'), SOON)
    await settled()
    expect(doc().settings.brand?.id).toBe('spoke')
  })

  it('says why a brand was not laid, and changes nothing', async () => {
    const { files, answers } = await beside()
    const drawn = doc()
    delete files.crumb
    await press(layBrandCommand('crumb'))
    expect(toasts()).toEqual(['The brand Crumb & Kettle was not laid: There is no brand "crumb".'])
    answers.down = true
    await press(layBrandCommand('spoke'))
    expect(toasts()).toEqual(['The brand Spoke & Wheel was not laid: the workspace does not answer.'])
    expect(doc()).toBe(drawn)
  })

  it('off is grey where the drawing wears none', () => {
    expect(isEnabled(getCommand(BRAND_OFF_COMMAND)!)).toBe(false)
    expect(commandUnavailable(BRAND_OFF_COMMAND)).toBe(NO_BRAND_ON)
  })

  it('asks for the brands once the drawing of the page has come, and has none any more when the server goes', async () => {
    const shelf = brandShelf({ crumb, spoke: SPOKE })
    const asked = (): string[] => shelf.asked.filter((one) => one.includes('/api/brands'))
    useRemote.setState({ connected: false })
    stop = followBrands()
    useRemote.setState({ connected: true })
    useRemote.setState({ state: 'loading' })
    expect(asked()).toEqual([])
    useRemote.setState({ state: 'saved' })
    expect(asked()).toEqual(['GET /api/brands'])
    await vi.waitFor(() => expect(brandIds()).toHaveLength(2), SOON)
    useRemote.setState({ connected: false, state: 'idle' })
    expect(brandIds()).toEqual([])
  })

  it('a page with no server asks nothing and lists no brand', async () => {
    const fetched = vi.fn()
    vi.stubGlobal('fetch', fetched)
    stop = followBrands()
    await askBrands()
    expect(fetched).not.toHaveBeenCalled()
    expect(brandIds()).toEqual([])
  })
})

describe('the logo of the brand', () => {
  const LOGO = '<svg viewBox="0 0 40 20"><rect width="40" height="20" fill="#4a1d3f"/></svg>'
  const signed = { ...crumb, pictures: { logo: LOGO } }

  it('has its command only while the drawing wears a brand with one', async () => {
    await beside({ crumb: signed, spoke: SPOKE })
    expect(getCommand(BRAND_LOGO_COMMAND)).toBeUndefined()
    await press(layBrandCommand('crumb'))
    expect(getCommand(BRAND_LOGO_COMMAND)?.title).toBe('Brand: logo')
    await press(layBrandCommand('spoke'))
    expect(getCommand(BRAND_LOGO_COMMAND)).toBeUndefined()
  })

  it('comes onto the drawing as a shape, in one step of Undo', async () => {
    await beside({ crumb: signed })
    await press(layBrandCommand('crumb'))
    const [stood, before] = [steps(), Object.keys(doc().nodes)]
    runCommand(BRAND_LOGO_COMMAND)
    await vi.waitFor(() => expect(Object.keys(doc().nodes)).toHaveLength(before.length + 1), SOON)
    const added = Object.values(doc().nodes).find(({ id }) => !before.includes(id))!
    const asked = applyOps(doc(), [{ op: 'addShape', id: 'asked', artSvg: LOGO }]).doc.nodes.asked
    expect(added).toMatchObject({ kind: 'art', artSvg: asked.artSvg })
    expect(steps()).toBe(stood + 1)
  })

  it('says so where the brand has lost it', async () => {
    const { files } = await beside({ crumb: signed })
    await press(layBrandCommand('crumb'))
    files.crumb = crumb
    const drawn = doc()
    runCommand(BRAND_LOGO_COMMAND)
    await vi.waitFor(() => expect(toasts()).toEqual(['The logo of Crumb & Kettle was not added: the brand has none any more.']), SOON)
    expect(doc()).toBe(drawn)
  })
})

describe('the rows of the setting', () => {
  const here = [{ id: 'crumb', name: 'Crumb', logo: false }, { id: 'crumb-2', name: 'Crumb', logo: false }]

  it('are none without a brand', () => expect(brandRows(undefined, [])).toBeNull())

  it('and the sentences say a name without the marks that turn a line round, and one of such marks alone by its id', async () => {
    const [turn, isolate] = [0x202e, 0x2067].map((code) => String.fromCodePoint(code))
    brandShelf({ crumb: { ...CRUMB, name: `${turn}Crumb${isolate}` }, blank: { ...CRUMB, name: turn } })
    await askBrands()
    const { brands } = useBrands.getState()
    expect(brands.map(({ name }) => name)).toEqual(['blank', 'Crumb'])
    const none = { background: false, shapes: 0, connectors: 0, layers: 0, left: { shapes: 0, connectors: 0, layers: 0, background: false } }
    const name = `Crumb${turn}`
    const said = [brandTitle(name), logoHint(name), logoNotRead(name, null), brandLaidSaid(name, none, ''), brandStandsSaid(name), brandOffSaid(name, none, ''), brandNotRead(name, null), ...brandRows({ name }, [])!.rows.map(({ label }) => label)]
    for (const one of said) expect(one).not.toContain(turn)
    expect(said.filter((one) => one.includes('Crumb'))).toHaveLength(said.length - 1)
  })

  it('tell two brands of one name apart by their ids', () => {
    expect(brandRows(undefined, here)).toEqual({ value: NONE_ROW, rows: [{ value: NONE_ROW, label: 'None' }, { value: 'crumb', label: 'Crumb (crumb)' }, { value: 'crumb-2', label: 'Crumb (crumb-2)' }] })
  })

  it('name the brand of the drawing where the workspace does not have it', () => {
    expect(brandRows({ name: 'Spoke & Wheel' }, [])).toEqual({ value: OWN_BRAND, rows: [{ value: NONE_ROW, label: 'None' }, { value: OWN_BRAND, label: 'Spoke & Wheel' }] })
    expect(brandRows({ id: 'crumb', name: 'Crumb' }, here)?.value).toBe('crumb')
  })
})
