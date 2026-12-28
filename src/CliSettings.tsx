import { Button, IconButton, SegmentedControl, Toggle } from '../packages/design-system/index.ts'
import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { commands, features, keys, type Access, type Feature } from './api/commands.ts'
import { cliAccess, type State } from './api/client.ts'
import type { Layer } from './model.ts'

export function CliSettings({
  initial,
  layer,
  preview,
}: {
  initial: State
  layer?: Layer
  preview?: Layer
}) {
  const [saved, setSaved] = useState<Access>()
  const [allowed, setAllowed] = useState<Feature[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, copy] = useState('')
  const [notice, notify] = useState('')
  const [executable, setExecutable] = useState<string | null>()
  const desktop = executable !== undefined
  const prefix =
    initial.project === 'copy'
      ? 'FORMA_COPY=' + initial.copy + ' '
      : initial.project !== 'workspace'
        ? 'FORMA_PROJECT=' + initial.project + ' '
        : desktop
          ? 'FORMA_PROJECT=workspace '
          : ''
  const command = executable
    ? prefix + "'" + executable.replaceAll("'", "'\\''") + "'"
    : prefix + 'node cli.ts'
  const changed = saved && keys.some((key) => saved.allowed.includes(key) !== allowed.includes(key))
  function show(access: Access) {
    setSaved(access)
    setAllowed(access.allowed)
  }
  useEffect(() => {
    cliAccess
      .load()
      .then(({ executable, ...settings }) => {
        setExecutable(executable)
        show(settings)
      })
      .catch((e) => setError(e.message))
  }, [])
  function select(next: Feature[]) {
    setAllowed(next)
    notify('')
  }
  async function save() {
    if (!saved || busy) return
    setBusy(true)
    setError('')
    try {
      show(await cliAccess.save({ ...saved, allowed }))
      notify('저장했습니다. 다음 명령부터 적용됩니다.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const guide = [
    '이 Mac에 설치한 Forma 앱의 CLI로만 현재 문서를 작업하세요. 저장소나 별도 설치는 필요 없습니다.',
    '아래 명령으로 권한과 사용법을 확인하세요. 모든 명령에서 환경 변수와 실행 경로를 그대로 유지하세요.',
    command + ' tools',
    command + ' --help',
    'tools가 허용한 명령만 사용하세요. 실패하거나 권한이 부족하면 중단하고 알려 주세요.',
    ...(saved?.allowed.includes('read')
      ? [
          command + ' list',
          'list에서 대상 ID와 revision을 확인하세요. 변경할 때는 --revision을 지정하고 충돌 시 중단하세요.',
          '일괄 편집은 허용된 경우 plan으로 확인한 뒤 apply에 --revision과 --plan을 지정하세요. 변경 후 다시 조회하세요.',
        ]
      : ['현재 조회가 꺼져 있습니다. 먼저 사용자에게 조회 허용을 요청하세요.']),
  ].join('\n')
  const examples = ['tools']
  if (saved?.allowed.includes('read')) {
    examples.push('list', 'validate')
    if (commands(saved.allowed).includes('plan')) {
      examples.push('plan 작업.json', 'apply 작업.json --revision 기준값 --plan 계획ID')
    }
    examples.push('tokens', 'components', 'audit')
    if (layer) examples.push('get ' + layer.id)
    if (preview) examples.push('preview ' + preview.id + ' --w 430')
  }
  if (saved?.allowed.includes('history') && saved.allowed.includes('read')) {
    examples.push('history list', 'history save 편집전 --revision 기준값', 'history compare 버전ID')
    if (
      saved.allowed.includes('transfer') &&
      (!initial.doc.library || saved.allowed.includes('library'))
    )
      examples.push('history restore 버전ID --revision 기준값')
  }
  if (saved?.allowed.includes('projects')) {
    if (saved.allowed.includes('read')) examples.push('project list')
    if (saved.allowed.includes('transfer')) examples.push('project new 새문서')
    if (saved.allowed.includes('export') && saved.allowed.includes('read'))
      examples.push('project pack design.forma.json')
  }
  if (saved?.allowed.includes('library')) examples.push('library-apply 작업.json --revision 기준값')
  if (saved?.allowed.includes('read') && saved.allowed.includes('library'))
    examples.push('library-merge 원본.json', 'library-sync status', 'library-sync plan 원본.json')
  if (saved?.allowed.includes('edit')) {
    if (layer?.type === 'text') examples.push('set ' + layer.id + ' --text-wrap word --height-mode hug')
    if (layer?.children)
      examples.push('layout ' + layer.id + ' --direction vertical --gap 12 --padding 16')
  }
  if (saved?.allowed.includes('create'))
    examples.push(
      ...['auto-layout', 'login', 'size-limits', 'responsive'].map(
        (file) => 'apply examples/' + file + '.json',
      ),
    )
  if (saved?.allowed.includes('export') && preview)
    examples.push(
      'export preview.svg --id ' + preview.id,
      'export-batch output --ids ' + preview.id + ' --formats png,pdf --scales 1,2',
    )
  return (
    <>
      <p className="scope">{initial.filename}</p>
      {error && <p role="alert">{error}</p>}
      {!saved ? (
        !error && <p>설정 불러오는 중</p>
      ) : (
        <>
          {desktop &&
            (executable ? (
              <>
                <p>CLI 실행 확인 완료</p>
                <p>매번 복사하지 않으려면 Forma → AI 도구 연결에서 Codex나 Claude Code를 선택하세요.</p>
                <Button
                  disabled={busy || !!changed}
                  onClick={() =>
                    navigator.clipboard
                      .writeText(guide)
                      .then(() => {
                        setError('')
                        copy(guide)
                      })
                      .catch(() =>
                        setError('AI 안내를 복사하지 못했습니다. 클립보드 권한을 확인하세요.'),
                      )
                  }
                >
                  {copied === guide ? 'AI 안내 복사 완료' : 'AI 안내 복사'}
                </Button>
                <p>
                  {changed
                    ? '설정을 저장한 뒤 복사하세요.'
                    : '터미널을 쓸 수 있는 AI에 붙여 넣고 작업을 요청하세요. 실행 경로와 문서 ID가 포함됩니다.'}
                </p>
              </>
            ) : (
              <p role="alert">CLI 실행을 확인하지 못했습니다. 앱을 다시 열고 CLI를 확인하세요.</p>
            ))}
          <fieldset disabled={busy}>
            <SegmentedControl label="명령 허용 범위">
              {(
                [
                  ['전체 허용', keys],
                  ['조회만', ['read']],
                  ['모두 끄기', []],
                ] as [string, Feature[]][]
              ).map(([label, list]) => (
                <Button
                  variant="segment"
                  key={label}
                  aria-pressed={list.length === allowed.length && list.every((k) => allowed.includes(k))}
                  onClick={() => select(list)}
                >
                  {label}
                </Button>
              ))}
            </SegmentedControl>
            {keys.map((key) => (
              <Toggle
                key={key}
                label={features[key].label}
                detail={features[key].commands.join(', ')}
                checked={allowed.includes(key)}
                onChange={(e) =>
                  select(e.target.checked ? [...allowed, key] : allowed.filter((k) => k !== key))
                }
              />
            ))}
            <Button variant="primary" disabled={!changed} onClick={save}>
              설정 저장
            </Button>
          </fieldset>
          <p role="status">
            {notice || '이 프로젝트의 CLI 권한만 바뀝니다. 일괄 편집도 허용한 작업만 실행합니다.'}
          </p>
          <h3>사용할 수 있는 명령</h3>
          <p>
            {desktop
              ? '앱에 포함된 명령을 터미널에서 실행하세요.'
              : '서버를 시작한 폴더에서 같은 환경 설정으로 실행하세요.'}
          </p>
          <p>외부 AI에 제공한 내용은 기기 밖으로 전송될 수 있습니다.</p>
          {executable !== null &&
            examples.map((example) => {
              const cmd = command + ' ' + example
              return (
                <div key={cmd} className="command">
                  <code>
                    {cmd
                      .split(/(--[a-z-]+)/g)
                      .map((part, i) => (i % 2 ? <span key={i}>{part}</span> : part))}
                  </code>
                  <IconButton
                    label="복사"
                    onClick={() =>
                      navigator.clipboard
                        .writeText(cmd)
                        .then(() => copy(cmd))
                        .catch(() => setError('명령을 직접 복사하세요.'))
                    }
                  >
                    {copied === cmd ? <Check /> : <Copy />}
                  </IconButton>
                </div>
              )
            })}
          {saved.allowed.includes('create') && (
            <p>예제는 새 페이지에 추가됩니다. 문서당 한 번만 실행하세요.</p>
          )}
        </>
      )}
    </>
  )
}
