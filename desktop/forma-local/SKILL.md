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

```sh
FORMA_PROJECT=workspace "$cli" tools
FORMA_PROJECT=workspace "$cli" list
```

tools가 허용한 명령만 실행한다. 조회할 수 있으면 list의 revision과 레이어 ID를 확인하고 필요한 항목만 get으로 읽는다. 변경 직전에 current로 선택을 다시 확인한다. 대상이 바뀌면 중단한다. 변경에는 --revision을 지정한다. 일괄 편집은 plan으로 결과를 검토한 뒤 apply에 --revision과 --plan을 함께 준다. 충돌하면 덮어쓰지 않는다. 변경 후 다시 조회해 결과를 알린다. 파일을 직접 수정하지 않는다.
