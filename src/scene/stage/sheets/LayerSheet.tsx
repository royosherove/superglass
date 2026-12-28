import { Line } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { Suspense, useLayoutEffect, useMemo, useRef } from 'react'
import type { ComponentRef } from 'react'
import * as THREE from 'three'
import { CONNECTOR_HALO, haloBandWidth, haloShown } from '../../../look/glow'
import type { Rect2 } from '../../../model/geometry'
import type { SheetShape } from '../../../model/layerSheet'
import { rectSheetBox, sheetOutline } from '../../../model/sheetPlace'
import type { Color, ID } from '../../../model/types'
import { useLayerOutOfFocus } from '../../../store/selectors'
import { useUI } from '../../../store/uiStore'
import { haloPaint, paintHalo, tuneHaloMaterial } from '../../edges/glow'
import { layerPresence, presenceOpacity } from '../../layerDive'
import { FIELD, standAbout } from '../../layerMotion/field'
import { sheetField, sheetSlide } from '../../layerMotion/motion'
import { sheetGive } from '../../layerRaise/sheetGive'
import { SheetSides } from '../../layerSize/SheetSides'
import { otherLightOnStage } from '../../look/standing'
import { WordsToCome } from '../../nodes/WordsToCome'
import { stageView } from '../viewState'
import type { NameColumn } from './namePlate'
import { NameTab } from './NameTab'
import { noRaycast } from './noRaycast'
import { ACTIVE, EDGE_LIGHT, sheetColors } from './palette'
import { pulseOf } from './pulse'
import { sheetsEdited } from './surface'
import { keepsOut, SHEET_DROP } from './solid'

/**
 * Sheets draw before the scene's other see-through things, bottom sheet first, in a fixed order. Sorting such big
 * overlapping planes by distance would make their tints flicker as the camera moves.
 */
export const SHEET_RENDER_ORDER = -1000
/** The wash, the shadows, the line of light along the border, the border, the tab and its name. */
const ORDERS_PER_SHEET = 6

/** The bands of the falloff of a glowing edge, the widest first: the widest lies lowest. */
const EDGE_BANDS = CONNECTOR_HALO.bands.toSorted((a, b) => b.widths - a.widths)
/** The side of the sheet in hand that is under the pointer or dragged: over the border, under the tab. */
const SIDE_ORDER = 3.5
/** What a solid sheet hides is cut out after everything of the sheet itself is drawn, and before the next sheet up. */
const MASK_ORDER = 5.5

/** A share of the way from one number to another: the first number itself at 0, the second at 1. */
const between = THREE.MathUtils.lerp

/** For the colour of a field between two looks: kept, so that no frame makes one. */
const OTHER = new THREE.Color()

/** Paints a material in the colour a share of the way from one colour to another. */
function paintBetween(material: { color: THREE.Color }, from: Color, to: Color, share: number): void {
  material.color.set(from).lerp(OTHER.set(to), share)
}

/** A floor takes the pointer for itself: nothing that lies behind it hears of a press, a click or the pointer passing. */
function keep(e: ThreeEvent<Event>): void {
  e.stopPropagation()
}
const FLOOR_HANDLERS = {
  onPointerOver: keep,
  onPointerMove: keep,
  onPointerDown: keep,
  onPointerUp: keep,
  onClick: keep,
  onDoubleClick: keep,
  onContextMenu: keep,
} as const

/**
 * The surface of a sheet, one unit wide and deep about its middle: the plane of a square sheet, else what its
 * outline holds.
 */
function Surface({ inside }: { inside: THREE.Shape | null }) {
  return inside ? <shapeGeometry args={[inside]} /> : <planeGeometry />
}

export interface LayerSheetProps {
  layerId: ID
  /** The box of the sheet: a sheet with an outline of its own lies in it and touches its four sides. */
  rect: Rect2
  /** The outline of the sheet (`Layer.sheetShape`): the surface, the mask, the shadows and every line along the edge take it. */
  shape: SheetShape
  /** World height of the layer's plane. */
  elevation: number
  name: string
  tint: Color
  background: Color
  active: boolean
  /**
   * The sheet forms or leaves (scene/layerMotion): for that time it wears the look of the sheet in hand,
   * whichever layer it is. Never in a picture or while the stage is presented: there every sheet is drawn alike.
   */
  lit: boolean
  /**
   * The layer has left the document and its sheet is drawn a moment longer while its field closes: it has no
   * name tab, takes no pointer and no ray, and draws nothing once the keeper of the motion has let go of it.
   */
  gone: boolean
  /**
   * The layer is hidden: nothing of its sheet is drawn and nothing of it takes the pointer, but its name tab
   * stands where it stood, so that the stage still says the layer exists and brings it back.
   */
  hidden: boolean
  /**
   * The layer shows and the sheets do not (the names stay without them): nothing of its sheet is drawn and
   * nothing of it takes the pointer; its name tab is the one it has with its sheet.
   */
  bare: boolean
  /** How solid the sheet is (`Layer.solid`): 0 the glass sheet, 1 a floor that hides what lies under it. */
  solid: number
  /** The sheet is outline only (`Layer.outlineOnly`): no surface and no shadow on it, its outer edge a striped line. */
  outlineOnly: boolean
  /** How strongly the edge of the sheet glows (`Layer.sheetGlow`), 0 … 1: 0 for a layer that says no glowing edge. */
  sheetGlow: number
  /** How much more of its colour the layer's solid sheet wears, 0 … 1 (`sheetTintOf`): 0 for the quiet wash. */
  sheetTint: number
  /** Shapes cast shadows (a document setting): the sheet catches them. */
  shadows: boolean
  /** Position in the stack, bottom = 0. */
  index: number
  /** Where the name tab hangs among the names of this sheet's plane (namePlate.ts, `nameColumns`); null for a sheet that has no tab. */
  tabColumn: NameColumn | null
  onTabWidth: (width: number) => void
}

/**
 * One layer's sheet in the 3D view: a faint tinted plane, a crisp border, the name tab and, when the document
 * has shadows switched on, the shadows that fall on it. All of it fades out as the view flattens into 2D and
 * down to a ghost while the camera has dived through the layer (docs/ARCHITECTURE.md §4.9); it steps back
 * while other layers are in focus, and is gone while the cut has taken its layer away.
 *
 * The sheet of the active layer is told from the others at a glance (palette.ts, `ACTIVE`): a stronger wash of
 * its colour, a wide border at full strength with a soft line of light along it, and a tab filled with its
 * colour. At the moment its layer becomes the active one it pulses once (pulse.ts). Its sides take the pointer:
 * a drag of one sizes the sheet, and `sheet-side` is that side drawn wide (scene/layerSize).
 *
 * A layer can make its sheet SOLID (palette.ts, `solidFill`; solid.ts): the wash turns, in even steps, into a
 * floor in the tone the glass has over the bare ground, and what lies under the sheet from the camera's eye goes
 * with it. A plain connector, which is drawn before the sheets, is painted over by the wash. A shape with its
 * name, a zone, a picture and the label of a connector are themselves drawn by as much as the sheets over them
 * let through (floorView.ts, `nodeThroughSheets` and `edgeThroughSheets`). No sheet that is partly solid writes
 * into the depth buffer. A floor does: `sheet-mask`, the same surface written into the depth buffer and nowhere
 * else, keeps out whatever else is drawn after the sheets (the grid, the work of a run). Nothing above the sheet
 * is touched by any of this. A floor keeps things out only while it is fully there (solid.ts, `keepsOut`): one
 * that fades (the dive, the cut, the switch to the flat view) or still forms lets the eye through at once. At
 * those same moments it takes the pointer: what cannot be seen through it cannot be pointed at.
 *
 * A layer can also leave nothing of its sheet but the EDGE (`Layer.outlineOnly`, the far left of the pane's
 * slider; palette.ts, `OUTLINE`): no wash, no mask, no shadow and no line of light of the layer in hand are drawn,
 * the border is a striped line whose stripes lie still in the world, and the name tab is as it always is. Such a
 * sheet has no `sheet-fill`, and the pointer goes through it as it goes through the glass sheet.
 *
 * A layer can give its sheet a GLOWING EDGE (`Layer.sheetGlow`; palette.ts, `EdgeLight`): a thin bright core on
 * the border and under it a falloff to both sides, as strong as the layer says, on the stage and in every
 * picture, clip and film of the 3D view, where no sheet is in hand. The falloff is the halo of a glowing
 * connector (its bands, its strength, its way of being laid down), so it steps back with every other halo while
 * a run is lit. A sheet with a surface that is in hand keeps its own, wider line of light and is drawn as it is
 * without the word. On a sheet that is outline only the core and the falloff are striped as the border is, in
 * hand or not. The light does not pulse. A sheet that forms or leaves wears the light of its field, and its own
 * light comes as the field lets go.
 *
 * A layer can give its sheet an OUTLINE other than the square (`Layer.sheetShape`; model/sheetPlace.ts,
 * `sheetOutline`): the surface, the mask, the shadows, the border, the line of light and the rims of a field are
 * then cut or drawn by that outline, which lies in the box of the sheet. A square sheet is the plane and the four
 * corners of its box, as it always was.
 *
 * Its parts are named for whoever reads the scene: the group `layer-sheet` carries `userData.layerId` and
 * `userData.active`, and holds `sheet-fill`, `sheet-glow` (the active sheet where it has a surface),
 * `sheet-border` and, where its layer says a glowing edge, the bands `sheet-halo` under the border, the widest
 * first, and `sheet-core` on it. In the flat view no sheet is drawn, the active
 * layer's neither: every one of them is gone there.
 *
 * A HIDDEN layer has no sheet, but its name tab stays on the stage, so that the layer can be shown again
 * there: the group is then `layer-tag` and holds the tab alone, on a fainter plate, whichever layer is in
 * hand. The tab is the same one before and after, so its eye keeps the keyboard through a hide and a show.
 *
 * A layer that shows while the sheets are hidden is BARE: the group is then `layer-name` and holds the tab alone,
 * on the plate that it has with its sheet, the filled plate of the layer in hand too.
 *
 * A layer that an act MADE forms like a field, and one that an act REMOVED closes the same way (scene/layerMotion/field.ts
 * is the course of the look and motion.ts keeps where on it a sheet is).
 * The whole group is the field: it stands shrunk about the place it opens from and runs outward to the sheet's
 * size, its border and its line of light drawn wide (the rim) and a second, fainter rim (`sheet-echo`) running
 * after it, its wash coming up and beating, lit as the sheet in hand is for that time; the name tab comes in as
 * the rim nears the edge. A sheet that has left the document
 * is this same component under the name `layer-sheet-leaving`, never `layer-sheet`. And a layer that stands at
 * another height because the stack changed slides there. At rest every number is the sheet's own.
 */
export function LayerSheet({ layerId, rect, shape, elevation, name, tint, background, active, lit, gone, hidden, bare, solid, outlineOnly, sheetGlow, sheetTint, shadows, index, tabColumn, onTabWidth }: LayerSheetProps) {
  const dimmed = useLayerOutOfFocus(layerId)
  /** In the hand of a person at work, and not in a film that shows the layer in hand of its recording: only then does the sheet pulse and do its sides take the pointer. */
  const worked = useUI((s) => active && sheetsEdited(s))
  /** How much of the sheet shows right now, for the name tab: the 2D ↔ 3D fade times the layer's presence. */
  const showing = useRef(0)
  const group = useRef<THREE.Group>(null)
  const fill = useRef<THREE.MeshBasicMaterial>(null)
  const mask = useRef<THREE.Mesh>(null)
  /** The sheet keeps what lies under it out of sight right now: its mask writes and its floor answers a ray. */
  const hides = useRef(false)
  const shadow = useRef<THREE.ShadowMaterial>(null)
  const border = useRef<ComponentRef<typeof Line>>(null)
  const glow = useRef<ComponentRef<typeof Line>>(null)
  const echo = useRef<ComponentRef<typeof Line>>(null)
  /** The glowing edge: the bands of its falloff, and its core. */
  const halo = useRef<Array<ComponentRef<typeof Line> | null>>([])
  const core = useRef<ComponentRef<typeof Line>>(null)

  const colors = sheetColors(background, tint, active && !hidden, dimmed, solid, outlineOnly, sheetGlow, sheetTint)
  /** What the sheet is mounted in: the look of the sheet in hand while its field shows, else its own. */
  const look = lit && !active && !hidden ? sheetColors(background, tint, true, dimmed, solid, outlineOnly, sheetGlow, sheetTint) : colors
  /** The plate of a hidden layer's tab steps back as a layer out of focus does; its name keeps its strength. */
  const tabFill = hidden ? sheetColors(background, tint, false, true).tab : colors.tab
  /** The sheet is a floor whenever it is fully there. */
  const floor = keepsOut(colors.cover, 1)
  /** The glowing edge is the sheet's own, whatever look its field lends it. */
  const edge = colors.edgeLight
  const glows = edge !== undefined
  const ink = edge?.ink
  const edgeInk = useMemo(() => (ink ? haloPaint(ink) : null), [ink])
  // Laid down, not blended, and not drawn until a frame has said how strong it is. (Hidden here and not by a
  // property of the line: what a line is handed, its material is handed too.)
  useLayoutEffect(() => {
    for (const band of halo.current) {
      if (!band) continue
      tuneHaloMaterial(band.material)
      band.visible = false
    }
  }, [glows, hidden, bare])
  // The floor answers a ray only while it hides: drawn, in the 3D view, and not faded by the dive or the cut.
  const raycastFloor = useMemo(
    () =>
      function (this: THREE.Mesh, raycaster: THREE.Raycaster, hits: THREE.Intersection[]): void {
        if (hides.current) THREE.Mesh.prototype.raycast.call(this, raycaster, hits)
      },
    [],
  )
  const order = SHEET_RENDER_ORDER + index * ORDERS_PER_SHEET
  /** The stripes of an outline-only sheet's edge, for every line that is drawn along it. */
  const stripes = colors.stripes && { dashed: true, dashSize: colors.stripes.dash, gapSize: colors.stripes.gap }
  const width = rect.maxX - rect.minX
  const depth = rect.maxZ - rect.minZ
  const centre: [number, number, number] = [(rect.minX + rect.maxX) / 2, 0, (rect.minZ + rect.maxZ) / 2]
  /** The corners of an outline that is not the square; null for the square. */
  const rim = useMemo(() => sheetOutline(shape, rect), [shape, rect])
  const outline = useMemo<[number, number, number][]>(
    () =>
      rim
        ? [...rim, rim[0]].map((point) => [point.x, 0, point.z])
        : [
            [rect.minX, 0, rect.minZ],
            [rect.maxX, 0, rect.minZ],
            [rect.maxX, 0, rect.maxZ],
            [rect.minX, 0, rect.maxZ],
            [rect.minX, 0, rect.minZ],
          ],
    [rect, rim],
  )
  /** What that outline holds, as the surface is laid: one unit wide and deep about its middle, north up. */
  const inside = useMemo(() => {
    if (!rim) return null
    const { x, z, width: across, depth: deep } = rectSheetBox(rect)
    return new THREE.Shape(rim.map((point) => new THREE.Vector2((point.x - x) / across, (z - point.z) / deep)))
  }, [rect, rim])

  // Opacities are set here rather than as props: they follow the camera every frame while the view switches.
  useFrame(({ invalidate, scene }) => {
    const sheet = group.current
    if (!sheet) return
    // A sheet that forms or leaves is its field (null at rest), a layer that slides is drawn on its way, and
    // one that is pulled lower than it can go stands a little under its place.
    const field = sheetField(layerId)
    standAbout(sheet, field, elevation - SHEET_DROP + sheetSlide(layerId) - sheetGive(layerId))
    const spatial = 1 - stageView.flat
    // A sheet that has left the document shows by its field alone: nothing of it once the keeper has let go.
    const strength = field ? field.strength : gone ? 0 : 1
    // The rig has already stepped the dive for this frame (it runs first): this is the layer's presence now.
    const visible = spatial * presenceOpacity(layerId) * strength
    // The name tab comes in as the rim nears the sheet's edge.
    showing.current = field ? visible * Math.max(0, (field.reach - FIELD.tabFrom) / (1 - FIELD.tabFrom)) : visible
    // A sheet that fades (the dive, the cut, the switch to the flat view) lets the eye through as soon as it goes.
    hides.current = keepsOut(colors.cover, showing.current)
    if (mask.current) mask.current.visible = hides.current
    sheet.visible = visible > 0.003
    if (!sheet.visible) return
    // How much of the field's look the sheet wears: a leaving sheet all of it, one that forms lets it go as its rim narrows.
    const light = field ? (gone ? 1 : field.rim) : 0
    const rim = 1 + FIELD.rim * (field ? field.rim : 0)
    // The pulse of a layer that has just become the active one: the wash and the line of light swell and settle.
    // Not while the sheet forms: the beat of its field is the pulse of a layer that has just come.
    const pulse = !field && worked ? pulseOf(layerId) : 0
    if (pulse > 0) invalidate()
    // What swells the surface: the pulse, or the beat of the field.
    const beat = field ? field.beat : pulse
    if (fill.current) {
      if (look !== colors) paintBetween(fill.current, colors.fill, look.fill, light)
      fill.current.opacity = Math.min(1, between(colors.fillOpacity, look.fillOpacity, light) + ACTIVE.pulseFill * beat) * visible
    }
    if (glow.current) {
      // A line of light that is the field's and not the sheet's own goes out with the field's look.
      glow.current.material.opacity = look === colors ? visible : visible * light
      glow.current.material.linewidth = look.glowWidth * (1 + ACTIVE.pulseGlow * pulse) * rim
    }
    if (edge && edgeInk) {
      // The sheet's own light comes as its field lets go of its look: none of it on a sheet that leaves.
      const own = visible * (1 - light)
      const behind = scene.background
      // With no background behind the scene there is nothing to glow against.
      const by = behind instanceof THREE.Color ? CONNECTOR_HALO.strength * haloShown(edge, own, otherLightOnStage()) : 0
      halo.current.forEach((band, at) => {
        if (!band) return
        const share = by * EDGE_BANDS[at].share
        band.visible = share > 0
        if (band.visible) paintHalo(band.material, edgeInk, behind as THREE.Color, share)
      })
      if (core.current) core.current.material.opacity = own
    }
    // A ghost catches no shadows (they would be the only solid thing left of it): they go before the sheet does.
    const presence = layerPresence(layerId)
    if (shadow.current) shadow.current.opacity = between(colors.shadowOpacity, look.shadowOpacity, light) * spatial * presence * presence * strength
    if (border.current) {
      if (look !== colors) paintBetween(border.current.material, colors.border, look.border, light)
      border.current.material.opacity = visible
      // An outline-only sheet has no wash and no line of light to carry the pulse: its line swells instead.
      border.current.material.linewidth = between(colors.borderWidth, look.borderWidth, light) * (1 + colors.borderPulse * beat) * rim
    }
    // The second rim of the field: inside the first while it follows, about the same place, and not drawn where the two are one.
    if (echo.current) {
      echo.current.visible = field !== null && field.echo < 1
      standAbout(echo.current, field && { origin: field.origin, reach: field.echo }, 0)
      echo.current.material.opacity = visible * FIELD.echoStrength
    }
  })

  // Mounted unseen: what shows of a sheet is its frame callback's to say, in every frame from the first, and a
  // sheet that has just come (a layer that forms most of all) is nowhere whole before that callback has run.
  return (
    <group ref={group} name={gone ? 'layer-sheet-leaving' : hidden ? 'layer-tag' : bare ? 'layer-name' : 'layer-sheet'} userData={{ layerId, active }} position-y={elevation - SHEET_DROP} visible={false}>
      {/* The sheet itself: none of it for a hidden layer or a bare one, whose tab alone is left. */}
      {!hidden && !bare && (
        <>
          {/* The surface: none at all for a sheet that is outline only. */}
          {!outlineOnly && (
            <mesh
              name="sheet-fill"
              userData={{ solid: colors.cover }}
              position={centre}
              rotation-x={-Math.PI / 2}
              scale={[width, depth, 1]}
              raycast={floor && !gone ? raycastFloor : noRaycast}
              renderOrder={order}
              {...(floor && !gone ? FLOOR_HANDLERS : null)}
            >
              <Surface inside={inside} />
              <meshBasicMaterial ref={fill} color={look.fill} transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
          )}
          {/* What a floor hides of the things drawn after it: depth alone, no colour (see the note above). */}
          {floor && !gone && (
            <mesh ref={mask} name="sheet-mask" position={centre} rotation-x={-Math.PI / 2} scale={[width, depth, 1]} raycast={noRaycast} renderOrder={order + MASK_ORDER}>
              <Surface inside={inside} />
              <meshBasicMaterial transparent colorWrite={false} depthWrite side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
            </mesh>
          )}
          {shadows && !outlineOnly && (
            <mesh position={centre} rotation-x={-Math.PI / 2} scale={[width, depth, 1]} raycast={noRaycast} renderOrder={order + 1} receiveShadow>
              <Surface inside={inside} />
              <shadowMaterial ref={shadow} depthWrite={false} />
            </mesh>
          )}
          {/* The falloff of a glowing edge: the bands of a halo under the border, the widest first, striped where the border is. */}
          {edge &&
            EDGE_BANDS.map((band, at) => (
              <Line
                key={band.widths}
                ref={(line) => void (halo.current[at] = line)}
                name="sheet-halo"
                points={outline}
                color={edge.ink}
                lineWidth={haloBandWidth(EDGE_LIGHT.line, band)}
                raycast={noRaycast}
                renderOrder={order + 2}
                {...stripes}
              />
            ))}
          {/* The line of light along the border of the active sheet: wider and softer, under the border itself. */}
          {look.glow && (
            <Line
              ref={glow}
              name="sheet-glow"
              points={outline}
              color={look.glow}
              lineWidth={look.glowWidth}
              transparent
              depthWrite={false}
              raycast={noRaycast}
              renderOrder={order + 2}
            />
          )}
          <Line
            ref={border}
            name="sheet-border"
            points={outline}
            color={look.border}
            lineWidth={look.borderWidth}
            transparent
            depthWrite={false}
            raycast={noRaycast}
            renderOrder={order + 3}
            {...stripes}
          />
          {/* The core of a glowing edge: thin, on the border, after it in the same turn. */}
          {edge && <Line ref={core} name="sheet-core" points={outline} color={edge.core} lineWidth={EDGE_LIGHT.coreWidth} transparent depthWrite={false} raycast={noRaycast} renderOrder={order + 3} {...stripes} />}
          {/* The sides of the sheet in hand take the pointer: a drag of one sizes the sheet. */}
          {worked && !gone && <SheetSides layerId={layerId} rect={rect} rim={rim} color={look.border} lineWidth={look.borderWidth} renderOrder={order + SIDE_ORDER} />}
          {/* The second rim of a field, there for as long as the field's look is: it runs after the first as a ripple follows a wave. */}
          {lit && (
            <Line ref={echo} name="sheet-echo" points={outline} color={look.border} lineWidth={look.borderWidth} transparent depthWrite={false} raycast={noRaycast} renderOrder={order + 3} {...stripes} />
          )}
        </>
      )}
      {/* The label font loads asynchronously; never let that blank the rest of the scene: a place-holder says that the tab is on its way. A sheet that has left has no tab. */}
      {!gone && tabColumn && (
        <Suspense fallback={<WordsToCome />}>
          <NameTab
            layerId={layerId}
            name={name}
            column={tabColumn}
            fill={tabFill}
            hoverFill={colors.tabHover}
            textColor={colors.tabText}
            showing={showing}
            renderOrder={order + 4}
            onWidth={onTabWidth}
          />
        </Suspense>
      )}
    </group>
  )
}
