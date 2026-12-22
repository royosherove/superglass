import { Check, Copy, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { useDoc } from '../../../store/docStore'
import { Button, Field, Segmented, TextField } from '../../../ui/kit'
import { useCopy } from '../../../ui/kit/useCopy'
import { fieldsAsk, VIEW_CHOICES } from './embedFields'
import { useEmbedRow } from './embedRow'
import { embedSaid, fieldOf } from './embedSaid'
import { EMBED_WORDS } from './embedWords'

/** Marks the button that copies the whole block: the keys of the window that export elsewhere press it. */
export const COPIES_THE_BLOCK = 'data-embed-copies-block'

/**
 * The right side of the Export window while the row Embed in HTML is in hand: the block of the open document,
 * ready to paste, two fields that set its options, and three buttons that copy it whole, its script line and
 * its div.
 *
 * The block is made once for a document and its options, and anew only when the document changes under the open
 * panel or a field sets another option: a height that the block does not take is said under its field and
 * changes nothing. The field of the block draws a long div by its head and its foot; the buttons always copy the
 * whole. Where the clipboard refuses, the part of the pressed button is selected in that field, unless it draws
 * that part cut: a cut text is never offered as the block.
 *
 * Where the panel is short of room the field of the block yields and then the panel scrolls: the two fields keep
 * their height, so what stands under Height is never covered, and a refusal is scrolled into sight. Each field
 * has its label above it, so a narrow panel gives its whole width to the choices of Opens in, which go onto a
 * second row there, and to the sentence under Height; a name of a button goes onto a second line.
 */
export function EmbedPanel() {
  const doc = useDoc((s) => s.doc)
  const fields = useEmbedRow((s) => s.fields)
  const asked = fieldsAsk(fields)
  const { view, height } = asked.options
  const said = useMemo(() => embedSaid(doc, { view, height }), [doc, view, height])
  const made = 'refused' in said ? null : said
  const shown = made ? fieldOf(made.div) : null
  const whole = shown !== null && 'whole' in shown
  const field = useRef<HTMLDivElement>(null)
  const divPart = useRef<HTMLElement>(null)
  const scriptPart = useRef<HTMLElement>(null)
  const block = useCopy(made?.block ?? '', whole ? field : undefined)
  const scriptLine = useCopy(made?.scriptLine ?? '', scriptPart)
  const div = useCopy(made?.div ?? '', whole ? divPart : undefined)
  const heightRow = useRef<HTMLDivElement>(null)
  const refused = asked.underHeight?.refused === true
  // Why a height is not written is brought into sight when it is said: a short panel scrolls, and it may stand under the fold.
  useEffect(() => {
    if (refused) heightRow.current?.scrollIntoView({ block: 'nearest' })
  }, [refused])
  return (
    <div className="xd__options" role="group" aria-label={EMBED_WORDS.row}>
      <p className="xd__lead">{EMBED_WORDS.lead}</p>
      <p className="xd__embed-says">{EMBED_WORDS.loads}</p>
      <p className="xd__embed-says">{EMBED_WORDS.holds}</p>
      <Field label={EMBED_WORDS.opensIn} className="xd__embed-ask" stack>
        <Segmented size="sm" wrap disabled={!made} value={fields.view} options={[...VIEW_CHOICES]} onChange={(chosen) => useEmbedRow.getState().fill({ view: chosen })} />
      </Field>
      <div ref={heightRow} className="xd__embed-ask">
        <Field label={EMBED_WORDS.height} hint={asked.underHeight?.says} stack>
          <TextField size="sm" inputMode="numeric" disabled={!made} invalid={refused} value={fields.height} onChange={(typed) => useEmbedRow.getState().fill({ height: typed })} />
        </Field>
      </div>
      {made?.pastViewer && <p className="xd__embed-says">{EMBED_WORDS.pastViewer}</p>}
      {made && shown ? (
        <div ref={field} className="xd__embed-field" role="textbox" aria-readonly aria-multiline aria-label={EMBED_WORDS.field} tabIndex={0}>
          {'whole' in shown ? (
            <code ref={divPart}>{shown.whole}</code>
          ) : (
            <>
              {shown.head}
              <span className="xd__embed-between">{shown.between}</span>
              {shown.foot}
            </>
          )}
          <code ref={scriptPart}>{made.scriptLine}</code>
        </div>
      ) : (
        <p className="xd__error" role="alert">
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden />
          <span>{'refused' in said ? said.refused : ''}</span>
        </p>
      )}
      <div className="xd__embed-buttons">
        <Button variant="primary" icon={block.copied === 'yes' ? <Check /> : <Copy />} disabled={!made} {...(made ? { 'data-autofocus': '' } : {})} {...{ [COPIES_THE_BLOCK]: '' }} onClick={() => void block.copy()}>
          {block.says ?? EMBED_WORDS.copyBlock}
        </Button>
        <Button disabled={!made} onClick={() => void scriptLine.copy()}>
          {scriptLine.says ?? EMBED_WORDS.copyScriptLine}
        </Button>
        <Button disabled={!made} onClick={() => void div.copy()}>
          {div.says ?? EMBED_WORDS.copyDiv}
        </Button>
      </div>
      {made?.lines.map((line) => (
        <p key={line} className="xd__embed-says">
          {line}
        </p>
      ))}
    </div>
  )
}
