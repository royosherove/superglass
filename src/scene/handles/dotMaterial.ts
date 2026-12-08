import * as THREE from 'three'

/**
 * Material for the small two-tone handles (squares, circles, and the upright capsule that changes a height).
 *
 * The shape is computed per pixel from a signed distance, so the border is exactly as wide as asked and the edge
 * is anti-aliased at any zoom, tilt and pixel density: a 9 pixel handle made of triangles and MSAA alone looks
 * soft and uneven. It ignores depth and is not tone-mapped: handles are interface, not part of the lit scene.
 */

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const FRAGMENT = /* glsl */ `
uniform vec3 uFill;
uniform vec3 uStroke;
uniform float uFillOpacity;
uniform float uOpacity;
// Size of the whole quad, and half the width and half the height of the shape inside it, all in pixels.
uniform float uQuad;
uniform vec2 uHalf;
uniform float uRadius;
uniform float uBorder;
// 0 leaves the shape plain, 1 draws the turning arrow inside it (the rotate knob), 2 an arrowhead up and one
// down (the height's capsule).
uniform float uGlyph;
varying vec2 vUv;

// Distance to an arc centred on +Y: sc is the sine and cosine of half its sweep (after Inigo Quilez).
float arcDistance(vec2 p, vec2 sc, float radius, float halfWidth) {
  p.x = abs(p.x);
  return (sc.y * p.x > sc.x * p.y ? length(p - sc * radius) : abs(length(p) - radius)) - halfWidth;
}

// Signed distance to a triangle (after Inigo Quilez).
float triangleDistance(vec2 p, vec2 p0, vec2 p1, vec2 p2) {
  vec2 e0 = p1 - p0;
  vec2 e1 = p2 - p1;
  vec2 e2 = p0 - p2;
  vec2 v0 = p - p0;
  vec2 v1 = p - p1;
  vec2 v2 = p - p2;
  vec2 q0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  vec2 q1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  vec2 q2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  float s = sign(e0.x * e2.y - e0.y * e2.x);
  vec2 d = min(
    min(vec2(dot(q0, q0), s * (v0.x * e0.y - v0.y * e0.x)), vec2(dot(q1, q1), s * (v1.x * e1.y - v1.y * e1.x))),
    vec2(dot(q2, q2), s * (v2.x * e2.y - v2.y * e2.x))
  );
  return -sqrt(d.x) * sign(d.y);
}

// Three quarters of a ring, open towards the top right, with an arrowhead on its upper end pointing clockwise.
float turningArrowDistance(vec2 p, float scale) {
  float r = 3.6 * scale;
  // Turned so the ring's opening (which the arc leaves at -Y) faces up and to the right.
  vec2 turned = vec2(-0.70710678 * p.x + 0.70710678 * p.y, -0.70710678 * p.x - 0.70710678 * p.y);
  float ring = arcDistance(turned, vec2(0.70710678, -0.70710678), r, 0.72 * scale);
  float head = triangleDistance(
    p,
    vec2(-0.4 * scale, r - 2.5 * scale),
    vec2(-0.4 * scale, r + 2.5 * scale),
    vec2(3.1 * scale, r)
  );
  return min(ring, head);
}

// An arrowhead pointing up in the upper half and one pointing down in the lower half. Folded about the middle,
// the two are one triangle with its tip away from it.
float twoArrowheadsDistance(vec2 p, float scale) {
  return triangleDistance(
    vec2(p.x, abs(p.y)),
    vec2(-3.6 * scale, 3.4 * scale),
    vec2(3.6 * scale, 3.4 * scale),
    vec2(0.0, 9.4 * scale)
  );
}

void main() {
  vec2 p = (vUv - 0.5) * uQuad;
  vec2 q = abs(p) - (uHalf - vec2(uRadius));
  // Signed distance to a rounded box (a circle, or a capsule, when the radius is half its width).
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
  float aa = max(fwidth(d), 0.0001);
  float inside = clamp(0.5 - d / aa, 0.0, 1.0);
  float core = clamp(0.5 - (d + uBorder) / aa, 0.0, 1.0);
  float alpha = inside * mix(1.0, uFillOpacity, core) * uOpacity;
  if (alpha <= 0.001) discard;
  vec3 color = mix(uStroke, uFill, core);
  if (uGlyph > 0.5) {
    float drawn = uGlyph > 1.5 ? twoArrowheadsDistance(p, uHalf.x / 7.0) : turningArrowDistance(p, uHalf.x / 8.0);
    float glyph = clamp(0.5 - drawn / aa, 0.0, 1.0);
    color = mix(color, uStroke, glyph * core);
  }
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
}
`

/** A capsule stands upright: as wide as its size and twice as tall, with round ends. */
export type DotShape = 'square' | 'circle' | 'capsule'

export interface DotLook {
  shape: DotShape
  /** Width of the shape in pixels. */
  size: number
  fill: string
  stroke: string
  border: number
  /** Opacity of the inside only (the border stays solid). */
  fillOpacity?: number
  opacity?: number
  /** Draw what the handle does inside it: the turning arrow in a circle (the rotate knob), an arrowhead up and one down in a capsule. */
  glyph?: boolean
}

/** Room around the shape inside its quad, so the anti-aliased edge is never clipped. */
const PADDING = 2

/** How tall a look's shape is, in pixels. */
function tall(look: Pick<DotLook, 'shape' | 'size'>): number {
  return look.shape === 'capsule' ? look.size * 2 : look.size
}

/** Side of the quad to draw a look on, in pixels. */
export function dotQuadSize(look: Pick<DotLook, 'shape' | 'size'>): number {
  return tall(look) + PADDING * 2
}

export function createDotMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uFill: { value: new THREE.Color('#ffffff') },
      uStroke: { value: new THREE.Color('#000000') },
      uFillOpacity: { value: 1 },
      uOpacity: { value: 1 },
      uQuad: { value: 1 },
      uHalf: { value: new THREE.Vector2(0.5, 0.5) },
      uRadius: { value: 0 },
      uBorder: { value: 1 },
      uGlyph: { value: 0 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
}

export function applyDotLook(material: THREE.ShaderMaterial, look: DotLook): void {
  const u = material.uniforms
  ;(u.uFill.value as THREE.Color).set(look.fill)
  ;(u.uStroke.value as THREE.Color).set(look.stroke)
  u.uFillOpacity.value = look.fillOpacity ?? 1
  u.uOpacity.value = look.opacity ?? 1
  u.uQuad.value = dotQuadSize(look)
  ;(u.uHalf.value as THREE.Vector2).set(look.size / 2, tall(look) / 2)
  u.uRadius.value = look.shape === 'square' ? Math.min(1.5, look.size / 4) : look.size / 2
  u.uBorder.value = look.border
  u.uGlyph.value = !look.glyph ? 0 : look.shape === 'capsule' ? 2 : 1
}

/** A unit square facing +Z, shared by every handle. */
export const UNIT_QUAD = new THREE.PlaneGeometry(1, 1)
