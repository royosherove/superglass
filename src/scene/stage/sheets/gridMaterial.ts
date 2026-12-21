import * as THREE from 'three'
import { RIM_SIDES } from './gridRim'

/**
 * The grid, drawn by a fragment shader on a single quad: lines stay one pixel wide and crisp at any zoom, fade out
 * instead of turning to moiré when cells get too small (far away in perspective, or zoomed out), and cost the
 * same whether the whiteboard is 600 units wide or endless.
 *
 * Lines sit on multiples of the grid step in world space, with a stronger line every fifth step. Zoomed far out,
 * when single steps are too fine to draw, the fifth-step lines become the fine grid and every twenty-fifth
 * becomes the strong one, so there is always a grid to judge distances by.
 *
 * In the 3D view the grid ends at the box of its sheet (`uRect`) and, where that sheet has an outline of its own, at
 * its rim (`uSides`, ./gridRim.ts).
 *
 * As dots the same grid is a round dot where two of those lines would cross and nothing between them: a dot
 * keeps its size on the screen as a line keeps its width, and fades with the lines it stands for.
 *
 * As scanlines it is the lines that run west to east alone (along x of the drawing), as wide and as strong as
 * they are among the lines.
 */

const vertexShader = /* glsl */ `
  varying vec2 vPlane;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPlane = world.xz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform float uStep;
  uniform float uMinor;
  uniform float uMajor;
  uniform float uDots;
  uniform float uRows;
  uniform vec4 uRect;
  uniform float uConfine;
  uniform float uOpacity;
  uniform vec3 uSides[${RIM_SIDES}];
  uniform int uSideCount;
  varying vec2 vPlane;

  // Half the width of a dot, in pixels of the screen.
  const float DOT_RADIUS = 1.5;

  // How much of this pixel the dot on the nearest crossing covers. The way to the crossing is measured in pixels
  // of the screen, so a dot is round and of one size however the plane is turned.
  float disc(vec2 coord) {
    vec2 away = fract(coord - 0.5) - 0.5;
    vec2 right = dFdx(coord);
    vec2 down = dFdy(coord);
    float area = right.x * down.y - right.y * down.x;
    area = abs(area) < 1e-12 ? 1e-12 : area;
    vec2 onScreen = vec2(away.x * down.y - away.y * down.x, right.x * away.y - right.y * away.x) / area;
    return 1.0 - clamp(length(onScreen) - DOT_RADIUS + 0.5, 0.0, 1.0);
  }

  // x: how much of this pixel the nearest line of a grid with cells of 'size' covers (as scanlines: the nearest
  // line that runs west to east), or the dot on its nearest crossing.
  // y: 0 when those cells are too small on screen to draw as a grid, 1 when they are comfortably large.
  vec2 marks(float size) {
    vec2 coord = vPlane / size;
    vec2 pixel = max(fwidth(coord), vec2(1e-6));
    vec2 away = abs(fract(coord - 0.5) - 0.5) / pixel;
    float cell = 1.0 / max(pixel.x, pixel.y);
    float line = 1.0 - min(mix(min(away.x, away.y), away.y, uRows), 1.0);
    return vec2(mix(line, disc(coord), uDots), smoothstep(5.0, 12.0, cell));
  }

  // How far inside the rim of its sheet this pixel lies, in pixels of the screen: the least over the sides of the rim.
  float withinRim() {
    vec2 fromMiddle = vPlane - (uRect.xy + uRect.zw) * 0.5;
    vec2 right = dFdx(vPlane);
    vec2 down = dFdy(vPlane);
    float least = 1e6;
    for (int i = 0; i < ${RIM_SIDES}; i++) {
      if (i >= uSideCount) break;
      vec2 outward = uSides[i].xy;
      float pixel = max(abs(dot(outward, right)) + abs(dot(outward, down)), 1e-6);
      least = min(least, (uSides[i].z - dot(outward, fromMiddle)) / pixel);
    }
    return least;
  }

  void main() {
    vec2 fine = marks(uStep);
    vec2 fifth = marks(uStep * 5.0);
    vec2 coarse = marks(uStep * 25.0);
    // Each level is drawn at the quiet strength while it is the finest one visible, at the strong one otherwise.
    float alpha = fine.x * fine.y * uMinor;
    alpha = max(alpha, fifth.x * fifth.y * mix(uMinor, uMajor, fine.y));
    alpha = max(alpha, coarse.x * coarse.y * mix(uMinor, uMajor, fifth.y));

    // In the 3D view the grid belongs to its sheet; in the 2D view it is an endless whiteboard.
    vec2 pixel = max(fwidth(vPlane), vec2(1e-6));
    vec2 low = (vPlane - uRect.xy) / pixel;
    vec2 high = (uRect.zw - vPlane) / pixel;
    float inside = clamp(min(min(low.x, low.y), min(high.x, high.y)) + 0.5, 0.0, 1.0);
    if (uSideCount > 0) inside = min(inside, clamp(withinRim() + 0.5, 0.0, 1.0));
    alpha *= mix(1.0, inside, uConfine) * uOpacity;

    if (alpha < 0.003) discard;
    gl_FragColor = vec4(uColor, alpha);
    #include <colorspace_fragment>
  }
`

export interface GridUniforms {
  uColor: THREE.IUniform<THREE.Color>
  uStep: THREE.IUniform<number>
  uMinor: THREE.IUniform<number>
  uMajor: THREE.IUniform<number>
  /** 0 = lines, 1 = a dot on every crossing. */
  uDots: THREE.IUniform<number>
  /** 0 = the lines both ways, 1 = scanlines: the lines that run west to east alone. */
  uRows: THREE.IUniform<number>
  /** minX, minZ, maxX, maxZ of the sheet the grid belongs to. */
  uRect: THREE.IUniform<THREE.Vector4>
  /** 0 = endless, 1 = only inside `uRect`. */
  uConfine: THREE.IUniform<number>
  uOpacity: THREE.IUniform<number>
  /** The sides of the rim of a sheet with an outline of its own (./gridRim.ts, `rimSides`), three numbers each. */
  uSides: THREE.IUniform<Float32Array>
  /** How many sides `uSides` says: none for a grid that ends at its box. */
  uSideCount: THREE.IUniform<number>
}

/** Constructor parameters for one grid `ShaderMaterial`, with its own set of uniforms. */
export function gridShader(): THREE.ShaderMaterialParameters {
  const uniforms: GridUniforms = {
    uColor: { value: new THREE.Color('#ffffff') },
    uStep: { value: 20 },
    uMinor: { value: 0.06 },
    uMajor: { value: 0.12 },
    uDots: { value: 0 },
    uRows: { value: 0 },
    uRect: { value: new THREE.Vector4(-1, -1, 1, 1) },
    uConfine: { value: 0 },
    uOpacity: { value: 1 },
    uSides: { value: new Float32Array(RIM_SIDES * 3) },
    uSideCount: { value: 0 },
  }
  return { uniforms: { ...uniforms }, vertexShader, fragmentShader }
}

/** The uniforms of a material made from `gridShader()`. */
export function gridUniforms(material: THREE.ShaderMaterial): GridUniforms {
  return material.uniforms as unknown as GridUniforms
}
