import { memo, useMemo } from 'react'
import { packArtwork } from '../../art'
import { useOfficialArt } from '../../art/official/useOfficialArt'
import { conceptLook } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import { HelpCard } from '../toolHelp/HelpCard'
import { helpWords, withSentence } from '../toolHelp/words'
import { armConcept } from './arm'
import { ArtIcon } from './ArtIcon'
import { familyEntries, familyTooltip, railPictureSize, signatureConcept } from './families'
import type { Family } from './families'
import { placeMark } from './familyMarks'
import { FlyoutButton } from './FlyoutButton'
import type { LibraryEntry } from './library'
import type { PackGroup } from './packGroups'
import { packSentence, packSentenceWithCount } from './packSays'
import type { PickLayout } from './pick'
import { ShapeIcon } from './ShapeIcon'
import { TilePanel } from './TilePanel'

export interface FamilyButtonProps {
  /** The group the button stands for: a category, or a pack, which also says what it is. */
  family: Family | PackGroup
  /** The diagram's shape theme: the pictures are the ones a shape dropped from here will have. */
  themeId: string
  /**
   * How the flyout lays the family out: the theme's choice for every family (`familyLayout`), whether or
   * not the theme has pictures for this one yet.
   */
  layout: PickLayout
  /** Id of the concept last used from this family, if any: the one the button shows. */
  lastUsedId?: string
  /** Id of the concept the place tool is armed with, or null. */
  armedId: string | null
}

interface ConceptPictureProps {
  concept: ConceptSpec
  themeId: string
  /** The family whose button this is, when its mark may stand in for a picture the theme does not have. */
  markOf?: string
  /** Side of the picture in px, where it is drawn off the rail's button. */
  size?: number
}

/**
 * A concept the way the theme draws it: its artwork, or its basic shape in the concept's colour when the
 * theme has no picture for it (a concept nobody has drawn yet, a zone, and every concept in the classic
 * theme). A flyout's tiles show the same pictures larger, the list of the bar's packs smaller (`size`). With
 * `markOf`, a basic shape carries that family's mark, if it has one (familyMarks.ts).
 */
export function ConceptPicture({ concept, themeId, markOf, size }: ConceptPictureProps) {
  useOfficialArt() // a set that comes or goes while the app runs: the button's picture is drawn again
  const look = conceptLook(concept, themeId)
  const artwork = packArtwork(look.art)
  if (artwork) return <ArtIcon artwork={artwork} size={size ?? railPictureSize(artwork.width, artwork.depth)} />
  const mark = markOf === undefined ? null : placeMark(markOf, look.kind, look.style.fill)
  return <ShapeIcon kind={look.kind} fill={look.style.fill} mark={mark} size={size} />
}

/** What usually goes with a row of a family, for the line under the tiles. */
function withOfRow(entry: LibraryEntry): string | undefined {
  return withSentence({ concept: entry.id, kind: entry.kind })
}

/**
 * One factory family on the rail. The button shows the family's signature concept (the one last used from
 * it, or its first) in the diagram's shape theme and a click arms that concept; the flyout beside it holds
 * the whole family.
 */
export const FamilyButton = memo(function FamilyButton({
  family,
  themeId,
  layout,
  lastUsedId,
  armedId,
}: FamilyButtonProps) {
  const shown = signatureConcept(family, lastUsedId)
  const entries = useMemo(() => familyEntries(family, themeId), [family, themeId])
  const armedHere = armedId !== null && family.concepts.some((concept) => concept.id === armedId)
  // The kind a shape added now would have, as the stage's card reads it.
  const words = helpWords(
    { concept: shown.id, kind: conceptLook(shown, themeId).kind },
    { name: family.group, count: family.concepts.length, about: packSentence(family) },
  )
  return (
    <FlyoutButton
      name="family"
      group={family.group}
      shows={shown.id}
      title={family.group}
      label={familyTooltip(family, shown)}
      help={<HelpCard words={words} />}
      about={words.about}
      // Among a theme's pictures, a family it has not drawn yet says which one it is with its own mark.
      picture={<ConceptPicture concept={shown} themeId={themeId} markOf={layout === 'grid' ? family.group : undefined} />}
      armed={armedHere}
      onArm={(keep) => armConcept(shown.id, keep)}
    >
      {({ close }) => (
        <TilePanel
          title={family.group}
          about={packSentenceWithCount(family)}
          entries={entries}
          layout={layout}
          withOf={withOfRow}
          armedId={armedHere ? armedId : null}
          startId={shown.id}
          onArm={armConcept}
          close={close}
        />
      )}
    </FlyoutButton>
  )
})
