import { useCallback } from 'react'
import type { ReactElement, Ref, RefCallback } from 'react'

function assign<T>(ref: Ref<T> | undefined | null, value: T | null): void {
  if (typeof ref === 'function') ref(value)
  else if (ref) ref.current = value
}

/** One ref callback that feeds two refs: a component's own and the one its caller passed in. */
export function useMergedRef<T>(a: Ref<T> | undefined | null, b: Ref<T> | undefined | null): RefCallback<T> {
  return useCallback(
    (node: T | null) => {
      assign(a, node)
      assign(b, node)
      return () => {
        assign(a, null)
        assign(b, null)
      }
    },
    [a, b],
  )
}

/** The ref a caller put on an element (React 19 keeps it in props), so a wrapper can merge it with its own. */
export function refOf<T>(element: ReactElement<{ ref?: Ref<T> }>): Ref<T> | undefined {
  return element.props.ref
}
