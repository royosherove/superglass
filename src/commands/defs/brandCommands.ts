import { addArtworkShape } from '../../art/importSvg'
import type { Brand, BrandTurn } from '../../look/brand'
import type { ArchDocument, DocSettings } from '../../model/types'
import { askBrands, askBrandsOnce, brandById, brandsToAskAgain, useBrands } from '../../remote/brandsKept'
import type { BrandHere } from '../../remote/brandsKept'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { currentDoc, keyHint, toast, untoast } from '../context'
import { layDrawing } from '../layDrawing'
import { forgetCommandMeta, splitDefs } from '../meta'
import type { CommandDef } from '../meta'
import { registerCommands, unregisterCommands } from '../registry'
import { BRAND_LOGO, BRAND_LOGO_COMMAND, BRAND_OFF_COMMAND, brandLaidSaid, brandNamed, brandNotRead, brandOffSaid, brandStandsSaid, brandTitle, LAY_HINT, layBrandCommand, LOGO_GONE, logoHint, logoNotRead, MAKE_BRAND, MAKE_BRAND_COMMAND, MAKE_BRAND_HINT, NO_BRAND, NO_BRAND_ON, NO_WORKSPACE, OFF_HINT } from './brandWords'
import type { BrandChanged } from './brandWords'

/**
 * A brand by hand: one command for each brand that the workspace keeps, one that takes the brand off, and one that
 * makes a brand of the drawing. A choice runs the operation that an agent sends (`setSettings` with "brand"), on
 * every diagram and as one step of Undo, and says what changed and what stayed. The operations and the rules of a
 * brand are loaded when a row is run, not with the page.
 */

const CANVAS = ['background', 'backgroundFrom', 'backgroundTo', 'backgroundDirection'] as const satisfies ReadonlyArray<keyof DocSettings>

function changedBy({ doc, count }: BrandTurn, before: ArchDocument): BrandChanged {
  const { shapes, connectors, layers, left } = count
  return {
    background: CANVAS.some((word) => doc.settings[word] !== before.settings[word]),
    shapes,
    connectors,
    layers,
    left: { shapes: left.shapes, connectors: left.connectors, layers: left.layers, background: left.settings.includes('background') },
  }
}

/** What was said of the latest choice, while it may still be on the screen: brands are tried one after the other. */
let said: string | undefined

function say(message: string, tone: 'info' | 'success' | 'error'): void {
  if (said !== undefined) untoast(said)
  toast(message, tone)
  said = message
}

/** Lays a brand on the whole drawing under its id, or takes the one that is on it off, and says what came of it; `made`: what is said in its place of a brand that was just made of this drawing. */
export async function wearBrand(asked: { brand: Brand; id: string } | 'none', made?: string): Promise<boolean> {
  const [brand, id] = asked === 'none' ? (['none'] as const) : [asked.brand, asked.id]
  const drawing = currentDoc()
  const [{ applyOps }, { applyBrand }] = await Promise.all([import('../../api/ops'), import('../../look/brand')])
  // Another drawing may have come onto the stage while the page loaded them.
  if (currentDoc().id !== drawing.id) return false
  const before = currentDoc()
  const was = before.settings.brand
  const turn = applyBrand(before, brand, was, id)
  if (brand !== 'none' && turn.doc === before && !turn.start && JSON.stringify(turn.kept) === JSON.stringify(was)) {
    say(made ?? brandStandsSaid(brand.name), made === undefined ? 'info' : 'success')
    return true
  }
  const answer = applyOps(before, [{ op: 'setSettings', brand: id ?? 'none' }], { brands: { named: () => (brand === 'none' ? null : { brand }), ids: () => [] } })
  if (!layDrawing(answer.doc)) return false
  const changed = changedBy(turn, before)
  say(made ?? (brand === 'none' ? brandOffSaid(was?.name ?? '', changed, keyHint('edit.undo')) : brandLaidSaid(brand.name, changed, keyHint('edit.undo'))), 'success')
  return true
}

/** The latest choice: of two that wait for the workspace the later one is laid. */
let latest = 0

async function layBrandOf({ id, name }: BrandHere): Promise<void> {
  const mine = ++latest
  const drawing = currentDoc().id
  const found = await brandById(id, 'no pictures')
  if (mine !== latest || currentDoc().id !== drawing) return
  if ('brand' in found) await wearBrand({ brand: found.brand, id })
  else {
    say(brandNotRead(name, found.refused), 'error')
    // It may have gone from the workspace since the list was read.
    void askBrands()
  }
}

/** Takes the brand off, unless a later choice comes first. */
async function takeOff(): Promise<void> {
  latest += 1
  await wearBrand('none')
}

const WORDS = 'brand colours company look style theme palette corporate'

const laysBrand = (brand: BrandHere, all: readonly BrandHere[]): CommandDef => ({
  id: layBrandCommand(brand.id),
  title: brandTitle(brandNamed(brand, all)),
  group: 'View',
  keywords: WORDS,
  run: () => layBrandOf(brand),
  checked: () => currentDoc().settings.brand?.id === brand.id,
  meta: { hint: LAY_HINT },
})

export function brandCommands(): CommandDef[] {
  return [
    {
      id: BRAND_OFF_COMMAND,
      title: brandTitle(NO_BRAND),
      group: 'View',
      keywords: `${WORDS} remove off`,
      run: takeOff,
      enabled: () => currentDoc().settings.brand !== undefined,
      meta: { hint: OFF_HINT, unavailable: NO_BRAND_ON },
    },
    {
      id: MAKE_BRAND_COMMAND,
      title: MAKE_BRAND,
      group: 'View',
      keywords: `${WORDS} save keep take new`,
      run: () => useUI.getState().openDialog('brandMake'),
      enabled: () => useRemote.getState().connected,
      meta: { hint: MAKE_BRAND_HINT, unavailable: NO_WORKSPACE },
    },
  ]
}

/** Adds the logo of a brand as a shape, as the workspace has it now. It is judged on the way in as every picture is. */
async function addLogoOf({ id, name }: BrandHere): Promise<void> {
  const drawing = currentDoc().id
  const found = await brandById(id, 'with pictures')
  if (currentDoc().id !== drawing) return
  const logo = 'brand' in found && found.brand.pictures && Object.hasOwn(found.brand.pictures, 'logo') ? found.brand.pictures.logo : undefined
  if (logo !== undefined) addArtworkShape(logo)
  else {
    say(logoNotRead(name, 'brand' in found ? LOGO_GONE : found.refused), 'error')
    void askBrands()
  }
}

const addsLogo = (brand: BrandHere): CommandDef => ({
  id: 'insert.brandLogo' satisfies typeof BRAND_LOGO_COMMAND,
  title: BRAND_LOGO,
  group: 'Insert',
  keywords: 'company picture artwork svg mark add insert shape',
  run: () => addLogoOf(brand),
  meta: { hint: logoHint(brand.name) },
})

/** The ids of the commands that the last laying registered. */
let laid: string[] = []

/** One command for each brand of the workspace, and one for the logo of the brand that the drawing wears, in the place of those that stood. */
export function layBrandCommands(): void {
  const { brands } = useBrands.getState()
  const worn = currentDoc().settings.brand?.id
  const withLogo = brands.find((brand) => brand.id === worn && brand.logo)
  unregisterCommands(laid)
  forgetCommandMeta(laid)
  const defs = [...brands.map((brand) => laysBrand(brand, brands)), ...(withLogo ? [addsLogo(withLogo)] : [])]
  laid = defs.map(({ id }) => id)
  if (defs.length > 0) registerCommands(splitDefs(defs))
}

/**
 * Keeps the list of brands and their commands with the workspace: asked once for each drawing that comes from it, when
 * the drawing has come, which nothing holds up, or by the row "Brand" where that is shown first; and again when the person comes back to the page
 * or opens the list of commands, and when the drawing comes into another brand. Answers how to stop.
 */
export function followBrands(): () => void {
  const back = (): void => {
    if (document.visibilityState === 'visible') void askBrands()
  }
  const stops = [
    useBrands.subscribe(layBrandCommands),
    useRemote.subscribe((now, was) => {
      if (was.connected && !now.connected) void askBrands()
      else if (now.state === 'loading' && was.state !== 'loading') brandsToAskAgain()
      else if (now.connected && was.state === 'loading' && now.state !== 'loading') void askBrandsOnce()
    }),
    useUI.subscribe((now, was) => {
      if (now.dialog === 'palette' && was.dialog !== 'palette') void askBrands()
    }),
    useDoc.subscribe((now, was) => {
      if (now.doc.settings.brand === was.doc.settings.brand || now.doc.settings.brand?.id === was.doc.settings.brand?.id) return
      layBrandCommands()
      void askBrands()
    }),
  ]
  window.addEventListener('focus', back)
  return () => {
    for (const stop of stops) stop()
    window.removeEventListener('focus', back)
  }
}
