// The italic faces of the label font: the app loads only the upright ones, and a slanted upright
// would not match the true italic the scene draws.
import '@fontsource/barlow-semi-condensed/500-italic.css'
import '@fontsource/barlow-semi-condensed/700-italic.css'
// The monospace font of a text shape or a note, and what makes the field's columns the scene's.
import '../../assets/fonts/dejavu-sans-mono/mono.css'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { TEXT_FIELD } from '../../commands/defs/homeLoopWords'
import { backgroundOf } from '../../model/backgroundOf'
import { edgeTextColors, inkFor } from '../../model/colors'
import { homeLoopsOf } from '../../model/homeLoop'
import { isMoneySign } from '../../model/sankey'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { EditingTarget } from '../../store/uiStore'
import { edgeLook } from '../edges/look'
import { tintOn } from '../edges/tint'
import { useBrandType } from '../brandFaces'
import { labelFontFamily } from '../fonts'
import { lineHeightOf } from '../nodes/textFit'
import { useLowView } from '../nodes/labelView'
import { amountUnit } from './amountField'
import { runEditorSession, sameTarget, targetKey } from './editorSession'
import { currentLabel } from './labelCommit'
import { typedFont } from './typedFont'
import { fieldColours, INKS_LAYER } from './typedInks'

/**
 * The inline label editor: a text field laid exactly over the label of the shape or connector named by
 * `useUI.editing`, so typing feels like typing on the diagram itself. The amount of a band of a Sankey is typed
 * in it too, on the plate that says it: the unit of the Sankey stands beside the number and is not typed.
 *
 * This file is only the field and how it looks. What it does (where it sits, which keys it takes, when the
 * text is written to the document) is in editorSession.ts.
 */
export function LabelEditor() {
  const editing = useUI((s) => s.editing)
  const exporting = useUI((s) => s.exporting)
  // Not held back while one diagram is swapped for another. An edit that is open when a swap starts is closed
  // by its session, and the swap itself clears `editing`, so anything asked for here during a swap is about the
  // diagram that has just come onto the stage: a shape dropped from the keyboard while it is still bursting
  // open. The field must be there to take the name typed next, or those keys would run as shortcuts.
  if (!editing || exporting) return null
  // Keyed so that moving on to another item starts a fresh field instead of carrying the text over.
  return <OpenEditor key={targetKey(editing)} target={editing} />
}

/** The place under the field of an amount where its session says why a text was not taken. */
const AMOUNT_SAYS = 'so-editor-amount-says'

/** A connector as it is drawn when nothing is going on: the text being typed is not dimmed or highlighted. */
const PLAIN = { selected: false, hovered: false, dimmed: false }

function OpenEditor({ target: asked }: { target: EditingTarget }) {
  const { type, id } = asked
  const trip = asked.type === 'loop' ? asked.trip : undefined
  // The store hands out a new object for every `setEditing` call; the session below should only restart
  // when it is really about a different item.
  const target = useMemo<EditingTarget>(() => (trip === undefined ? { type: type as 'node' | 'edge' | 'amount', id } : { type: 'loop', id, trip }), [type, id, trip])
  const node = useDoc((s) => (type === 'node' ? s.doc.nodes[id] : undefined))
  const amount = type === 'amount'
  const edge = useDoc((s) => (type === 'edge' || amount ? s.doc.edges[id] : undefined))
  const unit = useDoc((s) => (amount ? amountUnit(s.doc, id) : undefined))
  const homeLoop = useDoc((s) => (type === 'loop' ? homeLoopsOf(s.doc).find((one) => one.id === id) : undefined))
  const background = useDoc((s) => backgroundOf(s.doc))
  const brandType = useBrandType()
  // Near level, the scene stands every name up; the field is told as the names are, so it stands where they do.
  const low = useLowView()
  const [initial] = useState(() => currentLabel(target) ?? '')
  const boxRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  // A layout effect, so the field is on its label and focused before it is first painted.
  useLayoutEffect(() => {
    const box = boxRef.current
    const input = inputRef.current
    if (box && input) return runEditorSession(target, box, input)
    // Asked to edit something that does not exist: there is no field to close, so close the request,
    // or the rest of the app would go on believing that text is being edited.
    if (sameTarget(useUI.getState().editing, target)) useUI.getState().setEditing(null)
  }, [target])

  if (!node && !edge && !homeLoop) return null

  // The ink and what it is read against are asked of the shape itself, as the scene does: a name lies on its
  // shape's colour or on the sheet, and artwork decides which for itself (a caption underneath, or on its face).
  // The layer of the inks asks the same place, so the field and its layer never read two grounds.
  const lying = node && fieldColours(node, background, false)
  const onTag = node && fieldColours(node, background, true)

  const font = typedFont(node, edge, amount, brandType)

  // Size, position and alignment are written straight to the element every frame by the session; React only
  // sets what follows from the item's style, and leaves the properties it does not name alone.
  const style: CSSProperties & Record<'--so-backing', string> & Partial<Record<'--so-tag' | '--so-tag-ink', string>> = {
    fontFamily: labelFontFamily(font),
    // An amount is set as its plate sets it: bold, in the ink for the canvas, on the canvas's colour.
    fontWeight: node?.style.bold || amount ? 700 : 500,
    // The monospace font and the font of a brand have no slanted face: the scene draws the upright one, and so does the field.
    fontStyle: node?.style.italic && font === undefined ? 'italic' : 'normal',
    // A frame in the monospace font stands at that font's own line distance on the stage, and so in the field.
    lineHeight: lineHeightOf(initial, node?.style.font),
    color: lying?.ink ?? (amount ? inkFor(background) : edge ? edgeLook(edge, background, PLAIN).label : homeLoop ? tintOn(homeLoop.color, background) : undefined),
    // What the text is read against, for when the field needs a backing of its own.
    '--so-backing': lying ? lying.ground : edge && !amount ? edgeTextColors(edge, background).plate : background,
    // Standing up, a shape's name is on a tag in the shape's colour, in the ink for that (as NodeMesh hands
    // them to the label), also when lying down it is a caption read against the sheet.
    '--so-tag': onTag?.ground,
    '--so-tag-ink': onTag?.ink,
  }

  return (
    <div
      ref={boxRef}
      className="so-editor"
      data-testid="label-editor"
      data-value={initial}
      data-low-view={low ? '' : undefined}
      data-font={node?.style.font}
      style={style}
    >
      <textarea
        ref={inputRef}
        className="so-editor__input"
        defaultValue={initial}
        rows={1}
        spellCheck={false}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        enterKeyHint="done"
        placeholder={type === 'node' ? (node?.kind === 'text' ? 'Text' : undefined) : amount ? 'Amount' : 'Label'}
        aria-label={trip ? TEXT_FIELD[trip] : amount ? 'Amount' : type === 'edge' ? 'Connector text' : 'Shape text'}
        aria-describedby={amount ? AMOUNT_SAYS : undefined}
      />
      {/* The words of a shape in their inks while they are typed: written by the session, read by nobody. */}
      {node && <div className={INKS_LAYER} aria-hidden="true" />}
      {amount && unit !== undefined && (
        <span className="so-editor__unit" data-before={isMoneySign(unit) ? '' : undefined}>
          {unit}
        </span>
      )}
      {amount && <p id={AMOUNT_SAYS} className="so-editor__says" role="alert" />}
    </div>
  )
}
