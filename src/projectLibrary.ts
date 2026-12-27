import type { Library } from '../packages/design-system/catalog.ts'

// Each creation returns independent values. These tokens never style the editor.
export function projectLibrary(): Library {
  return {
    version: 1,
    scope: 'project',
    mode: 'light',
    tokens: {
      accent: { type: 'color', name: '브랜드', value: '#714757', dark: '#e2b5c6' },
      action: { type: 'color', name: '주 동작', alias: 'accent' },
      panel: { type: 'color', name: '표면', value: '#ffffff', dark: '#342c31' },
      ink: { type: 'color', name: '본문', value: '#2b252a', dark: '#fffefe' },
      muted: { type: 'color', name: '비활성', value: '#71676c', dark: '#b9aeb4' },
      soft: { type: 'color', name: '보조 배경', value: '#f2ebee', dark: '#49383f' },
      small: { type: 'space', value: 6 },
      medium: { type: 'space', value: 12 },
      large: { type: 'space', value: 20 },
      corner: { type: 'radius', value: 12 },
      pill: { type: 'radius', value: 999 },
      compact: { type: 'size', value: 30 },
      regular: { type: 'size', value: 40 },
      body: { type: 'text', value: 14 },
      caption: { type: 'text', value: 12 },
      mediumweight: { type: 'weight', value: 550 },
    },
    components: {
      primary: {
        name: '주 버튼',
        props: {
          background: 'action',
          foreground: 'panel',
          height: 'regular',
          padding: 'medium',
          gap: 'small',
          radius: 'corner',
          fontSize: 'body',
          weight: 'mediumweight',
        },
        transitions: [
          { from: 'default', on: 'press', to: 'pressed' },
          { from: 'pressed', on: 'release', to: 'default' },
          { from: 'pressed', on: 'leave', to: 'default' },
          { from: 'default', on: 'click', to: 'loading' },
          { from: 'loading', on: 'delay', ms: 800, to: 'default' },
        ],
        variants: {
          pressed: { name: '눌림', props: { background: 'ink' } },
          disabled: { name: '비활성', props: { background: 'soft', foreground: 'muted' } },
          loading: { name: '로딩', props: { background: 'muted' } },
          compact: { name: '작게', props: { height: 'compact', fontSize: 'caption' } },
          'compact-disabled': {
            name: '작게, 비활성',
            props: { height: 'compact', fontSize: 'caption', background: 'soft', foreground: 'muted' },
          },
        },
      },
      badge: {
        name: '배지',
        props: {
          background: 'soft',
          foreground: 'accent',
          height: 'compact',
          padding: 'small',
          radius: 'pill',
          fontSize: 'caption',
        },
      },
      card: {
        name: '카드',
        props: {
          background: 'panel',
          foreground: 'ink',
          padding: 'large',
          gap: 'medium',
          radius: 'corner',
          fontSize: 'body',
        },
        parts: [{ id: 'action', component: 'primary', text: '계속' }],
      },
    },
  }
}
