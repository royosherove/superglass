import { useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo } from 'react'
import type * as THREE from 'three'
import { applyDotLook, createDotMaterial } from './dotMaterial'
import type { DotLook } from './dotMaterial'

/**
 * The material of one dot (dotMaterial.ts) for as long as its component is drawn: made once, given its look
 * whenever the look's values change, with a frame asked for so that the change is seen, and let go with the
 * component. A look is compared by its values, so one written anew at every render costs nothing.
 */
export function useDotMaterial(look: DotLook): THREE.ShaderMaterial {
  const invalidate = useThree((s) => s.invalidate)
  const material = useMemo(() => createDotMaterial(), [])
  useEffect(() => () => material.dispose(), [material])
  const values = JSON.stringify(look)
  useLayoutEffect(() => {
    applyDotLook(material, JSON.parse(values) as DotLook)
    invalidate()
  }, [material, values, invalidate])
  return material
}
