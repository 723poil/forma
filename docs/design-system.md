# 편집기 디자인 기준

[기준 화면](pdd/evidence/library/editor.png) | [현재 스타일](../src/style.css) | [화면 우선순위 결정](adr/0004-ui-layers.md)

## 앱 디자인 원본

[projects/forma.json](../projects/forma.json)을 [Forma에서 편집](usage.md#forma-디자인-편집)한다. 기존 화면은 해당 프레임을 수정하고 새 화면은 같은 프로젝트에 프레임을 추가한다. 공통 토큰과 컴포넌트는 라이브러리에서 관리한다. 화면 배치와 문구는 코드에도 반영한 뒤 실제 화면과 시안을 비교한다.

편집기의 색과 글꼴은 Forma 테마를 따른다. [사용자 시안](pdd/library.md)은 문서에 저장한 토큰과 컴포넌트를 쓴다.
앱 테마는 문서명 메뉴의 환경 설정에서 선택한다. 프로젝트 시안 모드는 작업판 상단에서 확인하고 바꾼다. 라이브러리에서는 색상별 라이트 값과 다크 값을 편집한다.

## 프로젝트 스타일

[테마 시안](../projects/forma.json)의 속성 페이지에서 `theme-panel`을 기준으로 삼는다. [프레임 모드](pdd/evidence/themes/cards.png)는 상속, 라이트, 다크 순으로 배치한다. 상속 중에도 실제 모드를 제목 오른쪽에 표시한다. [좁은 창](pdd/evidence/themes/mobile.png)에서도 공유 스타일 목록, 편집과 추가 버튼을 한 줄에 둔다. 토큰과 효과는 편집할 때만 펼친다.

## macOS 창

[설치 앱](../desktop/header.css)은 별도 제목 표시줄 없이 56px 헤더 안에 macOS 창 제어 버튼과 편집 도구를 배치한다. 왼쪽 96px은 창 버튼용으로 남긴다. 빈 공간과 로고로 창을 옮기고 문서명과 도구 버튼은 클릭에만 사용한다.

새 버전이 있을 때만 [업데이트 알림](pdd/evidence/desktop/update-pill.png)을 표시한다. 넓은 캔버스에서는 배율 도구 위로 12px 띄워 오른쪽 끝을 맞춘다. 배율 도구가 위로 이동해도 알림은 오른쪽 아래에 둔다. [펼친 카드](pdd/evidence/desktop/update-card.png)는 접힌 버튼을 대체한다. 확인 주기와 설정은 표시하지 않는다.

## 화면 연결 표시

[화면 연결](usage.md#화면-연결)은 선택 도구에서 전환 안내를 읽어 현재 화면의 연결만 표시한다. 도착점은 연결선보다 앞에서 클릭을 받고, 상단에 같은 목적지로 가는 키보드 버튼을 둔다. 좁은 창에서는 배율 도구 아래로 내려간다. 화면 이동 때 선택 크기 표시는 다음 제목을 가리지 않도록 숨긴다.

## 영역과 시각 기준

| 영역 | 기본 역할과 상태 |
| --- | --- |
| 헤더 | 왼쪽에 패널 전환과 실행 취소, 가운데에 문서명과 저장 상태, 오른쪽에 프로젝트별 라이브러리, CLI와 미리보기, 내보내기를 둔다. 문서명이 길면 버튼 공간을 남기고 이름을 줄여 표시한다. |
| 왼쪽 | 페이지와 레이어 트리에서 선택, 숨김, 잠금을 구분한다. 자식은 들여쓰고 선택한 항목의 상위 레이어를 펼친다. |
| 가운데 | 시안을 가장 크게 표시한다. 캔버스 위의 프레임 이름, 선택 테두리, 크기 표시, 핸들, 도구와 확대 버튼은 출력에 포함하지 않는다. |
| 오른쪽 | 선택한 대상에 적용되는 속성만 보여 준다. 자동 배치가 결정한 X와 Y는 비활성화하고 절대 위치로 전환할 수 있게 한다. |
| 메뉴와 대화상자 | 문서 메뉴, 페이지 메뉴, 레이어 메뉴는 기준 요소 가까이에 표시한다. 대화상자는 현재 작업에 필요한 입력과 완료, 취소 동작으로 한정한다. |

[긴 레이어 목록](pdd/evidence/performance/layers.png)은 페이지 목록과 함께 스크롤한다. 화면 밖 행을 생략해도 스크롤 길이와 들여쓰기를 유지한다. Home과 End는 첫 행과 끝 행으로, 위아래 방향키는 바로 이웃한 행으로 이동한다. [좁은 창](pdd/evidence/performance/mobile.png)에서도 행을 선택하고 잠금과 숨김을 누를 수 있어야 한다.

[도형 연산](pdd/evidence/boolean/controls.png)은 선택한 항목이 모두 사각형, 타원, 경로일 때 표시한다. 세 버튼은 남는 영역을 채운 아이콘과 동작명을 함께 보여 준다. 차집합의 기준 도형 이름을 버튼 아래에 표시한다.

[경로 점 편집](pdd/evidence/pen/edit.png)에서는 사각형으로 점을, 원으로 조절점을 구분한다. 배율을 바꿔도 편집 표시의 화면 크기를 유지한다. 경로 작업은 캔버스 위쪽에 두고 [좁은 창](pdd/evidence/pen/mobile.png)에서는 배율 도구 아래로 옮긴다.

본문은 로컬 Pretendard 13px다. 주요 버튼은 캡슐 모양으로 만들고 기본 글자색과 패널색을 바꿔 쓴다. 선택한 레이어와 포커스는 자주색을 쓰고 입력과 캔버스는 따뜻한 회색으로 구분한다. 같은 역할의 색상과 컴포넌트를 먼저 재사용한다. 선택, 잠금, 오류는 색상 외에도 이름, 아이콘이나 상태 속성으로 구분한다.

[오토 레이아웃](usage.md#그리드와-세로-줄-바꿈)에서 가로, 세로, 그리드 중 하나를 고른다. 그리드는 균등 분배 자리에 열 수를 표시한다. 세로 줄 바꿈을 켜면 항목 간격 대신 행 간격과 열 간격을 각각 표시한다.

크기 제한은 너비와 높이 아래에서 펼친다. 값이 있는 레이어를 선택하면 입력칸을 열고, 접어도 설정한 개수를 남긴다. 빈칸은 제한이 없음을 뜻한다. 넘침 안내는 방향과 픽셀 수를 함께 보여 준다. [화면 예시](pdd/evidence/limits/overflow.png)를 참고한다.

[채우기](pdd/evidence/paints/gradient.png)와 [효과](pdd/evidence/paints/panel.png)는 적용 순서대로 번호를 붙인다. 화살표로 옮기고 눈 아이콘으로 표시 여부를 바꾼다. 색상 띠 아래에는 각도와 정지점 추가 버튼을 둔다. [좁은 창](pdd/evidence/paints/mobile.png)에서도 정지점 하나의 색상, 위치와 불투명도를 세로로 이어서 읽을 수 있어야 한다.

[고정점](pdd/evidence/responsive/pins.png)의 가로, 세로 선택란은 자유 배치 안의 자식이나 절대 위치로 지정한 자식에만 표시한다. [반응형 미리보기](pdd/evidence/responsive/wide.png)는 시험 크기 입력, 초기화, 실제 계산 크기, 크기 적용을 시안 위에 둔다. 폭이 좁으면 조작부를 줄 바꿈한다. 잠금, 잘못된 입력, 크기 변화가 없는 경우에는 적용을 비활성화한다.

[가져오기](pdd/evidence/recovery/check.png)는 선택한 파일명과 문서명, 버전, 페이지와 레이어 수를 보여 준다. **새 파일로 열기**를 기본 동작으로 두고, [현재 파일 복구](pdd/evidence/recovery/restore.png)는 대상 파일명과 백업 이름, 실행 취소 기록 초기화를 확인한 뒤에만 실행한다. 긴 이름은 줄을 바꾼다. 열린 사본은 문서명 앞에 **사본**을 붙인다. [검사 실패](pdd/evidence/recovery/invalid.png) 시 이전 선택의 적용 버튼을 숨긴다.

## 영역 선택과 다중 편집

[드래그 영역](pdd/evidence/selection/region.png)과 선택 테두리는 포인터 입력을 가로채지 않는다. 개별 경계와 전체 경계를 함께 보이고 전체 경계 아래에 선택 개수를 표시한다. [다중 선택 패널](pdd/evidence/selection/mixed.png)은 공통값을 표시하고 값이 다르면 입력란에 **혼합**을 표시한다. 혼합 색상은 서로 다른 색을 최대 네 개까지 견본에 나눠 표시한다. [낮은 창](pdd/evidence/selection/scroll.png)에서는 속성 패널 안에서 내보내기까지 스크롤한다.

## 눈금자와 거리 표시

[눈금자](pdd/evidence/guides/guide.png)는 위와 왼쪽 20px을 쓴다. 눈금자 안쪽 끝에 손잡이를 표시하고 띠 전체 높이나 너비로 입력을 받는다. 안내선, 격자와 거리 숫자는 포인터를 가로채지 않는다. [거리](pdd/evidence/guides/distance.png)가 보이는 동안 크기 표시를 숨긴다. 대각선은 점선으로 연결하고 [같은 간격](pdd/evidence/guides/equal.png)은 두 숫자 앞에 등호를 붙인다.

[정렬과 간격](pdd/evidence/guides/align.png)은 같은 부모의 항목을 여러 개 선택하면 표시한다. 자동 배치 흐름에 속한 항목이 있으면 정렬과 배분을 비활성화한다. 세 개 미만일 때는 배분 버튼을 비활성화한다. 캔버스 너비 860px 이하에서는 [스냅 메뉴](pdd/evidence/guides/small.png)를 여는 확대 도구를 위로 옮기고 눈금자 아래에 둔다.

## 레이어 드래그

[행의 위와 아래 선](pdd/evidence/tree/before.png)은 해당 형제 앞과 뒤에 놓는 위치다. [프레임과 그룹 안](pdd/evidence/tree/inside.png)은 행 전체에 테두리와 **안으로**를 표시한다. 현재 페이지는 **최상위**, [다른 페이지](pdd/evidence/tree/copy.png)는 **복사**로 표시한다. 놓을 수 없는 행은 흐리게 하고 점선을 쓴다. [낮은 창](pdd/evidence/tree/menu.png)에서도 스크롤한 레이어의 메뉴로 복사할 페이지를 선택할 수 있다.

## 디자인 시스템 구성

[자체 시안](../projects/forma.json)의 [라이브러리](usage.md#라이브러리)에서 기본 토큰 158개와 컴포넌트 스타일 18개를 관리한다. [디자인 시스템 페이지](pdd/evidence/forma/system.png)의 색상 견본 8쌍은 같은 라이브러리에 포함된다. 시스템 밝기 설정에 맞춰 편집기 테마를 바꾼다. 캔버스 안의 문서와 출력물은 각 레이어의 저장값을 쓴다.

- `token-light-역할`, `token-dark-역할` 사각형의 채우기는 6자리 HEX다. 역할은 `canvas`, `panel`, `soft`, `ink`, `muted`, `line`, `accent`, `highlight-fill`이다. [추출기](../scripts/design-tokens.ts)가 모두 확인한 뒤 [팔레트](../packages/design-system/palette.css)를 교체한다. 색을 바꾸면 두 모드에서 대비를 다시 확인한다.
- [공통 스타일](../packages/design-system/index.css)은 [글꼴](../packages/design-system/fonts.css), [의미별 토큰](../packages/design-system/tokens.css), [기본 요소](../packages/design-system/foundation.css), [버튼과 스위치](../packages/design-system/components/controls.css), [메뉴와 대화상자](../packages/design-system/components/surfaces.css)를 묶는다. [공통 React 컴포넌트](../packages/design-system/index.ts)에서 버튼, 스위치, 폼, 선택 버튼, 탭, 목록 행, 배지, 메뉴, 대화상자, 사이드바, 도구 모음, 알림과 도움말을 가져온다. 선택과 배치, 캔버스 동작은 앱에 둔다.
- [토큰](pdd/evidence/library/tokens.png)의 종류는 색상, 글꼴, 글자 크기, 굵기, 줄 높이, 컨트롤 크기, 치수, 선과 자간, 아이콘 선, 반경, 간격, 효과, 모션, 불투명도, 표시 순서다. [기본값과 타입](../packages/design-system/catalog.ts), [치수](../packages/design-system/metrics.ts)에서 허용하는 값을 사용한다. 아이콘 선은 SVG 단위다. 미디어와 컨테이너 쿼리의 분기점은 스타일시트에서 관리한다.
- [컴포넌트](pdd/evidence/library/components.png) 속성은 토큰 ID를 참조한다. 예를 들어 주 버튼은 `--ds-primary-background`를 사용하고 기본값은 `var(--ink)`다. 이름을 바꿔도 ID를 유지한다. 개별 문구는 프레임에 보존한다. [화면 검사](../tests/library.test.ts)는 선언되지 않은 변수, 참조가 없는 기본값, 화면별 기본 컨트롤 중복과 색상, 픽셀, 시간 상수를 검사한다.
- [테마 생성](../src/library.ts)은 허용된 CSS 변수만 출력한다. 임의 CSS, JSX와 원격 글꼴은 받지 않는다. 자체 프로젝트는 적용 즉시, 다른 프로젝트는 다시 열 때 반영한다. [기본 스타일로 복구](usage.md#라이브러리)할 수 있도록 빌드 기본값은 별도로 생성한다.
- [CLI 설정](pdd/evidence/forma/permissions.png)에서 저장한 명령 예시와 설정 초안을 구분한다. [좁은 화면](pdd/evidence/forma/mobile.png)에서 항목과 명령이 줄 바꿈되고 대화상자 내부를 스크롤한다. [변경 계획](pdd/evidence/plan/plan.png)은 저장된 권한으로 실행 가능할 때 표시한다. [좁은 창](pdd/evidence/plan/plan-small.png)에서도 옵션 이름은 한 줄에 유지하고 명령마다 복사 버튼을 둔다.

## 프로젝트 시안의 라이브러리

[일반 문서](usage.md#프로젝트-디자인-시스템)는 독립된 토큰을 사용한다. 라이브러리에서 정의를 편집할 때 [컴포넌트 속성](../src/ComponentFields.tsx)에 상속값과 직접 선택한 값을 구분한다. [중첩 미리보기](pdd/evidence/project-library/card.png)는 삽입과 같은 레이아웃과 SVG를 사용한다. [좁은 화면](pdd/evidence/project-library/mobile.png)에서는 목록과 상세 영역을 각각 스크롤하고 삽입 동작을 아래에 고정한다. 연결된 색상의 문서 모드는 편집기 테마와 독립적이다.

## 프로젝트 선택과 자산 연결

[프로젝트 창](pdd/evidence/projects/projects.png)은 위쪽에 새 문서, 다른 이름으로 저장과 이동용 파일 동작을 둔다. 아래에는 최근 작업을 먼저 보여 주고 나머지 문서를 한 번씩 표시한다. 같은 이름으로 저장할 수 있으므로 문서명 아래에 ID 앞 8자리와 페이지 수를 붙인다. 현재 문서는 문구로 표시한다.

[이미지 연결](pdd/evidence/projects/mobile.png)에서는 이름 아래에 자산 ID를 표시한다. 연결이 끝난 행에 체크 표시를 남겨 어떤 이미지가 빠졌는지 구분한다. 마지막 이미지까지 연결해야 새 프로젝트를 열 수 있다.

## 버전 비교와 복원

[기록 목록](pdd/evidence/history/history.png)에서 이름 아래에 보관 시각과 ID 앞 8자리를 표시한다. [비교 화면](pdd/evidence/history/compare.png)의 왼쪽은 기준, 오른쪽은 복원할 시안이다. 속성마다 값이 바뀌는 방향을 화살표로 표시한다. 색상을 구분하기 어려워도 추가, 삭제와 변경을 읽을 수 있어야 한다.

[좁은 창](pdd/evidence/history/small.png)에서는 변경 목록만 스크롤하고 아래에 복원 버튼을 남긴다. 확인 단계에서 Esc를 누르면 비교 화면으로 돌아간다. 확인 전에는 문서를 교체하지 않는다.

## 표시와 입력 우선순위

[로컬 글꼴 등록](usage.md#로컬-글꼴-등록)은 기존 Aa와 속성 패널의 서체 목록에서 연다. 글꼴이 없으면 [도구 모음 아래](pdd/evidence/inline/font-fallback.png)에 원래 이름과 대체 서체를 표시한다.

[인라인 텍스트 편집](usage.md#인라인-텍스트-편집)에서는 공통 Textarea에 시안의 글꼴, 크기, 정렬과 변환을 적용한다. 입력란에는 선택 테두리를 표시하고 취소와 적용 버튼은 글 아래에 둔다. 아래 공간이 부족하면 위로 옮긴다. [서체 선택](pdd/evidence/inline/range-font.png), [선택 서식 미리보기](pdd/evidence/inline/style-mobile.png), 굵게, 밑줄, 글자색, 기본색, [문단 정렬](pdd/evidence/inline/paragraph-tools.png)을 취소 앞에 둔다. 미리보기 너비를 고정하고 모든 도구를 한 줄에 둔다. 취소와 적용 앞에 구분선을 둔다. 선택이 비면 문자 서식 도구만 끈다. 문단 정렬은 커서가 있는 문단에서도 쓴다. Tab은 입력란과 활성 버튼 사이를 이동한다.

1. 대화상자가 열리면 헤더와 작업 영역은 입력을 받지 않는다. 최상위 대화상자나 메뉴가 열려 있는 동안 캔버스 단축키가 실행되지 않는지 확인한다.
2. [공통 메뉴](../src/Menu.tsx)는 문서 본문으로 옮겨 표시한다. 화면 위아래 공간에 따라 위치를 보정하고 가장자리와 8px 간격을 둔다.
3. 작업 영역은 헤더 아래에 독립시킨다. 캔버스 내부에서는 조작 가능한 저장 오류, 일반 알림, 도구 모음, 선택과 시안 순으로 확인한다. 일반 알림은 포인터를 가로채지 않는다.
4. 문서의 형제 레이어는 배열 뒤쪽 항목이 위에 그려진다. 이 순서는 편집기 메뉴의 표시 순서와 무관하다. 화면 우선순위 문제를 문서 순서 변경으로 해결하지 않는다.

서랍은 헤더를 덮고 닫기 버튼을 고정한다. Tab과 Shift+Tab은 열린 서랍, 메뉴, 대화상자 중 가장 위에 있는 영역 안에서 순환한다. Esc는 한 단계만 닫고 연 곳으로 돌아간다. 페이지와 레이어 이름에서 방향키로 포커스를 옮겨도 선택은 유지한다. 이름과 캔버스 안쪽에 포커스 테두리를 표시한다. 명령 검색은 입력에 포커스를 유지하고 화살표로 가리키는 항목을 강조한다.

## 시안의 버튼과 상태

- 가로 중앙 배치된 버튼은 [문구와 배지](pdd/evidence/interactions/centered.png), [문구와 아이콘](pdd/evidence/interactions/icons.png)을 각각 한 묶음으로 정렬한다. 양옆에 요소가 있으면 문구는 가용 폭 안에서 글자 폭에 맞추고 토큰 간격을 유지한다. 숨긴 슬롯은 간격을 차지하지 않는다.
- [전환](pdd/library.md#f36)은 미리보기에서 시험한다. 포커스와 초기화 동작을 제공하고 저장된 변형과 내보낼 화면을 유지한다. [병합 예정 목록](pdd/evidence/interactions/merge.png)에는 충돌하는 ID와 새 ID를 함께 표시한다.

## 라이브러리 모달 하단

[트리 등록](pdd/evidence/sync/auto.png), 병합, [동기화](pdd/evidence/sync/connected.png)는 [공통 레이아웃](../src/LibraryToolLayout.tsx)을 쓴다. 본문만 스크롤하고 동작 영역은 항상 모달 맨 아래에 둔다. 본문과 버튼 사이 구분선은 동작 영역의 위 테두리 한 줄만 사용한다. [좁은 화면](pdd/evidence/sync/mobile.png)에서 버튼이 줄을 바꾸더라도 목록의 마지막 행을 가리지 않아야 한다.

## 확인 범위

- macOS 앱 정보 창은 별도로 열고 버전, 자동 확인 설정, 설치 상태를 위에 둔다. 변경 내역만 스크롤하고 설치할 버전과 동작은 아래에 고정한다.

- 헤더의 패널 버튼은 보이는 패널을 접고 다시 누르면 연다. 명령 검색에서 열기를 선택하면 해당 패널에 초점을 둔다. 단축키 버튼의 크기와 숨김 조건은 버튼에만 적용한다.
- 창 너비 1180px 이하에서는 패널과 도구를 압축한다. 900px 이하에서 [레이어](pdd/evidence/navigation/layers.png), 650px 이하에서 [속성](pdd/evidence/navigation/properties.png)을 서랍으로 연다. 380px 이하에서는 헤더의 실행 취소와 다시 실행을 [명령 검색](pdd/evidence/navigation/search.png)에서 제공한다. [F08](pdd/editing.md#f08)에서 포커스와 실제 클릭 대상을 확인한다.
- [브라우저 검사](../tests/proof.mjs)로 긴 문서명, 좁은 패널, 메뉴와 도구의 경계를 확인한다. 버튼 중앙에서 `elementFromPoint`를 호출했을 때 해당 버튼이나 그 자식 요소가 반환되는지 확인한다.
- 변경한 기능은 기본, 포인터 올림, 키보드 포커스, 선택, 비활성, 오류 상태 중 해당하는 화면을 확인한다. 긴 한국어 문구, 입력 조합 중 Enter, Escape, 창 크기 변경, 확대 상태에서의 클릭과 스크롤도 검토한다. 확인하지 못한 상태는 PDD에 남긴다.

## 연결과 검사

속성 탭은 디자인, 코드, 연결, 검사 순서로 둔다. [연결](pdd/evidence/delivery/connections.png)은 시작 화면과 현재 레이어의 클릭 동작을 구분한다. [패널](pdd/evidence/delivery/overlays.png)은 미리보기 경계 안에 쌓고 최상단만 입력을 받는다. [검사](pdd/evidence/delivery/inspect.png)는 부모와 문서 기준 위치를 구분하고 단위와 계산값을 함께 표시한다. 원본 JSON은 코드 탭에서 확인한다.

## 문서 메뉴와 Figma 파일 교환

프로젝트 이름과 ID를 두 줄로 나누고, [문서 메뉴](pdd/evidence/figma/document-menu.png)는 문서 작업, 가져오기 및 백업, 다른 문서 열기, 환경 설정 순서로 배치한다. 현재 열린 기본 작업이나 Forma 디자인은 전환 목록에서 제외한다.

[가져오기](pdd/evidence/figma/from-figma.png)와 [내보내기](pdd/evidence/figma/to-figma.png)는 파일 정보, 실행 버튼, 두 단계 안내 순으로 배치한다. [등록 방법](pdd/evidence/figma/registration.png)은 아래로 펼친다. 좁은 창은 세로로 스크롤하고 Esc로 안내를 먼저 접는다.

## CLI 도움말

제목 옆 [물음표](../src/HelpRow.tsx)를 누르면 도움말이 다른 항목 위에 뜬다. 마우스를 올리거나 키보드로 선택하면 [아이콘 안쪽](pdd/evidence/figma/icon-only.png)만 채운다. 오른쪽이 좁으면 위나 아래에 띄운다. [도구별 안내](pdd/evidence/desktop/cli-icon.png)는 제목과 구분선으로 나눈다. 창 크기와 버튼 위치는 유지한다. Esc를 누르면 도움말만 닫힌다.

## 내보내기 대상

[내보내기 창](pdd/evidence/batch/export-options.png)은 제목 아래에 대상, 이름, 크기 또는 페이지 수를 표시한다. 파일 형식과 출력 설정에는 이름을 붙인다. 기본 저장 버튼 아래에 Figma로 내보내기와 일괄 내보내기를 두고 각각 문서 전체와 프레임 선택을 표시한다. [좁은 창](pdd/evidence/batch/export-narrow.png)에서는 한 열로 배치한다.

## 일괄 내보내기

[선택 화면](pdd/evidence/batch/choices.png)에서 체크한 프레임을 위에 모으고 출력 순서, 이름, 페이지, ID와 크기를 표시한다. 프레임 목록은 별도로 스크롤한다. 좁은 창에서도 시작 버튼은 하단에 남긴다. [결과 화면](pdd/evidence/batch/results.png)은 파일별 성공과 실패를 구분하고 실패한 프레임만 다시 고를 수 있게 한다.

## 디자인 검사와 레이어 검색

오른쪽 탭은 속성 목록을 스크롤해도 패널 위에 고정한다. [레이어 검색](pdd/evidence/audit/search.png)은 결과 순서와 현재 ID, 키보드 동작을 함께 표시한다. [디자인 검사](pdd/evidence/audit/report.png)는 문제, 확인 필요, 예외를 문구로 구분한다. 레이어 이름은 이동 버튼으로 표시하고 [수정 전후](pdd/evidence/audit/plan.png)에는 함께 이동하는 자식도 포함한다.
