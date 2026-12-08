import { BufferAttribute, BufferGeometry, CanvasTexture, LinearFilter, Mesh, ShaderMaterial, SRGBColorSpace, Vector2, Vector3 } from 'three'
import { LABEL_FONT_FAMILY } from '../fonts'
import { stageFrame } from './frame'

/**
 * A plate: words (and a little drawing) painted on a 2D canvas and shown in the scene on a quad that faces the
 * camera. What shapes show, the callouts, the caption and the card of a piece of work are all plates.
 *
 * They are part of the scene, not HTML over it, so an exported picture or video has them with nothing extra
 * to do (docs/design/ai-factory-core.md, 5.3). They are painted on a canvas rather than set by the scene's
 * text renderer because that one typesets in the background and shows the result a few frames later: an
 * export captures frame after frame without waiting, and every frame has to show the right words.
 *
 * A plate is placed by the graphics card, from the camera as it is when the frame is drawn:
 * - pinned to a point of the diagram and measured in pixels of the stage: one size on screen at any zoom;
 * - pinned and measured in world units, growing only as far as it must to stay readable from far away;
 * - or fixed to the frame itself.
 */

const VERTEX = /* glsl */ `
  uniform vec3 anchor;      // pinned: a point of the diagram. Fixed: x, y from 0 to 1 across the frame.
  uniform float pinned;     // 1 pinned to the diagram, 0 fixed to the frame
  uniform float inWorld;    // 1: size is in world units; 0: in pixels of the stage
  uniform vec2 shiftWorld;  // from the anchor, in the view's plane, in world units
  uniform vec2 shiftPixels; // and in pixels of the stage (y up)
  uniform vec2 size;
  uniform vec2 align;       // the point of the plate that is put there, 0..1 from its lower left corner
  uniform float minPixels;  // a plate in world units is never drawn lower than this, in pixels of the stage
  uniform float maxGrowth;
  uniform vec2 uvScale;     // the part of the canvas that is painted
  uniform vec2 resolution;  // of the drawing buffer
  uniform float pixelRatio; // pixels of the drawing buffer for one pixel of the stage
  varying vec2 vUv;

  void main() {
    vec2 corner = position.xy - align;
    vec2 toClip = 2.0 * pixelRatio / resolution;
    if (pinned > 0.5) {
      vec4 viewPosition = modelViewMatrix * vec4(anchor, 1.0);
      // The stage scales its whole content while a diagram bursts open or shrinks away.
      float scale = length(modelMatrix[0].xyz);
      if (inWorld > 0.5) {
        bool lens = projectionMatrix[2][3] == -1.0;
        float pixelsPerUnit = projectionMatrix[1][1] * resolution.y * 0.5 / (lens ? max(1.0, -viewPosition.z) : 1.0);
        float growth = clamp(minPixels * pixelRatio / max(size.y * scale * pixelsPerUnit, 1e-4), 1.0, maxGrowth);
        viewPosition.xy += (shiftWorld + corner * size * growth) * scale;
        gl_Position = projectionMatrix * viewPosition;
        gl_Position.xy += shiftPixels * toClip * gl_Position.w;
      } else {
        viewPosition.xy += shiftWorld * scale;
        gl_Position = projectionMatrix * viewPosition;
        gl_Position.xy += (shiftPixels + corner * size) * toClip * gl_Position.w;
      }
    } else {
      gl_Position = vec4(anchor.xy * 2.0 - 1.0 + (shiftPixels + corner * size) * toClip, 0.0, 1.0);
    }
    vUv = vec2(position.x * uvScale.x, 1.0 - (1.0 - position.y) * uvScale.y);
  }
`

const FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform float opacity;
  varying vec2 vUv;

  void main() {
    // The canvas is uploaded with its colours already multiplied by their alpha, so that the smoothed rim of
    // a plate picks up no dark fringe when it is drawn small.
    vec4 texel = texture2D(map, vUv);
    if (texel.a < 0.003) discard;
    gl_FragColor = vec4(texel.rgb / texel.a, texel.a * opacity);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= gl_FragColor.a;
  }
`

export interface PlateUniforms {
  map: { value: CanvasTexture }
  anchor: { value: Vector3 }
  pinned: { value: number }
  inWorld: { value: number }
  shiftWorld: { value: Vector2 }
  shiftPixels: { value: Vector2 }
  size: { value: Vector2 }
  align: { value: Vector2 }
  minPixels: { value: number }
  maxGrowth: { value: number }
  uvScale: { value: Vector2 }
  opacity: { value: number }
  resolution: { value: Vector2 }
  pixelRatio: { value: number }
}

export interface Plate {
  mesh: Mesh
  canvas: HTMLCanvasElement
  texture: CanvasTexture
  uniforms: PlateUniforms
  /** What was last painted on it, as its painter names it: the same words are not painted twice. */
  painted: string
  /** Forgets what was painted, so that the next painting is done whatever it says. */
  forget: () => void
  show: () => void
  hide: () => void
  dispose: () => void
}

/** The numbers of a plate that are not vectors: set together, by whoever places it. */
export function setPlate(plate: Plate, values: Partial<Record<'pinned' | 'inWorld' | 'minPixels' | 'maxGrowth' | 'opacity', number>>): void {
  const { uniforms } = plate
  if (values.pinned !== undefined) uniforms.pinned.value = values.pinned
  if (values.inWorld !== undefined) uniforms.inWorld.value = values.inWorld
  if (values.minPixels !== undefined) uniforms.minPixels.value = values.minPixels
  if (values.maxGrowth !== undefined) uniforms.maxGrowth.value = values.maxGrowth
  if (values.opacity !== undefined) uniforms.opacity.value = values.opacity
}

/** One unit square from (0, 0) to (1, 1), shared by every plate. */
let square: BufferGeometry | null = null
function unitSquare(): BufferGeometry {
  if (!square) {
    square = new BufferGeometry()
    square.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3))
    square.setIndex([0, 1, 2, 0, 2, 3])
  }
  return square
}

function noRaycast(): void {
  /* plates are read, not pressed: the pointer goes through to what is behind */
}

/**
 * A new plate, hidden until something is painted on it. `order`: its place among the see-through things of
 * the scene. `depthTest`: false draws it over everything, whatever stands in front of its anchor.
 */
export function createPlate(opts: { order: number; depthTest: boolean }): Plate {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 32
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.premultiplyAlpha = true
  texture.generateMipmaps = false
  texture.minFilter = LinearFilter
  texture.magFilter = LinearFilter
  const uniforms: PlateUniforms = {
    map: { value: texture },
    anchor: { value: new Vector3() },
    pinned: { value: 1 },
    inWorld: { value: 0 },
    shiftWorld: { value: new Vector2() },
    shiftPixels: { value: new Vector2() },
    size: { value: new Vector2(1, 1) },
    align: { value: new Vector2(0.5, 0.5) },
    minPixels: { value: 0 },
    maxGrowth: { value: 1 },
    uvScale: { value: new Vector2(1, 1) },
    opacity: { value: 1 },
    resolution: stageFrame.resolution,
    pixelRatio: stageFrame.pixelRatio,
  }
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: uniforms as unknown as ShaderMaterial['uniforms'],
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    depthTest: opts.depthTest,
    toneMapped: false,
  })
  const mesh = new Mesh(unitSquare(), material)
  mesh.visible = false
  // Placed in the vertex shader: the quad's own bounds say nothing about where it is drawn.
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.renderOrder = opts.order
  mesh.raycast = noRaycast
  const plate: Plate = {
    mesh,
    canvas,
    texture,
    uniforms,
    painted: '',
    forget() {
      plate.painted = ''
    },
    show() {
      mesh.visible = true
    },
    hide() {
      mesh.visible = false
    },
    dispose() {
      material.dispose()
      texture.dispose()
    },
  }
  return plate
}

/** Canvases grow in steps of this many pixels, so words that change a little do not make a new one each time. */
const CANVAS_STEP = 32
/** The largest side of a plate's canvas. */
const CANVAS_MOST = 2048

/**
 * Starts a painting of `width` × `height` units at `resolution` canvas pixels a unit. The context it returns
 * is cleared and scaled so that one unit is one unit; the plate's size and the part of its canvas that is used
 * are set. Null when the browser has no context to give.
 */
export function beginPaint(plate: Plate, width: number, height: number, resolution: number): CanvasRenderingContext2D | null {
  const { canvas, texture, uniforms } = plate
  const most = Math.min(resolution, CANVAS_MOST / Math.max(width, height, 1))
  const wide = Math.max(1, Math.ceil(width * most))
  const high = Math.max(1, Math.ceil(height * most))
  const canvasWide = Math.ceil(wide / CANVAS_STEP) * CANVAS_STEP
  const canvasHigh = Math.ceil(high / CANVAS_STEP) * CANVAS_STEP
  if (canvas.width !== canvasWide || canvas.height !== canvasHigh) {
    canvas.width = canvasWide
    canvas.height = canvasHigh
    // A texture keeps the size it was first given on the graphics card: another size is another texture.
    texture.dispose()
  }
  const context = canvas.getContext('2d')
  if (!context) return null
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.setTransform(most, 0, 0, most, 0, 0)
  uniforms.size.value.set(width, height)
  uniforms.uvScale.value.set(wide / canvasWide, high / canvasHigh)
  texture.needsUpdate = true
  return context
}

/** The font of a plate's words: the label font of the scene, at a weight of 500, 600 or 700. */
export function plateFont(weight: 500 | 600 | 700, size: number): string {
  return `${weight} ${size}px ${LABEL_FONT_FAMILY}`
}

let fontsLoaded = false
let fontsLoading: Promise<void> | null = null

/** True once the label font is known to be available to a canvas. */
export function plateFontsReady(): boolean {
  return fontsLoaded
}

/**
 * Makes sure the label font is loaded: a canvas draws with a fallback font, without complaint, when the font
 * it was asked for has not been used on the page yet. Resolves either way; plates are painted again afterwards.
 */
export function loadPlateFonts(): Promise<void> {
  if (fontsLoaded) return Promise.resolve()
  fontsLoading ??= Promise.all([500, 600, 700].map((weight) => document.fonts.load(plateFont(weight as 500 | 600 | 700, 16), 'Work 0123456789'))).then(
    () => {
      fontsLoaded = true
    },
    () => {
      fontsLoaded = true
    },
  )
  return fontsLoading
}
