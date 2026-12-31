---
name: forma-local
description: Find the installed Forma (포르마) macOS app and use its CLI to inspect or edit Forma designs, pages, layers and tokens. Forma 설치 확인, 포르마에서 열린 문서 조회, 시안 편집과 내보내기에 사용한다.
---

# Forma

같은 Mac의 터미널에서 실행한다. 저장소, Node.js, Homebrew가 필요 없다.
이 스킬의 실제 위치에서 앱에 포함된 CLI를 찾는다. 두 경로가 서로 다른 앱을 가리키면 현재 도구의 스킬을 사용한다.

```sh
skill="$HOME/.agents/skills/forma-local/SKILL.md" # Codex
# Claude Code에서는 다음 줄을 대신 사용한다.
# skill="$HOME/.claude/skills/forma-local/SKILL.md"
cli="$(dirname "$(/bin/realpath "$skill")")/../forma"
test -x "$cli" && "$cli" --help && "$cli" current
```

- 경로가 없거나 실행되지 않으면 중단하고 Forma 메뉴에서 AI 도구 연결을 확인하도록 안내한다. 별도 설치나 권한 변경은 하지 않는다.
- 설치 확인만 요청받았다면 문서 내용을 읽지 않는다. current는 열린 문서의 FORMA_PROJECT 또는 FORMA_COPY 값을 JSON으로 돌려준다. 빈 객체라면 사용자에게 대상 문서를 열어 달라고 한다. 요청과 대상이 다르거나 불분명하면 편집 전에 확인한다.
- 아래 예시에서 workspace를 확인한 ID로 바꾼다. 사본은 FORMA_PROJECT 대신 FORMA_COPY를 쓴다. 셸이 바뀌면 cli를 다시 설정한다. 명령마다 동일한 선택 값을 지정한다.
- Forma 앱 자체의 시안은 `FORMA_PROJECT=forma "$cli" validate`로 저장 위치와 리비전을 확인한다. 원본을 연결했다면 해당 파일에 바로 저장한다. 연결하지 않았다면 배포 시안이 바뀐 뒤 첫 실행에서 이전 디자인을 백업하고 갱신한다. 연결이나 갱신 오류가 나면 다른 문서에 대신 쓰지 않는다.

```sh
FORMA_PROJECT=workspace "$cli" tools
FORMA_PROJECT=workspace "$cli" list
```

tools가 허용한 명령만 실행한다. 조회할 수 있으면 list의 revision과 레이어 ID를 확인하고 필요한 항목만 get으로 읽는다. 변경 직전에 current로 선택을 다시 확인한다. 대상이 바뀌면 중단한다. 변경에는 --revision을 지정한다. 일괄 편집은 plan으로 결과를 검토한 뒤 apply에 --revision과 --plan을 함께 준다. 충돌하면 덮어쓰지 않는다. 변경 후 다시 조회해 결과를 알린다. 파일을 직접 수정하지 않는다.

## 로컬 글꼴

- 문서 조회가 허용되면 출력 전에 `font-check`로 사용 중인 이름, 레이어 ID와 `missing`을 확인한다. 레이어와 문자 범위, 컴포넌트 원본이 대상이다.
- 로컬 글꼴 관리가 허용되면 `font-list`에서 등록 이름, 패밀리, 스타일과 굵기를 확인한다. 사용자 요청이 있을 때만 지정한 파일을 `font-add "경로.ttf"`로 등록한다. 기존 문서 이름에 연결하려면 `--name 'local:기존 이름'`을 붙인다. 같은 이름의 다른 파일을 덮어쓰지 않는다.
- 반환한 `name`을 그대로 `set`의 `--font` 또는 문자 범위의 `font`에 사용한다. 한 문서에 여러 이름을 쓸 수 있다. 변경 전 리비전을 확인하고 적용 후 `font-check`를 다시 실행한다.
- `export-batch`에서 PNG와 PDF는 등록 파일을 사용한다. 누락 시 `retry`와 `results`를 보고한다. 사용자가 대체를 허용한 경우에만 `--fallback true`를 쓴다. SVG는 로컬 글꼴을 Pretendard로 대체한다.
- `font-remove 'local:등록 이름'`은 같은 컴퓨터의 모든 프로젝트에 영향을 준다. 명시적인 해제 요청 없이 실행하지 않는다. 다른 문서에 미치는 영향은 앱의 문서명 메뉴에서 글꼴 관리 → 등록 해제로 확인하고 취소할 수 있다. 글꼴 원본을 문서나 저장소에 넣지 않는다.
