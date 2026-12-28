# Forma

Forma는 웹과 앱 시안을 만드는 개인용 디자인 편집기입니다. 시안은 내 컴퓨터에 저장됩니다. 브라우저에서 직접 편집하거나 Codex에 같은 파일을 CLI로 수정해 달라고 요청하세요.

[사용법과 단축키](docs/usage.md) | [개발 계획](docs/roadmap.md) | [새 세션 작업 지침](AGENTS.md) | [개발 문서](#개발-문서)

## macOS 앱 설치

Apple Silicon Mac에서 macOS 13 이상을 사용하세요. 별도 Node.js 설치 없이 앱과 CLI를 함께 설치합니다.

```sh
brew tap 723poil/tap
brew trust --cask 723poil/tap/forma
brew install --cask 723poil/tap/forma
```

응용 프로그램에서 Forma를 여세요. ⌘O로 프로젝트를 선택하세요. **Forma → AI 도구 연결**에서 Codex나 Claude Code를 한 번 선택하세요. 다음 대화부터 “포르마에서 지금 열린 문서의 레이어를 확인해 줘”라고 요청할 수 있습니다. [AI 연결과 해제](docs/usage.md#앱만-설치하고-ai로-편집하기) [설치 파일](https://github.com/723poil/homebrew-tap/releases/tag/forma-v0.5.0)은 Apple 공증을 받지 않았습니다. [저장 위치와 업데이트](docs/usage.md#macos-앱), [빌드와 배포](desktop/README.md)를 참고하세요.

0.2.0부터 ⌘O로 프로젝트를 만들고 파일을 이동하거나 복원할 수 있습니다. 상단 속성 버튼으로 오른쪽 패널을 접고 다시 여세요. 문서는 128MiB, 이동용 파일은 144MiB까지 지원합니다. 0.1.0에서는 32MiB를 넘는 문서를 열 수 없습니다. 업데이트 전에 시안을 백업하고 앱을 종료한 뒤 `brew update`와 `brew upgrade --cask 723poil/tap/forma`를 차례로 실행하세요.

0.3.0부터 **Forma → 업데이트 확인**에서 변경 내역과 설치 방법을 확인할 수 있습니다. 새 버전 조회에는 로그인한 GitHub CLI가 필요합니다. [앱에서 업데이트하기](docs/usage.md#앱에서-업데이트하기)

## 로컬 실행

Node.js 24 이상이 필요합니다. 프로젝트 폴더에서 실행하세요. `npm ci`는 처음 설치할 때만 실행합니다.

```sh
npm ci
npm start
```

[편집기](http://127.0.0.1:4173)를 열고 **새 문서**를 누르세요. 예제로 시작하려면 **기본 작업**을 선택하세요. 4173번 포트가 사용 중이면 `PORT=4174 npm start`로 실행하고 [4174번 포트](http://127.0.0.1:4174)를 여세요. 소스를 수정했다면 서버를 다시 시작하고 새로고침하세요.

기본 파일은 `designs/workspace.json`입니다. 새 프로젝트는 그 옆에 별도 파일로 저장합니다. 다른 폴더를 쓰려면 서버와 CLI의 `FORMA_FILE`에 같은 파일 경로를 지정하세요.

상단 **CLI**에서 현재 문서용 명령을 복사하세요. CLI로 파일을 바꾸면 편집기 화면도 갱신됩니다. 입력 중이거나 저장할 내용이 남아 있으면 갱신을 미룹니다.

## 현재 할 수 있는 작업

| 작업 | 시작 방법 |
| --- | --- |
| 프로젝트 열기와 이동 | 문서명 메뉴의 [프로젝트 열기](docs/usage.md#프로젝트-열기와-이동)에서 최근 작업을 열거나 다른 이름으로 저장합니다. 다른 컴퓨터로 옮길 때는 **이동용 파일 저장**으로 이미지와 배포 가능한 글꼴을 함께 받으세요. |
| 웹과 앱 시안 만들기 | [페이지와 프레임](docs/usage.md#시작하기)에 도형, 텍스트, 이미지를 배치합니다. [펜](docs/usage.md#펜과-경로-점-편집)으로 직선과 곡선을 그리고 경로의 점을 편집합니다. [도형 연산](docs/usage.md#도형-연산)으로 겹친 영역을 합치거나 뺍니다. [레이어 변환](docs/usage.md#레이어-변환)에서 회전, 반전과 피벗을 조절합니다. [이미지 자르기](docs/usage.md#이미지-자르기)에서 레이어마다 초점과 배율을 정하고 [마스크](docs/usage.md#마스크-만들기)로 여러 레이어를 함께 자릅니다. [로컬 SVG 가져오기](docs/usage.md#svg-가져오기)로 도형과 경로를 편집합니다. |
| 화면 연결 | [전환 안내](docs/usage.md#화면-연결)를 둔 페이지에서 **화면 연결**을 켜고 화살촉이나 목적지 이름으로 이동합니다. |
| 화면 탐색하기 | ⌘+K 또는 Ctrl+K로 [명령 검색](docs/usage.md#화면-탐색하기)을 열고 Shift+2로 선택한 항목을 확대합니다. 좁은 창에서는 상단 버튼으로 레이어와 속성을 엽니다. |
| 레이어 옮기기 | [레이어 행](docs/usage.md#레이어-옮기기)을 끌어 순서와 부모를 바꾸거나 다른 페이지에 복사합니다. [CLI로 레이어 옮기기](docs/usage.md#cli로-레이어-옮기기) |
| 여러 레이어 편집하기 | [빈 곳을 끌어 선택](docs/usage.md#여러-레이어-편집하기)하고 속성을 바꾸거나 ⌘+G 또는 Ctrl+G로 묶습니다. [CLI로 여러 레이어 편집하기](docs/usage.md#여러-레이어를-cli로-편집하기) |
| 간격 맞추기 | [Shift+R로 가이드](docs/usage.md#스냅과-가이드-사용하기)를 열고 Alt 또는 Option으로 거리를 확인합니다. 세 개 이상 선택하면 간격을 균등하게 나눌 수 있습니다. |
| 크기에 맞춰 배치하기 | 같은 부모의 항목을 Shift+클릭으로 선택하고 [Shift+A](docs/usage.md#오토-레이아웃)로 묶습니다. |
| 카드 나열하기 | [그리드](docs/usage.md#그리드와-세로-줄-바꿈)에서 열 수와 간격을 지정합니다. 높이가 정해진 목록은 **세로 → 줄 바꿈**을 켜세요. |
| 카드 꾸미기 | [채우기와 효과](docs/usage.md#채우기와-효과)에서 그라디언트에 단색을 겹치고, 모서리마다 반경을 정하거나 점선과 그림자를 추가합니다. |
| 크기 제한하기 | 오른쪽 [크기 제한](docs/usage.md#크기-제한)에서 최소와 최대 너비, 높이를 정합니다. 한 항목이 최대에 도달하면 다른 채우기 항목이 남는 공간을 씁니다. |
| [화면 연결과 패널](docs/usage.md#화면-연결과-패널) | 연결 탭에서 시작 화면과 클릭할 레이어를 정합니다. 미리보기에서 화면 이동, 뒤로 가기, 중첩 패널과 전환을 시험합니다. |
| [일괄 내보내기와 PDF](docs/usage.md#일괄-내보내기와-pdf) | 프레임 순서를 정하고 PNG, SVG의 1배, 2배, 3배 파일과 여러 페이지 PDF를 함께 저장합니다. |
| [디자인 검사](docs/usage.md#디자인-검사) | 현재 페이지나 전체 문서에서 넘침, 문구 잘림, 겹침, 대비, 클릭 영역과 화면 연결을 확인합니다. 수정 전 변경 범위를 살펴볼 수 있습니다. |
| [개발 명세](docs/usage.md#개발-명세) | 검사 탭과 CLI에서 좌표, 간격, 제약, 색상, 글꼴, 토큰과 자산을 확인합니다. |
| 여러 화면 크기 시험하기 | 자식의 [고정점](docs/usage.md#고정점과-반응형-미리보기)을 정하고 프레임을 선택해 **미리보기**에서 크기를 바꿉니다. **크기 적용**을 누르면 저장합니다. |
| [로컬 글꼴 등록](docs/usage.md#로컬-글꼴-등록) | **Aa → 글꼴 등록**에서 파일을 열고 목록에서 서체를 고릅니다. 글꼴이 없으면 Pretendard로 표시합니다. |
| [앱 테마와 시안 모드](docs/usage.md#앱-테마와-시안-모드) | 문서명 메뉴의 환경 설정에서 앱 테마를 고릅니다. 프로젝트 라이브러리가 있는 시안은 작업판 상단에서 모드를 바꿉니다. |
| [화면 키트](docs/usage.md#화면-키트-가져오기) | 라이브러리 병합에서 로그인, 설정, 대시보드를 가져옵니다. 여러 화면에서 같은 버튼을 사용하고 [삭제 전 영향](docs/usage.md#컴포넌트-삭제-전-확인)을 확인합니다. |
| [공유 스타일과 테마](docs/usage.md#공유-스타일과-프레임-모드) | 프로젝트 라이브러리를 만든 뒤 속성 패널에서 카드에 같은 스타일을 연결하고 프레임마다 라이트와 다크를 비교합니다. |
| 문단 정렬하기 | 문단에 커서를 놓거나 여러 문단을 선택하고 [정렬 아이콘](docs/usage.md#문단별-정렬)에서 방향을 고른 뒤 ✓를 누릅니다. |
| 문구 수정하기 | 제목을 더블클릭하고 [캔버스에서 편집](docs/usage.md#인라인-텍스트-편집)합니다. 글자를 선택해 [서체, 굵기, 밑줄과 색](docs/usage.md#선택한-글자의-서식)을 바꾸고 **적용**합니다. |
| 긴 문구 배치하기 | 텍스트를 선택하고 [줄 바꿈](docs/usage.md#텍스트-줄-바꿈)을 **자동**, 높이를 **내용 맞춤**으로 설정합니다. |
| CLI 변경 계획 | `node cli.ts plan 작업.json`으로 변경 전후 값과 배치 경고를 확인합니다. [계획을 적용할 때](docs/usage.md#cli-변경-계획-확인하기)는 리비전과 계획 ID를 지정합니다. |
| CLI 공개 설정 | 상단 **CLI**에서 이 파일에 허용할 기능을 고르고 저장합니다. `node cli.ts tools`로 확인합니다. [권한과 적용 범위](docs/usage.md#cli-공개-설정), [로컬 기능 API](docs/architecture.md#기능-api)를 참고하세요. |
| Codex로 편집하기 | [CLI](docs/usage.md#codex와-함께-쓰기)에서 ID를 조회하고 [이동, 복제, 순서 변경](docs/usage.md#레이어-일괄-편집)을 한 번에 적용합니다. |
| 버전 비교와 복원 | [버전 기록](docs/usage.md#버전-비교와-복원)에 편집 전 시안을 보관합니다. 나중에 바뀐 문구와 배치를 비교하고 원하는 버전으로 돌아갈 수 있습니다. |
| 백업 검사와 복구 | 문서명 메뉴의 [JSON 가져오기](docs/usage.md#백업-검사와-가져오기)에서 검사하고 새 파일로 엽니다. 현재 파일을 교체하면 이전 내용을 먼저 백업합니다. |
| 결과물 저장하기 | 선택 또는 페이지를 PNG와 SVG로 내보냅니다. 바깥 선과 그림자까지 담으려면 **효과 포함**을 고릅니다. 전체 문서는 [JSON 백업](docs/usage.md#저장과-복구)으로 보관합니다. |

### 스타일 재사용하기

[같은 버튼](docs/pdd/evidence/interactions/card.png)을 여러 화면에서 쓰려면 **라이브러리 → 라이브러리 만들기**를 누르세요. [프로젝트별 토큰과 변형](docs/usage.md#프로젝트-디자인-시스템)을 정하고 [선택한 레이어를 등록](docs/usage.md#트리-등록과-갱신)하면 원본을 고칠 때 인스턴스도 바뀝니다. [아이콘과 상태 전환](docs/usage.md#아이콘과-상태-전환)은 미리보기에서 시험합니다.

다른 프로젝트에서 한 번만 가져올 때는 [병합](docs/usage.md#프로젝트-병합)을 선택하세요. 이후 변경도 받으려면 [동기화](docs/usage.md#프로젝트-간-동기화)를 연결하고 서버나 [CLI 감시](docs/usage.md#동기화-cli)를 실행합니다.

앱 디자인 원본은 코드와 함께 Git으로 관리합니다. macOS 앱의 **파일 → 디자인 원본 열기…**에서 `projects/forma.json`을 선택하면 다음 실행부터 해당 파일을 열고 편집한 내용을 원본에 저장합니다. 웹에서는 저장소에서 `npm start`를 실행하고 [Forma 디자인](http://127.0.0.1:4173/?project=forma)을 여세요. [시안 편집과 변경 확인](docs/usage.md#forma-디자인-편집)에서 저장 위치를 확인할 수 있습니다.

[편집기 자체 시안](projects/forma.json)의 테마는 문서명 메뉴에서 **Forma 디자인 열기**를 선택한 뒤 [라이브러리](docs/usage.md#라이브러리)에서 바꿉니다. 다른 창은 새로고침해야 반영됩니다. [편집기 화면](docs/pdd/evidence/forma/design-pages.png)에서 [토큰](docs/pdd/evidence/library/tokens.png)과 [컴포넌트](docs/pdd/evidence/library/components.png)를 관리합니다.

### CLI로 예제 만들기

첫 명령은 현재 문서에 [카드 예제](examples/auto-layout.json) 페이지를 추가합니다. 같은 문서에서는 한 번만 실행하세요. 결과는 편집기 왼쪽의 **오토 레이아웃 예제**에서 확인하세요.

```sh
node cli.ts apply examples/auto-layout.json
node cli.ts layout plan --direction vertical --gap 16 --padding 28
node cli.ts set plan-feature-2 --text-wrap word --height-mode hug
node cli.ts export designs/plan.svg --id plan
```

두 버튼과 약관의 너비가 바뀌는 모습을 보려면 `node cli.ts apply examples/size-limits.json`을 한 번 실행하고 **크기 제한 예제** 페이지를 여세요. [제한 변경과 해제](docs/usage.md#크기-제한)에서 CLI 예시를 볼 수 있습니다.

[채우기와 효과 예제](examples/paints.json)는 `node cli.ts apply examples/paints.json`으로 추가합니다. **새벽**과 **노을**을 선택해 서로 다른 정지점과 그림자를 확인하세요. [출력 범위에 따른 차이](docs/pdd/graphics.md#f17)도 볼 수 있습니다.

[반응형 예제](examples/responsive.json)는 `node cli.ts apply examples/responsive.json`으로 추가합니다. `node cli.ts preview signup-screen --w 430`으로 원본을 유지하면서 닫기 버튼의 위치와 약관 카드의 크기를 확인하세요.

### 백업 확인하기

`node cli.ts validate backup.json`은 파일을 생성하거나 수정하지 않고 검사합니다. `node cli.ts import backup.json --out recovered.json`은 비어 있는 새 경로에만 저장합니다. [현재 파일 복구 절차](docs/usage.md#현재-파일-복구)에서 리비전과 백업 위치를 확인하세요.

### 내 파일과 AI 사용 범위

저장 충돌이 나면 **충돌 비교**에서 먼저 저장한 파일과 내 초안을 확인하세요. 어느 쪽을 복원해도 직전 내용이 기록에 남습니다. 보관에 실패했다면 **현재 작업 백업**으로 먼저 초안을 내려받으세요.

설치 후 편집기는 오프라인에서 실행됩니다. 로컬 서버는 127.0.0.1에서만 연결을 받습니다. 외부 AI 도구에 전달한 정보는 그 도구의 설정에 따라 기기 밖에서 처리될 수 있습니다.

## 개발 문서

| 문서 | 용도 |
| --- | --- |
| [기능 로드맵](docs/roadmap.md) | 추천 작업, 선행 조건과 진행 상태 |
| [외부 라이브러리와 자산](THIRD_PARTY_NOTICES.md) | 글꼴과 아이콘 저작권 고지, 앱 배포 전 확인 사항 |
| [AGENTS.md](AGENTS.md) | 시작할 때 읽을 파일, 작업 범위, 검증과 인계 방법 |
| [구조와 데이터 흐름](docs/architecture.md) | 브라우저, CLI, 레이아웃, 저장, 출력의 코드 위치 |
| [라이브러리 API](docs/architecture.md#라이브러리-api) | 토큰, 컴포넌트와 [프로젝트 간 동기화](docs/architecture.md#라이브러리-동기화-api) |
| [편집기 디자인 기준](docs/design-system.md) | 패널, 메뉴, 입력 우선순위와 화면 검증 |
| [설계 결정 기록](docs/adr/README.md) | 채택한 구조와 검토 중인 대안 |
| [기능별 검증 기록](docs/pdd/README.md) | 사용자 시나리오, 합격 조건, 실행 결과와 미검증 범위 |
| [개발 노트](docs/development-notes.md) | 실제로 재현한 문제와 회귀 검사 |

## 검증

```sh
npm run build
npm test
npm run test:ui
npm run test:proof
npm run test:perf
```

브라우저 검사는 로컬 Google Chrome과 임시 문서를 사용합니다. 실행 전에 해당 포트가 비어 있는지 확인하세요.

| 검사 | 기본 포트 |
| --- | --- |
| [편집기와 CLI](docs/pdd/README.md) `test:ui` | 4397, 4399, 4402, 4406, 4407, 4408, 4409, 4410, 4413, 4414, 4415, 4419, 4420, 4423, 4424, 4426, 4427 |
| [배치와 화면](docs/proof/README.md) `test:proof` | 4398, 4400, 4401, 4416, 4417, 4418 |
| 성능 `test:perf` | 4421 |

[큰 문서 성능 검사](docs/pdd/workspace.md#f12)는 다른 검사가 끝난 뒤 따로 실행하세요. `npm run test:perf`는 네 가지 문서에서 각 동작을 2회 예열하고 30회 측정합니다. 첫 줄에 출력한 임시 폴더의 `results.json`에 개별 시간과 중앙값, p95를 남깁니다.

## 라이선스

Forma의 소스 코드는 [MIT 라이선스](LICENSE)를 따릅니다. 글꼴, 아이콘과 외부 라이브러리에는 [각 구성 요소의 라이선스](THIRD_PARTY_NOTICES.md)가 적용됩니다.

## Figma 파일 교환

`npm run build`로 개발용 플러그인을 만든다. Figma 데스크톱에서 `dist/figma/manifest.json`을 등록하면 선택한 프레임을 Forma JSON으로 주고받고 왕복 후 차이를 검사할 수 있다. [사용법과 지원 범위](docs/usage.md#figma-파일-교환), [두 페이지 예제](examples/figma.json)
