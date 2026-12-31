// Only commands listed here can be offered by the local CLI.
export const features = {
  read: {
    label: '문서 조회',
    commands: [
      'list',
      'get',
      'preview',
      'validate',
      'tokens',
      'components',
      'links',
      'inspect',
      'audit',
      'font-check',
    ],
  },
  create: { label: '페이지와 레이어 추가', commands: ['page', 'add'] },
  edit: { label: '속성과 배치 변경', commands: ['set', 'layout'] },
  remove: { label: '레이어 삭제', commands: ['remove'] },
  export: { label: '파일 내보내기', commands: ['export', 'export-batch'] },
  library: { label: '라이브러리 변경', commands: ['library-apply', 'library-merge', 'library-sync'] },
  projects: { label: '프로젝트 관리', commands: ['project'] },
  history: { label: '버전 기록', commands: ['history'] },
  transfer: { label: '파일 가져오기와 복구', commands: ['import', 'restore'] },
  fonts: { label: '로컬 글꼴 관리', commands: ['font-list', 'font-add', 'font-remove'] },
} as const
export type Feature = keyof typeof features
export const keys = Object.keys(features) as Feature[]
// New capabilities require explicit opt-in, even on documents without a settings file.
export const legacy: Feature[] = ['read', 'create', 'edit', 'remove', 'export', 'transfer']
export type Access = { allowed: Feature[]; revision: string }
export function commands(allowed: Feature[]) {
  const names: string[] = []
  for (const key of allowed) names.push(...features[key].commands)
  if (allowed.some((k) => k === 'create' || k === 'edit' || k === 'remove')) names.push('apply')
  if (allowed.includes('read') && names.includes('apply')) names.push('plan')
  return names
}
