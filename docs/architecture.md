# 현재 구조와 데이터 흐름

[설계 결정](adr/README.md) | [기능별 검증](pdd/README.md) | [다음 기능](roadmap.md)

브라우저와 CLI는 같은 문서를 편집하며 배치 계산, 검증, 파일 교체 코드를 공유한다.

설치 앱은 [디자인 원본 연결](adr/0038-design-source.md)을 사용자 폴더의 `design-source.json`에 보관한다. 시작 시 [workspace.mjs](../desktop/workspace.mjs)가 검증한 경로를 서버와 설치 CLI의 `FORMA_DESIGN_FILE`로 지정한다.

연결 설정이 없으면 [기본 디자인 갱신](../desktop/design-default.mts)에서 앱에 포함된 `default.json`의 리비전과 마지막으로 적용한 `design-default.sha256`을 비교한다. 첫 전환과 배포 시안 변경 때만 사용자 폴더의 `forma.json`을 확인한다. 내용이 다르면 [저장 모듈](../store.ts)이 이전 파일을 백업하고 리비전을 다시 확인한 뒤 교체한다. 갱신 기록은 성공 후에만 바꾼다. 원본 연결 오류가 있으면 자동 갱신을 보류한다.

## 편집 경로

[문서 탭](adr/0047-document-tabs.md)은 App에 남는다. 다른 탭을 누르면 기존 편집기의 파일 구독을 닫고 선택한 문서의 편집기를 연다.

```text
브라우저 → app.tsx → storage.ts → ops.ts → 전체 문서 PUT → server.ts → application/design.ts
터미널 또는 Codex → cli.ts → application/access.ts → application/design.ts → ops.ts
HTTP 작업 배열 → server.ts → application/design.ts → ops.ts
저장 → application/design.ts → store.ts → 로컬 JSON

공통 검증과 배치 계산은 model.ts의 prepare가 맡는다.
검증 → layout.ts의 너비 측정과 배분 → 텍스트 줄 나눔 → 높이 측정과 배분 → 재검증
```

| 작업 | 시작 파일 | 역할 |
| --- | --- | --- |
| macOS 설치본 | [앱](../desktop/main.mjs), [빌드](../desktop/prepare.mjs), [저장 경로](../desktop/workspace.mjs) | [업데이트 알림](adr/0046-update-notice.md)은 메인 프로세스가 조회하고 격리된 preload가 표시한다. [결정 0034](adr/0034-desktop.md)에 따라 창과 CLI가 사전 빌드된 코드를 사용한다. [AI 도구 연결](adr/0045-ai-skills.md)은 개인 스킬 폴더에 앱의 안내를 연결한다. [창 선택 기록](../desktop/ai.mjs)은 앱 전용 폴더의 current.json에 보관한다. 앱에서 CLI 설정을 열면 서버가 동봉된 CLI로 현재 문서의 `tools`를 실행한다. 저장된 권한과 일치하면 [AI 안내](usage.md#앱만-설치하고-ai로-편집하기)에 실행 파일 경로를 제공한다. 앱은 이전 포트를 우선 사용하고 점유되면 다른 포트를 선택한다. 이때 최근 작업 목록이 초기화될 수 있다. |
| 실행과 빌드 | [server.ts](../server.ts), [build.mjs](../scripts/build.mjs) | 시작 시 esbuild로 화면 코드를 묶고 글꼴과 예제 그림을 복사한다. 허용 목록의 파일만 응답한다. |
| 선택과 편집 | [app.tsx](../src/app.tsx), [Canvas.tsx](../src/Canvas.tsx), [Inspector.tsx](../src/Inspector.tsx) | 앱에서 페이지와 선택을 관리한다. 캔버스가 화면 좌표를 문서 좌표로 바꾸고 속성 패널이 변경값을 전달한다. |
| 문서 규칙 | [model.ts](../src/model.ts), [layout.ts](../src/layout.ts) | 기본값, ID와 속성 검증, 상대 좌표, 자동 배치와 순서 계산을 맡는다. |
| CLI | [cli.ts](../cli.ts), [ops.ts](../src/ops.ts) | CLI 플래그를 작업 배열로 바꾼다. 브라우저, HTTP, CLI에서 [같은 레이어 작업](#공통-편집-작업)을 실행한다. |
| 작업 공간 | [파일 목록](../src/Workspace.tsx), [분류](../application/catalog.ts), [결정 0035](adr/0035-workspace.md) | 기본 문서 옆의 SQLite 파일에 프로젝트와 소속, 즐겨찾기, 휴지통을 기록한다. 문서와 이력의 경로는 그대로 유지한다. |
| 프로젝트와 이동용 파일 | [프로젝트 창](../src/ProjectDialog.tsx), [목록과 생성](../application/projects.ts), [자산 처리](../application/bundle.ts) | 브라우저는 ID로 문서를 전환한다. 서버와 CLI는 같은 자산 검사와 새 파일 저장 절차를 쓴다. |
| 버전 기록 | [비교 화면](../src/HistoryDialog.tsx), [버전 작업](../application/history.ts), [버전 저장](../application/versions.ts) | 문서마다 기록을 분리한다. 복원도 일반 편집과 같은 잠금과 리비전 검사를 거친다. |
| 저장과 갱신 | [storage.ts](../src/storage.ts), [store.ts](../store.ts) | 브라우저가 저장 요청 순서와 실행 취소를 관리한다. 파일 잠금, 리비전, 최종 교체는 Node가 맡는다. |
| 미리보기와 출력 | [Preview.tsx](../src/Preview.tsx), [render.ts](../src/render.ts), [files.ts](../src/files.ts) | 공통 SVG를 생성한다. 브라우저에서 PNG로 변환하고 CLI는 SVG 파일을 쓴다. |
| 편집기 UI | [Menu.tsx](../src/Menu.tsx), [style.css](../src/style.css) | 전역 메뉴 위치, 패널과 캔버스, 좁은 창의 표시 규칙을 관리한다. |

## 공통 편집 작업

[결정 0007](adr/0007-operations.md)에 따라 [작업 모듈](../src/ops.ts)의 `apply`가 문서 사본에서 페이지 추가, 레이어 추가, 속성 변경, 이동, 복제, 형제 순서 변경, 도형 연산, 삭제를 처리한다. 각 작업이 끝나면 `prepare`로 사본을 검증하고 배치를 다시 계산한다. [작업 형식](usage.md#레이어-일괄-편집)은 CLI와 HTTP가 공유한다. [CLI 권한 검사](../application/access.ts)는 배열의 작업 종류를 먼저 확인하고 각 결과의 라이브러리 변경도 확인한다.

[캔버스](../src/Canvas.tsx)는 포인터 이동량이나 크기 변경값을 보낸다. [저장 훅](../src/storage.ts)은 마지막 확정본에서 [미리보기](../src/previewPage.ts)를 만든다. 선택한 레이어를 포함하는 최상위 항목만 자식까지 복제해 `editPage`와 `layoutPage`를 실행한다. 놓으면 확정본에서 `apply`를 실행하고 이력에 한 번 기록한다. 포인터 취소나 검증 실패 시 확정본을 다시 표시한다. 문서와 페이지 이름 변경, 페이지 삭제, Shift+A 묶기, 미리보기 크기 적용, 라이브러리 작업은 기존 전용 경로를 유지한다.

[화면 위치](../src/useViewport.ts)는 캔버스와 인라인 입력이 구독한다. 레이어가 500개 이상이면 [화면 범위 계산](../src/canvasWindow.ts)이 보이는 영역을 상하좌우로 320px씩 넓힌다. 그 안에서 이동하면 같은 SVG를 쓴다. 영역을 벗어나거나 확대해서 기존 범위가 새 범위의 1.5배를 넘으면 다시 계산한다. 형제 배열을 순서대로 이등분하고 32개 이하가 되면 개별 경계를 검사한다. 레이어와 자식 배열을 키로 경계와 직전 부분 트리를 재사용한다. 회전과 반전은 화면 범위를 자식 좌표로 옮겨 판정한다. 마스크, 필터는 함께 그리며 글자 범위를 확정할 수 없으면 남긴다.

[macOS 패키지](../desktop/prepare.mjs)는 [첫 화면](../src/index.html)에서 앱 스크립트를 뺀 시작 화면을 만든다. 로컬 서버가 준비되는 동안 같은 창에 이 화면을 표시한다. 편집기는 문서와 글꼴이 준비되면 첫 화면을 교체한다. [파일 목록](../src/ProjectDialog.tsx)은 로딩, 성공, 실패를 구분한다. [페이지 전환](adr/0024-large-documents.md#첫-화면과-페이지-전환-표시)은 캔버스 위에서 처리한다.

편집기 주소에서는 문서 요청과 로컬 글꼴 복원, 워커 시작을 겹쳐 실행한다. 워커가 내장 글꼴을 병렬로 읽는다. [서버](../server.ts)가 문서 응답 헤더에 넣은 리비전으로 첫 페이지 PNG를 미리 읽고, [디스크 캐시](../src/previewDisk.ts)는 검증된 문서의 페이지 객체에 연결된 키와 화면 격자가 모두 맞을 때만 사용한다. 첫 페이지를 포함해 캐시 조회를 기다리는 시간은 렌더 요청부터 최대 90ms다. 새 그림은 한가할 때 IndexedDB에 저장한다. 디스크에는 버전과 페이지 격자 정보, PNG, 저장 시각만 보관한다. [결정](adr/0024-large-documents.md#첫-화면-준비와-미리보기-저장)

[전체 보기](../src/Overview.tsx)는 레이어 1,000개 이상, 배율 18% 이하에서 Canvas 2D로 페이지를 그린다. 페이지마다 504픽셀 [타일](../src/tiles.ts)을 가로와 세로 최대 4개씩 배치하고 화면 중앙부터 채운다. [워커](../src/tileWorker.ts)에 페이지를 한 번 보내고 이후에는 타일 좌표와 배율만 보낸다. [그리기](../src/tilePaint.ts)는 공간 색인으로 대상을 좁히고 내장 글꼴과 문서 이미지를 사용한다. 화면 이동 시 겹치는 픽셀은 기존 캔버스에 남긴다. 최대 6페이지의 합성 캔버스는 총 2,500만 픽셀 이하다. 워커 시작이나 그리기가 실패하면 메인 스레드가 프레임마다 한 행의 연속된 타일을 그린다. 편집이나 외부 변경으로 페이지가 교체되면 이전 그림은 다시 쓰지 않는다. 브라우저가 한가하면 다음 페이지부터 주변 다섯 페이지까지 준비한다. 한 행에서 비어 있는 타일이 이어지면 한 번에 그린다. 진행 중인 요청은 하나로 제한하고 다음 요청은 현재 페이지를 우선한다. 회전, 마스크, 경로, 복합 효과, 로컬 글꼴과 글자별 서식 등이 있거나 인라인 편집을 시작하면 SVG를 쓴다. [결정과 검증](adr/0024-large-documents.md#전체-보기와-문서-열기)

SVG에서는 최상위 프레임과 그룹을 각각 묶음 하나로, 연속된 나머지 항목은 최대 32개씩 그린다. 미리보기에서 같은 객체를 가리키는 묶음은 DOM을 그대로 쓴다. [레이어 목록](../src/LayerList.tsx)은 검색과 접기를 적용한 행이 120개를 넘으면 화면 위아래로 8행씩 더 표시한다. 키보드 이동과 드래그에 필요한 행도 남긴다. 이 표시 규칙은 [편집 화면](adr/0024-large-documents.md)에만 적용한다.

[결정 0016](adr/0016-selection.md)에 따라 [선택 모듈](../src/selection.ts)이 문서 좌표의 영역, 형제 관계, 잠금과 숨김을 확인한다. [다중 작업](usage.md#여러-레이어를-cli로-편집하기)의 `ids` 배열을 형제 순서로 해석한다. `changed`에는 한 작업에서 여러 ID가 들어갈 수 있다. 그룹과 자식은 기존 v1 형식을 쓰고 선택은 메모리 이력에서만 복원한다.

[결정 0017](adr/0017-layer-tree.md)에 따라 [트리 드래그](../src/treeDrag.ts)는 드롭할 위치를 부모 ID와 순서로 변환한다. [트리 작업](../src/tree.ts)은 `apply`가 소유하는 전체 문서 사본에서 `reparent`와 `copyToPage`를 처리한다. 페이지가 바뀌는 실행 취소와 다시 실행은 해당 시점의 문서와 선택을 함께 복원한다.

[로컬 글꼴](adr/0050-font-registry.md)은 [글꼴 관리](../src/FontManager.tsx), [서체 목록](../src/FontSelect.tsx)과 CLI에서 등록한다. [공통 저장소](../application/fonts.ts)는 사용자별 fonts/registry.sqlite에 이름과 파일을 분리하고 파일 내용의 SHA-256으로 중복을 확인한다. [메타데이터](../application/fontMetadata.ts)는 OpenType의 name, OS/2, fvar에서 읽는다. [브라우저](../src/localFonts.ts)는 기존 IndexedDB 등록을 이전하고 창 활성화와 출력 전에 목록을 갱신한다. `GET /api/fonts`는 기본으로 목록을 반환한다. `id`는 글꼴 파일을, `impact`는 [작업 공간](../application/catalog.ts)에서 해당 이름을 쓰는 문서 목록과 검사하지 못한 ID를 반환한다. 현재 문서는 편집 중인 내용으로 대조한다. CLI와 관리 창이 같은 `fontUsage`로 사용처를 센다. POST는 파일 한 개와 선택한 등록 이름, DELETE는 이름과 ID를 받는다. 전용 헤더와 기존 출처 검사를 적용한다. 문서에는 [등록 이름](../src/fontNames.ts)만 남긴다. PNG와 PDF 변환에 쓰는 임시 SVG에만 사용자 글꼴을 넣는다.

[인라인 입력](../src/InlineText.tsx)은 선택한 텍스트의 문서 변환과 화면 배율로 입력란을 배치하고 원문 SVG를 잠시 숨긴다. 브라우저가 조합과 초안을 보관한다. [문자 경계](../src/text.ts)는 줄 나눔과 같은 분할기를 사용한다. [선택과 조합](adr/0032-inline-text.md)을 유지하면서 문구와 [범위별 서체, 굵기, 밑줄과 색](adr/0033-text-styles.md)를 한 번의 `set`으로 확정한다. [범위 계산](../src/textStyles.ts)은 텍스트 레이어의 선택 속성 `textStyles`를 UTF-16의 시작 포함, 끝 제외 구간으로 검증한다. 문자를 넣거나 지우면 앞뒤 구간을 보정한다. [문단 정렬](adr/0033-text-styles.md#2026-12-28-문단별-정렬)은 명시적 줄바꿈 순서로 `paragraphAlign`에 저장한다. 자동 줄마다 같은 문단의 정렬로 x 좌표와 SVG 기준점을 정한다. 자동 줄 나눔은 각 글자의 서체와 굵기로 폭을 구하고 SVG는 줄 안에서 서식이 바뀌는 부분을 `tspan`으로 표시한다.

## 스냅과 정렬

[결정 0019](adr/0019-guides.md)에 따라 [캔버스](../src/Canvas.tsx)는 페이지별 가이드와 드래그 시작 경계를 메모리에 둔다. [계산 모듈](../src/guides.ts)은 화면 배율로 판정한 이동량을 문서 좌표로 돌려준다. [눈금자와 거리](../src/GuideOverlay.tsx)는 출력 SVG 바깥에 표시한다. 이동은 `move`, [속성 패널](../src/Inspector.tsx)의 다중 정렬과 배분은 부모 기준 `set` 배열로 확정한다. CLI는 전달된 좌표를 그대로 적용한다.

## 화면 탐색과 복원

[결정 0020](adr/0020-navigation.md)에 따라 [탐색 도구](../src/NavigationControls.tsx)가 패널과 명령 검색을 표시한다. [앱](../src/app.tsx)은 열린 영역을 기준으로 포커스와 단축키를 처리한다. [화면 상태](../src/useViewport.ts)는 페이지 이동과 브라우저 재접속 시 대표 선택, 위치와 배율을 [검증하고 복원](../src/navigation.ts)한다. 변경이 연속되면 120ms 뒤에 모아 쓰고 페이지 전환과 `pagehide` 때 마지막 상태를 기록한다. 문서 저장 큐와 분리한다.

## CLI 변경 계획

[결정 0018](adr/0018-change-plan.md)에 따라 [문서 서비스](../application/design.ts)의 `list`에서 페이지, 부모, 유형, 이름을 거른다. [계획 모듈](../application/plan.ts)의 `batch`는 기준 리비전과 작업 배열로 ID 순서를 정하고 공통 `apply`를 실행한다. `report`는 최종 문서의 직렬화 크기를 검사하고 계획 ID, 전후 값과 경고를 계산한다. [CLI](../cli.ts)의 `plan`은 기존 파일만 읽는다. `apply`에 계획 ID를 주면 같은 계산을 반복해 ID를 비교하고 저장 전에 리비전을 다시 확인한다. [명령과 응답](usage.md#cli-변경-계획-확인하기)을 참고한다.

## 기능 API

[결정 0011](adr/0011-feature-api.md)에 따라 [문서 서비스](../application/design.ts)의 `DesignQueries`와 `DesignCommands`로 조회와 변경을 구분한다. [브라우저 클라이언트](../src/api/client.ts)가 프로젝트 선택, 요청과 응답 처리를 맡는다. [서버](../server.ts)는 주소와 출처를 검사하고 [저장 모듈](../store.ts)이 해석한 한 파일에 요청을 연결한다. `?project=workspace`, `?project=forma`, `?project=UUID`, `?copy=UUID` 중 하나를 지정한다. 생략하면 서버 시작 시 선택한 문서다. 임의 경로를 받지 않는다.

| 메서드와 주소 | 입력과 반환 |
| --- | --- |
| GET /api/layers | 문서명, 리비전과 페이지별 레이어 요약을 준다. 이미지 데이터는 생략한다. |
| GET /api/layer?id=brand | 리비전과 지정한 레이어의 하위 트리를 준다. |
| GET /api/preview?id=editor-screen&w=1100 | 리비전과 시험한 프레임을 준다. 너비 `w`와 높이 `h` 중 하나 이상을 지정한다. |
| GET /api/export.svg?page=system | 페이지 또는 `id`로 레이어를 선택한다. 프레임 ID와 시험 크기를 함께 줄 수 있다. 기본 `extent=crop`은 선택 크기로 자른다. `extent=effects`는 바깥 선과 효과를 포함한다. [CLI와 같은 SVG](../application/export.ts)를 내려받는다. |
| POST /api/operations | `revision`과 `ops`를 받아 사본에 적용한다. 결과는 `changed` ID 목록과 새 `revision`이다. 작업 실패 시 전체를 폐기한다. |
| POST /api/plan | 현재 리비전과 작업 배열로 [수정안](adr/0043-design-audit.md)을 계산한다. 문서와 이력은 변경하지 않는다. |
| GET, POST /api/library | [라이브러리 API](#라이브러리-api)로 토큰, 컴포넌트, 연결과 사용처를 읽고 변경한다. |
| POST /api/library/merge | [프로젝트 병합](#트리와-상태-전환-병합-api)의 계획 또는 적용 결과를 반환한다. |
| GET, POST /api/library/sync | [프로젝트 연결](#라이브러리-동기화-api)의 계획, 상태, 연결과 해제, 즉시 갱신을 처리한다. |
| GET /api/theme.css | 자체 프로젝트의 검증된 테마를 반환한다. 읽기 실패 시 빌드에 포함된 스타일을 유지한다. |
| GET, PUT /api/cli-access | `allowed` 기능 이름 배열과 설정 전용 `revision`을 읽고 갱신한다. 문서 리비전은 유지한다. |

예시는 자체 시안에 적용한다. `GET /api/layer?project=forma&id=brand`로 조회한다. 편집은 실제로 파일을 바꾸며 모든 쓰기 요청에 서버 주소와 같은 `Origin`과 `Content-Type: application/json`이 필요하다. 예를 들어 `POST /api/operations?project=forma`의 본문에서 아래 리비전을 조회값으로 바꾼다.

```json
{"revision":"조회한 리비전","ops":[{"op":"set","id":"brand","props":{"text":"Forma"}}]}
```

[명령 목록](../src/api/commands.ts)에 기능과 CLI 명령을 등록한다. 새 API는 자동으로 CLI에 공개되지 않는다. CLI에서 [허용 검사](../application/access.ts)를 통과한 경우에만 명령을 실행한다. 설정은 [프로젝트별 공개 범위](usage.md#cli-공개-설정)를 따른다. HTTP는 로컬 편집기의 전체 권한으로 실행된다. 브라우저 제스처는 기존 전체 문서 저장 경로를 유지한다.

## 라이브러리 API

[결정 0049](adr/0049-editor-bindings.md)에 따라 자체 시안과 일반 프로젝트에서 `mode`, `frameMode`와 레이어별 `bind` 작업을 사용한다. `stroke`에는 색상, `strokeWidth`에는 선 두께, `fontSize`에는 글자 크기 토큰 ID를 지정한다. 경로 채우기와 내장 아이콘 색상은 `background`를 쓴다. 별도 공유 스타일은 일반 프로젝트에서만 쓴다. [모드와 연결 검사](pdd/forma.md#선과-글자-크기-테마-연결)

[결정 0012](adr/0012-editor-library.md)에 따라 v1 문서에 선택 속성 `library: {version: 1, tokens, components}`, 프레임에 `component` ID를 둔다. [라이브러리 모듈](../src/library.ts)이 색상 견본 16개를 8쌍으로 합쳐 정의와 함께 검증한다. 문서에 라이브러리가 없으면 조회 시 빈 목록과 리비전을 반환한다. 최초 변경은 [프로젝트 라이브러리 생성](#프로젝트-라이브러리-작업)으로 시작한다. 자체 시안의 기존 견본 추출은 지원한다.

`GET /api/library?project=forma`는 `revision`, ID별 `tokens`, `components`, 토큰을 연결한 속성 목록 `uses`, 컴포넌트별 프레임 ID 목록 `instances`를 반환한다. 사용처에는 기본 속성과 변형, 별칭, 개별 레이어 참조를 집계한다. CSS 파일의 직접 사용은 집계에서 제외한다. 같은 주소로 POST할 때는 조회한 리비전과 1~500개의 작업을 전달한다. 같은 출처의 JSON 요청만 허용한다. 성공하면 작업 순서대로 `changed` ID와 새 `revision`을 받는다. 잘못된 작업은 400, 리비전 충돌은 409로 저장을 막는다.

```json
{
  "revision": "조회한 리비전",
  "ops": [
    {"op":"token","id":"brand-radius","token":{"type":"radius","value":12}},
    {"op":"component","id":"brand-button","component":{"name":"브랜드 버튼","props":{"background":"accent","foreground":"panel","radius":"brand-radius"}}},
    {"op":"insert","page":"editor","id":"brand-instance","component":"brand-button","text":"계속"}
  ]
}
```

| 작업 | 입력과 결과 |
| --- | --- |
| `token` | `id`, `token` 전체를 등록하거나 교체한다. 색상은 `value`, `dark`를 모두 지정한다. 다른 값은 [타입과 범위](../packages/design-system/catalog.ts)를 따른다. |
| `component` | `id`, `component` 전체를 등록하거나 교체한다. 편집기 기본 정의의 속성 집합은 고정이다. 사용자 정의는 배경, 글자색, 반경, 높이, 좌우 여백, 간격, 글자 크기, 굵기 중 한 가지 이상을 같은 타입의 토큰 ID에 연결한다. |
| `insert` | 페이지 `page`에 고유한 `id`의 프레임을 만들고 `component`를 연결한다. `text`는 선택이다. |
| `attach`, `detach` | 프레임 `id`를 지정한다. 연결할 때만 `component`를 전달한다. |
| `deleteToken`, `deleteComponent` | 사용자 정의 `id`를 삭제한다. 적용 후 참조가 남으면 전체를 거부한다. |

정의 ID는 영문 소문자로 시작하고 소문자, 숫자, 붙임표로 최대 50자까지 쓴다. [CLI](usage.md#라이브러리)는 같은 작업 배열을 받는다. 편집기는 같은 함수를 실행하고 기존 문서 저장과 실행 취소를 쓴다. `prepare`에서 레이아웃 계산 전에 프레임과 직계 텍스트에 연결된 값을 적용한다. 좌우 여백, 간격은 자동 배치에 적용한다. 레이어 단위 문구와 위치는 기존 배치 규칙을 따른다.

### 프로젝트 라이브러리 작업

[사용처 계산](../src/componentImpact.ts)은 컴포넌트 상세와 CLI의 `components ID`가 공유한다. 원본 자식 삭제는 작업 사본에 삭제를 적용하고 원본 ID를 기준으로 복사본의 유지 여부를 확인한다. [화면 키트](../examples/screen-kit.json)는 빌드에 포함한 v1 문서다. 일반 JSON 병합과 같은 검증과 의존성 계산을 거친다.

[결정 0013](adr/0013-project-library.md)에 따라 일반 문서의 `library`에는 `scope: "project"`, `mode`를 추가한다. [초기 구성](../src/projectLibrary.ts)을 문서마다 새로 만든다. 범위 생략은 기존 Forma 자체 시안 규칙을 따른다. 별칭, 중첩과 변형은 두 범위에서 사용할 수 있다. 편집기의 실제 React 컨트롤은 정의의 기본 속성을 사용하고 변형과 중첩은 시안에 적용한다. 편집기 색상 견본 8쌍에는 직접 값을 유지한다.

`GET /api/library?project=workspace`는 `initialized`, `scope`, `mode`, `revision`, `tokens`, `components`, `uses`, `instances`, `parents`, `styles`, `styleUses`를 반환한다. 사본은 `?copy=UUID`로 지정한다. 별칭은 원본 ID인 `alias`와 라이트, 다크 값을 함께 읽는다. 쓰기에는 `alias` 또는 직접 값 중 하나만 지정한다. `uses`의 `alias:ID`는 다른 토큰, `layer:ID.속성`은 개별 연결, `ID.변형.속성`은 변형의 사용처다. `parents`는 상위 정의와 부분 ID를 연결한다.

`POST /api/library`와 CLI `library-apply`는 같은 작업 배열을 받는다. [생성 예제](../examples/project-library.json)를 POST로 보낼 때는 배열을 본문의 `ops`에 넣는다.

| 작업 | 입력과 결과 |
| --- | --- |
| `detachAndDelete` | 프로젝트 컴포넌트 `id`의 인스턴스를 분리하고 정의를 삭제한다. 잠긴 사용처나 남은 상위 참조가 있으면 저장하지 않는다. |
| `init` | ID 없이 한 번 실행한다. 문서의 기존 페이지와 레이어를 유지한다. |
| `mode` | `id`는 `light` 또는 `dark`다. 일반 프로젝트에만 저장한다. |
| `frameMode` | 프레임 `id`와 `mode`를 지정한다. `light`, `dark`, 상속을 뜻하는 null을 받는다. |
| `style` | 정의 `id`와 `style` 전체를 저장한다. `name`, `props`가 필요하다. `props`에는 background, foreground, fontSize, weight, radius의 토큰 ID를 넣는다. `stroke`, `shadow`는 색상 토큰 ID, `strokeWidth`는 선 두께, `effects`는 기존 레이어 효과 배열이다. |
| `useStyle` | 레이어 `id`와 스타일 ID인 `style`을 전달한다. null은 연결 해제다. |
| `deleteStyle` | 사용 중인 스타일은 삭제할 수 없다. |
| `token` | `token: {"type":"color","alias":"accent"}`로 같은 종류의 값을 참조한다. 중복 값, 순환과 미등록 참조를 거부한다. |
| `component` | `component`에 기본 `name`, `props`와 선택 속성 `variants`, `parts`를 넣는다. `variants`는 ID별 이름과 기본 속성을 덮어쓰는 토큰 매핑이다. `parts`는 부분 ID, 하위 `component`, 선택 문구 `text`, 선택 변형 `variant`의 배열이다. 기존 정의를 바꿀 때 보존할 필드도 보낸다. |
| `attach`, `insert` | 기본 인자와 함께 선택 속성 `variant`를 받는다. 하위 프레임은 각각 새 레이어 ID를 받는다. |
| `variant` | 인스턴스 `id`와 `variant`를 지정한다. `null`은 상위 설정 상속, 예약어 `default`는 기본 스타일이다. 정의에 등록한 조합만 선택할 수 있다. |
| `bind` | 레이어 `id`, `slot`, 토큰 ID인 `token`을 보낸다. `null`은 해당 속성만 초기화한다. |

```json
{"revision":"조회한 리비전","ops":[{"op":"variant","id":"offer-1","variant":"compact"},{"op":"bind","id":"offer-1","slot":"radius","token":"pill"}]}
```

[.fig 라이브러리 가져오기](adr/0044-figma.md#2027-01-01-변수와-스타일-연결)는 [변환기](../src/figLibrary.ts)에서 프로젝트 토큰과 별칭, 공유 스타일로 옮긴다. 레이어는 기본 슬롯을 우선 사용한다. 네 방향 여백, 모서리별 반경과 효과 속성 등은 `variableRefs`에 토큰 ID와 배율을 저장한다. 문자 구간의 `colorToken`, 글자 스타일의 `typography`, 함께 적용한 스타일의 `additionalStyles`와 그림자 배율 `effectScale`도 검증한다. [계산](../src/variableRefs.ts)은 배치 전에 수행한다. 사용처 조회와 선택 병합에서 참조를 따라간다.

[공유 스타일](adr/0039-shared-styles.md)은 일반 프로젝트에서 사용한다. 문서 모드를 상위 프레임부터 물려받고 `frameMode`가 있으면 그 지점부터 바꾼다. 다크 값 누락 시 라이트 값을 사용한다. `uses`의 `style:ID.속성`은 스타일이 참조하는 토큰이다. 트리 병합과 동기화에서는 스타일과 관련 토큰도 함께 옮긴다.

기본 속성, 상속하거나 선택한 변형, `sharedStyle`, 개별 `bindings` 순서로 적용한다. 프레임은 `background`, `foreground`, `height`, `radius`, `padding`, `gap`, `fontSize`, `weight`를 받는다. 텍스트는 글자색과 크기, 굵기, 사각형은 배경, 반경, 높이, 타원은 배경과 높이를 받는다. 여백과 간격은 자동 배치에서만 효과가 있다. 모드와 연결을 해석한 뒤 배치를 계산한다. 중첩 정의 깊이 16, 정의마다 직접 하위 항목 64개, 펼친 프레임 512개, 한 번에 생성하는 중첩 프레임 4096개로 제한한다. 참조 순환은 인스턴스가 없어도 거부한다.

### 트리와 상태 전환, 병합 API

[결정 0014](adr/0014-library-interactions.md)와 [작업 모듈](../src/library.ts)을 따른다. `POST /api/library`의 기존 `ops` 배열과 CLI `library-apply`에 아래 작업을 사용할 수 있다.

| 작업 | 입력과 결과 |
| --- | --- |
| `register` | 정의 `id`, 원본 레이어 ID `layer`, `name`을 넣는다. `replace: true`는 기존 트리 정의만 갱신한다. [트리 모듈](../src/componentTree.ts)이 최상위 위치와 외부 부모의 고정점을 제거한다. 하위 레이어의 원본 ID를 `sourceNode`로 보존하며 삽입할 때 고유 레이어 ID를 만든다. 트리당 4096개까지 등록한다. |
| `component` | [예제](../examples/interactive-button.json)처럼 기존 정의에 `icons`, `transitions`를 넣는다. 전체 교체이므로 보존할 `tree`, `parts`, `variants`와 기본 속성을 함께 보낸다. |
| `icon` | 인스턴스 `id`, `slot`에 `start` 또는 `end`, `icon`에 [지원 ID](../packages/design-system/catalog.ts)를 지정한다. `none`은 숨김, `null`은 상속이다. 실제 아이콘은 자동 배치에 들어가는 벡터 레이어로 표시한다. |

```json
{"revision":"조회한 리비전","ops":[{"op":"register","layer":"hero","id":"hero-card","name":"표지 카드"},{"op":"insert","page":"home","id":"hero-2","component":"hero-card"}]}
```

전환 규칙은 `from`, `on`, `to`와 대기 조건의 정수 `ms`로 구성한다. 상태는 `default` 또는 등록된 Variant ID다. 조건은 `enter`, `leave`, `press`, `release`, `click`, `delay`다. 컴포넌트당 128개까지 허용한다. 같은 상태의 중복 조건, 없는 상태, 대기 순환을 거부한다. [미리보기](../src/Playback.tsx)는 창을 닫으면 버리는 사본에 [공통 전환 계산](../src/transitions.ts)을 적용한다.

`GET /api/preview?id=cta`에 쿼리 `events`를 추가한다. 예를 들어 `[{"id":"cta","on":"click"},{"id":"cta","on":"delay","ms":800}]`을 URL 인코딩해 전달한다. CLI는 [같은 배열](usage.md#상태-시험과-병합-명령)을 받는다. 이벤트는 256개까지 순서대로 평가한다. 대기는 한 번의 입력으로 현재 상태의 대기 조건 하나를 시험한다. 해당 조건이 없거나 대기 시간이 짧으면 상태를 유지한다. 반환값은 기존 리비전과 시험 프레임이다.

`POST /api/library/merge`의 본문에 대상 `revision`과 원본 문서 JSON 객체 `source`를 넣는다. `components`는 선택한 정의 ID 배열이며 생략하면 전체를 가져온다. `apply`는 기본 false다. [병합 모듈](../src/merge.ts)은 참조 순서로 ID를 매핑한다. 결과의 `rows`에는 종류 `kind`, 원래 ID `id`, 대상 ID `target`, 재사용 여부 `reuse`가 있다. 같은 원본과 조건에 `apply: true`를 추가하면 대상 리비전을 다시 검사하고 한 번 저장한다. 모두 재사용하면 파일을 교체하지 않는다. CLI는 파일 경로를 로컬에서 읽고 별도로 원본 리비전도 검사한다. 요청 크기와 저장 크기는 각각 128MiB 이내다.

### 라이브러리 동기화 API

[결정 0015](adr/0015-live-library.md)에 따라 문서 내부 원본은 v1의 선택 속성 `library.sources`에 컴포넌트 ID와 원본 레이어 ID로 저장한다. `GET /api/library`와 `node cli.ts components`가 `sources`를 반환한다. [공통 모델](../src/model.ts)은 배치 뒤 [원본 갱신](../src/library.ts)을 실행하고 중첩 레이어가 모두 안정될 때까지 다시 검증한다. 인스턴스에서 기존 정의와 값이 다른 속성은 유지한다. 순환과 깊이 초과는 거부한다. 원본 레이어를 삭제하면 마지막 정의를 유지하고 연결을 푼다.

`POST /api/library`의 `ops`와 CLI `library-apply`에서 `register`는 기본으로 자동 반영을 켠다. `auto: false`는 수동 등록이다. 다음 작업은 각각 기존 트리에 원본을 지정하고 연결만 해제한다.

```json
{"revision":"대상값","ops":[{"op":"register","layer":"hero","id":"hero-card","name":"표지 카드","replace":true,"auto":true}]}
```

```json
{"revision":"대상값","ops":[{"op":"unlinkSource","id":"hero-card"}]}
```

프로젝트 사이의 연결은 [동기화 서비스](../application/sync.ts)와 [공통 입력](../src/api/sync.ts)을 사용한다. 대상은 기존 쿼리로 지정한다. `GET /api/library/sync`는 연결 전 원본 목록 `projects`와 대상 `revision`을 반환한다. 연결 후에는 `connection`, 원본 이름, `sourceRevision`, `rows`, 갱신 대기 여부 `pending`과 중단 시 `error`를 확인한다. 다음 표는 `POST /api/library/sync`의 본문이다.

| 작업 | 본문 |
| --- | --- |
| 계획 | `{"action":"plan","source":"workspace","components":["notice"]}` |
| 연결 | `{"action":"link","source":"workspace","components":["notice"],"revision":"대상값","sourceRevision":"원본값"}` |
| 즉시 갱신 | `{"action":"pull","connection":"연결ID","revision":"대상값"}` |
| 해제 | `{"action":"unlink","connection":"연결ID","revision":"대상값"}` |

- 원본은 `workspace`, `forma`, `UUID`, `copy:UUID` 중 하나다. HTTP에서 경로를 받지 않는다. [CLI](usage.md#동기화-cli)는 별도로 원본 절대 경로를 계산하고 양쪽 파일 권한을 검사한다. CLI로 시작한 연결은 서버가 갱신할 때도 권한을 확인한다.
- 계획은 선택 가능한 컴포넌트 `choices`, ID 대응 `rows`와 양쪽 리비전을 반환한다. `components`를 생략하면 전체를 가져온다. 연결 시 같은 범위와 리비전을 보낸다. 이미 있는 같은 정의를 연결할 수 있다. 자체 프로젝트의 기본 정의와 자체 원본을 가진 트리는 별도 ID로 가져온다.
- 대상의 `.library-sync`에 연결 ID, 원본 위치, 범위, 원본 리비전과 정의별 대응 및 비교값을 저장한다. 문서 JSON에는 로컬 경로를 넣지 않는다. 갱신 중에는 대응 ID를 고정하고 [트리와 하위 컴포넌트](../src/componentTree.ts)를 기존 인스턴스에 반영한다. 사용자가 대상 정의를 수정하거나 삭제하면 변경을 보류한다. 충돌한 리비전과 연결 ID는 409로 응답한다. 정의가 그대로면 문서 파일을 다시 쓰지 않는다.
- [로컬 서버](../server.ts)는 기본 작업, 자체 프로젝트, 연결된 일반 프로젝트와 사본을 750ms 간격으로 확인한다. 원본의 파일 정보가 달라지면 실제 바이트의 리비전을 대조한다. 대상은 [저장 모듈](../store.ts)로 교체하고 연결 설정은 별도 잠금과 파일 교체를 사용한다. 두 파일 교체 사이에 중단되면 각 파일과 연결 상태를 확인한 뒤 다시 연결한다. [편집기](../src/storage.ts)는 입력, 초안과 저장이 끝난 뒤 외부 변경을 반영한다.

## 문서와 좌표

- `Doc`의 버전은 1이다. `pages[]`에 페이지별 `children[]`가 있고 프레임과 그룹만 자식을 포함한다. 표시 이름은 바뀔 수 있으므로 참조와 선택은 ID를 쓴다.
- `x, y`는 부모 기준이다. `entries`는 부모의 누적 좌표를 더한다. 화면 좌표는 캔버스 안에서 뷰 이동량에 문서 좌표와 배율의 곱을 더한다. 뷰의 이동량과 확대율은 파일에 저장하지 않는다.
- `prepare`는 입력을 검증한 후 좌표와 크기를 직접 갱신한다. 비교나 취소 이력이 필요하면 소유한 사본에 적용한다. 포인터 이동 중 미리보기는 영향을 받는 트리의 배치만 계산하고 확정 시 저장한다.
- 모든 레이어는 선택적으로 `minW`, `maxW`, `minH`, `maxH`를 가진다. [축별 계산](../src/layout.ts)은 고정과 내용 맞춤을 제한한 뒤 행마다 채우기의 남은 공간을 다시 배분한다. 자식이 채우기일 때는 부모 내용 맞춤과 행 구성에 명시한 최소 크기 또는 1px를 쓴다. 패널과 CLI는 같은 `layoutOverflow`로 패딩 안쪽을 넘는 크기를 구한다. [ADR 0009](adr/0009-size-limits.md), [F02 검증](pdd/layout.md#f02)을 참고한다.
- [그리드와 세로 줄 바꿈](adr/0021-grid.md)은 [레이아웃 엔진](../src/layout.ts)의 `flowLines`에서 드래그와 배치에 쓸 행이나 열을 나눈다. 그리드는 `columns`로 행을 나누고, 배분한 너비에서 텍스트 높이를 구한다. 세로 줄 바꿈은 너비를 구하기 전에 열을 나눠야 하므로 [모델](../src/model.ts)이 부모와 자식의 높이 조건을 먼저 검사한다. [F04](pdd/layout.md#f04)에서 같은 문서를 반복 계산해 좌표를 비교한다.
- 자유 배치와 절대 위치 자식의 `pinX`, `pinY`는 `pinBaseX`, `pinBaseY`에 저장한 부모 길이, 시작 위치, 자식 길이로 계산한다. 각 축에서 부모 크기를 정한 뒤 자식 고정점과 제한을 적용하고 내부를 배치한다. 가로 계산을 마치고 텍스트 높이를 측정한다. 직접 편집한 축의 기준만 다시 만들며 자동 배치에 참여하면 기준과 모드를 지운다. [ADR 0010](adr/0010-responsive.md), [F03 검증](pdd/layout.md#f03)을 참고한다.
- 편집기와 CLI의 [previewFrame](../src/ops.ts)은 문서를 복제해 시험할 축만 고정하고 `prepare`로 다시 계산한다. 대화상자의 SVG는 `preview-`로 시작하는 잘림 영역 ID를 쓴다. 크기 적용은 그 사본을 기존 `commit` 경로에 한 번 넘긴다. CLI의 `preview`와 시험 크기 SVG 출력은 파일이 없으면 생성 전에 중단한다.
- 텍스트는 [공통 측정기](../src/text.ts)가 원문과 표시 줄을 분리한다. 기본은 수동 개행이다. `textWrap: "word"`에서 [로컬 글꼴 폭 표](../src/font-metrics.json)로 표시 줄을 정한다. 높이 내용 맞춤은 세로 측정 단계에서 이 값을 사용한다. 패널과 SVG도 같은 함수로 줄을 얻으며, 역직렬화한 사본에서는 다시 계산한다. 줄 배열과 잘림 여부는 JSON에 저장하지 않는다. [글꼴 선택과 한계](adr/0005-text.md), [검증 기록](pdd/layout.md#f01)을 참고한다.
- [ADR 0031](adr/0031-boolean.md)에 따라 [도형 연산](../src/boolean.ts)은 형제 순서대로 부모 기준 윤곽을 구한다. 둥근 사각형은 렌더러와 모서리 반경 계산을 공유한다. 타원과 베지어 곡선을 직선으로 나누고 clipper-lib로 연산한다. 결과는 `nodePatch`로 경계를 구한 `evenodd` 경로다. 브라우저는 연산 전 문서와 선택을 이력에 한 번 기록한다.
- [ADR 0030](adr/0030-path-editing.md)에 따라 [펜](../src/PathEditor.tsx)은 초안을 캔버스에서 관리한다. [점과 경로 변환](../src/pathNodes.ts)은 기존 `vector`를 표시 크기의 점으로 읽고, [공통 작업](../src/ops.ts)은 `props.nodes`를 경계와 `vector`로 바꾼다. 파일에는 점 배열을 따로 저장하지 않는다.
- [ADR 0029](adr/0029-transforms.md)에 따라 [변환 계산](../src/transform.ts)은 배치 후 레이어의 피벗, 반전과 회전을 부모 행렬에 합성한다. `Entry.x`, `Entry.y`는 배치 좌표의 합이다. `container`는 부모에서 페이지로, `world`는 레이어에서 페이지로 변환한다. `absolute`는 페이지 축에 맞춘 외곽 경계를 반환한다. 캔버스, 미리보기와 내보내기가 이 계산을 공유한다.
- [ADR 0028](adr/0028-svg-import.md)에 따라 [SVG 가져오기](../src/svgImport.ts)는 saxes로 XML의 허용 목록을 확인한다. svg-pathdata로 경로 경계를 계산해 레이어 원점 기준 절대 명령으로 변환한다. v1 `path`의 `vector`에 명령 `d`, 기준 크기 `w`, `h`, 채우기 규칙 `rule`, 선 끝 `cap`, 연결 `join`을 둔다. [경로 검사](../src/vectorPath.ts)는 경로마다 65,536자와 4,096개 명령을 상한으로 둔다. 출력 시 현재 크기와 기준 크기의 비율로 경로와 선을 함께 조정한다.
- [ADR 0051](adr/0051-render-precision.md)에 따라 텍스트의 `textRendering`은 SVG 글자, 선과 마스크에 geometricPrecision을 지정한다. 이미지의 `imageTint`는 0~1인 sRGB 세 채널과 혼합 비율이다. 이미지 샘플링 후 색상 행렬로 각 채널을 섞고 알파를 유지한다. 두 속성이 있는 페이지는 전체 보기에서도 SVG를 쓴다. CLI의 `set`에서 null로 해제한다.
- [ADR 0026](adr/0026-image-framing.md)에 따라 이미지 레이어에만 `imageFit`, `imageFocus`, `imageZoom`을 허용한다. 기본 중앙 채움은 기존 SVG를 유지한다. 자르기 배율은 채움 기준 백분율이며 다른 모드에서는 저장한 값만 유지한다. [공통 렌더러](../src/render.ts)가 초점에 맞춰 확대 위치를 정하고 레이어 경계에서 자른다.
- [공유 이미지](adr/0006-format.md#문서-안에서-이미지-공유)는 문서 안의 `images`에 원본을 담고 레이어의 `src`에서 `asset:image-N`으로 연결한다. [복제와 병합](../src/sharedImages.ts)은 편집 이력 사이에서 원본을 공유하고, 다른 문서로 옮길 때는 사용한 이미지의 ID만 다시 배정한다. 저장할 때 페이지와 컴포넌트 정의에서 쓰지 않는 원본은 제외한다. 공유 이미지가 보이는 페이지에서는 SVG를 쓰고 같은 원본과 정렬 방식은 한 번 정의한 뒤 각 레이어 크기로 표시한다.
- 업로드한 이미지는 데이터 URL로 들어가며 랜딩 예제는 [knot.png](../examples/knot.png)를 별도로 참조한다. [기본 예제](../examples/studio.ts)는 개발용 `FORMA_FILE`을 지정한 경우에만 초기화한다. [새 설치의 시작 화면](adr/0035-workspace.md#2026-12-29-기본-문서의-휴지통-이동)에서는 프로젝트 목록을 연다.

## 레이어 스타일과 출력 범위

[ADR 0025](adr/0025-layer-paints.md)에 따라 v1 레이어에 아래 속성을 선택적으로 저장한다. [속성 패널](../src/AppearanceFields.tsx), CLI의 `set`과 작업 배열은 같은 [검증 규칙](../src/appearance.ts)을 따른다. 배열은 한 번에 교체한다.

| 속성 | 의미와 범위 |
| --- | --- |
| `fills` | 단색과 선형 그라디언트 최대 16개를 앞에서부터 그린다. 생략하면 `fill`, 빈 배열이면 채우기 없음이다. 선과 이미지에는 지정하지 않는다. |
| `corners` | 왼쪽 위부터 시계 방향으로 반경 4개를 지정한다. 각 값은 0~1,000,000px다. 사각형, 프레임, 그룹과 이미지에 적용한다. 인접한 두 반경의 합이 변보다 크면 그릴 때 네 값을 같은 비율로 줄인다. |
| `strokeAlign` | 텍스트, 사각형, 타원, 프레임과 그룹에 `inside`, `center`, `outside`를 적용한다. 기본은 가운데다. |
| `strokeJoin` | 텍스트에만 `miter`, `round`, `bevel`을 지정한다. 생략 시 안쪽과 바깥쪽은 `round`, 가운데는 `miter`다. 경로는 기존 `vector.join`을 쓴다. |
| `strokeOpacity` | 선 불투명도는 0~1, 기본 1이다. 이미지와 내장 아이콘에는 지정하지 않는다. |
| `dash` | 점선 길이와 간격을 0.01~50,000px 단위로 최대 16쌍 지정한다. 빈 배열은 실선이다. 이미지와 아이콘에는 지정하지 않는다. |
| `effects` | 그림자와 흐림을 최대 8개까지 차례로 적용한다. `blur`는 가우스 흐림의 표준편차로 0~500px다. `type`이 `shadow`이면 `color`와 이동량 `x`, `y`도 지정한다. 이동량은 각 축에서 -5,000~5,000px다. |

채우기와 효과의 `visible`은 기본 `true`, `opacity`는 기본 1이다. 불투명도는 0~1이다. `solid`는 `color`를, `linear`는 각도 `angle`과 정지점 `stops`를 받는다. 각도 범위는 -360~360°다. 정지점 2~32개에 `offset`을 0~1 사이의 오름차순으로 지정한다. 같은 위치를 허용한다. 각 점에 `color`와 선택 사항인 `opacity`를 둔다. 색은 여섯 자리 `#RRGGBB`다.

`set`에서 `fills` 없이 `fill`을 지정하면 기존 배열을 지운다. `corners` 없이 `radius`를 지정해도 같은 규칙을 따른다. 두 속성을 함께 주면 배열이 우선한다. 연결된 토큰이 단색과 공통 반경을 바꿔도 개별 배열은 유지된다.

[SVG 렌더러](../src/render.ts)는 미리보기 구분자, 정의 종류와 레이어 ID로 참조를 구분하고 그라디언트에는 배열 위치도 붙인다. 안쪽과 바깥쪽 선은 두 배 두께로 그린 뒤 경로의 한쪽만 남긴다. 텍스트는 같은 줄 위치, 서체, 굵기를 적용한 단색 글자 마스크로 자른다. 범위별 글자색은 채우기에만 쓴다. 프레임 자식과 이미지는 같은 모서리 경로로 자른다.

[출력 영역 계산](../src/paint.ts)은 바깥 선 전체 또는 가운데 선 절반을 더한다. 흐림은 표준편차의 세 배를 올림해 각 방향에 더한다. 그림자는 그 영역을 X와 Y만큼 옮겨 원래 영역과 합친다. [마스크 그룹](adr/0027-mask-groups.md)은 직계 자식 ID인 `maskId`로 찾은 도형의 경계에 그룹 효과만 더한다. 일반 그룹에서는 자식 영역까지 합치고 프레임에서는 자식이 잘리는 경계를 지킨다. 마지막에 픽셀 바깥쪽으로 올림하거나 내린다. 이 여백은 자동 배치와 선택 크기에 영향을 주지 않는다.

## 프로젝트 선택과 이동용 파일

[ADR 0022](adr/0022-projects.md)에 따라 일반 프로젝트는 기본 파일과 같은 폴더에 `forma-project-UUID.json`으로 저장한다. 기존 `forma-copy-UUID.json`은 사본으로 구분한다. 두 형식은 UUID v4와 일치하는 일반 파일만 허용하며 심볼릭 링크와 여러 이름을 가진 하드 링크를 거부한다. 서버는 탭 전체가 공유하는 현재 문서를 따로 두지 않는다.

| 요청 | 동작 |
| --- | --- |
| GET /api/projects | 기본 작업, 일반 프로젝트와 사본의 ID, 이름과 페이지 수를 반환한다. 읽지 못한 항목은 `error`로 표시한다. |
| POST /api/projects | `action`이 `new`이면 `name`으로 빈 문서를 만든다. `save-as`이면 `revision`까지 대조해 새 ID로 복사한다. |
| POST /api/projects/pack | `If-Match`에 리비전, 본문에 `{}`를 받는다. 기준과 다르면 409를 반환한다. |
| POST /api/projects/check | 이동용 JSON을 검사하고 이미지 ID별 누락 여부와 글꼴 목록을 반환한다. 파일을 쓰지 않는다. |
| POST /api/projects/open | 본문을 다시 검사한다. 이미지가 모두 연결되면 새 프로젝트를 만든다. |

이동용 파일은 `format`이 `forma-project`이고 `version`이 1인 JSON이다. `document`의 이미지 참조 `asset:image-N`을 묶음의 `images`와 대조한다. 작은 묶음은 데이터 URL로 복원하고, 펼친 이미지와 묶음의 크기 합이 128MiB를 넘으면 반복 이미지를 공유한다. 페이지와 컴포넌트 정의를 함께 순회한다. `fonts`의 글꼴과 라이선스는 설치본과 대조하고 `systemFonts`에는 시스템 글꼴 이름을 둔다. 포함된 글꼴 파일을 실행하지 않는다. 이동용 입력은 144MiB, 복원한 v1 문서는 128MiB로 제한한다. [CLI 사용법](usage.md#cli로-프로젝트-다루기)과 [검증 기록](pdd/workspace.md#f10)을 참고한다.

### 공유 문서의 글꼴

[글꼴 공유](../src/FontSharing.tsx)는 연결한 파일에 한해 전용 헤더와 같은 출처를 확인한 `POST /api/fonts/shared`로 동작한다. [등록 처리](../application/sharedFonts.ts)는 폴더 허용과 문서별 복사 설정을 로컬에 보관한다. 열기, 허용, 다시 시도할 때 검증한 파일만 등록한다. 목록 조회, 문서 변경 감지와 CLI 조회는 자동 등록하지 않는다. [저장](../store.ts)은 문서를 교체한 후 [글꼴 목록](../application/sharedFontFiles.ts)을 갱신한다. 실패한 복사는 `fontWarning`으로 알린다. [ADR 0053](adr/0053-shared-fonts.md)

### macOS 공유 파일

[파일 메뉴](../desktop/main.mjs)와 프로젝트 홈은 같은 [파일 작업](../application/sharedFiles.ts)을 사용한다. 설치 앱의 요청 키와 출처가 일치할 때만 `POST /api/projects/external`에서 열기, 저장, 이동, 사본 저장, 다시 찾기, 최근 작업 정리와 Finder 표시를 실행한다. 요청 본문에서 경로를 받지 않는다. 파일 선택과 휴지통 이동은 메인 프로세스가 맡는다.

[연결 정보](../application/fileLinks.ts)는 Mac별 `file-links/shared-UUID.link`에 저장한다. `FORMA_PROJECT=shared-UUID`로 설치 CLI도 같은 ID를 사용한다. [저장 모듈](../store.ts)은 디스크의 묶음 바이트로 리비전을 계산하고 편집과 버전 기록에는 자산을 복원한 문서를 전달한다. 잠금과 교체는 대상 경로에서 수행한다. 버전 기록과 CLI 설정은 로컬 ID 옆에 남긴다. [저장 위치 변경과 실패 시 처리](adr/0048-shared-file.md)

## 파일 검사와 복구

[ADR 0006](adr/0006-format.md)에 따라 [가져오기 화면](../src/ImportDialog.tsx), 서버, CLI가 [공통 파서](../src/format.ts)를 사용한다. 원문 128MiB, UTF-8, JSON, 버전을 확인한 뒤 소유한 문서에 `prepare`를 실행하고 저장할 바이트 수도 검사한다. v1은 변환하지 않는다. 지원하는 이전 형식이 생기면 `upgrade`에 연속된 변환 단계를 등록한다. 실제 변환과 가상 검증은 [F09 기록](pdd/workspace.md#f09)에 구분한다.

- 개발 서버는 `FORMA_FILE`로 지정한 기본 작업이 없을 때 예제를 만든다. 지정하지 않으면 `designs/workspace.json`을 새로 만들지 않는다. 기존 파일을 읽지 못하면 편집기를 시작하는 대신 가져오기 화면을 표시한다. 검사용 `inspect`와 `readExisting`은 예제를 만들지 않는다.
- 브라우저는 파일 선택 시 로컬에서 검사한다. 확정할 때 다시 읽은 바이트와 비교한 뒤 서버에 보내고 서버가 재검증한다. 서버가 생성한 UUID로만 `?copy=`를 지정한다. CLI는 같은 작업 폴더의 `FORMA_COPY`로 해당 사본을 선택한다. 사본이 없어도 예제를 만들지 않는다.
- [저장 모듈](../store.ts)은 새 문서를 같은 폴더의 임시 파일에 쓴 뒤 하드 링크로 새 경로를 생성한다. 이미 있는 이름은 덮어쓰지 않는다. 기존 파일 교체 시에는 잠금 안에서 대상 리비전을 비교한다. 복구는 원문을 배타적으로 백업한 뒤 백업과 교체 직전 대상의 리비전을 확인한다. 성공하면 임시 파일의 이름을 바꾸고 새 문서를 다시 연다. 실패한 복구에서도 만들어진 백업은 삭제하지 않는다.

## 버전 기록과 복원

[ADR 0023](adr/0023-version-history.md)에 따라 [서버](../server.ts)와 [CLI](../cli.ts)는 [같은 버전 작업](../application/history.ts)을 호출한다. 리비전은 파일 바이트를 식별하고 버전 ID는 보관한 시점을 식별한다. 같은 내용을 다시 보관해도 기록마다 다른 ID를 받는다.

| 요청 | 검사와 응답 |
| --- | --- |
| GET /api/history | 현재 `revision`, 최신순 `versions`와 읽지 못한 색인 수 `unreadable`을 반환한다. |
| POST /api/history, `save` | `revision`을 잠금 안에서 대조한 뒤 `label`과 원문을 보관한다. 문서는 교체하지 않는다. |
| POST /api/history, `compare` | `revision`을 확인한 뒤 `from`과 `to`에 지정한 버전 ID 또는 `current`를 비교한다. [변경 계획](../application/plan.ts)과 같은 레이어 ID, 부모, 순서와 좌표를 사용한다. 이미지 본문은 해시로 비교한다. |
| POST /api/history, `restore` | `id`의 색인과 문서 바이트를 검증한다. [저장 모듈](../store.ts)에서 `revision`을 다시 대조하고 직전 기록을 보관한다. 교체 후 `revision`과 직전 버전 ID `prior`를 반환한다. |

기록은 `파일명.history` 아래에 둔다. 임시 폴더에 v1 문서와 `index.json`을 쓴 뒤 다시 읽어 검증한다. 색인의 해시를 폴더 이름으로 사용하고 기록 ID 끝에 문서 순번을 붙인다. 충돌한 파일과 초안은 한 폴더에 함께 옮긴다. 폴더를 공개하기 전에 실패하면 목록에 어느 쪽도 나타나지 않는다.

자동 기록은 변경 직전 상태를 최대 10분에 한 번 보관한다. 현재 파일 교체가 끝난 뒤에만 개수나 용량을 넘긴 오래된 자동 기록을 정리한다. 수동 기록, 충돌과 복원 전 사본, [파일 복구 백업](#파일-검사와-복구)은 정리 대상에서 제외한다.

## 반복 계산을 줄이는 범위

- [앱](../src/app.tsx)은 확정한 문서마다 라이브러리 사용처를 한 번 계산해 속성 패널과 라이브러리 창에 넘긴다. 선택 변경이나 드래그 미리보기는 사용처를 바꾸지 않는다. 라이브러리 변경과 병합은 이미 `prepare`를 마친 사본을 실행 취소 기록에 넘긴다. 저장 시 서버는 다시 검증한다.
- [컴포넌트 검사](../src/library.ts)는 정의별로 해당 트리만 복제한다. 미리보기에는 선택한 정의와 중첩 참조만 넣는다. 전체 문서를 열거나 저장할 때는 사용하지 않는 정의까지 검증한다.
- [다중 편집](../src/selection.ts)은 같은 부모와 잠금 상태를 확인한 선택 목록을 재사용한다. 삭제는 잠긴 자손이 없을 때만 한 번에 한다. 코드 탭을 열었을 때만 선택한 레이어의 JSON을 만든다.
- 프로젝트 목록과 동기화 원본 목록은 [파일 요약](../application/catalog.ts)을 공유한다. [조건부 조회](../application/refresh.ts)는 파일 변경 알림이나 메타데이터 변경 시 즉시 리비전을 대조한다. 변경이 없어도 10초 뒤 첫 요청에서 재확인한다. 같은 리비전의 편집기 테마 CSS도 재사용한다.
- [목록과 문서 열기](../store.ts)의 `displayDocument`는 1MiB 이상인 프로젝트의 검증된 JSON 한 건을 30초간 보관한다. 직렬화된 문자열이 16,777,216자를 넘거나 편집기 테마 파일이면 보관하지 않는다. 매번 파일을 읽어 바이트 리비전이 같을 때만 재사용한다. 저장, 충돌과 복구는 이전과 같이 원본 바이트를 확인한다.
- [저장 모듈](../store.ts)은 직전에 검증한 내용의 리비전 한 개를 기억한다. 기존 파일을 직접 읽은 값이 같은 경우에만 중복 파싱을 생략한다. 복원 시에는 다시 파싱한다. 파일 교체 직전의 원본 대조와 충돌 사본, 백업은 유지한다.
- PNG와 SVG 출력에서 동봉 글꼴과 고지의 변환 결과를 재사용한다. 기본 이미지가 보이는 경우에만 해당 파일을 읽는다. 사용자 이미지와 로컬 글꼴은 이 캐시에 넣지 않는다.

## 저장 요청과 실패

| 경로 | 현재 동작 |
| --- | --- |
| GET /api/document | 문서와 리비전을 반환한다. If-None-Match가 같으면 304다. 브라우저는 입력 중이 아니고 미저장 변경이 없을 때 변경 알림을 받거나 1.3초가 지나면 확인한다. |
| GET /api/changes | 현재 프로젝트 파일의 변경을 `text/event-stream`으로 알린다. 서버는 상위 폴더를 감시하고 같은 파일에서 20ms 안에 발생한 이벤트를 묶어 `changed`만 보낸다. 저장과 다운로드에 쓸 연결을 남기기 위해 서버당 3개까지 연다. 연결 한도에 도달하거나 감시를 시작할 수 없으면 204를 반환하고 주기 검사를 유지한다. |
| PUT /api/document | JSON의 문서와 기준 리비전을 확인한다. 요청 본문이 한도를 넘으면 413, 잠금 또는 리비전 충돌은 409다. 전체 문서 저장이 충돌해 두 사본을 보관한 경우 `pair`에 `disk`와 `draft` ID, 디스크 `revision`을 담는다. 잠금 충돌에는 사본이 없다. |
| POST /api/import | 검사를 통과한 문서를 기본 파일과 같은 폴더의 새 사본으로 저장하고 사본 ID를 반환한다. |
| POST /api/restore | If-Match로 대상 리비전을 받고 백업 후 교체한다. 확인하지 못한 버전과 미래 버전은 교체하지 않는다. |
| CLI | 서버에 의존하지 않는다. 최초 읽기와 실제 쓰기 사이의 충돌을 확인한다. `--revision`을 주면 앞서 조회한 기준도 검사한다. |
| 파일 | 기본은 `designs/workspace.json`이다. 원문 바이트의 SHA-256 값이 리비전이다. 같은 디렉터리에 배타적 임시 파일을 만들고 성공하면 이름을 바꾼다. 복구 전 백업은 사용자가 보관한다. 저장 충돌은 자동 병합하지 않는다. |

브라우저 이력은 최근 70번의 편집을 메모리에 둔다. 다른 경로의 변경을 읽으면 실행 취소와 다시 실행 기록을 비운다. [버전 기록](pdd/workspace.md#f11)은 브라우저와 서버를 종료해도 남는다.

## 변경할 때 같이 확인할 곳

속성을 추가할 때는 타입과 기본값, 허용 목록, 범위 검증, CLI 문자열 변환, 패널, 드래그, 출력과 예제를 점검한다. 새 속성이 없는 문서에서는 기존 좌표가 유지되는지 확인한다. 저장 형식이 달라지면 [파일 형식 결정](adr/0006-format.md)을 확인한다.

## 화면 재생과 개발 명세

[ADR 0040](adr/0040-prototype.md)에 따라 v1 프레임 한 곳에 `flowStart: true`를 저장한다. [연결 검사](../src/prototype.ts)는 클릭할 레이어의 `interaction`에서 `trigger: "click"`, `action`을 읽는다. 화면 이동은 `navigate`, 패널 열기는 `overlay`이며 `target`에 프레임 ID를 지정한다. `back`, `close`에는 목적지를 지정하지 않는다. `set`에서 `interaction: null`로 연결을 지운다. 시작 표시를 옮기려면 기존 표시를 먼저 해제한다.

전환은 `instant`, `fade`, `slide`이고 시간은 `duration`에 0~5000ms 정수로 저장한다. 패널 위치는 `position`에 `center`, `right`, `bottom`을 쓴다. [재생](../src/FlowPreview.tsx)은 현재 화면부터 맨 위 패널까지 렌더링한다. 시작 화면을 포함한 기록은 100개, 동시에 여는 패널은 7개까지다. 같은 레이어에 컴포넌트 상태와 클릭 연결이 있으면 재생 중 화면 연결이 우선한다. [캔버스의 전환 안내](usage.md#화면-연결)는 편집 중 탐색용이다.

[ADR 0041](adr/0041-inspection.md)의 [명세 계산](../src/inspection.ts)은 같은 문서의 여러 ID를 받아 부모 기준 상자, 변환 후 문서 경계, 자산과 스타일을 반환한다. 문서 단위로 계산하며 뷰포트 행렬은 사용하지 않는다. CLI `inspect`와 `links`는 문서 조회 권한을 확인한다. 설정 변경은 기존 `set`, `plan`, `apply`와 리비전 검사를 거친다.

## 일괄 출력

[공통 작업](../src/batch.ts)은 문서와 프레임 ID 목록을 받아 출력 순서, 모드, 크기, 이름 충돌, 글꼴과 한도를 검사한다. [출력 결정](adr/0042-batch-export.md)에 따라 각 프레임의 SVG를 만들고 PNG와 PDF는 같은 배율의 픽셀을 재사용한다. PDF는 pdf-lib로 페이지 크기를 지정한다. 오류가 난 항목은 건너뛰고 성공 목록과 다시 시도할 ID를 돌려준다. [편집기](../src/BatchExport.tsx)는 한 파일을 바로 내려받거나 fflate로 ZIP을 만든다.

[CLI](../application/batchExport.ts)는 PNG, PDF 출력과 글꼴 등록 검사에 컴퓨터에 설치된 Chrome을 Playwright로 연다. 출력할 때는 오프라인 페이지에서 캔버스를 그린다. 브라우저를 실행하지 못해도 SVG는 출력할 수 있다. 일괄 저장 경로에는 배타적 생성 모드를 사용한다. 설치 앱의 CLI에도 Playwright 실행 모듈과 고지를 포함한다. Chrome 자체는 포함하지 않는다.

## 디자인 검사

[ADR 0043](adr/0043-design-audit.md)에 따라 [검사 엔진](../src/audit.ts)은 배치가 끝난 문서를 읽는다. CLI의 `audit`은 문서 조회 권한으로 실행한다. [검사 화면](../src/AuditPanel.tsx)은 문서와 저장 리비전이 일치할 때 제안한 작업을 `POST /api/plan`으로 보낸다. [변경 계획](../application/plan.ts)은 파일에 쓰지 않고 변경 전후와 경고를 반환한다. 적용 직전에 같은 요청으로 계획 ID와 기준 리비전을 다시 확인하고 기존 편집 이력, 자동 저장 경로로 적용한다.

`overlapReason`은 위 레이어의 의도한 겹침에 붙이는 최대 200자 사유다. `set`으로 빈 문자열을 보내면 필드를 제거한다. 검사 결과, 선택한 필터와 변경 계획은 문서에 넣지 않는다.

## Figma 플러그인

[Figma 가져오기](adr/0044-figma.md#2027-01-01-원본-모양과-편집-유지)에서 프레임과 이미지 레이어가 같은 원본 표를 참조한다. [SVG 출력](../src/render.ts)은 단위 이미지에 자르기 역행렬을 적용한다. 알파 마스크는 다음 마스크 전까지 뒤쪽 형제만 가린다. [글자 경로](../src/figGeometry.ts)는 원본 문구와 서식이 유지될 때만 쓴다. 배치 입력이 바뀌면 원본 좌표를 고정하지 않고 [레이아웃](../src/layout.ts)을 다시 계산한다. 제공된 컴포넌트 원본과 내부 정의는 프로젝트 라이브러리에서 관리한다. [컴포넌트 내보내기](../src/figComponents.ts)는 전체 레이어의 ID가 정해진 뒤 원본과 인스턴스를 연결한다. 범위 밖 원본은 변수, 스타일과 같은 내부 캔버스에 넣는다. 중첩 인스턴스의 경로별로 개별 속성과 배치를 기록한다.

[.fig 라이브러리 내보내기](../src/figExportLibrary.ts)는 내부 캔버스에 컬렉션, 변수, 스타일을 기록한다. 페이지, 표시 레이어, 내부 정의에 서로 다른 세션 ID를 할당한다. [외부 자산](adr/0044-figma.md#2027-01-01-원본-라이브러리-정보)은 변수와 스타일의 선택 속성 `fig`에서 키와 버전을 가져와 `assetRef`로 참조한다. 변수의 컬렉션과 모드, 적용 범위도 보존한다. 그림자의 `showShadowBehindNode`는 효과별로 읽고 쓴다. 글자 구간의 색상 참조를 구분해 같은 색의 다른 별칭이 합쳐지지 않게 한다. [스타일 탭](../src/StyleLibrary.tsx)은 속성 패널과 [편집 양식](../src/ThemeFields.tsx)을 공유한다.

[FIG 변수 연결](../src/figBindings.ts)은 Figma에서 편집한 참조 목록을 먼저 읽고 이 목록이 없을 때만 이전 목록을 쓴다. 내보낼 때 같은 연결을 두 목록에 기록한다. 인스턴스의 길이 변수 배율과 픽셀 값은 주 컴포넌트 기준으로 비교한다. 지운 채우기는 빈 목록으로 기록한다. [축소 인스턴스의 자식 치수](adr/0054-fig-editing.md#직접-편집-재검사)는 배율 계산 오차 범위 안에서만 FIG에 저장된 값을 사용한다. [ADR 0054](adr/0054-fig-editing.md#적용한-규칙)

[FIG 재생](../src/figFlow.ts)은 섹션 표시와 페이지별 기기, 시작점, 동작을 가져온다. 내보낼 레이어 ID가 결정된 뒤 목적지를 연결한다. [출력과 도형](../src/figAppearance.ts)은 편집 가능한 속성을 먼저 반영하고 [검증된 원본 설정](../src/figStyle.ts)에서 배율, 도형 종류와 서체 정보를 보완한다. [ADR 0052](adr/0052-fig-roundtrip.md)

기본 .fig 경로는 [화면 연결](../src/figTransfer.ts)에서 요청마다 [워커](../src/figWorker.ts)를 시작하고 변환이 끝나거나 90초를 넘기면 종료한다. [파일 변환](../src/figFile.ts)은 OpenPencil로 장면 트리와 바이너리 아카이브를 변환한다. [이미지 변환](../src/figImages.ts)은 원본별로 한 번만 디코딩하고 음영별 PNG를 만든 뒤 변환된 바이트로 해시를 계산한다. [글꼴 매핑](../src/figFonts.ts)은 .fig에 쓸 패밀리를 고른다. 가져온 레이어에 새 ID를 부여하고 prepare와 직렬화 크기 검사를 통과한 사본만 기존 선택 화면에 전달한다. [ADR 0044](adr/0044-figma.md)

[오토레이아웃 설정](adr/0044-figma.md#오토레이아웃-원본-설정)은 [변환기](../src/figLayout.ts)가 읽고 검증한다. 배치 계산에는 기존 레이어 속성을 쓰고 .fig로 내보낼 때 텍스트 자동 크기와 목록, 선 포함, 크기 제약을 복원한다. 장면 변환 시 같은 값으로 합쳐지는 주축 정렬은 인스턴스 참조를 쓰기 전에 구분한다.

[가져오기](../src/ImportDialog.tsx)는 기존 JSON 검사와 사본 저장을 사용한다. Figma 경로에서는 현재 파일 복구를 제공하지 않는다. [파일 교환 화면](../src/FigmaExport.tsx)은 두 방향의 등록 안내를 공유하고 [범위 처리](../src/figmaScope.ts)에서 선택한 트리만 복사하거나 전체 v1 문서를 저장한다. 편집기 삽입은 기존 저장과 실행 취소를 사용한다. 프로젝트 홈의 POST `/api/projects/import`는 JSON 검증 후 폴더에 새 문서를 만든다. GET `/api/cover`는 파일을 만들지 않고 첫 번째 보이는 내용이 있는 페이지의 프레임이나 레이어를 SVG로 그린다. 설치 앱은 `runtime/dist/figma`의 매니페스트 경로를 제공하고 Finder에서 해당 파일만 표시한다. 웹은 같은 세 파일을 `forma-figma.zip`으로 제공한다.

[빌드](../scripts/figma.mjs)는 Figma 실행부와 HTML UI를 분리한다. [실행부](../figma/main.js)는 [노드 변환](../figma/bridge.js), 글꼴 확인, 생성 취소를 담당한다. [UI](../figma/ui.js)는 [공통 모델에 맞춘 변환과 비교](../figma/document.js)를 호출한다. 파일을 읽고 저장하기 전에 사본을 prepare로 검증한다. 서버와 CLI의 파일 교체 경로에는 접근하지 않는다. [ADR 0044](adr/0044-figma.md)
