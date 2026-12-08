import { useFrame, useStore } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ArchDocument } from '../../model/types'
import { getDoc } from '../../store/docStore'
import { shadowVolume } from './bounds'
import {
  aimOverheadLight,
  AMBIENT_INTENSITY,
  FILL_DIRECTION,
  FILL_INTENSITY,
  GROUND_INTENSITY,
  KEY_DIRECTION,
  KEY_INTENSITY,
  OVERHEAD_INTENSITY,
  SHADOW_MAP_SIZE,
  SKY_INTENSITY,
} from './lighting'
import { stageView } from './viewState'

/**
 * Lights, shadows and the renderer's colour handling. See lighting.ts for how the lights are balanced.
 *
 * Tone mapping is switched off on purpose. react-three-fiber's default (ACES) compresses highlights and
 * desaturates: a white box renders light grey and brand colours drift. A diagram is not a photograph; the
 * colour the user picked is the colour they must see.
 */
export function Lights() {
  const store = useStore()
  const overhead = useRef<THREE.DirectionalLight>(null)
  const aimedAt = useRef<ArchDocument | null>(null)

  useLayoutEffect(() => {
    const { gl } = store.getState()
    const previous = { toneMapping: gl.toneMapping, shadowType: gl.shadowMap.type }
    gl.toneMapping = THREE.NoToneMapping
    // The canvas asks for the "soft" shadow map type, which three.js has retired; this is its replacement
    // (filtered, with a soft edge set by the light's shadow radius).
    gl.shadowMap.type = THREE.PCFShadowMap
    return () => {
      gl.toneMapping = previous.toneMapping
      gl.shadowMap.type = previous.shadowType
    }
  }, [store])

  // In a frame callback rather than an effect: it must be right in the very frame that follows a document change
  // or a camera move, including frames an exporter steps by hand.
  useFrame(() => {
    const light = overhead.current
    if (!light) return
    const doc = getDoc()
    if (aimedAt.current !== doc) {
      aimedAt.current = doc
      aimOverheadLight(light, shadowVolume(doc) ?? undefined)
    }
    // The 2D view is flat: shadows from an upper layer would land far from their shape and read as dirt.
    // They fade in as the view tilts up into 3D. While fully off, the shadow map is not rendered at all.
    // Shadows are a document setting, off by default (they distract on the sheets).
    const strength = doc.settings.showShadows ? 1 - stageView.flat : 0
    light.shadow.intensity = strength
    light.shadow.autoUpdate = strength > 0
  })

  const sky = useMemo(() => new THREE.Color().setRGB(SKY_INTENSITY, SKY_INTENSITY, SKY_INTENSITY), [])
  const ground = useMemo(() => new THREE.Color().setRGB(GROUND_INTENSITY, GROUND_INTENSITY, GROUND_INTENSITY), [])
  // A directional light shines from its position toward its target (the origin): only the direction matters.
  const keyPosition = useMemo(() => KEY_DIRECTION.clone().multiplyScalar(1000), [])
  const fillPosition = useMemo(() => FILL_DIRECTION.clone().multiplyScalar(1000), [])

  return (
    <>
      <ambientLight intensity={AMBIENT_INTENSITY} />
      <hemisphereLight args={[sky, ground, 1]} />
      <directionalLight intensity={KEY_INTENSITY} position={keyPosition} />
      <directionalLight intensity={FILL_INTENSITY} position={fillPosition} />
      <directionalLight ref={overhead} intensity={OVERHEAD_INTENSITY} castShadow shadow-mapSize={[SHADOW_MAP_SIZE, SHADOW_MAP_SIZE]} />
    </>
  )
}
