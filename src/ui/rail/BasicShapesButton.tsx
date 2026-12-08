import { useMemo } from 'react'
import type { ShapeKind } from '../../model/types'
import { HelpCard } from '../toolHelp/HelpCard'
import { helpWords } from '../toolHelp/words'
import { armKind } from './arm'
import { BASIC_SHAPES, basicEntries, basicTooltip, IMAGE_ENTRY, signatureKind } from './families'
import { FlyoutButton } from './FlyoutButton'
import { addImage } from './railOps'
import { chordOf, useRegistryVersion } from './run'
import { ShapeIcon } from './ShapeIcon'
import { TilePanel } from './TilePanel'

export interface BasicShapesButtonProps {
  /** The basic shape used last, if any: the one the button shows. */
  lastUsedKind?: string
  /** The plain shape kind the place tool is armed with, or null. */
  armedKind: ShapeKind | null
  /** True while a picture that was chosen is waiting to be placed. */
  placingImage: boolean
}

const ACTIONS = [IMAGE_ENTRY]

/**
 * The basic shapes behind one button: it shows the shape used last (the rounded box to begin with) and a
 * click arms it; the flyout holds them all with their keys, text, note and zone among them, and the image,
 * which opens the file picker. Every one keeps its single-key shortcut.
 */
export function BasicShapesButton({ lastUsedKind, armedKind, placingImage }: BasicShapesButtonProps) {
  // The keys on the tiles and in the tooltip come from the registry: follow it when commands arrive late.
  const registry = useRegistryVersion()
  const shown = signatureKind(lastUsedKind)
  const entries = useMemo(() => basicEntries(), [])
  const shortcut = chordOf(`insert.${shown}`)
  const words = helpWords({ kind: shown }, { name: BASIC_SHAPES, count: entries.length })
  return (
    <FlyoutButton
      name="basic"
      shows={shown}
      className="rail__group--basic"
      title={BASIC_SHAPES}
      label={basicTooltip(shown)}
      help={<HelpCard words={words} shortcut={shortcut} />}
      about={words.about}
      shortcut={shortcut}
      picture={<ShapeIcon kind={shown} />}
      armed={armedKind !== null || placingImage}
      onArm={(keep) => armKind(shown, keep)}
    >
      {({ close }) => (
        <TilePanel
          // The keys shown are read when the panel renders: draw it again when the registry changes.
          key={registry}
          title={BASIC_SHAPES}
          entries={entries}
          layout="grid"
          chordOf={(entry) => chordOf(`insert.${entry.id}`)}
          armedId={armedKind ?? (placingImage ? IMAGE_ENTRY : null)}
          startId={shown}
          onArm={(id, keep) => (id === IMAGE_ENTRY ? addImage() : armKind(id as ShapeKind, keep))}
          actions={ACTIONS}
          close={close}
        />
      )}
    </FlyoutButton>
  )
}
