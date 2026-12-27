import type { MergeRow } from '../merge.ts'

export type SyncAction =
  | { action: 'plan'; source: string; components?: string[] }
  | { action: 'link'; source: string; components?: string[]; revision: string; sourceRevision: string }
  | { action: 'pull' | 'unlink'; revision: string; connection: string }
export type SyncInfo = {
  revision: string
  connection?: string
  name?: string
  sourceRevision?: string
  components?: string[]
  rows: MergeRow[]
  error?: string
  pending?: boolean
}
export type SyncStatus = SyncInfo & { projects: { id: string; name: string }[] }
export type SyncPlan = SyncInfo & { choices?: { id: string; name: string }[] }
