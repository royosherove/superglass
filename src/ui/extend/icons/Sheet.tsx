import { useMemo, useState } from 'react'
import { drawableConcepts } from '../../../art/grammar'
import { parseArtwork } from '../../../art/parse'
import type { Artwork } from '../../../art/parse'
import { packArtwork } from '../../../art/registry'
import { makerOf } from '../../../extend/icons/handOver'
import type { IconsContent } from '../../../extend/icons/kind'
import { sheetSaid } from '../../../extend/icons/work'
import { BACKGROUNDS, CONCEPT_GROUPS } from '../../../model/defaults'
import type { ConceptSpec } from '../../../model/defaults'
import { Button, Dialog, Switch } from '../../kit'
import { ArtIcon } from '../../rail/ArtIcon'
import { railPictureSize } from '../../rail/families'
import './sheet.css'

/**
 * The sheet: a set tried on every concept. Every concept
 * of the catalogue that a set can draw, in the catalogue's groups, each drawn in the set at the size the rail
 * draws it, on the app's dark and light ground side by side. What the set drew by hand and what stands in for
 * the rest (its grammar, or Icon tiles for a set that has none) are told apart, with a switch that leaves the
 * set's own. Nothing is added by looking: the set is drawn from its content and never reaches the registry.
 */

/** The two grounds a diagram stands on when it is new and when it is on paper: the app's dark and light one. */
const GROUNDS = (['blueprint', 'paper'] as const).map((id) => BACKGROUNDS.find((preset) => preset.id === id)!)

interface SheetProps {
  name: string
  content: IconsContent
  onClose: () => void
  onNotNow: () => void
  onAdd: () => void
}

interface Drawn {
  concept: ConceptSpec
  artwork: Artwork
  /** Drawn by the set itself, by hand; else what stands in. */
  own: boolean
}

/** Every concept a set can draw as this set draws it: its own picture, else its grammar's, else Icon tiles'. */
function drawnBy(content: IconsContent): Drawn[] {
  const make = makerOf(content)
  const out: Drawn[] = []
  for (const concept of drawableConcepts()) {
    const own = Object.hasOwn(content.pictures, concept.id)
    const text = own ? content.pictures[concept.id] : make?.(concept.id)
    const artwork = text ? parseArtwork(text).artwork : packArtwork(`tiles/${concept.id}`)
    if (artwork) out.push({ concept, artwork, own })
  }
  return out
}

export function Sheet({ name, content, onClose, onNotNow, onAdd }: SheetProps) {
  const [onlyOwn, setOnlyOwn] = useState(false)
  const drawn = useMemo(() => drawnBy(content), [content])
  const shown = onlyOwn ? drawn.filter((one) => one.own) : drawn
  const footer = (
    <>
      <Switch checked={onlyOwn} onChange={setOnlyOwn} label="Only its own pictures" />
      <span className="xt__gap" />
      <Button variant="ghost" onClick={onNotNow}>
        Not now
      </Button>
      <Button variant="primary" onClick={onAdd} data-autofocus>
        Add to my app
      </Button>
    </>
  )
  return (
    <Dialog open onClose={onClose} title={name} description={`${sheetSaid(content)} Nothing is added by looking.`} width={920} className="xt-sheet-dialog" footer={footer}>
      <div className="xt-sheet" data-icons-sheet-body>
        {CONCEPT_GROUPS.map((group) => {
          const members = shown.filter((one) => one.concept.group === group)
          if (members.length === 0) return null
          return (
            <section key={group} className="xt-sheet__group">
              <h3 className="xt__title">{group}</h3>
              <div className="xt-sheet__grid">
                {members.map(({ concept, artwork, own }) => (
                  <figure key={concept.id} className="xt-sheet__cell" data-concept={concept.id} data-own={own ? '' : undefined} title={own ? `${concept.name}: its own picture` : concept.name}>
                    <span className="xt-sheet__pair">
                      {GROUNDS.map((ground) => (
                        <span key={ground.id} className="xt-sheet__ground" style={{ background: ground.color }} data-ground={ground.id}>
                          <ArtIcon artwork={artwork} size={railPictureSize(artwork.width, artwork.depth)} />
                        </span>
                      ))}
                    </span>
                    <figcaption className="xt-sheet__name">{concept.name}</figcaption>
                  </figure>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </Dialog>
  )
}
