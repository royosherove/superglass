import type { DocSettings } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { TextSizeField } from '../inspector/TextSizeField'
import type { SaidValue } from './closedLine'
import { KEPT_IN_THE_DRAWING } from './part'
import type { SettingsPart } from './part'
import { TextSizeSample } from './TextSizeSample'
import type { TextOn } from './TextSizeSample'

/** The text that a part sizes, as the closed line of Settings says it before the size. */
const TEXT_ON: Readonly<Record<TextOn, string>> = { shape: 'Text on shapes', line: 'Text on lines', layer: 'Text on layer names' }

/** What one part of Settings that sizes a text of the drawing says of itself: the rest stands once, in the maker. */
interface DrawingTextSize {
  id: string
  /** The heading: which text the part sizes. It names the field for a screen reader. */
  title: string
  /** The size where the drawing says none: typed, it says nothing again. */
  usual: number
  /** The size that the field shows: the one the drawing says, else the usual one. */
  shown: (settings: DocSettings) => number
  /** Writes the size into the drawing, as one step of Undo; undefined where the drawing is to say nothing again. */
  write: (size: number | undefined) => void
  /** When the field writes: at each press of an arrow key too, or only on Enter and as the field is left. */
  writes: 'at each step' | 'when left'
  /** The one sentence under the heading's line, where the part has one. */
  sentence?: string
  /** Where the text that the part sizes stands: what the small picture under the line draws its word on. */
  on: TextOn
}

/**
 * A part of Settings that is one line: its heading, and at the end of the line the field that sizes a text of
 * the drawing; under the line a small picture shows one word at the size that the drawing has. Unlike its neighbours such a part is no choice of the person that the browser keeps: it writes
 * the drawing, and is kept in the drawing's file. So "Reset this tab to defaults" leaves it alone: the way back to the
 * usual size is the field, where that size typed says nothing again.
 */
export function drawingTextSizePart({ id, title, usual, shown, write, writes, sentence, on }: DrawingTextSize): SettingsPart {
  /** Nothing is written where the drawing says that already. */
  const setSize = (size: number): void => {
    if (size !== shown(useDoc.getState().doc.settings)) write(size === usual ? undefined : size)
  }

  /** The field that sizes the name of a shape, beside the heading. */
  function Beside() {
    const size = useDoc((s) => shown(s.doc.settings))
    return (
      <div className="settings__line-text-size">
        <TextSizeField label={title} value={size} onChange={setSize} arrowsType={writes === 'when left'} />
      </div>
    )
  }

  /** Under the heading's line: the one sentence, where the part has one, and the small picture, which follows the drawing as the field writes it. */
  function Body() {
    const size = useDoc((s) => shown(s.doc.settings))
    return (
      <>
        {sentence ? <p className="settings__flag-whose">{sentence}</p> : null}
        <TextSizeSample size={size} on={on} />
      </>
    )
  }

  /** The size on a closed line, asked of the drawing itself: the reset's answer is the same whatever the drawing holds. */
  const closedSays = (): SaidValue[] => {
    const size = shown(useDoc.getState().doc.settings)
    return [{ words: `${TEXT_ON[on]} ${size}`, usual: size === usual }]
  }

  return { id, title, Beside, Body, preview: 'picture', closedSays, ...KEPT_IN_THE_DRAWING }
}
