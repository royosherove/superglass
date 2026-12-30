import { Check, Copy, TriangleAlert } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { VIEWER_IS_PUBLISHED } from '../../../embed/block/blockAddress.mjs'
import { blockPage } from '../../../embed/block/blockPage'
import { useDoc } from '../../../store/docStore'
import { Button, Field, Segmented, TextField } from '../../../ui/kit'
import { useCopy } from '../../../ui/kit/useCopy'
import { brandTypeOf } from '../../../look/brandType'
import type { ArchDocument } from '../../../model/types'
import { brandFilesOf } from '../../../look/brandFiles'
import type { BrandFiles } from '../../../look/brandFiles'
import type { BrandType } from '../../../look/brandType'
import { downloadBlob, exportFileName } from '../../download'
import { fieldsAsk, VIEW_CHOICES } from './embedFields'
import { useEmbedRow } from './embedRow'
import { embedSaid, fieldOf } from './embedSaid'
import type { EmbedMade } from './embedSaid'
import { EMBED_STACK, EMBED_WORDS, viewerSaid } from './embedWords'

/** Marks the button that copies the whole block: the keys of the window that export elsewhere press it. */
export const COPIES_THE_BLOCK = 'data-embed-copies-block'

type Card = (typeof EMBED_STACK)[number]

/**
 * One card of the stack: its number, its name, where its text is pasted, the text in a field of its own and the
 * button that copies it. A field draws a long div by its head and its foot, and scrolls inside itself; the
 * button always copies the whole. Where the clipboard refuses, the text of the field is selected, unless the
 * field draws it cut: a cut text is never offered as the part. Without a block the card says where its part
 * goes, and its button rests.
 */
function StackCard({ card, made }: { card: Card; made: EmbedMade | null }) {
  const name = useId()
  const field = useRef<HTMLDivElement>(null)
  const div = made && card.part !== 'scriptLine' ? fieldOf(made.div) : null
  const cut = div !== null && !('whole' in div)
  const { copied, says, copy } = useCopy(made?.[card.part] ?? '', cut ? undefined : field)
  const whole = card.part === 'block'
  return (
    <div className="xd__embed-card" role="group" aria-labelledby={name}>
      <div className="xd__embed-head">
        {card.number !== null && <span className="xd__embed-number">{card.number}</span>}
        <span id={name} className="xd__embed-name">
          {card.name}
        </span>
        <Button variant={whole ? 'primary' : 'default'} icon={copied === 'yes' ? <Check /> : <Copy />} disabled={!made} {...(whole && made ? { 'data-autofocus': '' } : {})} {...(whole ? { [COPIES_THE_BLOCK]: '' } : {})} onClick={() => void copy()}>
          {says ?? card.copy}
        </Button>
      </div>
      <p className="xd__embed-goes">{card.goes}</p>
      {made && (
        <div ref={field} className="xd__embed-field" role="textbox" aria-readonly aria-multiline aria-label={card.field} tabIndex={0}>
          {div &&
            ('whole' in div ? (
              <code>{div.whole}</code>
            ) : (
              <>
                {div.head}
                <span className="xd__embed-between">{div.between}</span>
                {div.foot}
              </>
            ))}
          {card.part !== 'div' && <code>{made.scriptLine}</code>}
        </div>
      )}
    </div>
  )
}

/**
 * A small drawn page beside the stack, for the eye alone: lines of text, and the places of the numbered parts
 * in the order of the stack. A screen reader gets the sentences of the cards.
 */
function PageSheet() {
  return (
    <div className="xd__embed-sheet" aria-hidden>
      <span className="xd__embed-sheet-caption">{EMBED_WORDS.sheet}</span>
      <span className="xd__embed-sheet-line" />
      <span className="xd__embed-sheet-line xd__embed-sheet-line--short" />
      {EMBED_STACK.map(
        (card) =>
          card.number !== null && (
            <span key={card.part} className={`xd__embed-sheet-place xd__embed-sheet-place--${card.part}`}>
              <span className="xd__embed-number">{card.number}</span>
            </span>
          ),
      )}
      <span className="xd__embed-sheet-line" />
      <span className="xd__embed-sheet-line xd__embed-sheet-line--short" />
    </div>
  )
}

/** Hands the browser a whole page that holds the block, as a file named after the drawing. */
function savePage(made: EmbedMade): void {
  downloadBlob(new Blob([blockPage(made.name, made.block)], { type: 'text/html' }), exportFileName(made.name, 'html'))
}

/**
 * The right side of the Export window while the row Embed in HTML is in hand: two fields that set the options
 * of the block of the open document, the block and its two parts as a stack in the order in which they stand in
 * a page, each with where it goes and a button that copies it, and a button that saves a whole page with the
 * block in it.
 *
 * The block is made once for a document and its options, and anew only when the document changes under the open
 * panel or a field sets another option: a height that the block does not take is said under its field and
 * changes nothing. Where the drawing makes no block, the sentence that says why stands above the stack and
 * every button rests. While the viewer is not published, the second sentence of the panel and the one by the
 * button that saves a page say so, and every button works as it does with a viewer that answers.
 *
 * Where the panel is short of room it scrolls: nothing in it is squeezed, so what stands under Height is never
 * covered, and a refusal is scrolled into sight. Each field has its label above it, so a narrow panel gives its
 * whole width to the choices of Opens in, which go onto a second row there, and to the sentence under Height; a
 * name of a button goes onto a second line, and the drawn page gives its room to the stack.
 */
/** The files of the font of the drawing's brand, once the server has answered: the block is then made with its letters. null: the server has them not; undefined: it has not answered. */
function useBrandFiles(doc: ArchDocument): BrandFiles | null | undefined {
  const [found, setFound] = useState<{ type: BrandType; files: BrandFiles | null }>()
  const type = brandTypeOf(doc.settings)
  useEffect(() => {
    let over = false
    if (type) void brandFilesOf(doc).then((files) => over || setFound({ type, files }))
    return () => {
      over = true
    }
    // The font alone is asked for, and it is the same one for as long as the drawing says it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type])
  return found && found.type === type ? found.files : undefined
}

export function EmbedPanel() {
  const doc = useDoc((s) => s.doc)
  const fields = useEmbedRow((s) => s.fields)
  const asked = fieldsAsk(fields)
  const { view, height } = asked.options
  const files = useBrandFiles(doc)
  const said = useMemo(() => embedSaid(doc, { view, height }, files), [doc, view, height, files])
  const made = 'refused' in said ? null : said
  const heightRow = useRef<HTMLDivElement>(null)
  const refused = asked.underHeight?.refused === true
  const viewer = viewerSaid(VIEWER_IS_PUBLISHED)
  // Why a height is not written is brought into sight when it is said: a short panel scrolls, and it may stand under the fold.
  useEffect(() => {
    if (refused) heightRow.current?.scrollIntoView({ block: 'nearest' })
  }, [refused])
  return (
    <div className="xd__options" role="group" aria-label={EMBED_WORDS.row}>
      <p className="xd__lead">{EMBED_WORDS.lead}</p>
      <p className="xd__embed-says">{viewer.head}</p>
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
      {'refused' in said && (
        <p className="xd__error" role="alert">
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden />
          <span>{said.refused}</span>
        </p>
      )}
      <div className="xd__embed-where">
        <div className="xd__embed-stack">
          {EMBED_STACK.map((card) => (
            <StackCard key={card.part} card={card} made={made} />
          ))}
        </div>
        <PageSheet />
      </div>
      {made?.lines.map((line) => (
        <p key={line} className="xd__embed-says">
          {line}
        </p>
      ))}
      <div className="xd__embed-page">
        <Button disabled={!made} onClick={() => made && savePage(made)}>
          {EMBED_WORDS.savePage}
        </Button>
        <p className="xd__embed-says">{viewer.byPage}</p>
      </div>
    </div>
  )
}
