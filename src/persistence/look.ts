import { CLASSIC_THEME } from '../art/registry'
import { subDiagramsOf } from '../model/diagrams'
import { applyShapeTheme, shapeThemeOf } from '../model/themes'
import type { ArchDocument, DocSettings, Layer } from '../model/types'
import { serializeDocument } from '../model/validate'
import { mainDiagramOnTop, sameContent } from './wholeDocument'

/** One part of `Whole` that is look, with the value it is compared at. */
type LookOf<Of extends string, Whole> = { [Part in keyof Whole]-?: { of: Of; part: Part; rest: Whole[Part] } }[keyof Whole]

/**
 * What of a diagram only changes how it is looked at: a part of a layer (of every diagram of the document) or of
 * the document's settings, and `rest`, the value two diagrams are compared at.
 */
export type Look = LookOf<'layer', Layer> | LookOf<'settings', DocSettings>

/**
 * THE list of what counts as look. A diagram that differs from what can be had again of it in nothing but these
 * is no work that was never saved (a person who walks through the examples and hides a
 * layer in each lost "work" at every sixth, with an error). What a person made is never on it: a shape, a
 * connector, a name, a saved view, a kept run and a scenario are work.
 */
export const LOOK = [
  // A layer's eye: a hidden layer holds all it held, and one press shows it again.
  { of: 'layer', part: 'visible', rest: true },
  // A layer's lock: it keeps a hand off the layer's shapes and changes none of them.
  { of: 'layer', part: 'locked', rest: false },
  // How solid a layer's sheet is drawn in 3D, from glass to a floor: the slider of the sheets, nothing a layer holds.
  { of: 'layer', part: 'solid', rest: undefined },
  // A layer's sheet drawn as an outline only: the far left of that same slider.
  { of: 'layer', part: 'outlineOnly', rest: undefined },
  // "Show layer sheets": whether the sheets are drawn at all.
  { of: 'settings', part: 'showLayerPlanes', rest: true },
  // The shape theme: "switching it re-skins the diagram without changing it" (`DocSettings.shapeTheme`). A switch
  // redraws the shapes that stand for a concept too: that is taken out by making the same switch in what can be
  // had again (`differsByMoreThanLook`), never by restyling the diagram on the stage.
  { of: 'settings', part: 'shapeTheme', rest: CLASSIC_THEME },
] as const satisfies readonly Look[]

/** A layer or the settings with every part that is look at its rest. */
function atRest<Whole extends object>(whole: Whole, of: Look['of']): Whole {
  return { ...whole, ...Object.fromEntries(LOOK.filter((look) => look.of === of).map((look) => [look.part, look.rest])) }
}

/** A whole document (its main diagram on top) as it is saved, with everything that is look at its rest. */
function withoutLook(whole: ArchDocument): string {
  const layersAtRest = <Diagram extends { layers: Layer[] }>(diagram: Diagram): Diagram => ({ ...diagram, layers: diagram.layers.map((layer) => atRest(layer, 'layer')) })
  const inside = Object.entries(subDiagramsOf(whole)).map(([id, diagram]) => [id, layersAtRest(diagram)])
  const plain: ArchDocument = { ...layersAtRest(whole), settings: atRest(whole.settings, 'settings') }
  if (inside.length > 0) plain.diagrams = Object.fromEntries(inside)
  return serializeDocument(plain, { compact: true })
}

/**
 * Whether a diagram differs from what can be had again of it (the file, the example, the workspace's diagram as
 * the stage last held it with nothing unsaved) by more than its look (`LOOK`): the one answer to "is there work
 * in it that was never saved" for the list of recent diagrams. The stage's own mark of a changed diagram is
 * another matter and counts every change.
 *
 * A switch of shape theme is told from a style a person gave a shape by making the switch again: what can be had
 * again is put in the stage's theme, by the very step the switch made, and no shape of the stage is restyled. So
 * a value a person set is work even where it is what some theme gives the shape (a name made bold in "Icon
 * tiles", which the classic theme draws bold), and where the theme was not switched nothing is restyled at all
 * (a set this app does not have takes no colour for a person's own when it is restyled).
 */
export function differsByMoreThanLook(doc: ArchDocument, hadAgain: ArchDocument): boolean {
  if (sameContent(doc, hadAgain)) return false
  const onStage = mainDiagramOnTop(doc)
  return withoutLook(onStage) !== withoutLook(applyShapeTheme(mainDiagramOnTop(hadAgain), shapeThemeOf(onStage)))
}
