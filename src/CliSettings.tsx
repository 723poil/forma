import { HelpRow } from './HelpRow.tsx'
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
      notify('저장했습니다.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const guide = [
    '현재 문서는 Forma CLI로 편집하세요.',
    '모든 명령에 아래 환경 변수와 실행 경로를 사용하세요.',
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
    examples.push('tokens', 'components', 'audit', 'font-check')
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
  if (saved?.allowed.includes('fonts'))
    examples.push('font-list', 'font-add 서체.ttf', "font-remove 'local:서체'")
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
  if (!desktop && saved?.allowed.includes('create'))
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
              <HelpRow
                title="CLI 사용 가능"
                action={
                  <Button
                    disabled={busy || !!changed}
                    onClick={() =>
                      navigator.clipboard
                        .writeText(guide)
                        .then(() => {
                          setError('')
                          copy(guide)
                        })
                        .catch(() => setError('AI 안내를 복사하지 못했습니다.'))
                    }
                  >
                    {copied === guide ? 'AI 안내 복사 완료' : 'AI 안내 복사'}
                  </Button>
                }
              >
                <p>
                  <strong>Codex, Claude Code</strong>Forma → AI 도구 연결에서 선택하세요.
                </p>
                <p>
                  <strong>다른 도구</strong>AI 안내를 복사해 붙여 넣으세요. 실행 경로와 문서 ID가
                  포함됩니다.
                </p>
              </HelpRow>
            ) : (
              <p role="alert">CLI 실행을 확인하지 못했습니다.</p>
            ))}
          <HelpRow title="권한">
            <p>
              <strong>현재 문서에만 적용</strong>외부 AI가 읽은 내용은 기기 밖으로 전송될 수 있습니다.
            </p>
          </HelpRow>
          {desktop && changed && <p role="status">저장 후 복사할 수 있습니다.</p>}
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
          {notice && <p role="status">{notice}</p>}
          {desktop ? (
            <h3>명령어</h3>
          ) : (
            <HelpRow title="명령어">
              서버를 시작한 폴더에서 같은 환경 설정으로 실행하세요.
              {saved.allowed.includes('create') && ' 예제는 문서당 한 번만 실행하세요.'}
            </HelpRow>
          )}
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
        </>
      )}
    </>
  )
}
