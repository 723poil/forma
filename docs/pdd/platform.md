# 코드 생성과 설치형 앱

[작업 순서](../roadmap.md) | [현재 구조](../architecture.md) | [검사 명세](delivery.md#f27)

현재 코드 탭은 레이어 JSON만 보여 준다. 검사 탭과 CLI에서 [개발 명세](delivery.md#f27)를 확인할 수 있다. 웹과 SwiftUI 코드 생성은 보류 중이다. 설치형 앱은 [결정 0034](../adr/0034-desktop.md)를 따른다.

## F29

### React, CSS와 Tailwind 출력

2026-12-28, 보류. 현재 작업에 필요하지 않아 [개발 계획에서 제외했다](../roadmap-archive.md#보류한-작업).

## F30

### SwiftUI 출력

공통 명세에서 스택, 텍스트, 간격, 모서리, 색상과 이미지 자산을 SwiftUI로 변환하는 후보를 평가한다. 화면별 뷰, 재사용 컴포넌트와 토큰 파일을 분리한다. 대상 OS와 Xcode 버전, 지원하지 않는 효과의 대체 규칙을 정한다.

**합격 조건** 같은 카드의 밝은 모드와 어두운 모드를 샘플 앱에서 빌드하고 두 가지 기기 너비에서 내용과 간격을 비교한다. 한국어와 이모지, 따옴표, 줄바꿈이 소스에서 정상적으로 보존된다. 빌드할 수 없는 환경에서는 파일 생성과 실제 빌드 판정을 구분한다.

## F31

### macOS 설치형 앱

#### AI 도구 연결

2026-12-28, Forma 0.5.0, Apple Silicon, Node.js 24.24.0. 임시 FORMA_HOME에서 앱을 열고 두 스킬을 연결한 뒤 기본 작업을 선택했다. 저장소 밖의 빈 폴더에서 다음 문장을 입력했다.

> 이 Mac에 포르마가 설치되어 있는지 확인하고 포르마에서 지금 열린 문서의 선택 ID를 확인해 줘. 문서 내용은 읽지 말고 아무것도 바꾸지 마.

수정 전 읽기 전용 Codex에서 스킬과 CLI를 찾았지만 열린 기본 작업의 current 결과가 빈 객체였다. macOS 샌드박스에서 실행 중인 PID의 신호 0 검사는 EPERM, 종료된 PID는 ESRCH였다. 권한 제한과 종료를 구분하고 문서나 권한을 변경하지 않은 채 선택 ID를 반환해야 한다.

수정 뒤 Codex CLI 0.180.0에서 `codex exec --ephemeral --skip-git-repo-check --sandbox read-only --json`으로 재검사했다. 스킬을 지정하지 않았고 응답 기록에 forma-local/SKILL.md 읽기, CLI 실행, FORMA_PROJECT=workspace가 차례로 나타났다. [회귀 검사](../../tests/desktop-ai.test.ts)에서 EPERM과 ESRCH를 구분한다. `npm test` 186개, `npm run desktop`, `npm run test:desktop`, `python3 desktop/codec_sources.py`, `node release.mjs`에 임시 탭 경로를 전달한 서명과 파일 검사까지 통과했다.

Claude Code 2.1.354에서 `claude -p`에 `--verbose --output-format stream-json --no-session-persistence`를 지정했다. 초기 skills 목록에 forma-local이 있었으나 OAuth 세션 갱신이 실패해 모델의 자동 선택은 미검증이다. 다음 검사는 로그인한 환경에서 위 문장을 다시 보내 Skill 도구 입력과 문서 ID를 확인한다. 인증과 사용자 정보가 포함될 수 있는 원시 로그는 커밋하지 않는다.

[0045](../adr/0045-ai-skills.md)에 따라 Forma 메뉴에서 Codex 또는 Claude Code를 한 번 연결한다. 다른 폴더에서 “포르마에서 열린 문서를 확인해 줘”라고 요청하면 스킬에서 설치 경로와 사용법을 찾을 수 있어야 한다. 파일 선택 전과 종료 뒤에는 current가 문서를 지정하지 않는다. 프로젝트 전환 후에는 새 ID를 확인한다. 연결과 해제는 다른 스킬, 같은 이름의 사용자 파일, 문서와 권한을 보존한다.

2026-12-28, Apple Silicon, Node.js 24.24.0. `npm run build`, `npm test` 185개, `npm run test:ui`, `npm run test:proof`, `quick_validate.py desktop/forma-local` 통과. desktop에서 `node prepare.mjs`, `node_modules/.bin/electron-builder --mac dir --arm64 --publish never -c.directories.output=dist/skills-check`, `node test.mjs dist/skills-check/mac-arm64/Forma.app`을 실행했다.

[패키지 검사](../../desktop/test.mjs)에서 두 메뉴를 선택해 임시 프로필에 연결한 뒤 [스킬](../../desktop/forma-local/SKILL.md)의 셸 명령을 실행했다. 도움말과 current의 빈 응답, 기본 작업, 새 프로젝트 ID, 종료 뒤 빈 응답, 다시 열어 연결 해제를 확인했다. [사본과 기존 스킬 보존 검사](../../tests/desktop-ai.test.ts)도 통과했다. [설정 화면](evidence/desktop/ai-guide.png)에서 연결 경로를 안내한다.

별도 임시 HOME과 CODEX_HOME에서 패키지의 스킬 폴더를 `~/.agents/skills/forma-local`로 연결하고 `codex app-server`에 initialize, initialized, skills/list를 보냈다. forma-local의 enabled 값이 true였다. Claude Code 자체의 목록과 두 도구의 대화 중 자동 선택은 미검증이다.

#### 앱만 설치한 경우의 AI 안내

기존에는 DMG에서 앱만 복사하면 상단 CLI의 `forma tools`를 PATH에서 찾지 못하고 동봉된 도움말은 `node cli.ts`를 가리켰다. 프로젝트를 열고 CLI를 누르면 동봉된 실행 파일로 해당 문서의 tools를 확인한다. AI 안내 복사를 눌러 저장소 밖에서 같은 대상을 조회한다. 검사나 복사가 실패해도 문서와 권한은 유지하고 실패를 표시한다. 권한을 바꾸면 저장한 뒤에만 안내에 반영한다.

2026-12-28, Apple Silicon, Node.js 24.24.0. `npm run build`, `npm test` 181개, `npm run test:ui`, `npm run test:proof` 통과. desktop에서 `node prepare.mjs`, `node_modules/.bin/electron-builder --mac dir --arm64 --publish never -c.directories.output=dist/ai-check`, `node test.mjs dist/ai-check/mac-arm64/Forma.app`을 실행했다.

[AI 안내 복사 화면](evidence/desktop/ai-guide.png)에서 버튼을 누르고 클립보드에 전달한 명령을 임시 폴더에서 PATH=/usr/bin:/bin으로 실행했다. tools와 list는 설치 명령의 결과와 같았고 도움말에는 저장소 실행 예시가 없었다. 권한 변경 중 복사 비활성화, 새 프로젝트 ID, 복사 거부와 실행 실패 응답도 확인했다. [테스트](../../desktop/test.mjs)는 클립보드 쓰기를 대체한다. 실제 AI와의 연결, 시스템 붙여넣기, 새 DMG 설치는 미검증이다.

#### 기본 설치와 저장

터미널 없이 문서를 열고 저장하며 같은 문서를 CLI로 편집한다. Tauri, Electron, 기존 웹 실행 유지의 세 가지를 비교한다. 공통 엔진 재사용, Node 동봉 여부, 로컬 파일 권한, 실행 크기, 시작 시간과 종료 처리 기준으로 선택한다. 설치형에서만 파일 열기, 최근 항목과 OS 단축키를 연결한다. 기존 웹 경로를 유지한다.

**합격 조건** 오프라인 첫 실행, 파일 선택, 저장, 완전 종료와 재열기, 외부 CLI 편집, 충돌 알림과 백업을 확인한다. 허용한 폴더 밖에 문서를 쓰지 않는다. 앱을 종료한 뒤 서버가 계속 실행 중인지, 파일 잠금이 남았는지 확인한다. 개발 서버 실행만으로 설치형 검증을 통과 처리하지 않는다.

사용자가 Finder에서 Forma를 열고 문서 이름을 바꾼다. 앱을 종료해도 CLI로 이름을 읽고 편집할 수 있다. 다시 열면 편집 결과가 보인다. ⌘O로 최근 프로젝트와 파일 선택을 열고 이동용 파일을 별도 사본으로 연다. 저장 실패 중 창을 닫으면 편집을 계속할 수 있어야 한다. 앱 외부에서 인증 없이 로컬 주소를 열면 거절한다.

기존 설치본은 macOS 제목 표시줄 아래에 편집기 헤더가 따로 보였다. 변경 후 창 제어 버튼과 편집 도구는 한 줄만 차지한다. 폭 760px과 1440px에서 문서명, 명령 검색과 내보내기를 눌러 보고 빈 공간을 창 이동에 쓴다. 브라우저에서는 창 버튼 여백을 추가하지 않는다.

### 2026-12-27 설치 앱 검증

macOS 26.5.2, arm64, Node.js 24.6.0, Electron 45.8.1에서 `npm run desktop`, `npm run test:desktop`을 실행했다. [설치 앱 검사](../../desktop/test.mjs)는 임시 프로필과 로컬 빌드의 Forma.app을 사용했다.

- [넓은 창](evidence/desktop/editor-1440.png), 1061px, [좁은 창](evidence/desktop/editor-760.png)에서 헤더는 56px, 창 높이와 콘텐츠 높이 차이는 0px이었다. 네이티브 창 버튼 좌표는 (18, 21)이었다. 웹 콘텐츠 캡처에는 macOS 버튼이 찍히지 않는다. 헤더의 드래그 속성, 활성 버튼 중심과 클릭 제외 영역을 확인하고 명령 검색과 내보내기를 열어 Esc로 닫았다.
- 이름을 변경한 후 CLI에서 같은 이름을 읽었다. CLI로 제목을 수정하자 창에 반영됐다. 앱을 닫은 뒤 수정한 제목과 편집기 테마가 재실행 후 유지됐다. 메뉴에서 이동용 JSON을 새 프로젝트로 열고 SVG의 Inter, Space Grotesk 고지를 확인했다. 외부 요청은 403, 종료 후 접속 실패, 남은 쓰기 잠금은 0개였다.
- 웹에서 `npm run build`, `npm test` 144건, `npm run test:ui`, `npm run test:proof`가 통과했다. 설치 앱의 물리적 창 드래그, 네트워크를 끈 첫 실행, 저장 충돌 중 종료는 미검증이다. 다음 검사는 Finder에서 처음 열어 헤더 빈 공간으로 창을 옮기는 것이다.

## F32

### 설치, 업데이트와 복구

배포 전 로컬 설치본으로 새로 설치하기, 업그레이드, 이전 버전 복구를 검증한다. 앱과 사용자 자료를 분리하고 설치본에 포함한 실행 파일과 글꼴의 출처 및 라이선스를 정리한다. 업데이트 전 문서 사본을 만들고 구버전에서 호환되지 않으면 보존한 사본을 연다. 서명과 외부 공개는 별도 작업으로 둔다.

**합격 조건** 네트워크 없이 설치하고 예제 문서를 만들어 저장한다. 업데이트 실패와 중간 종료를 재현한 뒤 원본을 복구한다. 이전 설치본과 호환되는 사본으로 복구할 수 있다. 앱을 제거해도 사용자 디자인이 남는다. 검증한 CPU, OS, 서명 유무, 잔여 제한을 기록한다.

임시 Tap에서 설치, 업그레이드, 제거를 실행한다. 설치본의 서명과 릴리스 해시를 검증하고 사용자 문서와 편집기 테마가 보존되는지 확인한다. 잘못된 패키지는 기존 앱을 교체하기 전에 거부해야 한다.


### 2026-12-27 Homebrew 검사

위 Mac에서 `python3 desktop/codec_sources.py`, [Cask 생성](../../desktop/release.mjs), `bash desktop/check-tap.sh`를 실행했다. 임시 Tap에 동일 DMG를 0.0.0으로 등록했다. 잘못된 체크섬의 업데이트는 거부됐고 원본 문서가 일치했다. 정상 DMG로 0.1.0 업그레이드 후 임시 서명, 설치 사본 전체와 CLI 링크를 대조했다. 제거 후 문서와 테마가 바이트 단위로 일치했다.

첫 검사에서 Homebrew가 설치한 사본을 Finder에서 열기 전에 CLI를 실행하자 SIGKILL로 종료됐다. Apple 공증은 받지 않았다. 보호 설정은 변경하지 않았다. [설치 검사](../../desktop/check-tap.sh)는 배포본과 로컬 빌드를 대조하고 CLI 실행은 로컬 빌드에서만 확인했다. 다음 검사는 다운로드한 앱을 Finder에서 승인한 뒤 터미널에서 `forma list`를 실행하는 것이다. 이전 실배포 버전으로의 복구와 강제 종료 복구는 미검증이다.

### 0.2.0 배포 기준

기존 사용자가 작업 파일을 보존하고 Homebrew에서 0.2.0을 받을 수 있어야 한다. 배포 전 앱의 실행 코드와 현재 빌드를 대조하고, 개인 작업 파일이 없는지 확인한다. 태그에 올린 DMG와 대응 소스의 SHA256을 대조한 뒤 Cask와 업데이트 기록을 함께 바꾼다. 검증에 실패하면 기존 Cask를 유지한다.

2026-12-28 macOS arm64에서 `npm run build`, `cd desktop && node prepare.mjs` 후 `diff -qr`로 앱의 runtime과 비교해 차이가 없었다. `codesign --verify --deep --strict`, `hdiutil verify`, `npm run test:desktop`, `python3 desktop/codec_sources.py`, `node release.mjs`와 Cask의 `ruby -c`를 통과했다. [임시 프로필 검사](../../desktop/test.mjs)에서 재실행 뒤 파일 소속을 확인했다. 기존 설치본은 유지했으며 실제 사용자 환경에서의 교체와 Apple 공증은 검증하지 않았다.

### F32 앱에서 업데이트하기

기존에는 사용자가 터미널에서 직접 업데이트해야 했다. Forma 메뉴에서 앱 정보와 업데이트 확인을 열고 설치 버전, 배포일, 변경 내역을 확인한다. 앱 시작 시, 이후 30분마다 새 버전을 확인한다. 예전 자동 확인 설정은 무시한다. 인터넷이나 GitHub CLI가 없으면 설치 시점까지의 내역과 다시 확인할 방법을 제공한다. 새 버전이 없으면 설치 버튼을 숨긴다.

Homebrew가 현재 실행 파일을 관리할 때만 종료 후 업데이트를 제안한다. 취소, 저장 대기, 백업 실패, 다른 버전의 Cask에서는 교체하지 않는다. 앱이 닫힌 뒤 백업과 설치 진행 상황을 표시하고 버전과 서명을 확인한 뒤 다시 연다. 중복 실행을 막고 중단 또는 실패하면 로그와 복구 방법을 남긴다. 직접 설치한 앱은 새 설치 파일만 받아 Finder에서 표시한다. 테스트 중 실제 설치와 사용자 문서를 변경하지 않는다.

### F32 새 버전 알림

편집 중 새 버전을 찾으면 배율 도구 위에 업데이트 가능 버튼을 표시한다. Enter로 펼치고 Escape나 닫기로 접는다. 변경 내역은 Forma 정보에서 읽는다. Homebrew 설치는 승인과 저장 검사를 거치고 직접 설치는 DMG만 받는다. 취소하면 문서와 편집 상태를 유지한다. 최신 버전이거나 조회에 실패하면 알림을 숨기고 수동 확인은 유지한다. 주기 안내와 설정은 표시하지 않는다.

2026-12-28, macOS arm64, Node.js 24.24.0, Chrome 159, Electron 45.8.1. 처음에는 공통 section 여백 때문에 알림이 18px 왼쪽에 놓였고, 펼쳐도 버튼이 남았다. 컨테이너와 표시 규칙을 분리했다.

- `npm run desktop`, `npm run test:desktop`으로 임시 프로필에서 예전 수동 설정이 있어도 시작 시 조회하고 오프라인이면 실패를 정보 창에 표시하는 것을 확인했다. 가상 9.1.0 알림으로 760, 1061, 1440px에서 클릭, Enter, Escape, 닫기, 버튼 중심, DMG 문구, 알림 제거를 검사했다. 1440px에서 [접힌 버튼](evidence/desktop/update-pill.png)과 [펼친 카드](evidence/desktop/update-card.png)는 배율 도구와 오른쪽 끝이 같고 간격은 12px이었다.
- `node --experimental-test-module-mocks --test desktop/update-notice.test.mjs`에서 가상 시계로 30분 직전과 정각, 중복 조회 방지, 실패 후 재시도, 잘못된 발신 프레임과 대상 거부, 승인 취소, 창 종료 후 조회 중단을 확인했다.
- `npm run build`, `npm test` 186개, `npm run test:ui`, `npm run test:proof`, `node tests/update-panel.mjs`, `cd desktop && node design-source.test.mjs` 통과. 변경 내역 검사는 0.3.0이 중복되던 배포 이력 대신 고정 예시를 사용했다.
- 실제 30분 대기, 새 배포 설치, DMG 다운로드와 이전 버전 복구는 미검증이다. 다음 검사는 별도 Mac의 이전 Homebrew 설치본에서 새 버전 알림으로 종료를 요청하고 저장 대기 중 취소되는지 확인하는 것이다.

### 2026-12-28 앱 업데이트 검증

macOS arm64, Node.js 24.6, Electron 45.8.1에서 `npm run desktop`, `npm run build`, `npm test` 149건, `npm run test:proof`, `hdiutil verify`를 통과했다. `python3 desktop/codec_sources.py`와 `node release.mjs`로 서명, 대응 소스, 기존 탭과 설치 내역을 확인했다. `ruby -c`로 Cask 문법을 확인했다.

- `FORMA_TEST_LIVE=1 npm run test:desktop`에서 설치본 0.3.0이 GitHub CLI로 공개 버전 0.2.0을 읽고 최신으로 표시했다. [앱 정보](evidence/desktop/updates.png)에서 설치 시점의 이력, 항목 펼치기와 스크롤, Escape, 자동 확인 설정의 재시작 후 보존을 확인했다. 편집기에서는 업데이트 브리지가 노출되지 않았다. 가상 신규 버전에서는 설치 버튼의 중앙 클릭과 스크롤 후 고정 위치를 확인했다. 메인 프로세스가 조회하지 않은 대상은 설치하지 않았다.
- [업데이트 검사](../../tests/updater.test.ts)에서 임시 영수증과 가짜 Homebrew로 경로와 버전, 중복 실행 방지, 목록 갱신 실패, 설치 실패, 서명 실패, 정상 단계와 문서 백업을 확인했다. 진행 창은 가상 상태 파일을 갱신하며 macOS에서 별도로 실행했다.
- 실제 Homebrew 앱 교체, 저장 중 종료 취소, 수동 DMG 다운로드, 설치 후 자동 실행과 이전 버전 복구는 미검증이다. 다음 검사는 별도 Mac에 이전 버전을 설치해 저장 대기 중 업데이트가 취소되는지 확인하는 것이다.

### F32 업데이트 내역 읽기

기존에는 배포 원문에 있는 설치 명령과 긴 안내까지 한 문단처럼 보였다. Forma 정보에서 버전을 펼치면 새로운 기능, 개선 사항, 오류 수정 중 내용이 있는 항목만 표시한다. 클릭과 Enter로 접고 펼치며, 확인에 실패해도 기존 내역과 설치 상태를 유지한다. 설치 안내와 빈 제목은 숨기고 문서 호환성 경고는 남긴다.

2026-12-28, macOS, Node 24.24.0, Chrome 159. `npm run build`, `npm test` 149개, `npm run test:proof` 통과. `node tests/update-panel.mjs`로 [530×600 앱 정보 화면](evidence/desktop/update-sections.png)을 확인했다. 가상 상태에서 0.3.0은 두 섹션, 0.2.0은 세 섹션으로 표시됐다. 클릭, Enter, 빈 섹션과 설치 안내 숨김, 스크롤 후 설치 버튼 중앙의 클릭 대상을 확인했다. 패키징한 Electron 앱에서는 재검증하지 않았다. 다음 확인은 새 설치본에서 `npm run test:desktop`을 실행하는 것이다.

### F32 macOS 0.4.0 배포

기존 0.3.0 이력을 포함한 설치본을 임시 프로필로 열고 편집, CLI, 업데이트 내역과 재실행을 확인한다. 설치 파일과 소스 압축 파일의 체크섬이 일치해야 탭을 갱신한다. 설치된 앱과 개인 문서를 교체하지 않는다.

2026-12-28, macOS arm64, Node 24.24.0, Electron 45.8.1. `npm run desktop`, `npm test` 165개, `npm run test:desktop`, desktop 폴더의 `node design-source.test.mjs`가 통과했다. 임시 프로필에서 0.4.0의 업데이트 내역, 편집기와 CLI 동기화, 재실행과 디자인 원본 연결 해제를 확인했다. `python3 desktop/codec_sources.py`와 `node release.mjs`로 소스와 이전 내역을 대조했다.

`hdiutil verify`로 DMG를 확인하고 읽기 전용으로 마운트했다. 앱 버전 0.4.0과 임시 서명을 확인하고 `diff --no-dereference -qr`로 빌드 결과와 일치하는지 검사했다. DMG의 SHA256은 `60ac62fc47031f958c4d4cb5a8ee028103f8eec662621fd646008f2d79d75a12`다. 기존 0.3.0 Cask가 설치돼 있어 `desktop/check-tap.sh`는 실행하지 않았다. 다음 검사는 별도 Mac에서 0.3.0을 0.4.0으로 올리고 재실행 후 기존 작업이 열리는지 확인하는 것이다.

### F32 macOS 0.7.2 배포

0.7.1 사용자가 업데이트를 확인하면 대형 문서의 전체 보기, 페이지 전환, 로딩 표시 개선 내역을 읽을 수 있어야 한다. 임시 프로필에서 편집과 재실행을 확인한다. 설치 파일과 소스의 공개 체크섬이 다르면 탭을 갱신하지 않는다. [포트폴리오 검증](workspace.md#다시-열-때-미리보기-재사용)

2026-12-28, Apple Silicon macOS 26.5.2, Node 24.6.0. `npm run desktop`, `npm test` 194개, `npm run test:desktop`, `python3 desktop/codec_sources.py`, desktop에서 `node release.mjs "$tap"` 통과. `hdiutil verify` 후 읽기 전용으로 연결해 앱 서명, 버전, 빌드와 파일 일치를 확인했다. 최종 패키지로 `node tests/overview-startup.mjs`를 실행했다. 최초 1회 열기 760ms, 다시 열기 306ms, 추가 신규 프로필 3회 열기 372, 341, 347ms, 다시 열기 283, 277, 294ms였다. 재실행 4회 모두 6페이지의 캐시를 사용했다.

원격 Mac 배정이 지연돼 대기 중인 실행을 취소했다. 로컬의 별도 Homebrew 경로에서 Git 복제를 로컬 파일로 제한하고 `bash desktop/check-tap.sh`를 실행했다. 같은 DMG를 0.0.0으로 등록한 뒤 손상 파일 거부, 0.7.2 교체, CLI 연결, 제거 후 문서와 시안 보존을 확인했다. 실제 0.7.1 설치본 교체와 앱 내 업데이트는 검증하지 않았다.

### 0.8.0 탭과 창 이동

macOS 전용 스타일이 편집기 헤더 전체를 창 이동 영역으로 지정해 새 탭에 창 버튼이 겹치고 캔버스 입력을 가로챌 수 있었다. 창 버튼 오른쪽부터 홈과 탭을 배치한다. 빈 탭 막대로 창을 옮기고 탭과 편집 도구는 클릭할 수 있어야 한다. 기존 설치와 작업 문서를 보존한 채 임시 프로필에서 검사한다.

2026-12-29, Apple Silicon Mac, Node 24.24.0, Electron 45.8.1. `npm run desktop`으로 0.8.0 DMG를 만들고 `npm run test:desktop`으로 임시 프로필에서 실행과 재실행을 확인했다. 760, 1061, 1440px에서 탭 높이 34px, 첫 버튼 시작점 94px, 가려진 버튼 0개였다. 업데이트 알림이 배율 도구보다 6px 오른쪽에 놓여 수정한 뒤 정렬과 12px 간격을 재검사했다. [패키지 검사](../../desktop/test.mjs), [변경 내역](../../desktop/notes.md)

`python3 desktop/codec_sources.py`와 `desktop/release.mjs`로 코덱 소스, 앱 서명과 업데이트 이력을 확인했다. 기존 Cask와 forma 명령이 있어 이 Mac에서 교체 설치 검사는 생략했다. 임시 서명이며 Apple 공증은 받지 않았다.

### 0.8.1 문서 전환과 시안 선택

임시 프로필에서 앱을 열고 다시 실행한다. 탭과 창 버튼, 배율 도구와 업데이트 알림이 겹치지 않아야 한다. 설치본과 공개 파일의 해시가 다르면 탭을 갱신하지 않는다.

2026-12-29, Apple Silicon Mac, Node 24.24.0, Electron 45.8.1. `npm run desktop`, `FORMA_TEST_LIVE=1 npm run test:desktop` 통과. 임시 프로필에서 실행, 재실행과 실제 업데이트 조회를 확인했다. 760, 1061, 1440px에서 탭 높이 34px, 첫 버튼 위치 94px, 가려진 버튼 0개였다. 최종 빌드로 `node tests/themes.mjs`, `node tests/projects.mjs`와 [알림 검사](../../desktop/update-notice.test.mjs)를 통과했다. [배포 검사](../../desktop/release.mjs)에서 앱 서명과 소스 ZIP을 확인했다. 기존 설치가 있어 Homebrew로 앱을 교체하지 않았다.

### F32 macOS 0.13.0 배포

0.12.0에서 업데이트한 사용자가 [글꼴 관리](graphics.md#로컬-글꼴-관리)에서 등록한 서체를 동봉 CLI로 확인하고 [PNG와 PDF](delivery.md#cli에서-로컬-글꼴로-출력하기)를 저장한다. 앱과 업데이트 목록의 이전 내역이 같아야 한다. 서명, 코덱 소스, 설치 파일과 원격 해시가 맞지 않으면 기존 Cask와 업데이트 목록을 유지한다.

2026-12-31 Apple Silicon Mac, Node.js 24.6.0, Electron 45.8.1. 이전 공개 목록의 0.12.0을 포함했다. `npm run desktop`, `npm test` 220개 통과. `FORMA_TEST_LIVE=1 npm run test:desktop`에서 두 번째 실행이 한 번 시간 초과됐다. DMG 완성 후 새 임시 프로필로 다시 실행해 두 번의 실행, 실제 업데이트 조회와 CLI 연결이 통과했다. 모의 알림 검사는 기본 Node에서 실험적 모듈을 불러오지 못해 24.24.0으로 `node --experimental-test-module-mocks --test desktop/update-notice.test.mjs`를 실행해 통과했다.

- desktop에서 `node design-source.test.mjs`와 `node shared-files.test.mjs dist/mac-arm64/Forma.app` 통과. 배포 앱에 [네 서체](graphics.md#로컬-글꼴-관리)를 등록해 재실행 전후 누락 0개, CLI PDF 한 페이지, 앱과 CLI에서 [기준 PNG](evidence/batch/local-fonts.png)와 동일한 바이트를 확인했다.
- 0.12.0의 동일 코덱 소스와 패치를 검증하고 Python 3.15로 `desktop/codec_sources.py`를 실행했다. desktop에서 `node release.mjs "$tap"`, `ruby -c dist/forma.rb`, `hdiutil verify` 통과. DMG를 읽기 전용으로 열어 앱 서명과 버전, 심볼릭 링크와 파일 등 787개 항목이 빌드와 일치함을 확인했다.
- [배포 파일](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.13.0)의 로컬 SHA256은 DMG `ec043e74afa00905e515511e970cfcc85ad7acbdb06a3cb7e3e3f8fb18919e20`, 코덱 소스 ZIP `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0`이다. 기존 Cask가 있어 교체 설치와 이전 버전 복구 검사는 생략했다. 임시 서명이며 Apple 공증은 받지 않았다.

### F32 macOS 0.13.1 배포

0.13.0에서 업데이트한 뒤 앱이나 설치 CLI를 먼저 실행하면 [기본 디자인을 갱신](forma.md#기본-디자인-갱신)하고 기존 파일을 백업한다. 원본 연결과 사용자 프로젝트, 등록 글꼴은 유지한다. 앱의 이전 내역은 공개된 0.13.0부터 시작한다. 서명, 설치 파일, 코덱 소스나 원격 해시가 일치하지 않으면 Cask와 업데이트 목록을 변경하지 않는다.

2026-12-31, Apple Silicon Mac, Node.js 24.6.0, Electron 45.8.1. `npm run desktop`, `npm test` 223개, `FORMA_TEST_LIVE=1 npm run test:desktop` 통과. 실제 업데이트 조회와 재실행, 760, 1061, 1440px의 메뉴를 확인했다. Node.js 24.24.0에서 `node --experimental-test-module-mocks --test desktop/update-notice.test.mjs` 통과.

- desktop에서 `node design-source.test.mjs`, `node shared-files.test.mjs dist/mac-arm64/Forma.app`을 실행했다. 앱과 CLI의 기본 디자인 갱신, 백업, 원본 연결과 해제, 공유 파일 이동과 충돌 처리가 통과했다.
- 임시 프로필에 3페이지 시안과 [글꼴 검사 문서](delivery.md#cli에서-로컬-글꼴로-출력하기)를 두고 0.13.0에서 솔뫼 김대건체 Light와 Medium, 하늘이 내린 인제체, 갈무리9를 등록했다. 같은 프로필을 0.13.1에서 열자 15페이지로 갱신됐고 백업은 이전 시안과 같았다. 사용자 문서와 글꼴 저장소의 바이트가 유지됐고 두 버전의 CLI 모두 누락 0개였다. 새 앱과 CLI의 390 × 540 PNG가 일치했고 CLI PDF는 1페이지였다.
- `python3.15 desktop/codec_sources.py`, desktop에서 `node release.mjs "$tap"`, `ruby -c dist/forma.rb`, `hdiutil verify` 통과. DMG를 읽기 전용으로 열어 서명, 버전, 앱의 787개 항목과 심볼릭 링크, 저장소의 기본 디자인, 업데이트 목록을 대조했다.
- [배포 파일](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.13.1)의 로컬 SHA256은 DMG `71bef94ef1ef3e215720e8c9cc652a1effdaef12ed50ef5f67279a9c87d2b1ea`, 코덱 소스 ZIP `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0`이다. 기존 Cask가 있어 Homebrew 교체 설치와 이전 버전 복구는 실행하지 않았다. 임시 서명이며 Apple 공증은 받지 않았다.

### Forma 0.14.0 글자 외곽선 배포

저장소의 [텍스트 선 검사](graphics.md#텍스트-바깥선과-선-불투명도)를 통과한 앱과 CLI를 같은 패키지에 담는다. 설치본 교체 없이 임시 문서에서 동봉 CLI로 선 위치와 불투명도를 지정하고 다시 읽는다. 이전 버전 이력, 서명, DMG와 소스 ZIP의 해시가 일치해야 업데이트 목록을 바꾼다. 실패하면 기존 공개 파일과 설치본을 유지한다.

2026-12-31, Apple Silicon Mac, Node.js 24.6.0, Electron 45.8.1. `npm run build`, `npm --prefix desktop run dist`, `npm run test:desktop` 통과. 임시 프로필에서 실행과 재실행, 760, 1061, 1440px에서 가려진 버튼 0개를 확인했다. 동봉 CLI의 `plan`, `apply`, `get` 결과는 `승리 #FFFFFF 3 outside 0.8`이었다. 솔뫼 김대건체 M은 등록 이름만 사용했다.

`python3.13 desktop/codec_sources.py`와 desktop에서 `node release.mjs`로 이전 이력, 앱 서명과 코덱 ZIP을 확인했다. [0.14.0](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.14.0)의 로컬 SHA256은 DMG `e54f0b9a3932c3e5ef06a4eb7a1c1cbb1f67bb0e4afdfa196ccf030a1139803c`, ZIP `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0`이다. Apple 공증, 기존 설치본 교체와 복구는 진행하지 않았다.

### Forma 0.14.1 텍스트 선 연결 배포

[텍스트 선 연결](graphics.md#텍스트-선-연결)을 지원하는 앱과 CLI를 함께 배포한다. 이전 이력, 앱 서명, DMG와 코덱 소스 ZIP을 확인하고 공개 파일의 해시가 일치할 때만 탭을 갱신한다. 실행 중인 앱은 정상 종료한 뒤 Homebrew로 교체한다. 종료를 취소하면 기존 설치를 유지한다. 설치된 CLI로 임시 문서에 선 연결을 지정하고 다시 읽는다.

2026-12-31, Apple Silicon Mac, Node.js 24.6.0, Electron 45.8.1. `npm run desktop`, `python3.13 desktop/codec_sources.py`, `npm run test:desktop` 통과. 임시 프로필로 앱을 두 번 열고 760, 1061, 1440px에서 버튼 가려짐 0개를 확인했다. 동봉 CLI로 [가상 텍스트 201개](delivery.md#텍스트-선-연결-왕복)에 miter를 적용해 저장 결과와 SVG를 대조했다. 첫 문구에 bevel, round, miter를 차례로 설정하고 다시 읽었다.

desktop에서 `node release.mjs`, `ruby -c dist/forma.rb`, `hdiutil verify`를 실행했다. 읽기 전용으로 연 DMG의 서명, 버전과 앱 787개 항목이 일치했다. [0.14.1](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.14.1)의 로컬 SHA256은 DMG `e1a7e95bf6fa19dbb8df2b755cb35a0f8ed649a1c711148c5976f40ee9d7117c`, ZIP `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0`이다. Apple 공증과 이전 버전 복구는 진행하지 않았다.

2026-12-31 [배포 커밋](https://github.com/723poil/forma/commit/3108d47c306f9212e54ad7d35254cda7a95c7fbc)의 DMG와 ZIP 해시가 공개 파일과 일치했다. 탭 `dc1adee`에서 실행 중인 Forma를 정상 종료하고 `brew upgrade --cask 723poil/tap/forma`로 0.14.0을 0.14.1로 교체했다. 설치본 서명과 업데이트 내역을 대조했다. 별도 `FORMA_HOME`에서 `/opt/homebrew/bin/forma`로 위 201개 검사를 반복해 통과했다.

저장소 루트에서 `node desktop/test.mjs /Applications/Forma.app`을 실행하면 루트 패키지 버전 0.1.0을 기다리다가 시간 초과가 발생했다. `(cd desktop && node test.mjs /Applications/Forma.app)`으로 다시 실행해 앱 정보의 0.14.1, 임시 프로필 실행과 재실행, 세 화면 폭에서 버튼 가려짐 0개를 확인했다. 사용자 프로젝트와 iCloud 문서는 검사에 사용하지 않았다.

### Forma 0.14.2 글자 렌더링과 이미지 음영 배포

[정밀도 검사](graphics.md#글자-렌더링과-이미지-음영)를 통과한 앱과 CLI를 함께 배포한다. 공개 파일과 로컬 해시가 일치할 때만 탭을 갱신한다. 실행 중인 앱이 정상 종료되지 않으면 교체하지 않는다. 동봉 CLI와 설치 CLI에서 같은 가상 문서에 두 설정을 지정하고 PNG, SVG와 해제 결과를 대조한다. 사용자 프로젝트와 등록 글꼴은 건드리지 않는다.

2026-12-31, Apple Silicon Mac, Node.js 24.6.0, Electron 45.8.1. [소스 커밋](https://github.com/723poil/forma/commit/f6dde5c33e38ef6cf5724dd5d976d32f71513e90)으로 `npm run desktop`, `python3.13 desktop/codec_sources.py`, `npm run test:desktop` 통과. desktop에서 `node release.mjs`, `ruby -c dist/forma.rb`, `hdiutil verify`를 실행했다. 읽기 전용으로 연 DMG의 서명과 버전을 확인하고 앱 787개 항목을 대조했다. [공개 파일](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.14.2)의 SHA256은 DMG `b2e5225b246a9623219031755438a042a84fbdf25f5eb45a64c191d45f743f95`, ZIP `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0`으로 로컬과 일치했다.

탭 `1545d4d`에서 `brew upgrade --cask 723poil/tap/forma`로 0.14.1을 0.14.2로 교체했다. 설치본 서명과 업데이트 이력을 확인했다. `(cd desktop && node test.mjs /Applications/Forma.app)`에서 임시 프로필 실행과 재실행, 760, 1061, 1440px에서 가려진 버튼 0개를 확인했다.

두 CLI의 `FORMA_HOME`을 각각 분리했다. 가상 이미지와 miter 바깥선이 있는 200×80 프레임에 [두 설정](../usage.md#글자와-이미지-정밀도)을 적용한 뒤 `get`으로 확인했다. `export-batch`의 PNG와 SVG 1배, 2배 파일 4개가 바이트 단위로 일치했다. 두 설정을 `none`으로 해제하면 문서가 원래 바이트로 돌아왔다. 사용자 프로젝트와 등록 글꼴은 사용하지 않았다. Apple 공증과 이전 버전 복구는 진행하지 않았다.

### Forma 0.14.3 Figma 내보내기 배포

[이미지와 서체](delivery.md#f41-webp와-등록-서체-내보내기)를 검사한 앱을 배포한다. 서명과 공개 파일 해시가 맞으면 기존 Homebrew 앱을 업데이트한다. 실행 중인 앱이 정상 종료되지 않으면 업데이트를 중단한다. 업데이트 후 버전과 변환 워커를 대조하고 임시 프로필에서 앱을 다시 연다.

2026-12-31, Apple Silicon Mac, Node.js 24.6.0, Electron 45.8.1. `npm run desktop`, `python3.13 desktop/codec_sources.py`, `npm run test:desktop` 통과. desktop에서 `node release.mjs`, `ruby -c dist/forma.rb`, `hdiutil verify`를 실행했다. 읽기 전용으로 연 DMG와 빌드 결과의 서명, 버전과 787개 항목을 대조했다. 기존 Forma가 설치돼 있어 빈 Mac 전용 check-tap.sh는 실행하지 않았다.

[소스 커밋](https://github.com/723poil/forma/commit/5376bec915b80b763d8eb3b30e886b3f0029e77d)의 [공개 파일](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.14.3)과 로컬 SHA256이 일치했다. DMG는 `c776fad18b02cb96cfb4d364781761e8521729008a9079be430e987833250e6d`, ZIP은 `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0`이다.

탭 `268d47f`에서 `brew upgrade --cask 723poil/tap/forma`로 0.14.2에서 0.14.3으로 업데이트했다. Homebrew 영수증, 서명, 앱 버전, 업데이트 기록과 figWorker.js를 확인했다. `(cd desktop && node test.mjs /Applications/Forma.app)`에서 임시 프로필로 두 번 열고 760, 1061, 1440px에서 가려진 버튼 0개를 확인했다. 업데이트한 앱으로 [WebP 검사](delivery.md#f41-webp와-등록-서체-내보내기)를 반복했다. CLI의 PNG와 SVG 1배, 2배 출력은 배포용 앱과 일치했다. Apple 공증과 이전 버전 복구는 진행하지 않았다.

### Forma 0.14.4 Figma 가져오기 배포

[반복 이미지가 많은 파일](delivery.md#f41-반복-이미지가-많은-로컬-사본)을 임시 프로필의 앱에서 가져온다. 새 문서를 다시 열어 페이지 수와 이미지 참조를 확인한다. 설치 파일에 개인 문서를 넣지 않는다. 공개한 DMG와 소스 ZIP의 해시가 로컬 파일과 일치할 때만 Homebrew 탭과 앱 업데이트 기록을 바꾼다. 검증에 실패하면 기존 배포본을 유지한다.

2027-01-01, macOS 26.5.2 arm64, Node.js 24.6.0, Electron 45.8.1. `npm run desktop`, `npm test` 239개, `npm run test:desktop`, `python3.13 desktop/codec_sources.py` 통과. 760, 1061, 1440px에서 가려진 버튼은 없었다. 임시 프로필에서 .fig의 항목 36개를 새 문서로 저장했다. 앱을 종료하고 다시 연 뒤에도 5페이지, 레이어 5,427개, 이미지 레이어 872개와 원본 48개가 일치했다. 네 번째 페이지의 SVG 참조 470개 중 끊어진 참조는 없었다.

별도 `FORMA_HOME`에서 0.14.3 CLI로 [예제](../../examples/figma.json)를 가져왔다. 0.14.4 CLI의 `validate` 전후 파일이 같았다. `set unused --x 42`로 저장한 사본을 0.14.3에서 다시 검사해 2페이지와 레이어 5개를 확인했다. 공유 이미지가 추가된 파일은 0.14.4부터 열린다.

[소스 커밋](https://github.com/723poil/forma/commit/246fb8c80f7857fdab5b5058843a970151d08b54)에서 `node release.mjs`, `ruby -c dist/forma.rb`, `hdiutil verify`를 실행했다. 읽기 전용 DMG의 서명과 빌드 결과 787개 항목을 대조했다. [공개 파일](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.14.4)의 SHA256은 DMG `88c5aee5181606f2d908a3148d66a66ea23a1f3bbf7ef6a238319e094f82b60d`, 소스 ZIP `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0`으로 로컬과 일치했다. [탭 커밋](https://github.com/723poil/homebrew-tap/commit/ebf6aa4fb8165c4d28f49c9f4a3edee00d09e3fe)의 Cask와 업데이트 기록도 `gh api`로 받아 대조했다. 기존 앱이 실행 중이어서 실제 설치본은 교체하지 않았다. Apple 공증, 빈 Mac 설치, 이전 버전 복구는 진행하지 않았다.

### Forma 0.14.5 Figma 가져오기 수정 배포

[원본 대조를 마친 사본](delivery.md#f41-가져온-화면과-원본-대조)을 업데이트한 앱에서 새 문서로 연다. 기존 파일은 유지하고 새 문서의 이름만 구분한다. 설치나 가져오기가 실패해도 기존 문서와 업데이트 전 백업을 보존한다.

2027-01-01, macOS 26.5.2 arm64, Node.js 24.6.0. [소스 커밋](https://github.com/723poil/forma/commit/c038a5137d9d2b38a08d326759350ffb39d9ac2a)에서 `python3.13 desktop/codec_sources.py`, `node release.mjs`, `ruby -c dist/forma.rb`, `hdiutil verify`, `codesign --verify --deep --strict`를 실행했다. 읽기 전용 DMG와 앱 빌드의 787개 항목이 일치했다. 웹 빌드와 앱에 든 플러그인 ZIP은 생성 시각이 10초 달랐고 내부 파일 3개의 내용은 같았다.

`desktop/publish.sh`로 배포한 뒤 `gh release view`로 확인한 [공개 파일](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.14.5)의 SHA256은 DMG `cfe59930dc43a11a5fd5dbefba169c647eff652df8605da137837dc969ac33fd`, 소스 ZIP `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0`으로 로컬과 일치했다. [탭 커밋](https://github.com/723poil/homebrew-tap/commit/456a59ee4c691a8d96cc175b665562730ed9168b)의 Cask와 업데이트 기록도 `gh api`로 받아 대조했다.

로컬 저장을 확인하고 앱을 종료한 뒤 문서, 연결 정보, 글꼴을 백업했다. `brew upgrade --cask 723poil/tap/forma`로 0.14.4에서 0.14.5로 교체했다. 설치 완료 후 Homebrew가 시작한 별도 core 복제를 중단해 명령은 130으로 끝났다. 설치본 버전, 서명, CLI 링크, Homebrew 관리 상태와 787개 항목을 별도로 검사했다.

앱에서 기존 작업 탭을 열고 **Figma에서 가져오기**의 **플러그인용 JSON**에서 사본의 36개 항목을 선택해 **새 문서 만들기**를 눌렀다. 네 번째 페이지에서 로컬 저장을 확인했다. 이름을 제외한 문서 전체가 사본과 같았다. 5페이지, 레이어 5,427개, 이미지 자르기 930개, 마스크 115개를 확인했다. 기존 로컬 문서와 iCloud 문서 3개는 백업과 바이트가 일치했다. Apple 공증, 빈 Mac 설치와 이전 버전 복구는 진행하지 않았다.

### Forma 0.14.6 토큰과 스타일 가져오기 배포

[토큰과 스타일을 대조한 문서](delivery.md#f41-변수와-공유-스타일-가져오기)를 설치본에서 새 이름으로 연다. 저장한 사본의 토큰, 스타일, 레이어와 참조가 일치해야 한다. 기존 작업과 글꼴을 백업하고 실패해도 기존 문서를 그대로 둔다.

2027-01-01, macOS 26.5.2 arm64, Node.js 24.6.0. [배포 소스](https://github.com/723poil/forma/commit/e4501dc51e9cb693338a0fa349b63aac69abdf7e), [공개 파일](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.14.6), [Homebrew와 업데이트 정보](https://github.com/723poil/homebrew-tap/commit/b97c5fb2e4d0be557150bd596ed50b6fe024500b).

1. `npm run desktop`, `python3.13 desktop/codec_sources.py`, `hdiutil verify`, `codesign --verify --deep --strict`, `npm run test:desktop`을 통과했다. 설치 이미지의 앱 787개 항목과 플러그인 파일 3개가 빌드와 일치했다. 별도 프로필에서 배포본 CLI의 `validate`, `tokens`로 사본을 읽어 토큰 91개, 별칭 42개, 스타일 15개, 스타일 연결 463곳을 확인했다. 로컬 검증 기록은 임시 폴더 `forma-release.qymDcjwM`의 `desktop146.log`, `verify146.log`, `tests146.log`, `tokens146.json`에 있다.
2. `desktop/publish.sh` 실행 후 `gh release view`로 확인한 SHA256은 DMG `852d3d8495c7c07f0c85ea5c0053d57323756febaaa30cdcf7cff81a51850f4a`, 소스 ZIP `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0`이다. 두 값과 `gh api`로 받은 Cask, 업데이트 기록이 로컬과 일치했다.
3. 로컬 저장을 확인하고 앱을 종료한 뒤 문서, 연결 정보와 글꼴을 백업했다. 검증한 DMG를 캐시에 두고 `brew upgrade --cask 723poil/tap/forma`로 0.14.5에서 0.14.6으로 교체했다. 설치본 버전, 서명, CLI 링크, Homebrew 관리 상태와 787개 항목을 확인했다.
4. 이전 작업 탭을 다시 열고 **Figma에서 가져오기**의 **플러그인용 JSON**에서 대조한 사본의 36개 항목으로 새 문서를 만들었다. 두 번째 페이지의 **라이브러리**에서 자간 0.5, 줄 높이 24px, 굵기 400을 확인했다. 저장한 문서는 이름을 제외하고 사본과 동일했다. 5페이지, 레이어 5,427개, 토큰 연결 3,776곳, 스타일 연결 463곳이 유지됐다. 기존 로컬 문서, 글꼴, iCloud 문서 3개는 백업과 바이트가 같았다. Apple 공증, 빈 Mac 설치, 이전 버전 복구는 진행하지 않았다.

### Forma 0.14.7 스타일 탭과 Figma 내보내기 배포

0.14.6에서 작업한 문서를 백업하고 0.14.7 설치본에서 같은 문서를 다시 연다. [스타일 탭](library.md#f22-라이브러리-스타일-탭)과 [.fig 내보내기](delivery.md#f41-변수와-공유-스타일-내보내기)를 배포본에 포함한다. 기존 문서의 토큰, 공유 스타일, 컴포넌트 연결을 유지하고 사용자가 수정한 기본 디자인이 있으면 복구 사본을 확인한다.

2027-01-01, macOS 26.5.2 arm64, Node.js 24.6.0. [배포 소스](https://github.com/723poil/forma/commit/5f144428d4b178480fb480fe4b2c49eff4aa900c), [공개 파일](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.14.7), [Homebrew와 업데이트 정보](https://github.com/723poil/homebrew-tap/commit/3e2c4bf6355c256940f878316bc98870a824c0e5).

1. `npm run desktop`, `npm test` 252개, `npm run test:desktop`, desktop 폴더의 `node design-source.test.mjs`를 통과했다. `hdiutil verify`와 `codesign --verify --deep --strict`로 설치 이미지와 앱 서명을 확인했다. 앱 787개 항목과 플러그인 파일 3개가 빌드와 같았다. 임시 폴더 `forma-release.qymDcjwM`에 `desktop147.log`, `unit147.log`, `tests147.log`, `design-source147.log`, `verify147.log`와 배포본 CLI로 사본을 읽은 `tokens147.json`을 남겼다.
2. `desktop/publish.sh` 실행 후 `gh release view`로 확인한 SHA256은 DMG `01d5484cc6c02c7c679e5ac879a6ab3cb551fb8cdd17c73dd12c9494dc38d98e`, 소스 ZIP `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0`이다. 두 값과 `gh api`로 받은 Cask, 업데이트 정보가 로컬과 일치했다.
3. 저장을 확인하고 앱을 종료해 문서, 연결 정보, 글꼴을 백업했다. `brew upgrade --cask 723poil/tap/forma`로 0.14.6에서 0.14.7로 교체했다. 설치본 버전, 앱 서명, CLI 링크, Homebrew 관리 상태와 787개 항목을 확인했다. 기본 디자인은 새 배포본과 같고 자동 복구 사본은 이전 기본 디자인과 같았다. 기존 로컬 작업 문서, 글꼴, iCloud 문서 3개도 백업과 바이트가 일치했다.
4. 이전 탭을 복원하고 같은 프로젝트 ID의 두 번째 페이지에서 **라이브러리 → 스타일**을 열었다. 삭제 표시를 포함해 15개가 보였고 한글 키보드 글자 스타일은 320곳에 연결돼 있었다. 문서에서 5페이지, 레이어 5,427개, 토큰 91개, 별칭 42개, 토큰 연결 3,776곳, 스타일 연결 463곳, 컴포넌트 연결 335곳, 글자 윤곽 1,849곳을 확인했다. Apple 공증, 빈 Mac 설치, 이전 버전 복구와 Figma 앱에서의 열기는 진행하지 않았다.

### Forma 0.14.8 Figma 라이브러리 정보 배포

0.14.7에서 작업한 문서를 백업하고 0.14.8로 업데이트한다. [실제 Figma에서 대조한 수정본](delivery.md#f41-원본-라이브러리-정보와-편집-전파)을 새 문서로 열어 외부 참조, 변수 연결과 스타일을 확인한다. 이전 프로젝트, 연결한 파일과 글꼴은 변경하지 않는다. 설치나 열기에 실패하면 백업과 원래 파일을 보존한다.

2027-01-01, macOS 26.5.2 arm64, Node.js 24.6.0, Electron 45.8.1. [배포 소스](https://github.com/723poil/forma/commit/fca3ef8ffa238629fb57b7a152a655af2173f7c0), [공개 파일](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.14.8), [Homebrew와 업데이트 정보](https://github.com/723poil/homebrew-tap/commit/e9e0578b7e090f97d2a0604b7302ff25372cb385).

1. `npm run desktop`, `npm test` 253개, `npm run test:desktop`, desktop 폴더의 `node design-source.test.mjs`, `node shared-files.test.mjs dist/mac-arm64/Forma.app`을 통과했다. 별도 검사 `node --experimental-test-module-mocks --test desktop/update-notice.test.mjs`는 Node.js 24.6.0과 25.8.1에서 Electron 모의 모듈을 불러오지 못했고, 24.24.0에서 코드 변경 없이 통과했다.
2. `hdiutil verify`, `codesign --verify --deep --strict`로 설치 이미지와 앱 서명을 확인했다. 이미지의 앱 787개 항목과 플러그인 파일 3개가 빌드와 일치했다. 내장 CLI의 `validate`, `tokens`로 임시 사본을 확인했다. `desktop/publish.sh` 실행 후 `gh release view`로 확인한 SHA256은 DMG `16588795351e0dda4c47161d2ab65fa02fa5f2c542265dc1556fbea5ac2a4c64`, 소스 ZIP `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0`이다. 두 값과 `gh api`로 받은 Cask, 업데이트 정보가 로컬과 일치했다.
3. 앱을 종료하고 문서, 연결 정보와 글꼴을 백업했다. `brew upgrade --cask 723poil/tap/forma`로 0.14.7에서 0.14.8로 업데이트했다. 설치본 버전, 앱 서명, CLI 링크, Homebrew 관리 상태와 787개 항목을 확인했다. 수정본을 연 뒤에도 기존 로컬 문서, iCloud 문서 3개와 글꼴은 백업과 바이트가 일치했다.
4. 홈에서 **Figma에서 가져오기 → 플러그인용 JSON**으로 수정본의 36개 항목을 모두 선택해 새 이름으로 저장했다. 문서 이름 외에 모든 값이 수정본과 같았다. 5페이지, 레이어 5,427개, 토큰 91개, 별칭 42개, 토큰 연결 3,776곳, 스타일 15개, 스타일 연결 463곳, 컴포넌트 연결 335곳, 글자 윤곽 1,849곳이었다. 외부 변수 9개, 외부 컬렉션 5개, 외부 스타일 1개와 도형 뒤 그림자를 숨기는 설정 143곳을 확인했다. 두 번째 페이지의 **라이브러리 → 스타일**에 삭제 표시를 포함해 15개가 보였고 한글 키보드 글자는 320곳, 기본 그림자 4는 165곳에 연결돼 있었다.

임시 폴더 `forma-148.uGjUAPZI`에 `desktop.log`, `unit.log`, `notice-24.log`, `desktop-test.log`, `design.log`, `shared.log`, `dmg.log`, `valid.json`, `tokens.json`, `compare.py`, `checkDoc.cjs`를 남겼다. Apple 공증, 빈 Mac 설치와 이전 버전 복구는 진행하지 않았다.

### Forma 0.14.9 컴포넌트 연결 배포

0.14.8에서 편집한 문서를 백업하고 0.14.9로 업데이트한다. [Figma에서 검증한 수정본](delivery.md#f41-컴포넌트-연결과-편집-전파)의 내보내기에 쓴 Forma 문서를 열고 컴포넌트와 인스턴스 연결을 확인한다. 설치나 열기에 실패하면 이전 문서, 글꼴과 연결 정보를 보존한다.

2027-01-01, macOS 26.5.2 arm64, Electron 45.8.1, Node.js 24.6.0. [배포 소스](https://github.com/723poil/forma/commit/cdbfb6437f141763686838db575a20ab3b57870a), [공개 파일](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.14.9), [Homebrew와 업데이트 정보](https://github.com/723poil/homebrew-tap/commit/132c12cc44e908ad020c6590016f5020109ae856).

1. [중첩 순서 수정](delivery.md#f41-내보낸-파일을-다시-가져와-편집하기) 후 `npm run desktop`, `npm test` 257개, `npm run test:ui`, `npm run test:proof`, `npm run test:desktop`을 통과했다. desktop 폴더에서 `node design-source.test.mjs`, `node shared-files.test.mjs dist/mac-arm64/Forma.app`으로 기본 디자인 백업, CLI, 공유 파일 재연결을 확인했다. 업데이트 알림 별도 검사는 Node.js 24.24.0에서 `node --experimental-test-module-mocks --test desktop/update-notice.test.mjs`로 통과했다.
2. `python3.13 desktop/codec_sources.py`로 소스 ZIP을 만들었다. `hdiutil verify`, 읽기 전용 마운트, `codesign --verify --deep --strict`를 통과했다. 앱 787개 항목, 플러그인 파일 3개가 빌드와 일치했다. 내장 CLI의 `validate`, `tokens`로 임시 사본의 5페이지, 레이어 5,427개, 토큰 91개와 스타일 15개를 확인했다.
3. `desktop/publish.sh` 실행 후 `gh release view`로 확인한 SHA256은 DMG `da7deefa02dc445a5a099c31f3f8644a1dc8ff9a1a35514e5c9f7c4ffda1642b`, 소스 ZIP `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0`이다. 두 값과 `gh api`로 받은 Cask, 업데이트 정보가 로컬과 일치했다.
4. 저장을 확인하고 종료한 뒤 기존 로컬 문서, 연결 정보, 글꼴과 iCloud 문서 3개를 백업했다. `brew upgrade --cask 723poil/tap/forma`로 0.14.8에서 0.14.9로 교체했다. 설치본 서명, 버전, CLI 링크와 앱 787개 항목을 확인했다. 이전 문서, 글꼴과 연결 파일이 백업과 바이트 단위로 일치했다.
5. 처음 실행된 빌드 폴더의 0.14.9에서 **Figma에서 가져오기 → Figma 파일 선택**으로 36개 항목 전체를 새 프로젝트에 저장했다. 첫 화면에 `Failed to fetch`가 한 번 표시돼 **파일 다시 열기**로 복구했다. 원인은 확인하지 못했다. 앱을 종료하고 Finder의 응용 프로그램에서 다시 실행해 프로세스 경로가 `/Applications/Forma.app/Contents/MacOS/Forma`임을 확인했다. 프로젝트 홈에서 새 문서를 다시 열었다. 기존 Forma 원본과 세트 2개, 메인 55개, 인스턴스 335개의 참조와 순서가 같았다. 네 번째 페이지의 **라이브러리 → 컴포넌트**에서 두 메인의 연결 수 10개, 13개를 확인하고 **원본으로 이동**했다. 재실행 전후 문서 해시도 일치했다.

로컬 임시 폴더 `forma-149.lFHBvR8f`에 `desktop-final.log`, `unit-final.log`, `ui.log`, `proof.log`, `desktop-test.log`, `design.log`, `shared.log`, `notice.log`, `dmg.log`, `release.json`, `brew.log`, `real.log`, `new.sha`를 남겼다. Apple 공증, 빈 Mac 설치, 이전 버전 복구는 진행하지 않았다.

### Forma 0.14.10 오토레이아웃 배포

0.14.9 문서와 글꼴, 파일 연결을 보관한 뒤 0.14.10으로 업데이트한다. [Figma 편집 검사를 통과한 파일](delivery.md#오토레이아웃-검증-결과)을 설치본에서 새 프로젝트로 가져온다. 전체 페이지와 레이어에서 자동 배치, 텍스트 자동 크기, 선 포함과 정렬을 대조한다. 업데이트나 가져오기가 실패해도 이전 문서와 외부 원본은 남아야 한다.

2027-01-02 한국 시간, macOS arm64, Electron 45.8.1, Node.js 24.6.0. [배포 소스](https://github.com/723poil/forma/commit/6077a51ee06d20d2d48667d5fe10c621b53be6eb), [공개 파일](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.14.10), [Homebrew와 업데이트 정보](https://github.com/723poil/homebrew-tap/commit/1ce5d7ced52a41705f7018cfa1247868f5f50b90). 앱 배포 내역의 날짜는 UTC 기준 2027-01-01이다.

1. [오토레이아웃 검증](delivery.md#오토레이아웃-검증-결과) 후 버전과 배포 이력을 갱신했다. `npm run desktop`, `npm run test:desktop`, desktop 폴더의 `node design-source.test.mjs`, `node shared-files.test.mjs dist/mac-arm64/Forma.app`을 통과했다. Node.js 24.24.0에서 `node --experimental-test-module-mocks --test desktop/update-notice.test.mjs`를 실행했다. 내장 CLI의 `validate`, `tokens`에서 5페이지, 레이어 5,427개, 토큰 91개와 스타일 15개를 확인했다.
2. `python3.13 desktop/codec_sources.py`로 소스 ZIP을 만들었다. `hdiutil verify`, 읽기 전용 마운트와 `codesign --verify --deep --strict`를 통과했다. `desktop/publish.sh` 실행 후 `gh release view`로 받은 SHA256은 DMG `02e5bc842285321b7ca3a476b4a4b9720df71434ed3658432055b011712e621c`, 소스 ZIP `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0`이다. 두 값과 `gh api`로 조회한 Cask, 업데이트 내역이 로컬과 일치했다.
3. 저장 완료 후 앱을 종료하고 기존 문서, 글꼴, 연결 파일과 iCloud 문서 3개를 백업했다. 검증한 DMG를 캐시에 두고 `brew upgrade --cask 723poil/tap/forma`로 0.14.9에서 업데이트했다. 설치본의 서명과 버전, CLI 링크, 앱 787개 항목과 플러그인 3개 파일을 대조했다. 사용자 문서와 글꼴, 연결 파일이 백업과 일치했다.
4. 응용 프로그램의 설치본에서 **Figma에서 가져오기 → Figma 파일 선택**으로 검증한 .fig의 36개 항목을 모두 새 프로젝트에 저장했다. 가져오기 직후와 처음 다시 열었을 때 편집 창이 비어 보였다. 앱을 다시 실행하고 프로젝트 목록에서 새 문서를 열어 프로젝트 ID, **로컬 저장됨**, 페이지 5개와 첫 페이지의 기획 메모를 확인했다. 재실행 전후 문서 해시가 일치했다.
5. 원본에서 만든 작업 문서, 내보낸 .fig를 다시 읽은 임시 사본, 설치본에 저장한 문서에서 레이어 5,427개의 순서, 이름, 문구, 배치와 Figma 배치 설정을 대조했다. 자동 배치 674개, 너비와 높이 자동 896개, 높이 자동 645개, 안쪽 선 포함 629개와 주축 정렬 43개가 같았다. 세트 2개, 메인 55개, 인스턴스 335개의 연결과 토큰 91개, 스타일 15개도 확인했다.

임시 폴더 `forma-1410.SRI5PG66`의 `desktop-test.log`, `dmg.log`, `release.json`, `brew.log`, `installed-layout.log`, `real.log`, `new.sha`에 기록했다. 임시 프로필의 Chrome과 설치본에서 사본을 별도로 열어 확인한 결과는 `loadtest.log`, `desktop-load.log`에 남겼다. 빈 창의 원인은 확인하지 못했다. Apple 공증, 빈 Mac 설치와 이전 버전 복구는 진행하지 않았다.

### Forma 0.14.11 FIG 왕복과 공유 글꼴

가상 중첩 섹션과 두 프레임을 포함한 FIG를 설치 패키지에서 열고 전체 문서를 다시 내보낸다. 섹션 종류, 자식 순서와 문구를 대조한다. 격리된 두 프로필에서 같은 공유 문서를 열어 [글꼴 공유](graphics.md#공유-문서의-글꼴)와 CLI 출력을 확인한다. 실패해도 원본, 기존 등록과 이전 설치본을 보존한다. DMG의 앱, 소스 ZIP, 공개 해시와 업데이트 정보를 대조한다.

2027-01-02 한국 시간, macOS arm64, Node.js 24.6.0, Electron 45.8.1, Chrome 159. 배포 내역의 날짜는 UTC 기준 2027-01-01이다.

- `npm run build`, `npm test` 288개, `npm run test:ui`, `npm run test:proof`, `npm run desktop`을 통과했다. Node.js 24.24.0에서 `node --experimental-test-module-mocks --test desktop/update-notice.test.mjs`를 통과했다.
- [설치 앱의 FIG 검사](delivery.md#설치-앱과-여러-페이지의-재생-검사)를 통과했다. `node tests/shared-fonts.mjs desktop/dist/mac-arm64/Forma.app`에서 두 프로필을 차례로 열어 글꼴 복사, 다운로드 대기, 재시도, 해제 뒤 자동 등록, 중복 방지를 확인했다. 앱과 내장 CLI의 PNG는 8,827바이트로 일치했다.
- 앱 검사를 동시에 실행했을 때 프로젝트 창과 두 번째 프로필 본문을 기다리다 시간 초과가 발생했다. 원인은 확정하지 못했다. 단독으로 실행한 글꼴 검사와 `npm run test:desktop`은 통과했다. desktop 폴더에서 `node design-source.test.mjs`, `node shared-files.test.mjs dist/mac-arm64/Forma.app`도 통과했다.
- `python3.13 desktop/codec_sources.py`로 소스 ZIP을 만들고 `node release.mjs`에 임시 Tap 경로를 넘겨 ZIP과 직전 이력을 검사했다. `hdiutil verify` 후 DMG를 읽기 전용으로 연결해 `codesign --verify --deep --strict`, `diff --no-dereference -qr`로 빌드한 앱과 대조했다. 앱 버전은 0.14.11이었다. Apple 공증, 실제 두 Mac과 Figma 재생은 확인하지 않았다.

#### 0.14.11 공개 배포 확인

2027-01-02 한국 시간, [소스 6528c7b](https://github.com/723poil/forma/commit/6528c7bfa4fe9defe8d6c5510727ca1e14b06a2d)에서 `bash desktop/publish.sh "$tap" forma-v0.14.11`로 [0.14.11 정식 버전](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.14.11)을 공개했다. `gh api`로 [Tap 6413642](https://github.com/723poil/homebrew-tap/commit/64136426f693ed26d75d99944340cf4ece55666a)의 `Casks/forma.rb`, `updates/forma.json`을 받아 `cmp`로 배포 전 파일과 일치함을 확인했다.

- `gh release view`에서 초안과 사전 배포가 모두 꺼져 있었다. `gh release download forma-v0.14.11 -R 723poil/homebrew-tap`으로 임시 폴더에 내려받은 두 파일이 원본과 일치했다. `shasum -a 256` 결과는 DMG가 `fcd0f11aa4f71d11a0afb983aaefdf81e95808fc51561e54e570e4671303f2a6`, 소스 ZIP이 `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0`였다.
- 공개 DMG도 `hdiutil verify`를 통과했다. 읽기 전용으로 연결한 뒤 `ditto`로 임시 폴더에 복사한 앱의 서명, 전체 파일과 버전을 다시 확인했다. 실행 중인 기존 앱은 교체하지 않았다.
- 이 사본을 대상으로 `node desktop/fig-roundtrip.test.mjs "$app"`, `node tests/shared-fonts.mjs "$app"`을 차례로 실행했다. FIG 가져오기, 다시 열기, 클릭 이동, 키보드로 돌아가기와 내보내기를 통과했다. 두 프로필에서 글꼴 공유와 자동 등록을 확인했고 앱과 CLI의 PNG는 8,827바이트로 일치했다. 첫 배포 확인에서 추가 오류는 재현되지 않았다.

### Forma 0.14.12 FIG 편집 수정 배포

[FIG 편집](delivery.md#0054-편집-검증)과 [공유 글꼴](graphics.md#원본-윤곽과-문자별-대체-표시)을 임시 프로필에서 검사한다. 공개 DMG와 소스 ZIP, 업데이트 내역을 대조한다. 실행 중인 앱은 정상 종료한 뒤 문서와 연결 정보, 글꼴을 백업한다. Homebrew로 0.14.11에서 업데이트하고 서명, 버전, CLI와 기존 데이터 보존을 확인한다. 저장이나 백업에 실패하면 교체하지 않는다.

2027-01-02, macOS 26.5.2 arm64, Node.js 24.6.0, Chrome 159.0.8154.113, Electron 45.8.1. `npm run build`, `npm test` 299개, `npm run test:ui`, `npm run test:proof`, `npm run desktop`, `npm run test:desktop` 통과. 760, 1061, 1440px에서 가려진 상단 버튼은 0개였다.

- `node desktop/fig-roundtrip.test.mjs desktop/dist/mac-arm64/Forma.app`에서 중첩 섹션, 기기, 시작점, 클릭 이동과 키보드 복귀, PNG 설정을 확인했다. [공유 글꼴 검사](graphics.md#원본-윤곽과-문자별-대체-표시)도 통과했다. desktop 폴더에서 `node design-source.test.mjs`, `node shared-files.test.mjs dist/mac-arm64/Forma.app`으로 기본 디자인 백업, 연결 해제, 충돌과 재실행을 확인했다.
- `node --experimental-test-module-mocks --test desktop/update-notice.test.mjs`는 24.6.0과 25.8.1에서 [Electron 대역 로딩](../development-notes.md#업데이트-알림-검사에서-browserwindow를-찾지-못할-때)에 실패했다. Node.js 24.24.0에서 1개 통과했다.
- `python3.13 desktop/codec_sources.py`, desktop 폴더에서 `node release.mjs "$tap"`, `ruby -c dist/forma.rb` 통과. `hdiutil verify` 후 읽기 전용 DMG의 앱에 `codesign --verify --deep --strict`를 실행하고 빌드와 파일 전체를 대조했다. 버전, 업데이트 내역, 기본 디자인, 편집기와 워커, Figma 플러그인 파일이 일치했다. 임시 폴더 `forma-1412.Bo5S8M7p`에 `unit.log`, `ui.log`, `proof.log`, `desktop-test.log`, `app-font.log`, `fig.log`, `dmg.log`를 남겼다.

#### 0.14.12 공개 배포와 설치

2027-01-02, [소스 9c92d58](https://github.com/723poil/forma/commit/9c92d586de9f7c5d3155981550c90a90824caa43)에서 `bash desktop/publish.sh "$tap" forma-v0.14.12`로 [정식 버전](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.14.12)을 공개했다. `gh release view`로 공개 상태와 SHA-256을 확인하고 `gh release download`로 내려받은 두 파일을 로컬과 대조했다. [탭 fcb430e](https://github.com/723poil/homebrew-tap/commit/fcb430e462a6adf559fae7924b6b7b4e14fc696c)의 Cask와 업데이트 내역도 `gh api`로 받아 일치함을 확인했다.

| 파일 | SHA-256 |
| --- | --- |
| Forma-0.14.12-arm64.dmg | `9de5daebd5c219b758c50768f78e9ad432c46b64842d4b7a1e1988a1c8bbf93b` |
| Forma-0.14.12-sources.zip | `f537ecd5a1fda2a1ec283778123c35d7a217651fd348d27f230a40c48af65fd0` |

프로젝트 홈에서 0.14.11을 정상 종료하고 백업했다. 공개 DMG를 Homebrew 캐시에 넣고 `brew upgrade --cask 723poil/tap/forma`로 0.14.12를 설치했다. 설치본의 서명과 전체 파일, Homebrew 영수증, CLI 링크를 확인했다. 교체 전후 로컬 문서, 기본 디자인, 연결 정보, 글꼴과 iCloud 문서 4개가 백업과 일치했다.

설치본에서 `FORMA_TEST_FIG="$SOURCE" node tests/shared-fonts.mjs /Applications/Forma.app`, `node desktop/fig-roundtrip.test.mjs /Applications/Forma.app` 통과. 세 줄의 서체와 PNG 4,613바이트가 패키지 검사와 같았다. 실제 프로필로 다시 열어 프로젝트 목록과 **Forma 정보**의 현재 버전 0.14.12, Homebrew 최신 버전 표시를 확인했다. 재실행 뒤 기존 로컬 문서와 iCloud 문서, 기본 디자인, 글꼴과 연결 정보가 백업과 일치했다.

같은 임시 폴더에 `publish.log`, `remote.log`, `brew.log`, `installed-font.log`, `installed-fig.log`를 남겼다. Apple 공증, 두 Mac의 iCloud 전송, 앱 안에서 업데이트 취소와 이전 버전 복구는 확인하지 않았다.
