export type ProjectRow = { id: string; name: string; pages: number; error?: string }
export type ProjectAction = (
  { action: 'new'; name: string } | { action: 'save-as'; name: string; revision: string }
) & { folder?: string }
export type BundleInfo = {
  name: string
  pages: number
  images: { id: string; name: string; missing: boolean }[]
  fonts: string[]
  systemFonts: string[]
  localFonts: string[]
}
export const maxBundleBytes = 144 * 1024 * 1024

export type Folder = { id: string; name: string }
export type DesignFile = ProjectRow & {
  folder: string
  location?: FileLocation
  download?: boolean
  favorite: boolean
  trash: boolean
  modified: number
  revision?: string
  bytes: number
  library: boolean
}
export type Catalog = { folders: Folder[]; files: DesignFile[]; desktop?: boolean }
export type Organize =
  | { action: 'folder'; name: string }
  | { action: 'rename-folder'; id: string; name: string }
  | { action: 'remove-folder'; id: string }
  | { action: 'move'; id: string; folder: string }
  | { action: 'favorite' | 'trash'; id: string; value: boolean }
  | { action: 'rename' | 'duplicate'; id: string; revision: string; name: string }

export type FileLocation = { folder: string; filename: string }
export type FileAction =
  'open' | 'reconnect' | 'save' | 'move' | 'reveal' | 'forget' | 'draft' | 'resume'
export type FileRequest = {
  action: FileAction
  id?: string
  revision?: string
  doc?: import('../model.ts').Doc
}
export type FileResult = {
  id?: string
  name?: string
  notice?: string
  location?: FileLocation
  systemFonts?: string[]
}
