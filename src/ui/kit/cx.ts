export type ClassValue = string | false | null | undefined

/** Joins class names, skipping falsy values: `cx('k-btn', active && 'is-active', className)`. */
export function cx(...classes: ClassValue[]): string {
  let out = ''
  for (const c of classes) {
    if (c) out += out ? ` ${c}` : c
  }
  return out
}
