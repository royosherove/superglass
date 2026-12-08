/**
 * The packages that draw the window or keep what it shows: React and its icons, three.js and its React renderer,
 * the stores' libraries. Each is how a package's name begins (`react` is `react-dom` too). No pure folder imports
 * one (`src/layering.test.ts`), and none comes along with Simulate's pure half (`src/factory/simulate/index.test.ts`).
 */
export const WINDOW_PACKAGES: readonly string[] = ['react', 'three', 'zustand', 'immer', '@react-three', 'lucide-react', 'use-sync-external-store']
