export type VersionKind = 'manual' | 'auto' | 'disk' | 'draft' | 'restore'
export type VersionEntry = {
  id: string
  kind: VersionKind
  created: number
  label: string
  revision: string
  bytes: number
}
export type Versions = { revision: string; versions: VersionEntry[]; unreadable: number }
export type ConflictPair = { disk: string; draft: string; revision: string }
export type Difference = {
  revision: string
  from: string
  to: string
  name?: { before: string; after: string }
  library: boolean
  changes: {
    id: string
    name: string
    action: 'add' | 'remove' | 'edit'
    fields: { key: string; before: unknown; after: unknown }[]
  }[]
}
export type HistoryAction =
  | { action: 'save'; revision: string; label: string }
  | { action: 'compare'; revision: string; from: string; to: string }
  | { action: 'restore'; revision: string; id: string }
