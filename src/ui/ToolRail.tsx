import { Command, Hand, Keyboard, MousePointer2, MoveUpRight } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { useOfficialArt } from '../art/official/useOfficialArt'
import { awsPackLaysShapes } from '../model/defaults'
import { useShapeGrouping } from '../store/shapeGrouping'
import { useUI } from '../store/uiStore'
import { IconButton, Toolbar, ToolbarGroup } from './kit'
import { armedConcept } from './rail/arm'
import { AWS_SECTION } from './rail/aws'
import { AwsDoor } from './rail/AwsDoor'
import { useBarChoices } from './rail/barChoice'
import { BasicShapesButton } from './rail/BasicShapesButton'
import { ConceptLibrary } from './rail/ConceptLibrary'
import { BASIC_SHAPES, factoryFamilies, familyLayout } from './rail/families'
import type { Family } from './rail/families'
import { FamilyButton } from './rail/FamilyButton'
import { FamilyStrip } from './rail/FamilyStrip'
import { lastUsedOf, useLastUsed, useLastUsedByPack } from './rail/lastUsed'
import { barPacks, shownBeforeUse } from './rail/packGroups'
import { RailFrame } from './rail/railFrame'
import { chooseTool, openPalette, openShortcuts } from './rail/railOps'
import { chordOf, useRegistryVersion } from './rail/run'
import { useShapeTheme } from './rail/themes'
import './rail/rail.css'

/**
 * The tool rail: the tools, then the software factory, then the basic shapes and the library of everything,
 * with help at the foot. It is the same in the AI factory interface, in each of its views, and in Basic.
 *
 * The factory's shapes stand as the Library's two words group them: one button a pack ("By pack"), or one a
 * family of the catalogue ("By category"). Below, "family" is either. By pack a person chooses in the Library
 * which packs stand here ("Show on left bar…"); with none, the strip of families is not drawn at all.
 *
 * A family's button shows one of its concepts in the diagram's shape theme. Clicking it arms that concept;
 * the rest of the family is in the flyout beside it (the mark in its corner, a held press, a right-click,
 * or the Right arrow). Whatever is armed can also be dragged straight off the rail and dropped where the
 * pointer is released over the stage. Every button runs a command, so the rail does nothing the keyboard
 * cannot.
 */
export function ToolRail() {
  // Shortcuts in the tooltips come from the registry: follow it when commands are registered late.
  useRegistryVersion()
  const tool = useUI((s) => s.tool)
  const placing = useUI((s) => s.placing)
  // The pictures are the diagram's: a theme switch (from the library, a hotkey, undo) redraws the rail.
  const themeId = useShapeTheme()
  const used = useLastUsed()
  const usedByPack = useLastUsedByPack()
  const byPack = useShapeGrouping() === 'pack'
  const chosen = useBarChoices()
  const families = useMemo(() => (byPack ? barPacks(chosen) : factoryFamilies()), [byPack, chosen])
  // A set that comes or goes while the app runs: what each button shows before any use is asked again.
  useOfficialArt()
  const unused = byPack ? shownBeforeUse(families, themeId) : null
  /**
   * The concept a button shows. By pack: the one last used from the pack (until one is, what the family of its
   * name remembers), else the one that sets its icon apart from the others. By category: as it always was.
   */
  const shows = (family: Family) => (unused ? (lastUsedOf(family, usedByPack, used) ?? unused.get(family.group)) : used[family.group])
  /** Whether a concept stands on a button of the rail, which then lights for it; the library answers for the rest. */
  const onBar = (conceptId: string) => families.some((family) => family.concepts.some((one) => one.id === conceptId))
  // Tiles in a theme that has pictures, lines of basic shapes in one that has none: every family alike.
  const layout = useMemo(() => familyLayout(themeId), [themeId])
  /** The rail itself: its flyouts ask it where the stage starts (see RailFrame). */
  const rail = useRef<HTMLDivElement>(null)

  /** The packs that stood on the rail at the last drawing; null while it lists by category. */
  const stoodBefore = useRef<readonly Family[] | null>(null)
  // A tick in the Library has put one more pack on the rail: its button is rolled into sight. At the next frame:
  // the strip has measured its buttons by then and, where the pack is one too many for it, shows its arrows,
  // whose room comes from under the buttons.
  useEffect(() => {
    const before = stoodBefore.current
    stoodBefore.current = byPack ? families : null
    if (!byPack || before === null) return
    const came = families.filter((pack) => !before.some((stood) => stood.group === pack.group))
    if (came.length !== 1) return
    const frame = requestAnimationFrame(() => {
      const button = [...(rail.current?.querySelectorAll<HTMLElement>('[data-rail="family"]') ?? [])].find((one) => one.dataset.family === came[0].group)
      button?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [byPack, families])

  const concept = armedConcept(tool, placing)
  const placingImage = tool === 'place' && !!placing?.imageSrc
  const armedKind = tool === 'place' && placing?.kind && !placing.concept && !placing.imageSrc ? placing.kind : null

  return (
    <RailFrame value={rail}>
      <Toolbar ref={rail} orientation="vertical" flat className="rail" aria-label="Tools and shapes">
        <ToolbarGroup aria-label="Tools">
          <IconButton
            size="lg"
            icon={<MousePointer2 />}
            label="Select. Pick, move and resize things"
            shortcut={chordOf('tool.select')}
            active={tool === 'select'}
            tooltipSide="right"
            data-rail="select"
            onClick={() => chooseTool('select')}
          />
          <IconButton
            size="lg"
            icon={<Hand />}
            label="Hand. Drag to move around the diagram"
            shortcut={chordOf('tool.hand')}
            active={tool === 'hand'}
            tooltipSide="right"
            data-rail="hand"
            onClick={() => chooseTool('hand')}
          />
          <IconButton
            size="lg"
            icon={<MoveUpRight />}
            label="Connect. Drag from one shape to another"
            shortcut={chordOf('tool.connect')}
            active={tool === 'connect'}
            tooltipSide="right"
            data-rail="connect"
            onClick={() => chooseTool('connect')}
          />
        </ToolbarGroup>

        {families.length > 0 && (
          <FamilyStrip label={byPack ? 'Packs of shapes' : 'Factory shapes'}>
            {families.map((family) => (
              <FamilyButton
                key={family.group}
                family={family}
                themeId={themeId}
                layout={layout}
                lastUsedId={shows(family)}
                armedId={concept}
              />
            ))}
          </FamilyStrip>
        )}

        <ToolbarGroup className="rail__shapes" aria-label="Basic shapes and the library">
          <BasicShapesButton lastUsedKind={used[BASIC_SHAPES]} armedKind={armedKind} placingImage={placingImage} />
          <ConceptLibrary armed={concept} onBar={onBar} />
          {/* The door is the pack's: it stands where the pack of AWS brought a shape. */}
          {awsPackLaysShapes() && <AwsDoor armed={concept} lastUsedId={used[AWS_SECTION]} />}
        </ToolbarGroup>

        <ToolbarGroup className="rail__help" aria-label="Help">
          <IconButton
            size="lg"
            icon={<Command />}
            label="Find a command"
            shortcut={chordOf('help.palette')}
            tooltipSide="right"
            data-rail="palette"
            onClick={openPalette}
          />
          <IconButton
            size="lg"
            icon={<Keyboard />}
            label="Keyboard shortcuts"
            shortcut={chordOf('help.shortcuts')}
            tooltipSide="right"
            data-rail="shortcuts"
            onClick={openShortcuts}
          />
        </ToolbarGroup>
      </Toolbar>
    </RailFrame>
  )
}
