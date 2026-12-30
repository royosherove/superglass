import type { BrandHere } from '../../remote/brandsKept'
import type { BrandKept } from '../../look/brand'
import { brandCalled } from '../../look/brandCalled'
import { listWords } from '../../model/listWords'

/** The words of a brand by hand: the row of the diagram's settings, the commands, and what is said after a choice. A name out of a file or a drawing is said by `brandCalled`. */

/** The row, and the first word of each command. */
export const BRAND = 'Brand'
export const NO_BRAND = 'None'
/** Under the row. */
export const BRAND_SAYS = 'What you colour by hand stays as it is.'

export const MAKE_BRAND = 'Make a brand of this drawing…'
export const MAKE_BRAND_HINT = 'Keep its colours, lines and background for other drawings'
export const NO_WORKSPACE = 'A brand is kept in a workspace, and this page has none'
export const NO_BRAND_ON = 'The drawing wears no brand'
export const LAY_HINT = 'The whole drawing in its colours and lines'
export const OFF_HINT = 'The usual colours and lines again'

export const BRAND_OFF_COMMAND = 'brand.none'
export const MAKE_BRAND_COMMAND = 'brand.make'
/** There only while the brand that the drawing wears has a logo in the workspace. */
export const BRAND_LOGO_COMMAND = 'insert.brandLogo'
export const BRAND_LOGO = 'Brand: logo'
export const logoHint = (name: string): string => `The logo of ${brandCalled(name)}, as a shape`
export const logoNotRead = (name: string, why: string | null): string => `The logo of ${brandCalled(name)} was not added: ${why ?? 'the workspace does not answer.'}`
export const LOGO_GONE = 'the brand has none any more.'
/** How the id of the command of each brand begins. */
export const LAYS_BRAND = 'brand.lay.'
export const layBrandCommand = (id: string): string => `${LAYS_BRAND}${id}`

export const brandTitle = (name: string): string => `${BRAND}: ${brandCalled(name)}`

/** What a brand is called in a list: with its id where another has the same name. */
export const brandNamed = ({ id, name }: BrandHere, all: readonly BrandHere[]): string => (all.some((one) => one.id !== id && one.name === name) ? `${name} (${id})` : name)

/** The value that stands for a brand of the drawing that the workspace does not list. No brand has it for an id. */
export const OWN_BRAND = '.own'
/** The value of "None". */
export const NONE_ROW = '.none'

/** The rows of the setting, or null where there is no brand to speak of: "None", the brands of the workspace, and the one that the drawing wears where they do not have it. */
export function brandRows(kept: BrandKept | undefined, brands: readonly BrandHere[]): { value: string; rows: Array<{ value: string; label: string }> } | null {
  if (kept === undefined && brands.length === 0) return null
  const listed = kept?.id !== undefined && brands.some(({ id }) => id === kept.id)
  return {
    value: kept === undefined ? NONE_ROW : listed ? kept.id! : OWN_BRAND,
    rows: [{ value: NONE_ROW, label: NO_BRAND }, ...(kept && !listed ? [{ value: OWN_BRAND, label: brandCalled(kept.name, kept.id) }] : []), ...brands.map((one) => ({ value: one.id, label: brandNamed(one, brands) }))],
  }
}

/** What a choice changed, in figures. */
export interface BrandChanged {
  background: boolean
  shapes: number
  connectors: number
  layers: number
  /** What keeps a look that somebody chose. */
  left: { shapes: number; connectors: number; layers: number; background: boolean }
}

const figured = (figures: ReadonlyArray<readonly [number, string]>): string[] => figures.flatMap(([figure, one]) => (figure > 0 ? [`${figure} ${one}${figure === 1 ? '' : 's'}`] : []))
const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1)

const changedIn = ({ background, shapes, connectors, layers }: BrandChanged): string[] => [...(background ? ['the background'] : []), ...figured([[shapes, 'shape'], [connectors, 'connector'], [layers, 'layer']])]

/** What is said once a brand is laid; `undo`: the key of Undo as this machine writes it, in brackets. */
export function brandLaidSaid(name: string, changed: BrandChanged, undo: string): string {
  const { left } = changed
  const what = changedIn(changed)
  const things = left.shapes + left.connectors + left.layers
  return [
    `${brandTitle(name)}.`,
    what.length > 0 ? `${capital(listWords(what))} changed.` : 'Nothing here changed: new shapes come in it.',
    ...(left.background ? ['The background that was chosen stays.'] : []),
    ...(things > 0 ? [`${listWords(figured([[left.shapes, 'shape'], [left.connectors, 'connector'], [left.layers, 'layer']]))} ${things === 1 ? 'keeps the look chosen for it' : 'keep the look chosen for them'}.`] : []),
    `Undo${undo} brings the old look back.`,
  ].join(' ')
}

export const brandStandsSaid = (name: string): string => `${brandTitle(name)}. The drawing wears it already.`

export function brandOffSaid(name: string, changed: BrandChanged, undo: string): string {
  const what = changedIn(changed)
  return `The brand ${brandCalled(name)} is off.${what.length > 0 ? ` ${capital(listWords(what))} ${what.length === 1 && (changed.background || changed.shapes + changed.connectors + changed.layers === 1) ? 'has' : 'have'} the usual look again.` : ''} Undo${undo} brings it back.`
}

/** Said where a brand did not come. */
export const brandNotRead = (name: string, why: string | null): string => `The brand ${brandCalled(name)} was not laid: ${why ?? 'the workspace does not answer.'}`
