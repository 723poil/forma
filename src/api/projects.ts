export type ProjectRow = { id: string; name: string; pages: number; error?: string }
export type ProjectAction =
  { action: 'new'; name: string } | { action: 'save-as'; name: string; revision: string }
export type BundleInfo = {
  name: string
  pages: number
  images: { id: string; name: string; missing: boolean }[]
  fonts: string[]
  systemFonts: string[]
  localFonts: string[]
}
export const maxBundleBytes = 40 * 1024 * 1024
