import { MARK_FORMS } from '../../model/choices'
import type { ID, MarkForm, WorkMark } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { autoColourName } from '../../workMark/auto'
import { MARK_COLOURS, nextColour } from '../../workMark/colours'
import { countMarks } from '../../workMark/marked'
import { AS_IT_COMES, AUTO, AUTO_HINT, autoColourNamed, COLOUR_LABEL, COMES_IN_HINT, FORM_LABEL, FORM_NAMES, FORM_WORD, ICON_LABEL, ICON_WORD, KIND_ICON, ONE_COLOUR, ROW_TITLE, rowHint, USUAL_FORM } from '../../workMark/words'
import { FIRST_GLYPH } from '../factory/build/panel/factoryRows'
import { MIXED_WORD } from '../factory/build/panel/fields'
import { glyphOptions } from '../factory/build/panel/glyphOptions'
import { colorProps, oneUndoStep } from '../inspector/bind'
import { common, isMixed, unmix } from '../inspector/mixed'
import { ColorField, Field, Row, Select } from '../kit'
import type { SelectOption } from '../kit'
import { useAutoColour, useComesInAt } from './autoShown'
import { setMark } from './edits'
import { sayMarked } from './inRun'
import { MarkTile } from './MarkTile'
import './markRow.css'

/** How the row is found on the page ("Mark what leaves this shape…" brings the keyboard to it). */
export const MARK_ROW = 'work-mark-row'

type Choice = 'none' | 'colour'

/** The two choices of the row. The first leaves the shape with no mark: work then comes as it is, and in Basic Auto may colour the data. */
function choicesFor(travels: 'work' | 'data'): Array<SelectOption<Choice>> {
  return [
    { value: 'none', label: travels === 'data' ? AUTO : AS_IT_COMES },
    { value: 'colour', label: ONE_COLOUR },
  ]
}

const SWATCHES = [...MARK_COLOURS]

/** The entry of a list that leaves that part of a tile to the work itself: its kind's icon, the usual tile. No glyph has this id. */
const ITS_OWN = '(its own)'

/**
 * The icon and the form of these marks, each a line of its own under the colour, where what travels is a tile
 * (AI factory): the icon from the list a kind of work chooses its glyph from, the form from the model's list.
 * The pictures in both lists wear the colour of the first mark.
 */
function MarkLook({ nodeIds, marks }: { nodeIds: readonly ID[]; marks: readonly WorkMark[] }) {
  const glyph = common(marks, (mark) => mark.glyph ?? ITS_OWN)
  const form = common(marks, (mark) => mark.form ?? ITS_OWN)
  const { color } = marks[0]
  const worn = unmix(glyph, ITS_OWN)
  const icons: Array<SelectOption> = [{ value: ITS_OWN, label: KIND_ICON }, ...glyphOptions({ color, glyph: worn === ITS_OWN ? FIRST_GLYPH : worn })]
  const forms: Array<SelectOption<MarkForm | typeof ITS_OWN>> = [
    { value: ITS_OWN, label: USUAL_FORM, icon: <MarkTile mark={{ color }} /> },
    ...MARK_FORMS.map((each) => ({ value: each, label: FORM_NAMES[each], icon: <MarkTile mark={{ color, form: each }} /> })),
  ]
  return (
    <>
      <Field label={ICON_WORD}>
        <Select aria-label={ICON_LABEL} value={unmix(glyph, null)} options={icons} placeholder={MIXED_WORD} onChange={(next) => setMark(nodeIds, { glyph: next === ITS_OWN ? null : next })} />
      </Field>
      <Field label={FORM_WORD}>
        <Select aria-label={FORM_LABEL} value={unmix(form, null)} options={forms} placeholder={MIXED_WORD} onChange={(next) => setMark(nodeIds, { form: next === ITS_OWN ? null : next })} />
      </Field>
    </>
  )
}

/**
 * The row "What leaves here looks like" of the selected shapes' properties, in both interfaces: "As it comes"
 * (no mark, as every shape starts; "Auto" in Basic, with a dot of the colour that Auto gives what leaves the
 * shape where it gives one, or of the one colour that comes in there from outside the diagram) or one colour
 * all the way, with the colour beside it; and in AI factory,
 * under what that does, the icon and the form of the tile. Several shapes that do not agree read "Mixed", and
 * what is chosen next is set on all of them that are marked.
 */
export function MarkRow({ nodeIds }: { nodeIds: readonly ID[] }) {
  const nodes = useDoc((s) => s.doc.nodes)
  const travels = useUI((s) => (s.appMode === 'factory' ? 'work' : 'data'))
  const shapes = nodeIds.flatMap((id) => nodes[id] ?? [])
  const marks = shapes.flatMap((node) => node.mark ?? [])
  /** Another shape of the drawing is marked too: what reaches these shapes may wear its mark, which stays. */
  const others = useDoc((s) => countMarks(s.doc)) > marks.length
  /** The colour they all have; '' where none of them is marked. */
  const colour = common(shapes, (node) => node.mark?.color ?? '')
  const choice: Choice | null = isMixed(colour) ? null : colour === '' ? 'none' : 'colour'
  const autoOf = useAutoColour()
  const comesInAt = useComesInAt()
  /** Data comes into the diagram from outside at each of these shapes, none of them marked: what leaves them wears its colours. */
  const comesIn = choice === 'none' && shapes.every((node) => comesInAt(node.id).length > 0)
  /** The one colour of what leaves a shape with no mark: the only one that comes in there, else Auto's; '' where it has several or none. */
  const oneColour = (id: ID): string => {
    const brought = comesInAt(id)
    return brought.length === 0 ? (autoOf(id) ?? '') : brought.length === 1 ? brought[0].color : ''
  }
  /** The one colour that what leaves these shapes wears by itself, none of them marked; '' where it has none, or not one. */
  const auto = choice === 'none' ? unmix(common(shapes, (node) => oneColour(node.id)), '') : ''
  // Handed no shape that anything leaves (a budget alone): there is nothing to set.
  if (shapes.length === 0) return null

  const choose = (next: Choice): void => {
    if (next === 'none') setMark(nodeIds, null)
    // The colour that Auto gave them, so that nothing on the stage changes; else
    // a colour that no mark of the diagram has yet, so that these shapes are told from those marked before.
    // Several in hand get that one colour, and the row says how many it marked and how many it left out.
    else if (choice !== 'colour') {
      setMark(nodeIds, { color: auto || nextColour(Object.values(nodes).flatMap((node) => node.mark?.color ?? [])) })
      sayMarked(nodeIds)
    }
  }

  return (
    <div className={MARK_ROW}>
      <Field label={ROW_TITLE} stack hint={comesIn ? COMES_IN_HINT : auto === '' ? rowHint(choice === null ? null : choice === 'colour', travels, others) : AUTO_HINT}>
        <Row gap={1}>
          <Select aria-label={ROW_TITLE} value={choice} options={choicesFor(travels)} placeholder={MIXED_WORD} onChange={choose} />
          {auto !== '' && (
            <span className="work-mark-row__auto" role="img" aria-label={autoColourNamed(autoColourName(auto))}>
              <MarkTile mark={{ color: auto, form: 'dot' }} />
            </span>
          )}
          {marks.length > 0 && (
            <ColorField
              label={COLOUR_LABEL}
              {...colorProps(colour)}
              swatches={SWATCHES}
              onChange={(next) => setMark(nodeIds, { color: next })}
              {...oneUndoStep}
            />
          )}
        </Row>
      </Field>
      {marks.length > 0 && travels === 'work' && <MarkLook nodeIds={nodeIds} marks={marks} />}
    </div>
  )
}
