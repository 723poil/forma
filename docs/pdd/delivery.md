# 프로토타입, 개발 명세와 출력

[작업 순서](../roadmap.md) | [입력 우선순위](../adr/0004-ui-layers.md) | [현재 출력](../usage.md)

[화면 재생](../../src/FlowPreview.tsx)은 [컴포넌트 상태](library.md#f36)와 화면 연결을 구분한다. [개발 명세](../../src/inspection.ts)는 편집기와 CLI에서 같은 값을 사용한다. 검증할 때는 [화면](../../src/render.ts), [다운로드한 파일](../../src/files.ts), [CLI 출력](../../cli.ts)을 대조한다.

## F25

### 프레임 연결과 미리보기

로그인 버튼을 누르면 홈으로 이동하고 뒤로 가기를 누르면 로그인으로 돌아온다. 시작 프레임, 트리거, 원본 레이어와 목적지 ID를 저장한다. 처음에는 클릭으로 화면을 이동하거나 이전 화면으로 돌아갈 수 있다. 이동 기록은 미리보기에서만 유지한다. CLI에서 연결 목록을 조회하고 누락된 목적지를 검사한다.

**합격 조건** 첫 화면 → 다음 화면 → 뒤로 순서를 마우스와 키보드로 실행한다. 편집 모드에서 클릭하면 레이어가 선택된다. 이름을 바꿔도 연결이 남고 대상 삭제 시 깨질 링크가 표시된다. 미리보기를 종료하면 기존 선택과 확대 상태로 돌아오며 기록이 문서에 저장되지 않는다.

시작 화면과 버튼의 목적지를 연결 탭에서 고른다. 잘못된 동작은 저장을 거부한다. 목적지가 없어지면 연결 ID를 유지하고 경고한다.

### F25 검증

2026-12-28, macOS, Node 24.24.0, Chrome 159. `node tests/delivery.mjs`에서 [시작 화면](evidence/delivery/connections.png)을 바꾸고 로그인 버튼의 목적지와 180ms 페이드를 저장했다. `node cli.ts links`로 시간을 대조했다. [로그인](evidence/delivery/login.png)에서 홈으로 이동하고 뒤로 돌아오는 동작을 클릭과 Enter, Space로 확인했다. Esc로 닫은 뒤 확대율과 선택한 동작, 문서 바이트가 같았다. 홈을 삭제하면 편집기와 CLI에 끊긴 연결이 표시되고 실행 취소하면 복원됐다. `node --test tests/delivery.test.ts`에서 이름 변경, 복제, 연결 해제, 중복 시작 거부를 확인했다. [ADR 0040](../adr/0040-prototype.md)

## F26

### 오버레이와 화면 전환

목록을 스크롤한 뒤 상세 패널을 열었다가 원래 위치로 돌아온다. 미리보기 안의 레이어 순서, 배경 클릭, Escape, 포커스 복귀, 스크롤 보존을 먼저 정한다. 이후 즉시 전환, 페이드, 슬라이드와 동작 줄이기를 지원한다. CLI는 전환 종류, 시간과 오버레이 위치를 설정한다. 미리보기 안의 오버레이가 편집기 모달을 덮지 않게 한다.

**합격 조건** 스크롤 300px에서 두 패널을 순서대로 열고 Escape 한 번에 하나씩 닫는다. 닫힌 후 스크롤은 300px이고 키보드 포커스는 호출 버튼으로 돌아간다. 배경 레이어는 선택되지 않고 문서도 바뀌지 않는다. 동작 줄이기에서는 최종 상태로 즉시 이동한다.

패널을 닫을 때 아래 화면의 입력은 차단하며 잘못된 전환 시간과 위치는 저장하지 않는다.

### F26 검증

2026-12-28, 같은 환경에서 `node tests/delivery.mjs` 실행. 홈에서 300px 스크롤하고 [상세 정보와 의견](evidence/delivery/overlays.png)을 열었다. Tab은 맨 위 패널 안에서 이동하고 아래 두 화면은 비활성 상태였다. Esc를 누를 때마다 의견 보기, 작업 상세로 포커스가 돌아왔고 스크롤은 300px이었다. 배경 클릭으로 닫기, 동작 줄이기에서 애니메이션 없음, [390 × 760 창](evidence/delivery/mobile.png)에서 확인 버튼 중앙의 클릭 대상을 확인했다. 실제 터치 장치와 설치 앱은 확인하지 않았다.

## F27

### 개발자 검사와 구현 명세

코드 탭에서 원본 JSON을 유지하고 별도 검사 보기에서 부모 상대 좌표, 화면상 거리, 실제 글꼴과 색상, 연결된 토큰, 컴포넌트, 제약, 내보낼 자산을 확인한다. CLI는 선택 범위별 구조화된 명세를 출력한다. 계산한 픽셀값과 원래 설정한 채우기 속성을 모두 남긴다.

**합격 조건** 오토 레이아웃 예제의 초기 버튼은 부모 기준 x=32, y=303, 너비 356, 높이 54다. 너비를 바꾸면 수치는 달라져도 채우기 속성은 유지된다. 확대율을 바꿔도 명세의 문서 단위는 같다. 복사한 명세에서 로컬 절대 경로와 이미지 본문이 노출되지 않는다. 검사만으로 문서가 수정되지 않는다.

검사 탭에서 명세를 복사해 CLI와 비교한다. 복사가 실패해도 선택과 문서는 그대로 둔다.

### F27 검증

2026-12-28, 같은 환경에서 `node tests/delivery.mjs` 실행. [검사 탭](evidence/delivery/inspect.png)의 명세와 `node cli.ts inspect plan-action`을 리비전 제외 후 대조했다. X 32, Y 303, 356 × 54px이며 확대 후에도 같았다. 부모 너비를 420에서 480으로 바꾸자 너비가 416으로 늘었고 `widthMode`는 `fill`이었다. 코드 탭에서 원래 ID를 확인했다. 복사 함수에 전달한 JSON은 테스트용 클립보드로 대조했다. 운영체제 클립보드 권한은 확인하지 않았다. [계산 검사](../../tests/delivery.test.ts)는 토큰과 적용값, 간격 24px, 이미지 본문과 경로 제외를 확인한다. [ADR 0041](../adr/0041-inspection.md)

### F25, F26, F27 공통 검증

2026-12-28, macOS, Node 24.24.0, Chrome 159. `npm run build`, `npm test` 171개, `npm run test:ui`, `npm run test:proof` 통과. 임시 문서에 `node cli.ts apply examples/prototype.json`을 실행하고 `--flowStart`로 홈을 시작 화면으로 바꿨다. `node cli.ts links`는 `start: "feed"`와 `brokenStart: false`를 반환했다. `node cli.ts export 화면.svg --page journey` 출력에는 연결 동작이 없었다. [실행한 브라우저 검사](../../tests/delivery.mjs)

## F28

### 배율별 일괄 내보내기와 PDF

내보내기 창에서 PNG와 SVG를 고르면 선택 항목 이름과 크기를 표시한다. 여러 레이어는 개수와 합친 크기를 표시한다. 선택을 해제하면 현재 페이지의 보이는 항목을 대상으로 한다. JSON으로 바꾸면 전체 문서 이름과 페이지 수를 표시한다. 하단의 Figma로 내보내기는 범위 선택, 일괄 내보내기는 프레임 선택으로 구분한다. 취소하거나 다른 형식으로 돌아와도 문서와 선택을 유지한다.

선택한 프레임을 지정한 순서대로 SVG, PNG, 다중 페이지 PDF로 만든다. [출력 결정](../adr/0042-batch-export.md)에 따라 CLI와 UI가 출력 목록과 개별 성공 또는 실패 사유를 공유한다.

**합격 조건** 390×844 프레임의 2배 PNG는 780×1688이다. 다른 크기의 두 프레임을 역순으로 지정하면 PDF 페이지 순서와 크기도 뒤바뀐다. 중복 이름과 금지 문자를 처리하고 기존 파일을 확인 없이 덮어쓰지 않는다. 크기 한도 초과와 글꼴 누락을 구분한다. 일부 실패 시 생성된 결과 목록과 재시도 대상을 표시한다.

### 일괄 출력 시나리오

같은 이름의 모바일과 데스크톱 프레임을 체크하고 순서를 바꾼다. 접미사를 입력하고 PNG와 SVG의 1배, 2배를 선택한다. 묶음 안의 이름은 서로 달라야 하고 내보내기 전후 JSON은 같아야 한다. PDF는 성공한 프레임을 선택 순서대로 한 파일에 넣는다. 누락된 글꼴은 대체 동의 전까지 실패로 표시한다. 큰 프레임만 실패한 경우 성공한 항목은 유지하고 실패한 프레임을 다시 선택한다. CLI에서 같은 폴더로 재실행해도 이전 결과를 보존한다.

### 내보내기 대상 표시 검증

2026-12-28, macOS arm64, Node.js 24.24.0, Chrome 159, Electron 45.8.1. `npm run build`, `npm test` 186개, `npm run test:ui`, `npm run test:proof` 통과. `node tests/editor.mjs`에서 [선택 항목](evidence/batch/export-options.png)은 프레임 이름으로 PNG를 저장했다. 선택 해제 후 현재 페이지 표시와 SVG 파일명을 확인했다. 두 페이지 문서에서 [문서 전체](evidence/batch/export-document.png)로 저장한 일반 JSON과 Figma용 JSON은 CLI로 읽은 원본과 일치했다. 하단 두 버튼 중앙이 클릭 가능했고 [320 × 390 창](evidence/batch/export-narrow.png)에서 가로 넘침 없이 세로로 스크롤해 Figma 화면을 열었다.

`tests/selection.mjs`에서 레이어 두 개를 선택하면 PNG와 SVG가 200 × 80으로 저장됐다. `tests/themes.mjs`로 [출력 모드](evidence/batch/export-mode.png)와 출력 범위의 세로 위치가 같은 것을 확인했다. desktop에서 `node prepare.mjs`, `node_modules/.bin/electron-builder --mac dir --arm64 --publish never --config.directories.output="$out"`, `node test.mjs "$out/mac-arm64/Forma.app"`을 실행했다. out은 임시 빌드 폴더다. Figma 버튼으로 등록 화면을 열고 내보낸 JSON을 다시 검사했다. 실제 Figma 데스크톱에서 파일을 여는 과정은 확인하지 않았다.

### F28 검증 결과

2026-12-28, macOS, Node 24.24.0, Chrome 159. `npm run build`, `npm test` 173개, `npm run test:ui`, `npm run test:proof` 통과. 첫 단위 검사에서 자체 시안의 연결, 검사 탭 글자 높이와 공통 컨트롤 검사가 실패했다. 시안의 글자 영역을 15px에서 17px로 늘리고 체크박스와 간격을 공통 입력과 토큰으로 바꿨다.

- [브라우저와 CLI 검사](../../tests/batch.mjs)의 임시 문서에서 `node cli.ts export-batch ... --ids phone,wide,huge,missing --formats png,pdf --scales 2`를 실행했다. 390 × 844 화면의 PNG는 780 × 1688px이었다. 크기 한도와 글꼴 누락을 구분하고 두 ID를 재시도 목록에 반환했다.
- [설정](evidence/batch/choices.png)에서 같은 이름의 두 프레임 순서를 바꾼 뒤 1배, 2배 PNG와 SVG, PDF를 선택했다. ZIP에는 번호로 구분한 이미지 8개와 PDF 하나가 들어 있었다. [결과 목록](evidence/batch/results.png)을 스크롤하고 실패한 프레임만 선택했다. [390 × 760 창](evidence/batch/mobile.png)에서 시작 버튼 중심을 확인하고 글꼴 대체 후 220 × 240pt PDF를 받았다. 파일 형식에서 PDF를 바로 고르면 390 × 844pt 한 페이지가 나왔다. 문서 바이트는 그대로였다.
- `pdfinfo -f 1 -l 2`로 CLI는 390 × 844pt, 800 × 440pt 순서, [브라우저 출력](evidence/batch/screens.pdf)은 역순임을 확인했다. `pdftoppm -scale-to 400 -png`로 두 페이지를 렌더링해 한글 제목, 원형 마스크, 그림자를 확인했다. [파일 검사](../../tests/batch.test.ts)는 같은 이름의 기존 SVG 내용을 유지하고 새 파일에 번호를 붙였다.
- 설치본과 같은 설정으로 임시 번들 CLI를 빌드해 Chrome으로 로그인, 설정 화면의 PNG와 PDF를 출력했다. 실제 macOS 설치본, 다른 브라우저와 프린터는 확인하지 않았다.

### CLI에서 로컬 글꼴로 출력하기

**개선 목표** 같은 Mac에서 Forma에 등록한 글꼴로 시안을 확인한 뒤 CLI로 PNG와 PDF를 만들 때도 같은 글자 모양을 유지한다.

2026-12-31 macOS에서 솔뫼 김대건체 Medium과 Light를 설치하고 문서의 글꼴 이름에 맞춰 앱에도 등록했다. 편집기와 모바일 미리보기에서 대체 표시가 사라졌고, 앱에서 출력한 390 × 844 PNG에 두 서체가 보였다. 같은 문서에서 `forma export-batch fonts-registered --ids metrics,ready --formats svg --scales 1`을 실행하면 두 프레임 모두 두 글꼴을 누락으로 보고했다. 문서 리비전은 유지됐다. 이번 비교에서 CLI의 PNG와 PDF는 실행하지 않았다.

변경 전 [앱](../../src/BatchExport.tsx)은 [편집기 주소별 IndexedDB](../../src/localFonts.ts)에 등록한 이름을 확인하고 [PNG와 PDF 변환용 임시 SVG](../../src/files.ts)에 글꼴 데이터를 넣었다. [CLI](../../application/batchExport.ts)는 `hasFont: () => false`를 전달하고 출력 형식과 관계없이 같은 SVG를 만들었다. [공통 일괄 출력](../../src/batch.ts)은 변환 전에 누락을 검사한다. 이 차이는 [ADR 0037](../adr/0037-local-fonts.md)과 [ADR 0042](../adr/0042-batch-export.md)에 명시된 지원 범위다.

**검증 절차** 두 서체를 레이어 전체와 일부 문자에 각각 적용한 임시 문서를 별도 `FORMA_FILE`로 연다. 먼저 [CLI 검사](../../tests/batch.mjs)에서 PNG, PDF, SVG의 결과를 각각 기록한다. 사용자 문서와 글꼴 원본은 저장소에 추가하지 않는다.

- 사용자가 허용한 로컬 글꼴을 CLI에서 읽는 방식을 정한다. 글꼴 확인과 실제 변환에 같은 파일을 사용한다. PNG와 PDF의 한글 모양, 굵기, 줄바꿈과 중앙 정렬을 앱 출력과 비교한다.
- 글꼴 하나가 없을 때 해당 프레임만 실패하고 재시도 목록에 남는다. `--fallback true`를 명시했을 때만 누락된 글꼴을 대체하고 경고한다.
- SVG는 기존 대체 표시 안내를 유지한다. SVG, 문서와 이동용 파일에 사용자 글꼴 원본을 넣지 않는다. 실패해도 원본 문서와 이전 출력물을 보존한다.

[공유 등록](../adr/0050-font-registry.md) 후 기존 이름으로 등록한 솔뫼 김대건체 Medium, Light와 하늘내린 인제체, 갈무리9를 한 문서에 쓴다. CLI에서 목록, 사용처와 누락을 조회하고 앱과 CLI 양쪽에서 등록, 중복 거부, 해제와 재시작을 확인한다. 권한 거부나 이전 실패 시 원래 파일과 등록을 유지한다. .fig의 텍스트와 문자 범위, 플러그인에서 요청한 패밀리와 스타일을 원본 메타데이터와 대조한다.

첫 macOS 임시 패키지의 동봉 CLI는 등록한 글꼴을 조회했으나 PNG와 PDF에서 Chrome 실행 오류를 반환했다. runtime/node_modules가 앱에서 빠져 있었다. Playwright를 runtime/playwright-core에 포함하도록 패키지 구성을 바꿨다.

#### 2026-12-31 검증 결과

macOS arm64, Node.js 24.6.0, Chrome 159.0.8154.113, Electron 45.8.1. 사용자 문서와 분리한 임시 `FORMA_FILE`, `FORMA_HOME`을 사용했다. 변경 전에는 `node cli.ts export-batch before --ids test --formats png,pdf,svg`에서 세 형식 모두 솔뫼 두 굵기가 누락됐다.

- [실제 글꼴 검사](../../tests/font-export.mjs)는 `node tests/font-export.mjs "$medium" "$light" "$inje" "$galmuri"`로 실행했다. 순서대로 macOS에 설치된 솔뫼 김대건 Medium, Light, [인제군청](https://www.inje.go.kr/portal/inje-news/inje/inje-font)의 하늘내린 인제체 TTF, [갈무리](https://quiple.dev/font/galmuri) 2.40.3의 Galmuri9.ttf를 썼다. 인제체는 36,342,568바이트였다. 네 등록을 참조한 문서는 5KiB 미만이었다.
- CLI로 세 파일을 등록한 뒤 기존 브라우저 이름으로 Medium을 이전했다. 서버와 브라우저 페이지를 다시 열어 등록 4개, 누락 0개를 확인했다. [등록 검사](../../tests/font-registry.test.ts)에서 이름 충돌, 같은 바이트의 재등록, 손상 파일과 오래된 ID로 해제를 거부했다. [편집기 검사](../../tests/local-fonts.mjs)에서 파일명과 다른 메타데이터 이름을 선택하고 해제, 재등록했다.
- [PNG](evidence/batch/local-fonts.png)의 위 네 줄은 Medium, Light, 인제체, 갈무리9다. 마지막 두 줄은 문자 범위를 섞었다. 웹과 CLI의 390 × 540 PNG 바이트, [PDF](evidence/batch/local-fonts.pdf) 첫 페이지의 이미지 스트림이 각각 일치했다. pdftoppm으로 첫 페이지를 72dpi로 그린 결과도 일치했다. 중앙 정렬, 두 줄의 경계와 글자 모양을 편집 화면과 대조했다.
- Medium이 없을 때 해당 프레임만 세 형식에서 실패했다. 네 파일 해제 후 `--fallback true`로 [대체 출력](evidence/batch/local-fallback.png)을 받았다. 등록 상태의 SVG에는 대체한 네 이름만 경고했다. 문서 바이트가 유지됐고 JSON, 이동용 파일, .fig, SVG, PNG, PDF에서 원본 파일 머리의 192바이트와 그 Base64 문자열을 찾지 못했다.
- .fig를 파싱해 Solmoe KimDaeGeon Medium, Light, Skyblessing Inje Font TTF Regular, Galmuri9 Regular와 범위 세 곳을 확인했다. 다시 읽은 레이어의 등록 이름도 일치했다. 플러그인 JSON의 모의 호스트에서 같은 네 서체를 요청했다. `node tests/figma.mjs desktop/runtime/dist/figma`도 통과했다.
- `desktop`에서 `node prepare.mjs`, `node_modules/.bin/electron-builder --mac dir --arm64 --publish never --config.directories.output="$out"`으로 임시 폴더에 앱을 만들었다. [CLI 권한](evidence/batch/font-access.png)을 스크롤, 스페이스 키, 클릭으로 바꾸고 글꼴 네 파일을 한 번에 등록했다. [앱 재시작](evidence/batch/font-restart.png) 전후에 불러온 서체 4개, 동봉 CLI의 `font-list` 4개, `font-check` 누락 0개를 확인했다.
- 재시작 후 앱에서 PNG를 저장하고 동봉 CLI로 `forma export-batch "$outDir" --ids card --formats png,pdf`를 실행했다. PNG와 PDF 한 페이지가 생성됐다. 웹, macOS 앱, CLI의 PNG는 바이트가 같았다. 동봉 Inter WOFF2를 `font-add`, `font-remove`로 등록하고 해제한 뒤에도 문서 파일이 같았다.
- `npm run build`, `npm test` 220개, `npm run test:ui`, `npm run test:proof` 통과. UI 검사 중 Figma 서체 안내와 다중 파일 선택을 추가했다. Figma 변환 결과는 별도 실파일 검사에서, 다중 선택은 macOS 앱에서 확인했다.

실제 Figma 데스크톱에서 네 서체의 표시와 편집 후 재배치는 미검증이다. 다음에는 같은 글꼴을 사용할 수 있는 Figma에서 검사 문서의 .fig를 열고 문구와 문자 범위를 대조한다. 사용자 프로젝트, 사용자 앱 설치본, 개인 등록소는 변경하지 않았다.

## F38

### Forma JSON 가져오기용 Figma 플러그인

내보내기에서 Figma를 선택하면 선택 항목, 현재 페이지, 전체 문서의 대상을 표시한다. 등록 안내는 아래로 펼치고 Esc로 접는다. 다른 형식 선택으로 돌아가도 문서와 선택을 유지한다.

앱에서 설치 도움말을 열면 경로 복사, Figma 메뉴 선택, 경로 붙여넣기만 표시한다. ZIP 안내는 웹에서만 보인다.

0.6.1에서 키보드로 도움말을 열면 작은 물음표 밖에 큰 원과 배경이 겹쳤다. 마우스를 올리거나 키보드로 초점을 옮겨도 아이콘 안에서만 색이 바뀌어야 한다.

0.6.0에서는 물음표를 누르면 설명이 한 줄을 차지해 아래 항목이 밀렸다. 클릭이나 Enter로 도움말을 띄워도 창 크기, 스크롤 위치와 버튼 좌표가 같아야 한다. 바깥을 누르거나 Esc로 도움말을 닫아도 선택과 미저장 설정은 유지한다.

기존 앱은 플러그인 파일과 등록 경로가 없어 저장소에서 직접 빌드해야 했다. 앱만 설치한 사용자가 내보내기에서 Figma를 누르고 등록할 manifest.json의 경로를 복사한다. Figma 데스크톱에서 처음 한 번 등록하고 Forma에서 범위를 정해 JSON으로 저장한다. 플러그인에서 페이지별로 가져올 항목을 고른다. 웹에서는 같은 파일 세 개를 ZIP으로 받는다. 경로 복사를 거부하면 직접 선택할 수 있고 범위에 항목이 없으면 저장을 막는다. 저장을 취소하거나 다른 형식으로 돌아가도 문서와 선택은 유지한다.

Figma에서 플러그인을 열고 Forma에서 내보낸 JSON 파일을 고른다. 페이지별 목록에서 프레임을 선택하면 현재 Figma 페이지에 새 프레임으로 추가한다. 변환 전에 누락된 글꼴과 지원하지 않는 속성을 레이어별로 표시한다.

먼저 프레임, 텍스트, 도형, 벡터, 이미지와 가로, 세로 오토 레이아웃을 지원한다. 이후 컴포넌트와 인스턴스, 토큰과 변수, 공유 스타일의 연결을 보존한다.

**합격 조건** 두 페이지에서 버튼이 있는 프레임 하나만 가져온다. 원본과 레이어 이름, 계층, 순서, 크기와 간격을 대조한다. Figma에서 버튼 문구를 늘리면 내용에 맞춘 버튼 너비가 바뀌고 안쪽 여백은 유지된다. 후속 단계에서는 원본 컴포넌트와 색상 변수를 수정해 인스턴스에 반영되는지 확인한다.

잘못된 JSON과 지원하지 않는 문서 버전은 변경 전에 거부한다. 취소하거나 변환에 실패하면 이번에 만든 항목만 제거하고 기존 레이어와 선택을 유지한다. 원본 파일은 수정하지 않는다.

### F38 설치 앱 검사

2026-12-28, Apple Silicon, Node.js 24.24.0. `npm run desktop`, `npm run test:desktop`으로 [0.6.2 설치 안내](evidence/desktop/figma-icon.png)의 세 항목을 대조하고 ZIP과 압축 문구가 없는지 확인했다. `npm test` 186개, `npm run test:ui`, `npm run test:proof` 통과. DMG를 읽기 전용으로 열어 서명과 앱 파일을 대조하고 desktop에서 `node test.mjs "$mount/Forma.app"`을 실행했다. 실제 Figma 등록은 이번 검사에 포함하지 않았다.

2026-12-28, Chrome 159. `node tests/editor.mjs`에서 [물음표](evidence/figma/icon-only.png)에 마우스를 올린 뒤 포인터를 치우고 Enter를 누른 두 상태를 비교했다. 버튼 배경은 투명하고 윤곽선은 없었다. 아이콘 원의 채우기는 강조색과 일치했다.

2026-12-28, Chrome 159, 360 × 350. `node tests/editor.mjs`에서 수정 전 도움말을 열면 스크롤 높이가 375px에서 476px로 늘었다. [수정 후](evidence/figma/floating-small.png) 375px를 유지했고 창과 모든 버튼의 좌표, 크기가 같았다. 도움말 중앙의 클릭 대상과 화면 경계를 확인했다. Esc와 제목 클릭으로 도움말만 닫혔다. `npm run desktop`, `npm run test:desktop`으로 [0.6.1 앱](evidence/desktop/figma-floating.png)에서도 JSON 저장 버튼의 좌표를 비교했다. `npm test` 186개, `npm run test:ui`, `npm run test:proof` 통과. 마지막 위치 조정 뒤 `node tests/editor.mjs`, `node tests/forma.mjs`와 DMG에서 `node test.mjs "$mount/Forma.app"`을 다시 실행해 통과했다.

2026-12-28, Apple Silicon, Node.js 24.24.0, Chrome 159. `npm run desktop`, `npm test` 186개, `npm run test:ui`, `npm run test:proof`, `npm run test:desktop` 통과. 0.6.0 DMG를 저장소 밖에 읽기 전용으로 열고 desktop에서 `node test.mjs "$mount/Forma.app"`으로 다시 확인했다. [내보내기](evidence/figma/options.png)에서 [Figma](evidence/figma/export.png)를 선택했다. 복사와 Finder에 넘긴 경로가 앱 안의 manifest.json과 같았다. 클립보드, Finder 호출은 테스트로 대체했다. 복사 실패 시 직접 선택할 경로가 표시됐다. 실제 다운로드와 CLI 조회 결과가 일치했다.

`node tests/figma.mjs desktop/dist/mac-arm64/Forma.app/Contents/Resources/runtime/dist/figma "$profile/export.figma.json"`에서 동봉한 플러그인이 저장한 문서의 desktop 프레임을 찾았다. Figma API는 테스트 대역이다. [웹 검사](../../tests/editor.mjs)에서 ZIP의 세 파일을 빌드 결과와 대조하고 [360 × 350 화면](evidence/figma/small.png)에서 Enter로 도움말을 열고 스크롤했다. 다음 검사는 실제 Figma 데스크톱에서 매니페스트를 등록하고 프레임을 가져오는 일이다.

### 2026-12-28 내보내기와 등록 안내

macOS arm64, Node.js 24.24.0, Chrome 159, Electron 45.8.1. `npm run build`, `npm test` 186개, `npm run test:proof`, `npm run desktop`, `npm run test:desktop` 통과. [내보내기](evidence/figma/to-figma.png)에서 전체 문서 표시와 다른 형식으로 돌아가기를 확인했다. `node tests/editor.mjs`로 360 × 350 창에서 등록 안내를 펼쳐 ZIP 버튼까지 스크롤하고 버튼 중앙을 확인했다. Esc로 안내만 접혔다. ZIP의 세 파일이 빌드 결과와 같았다.

임시 프로필의 설치 앱에서 [등록 안내](evidence/figma/registration.png)에 ZIP 문구가 없고 경로 복사와 Finder에 같은 매니페스트가 전달됐다. 클립보드와 Finder 호출은 테스트 대역으로 확인했다. 저장한 JSON은 CLI 조회 결과와 같았다. `node tests/figma.mjs desktop/dist/mac-arm64/Forma.app/Contents/Resources/runtime/dist/figma "$profile/export.figma.json"`에서 profile은 앱 검사가 출력한 임시 경로다. 동봉 플러그인이 desktop 프레임을 찾았고 가상 Figma API로 왕복 검사와 간격 변경 감지를 통과했다. 실제 Figma 데스크톱에서 플러그인을 등록하고 같은 파일을 여는 검사가 남았다.

## F39

### Figma 선택 프레임을 Forma JSON으로 내보내기

문서 메뉴에서 문서 작업, 가져오기 및 백업, 다른 문서 열기, 환경 설정 순으로 이동한다. 프로젝트 이름과 ID는 두 줄로 보인다. Figma에서 가져오기를 누르면 등록 방법과 JSON 파일 선택이 보인다. 잘못된 파일을 고르거나 취소하면 현재 문서와 선택을 유지한다. 검사를 통과하면 현재 페이지, 새 페이지, 새 문서 중에서 고른다. 기존 JSON 가져오기의 복구 절차는 유지한다.

Figma에서 프레임을 하나 이상 선택하고 [F38 플러그인](#f38)에서 **Forma JSON으로 내보내기**를 누른다. 저장 전에 누락되거나 대체될 속성을 레이어별로 확인한다. 선택한 프레임과 편집에 필요한 이미지, 컴포넌트, 변수, 스타일 정의를 파일에 담는다.

**합격 조건** 프레임 세 개 중 두 개를 내보내 Forma에서 연다. 선택한 두 화면의 계층, 순서, 도형, 벡터와 이미지를 원본과 대조한다. 버튼 문구를 바꾸면 오토 레이아웃이 유지되고 색상 토큰을 바꾸면 연결된 인스턴스에 반영된다.

지원하는 선택 항목이 없으면 선택 방법을 안내한다. 취소하거나 문서 검증에 실패하면 파일을 저장하지 않고 Figma 원본과 선택을 유지한다.

### 2026-12-28 문서 메뉴에서 가져오기

macOS arm64, Chrome 159, Electron 45.8.1. `npm run test:ui` 통과. `npm run test:proof`로 창 너비 320~1440px에서 [문서 메뉴](evidence/figma/document-menu.png)의 버튼 중앙과 방향키, Tab, Esc 이동을 검사했다. `tests/projects.mjs`에서 ID 앞 8자리와 저장 중 가져오기 차단을 확인했다.

`node tests/editor.mjs`로 [Figma에서 가져오기](evidence/figma/from-figma.png)를 열었다. 잘린 JSON은 오류가 표시됐고 닫은 뒤 원본이 같았다. 유효한 예시의 검사 결과에는 복구 버튼이 없었다. 새 파일로 열면 사본으로 이동하고 CLI로 읽은 원본은 그대로였다. `npm run test:desktop`에서 앱이 저장한 JSON을 다시 선택해 검사 통과 후 닫았다. 다음 검사는 실제 Figma에서 프레임 두 개를 내보내 Forma에서 이미지, 벡터와 색상 연결을 대조하는 것이다.

### F38, F39 부분 교환

프로젝트에서 Figma JSON을 고르고 이름, 프로젝트, 가져올 항목을 지정하면 새 문서를 목록에서 다시 열 수 있다. 편집기에서는 현재 페이지, 새 페이지, 새 문서 중에서 고른다. 같은 파일을 두 번 넣어도 기존 레이어와 스타일은 바뀌지 않는다. 페이지 추가와 현재 페이지 삽입은 한 번에 실행 취소한다. 선택 항목, 현재 페이지, 전체 문서를 각각 저장해 범위 밖의 디자인이 섞이지 않는지 확인한다. 잘못된 파일, 빈 선택, 취소 시 기존 문서와 선택을 유지한다.

2026-12-29, macOS arm64, Node.js 24.24.0, Chrome 159, Electron 45.8.1. `npm run build`, `npm test` 198개, `npm run test:ui`, `npm run test:proof` 통과. `node tests/editor.mjs`에서 [세 범위](evidence/exchange/figma-export.png)의 저장 파일을 읽고 현재 페이지, 새 페이지 추가 후 실행 취소한 문서를 원본과 대조했다. [변환 검사](../../tests/figma.test.ts)에서 하위 텍스트, 마스크, 스타일 별칭, 내부 연결, 중복 추가를 확인했다. `npm run desktop`, `npm run test:desktop`에서 등록 안내를 펼치면 저장 버튼 폭이 432px에서 417px로 줄었던 현상을 재현했다. 스크롤 공간을 미리 확보한 뒤 펼치기 전후 폭이 같았다. `node tests/figma.mjs desktop/dist/mac-arm64/Forma.app/Contents/Resources/runtime/dist/figma`로 동봉한 플러그인의 모의 호스트 왕복을 확인했다. 실제 Figma에서의 편집과 변환 결과는 미검증이다. 다음에는 편집 가능한 Figma 파일에 동봉한 플러그인을 등록해 하위 레이어 왕복을 확인한다.

## F40

### Figma와 Forma 간 왕복 변환 손실 검사

[F38](#f38)과 [F39](#f39)로 Forma에서 Figma를 거쳐 돌아온 결과와 Figma에서 Forma를 거쳐 돌아온 결과를 각각 출발점의 원본과 비교한다. 검사 결과에는 변환 방향, 레이어 경로, 속성, 원래 값과 변환 후 값을 표시한다. 누락, 대체, 값 변경을 구분한다.

**합격 조건** 두 경로에서 지원 속성이 그대로인 예제는 차이가 0건이다. 검사 사본에서 아이콘 하나를 삭제하고 버튼 간격을 8px에서 12px로 바꾸고 색상은 유지한 채 변수 연결만 끊는다. 세 차이를 각각 표시하고 원본과 사본은 수정하지 않는다.

변환에 실패하거나 대응하는 레이어를 식별할 수 없으면 해당 범위와 이유를 표시한다. 검사하지 못한 항목은 일치 건수에 포함하지 않는다.

### F38, F39, F40 공통 검증 절차

두 페이지의 동명 프레임 중 하나를 고른다. 가져오기 중 이미지 생성에 실패하면 기존 선택과 레이어만 남아야 한다. 선택한 두 프레임을 내보내고 사본의 색상 토큰을 바꿔 연결된 버튼을 확인한다. 플러그인을 연 채 원본을 기록하고 왕복한 사본을 선택해 검사한다. 같은 ID가 둘이면 경로를 추측하지 않고 검사 불가로 표시한다.

### 2026-12-28 F38, F39, F40 로컬 검증

macOS, Node.js 24.24.0, Chrome 159.0.8154.113에서 `npm run build`, `npm test` 183개를 통과했다. [변환 테스트](../../tests/figma.test.ts)는 Figma API를 모의 구현했다. 두 페이지 중 한 화면 선택, 글꼴 대체, 생성 실패 시 기존 선택 복원, 취소, 세 화면 중 두 화면 내보내기, 이미지와 경로, 공유 스타일, 원본과 인스턴스의 서로 다른 문구, 토큰 색상 변경을 확인했다. 양방향 비교에서 원본과 같은 트리는 0건, 아이콘 삭제, 간격 8에서 12로 변경, 색상 연결 해제는 3건이었다. 중복 ID는 검사 불가로 표시했다.

`node tests/figma.mjs`로 빌드된 실행부와 UI를 Chrome의 모의 호스트에서 열었다. 지원하지 않는 버전 거부, 프레임 선택, 저장 취소, 클릭과 Enter로 다운로드, 재검증을 확인했다. 두 방향 모두 같은 사본은 0건, 간격을 바꾼 사본은 1건이었다. [Forma에서 시작](evidence/figma/figma.png), [Figma에서 시작](evidence/figma/reverse.png)

`npm run test:ui`는 boolean까지 통과한 뒤 4432 포트 충돌로 중단됐다. 포트가 비었을 때 `node tests/inline-text.mjs && node tests/local-fonts.mjs && node tests/delivery.mjs && node tests/batch.mjs && node tests/audit.mjs`를 실행해 나머지 5개가 통과했다.

실제 Figma 파일은 보기 전용이라 개발 메뉴가 비활성화됐다. 팀 프로젝트에 테스트 파일을 만들지 않았다. 개발 플러그인 등록, 실제 글꼴과 버튼 너비, 이미지와 벡터의 시각적 일치, 컴포넌트와 변수 편집 전파, 양방향 실파일 비교는 미검증이다. 다음에는 편집 가능한 테스트 파일에 개발 매니페스트를 등록하고 [예제](../../examples/figma.json)의 Save를 Save changes로 바꿔 버튼 너비와 좌우 여백 12px를 확인한다.

## F41

Figma 기본 가져오기에 Forma의 `.figma.json`을 넣으면 형식을 인식하지 못한다. [내보내기 창](../../projects/forma.json)의 상단에서 파일을 여는 방법에 따라 형식을 고른다.

- 처음에는 **Figma 파일 (.fig)**을 선택한다. 저장한 파일을 Figma 파일 목록에 끌어 놓으면 플러그인 없이 열려야 한다. 프레임 계층, 편집 가능한 문구, 이미지와 배치를 원본과 대조한다.
- **플러그인용 JSON**으로 바꾸면 [F38](#f38)의 플러그인 등록 안내와 JSON 저장 버튼을 표시한다. 두 형식을 오가도 선택 항목, 현재 페이지, 전체 문서 중 고른 범위를 유지한다.
- 변환에 실패하면 파일을 만들지 않는다. 원본과 선택 범위를 유지하고 오류를 보여 준다. JSON 저장은 사용자가 직접 선택한다.

### 시안 확인

2026-12-29, macOS, Node.js 24.24.0. Forma CLI에서 `FORMA_PROJECT=forma`로 도구와 메뉴 페이지를 열고 `plan`, `apply`로 두 상태를 저장했다. `node cli.ts validate projects/forma.json`에서 valid가 true였다. `node cli.ts export`로 figma-export와 figma-export-json을 각각 SVG로 저장해 [두 시안](evidence/exchange/figma-formats.png)의 안내 문구, 저장 버튼, 등록 영역을 확인했다.

시안 단계에서는 파일 변환과 실제 편집을 검사하지 않았다.

### Figma 로컬 사본 가져오기

Figma에서 로컬 사본으로 저장한 .fig를 프로젝트 홈이나 편집기의 Figma에서 가져오기에 놓는다. 페이지와 항목을 확인하고 고른 항목만 새 문서나 페이지로 옮긴다. 손상된 파일은 변환을 중단하고 현재 문서와 원본 파일을 유지한다. 기존 플러그인 JSON도 같은 창에서 연다.

2026-12-29, macOS, Node.js 24.24.0. Forma CLI에서 프로젝트 페이지의 [두 형식](evidence/exchange/import-formats.png)과 [파일 선택 후 화면](evidence/exchange/import-pick.png)을 갱신했다. `FORMA_PROJECT=forma node cli.ts validate projects/forma.json`을 통과했다. 각 프레임을 SVG로 내보내고 PNG로 렌더링해 파일명, 항목 수, 저장 위치와 버튼을 대조했다. 여기까지는 시안 검사다.

### F41 반복 이미지가 많은 로컬 사본

5페이지, 76,390,289바이트인 .fig를 가져온다. 수정 전에는 이미지 48개를 872개 레이어에 넣은 뒤 전체 문서를 직렬화하다가 `RangeError: Invalid string length`로 멈췄다. 항목을 선택할 수도 없었다.

전체를 새 문서로 가져와 5페이지와 이미지 레이어 872개를 확인한다. 원본 이미지 48개는 바이트를 바꾸지 않고 한 번씩 저장한다. 작업창에서 위치를 바꾸고 저장한 뒤 다시 열어 원본과 위치를 대조한다. 일부만 가져올 때 선택하지 않은 이미지는 제외한다. 연결이 끊겼거나 외부 URL인 사본은 거부하고 현재 문서와 원본을 유지한다.

2027-01-01, macOS, Node.js 24.6.0, Chrome 159. [이미지 공유 결정](../adr/0006-format.md#문서-안에서-이미지-공유), [변환 검사](../../tests/figFile.test.ts), [화면 검사](../../tests/image.mjs)

1. 임시 `FORMA_FILE`로 서버를 띄우고 프로젝트 홈에서 **Figma에서 가져오기**를 눌렀다. 파일 선택 후 3.86초에 36개 항목이 표시됐다. **새 문서 만들기**로 저장한 파일은 87,140,476바이트, 5페이지, 레이어 5,427개였다. 이미지 레이어 872개가 가리키는 원본 48개의 SHA-256이 .fig 안의 이미지와 모두 일치했다.
2. 다섯 페이지를 차례로 열었다. 네 번째 페이지의 이미지 470곳이 SVG 정의 32개를 사용했다. 다섯 페이지 모두 누락된 참조가 없었다. 마지막 페이지에서 오른쪽 방향키로 이동하고 실행 취소했다. 저장 두 건은 HTTP 200이었다. 다시 열어 이동 전 위치와 이미지 48개가 같은지 대조했다. `node cli.ts validate`에서 valid가 true였고 이동용 파일로 왕복해도 레이어와 이미지 수가 같았다.
3. `npm run build`, `npm test` 239개, `npm run test:ui`, `npm run test:proof`가 통과했다. 전체 화면과 배치 검사는 개발 중 실행했다. 마지막으로 사용하지 않는 이미지의 저장을 막은 뒤 빌드, 단위 검사, 실제 파일 가져오기와 `node tests/figma-workspace.mjs`, `node tests/image.mjs`를 다시 실행했다. 가상 이미지의 [서로 다른 자르기](evidence/exchange/shared-images.png)를 확인하고 CLI와 브라우저의 SVG, 채움, 맞춤, 확대 결과의 픽셀을 비교했다.

사용자 파일과 화면은 저장소에 넣지 않았다. 설치 앱과 실제 Figma 플러그인 실행, 원본과 모든 레이어의 시각적 일치는 확인하지 않았다.

### 2026-12-29 양방향 검사

macOS arm64, Node.js 24.24.0, Chrome 159, Electron 45.8.1, Figma 데스크톱, Forma 0.10.0. [결정과 제약](../adr/0044-figma.md), [변환 검사](../../tests/figFile.test.ts), [사용법](../usage.md#figma-파일-교환)

1. [예제](../../examples/figma.json)의 상세 페이지를 writeFig로 저장했다. Figma 초안의 더 보기, 가져오기, 컴퓨터에서 가져오기로 열었다. 상세 320 × 200, 버튼 86 × 44, 색상 #275BCE와 별도 아이콘, 문구를 확인했다. 텍스트 레이어의 Save를 Done으로 바꾸고 파일 메뉴에서 로컬 복사본 저장을 눌렀다.
2. `FORMA_FIG_TEST=/private/tmp/Forma-F41-return.fig node tests/editor.mjs`에서 35,702바이트 복사본을 [가져오기](evidence/exchange/direct-in.png)로 열고 [현재 페이지에 추가](evidence/exchange/direct-return.png)했다. CLI에서 Done을 확인하고 한 번에 실행 취소해 원본과 대조했다. 손상된 .fig와 JSON은 오류를 표시했다. 기존 플러그인용 JSON의 세 범위와 ZIP도 검사했다.
3. `node tests/figma-workspace.mjs`에서 프로젝트 홈에 두 페이지의 .fig를 놓고 [세 항목 중 두 개](evidence/exchange/direct-pick.png)만 새 문서로 만들었다. 이후 편집기에서 JSON 가져오기를 취소해 저장 파일이 그대로인 것을 확인했다.
4. `npm run desktop`, `npm run test:desktop`에서 임시 프로필의 [내보내기](evidence/exchange/direct-out.png)를 통해 예제 Studio를 저장했다. 첫 검사에서 Figma가 Arial ExtraBold를 찾지 못했다. 일반과 굵게만 있는 기본 글꼴의 굵기를 보정한 뒤 최종 앱에서 다시 저장했다. Figma 초안에서 1,563,822바이트 파일을 열자 누락 경고가 사라졌다. Figma에서 1,641,373바이트로 저장한 사본을 readFig로 읽었다. 프레임 1280 × 874, 레이어 32개의 이름, 유형, 문구가 같고 Knot 3D 이미지가 예제 PNG와 바이트 단위로 일치했다.
5. `npm run build`, `npm test` 202개, `npm run test:ui`, `npm run test:proof`가 통과했다. 전체 UI와 배치 검사는 글꼴 보정 전 실행했다. 보정 뒤 단위 검사, 프로젝트 가져오기, 실제 복사본 편집기 검사와 설치 앱 검사를 다시 실행했다. 디자인 원본 사본은 로컬 왕복에서 12페이지와 레이어 3,029개를 읽었다.

테스트용 초안과 로컬 복사본에는 예제만 사용했다. 실제 사용자 디자인 시스템, 모든 글꼴, 복잡한 효과와 컴포넌트 연결의 시각적 일치, F38 플러그인의 실제 Figma 등록은 이번 검사에 포함하지 않았다.

### F41 로컬 글꼴이 없는 Figma에서 한글 확인

52페이지의 .fig를 열었을 때 개요 프레임은 흰색이고 Figma는 텍스트 14개의 Pretendard가 없다고 표시했다. Forma에 등록한 Pretendard는 한글을 표시할 수 있는 대체 글꼴로 내보낸다. 가상 한글 문서를 Figma에서 열어 글자가 보이는지 확인한다. 원본의 글꼴과 기존 플러그인용 JSON은 바꾸지 않는다.

2026-12-29, macOS arm64, Figma 데스크톱. 가상 문서에 한글과 영문을 400, 500, 600, 700, 900으로 넣어 가져왔다. Noto Sans KR SemiBold 한 항목에서 누락 경고가 남았다. 600을 Bold로 바꾼 뒤 다섯 줄 모두 경고 없이 표시됐다. 검증용 초안 두 개를 휴지통으로 옮겼다. [자동 검사](../../tests/figFile.test.ts)에서 글꼴 이름과 스타일, 문구, 원본 보존을 확인했다. 52페이지 파일은 로컬에서 변환 전후 48,683개 레이어의 유형, 부모 관계, 좌표, 크기, 문구를 비교했다. 사용자 파일 수정본은 업로드하지 않았다. 전체 화면의 줄바꿈과 시각적 일치는 미검증이다.

### F41 대체 글꼴의 폭과 줄 수

피그마에서 52페이지를 모두 연 뒤 로컬 복사본의 텍스트 기준선을 Forma 줄 배치와 대조한다. 글꼴 경고가 없어도 7,840개가 더 많은 줄로 표시됐다. 예를 들어 33px 상자의 18px 버튼 문구가 두 줄이 됐다. 내보내기에서 대체 글꼴의 폭을 반영한다. 기존 문구, 상자, 부모 관계와 원본은 유지하고 한 줄 버튼이 나뉘지 않는지 확인한다.

2026-12-29, macOS arm64, Figma 데스크톱, Node.js 24.24.0. 이후 사용자 요청에 따라 52페이지 수정본을 별도 초안으로 가져왔다. 개요의 제목과 본문은 보였지만 Figma의 로컬 복사본에서 확인한 줄 수가 달랐다. [글자 폭 보정](../../src/figText.ts) 전 7,840개, 첫 보정 후 긴 URL 1개, 최종 보정 후 0개로 줄었다.

- 각 페이지를 연 뒤 로컬 복사본 저장을 실행했다. @open-pencil/fig의 parseFigBuffer로 GUID별 문구와 derivedTextData.baselines 개수를 [Forma 줄 배치](../../src/text.ts)와 비교했다. 최종본은 48,683개 레이어의 유형, 이름, 부모, 좌표, 크기와 텍스트 16,546개의 내용, 줄 수가 일치했다. 폰트 대체로 글자 모양, 자간과 크기는 원본과 다르다. 모든 화면의 픽셀 일치나 편집 후 재배치는 검사하지 않았다.
- [버튼과 URL 회귀 검사](../../tests/figFile.test.ts)를 추가했다. 사용자 파일과 화면 캡처는 저장소에 넣지 않았다. 검증 초안 3개를 휴지통으로 보내고 원본이 남아 있는지 확인했다.
- 0.10.1 최종본에서 `npm run build`, `npm test` 204개, `npm run test:ui`, `npm run test:proof`, `npm run desktop`, `npm run test:desktop`을 통과했다.

### 텍스트 선 교환

F28, F38, F39, F40, F41. [텍스트 바깥선](graphics.md#텍스트-바깥선과-선-불투명도)이 있는 문구를 플러그인용 JSON과 .fig로 각각 왕복한다. 편집 가능한 문구, 선의 위치, 두께, 색상과 불투명도를 대조한다. 선 불투명도만 바꾸면 비교 결과에 그 차이가 표시되어야 한다. 변환은 사본에서 진행하고 실패해도 원본을 유지한다.

#### 2026-12-31 선 교환 결과

[출력 검사](graphics.md#2026-12-31-텍스트-외곽선-검증)에서 편집기 다운로드와 `node cli.ts export-batch`의 PNG, SVG가 형식별로 바이트까지 일치했다. SVG는 [0050](../adr/0050-font-registry.md)에 따라 등록 글꼴을 넣지 않는다.

`npm test`의 [바이너리 왕복](../../tests/figFile.test.ts)에서 `승리`는 편집 가능한 텍스트였고 흰색 바깥선 3px와 불투명도 0, 0.5, 0.7, 0.8, 1이 오차 0.000001 이내로 돌아왔다. [플러그인 모의 검사](../../tests/figma.test.ts)에서 검은 바깥선 1px, 선 80%, 레이어 70%의 왕복 차이는 없었다. 선을 50%로 바꾸자 `strokeOpacity`만 차이로 표시됐다. 실제 Figma는 미검증이다. 다음 검사는 Figma에서 같은 문구의 선 불투명도를 바꾸고 두 형식의 사본을 다시 여는 것이다.

### 텍스트 선 연결 왕복

F38, F39, F40, F41. [텍스트 선 연결](graphics.md#텍스트-선-연결)을 세 가지로 바꿔 .fig와 플러그인용 JSON으로 주고받는다. 편집 가능한 텍스트의 선 위치, 두께와 불투명도를 유지하고 연결만 바꾸면 해당 차이만 보고한다. 실패하면 원본을 유지한다.

2026-12-31 macOS arm64, Node.js 24.6.0. [바이너리 검사](../../tests/figFile.test.ts)에서 .fig의 TEXT 노드에 MITER, ROUND, BEVEL이 기록되고 다시 열어도 위치, 두께와 불투명도가 유지됐다. [플러그인 모의 검사](../../tests/figma.test.ts)에서는 round를 miter로 바꾸자 `strokeJoin`만 차이로 표시됐다.

임시 프레임에 바깥선을 넣은 가상 텍스트 201개를 만들었다. 각 레이어에 `strokeJoin: "miter"`를 지정한 `set` 작업을 `node cli.ts plan`으로 확인했다. 원본 파일은 그대로였고 변경 대상은 201개였다. 해당 리비전과 계획 ID로 `apply`한 뒤 선 연결 외의 속성이 그대로인지 대조했다. SVG에서 `stroke-linejoin="miter"` 201개, `writeFig` 결과에서 MITER와 OUTSIDE인 TEXT 201개, `readFig` 결과에서 miter인 텍스트 201개를 확인했다.

실제 Figma 앱의 화면은 확인하지 않았다. 다음 검사는 동일한 세 문구를 Figma에서 열어 모서리 모양을 비교하는 것이다.

### F41 WebP와 등록 서체 내보내기

수정 전에는 Figma에서 .fig를 가져오면 WebP를 가리키는 레이어가 비고 이미지 음영이 빠졌다. 글꼴 내부 패밀리에만 TTF가 붙으면 설치된 같은 이름의 서체를 찾지 못했다.

같은 반투명 WebP를 원색과 음영으로 반복 배치하고 등록 서체와 다른 스타일을 섞어 .fig로 저장한다. 같은 결과는 PNG 한 장만 저장하고 모든 참조가 실제 파일과 일치해야 한다. 음영은 RGB에만 반영한다. 등록명과 내부 패밀리가 파일 형식 접미사만 다르면 등록명을 쓰고 다른 이름과 스타일은 보존한다. 변환할 수 없는 이미지는 저장을 중단하고 원본, 글꼴 등록과 기존 파일을 유지한다.

2026-12-31, macOS arm64, Node.js 24.6.0, Chrome 159, Electron 45.8.1. `npm run build`, `node --test --test-concurrency=1 tests/*.test.ts` 235개 통과. [글꼴 검사](../../tests/figFile.test.ts)에서 수정 전 Sample TTF가 남는 실패를 확인했다. 수정 후 Sample Regular와 Other OTF Bold를 기록하고 다시 읽었다. 손상된 WebP는 원본 변경 없이 거부했다.

[편집기 검사](../../tests/image.mjs)에서 전체 문서를 선택해 가상 WebP 3개를 .fig로 저장하고 다시 열었다. PNG는 원색과 음영 2개였다. 반투명 픽셀 RGBA가 13, 71, 209, 129에서 134, 36, 105, 129로 바뀌고 투명 픽셀의 알파는 0이었다. 배포용 앱에서도 임시 프로필로 같은 절차와 원본 보존을 확인했다.

2026-12-31, 별도 검증 세션에서 같은 출력 파일을 Figma 데스크톱의 새 초안으로 가져와 화면을 확인하고 로컬 사본을 저장했다. 원본 출력과 검증에 쓴 파일의 SHA256이 일치했다. 보고된 결과는 다음과 같다.

- 2페이지, 레이어 3,020개, 텍스트 1,139개가 유지됐다. 이미지 105종과 참조 870개가 출력 해시와 일치했다. 끊어진 참조가 849개에서 0개로 줄었다.
- 서체 정보 누락이 34건에서 0건으로 줄었다. 34건 모두 설치된 OTF와 fontDigest가 일치하고 글리프가 생성됐다. 이미지와 글꼴 경고가 사라졌다.

같은 환경에서 `npm run test:ui` 32개 스크립트와 `npm run test:proof` 7개 스크립트를 차례로 실행해 모두 통과했다.

### F41 가져온 화면과 원본 대조

로컬 .fig를 프로젝트 홈에서 새 문서로 열고 기존 작업과 별도로 저장한다. 수정 전 5페이지 사본에서 이미지 영역 815개가 중앙 채우기로 대체됐고 프레임 배경 126개가 단색으로 바뀌었다. 마스크 115개, 이미지 윤곽 472개, 이미지 불투명도 127개, 그림자 234개 레이어, 글꼴 680개, 구간 서식과 자동 배치, 인스턴스 연결도 대조한다.

버튼의 장식 한 개만 보여야 하고 참가자의 얼굴 바깥 그림이 노출되면 안 된다. 표시한 문구와 원본 문구가 같아야 하며 글자를 바꾸면 변경한 문구를 표시한다. 문서 저장과 다시 열기, 페이지 선택, SVG 출력 뒤에도 이미지와 배치를 확인한다. 잘못된 좌표, 경로와 참조는 저장 전에 거부한다. 변환 실패 시 원본과 이전 문서를 유지한다. 실제 사용자 파일은 저장소 밖에서만 검사한다.

2027-01-01, macOS 26.5.2 arm64, Node.js 24.6.0, Chrome 159, Electron 45.8.1, 0.14.5 로컬 빌드. [회귀 검사](../../tests/figFidelity.test.ts), [구조](../architecture.md), [가져오기 동작](../usage.md#플러그인-없이-fig-옮기기).

1. 수정 전 프레임 배경 참조, 마스크, 자동 배치, 글자 경로, 합집합, 서체 접미사 검사가 실패했다. 부분 가져오기에서 원본 연결을 지키면서 빈 선택을 전달해 기존 검사 4개도 실패했다. 빈 목록을 선택 조건에서 제외한 뒤 해당 검사를 포함해 `npm run build`, `npm test` 246개, `npm run test:ui`, `npm run test:proof`를 통과했다.
2. 별도 프로필에서 원본 .fig를 **Figma에서 가져오기**로 연 뒤 36개 항목을 전부 선택하고 **새 문서 만들기**를 눌렀다. 5페이지, 레이어 5,427개, 103,949,436바이트를 저장했다. 앱 재시작 후 다섯 페이지에서 깨진 SVG 참조가 없었다. 네 번째 페이지의 참조는 563개였다. 별도 웹 사본에서도 오른쪽 방향키와 ⌘Z로 두 번 저장해 모두 HTTP 200을 받았고 다시 열었다.
3. 원본의 사용자 페이지 트리와 새 문서를 순서대로 대조했다. 사용한 이미지 48개는 SHA-256이 같았다. 이미지 채우기 998곳, 자르기 930곳, 마스크 115개, 이미지 경로 472개, 그림자가 있는 레이어 234개, 문구 1,950개, 자동 배치 방향과 간격 674개, 인스턴스 연결 335개를 포함해 22개 검사 항목에서 차이가 없었다. 자르기 수에는 프레임 배경 115곳을 포함했다. 수평선은 편집 상자의 최소 높이 1px을 제외한 선분으로 비교했다. 글자 윤곽을 표시한 문구는 1,849개, 나머지 101개는 등록 서체를 확인했다.
4. 앱에서 읽지 않는 분류 제목으로 인해 정보 창에서 현재 버전 카드가 빠졌다. [버전 기록](../../desktop/notes.md)의 제목을 고친 뒤 `npm run desktop`, `codesign --verify --deep --strict desktop/dist/mac-arm64/Forma.app`, `hdiutil verify desktop/dist/Forma-0.14.5-arm64.dmg`, `npm run test:desktop` 통과. 공개 배포와 설치본 교체는 하지 않았다.
5. 원본에 들어 있는 190 × 400px 미리보기와 두 번째 페이지의 같은 영역을 비교했다. RGB 채널별 평균 절대 차이는 255점 중 4.42였다. 원본에서 추출한 설정과 실제 화면은 구분했다. Figma 앱의 전체 해상도, 모든 상호작용과 변수, Figma 재수입은 미검증이다. 비교 결과와 사용자 캡처는 저장소 밖의 로컬 보고서 `haejilnyeok-verified.html`에 보관한다.

### F41 변수와 공유 스타일 가져오기

변수 컬렉션, 별칭, 글자와 효과 스타일이 있는 로컬 .fig를 새 문서로 연다. 기존 변환에서는 변수 91개와 스타일 기록 15개가 있어도 토큰과 공유 스타일이 0개였다. 원본의 활성 정의와 삭제 표시가 있는 기록을 구분하고, 남아 있는 참조만 연결한다. 색상, 모서리, 간격, 네 방향 여백, 글자 속성과 그림자에서 인스턴스 배율과 개별 조정을 유지한다. 토큰을 바꾼 뒤 연결된 레이어와 저장 후 다시 연 결과를 확인한다. 부분 가져오기와 ID 충돌 시에도 별칭과 사용처를 유지한다. 잘못된 참조와 순환을 거부하고 원본과 기존 문서를 덮어쓰지 않는다.

2027-01-01, macOS 26.5.2 arm64, Node.js 24.6.0, Chrome 159. [회귀 검사](../../tests/figLibrary.test.ts), [결정](../adr/0044-figma.md#2027-01-01-변수와-스타일-연결), [사용법](../usage.md#플러그인-없이-fig-옮기기).

1. 수정 전 컴포넌트가 없는 예제에서 토큰 3개가 모두 사라졌다. 수정 뒤 별칭, 배율, 스타일을 편집하고 재열기, 선택 병합, 사용 중인 정의 삭제 거부를 확인했다. 인스턴스에서 분리한 색상이 이전 값과 같으면 토큰 변경을 따라가는 실패도 재현해 수정했다.
2. 별도 프로필에서 **Figma에서 가져오기**로 원본 .fig를 선택하고 항목 36개로 **새 문서 만들기**를 실행했다. 5페이지의 SVG 참조 오류는 0건이었다. 오른쪽 방향키와 ⌘Z 저장은 모두 HTTP 200이었다. 다시 열어 토큰 이름을 검색하고 별칭 대상을 확인했다. 새 사본의 `node cli.ts validate`, `node cli.ts tokens` 결과는 104,138,000바이트, 레이어 5,427개, 토큰 91개, 스타일 15개다.
3. .fig 레코드와 인스턴스를 펼친 트리에서 별칭 42개, 색상 34개, 수치 57개, 글자 스타일 13개와 그림자 스타일 2개를 대조했다. 변수 22개와 스타일 12개는 원본에서 삭제 표시가 있는 기록이다. 기본 속성 3,756곳, 글꼴 굵기 2곳, 문자 범위 색상 18곳과 스타일 내부 변수 10곳을 대조했다. 글자 스타일 연결 320곳, 효과 스타일 연결 143곳, 이미지 원본 48개를 포함해 차이가 없었다.
4. 저장본 사본에서 원색, 모서리, 글자와 그림자 스타일을 바꿨다. 색상이 연결된 레이어 570개와 문자 범위 12개, 반경 321개, 글자 크기 320개, 그림자 위치 139개가 변경됐다. 기존에 색상이 함께 바뀌던 연결 해제 문구 5개를 포함해 나머지 레이어 4,857개는 원래 색을 유지했다.
5. 원본 미리보기와 두 번째 페이지를 190 × 400px로 맞춰 비교했다. RGB 채널별 평균 절대 차이는 255점 중 4.23이었다. 같은 방식으로 렌더링한 0.14.5 사본과 이번 사본 사이 차이는 0이었다. Figma 전체 화면의 픽셀 일치, 다중 모드의 개별 별칭, 그리드 스타일, Figma 재수입, 설치본 배포는 검증 범위 밖이다. 로컬 검사 기록은 임시 폴더 `forma-tokens.vpSfOmr2`의 `web2.log`, `compare2.json`, `visual.json`에 두고 개인 보고서는 시안 폴더에 별도 보관했다.
6. `npm run build`, `npm test` 250개, `npm run test:ui`, `npm run test:proof` 통과. 브라우저 검사 중 문자 구간, 굵기와 연결 해제 처리를 보강했다. 이후 `node tests/design-tokens.mjs`, `node tests/themes.mjs`, `node tests/project-library.mjs`를 다시 실행했다. 마지막으로 CLI 조회 배율과 부분 선택 조건을 조정한 뒤 빌드와 단위 검사 250개를 재실행했다. 상세 로그는 같은 임시 폴더의 `unit3.log`, `ui.log`, `proof.log`에 있다.

### F41 변수와 공유 스타일 내보내기

0.14.6에서 변수 91개, 공유 스타일 15개가 있는 문서를 전체 .fig로 내보냈다. 다시 열면 5페이지와 레이어 5,427개가 남지만 두 정의와 각각 3,776곳, 463곳의 연결이 모두 사라졌다. 전체 문서와 선택 범위에서 기본값, 별칭, 스타일 내부 변수, 글자 구간, 배율을 포함한 참조를 검사한다. 파일의 실제 Figma 레코드를 원본과 대조하고 새 문서로 다시 가져와 편집을 검사한다. 실패 시 원본과 기존 작업을 그대로 둔다.

2027-01-01, macOS 26.5.2 arm64, Node.js 24.6.0, Chrome 159. [단위 검사](../../tests/figLibrary.test.ts), [화면 검사](library.md#f22-라이브러리-스타일-탭), [결정](../adr/0044-figma.md#2027-01-01-변수와-스타일-내보내기).

1. 수정 전 회귀 예제에서 변수 3개가 0개였다. 수정 뒤 전체와 선택 범위에서 글자, 채우기, 효과, 다크 색상, 같은 색의 서로 다른 별칭, 문자 범위와 여백 배율을 확인했다. 첫 왕복에서 효과 18곳의 배율이 사라져 원래 반경을 읽도록 수정했다. `npm run build`, `npm test` 252개, `npm run test:ui`, `npm run test:proof` 통과. 마지막으로 혼합 속성과 표시를 보강한 후 빌드, 단위 검사, `node tests/themes.mjs`와 실제 문서 왕복을 재실행했다. 추가 검사 `node tests/font-export.mjs`에서 인제체 OTF를 Chrome이 읽지 못했다. 등록된 WOFF 사본과 솔뫼 두 굵기, 갈무리9를 지정한 검사는 통과했다.
2. 별도 프로필에서 원본과 대조한 문서를 **내보내기 → Figma로 내보내기 → 전체 문서**로 저장했다. 64,397,075바이트 .fig를 파싱해 레코드 ID 중복과 누락 참조가 없음을 확인했다. **Figma에서 가져오기**에서 36개를 선택해 새 문서로 저장했다. 5페이지를 열어 누락된 SVG 참조 0건을 확인하고 재열었다.
3. 원본 .fig의 컬렉션 7개, 변수 91개, 별칭 42개, 글자 스타일 13개, 효과 스타일 2개와 대조했다. 레이어 변수 3,776곳, 스타일 내부 변수 10곳, 글자 스타일 320곳, 효과 스타일 143곳의 연결과 검사한 값에 차이가 없었다. 사본에서 원색, 모서리, 글자 크기, 그림자 위치를 바꾸고 다시 읽었다. 색상은 570개 레이어와 문자 구간 12개, 반경은 321개, 글자는 320개, 그림자는 139개가 변경됐다. 다른 4,857개 레이어의 색상은 유지됐다.
4. 레이어 5,427개, 문구 1,950개, 이미지 원본 48개, 자동 배치 방향과 간격 674개, 자르기 930개와 마스크 115개를 확인했다. 원본 미리보기와 두 번째 페이지의 190 × 400px 영역을 비교한 RGB 평균 절대 차이는 255점 중 7.02였다. 같은 방식으로 그린 내보내기 전후는 4.83이었다. 컴포넌트 연결 335곳과 글자 윤곽 1,849곳은 남지 않는다. 등록 서체의 실제 굵기를 쓴 978곳, 문자 서식 50곳, 벡터 데이터 132곳, 기본색 5곳과 일부 소수점 값도 다르다. 모드 이름과 외부 라이브러리 연결은 복원하지 않는다. Figma 앱으로 재수입과 전체 해상도 비교는 미검증이다.
5. 개인 파일은 저장소 추적에서 제외했다. 임시 폴더 `forma-style.xS8xdyqJ`에 `final-unit.log`, `ui.log`, `proof.log`, `final-round.log`, `native.log`, `compare.json`, `visual.json`을 남겼다. 다음 검증은 Figma 초안에서 출력 사본의 변수와 공유 스타일을 편집하는 것이다.
