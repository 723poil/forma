# 편집기와 CLI 사용법

[Forma](../README.md) | [오토 레이아웃](#오토-레이아웃) | [Codex와 함께 쓰기](#codex와-함께-쓰기) | [저장과 복구](#저장과-복구)

## macOS 앱

[설치 명령](../README.md#macos-앱-설치)으로 앱과 CLI를 설치합니다. 임시 서명 빌드라 macOS에서 실행을 차단할 수 있습니다. [Apple의 앱 안전 확인 안내](https://support.apple.com/ko-kr/102445)를 확인하세요.

1. 먼저 응용 프로그램에서 Forma를 엽니다. 첫 실행 시 기본 예제가 열립니다. 창 제어 버튼과 편집 도구가 같은 줄에 있습니다. 상단 빈 공간을 드래그해 창을 옮기세요. **파일 → 프로젝트 열기** 또는 ⌘O로 최근 작업과 다른 프로젝트를 선택합니다.
2. 기존 웹 시안을 옮길 때는 웹에서 **프로젝트 열기 → 이동용 파일 저장**을 누릅니다. 앱에서 ⌘O를 누르고 **이동용 파일 열기 → 새 프로젝트로 열기**를 선택합니다. 웹 원본은 그대로 남습니다.
3. **CLI**에서 현재 프로젝트의 명령을 복사합니다. 아래 문서의 `node cli.ts`는 Homebrew 설치본에서 `forma`로 바꿔 실행합니다. `forma list`는 기본 작업을 읽습니다. 다른 프로젝트는 복사한 명령의 `FORMA_PROJECT` 또는 `FORMA_COPY`를 유지하세요. 앱을 닫아도 CLI는 동작합니다.
4. **파일 → 저장 폴더 열기**로 작업 파일을 확인합니다. 기본 작업은 `~/Library/Application Support/Forma/designs/workspace.json`, 편집기 테마는 `~/Library/Application Support/Forma/forma.json`에 저장합니다. 앱을 종료하고 두 경로를 포함한 Forma 폴더를 백업하세요.

앱을 종료하고 `brew update`, `brew upgrade --cask 723poil/tap/forma` 순서로 업데이트합니다. 설치가 중단되면 `brew reinstall --cask 723poil/tap/forma`로 다시 설치하세요. `brew uninstall --cask 723poil/tap/forma`는 앱과 명령을 제거하고 작업 파일은 남깁니다.

## 시작하기

Node.js 24 이상이 필요합니다. 처음에는 프로젝트 폴더에서 `npm ci`로 설치하세요. 설치 후에는 오프라인에서도 실행할 수 있습니다.

```sh
npm start
```

[편집기](http://127.0.0.1:4173)를 여세요. 포트가 사용 중이면 `PORT=4174 npm start`로 실행하고 4174번 포트에 접속하세요. 화면 코드는 서버를 시작할 때 빌드합니다. 소스를 수정했다면 Ctrl+C로 서버를 종료한 뒤 다시 실행하고 새로고침하세요.

처음에는 **프로젝트** 창에서 **새 문서**를 만들거나 **기본 작업**을 여세요. `FORMA_FILE`, `FORMA_PROJECT` 또는 `FORMA_COPY`로 서버를 시작하면 지정한 문서를 바로 엽니다.

- 예제에서 제목을 더블 클릭해 수정하거나 레이어를 선택하고 오른쪽에서 스타일을 바꾸세요. 숫자 입력은 Enter 또는 포커스 이동으로 적용됩니다.
- **페이지 옆 +**를 누르면 빈 페이지가 생깁니다. 오른쪽에서 프레임 크기를 고르거나 F로 직접 그리세요. 프레임 안에서 그린 레이어는 프레임과 함께 이동합니다.
- **레이어**에서 항목을 더블 클릭해 이름을 바꾸세요. 우클릭 메뉴에서 복제하거나 순서를 바꾸거나 삭제할 수 있습니다. 같은 부모 안에서는 목록 아래쪽 레이어가 앞에 보입니다.
- **잠금 해제**는 가장 바깥의 잠긴 부모부터 차례로 누르세요. 잠긴 자식이 있으면 부모 레이어를 삭제하거나 자식 목록을 교체할 수 없습니다. 드래그는 놓을 때 저장되며 실행 취소 한 번으로 되돌립니다.
- **내보내기**에서 선택한 레이어를 PNG와 SVG로 받습니다. 프레임 전체가 필요하면 프레임 이름을 선택하세요. 빈 캔버스를 클릭하면 페이지 전체를 내보낼 수 있습니다. JSON은 모든 페이지를 포함합니다.

| 동작 | 단축키 |
| --- | --- |
| 선택 / 이동 | V / H 또는 Space + 드래그 |
| 프레임 / 사각형 / 타원 / 수평선 / 펜 / 텍스트 | F / R / O / L / P / T |
| 선택한 텍스트 편집 / 적용 / 취소 | Enter / ⌘+Enter 또는 Ctrl+Enter / Esc |
| 선택한 글자 굵게 또는 해제 | ⌘+B 또는 Ctrl+B |
| 눈금자와 가이드 표시 또는 숨기기 | Shift + R |
| 거리 측정 / 스냅 임시 해제 | Alt 또는 Option을 누르고 가리키기 / 끌기 |
| 명령 검색 | ⌘+K 또는 Ctrl+K |
| 선택 확대 | Shift + 2 |
| 패널에서 캔버스로 돌아가기 | F6 |
| 메뉴와 목록 이동 / 실행 | ↑ 또는 ↓ / Enter, 페이지와 레이어는 Space도 사용 |
| 다음 항목 / 이전 항목 / 닫기 | Tab / Shift + Tab / Esc |
| 위치 조절 | 방향키, Shift를 누르면 10px |
| 비율 고정 | 모서리 핸들을 Shift와 함께 드래그 |
| 확대와 축소 | ⌘ 또는 Ctrl을 누른 채 휠 돌리기 |
| 화면 맞춤 | Shift+1 |
| 복제 | ⌘+D 또는 Ctrl+D |
| 실행 취소 | ⌘+Z 또는 Ctrl+Z |
| 다시 실행 | ⌘+Shift+Z 또는 Ctrl+Shift+Z |
| 그룹으로 묶기 | ⌘+G 또는 Ctrl+G |
| 그룹 해제 | ⌘+Shift+G 또는 Ctrl+Shift+G |

## 프로젝트 열기와 이동

상단 문서명을 누르고 **프로젝트 열기**를 선택하세요. [최근 작업](pdd/evidence/projects/projects.png)은 이 브라우저에서 연 문서 8개까지 보여 줍니다. 이름이 같으면 상단과 목록에 표시한 ID 앞 8자리를 대조하세요.

- **새 문서**는 빈 페이지 하나로 시작합니다. **다른 이름으로 저장**은 현재 시안의 모든 페이지와 라이브러리를 복사해 새 문서로 엽니다. 같은 이름을 입력해도 원본은 그대로 남습니다.
- 저장 중이거나 저장에 실패하면 전환할 수 없습니다. 다른 창이 먼저 저장했다면 원본을 다시 확인한 뒤 복사하세요. 문서를 바꾸면 실행 취소 기록은 초기화됩니다. 최근 작업과 페이지별 화면 위치는 브라우저에만 남습니다.
- 같은 설치 환경에서 이전 내용으로 돌아가려면 [JSON 백업과 복구](#백업-검사와-가져오기)를 사용하세요. 다른 컴퓨터로 시안을 옮길 때는 다음 절차로 예제 이미지와 글꼴도 함께 가져가세요.

### 다른 컴퓨터에서 이어서 작업하기

1. **프로젝트 열기 → 이동용 파일 저장**을 누릅니다. 내려받은 `문서명.forma.json`을 Forma가 설치된 컴퓨터로 옮기세요.
2. **이동용 파일 열기**에서 해당 파일을 선택합니다. 문서명, 페이지 수와 자산 목록을 확인하세요. Forma가 제공하는 글꼴은 설치본과 대조합니다. 시스템 글꼴은 이름만 기록하므로 해당 컴퓨터에 없으면 다르게 보일 수 있습니다.
3. [빠진 이미지](pdd/evidence/projects/relink.png)는 각 행에서 **이미지 연결**을 누릅니다. 이름이 같아도 `image-1`과 `image-2`는 서로 다른 자산입니다. PNG, JPEG, GIF, WebP를 한 장에 10MiB까지 선택할 수 있습니다.
4. **새 프로젝트로 열기**를 누르면 [별도 파일](pdd/evidence/projects/opened.png)에 저장합니다. 기존 문서와 선택한 이동용 파일은 그대로 남습니다. 다른 프로젝트와의 동기화와 CLI 공개 범위는 새 문서에서 설정하세요.

이동용 파일은 40MiB까지 열 수 있습니다. 같은 이미지를 여러 레이어가 공유하면 이동용 파일에는 한 번만 담지만, 다시 연 문서에서는 레이어마다 이미지가 들어갑니다. 이때 문서 전체가 32MiB를 넘으면 저장할 수 없습니다.

### CLI로 프로젝트 다루기

현재 문서에서 **CLI → 프로젝트 관리 → 설정 저장**을 누릅니다. `project list`가 반환한 일반 프로젝트의 `id` 전체를 `FORMA_PROJECT`에 넣으세요. `workspace`는 기본 작업입니다. `copy:`로 시작하는 사본은 접두사를 뺀 ID를 `FORMA_COPY`로 지정하세요.

```sh
node cli.ts project list
node cli.ts project new "여름 시안"
FORMA_PROJECT=프로젝트ID node cli.ts list
node cli.ts list
node cli.ts project save-as "두 번째 시안" --revision 기준값
node cli.ts project pack summer.forma.json
node cli.ts project check summer.forma.json
node cli.ts project open summer.forma.json
```

`FORMA_PROJECT`를 앞에 붙인 명령 한 줄만 해당 프로젝트에서 실행됩니다. 위 예시의 `save-as`에는 바로 앞 `list`가 반환한 `revision`을 넣으세요. `pack`은 기존 파일을 덮어쓰지 않습니다. `--revision 기준값`을 추가하면 해당 버전일 때만 내보냅니다.

`check`는 파일을 만들지 않습니다. `images`에서 `missing`이 참인 ID마다 현재 폴더의 파일 이름을 지정하세요. `open`에도 같은 연결 정보를 전달합니다.

```sh
node cli.ts project check summer.forma.json --replace '{"image-1":"바다.png","image-2":"산.png"}'
node cli.ts project open summer.forma.json --replace '{"image-1":"바다.png","image-2":"산.png"}'
```

## 화면 탐색하기

- 상단 왼쪽의 **레이어 패널**로 페이지와 레이어를 열고 **속성 패널**로 선택한 항목을 편집하세요. 너비 900px 이하에서는 [레이어](pdd/evidence/navigation/layers.png), 650px 이하에서는 [속성](pdd/evidence/navigation/properties.png)도 서랍으로 열립니다. 안쪽을 스크롤하고 닫기 버튼이나 Esc로 돌아가세요.
- Tab으로 페이지나 레이어 이름에 포커스를 두세요. 위아래 방향키로 이동하고 Enter 또는 Space로 선택합니다. Shift와 함께 선택하면 형제를 추가하거나 뺍니다. **F6**으로 캔버스에 돌아온 뒤 방향키를 누르면 선택한 항목을 움직입니다.
- 상단 돋보기나 **⌘+K 또는 Ctrl+K**로 [명령 검색](pdd/evidence/navigation/search.png)을 열고 ‘선택’, ‘패널’, ‘도구’처럼 이름 일부를 입력하세요. 방향키로 고른 뒤 Enter를 누르거나 검색 결과를 클릭하세요. 380px 이하에서는 실행 취소와 다시 실행도 여기에서 찾을 수 있습니다.
- **Shift + 2**로 [선택한 항목 전체](pdd/evidence/navigation/zoom.png)를 최대 600%까지 확대합니다. **Shift + 1**은 페이지 전체를 맞춥니다. 메뉴나 대화상자가 열려 있으면 Esc로 한 단계씩 닫고 단축키를 사용하세요.
- 같은 브라우저와 주소에서 페이지마다 마지막 화면 위치, 배율과 대표 선택 한 개를 기억합니다. 다시 열면 첫 페이지부터 시작합니다. 브라우저 저장소가 차단되면 현재 탭을 새로고침할 때까지만 기억합니다. 열었을 때 시안이 보이지 않으면 Shift + 1을 누르세요. 화면 탐색 정보는 시안 파일, 백업과 CLI 출력에 들어가지 않습니다.

## 레이어 옮기기

왼쪽 레이어 이름을 끌어 놓으세요. Shift+클릭으로 같은 부모의 항목을 여러 개 고르면 기존 형제 순서대로 함께 옮깁니다.

| 놓을 곳 | 결과 |
| --- | --- |
| [행 위나 아래의 선](pdd/evidence/tree/before.png) | 같은 깊이에서 해당 행 앞이나 뒤에 넣습니다. |
| [프레임이나 그룹 가운데](pdd/evidence/tree/inside.png) | 마지막 자식으로 넣고 부모를 펼칩니다. |
| 현재 페이지 이름 | 페이지 최상위로 꺼냅니다. |
| [다른 페이지 이름](pdd/evidence/tree/copy.png) | 대상 페이지 최상위에 복사하고 복사본을 선택합니다. 원본은 그대로 둡니다. |

페이지가 두 개 이상이면 [우클릭 메뉴](pdd/evidence/tree/menu.png)에서 **다른 페이지로 복사**를 누르고 대상 페이지를 선택해도 됩니다. 드래그 중 Esc로 취소하세요. 놓은 뒤에는 ⌘+Z 또는 Ctrl+Z로 이전 페이지와 선택까지 복원합니다.

자유 배치로 옮기면 시안에서 원래 위치를 유지합니다. 새 프레임 밖으로 나간 부분은 잘릴 수 있습니다. 자동 배치로 옮기면 새 순서에 맞춰 줄을 섭니다. 부모가 바뀐 항목은 이전 고정점과 절대 위치 설정을 해제하고 자유 배치에서 채우기 축을 고정합니다. 자신과 자손 안으로 옮길 수 없습니다. 숨김과 잠금은 상위 레이어부터 해제하세요.

## 스냅과 가이드 사용하기

1. 카드를 끌면 화면 6px 안에서 가까운 기준에 붙습니다. 선택한 여러 항목은 한 덩어리로 움직입니다. 프레임은 이름표를 끄세요. Alt 또는 Option을 누르면 스냅이 풀리고 떼면 다시 붙습니다. Esc로 이동을 취소할 수 있습니다.
2. **Shift+R**을 누르세요. 위쪽 눈금자에서 아래로 끌면 가로선, 왼쪽 눈금자에서 오른쪽으로 끌면 세로선이 생깁니다. [눈금자의 손잡이](pdd/evidence/guides/guide.png)를 캔버스로 끌어 옮기거나 눈금자에 놓아 지우세요.
3. 확대 버튼 옆 **스냅과 가이드**에서 스냅을 끄거나 **격자 16px**를 켜세요. 격자는 페이지 원점부터 선택의 왼쪽과 위쪽을 맞춥니다. 거리가 같으면 가이드, 부모와 형제의 경계와 중심, 같은 간격, 격자 순으로 붙습니다.
4. 카드를 선택하고 Alt 또는 Option을 누른 채 다른 형제를 가리키면 [거리](pdd/evidence/guides/distance.png)가 문서 px로 표시됩니다. 선택한 카드나 부모의 여백을 가리키면 부모와의 거리를 볼 수 있습니다. 끌 때 양쪽 간격이 같아지면 [두 값에 등호](pdd/evidence/guides/equal.png)가 붙습니다.
5. 같은 부모 안의 항목을 두 개 이상 선택하고 오른쪽 **정렬과 간격**에서 선택 영역의 가장자리나 중심에 맞추세요. 세 개 이상이면 **가로 균등 배분**, **세로 균등 배분**으로 양끝을 고정하고 사이를 나눕니다. 공간이 부족하면 겹칠 수 있습니다. 한 번에 실행 취소할 수 있습니다.

스냅은 자유 배치와 절대 위치 항목을 끌어 옮길 때 적용됩니다. 방향키, 그리기, 크기 변경과 자동 배치 순서 변경은 그대로 동작합니다. 잠긴 형제는 기준으로만 쓰고 숨긴 항목은 제외합니다.

가이드는 페이지별로 유지됩니다. 숨기면 붙지 않고 **가이드 모두 지우기**는 현재 페이지에만 적용됩니다. 새로고침하면 가이드가 사라집니다. JSON, SVG, PNG에는 보조선이 들어가지 않습니다.

## 여러 레이어 편집하기

1. V를 누르고 빈 캔버스나 자식이 있는 프레임의 여백에서 [영역을 끄세요](pdd/evidence/selection/region.png). 같은 부모 안에서 완전히 들어온 항목을 선택합니다. 잠기거나 숨긴 항목은 건너뜁니다. Shift+클릭으로 형제를 추가하거나 빼세요. 자동 배치 안에 있는 프레임은 레이어 목록에서 자식을 선택하세요.
2. 선택한 항목을 끌거나 방향키로 옮기세요. 끄는 동안 Esc를 누르면 취소됩니다. 프레임 자체는 이름표를 끌거나 Alt 또는 Option을 누르고 여백을 끌면 이동합니다. 자동 배치 안에서 함께 이동하면 묶음의 순서가 바뀝니다. 절대 위치 항목은 따로 선택하세요.
3. [오른쪽 패널](pdd/evidence/selection/mixed.png)에서 공통 속성을 바꾸세요. 값이 다르면 **혼합**으로 표시합니다. 너비, 높이, 불투명도, 모서리 반경, 채우기, 테두리 중 선택한 항목에 공통으로 적용할 수 있는 속성을 보여 줍니다. **선택 내보내기**로 선택 항목만 PNG나 SVG로 저장합니다.
4. **그룹으로 묶기**를 누르면 선택한 레이어가 같은 그룹 안에 들어갑니다. 그룹을 선택해 **그룹 해제**를 누르면 자식이 원래 부모 아래로 나옵니다. 부모가 바뀐 항목의 고정점은 초기화하고 채우기 축은 고정합니다. 자동 배치가 자식 위치를 바꾸면 절대 위치로 풀고 필요한 경우 부모의 내용 맞춤 축을 고정합니다. 다른 형제의 배치도 확인하세요.
5. 복제, 삭제, 그룹 편집은 실행 취소 한 번으로 선택과 함께 되돌립니다. 복제는 하위 레이어까지 새 ID를 만듭니다. 그룹을 만들기 전에 다른 레이어가 사이에 있었다면 겹침 순서가 바뀔 수 있습니다.

## 이미지 자르기

이미지를 선택하고 오른쪽 **이미지**에서 표시 방식을 고르세요. **맞춤**은 사진 전체를 보여 주고 남는 곳을 투명하게 둡니다. **채움**은 비율을 유지하면서 레이어를 채우고 넘치는 부분을 자릅니다. **자르기**는 채운 사진을 100~1000%로 확대합니다. 처음 선택하면 150%입니다.

**초점**에서 사진과 레이어의 어느 지점을 맞출지 고르세요. 예를 들어 **오른쪽 위**를 고르면 확대해도 오른쪽 위 모서리가 고정됩니다. 같은 사진을 복제해도 각 레이어의 구도는 따로 저장됩니다. **이미지 교체**는 선택한 레이어의 구도를 유지합니다. 이전 편집기는 새 속성이 있는 파일을 거부하므로 필요하면 편집 전에 JSON을 백업하세요.

예제의 이미지 ID는 `avatar`입니다. 표시 방식은 `contain`, `cover`, `crop` 중 하나입니다. 초점은 `top-left`, `top`, `top-right`, `left`, `center`, `right`, `bottom-left`, `bottom`, `bottom-right` 중 하나입니다.

```sh
node cli.ts set avatar --imageFit crop --imageFocus top-right --imageZoom 200
```

## 레이어 변환

레이어 하나를 선택하고 오른쪽 **디자인** 탭에서 **변환**으로 스크롤하세요. **회전**에 각도를 입력하고 Enter를 누르면 양수는 시계 방향으로 돕니다. **피벗 X**, **피벗 Y**는 왼쪽 위가 각각 0%, 중심이 50%, 오른쪽 아래가 100%입니다. **좌우 반전**, **상하 반전**을 다시 누르면 해당 반전이 풀립니다. **변환 초기화**는 회전과 반전을 없애고 피벗을 중심으로 돌립니다.

자동 배치와 속성 패널에는 회전 전 너비와 높이가 남습니다. [회전한 부모 안의 자식](pdd/evidence/transform/nested.png)을 끌면 화면에서 포인터를 따라 움직이고, 핸들은 자식의 축을 따라 움직입니다. 자식 하나를 내보내도 부모의 회전과 반전이 반영됩니다. 부모의 잘림과 효과는 부모를 함께 내보낼 때 적용됩니다.

[채우기 예제](../examples/paints.json)를 추가한 문서에서 다음 명령으로 새벽 카드를 중심 기준으로 좌우 반전하고 90도 돌립니다.

```sh
node cli.ts set dawn --rotation 90 --pivot-x 50 --pivot-y 50 --flip-x true --flip-y false
node cli.ts get dawn
```

작업 배열의 `props`에는 `rotation`, `pivotX`, `pivotY`를 숫자로, `flipX`, `flipY`를 참이나 거짓으로 넣습니다. 이전 편집기는 이 속성을 읽지 못하므로 구버전도 사용한다면 변경 전 JSON을 따로 보관하세요.

## 펜과 경로 점 편집

1. 하단 **펜** 또는 P로 [첫 점을 찍습니다](pdd/evidence/pen/draft.png). 클릭하면 직선, 누른 채 끌면 곡선이 됩니다. 첫 점을 찍은 프레임에 경로가 생깁니다. 자동 배치 프레임에서는 절대 위치로 추가됩니다.
2. **점 취소** 또는 Backspace로 마지막 점을 지웁니다. Escape는 초안을 버립니다. 두 점 이상 찍은 뒤 **완료** 또는 Enter로 열린 경로를 저장합니다. 첫 점 또는 **경로 닫기**를 누르면 마지막 점을 첫 점에 연결해 저장합니다.
3. 경로를 더블클릭하거나 오른쪽 **점 편집**을 누릅니다. [사각형 점](pdd/evidence/pen/edit.png)을 끌면 연결된 조절점도 함께 움직입니다. 원형 조절점을 끌면 한쪽 곡선만 바뀝니다. 방향키는 선택한 점을 1px, Shift와 함께 누르면 10px 옮깁니다.
4. **점 추가**는 선택한 점 다음 구간을 반으로 나눕니다. 열린 경로의 마지막 점에서는 추가할 수 없습니다. **점 삭제** 또는 Delete로 점을 지웁니다. 점 두 개는 남겨야 합니다. **곡선 점**은 조절점을 만들고 **꺾인 점**은 선택한 점의 조절점을 없앱니다.
5. **경로 열기**, **경로 닫기**로 선택한 윤곽을 바꿉니다. 점을 끌다가 Escape를 누르면 그 이동만 취소됩니다. 놓으면 저장됩니다. **완료** 또는 Escape로 점 편집을 끝냅니다.

[가져온 SVG](pdd/evidence/pen/imported.png)의 2차 곡선은 같은 모양의 3차 곡선으로 바뀝니다. 타원호는 점 편집을 확정할 때 3차 곡선으로 근사하므로 모양이 조금 달라질 수 있습니다. 원래 경로는 실행 취소로 복원하세요. 선 전체를 내보낼 때는 **효과 포함**을 선택하세요.

### CLI에서 경로 편집

```sh
node cli.ts add path --id curve --nodes '[{"closed":false,"points":[{"x":10,"y":60,"out":{"x":40,"y":0}},{"x":90,"y":60}]}]'
node cli.ts get curve --nodes true
node cli.ts set curve --nodes '[{"closed":false,"points":[{"x":0,"y":30},{"x":40,"y":0,"in":{"x":20,"y":0},"out":{"x":60,"y":0}},{"x":80,"y":30}]}]'
node cli.ts export curve.svg --id curve --extent effects
```

`--nodes`는 윤곽 배열입니다. `closed`는 닫힘 여부, `points`는 순서대로 연결할 점입니다. `in`은 들어오는 쪽, `out`은 나가는 쪽의 조절점 좌표입니다. 한 구간에 조절점이 없으면 직선입니다. 추가할 때는 부모 기준, 조회하거나 바꿀 때는 회전과 반전 전 레이어 왼쪽 위 기준의 px 좌표를 씁니다. 조절점도 같은 원점을 씁니다.

`set`은 윤곽 배열 전체를 교체합니다. 변경 후 경계가 달라질 수 있으므로 다음 편집 전에 다시 조회하세요. 작업 배열에서는 `props.nodes`로 지정합니다. 같은 작업에 `x`, `y`, `w`, `h`, `vector`를 함께 넣을 수 없습니다. 기존 경로 형식을 직접 다루려면 `--vector`에 `d`, `w`, `h`, `rule`, `cap`, `join`을 가진 JSON 객체를 넣습니다.

## SVG 가져오기

하단 **이미지 추가**로 [예제 배지](../examples/badge.svg)를 열거나 캔버스에 파일을 놓으세요. 명령 검색에서 **SVG 가져오기**를 선택해도 됩니다. 선택한 프레임 안에 추가하거나, 프레임을 선택하지 않았다면 페이지 오른쪽에 새 프레임으로 배치합니다. 기존 사진 교체는 래스터 이미지만 지원합니다.

[가져온 프레임](pdd/evidence/svg-import/imported.png)을 펼치고 `ridge`를 선택해 채우기를 바꿔 보세요. 도형마다 위치, 크기, 색과 선을 편집할 수 있습니다. 경로는 [점 편집](#펜과-경로-점-편집)으로 곡선도 바꿀 수 있습니다. 삽입 직후 실행 취소하면 프레임 전체가 사라집니다.

CLI는 **페이지와 레이어 추가** 권한을 사용합니다. `--src`에는 로컬 경로를 씁니다. `--id`, `--name`, `--page`, `--parent`, `--x`, `--y`, `--revision`을 지정할 수 있습니다. 기본 위치는 첫 페이지의 (0, 0)입니다.

```sh
node cli.ts add svg --src examples/badge.svg --id badge --x 24 --y 48
node cli.ts export badge-out.svg --id badge
```

| 항목 | 지원 범위 |
| --- | --- |
| 파일 | UTF-8, 최대 1MiB, 루트 포함 2,000개 요소, 중첩 24단계 |
| 크기 | 루트에 숫자 또는 px 단위의 너비와 높이, 또는 `viewBox`를 지정합니다. 둘 다 있으면 비율을 유지해 중앙에 맞춥니다. |
| 레이어 | `svg`는 투명 프레임, `g`는 그룹, `rect`는 사각형, `circle`, `ellipse`는 타원, `line`, `polygon`, `polyline`, `path`는 경로가 됩니다. |
| 속성 | 단색 `#RGB`, `#RRGGBB`, `black`, `white`, `none`, 선 두께, 불투명도, 경로의 채우기 규칙과 선 끝, 연결 모양을 지원합니다. 좌표와 도형 크기는 숫자로 씁니다. |

스크립트, 이벤트, 외부 참조, 문서 형식 선언, CSS, 변환, 글자, 이미지, 그라디언트 등 지원하지 않는 요소나 속성이 있으면 [파일 전체를 거부](pdd/evidence/svg-import/rejected.png)합니다. Forma가 내보낸 SVG에도 미지원 요소가 들어갈 수 있습니다. 다시 편집할 원본은 프로젝트 파일로 보관하세요.

## 도형 연산

같은 부모 안에서 사각형, 타원, 닫힌 경로를 Shift+클릭으로 두 개 이상 선택하세요. 오른쪽 [도형 연산](pdd/evidence/boolean/controls.png)에서 다음 동작을 고릅니다. 자동 배치 안에서는 먼저 절대 위치로 바꾸고, 마스크 도형은 마스크를 해제한 뒤 선택하세요.

| 동작 | 남는 영역 | CLI의 `mode` |
| --- | --- | --- |
| 합집합 | 하나 이상의 도형 안에 있는 영역 | `union` |
| 차집합 | 기준 도형에서 나머지 도형을 뺀 영역 | `difference` |
| 교집합 | 모든 도형이 겹친 영역 | `intersection` |

기준 도형은 선택한 항목 중 **레이어 목록에서 가장 위에 있는 도형**입니다. 클릭 순서를 바꿔도 같습니다. 차집합 방향을 바꾸려면 레이어 순서를 바꾸세요. 선 두께와 그림자는 면적 계산에서 제외합니다.

[결과](pdd/evidence/boolean/results.png)는 기준 도형 자리에 생기는 경로 한 개입니다. 기준 도형의 채우기, 선 색과 두께, 불투명도, 효과를 사용하며 선은 가운데에 그립니다. 곡선은 짧은 직선으로 근사합니다. 결과를 더블클릭하면 [점을 편집](#펜과-경로-점-편집)할 수 있습니다. 결과가 비면 원본과 선택이 유지됩니다.

편집기에서 ⌘+Z 또는 Ctrl+Z를 한 번 누르면 원본과 선택이 함께 돌아옵니다. 새로고침하면 실행 취소 이력이 사라집니다. 나중에 원본이 필요하면 연산 전에 버전 기록을 남기세요.

CLI에서는 아래 작업 배열을 `shapes.json`에 넣습니다. `ids`에는 현재 문서의 도형 ID를 쓰고 `newId`를 생략하면 새 ID를 발급합니다. 조회, 추가, 삭제 권한이 필요합니다.

```json
[{"op":"boolean","mode":"difference","ids":["plate","hole"],"newId":"ticket"}]
```

```sh
node cli.ts plan shapes.json
node cli.ts apply shapes.json --revision 기준리비전 --plan 계획ID
node cli.ts export ticket.svg --id ticket
```

두 번째 명령에 첫 명령의 `baseRevision`과 `planId`를 넣으세요. CLI 적용은 파일을 바로 변경합니다.

## 마스크 만들기

1. 사진 위에 타원이나 사각형을 놓습니다. 사각형은 모서리별 반경도 반영합니다.
2. 왼쪽 목록에서 사진과 도형을 Shift+클릭으로 함께 선택합니다. 같은 부모 안에서 연속된 레이어를 고르세요. 자동 배치 안에서는 먼저 모두 절대 위치로 바꿉니다.
3. 오른쪽 **마스크 도형** 목록에서 사용할 도형을 고르고 **마스크 만들기**를 누릅니다. 도형의 윤곽 안에서만 나머지 레이어가 보입니다. 아이콘은 마스크로 쓸 수 없습니다.
4. [마스크 그룹](pdd/evidence/image/mask.png)을 펼쳐 사진의 초점을 바꾸거나 도형을 옮깁니다. 도형을 숨기면 내용도 숨겨집니다. 잘린 결과를 내보내려면 그룹을 선택합니다. 도형을 옮긴 뒤 그룹 경계 밖까지 담으려면 **효과 포함**을 선택하세요.
5. 그룹에서 **마스크 해제**를 누르면 원래 도형과 내용이 현재 위치에서 풀립니다. 마스크 도형을 삭제하거나 다른 부모로 옮기려면 먼저 해제하세요.

CLI에서 이미지 `photo`와 도형 `circle`을 마스크 그룹으로 묶는 예제입니다. `maskId`는 선택한 ID 중 하나입니다. 추가와 변경 권한이 필요합니다.

```sh
echo '[{"op":"group","ids":["photo","circle"],"maskId":"circle","newId":"portrait"}]' | node cli.ts apply -
node cli.ts export portrait.svg --id portrait
echo '[{"op":"ungroup","id":"portrait"}]' | node cli.ts apply -
```

## 채우기와 효과

같은 모양의 카드 두 장을 만들려면 첫 카드를 꾸민 뒤 복제하세요. 복사한 카드의 색이나 그림자를 바꿔도 원본은 유지됩니다.

1. 카드 하나를 선택하고 오른쪽 **채우기**에서 **단색**을 **선형**으로 바꾸세요. 각도 0°는 왼쪽에서 오른쪽으로, 90°는 위에서 아래로 색이 바뀝니다.
2. [정지점 추가](pdd/evidence/paints/gradient.png)를 누르면 가장 긴 구간의 가운데에 색이 생깁니다. 색상, 위치와 불투명도를 조절하세요. 위치는 앞뒤 정지점 사이에 입력합니다. 두 위치를 같게 하면 그 지점에서 색이 바로 바뀝니다.
3. **채우기** 옆의 더하기를 누르면 새 단색이 기존 색 위에 겹칩니다. 목록의 아래쪽 항목을 나중에 그립니다. 화살표로 순서를 바꾸고 눈 아이콘으로 색을 잠시 숨길 수 있습니다.
4. **모양 → 모서리별 반경**을 누르고 네 값을 입력하세요. **왼쪽 위 값으로 통일**을 누르면 네 모서리에 같은 값이 적용됩니다. **테두리**에서 선 두께와 위치를 정하고 **점선**을 고르면 길이와 간격을 바꿀 수 있습니다.
5. [효과](pdd/evidence/paints/panel.png) 옆의 더하기를 눌러 그림자를 추가합니다. X와 Y는 그림자의 가로와 세로 이동 거리입니다. 카드 전체를 흐리게 하려면 종류를 **흐림**으로 바꾸세요. 두 효과를 함께 쓰려면 하나를 더 추가합니다.

여러 레이어를 선택해 단색이나 공통 반경을 입력하면 기존 채우기 목록이나 모서리별 설정을 그 값으로 교체합니다. 개별 정지점과 효과는 한 레이어씩 편집하세요.

### 그림자까지 내보내기

프레임 이름을 선택하고 **내보내기**에서 PNG 또는 SVG를 고르세요. [선택 크기로 자르기](pdd/evidence/paints/crop.png)는 카드 바깥을 자릅니다. [효과 포함](pdd/evidence/paints/effects.png)은 바깥 선과 그림자, 흐림에 필요한 여백을 더합니다. 프레임 밖으로 나간 자식은 두 경우 모두 잘립니다. [PNG 배율](pdd/evidence/paints/export.png)을 바꾸면 저장할 픽셀 크기도 바뀝니다.

### CLI로 카드 꾸미기

첫 명령은 현재 문서에 [채우기와 효과 예제](../examples/paints.json)를 추가합니다. 문서마다 한 번만 실행하세요. 다음 두 명령은 노을 카드를 같은 크기로 자른 파일과 그림자를 포함한 파일로 각각 저장합니다.

```sh
node cli.ts apply examples/paints.json
node cli.ts export dusk.svg --id dusk --extent crop
node cli.ts export dusk-shadow.svg --id dusk --extent effects
```

**새벽** 카드의 정지점 위치를 55%로 지정할 때 CLI에는 0.55를 입력합니다. `--fills`와 `--effects`에는 유지할 항목까지 배열에 넣으세요. [속성 순서와 허용 범위](architecture.md#레이어-스타일과-출력-범위)를 참고하세요.

```sh
node cli.ts set dawn --fills '[{"type":"linear","angle":60,"stops":[{"offset":0,"color":"#132D52"},{"offset":0.55,"color":"#5B66A1"},{"offset":1,"color":"#FFBA8A"}]}]'
node cli.ts set dawn --corners '[32,8,32,8]' --strokeAlign outside --dash '[8,5]'
node cli.ts set dawn --effects '[{"type":"shadow","x":0,"y":8,"blur":6,"color":"#241438","opacity":0.4}]'
```

## Forma 디자인 편집

1. 문서명 메뉴에서 **Forma 디자인 열기**를 누르거나 서버 실행 후 [자체 시안](http://127.0.0.1:4173/?project=forma)을 엽니다. **기본 작업 열기**로 돌아옵니다. 저장을 마친 뒤 전환할 수 있습니다. 전환하면 실행 취소 기록이 초기화됩니다.
2. [편집기](pdd/evidence/library/editor.png), [디자인 시스템](pdd/evidence/forma/system.png), [CLI 공개 설정](pdd/evidence/forma/dark.png) 페이지의 레이어를 편집하세요. [projects/forma.json](../projects/forma.json)에 자동 저장됩니다. 최초 시안이 필요하면 수정 전에 JSON을 백업하세요.
3. 상단 **라이브러리**를 열거나 **디자인 시스템**에서 위쪽 라이트, 아래쪽 다크 견본의 채우기를 바꿉니다. 견본의 ID는 유지하세요. 두 곳에서 같은 색을 편집합니다. 문구와 자유 배치 좌표는 시안별로 저장합니다.

```sh
FORMA_PROJECT=forma node cli.ts list
FORMA_PROJECT=forma node cli.ts get token-light-accent
FORMA_PROJECT=forma node cli.ts export system.svg --page system
```

`FORMA_FILE`은 기본 작업, `FORMA_DESIGN_FILE`은 자체 시안의 경로를 지정합니다. 둘을 다른 파일로 지정하세요. `FORMA_PROJECT`와 `FORMA_COPY`는 함께 쓸 수 없습니다. 자체 시안이 없어도 기존 작업을 열 수 있습니다.

## 프로젝트 디자인 시스템

일반 작업과 사본에서 **라이브러리 → [라이브러리 만들기](pdd/evidence/project-library/intro.png)**를 누릅니다. 열어 보기만 하면 파일은 그대로 유지됩니다. 만들면 색상과 간격 등 토큰 16개, 주 버튼, 배지, 카드가 이 문서에 저장됩니다. 구버전 앱에서 열 계획이라면 만들기 전에 문서명 메뉴에서 **JSON 백업 다운로드**를 선택하세요.

1. **토큰 추가**에서 새 ID와 이름, 종류를 지정합니다. [별칭](pdd/evidence/project-library/alias.png)에서 같은 종류의 원본을 선택합니다. 예를 들어 `action`은 `accent`의 색상을 따릅니다. 원본을 바꾸면 별칭을 사용하는 항목도 바뀝니다. **직접 입력**을 선택하고 적용하면 현재 값을 유지하고 참조를 끊습니다.
2. 캔버스에서 레이어를 먼저 고르고 **라이브러리 → 토큰**을 엽니다. 아래에서 적용할 속성을 고르고 **선택에 연결**을 누릅니다. 같은 항목에서 **연결 해제**로 되돌립니다. 컴포넌트의 개별 속성은 **초기화**로 원래 정의를 따르게 합니다.
3. **컴포넌트 추가**로 이름과 속성별 토큰을 지정하거나 기존 컴포넌트를 복제합니다. [변형 추가](pdd/evidence/project-library/variant.png)에서 `compact-disabled`처럼 사용할 조합마다 ID를 등록하고 달라지는 속성만 고릅니다. **변경 적용**은 정의를 저장합니다. 변형은 시안의 상태를 나타냅니다. [전환 조건](#아이콘과-상태-전환)을 등록하면 미리보기에서 자동으로 바뀝니다.
4. [중첩 컴포넌트](pdd/evidence/project-library/nested.png)에서 하위 항목을 고르고 **중첩 추가**를 누른 뒤 문구와 변형을 지정합니다. 예를 들어 주 버튼에 배지를 추가하면 [카드 속 주 버튼](pdd/evidence/interactions/card.png)에도 배지가 생깁니다. 중첩을 제거하면 기존 자식은 현재 모양으로 분리됩니다.
5. 변형을 고르고 **페이지에 삽입**을 누릅니다. 기존 프레임은 **선택에 연결**을 사용합니다. 연결된 프레임에서 **선택에 변형 적용**으로 상태를 바꿉니다. [변형 초기화](pdd/evidence/project-library/mobile.png)는 중첩 항목의 기본 설정을 복원합니다. **선택 분리**는 연결된 하위 항목까지 현재 모습으로 남깁니다.
6. 목록 위에서 **라이트**, **다크**를 선택하면 연결된 색상과 출력에 반영됩니다. 이 설정은 문서에 저장되며 편집기 테마는 유지됩니다. JSON 백업에 정의와 연결이 포함됩니다.

### 트리 등록과 갱신

1. 레이어를 하나 선택하고 **라이브러리 → [트리 등록](pdd/evidence/sync/auto.png)**을 엽니다. 일반 프로젝트에서 처음 사용하면 먼저 **라이브러리 만들기**를 누릅니다.
2. ID와 이름을 지정하고 **원본 자동 반영**을 켠 채 **컴포넌트 등록**을 누릅니다. 한 번만 복사하려면 스위치를 끄세요. 숨긴 자식, 이미지, 텍스트, 배치와 기존 컴포넌트 연결을 함께 복사합니다. 프레임 외의 레이어와 기존 인스턴스는 투명 프레임으로 감쌉니다. 원본은 그대로 남습니다.
3. **페이지에 삽입**으로 인스턴스를 만듭니다. **라이브러리 → 컴포넌트 → 원본으로 이동**을 누른 뒤 원본의 너비나 문구를 바꾸세요. [인스턴스](pdd/evidence/sync/instances.png)와 다음 삽입에 반영됩니다. 위치와 직접 수정한 속성은 유지합니다. 원본에서 자식을 삭제하면 수정하지 않은 복사본도 사라지고 개별 수정한 자식은 연결을 풀고 남깁니다.
4. **자동 반영 해제**를 누르거나 원본 레이어를 삭제하면 마지막 정의와 인스턴스를 유지합니다. 이전에 등록한 트리의 연결을 시작하거나 원본을 바꾸려면 원본 레이어를 선택하고 **트리 등록 → 등록 대상**에서 기존 정의를 고른 뒤 **원본 자동 반영 → 트리 갱신**을 누르세요. 다른 프로젝트에서 가져온 트리는 이 문서의 같은 ID에 자동 연결되지 않습니다.

### 아이콘과 상태 전환

- **컴포넌트 → [아이콘 슬롯](pdd/evidence/interactions/transitions.png)**에서 시작과 끝 아이콘을 고르고 적용합니다. 프레임을 선택하고 라이브러리를 다시 열면 하단에서 해당 인스턴스의 아이콘을 교체할 수 있습니다. **숨김**은 자리도 비우고, **기본값**은 정의를 따릅니다. 정의에서 **슬롯 없음**을 선택하면 해당 슬롯과 개별 교체값을 없앱니다.
- 변형을 등록한 뒤 **전환 추가**를 누르고 출발 상태, 조건, 도착 상태를 고릅니다. 포인터 진입, 이탈, 누름, 놓기, 클릭과 50~60000ms 대기를 지원합니다. 같은 상태에서 조건이 겹치거나 대기만으로 순환하면 저장을 막습니다.
- 새 일반 라이브러리의 주 버튼은 누르면 눌림 상태가 되고 클릭하면 로딩 상태가 됩니다. 800ms 뒤 기본으로 돌아옵니다. [미리보기](pdd/evidence/interactions/play.png)에서 마우스, Tab과 Enter 또는 Space로 시험합니다. **상태 초기화** 또는 창 닫기로 시험 상태를 버립니다. PNG와 SVG는 저장한 상태를 출력합니다. 기존 정의에는 전환을 자동으로 추가하지 않습니다.

### 프로젝트 병합

원본 프로젝트에서 **JSON 백업 다운로드**를 누릅니다. 대상 프로젝트의 **라이브러리 → [병합](pdd/evidence/sync/merge.png)**에서 파일을 고릅니다. 라이브러리가 없는 대상은 **프로젝트 병합**으로 시작합니다.

- 전체 라이브러리 또는 컴포넌트 하나를 고릅니다. 선택한 정의가 참조하는 토큰과 별칭, 하위 컴포넌트도 가져옵니다.
- 같은 ID와 같은 내용은 재사용합니다. 내용이 다르면 `primary-2`처럼 새 ID를 부여하고 함께 가져오는 참조를 조정합니다. [예정 목록](pdd/evidence/interactions/mobile.png)을 확인한 뒤 **병합 적용**을 누르세요. 추가할 항목이 없으면 적용 버튼이 비활성화됩니다.
- 페이지와 기존 레이어는 유지됩니다. 원본과 대상은 독립된 사본이며 이후 수정은 자동으로 동기화되지 않습니다. 병합을 되돌리려면 창을 닫고 **실행 취소**를 누릅니다.

### 프로젝트 간 동기화

1. 변경을 받을 문서에서 **라이브러리 → 동기화**를 엽니다. 라이브러리가 없어도 연결할 수 있습니다. **원본 프로젝트**에서 기본 작업, Forma 디자인, 일반 프로젝트, 가져온 사본 중 하나를 선택합니다. 다른 로컬 JSON 파일은 [CLI](#동기화-cli)로 연결합니다.
2. **연결 범위**에서 전체 또는 컴포넌트 하나를 고릅니다. [예정 목록](pdd/evidence/sync/plan.png)에서 토큰, 별칭, 하위 정의와 변경되는 ID를 확인하고 **원본 연결**을 누릅니다. 같은 ID와 같은 내용으로 재사용한 정의는 기존 사용처에도 새 값이 적용됩니다. 같은 ID의 다른 정의에는 숫자를 붙입니다.
3. [연결됨](pdd/evidence/sync/connected.png)을 확인하고 **돌아가기**를 누릅니다. 서버는 0.75초마다 원본을 확인합니다. 연결된 문서가 바뀌면 편집기는 알림을 받아 입력과 저장이 끝난 뒤 변경을 반영합니다. **지금 동기화**로 즉시 반영할 수 있습니다. 외부 변경을 읽으면 해당 문서의 실행 취소 기록이 초기화됩니다.
4. [중단됨](pdd/evidence/sync/conflict.png)이 표시되면 대상에서 직접 수정한 정의를 되돌리거나 **연결 해제**로 현재 값을 유지하세요. 원본을 이동했다면 기존 위치로 복구하거나 연결을 해제하고 새 경로로 다시 연결하세요. [작은 화면](pdd/evidence/sync/mobile.png)에서도 하단 버튼은 고정됩니다.

한 대상에 원본 하나를 연결합니다. 여러 대상이 같은 원본을 따를 수 있습니다. 대상에서 원본으로 변경을 보내지 않습니다. 전체 연결에서 원본이 삭제한 정의는 대상에 남고 연결만 해제됩니다. 선택한 컴포넌트 자체가 없어지면 갱신을 멈춥니다. 대상의 페이지, 시안 모드와 인스턴스의 개별 값은 유지합니다.

연결은 대상 옆의 `파일명.library-sync`에 저장합니다. JSON 백업과 일회성 병합에는 외부 연결이 포함되지 않습니다. 서버와 감시 명령을 모두 종료하면 자동 반영이 멈추고 다시 실행하면 최신 저장값을 가져옵니다.

### 동기화 CLI

대상의 **CLI → 문서 조회, 라이브러리 변경**, 원본의 **문서 조회**를 켭니다. 대상에서 레이어가 추가되거나 삭제될 때는 해당 권한도 필요합니다. 원본 트리 자체를 CLI로 편집하면 원본의 라이브러리 변경 권한도 확인합니다.

`FORMA_FILE`은 변경을 받을 파일로 설정합니다. 원본의 `notice`를 연결하는 예시입니다. 전체 연결은 두 명령에서 `--component notice`를 생략합니다. 계획의 `revision`, `sourceRevision`을 순서대로 넣으세요.

```sh
node cli.ts library-sync plan source.json --component notice
node cli.ts library-sync link source.json --component notice --revision 대상값 --source-revision 원본값
node cli.ts library-sync status
node cli.ts library-sync watch
```

서버 없이 감시하려면 마지막 명령을 실행한 채 둡니다. Ctrl+C는 감시만 멈춥니다. 아래 두 작업은 각각 직전에 `status`로 확인한 `connection`과 `revision`을 사용합니다.

```sh
node cli.ts library-sync pull --connection 연결ID --revision 대상값
node cli.ts library-sync unlink --connection 연결ID --revision 대상값
```

트리 원본은 `node cli.ts components`의 `sources`에서 확인합니다. [등록, 해제 작업](architecture.md#라이브러리-동기화-api)을 `library-apply`로 보낼 수 있습니다.

### 일반 프로젝트 CLI

서버와 CLI의 `FORMA_FILE`에 같은 파일 경로를 지정하세요. **CLI**에서 **라이브러리 변경**을 켜고 **설정 저장**을 누르세요. 아래 [예제](../examples/project-library.json)는 라이브러리가 없는 기존 작업에 기본 구성과 별칭, 변형이 있는 혜택 카드를 등록합니다. 이미 만들었다면 `init`을 다시 실행할 수 없습니다.

```sh
node cli.ts tokens
rev=$(node cli.ts tokens | node -p "JSON.parse(require('node:fs').readFileSync(0,'utf8')).revision")
node cli.ts library-apply examples/project-library.json --revision "$rev"
node cli.ts components offer
node cli.ts tokens brand
```

다른 명령과 조합할 때는 [API 작업 형식](architecture.md#프로젝트-라이브러리-작업)을 사용하세요. `components`는 하위 정의, 변형, 상위 사용처와 프레임 ID를 반환합니다. 실제 인스턴스 값은 `node cli.ts get 레이어ID`로 확인합니다.

#### 상태 시험과 병합 명령

[신청 버튼 예제](../examples/interactive-button.json)는 일반 프로젝트의 기본 토큰을 사용합니다. 페이지 ID가 `home`인 문서에서 실행하세요. 현재 작업의 실제 ID는 `node cli.ts list`에서 확인합니다. `revision`은 작업마다 다시 읽어야 합니다.

```sh
forma_library_revision() { node cli.ts tokens | node -p "JSON.parse(require('node:fs').readFileSync(0,'utf8')).revision"; }
node cli.ts library-apply examples/interactive-button.json --revision "$(forma_library_revision)"
printf '%s\n' '[{"op":"insert","page":"home","id":"cta","component":"signup","text":"신청하기"},{"op":"icon","id":"cta","slot":"start","icon":"heart"}]' |
  node cli.ts library-apply - --revision "$(forma_library_revision)"
node cli.ts preview cta --events '[{"id":"cta","on":"click"},{"id":"cta","on":"delay","ms":800}]'
```

병합은 원본과 대상의 조회, 대상의 라이브러리 변경을 허용해야 합니다. 먼저 리비전 없이 계획을 읽고 대상의 `revision`, 원본의 `sourceRevision`을 모두 전달하면 저장됩니다. 전체 병합은 두 명령에서 `--component signup`을 생략합니다.

```sh
node cli.ts library-merge source.json --component signup
node cli.ts library-merge source.json --component signup --revision 대상값 --source-revision 원본값
```

## 라이브러리

1. **Forma 디자인 열기 → 라이브러리 → 토큰**에서 종류를 고르거나 ID, 이름을 검색합니다. [라이트와 다크 색상](pdd/evidence/library/tokens.png)은 각각 6자리 HEX를 입력합니다. 반경, 간격, 글꼴, 굵기, 모션, 표시 순서도 여기서 바꿉니다. **변경 적용**을 누르고 **로컬 저장됨**을 확인하세요. 사용처를 누르면 해당 컴포넌트가 열립니다.
2. [컴포넌트](pdd/evidence/library/components.png)에서 **주 버튼**을 선택합니다. 배경을 `accent`, 반경을 `radius-input`으로 바꾸고 미리보기를 확인한 뒤 적용하세요. 실제 내보내기 버튼과 시안 3곳에 반영됩니다. 연결된 프레임 ID를 누르면 해당 페이지로 이동합니다.
3. **복제해서 만들기**로 새 ID와 이름을 지정합니다. 토큰을 복제하면 같은 종류의 속성에서 선택할 수 있습니다. 컴포넌트는 **페이지에 삽입**으로 텍스트가 있는 프레임을 추가하거나 프레임을 먼저 고르고 **선택에 연결**을 누르세요. [좁은 화면](pdd/evidence/library/mobile.png)에서는 아래쪽 속성 영역을 스크롤합니다.
4. 연결된 속성은 정의를 따릅니다. 프레임을 따로 꾸미려면 **선택 분리**로 현재 모양을 유지하고 연결을 끊습니다. 사용처가 없는 사용자 정의만 **정의 삭제**로 지울 수 있습니다. 적용 전에는 **취소**, 적용 후에는 창을 닫고 **실행 취소**를 사용하세요.

자체 프로젝트의 편집기는 변경을 즉시 반영합니다. 다른 창은 저장 후 새로 고치세요. 시안과 내보내기는 라이트 값을 사용합니다. 색이나 크기 때문에 조작하기 어려우면 [기본 테마로 열기](http://127.0.0.1:4173/?project=forma&theme=default)로 마지막 빌드의 스타일을 사용해 수정하세요. `npm run design:tokens`는 현재 설정을 다음 빌드의 기본 CSS로 남길 때만 실행합니다. 라이브러리가 없는 기존 문서는 그대로 열립니다. 확장 속성을 모르는 구버전으로 돌아갈 때는 변경 전 백업을 사용하세요.

CLI에서 **문서 조회**로 ID, 연결과 리비전을 확인합니다. ID를 생략하면 전체 목록을 받습니다.

```sh
FORMA_PROJECT=forma node cli.ts tokens radius-input
FORMA_PROJECT=forma node cli.ts components primary
```

변경하려면 자체 프로젝트의 **CLI → 라이브러리 변경 → 설정 저장**을 선택하세요. 아래 명령은 실제 파일에서 반경을 12px로 바꿉니다. [작업 배열](architecture.md#라이브러리-api)을 파일로 저장한 경우 `-` 자리에 경로를 씁니다. 리비전이 다르면 최신 정의를 다시 읽고 변경 내용을 확인하세요.

```sh
rev=$(FORMA_PROJECT=forma node cli.ts tokens radius-input | node -p "JSON.parse(require('node:fs').readFileSync(0,'utf8')).revision")
printf '%s\n' '[{"op":"token","id":"radius-input","token":{"type":"radius","value":12}}]' |
  FORMA_PROJECT=forma node cli.ts library-apply - --revision "$rev"
```

## CLI 공개 설정

상단 **CLI**에서 **전체 허용**, **조회만**, **모두 끄기**를 선택하거나 필요한 스위치를 바꾸고 **설정 저장**을 누르세요. 새 설정은 다음 명령부터 적용됩니다. 명령 예시는 저장한 설정을 따릅니다. `node cli.ts tools`는 서버 없이 허용한 기능과 명령 이름을 JSON으로 보여 줍니다. 모두 꺼도 이 목록과 도움말은 볼 수 있습니다.

| 기능 | CLI 명령 |
| --- | --- |
| 문서 조회 | `list`, `get`, `preview`, `validate`, `tokens`, `components` |
| 라이브러리 변경 | `library-apply`, `library-merge`, `library-sync` |
| 페이지와 레이어 추가 | `page`, `add` |
| 속성과 배치 변경 | `set`, `layout` |
| 레이어 삭제 | `remove` |
| SVG 내보내기 | `export` |
| 버전 기록 | [`history`](#cli로-버전-관리하기) |
| 프로젝트 관리 | [`project`](#cli로-프로젝트-다루기) |
| 파일 가져오기와 복구 | `import`, `restore` |

[변경 계획](#cli-변경-계획-확인하기)은 **문서 조회**와 해당 편집 권한을 함께 켜야 합니다. 저장한 설정에 따라 [명령 예시](pdd/evidence/plan/plan.png)가 바뀝니다. 조회만 허용하면 계획과 적용이 모두 차단됩니다.

`apply`는 추가, 변경, 삭제 중 하나 이상을 켜면 나타납니다. 배열 안의 모든 작업을 검사합니다. 이동과 순서 변경은 **속성과 배치 변경**, 복제는 **문서 조회**와 **페이지와 레이어 추가**가 필요합니다. `set`으로 자식 목록을 통째로 바꾸려면 변경, 추가, 삭제가 모두 필요합니다. SVG 내보내기는 시안 내용을 읽고, 복구는 문서 전체를 교체할 수 있습니다. 가져오기와 복구는 원본 파일의 조회 설정도 확인합니다.

**프로젝트 관리**는 기본으로 꺼져 있습니다. 목록과 검사는 문서 조회, 새 문서와 이동용 파일 열기는 파일 가져오기와 복구 권한이 필요합니다. 다른 이름으로 저장할 때는 두 권한을 모두 켜세요. 이동용 파일 저장에는 문서 조회와 SVG 내보내기가 필요합니다. 목록에는 조회할 수 있는 문서만 나타납니다.

**라이브러리 변경**은 기본으로 꺼져 있습니다. 트리 등록에는 조회, 삽입과 새 중첩 레이어 생성에는 추가, 연결과 분리, 속성 연결과 변형 적용에는 변경, 정의나 아이콘 레이어 삭제에는 삭제 권한도 필요합니다. 일반 작업으로 견본이나 프레임 연결을 바꾸거나 라이브러리를 포함한 파일을 복구할 때도 라이브러리 변경 권한을 확인합니다. 설정은 각 문서 바로 옆의 `파일명.cli-access`에 저장합니다. 다른 파일이나 JSON 백업으로 복사되지 않습니다. 설정이 손상되면 CLI를 차단합니다. 기존 설정을 보존한 뒤 올바른 사본으로 복구하세요. 파일을 지우면 기본 허용 상태로 돌아갑니다.

이 설정은 로컬 Forma CLI 명령에 적용됩니다. 편집기와 [로컬 HTTP API](architecture.md#기능-api), 파일에 직접 접근하는 프로그램은 별개입니다. 신뢰하는 도구에서만 사용하세요. MCP 연결, 사용자별 인증, 원격 접속은 제공하지 않습니다.

## 인라인 텍스트 편집

1. 캔버스에서 텍스트를 더블클릭하세요. 선택한 뒤 Enter를 누르거나 오른쪽 **내용 편집**을 눌러도 됩니다. 처음에는 문구 전체가 선택됩니다.
2. 원하는 위치를 클릭하거나 방향키로 커서를 옮기세요. 드래그하거나 Shift와 방향키로 [일부를 선택](pdd/evidence/inline/edit.png)하세요. ⌘+V 또는 Ctrl+V로 붙여넣으면 서식 없이 선택한 부분을 바꿉니다.
3. 한글 조합 중 Enter를 눌러도 편집은 계속됩니다. 조합을 마친 뒤 Enter를 누르면 줄이 바뀝니다. 긴 글은 입력란 안에서 스크롤하세요.
4. [적용](pdd/evidence/inline/mobile.png)을 누르거나 입력란 바깥을 클릭하세요. ⌘+Enter 또는 Ctrl+Enter로도 적용합니다. **취소** 또는 Esc는 입력 전 문구로 돌아갑니다. 적용한 뒤 실행 취소 한 번으로 원문과 높이를 복원합니다.

입력 중 자동 줄 바꿈은 브라우저가 미리 보여 줍니다. 적용하면 아래 규칙으로 다시 계산해 캔버스와 내보내기에 반영합니다.

### 선택한 글자만 굵게

1. 텍스트를 더블클릭하고 굵게 바꿀 글자만 드래그하세요. 처음에는 전체가 선택돼 있습니다.
2. [굵게](pdd/evidence/inline/bold-mobile.png)를 누르거나 ⌘+B 또는 Ctrl+B를 누르세요. 입력란은 기본 굵기를 유지합니다. 도구 모음에서 선택한 문구의 굵기를 확인하세요. 다시 누르면 굵게 표시를 해제합니다.
3. **적용**하면 [해당 부분](pdd/evidence/inline/bold.png)에만 굵기가 반영됩니다. 같은 편집에서 문구도 고쳤다면 실행 취소 한 번으로 문구와 서식이 함께 돌아옵니다.

선택한 부분을 굵기 700 이상으로 맞춥니다. 모두 굵으면 레이어 기본 굵기로 돌아갑니다. 기본 굵기가 700 이상이면 해제 시 400을 씁니다. 서식 안에 글자를 넣으면 기존 굵기를 이어받습니다. 오른쪽 굵기 설정은 범위 서식이 없는 글자에 적용됩니다.

CLI에서 기본 예제의 첫 두 글자만 굵게 바꾸려면 다음과 같이 실행하세요.

```sh
node cli.ts set brand --text '신규 가입' --text-styles '[{"start":0,"end":2,"weight":700}]'
node cli.ts get brand
node cli.ts export title.svg --id brand
```

`--text-styles`는 범위 전체를 교체합니다. `start`는 첫 글자 위치, `end`는 마지막 글자 다음 위치입니다. 0부터 UTF-16 코드 단위로 세고 결합 이모지를 쪼개지 마세요. 굵기는 100~900 사이로 지정하고 범위는 겹치지 않게 시작 위치순으로 나열하세요. 작업 배열에서는 `props.textStyles`에 같은 배열을 넣습니다. 다른 문구로 교체할 때 범위를 생략하면 기존 서식이 지워집니다. 문구를 유지하고 범위 서식만 지우려면 `node cli.ts set brand --text-styles '[]'`를 실행하세요.

## 텍스트 줄 바꿈

텍스트를 선택하고 오른쪽 **텍스트 → 줄 바꿈**에서 **자동**을 고르세요. **높이 → 내용 맞춤**을 선택하면 줄 수에 따라 상자가 늘어납니다. 세로 오토 레이아웃에서 텍스트 너비를 **채우기**, 부모 높이를 **내용 맞춤**으로 두면 프레임을 좁힐 때 다음 버튼이 내려가고 넓힐 때 올라옵니다.

- **수동**은 기본값입니다. Enter로 넣은 줄바꿈만 표시합니다. 자동에서도 직접 넣은 개행과 빈 줄은 유지됩니다. 편집창에서 Esc로 취소할 수 있습니다.
- **자동**은 공백을 기준으로 줄을 나눕니다. 한 줄보다 긴 단어나 URL은 글자소 사이에서 나눕니다. 자동으로 나눈 줄은 원문에 추가하지 않습니다. 높이가 부족하면 상자 밖의 글이 잘리고 패널에 필요한 높이가 표시됩니다.
- 자동 모드의 영문은 Inter 또는 Space Grotesk, 한글은 Pretendard로 표시합니다. 시스템 서체를 고른 경우 자동 모드에서는 전체 문구에 Pretendard를 사용합니다. 수동으로 돌아가면 선택한 서체를 다시 씁니다. 이모지와 일부 특수 문자의 모양은 기기에 따라 달라집니다.
- 오토 레이아웃의 **줄 바꿈**은 자식 레이어를 다음 행이나 열로 옮깁니다. 텍스트 안에서 줄을 나누려면 텍스트를 선택하세요.

[카드 예제](../examples/auto-layout.json)를 추가한 뒤 다음 명령으로 확인할 수 있습니다.

```sh
node cli.ts set plan-feature-2 --text-wrap word --height-mode hug
node cli.ts list
node cli.ts get plan-feature-2
node cli.ts set plan-feature-2 --text-wrap manual
```

`add text`와 `set`은 `--text-wrap word` 또는 `--text-wrap manual`을 받습니다. `apply`는 다음처럼 씁니다.

```json
[{"op":"set","id":"plan-feature-2","props":{"textWrap":"word","heightMode":"hug"}}]
```

`list`는 자동 모드의 기본 표시 서체 `displayFont`, 줄 수 `lineCount`, 높이 부족 여부 `textClipped`를 보여 줍니다. `get`은 원문과 저장 속성을 반환합니다. 자동 모드가 보이는 SVG에는 한글 글꼴이 포함되어 약 2.75MB가 추가됩니다.

## 오토 레이아웃

프레임이나 그룹을 선택하고 **Shift+A**를 누르거나 오른쪽 **오토 레이아웃**의 +를 누르세요. 자식들의 중심점 분포를 보고 배치 방향과 간격을 추정하며, 기존 자식 순서로 정렬합니다. 해제하면 마지막 배치가 남습니다. 이전 자유 배치로 복원할 때는 실행 취소를 사용하세요.

- **새 프레임으로 묶기**는 같은 부모의 레이어를 Shift+클릭으로 함께 선택한 뒤 Shift+A를 누릅니다. 가로는 왼쪽부터, 세로는 위에서부터 배치합니다. 단일 도형이나 텍스트도 감쌀 수 있습니다.
- **크기**는 너비와 높이별로 정합니다. 부모 프레임에서 내용 맞춤을 선택하면 자식 크기와 여백으로 크기를 결정합니다. 자식의 채우기는 주축에서 남은 공간을 나눠 쓰고 반대 축에서 사용 가능한 공간을 채웁니다. 크기를 직접 조절하면 해당 축이 고정됩니다.
- **배치**는 9점 정렬, 항목 간격, 균등 분배, 전체 패딩 또는 방향별 패딩으로 조절합니다. 가로 배치의 줄 바꿈을 켜면 너비가 부족할 때 다음 줄로 넘어갑니다. 너비가 내용 맞춤일 때는 최대 너비에 도달하면 줄을 바꿉니다. 최대 너비를 지정하지 않으면 한 줄로 늘어납니다.
- **순서**는 캔버스에서 드래그하거나 주축 방향키로 조정합니다. 자동 배치에 참여하는 항목의 X와 Y는 계산값입니다. 직접 위치를 지정하려면 오른쪽에서 **절대 위치**를 켭니다.
- 숨긴 항목과 절대 위치 항목은 간격, 배분, 부모 크기 계산에서 제외합니다. 잠긴 항목도 부모의 레이아웃 계산에 참여합니다. 공간이 모자라면 고정 크기를 유지하므로 프레임 밖이 잘릴 수 있습니다.
- 같은 축에서 부모가 내용 맞춤이고 자식이 채우기라면 순환 계산을 피하기 위해 자식에 설정한 최소 크기를 사용합니다. 설정하지 않은 축은 1px입니다. 모든 자식이 채우기라면 부모 크기를 고정하는 편이 좋습니다.

![중첩된 오토 레이아웃 카드](proof/auto-layout.png)

### 그리드와 세로 줄 바꿈

한 줄에 놓을 카드 수가 정해져 있으면 **그리드**를 선택하세요. 목록의 높이가 정해져 있으면 **세로 → 줄 바꿈**을 켜세요.

| 배치 | 설정 | 다음 줄의 시작점 |
| --- | --- | --- |
| 그리드 | **열 수**는 기본 2개이며 1~100 사이의 정수입니다. 카드 너비를 **채우기**로 바꾸면 빈 칸이 있어도 마지막 행의 카드는 위 카드와 너비가 같습니다. | 한 행을 채우면 가장 높은 카드 아래에 **행 간격**을 두고 다음 행을 시작합니다. |
| 세로 줄 바꿈 | 부모 높이를 **고정**으로, 항목 높이를 **고정** 또는 **채우기**로 정하세요. 부모 높이를 바꾸는 세로 고정점인 **양쪽**, **비율**은 해제하세요. | 다음 항목과 행 간격이 남은 높이를 넘으면 가장 넓은 항목 오른쪽에 **열 간격**을 두고 새 열을 시작합니다. |

그리드에서 고정 너비나 최소 너비가 칸보다 크면 이웃 카드와 겹칠 수 있습니다. 열 수를 줄이거나 카드 너비와 제한을 조정하세요. 그리드에서는 일반 줄 바꿈과 균등 분배를 적용하지 않습니다. 카드를 끌거나 좌우 방향키로 순서를 바꾸세요. 세로 목록에서는 위아래 방향키를 씁니다.

[그리드 예제](../examples/grid.json)를 한 번 추가하고 **그리드 예제** 페이지를 여세요. 너비 360px에서 양옆 패딩 12px씩과 열 간격 두 곳의 24px를 빼면 한 열은 104px입니다. 세로 목록은 높이 46px인 항목 두 개와 간격 8px가 100px에 딱 맞아 셋째부터 다음 열로 넘어갑니다.

```sh
node cli.ts apply examples/grid.json
node cli.ts layout cards --direction grid --columns 3 --column-gap 12 --row-gap 8
node cli.ts layout stack --direction vertical --column-wrap true --row-gap 8 --column-gap 12
node cli.ts get cards
```

`--column-gap`과 `--row-gap`을 지정하지 않은 축은 `--gap`을 따릅니다. 가로 줄 바꿈은 `--wrap`, 세로 줄 바꿈은 `--column-wrap`으로 각각 켜고 끕니다.

### CLI 예제

현재 문서에 중첩 프레임을 담은 새 페이지를 추가합니다. README에서 이미 카드 예제를 추가했다면 첫 명령을 건너뛰세요. 동일한 ID로 다시 추가할 수 없습니다.

```sh
node cli.ts apply examples/auto-layout.json
node cli.ts layout plan --direction vertical --gap 16 --padding 28
node cli.ts set plan --height-mode hug --padding-bottom 36
node cli.ts set plan-action --width-mode fill
node cli.ts layout plan-header --direction horizontal --align-items center --justify space-between
node cli.ts get plan
node cli.ts export designs/plan.svg --id plan
```

| 설정 | CLI 값 | JSON 속성 |
| --- | --- | --- |
| 방향과 해제 | `--layout horizontal`, `vertical`, `grid`, `none` | `layout` |
| 그리드 | `--columns 3 --column-gap 12 --row-gap 8` | `columns`, `columnGap`, `rowGap` |
| 세로 줄 바꿈 | `--column-wrap true` | `columnWrap` |
| 가로 줄 바꿈 | `--gap 12 --wrap true --row-gap 8` | `gap`, `wrap`, `rowGap` |
| 패딩 | `--padding 16 --padding-top 8` | `padding`, `paddingTop`, `paddingRight`, `paddingBottom`, `paddingLeft` |
| 주축 정렬 | `--justify start`, `center`, `end`, `space-between` | `justify` |
| 반대 축 정렬 | `--align-items start`, `center`, `end` | `alignItems` |
| 크기 | `--width-mode fixed --height-mode hug` | `widthMode`, `heightMode`에 `fixed`, `hug`, `fill` |
| 최소와 최대 너비 | `--min-w 60 --max-w 100` | `minW`, `maxW` |
| 최소와 최대 높이 | `--min-h 24 --max-h 48` | `minH`, `maxH` |
| 자유 배치 | `--absolute true` 또는 `false` | `absolute` |

`layout ID --direction …`은 `set ID --layout …`과 같습니다. 일괄 작업에서는 `{"op":"set","id":"plan","props":{"layout":"vertical","gap":16}}` 형식을 씁니다. 패딩 전체를 다시 지정하면 기존 방향별 설정이 지워지고 같은 명령에 포함된 방향별 값이 우선합니다. 기본 줄 간격은 항목 간격과 같습니다. CLI에서 기존 채우기 너비를 고정하려면 `--width-mode fixed --w 240`처럼 모드를 함께 지정하세요.

## 크기 제한

레이어를 선택하고 오른쪽 너비와 높이 아래의 **크기 제한**을 펼치세요. 최소 너비, 최대 너비, 최소 높이, 최대 높이에 1~50000px 사이의 값을 입력합니다. Enter 또는 포커스 이동으로 적용하고 Esc로 취소합니다. 제한을 해제하려면 해당 칸을 비우고 Enter를 누르세요. 최소가 최대보다 크면 저장하지 않습니다.

- **고정**은 지정한 범위에서 크기를 조절합니다. 제한을 지우면 마지막 크기가 남습니다. 직전 크기로 돌아가려면 실행 취소를 사용하세요.
- **내용 맞춤**은 계산한 크기에 제한을 적용합니다. 자동 줄 바꿈 텍스트가 최대 높이 때문에 잘리면 최대 높이를 늘리거나 해제하세요.
- **채우기**는 한계에 도달한 항목을 빼고 남은 공간을 다시 나눕니다. 모든 항목이 최대에 도달한 경우 정렬 설정으로 빈 공간을 배치합니다. 최소 크기의 합이 너무 크면 패널에서 패딩 안쪽을 얼마나 넘는지 확인하세요. 가로 오토 레이아웃에서 줄 바꿈을 켜면 각 행에서 따로 배분합니다.

[크기 제한 예제](../examples/size-limits.json)를 이미 추가했다면 첫 명령을 건너뛰세요. **크기 제한 예제** 페이지에서 이전 버튼과 계속 버튼의 너비는 처음에 100px, 208px입니다. 최대 너비를 해제하면 154px씩 나눠 씁니다.

```sh
node cli.ts apply examples/size-limits.json
node cli.ts get actions
node cli.ts set back-btn --max-w none
node cli.ts set back-btn --min-w 60 --max-w 100 --min-h 24 --max-h 48
node cli.ts set category --max-w none --min-w 220
node cli.ts list
node cli.ts get consent
```

마지막 설정으로 약관 설명이 88px가 되어 세 줄로 바뀝니다. `list`는 지정한 제한과 넘치는 부모의 `overflow.x`, `overflow.y`를 px로 보여 줍니다. 넘침은 문서에 저장하지 않습니다.

`add`, `set`에서 제한을 설정할 수 있습니다. `set`에서 `none`을 주거나 `apply`에서 `null`을 주면 해당 제한만 지웁니다. 예를 들어 다음 작업 배열은 약관 제목의 최소 너비를 해제하고 최대 너비를 100px로 되돌립니다.

```json
[{"op":"set","id":"category","props":{"minW":null,"maxW":100}}]
```

## 고정점과 반응형 미리보기

1. 프레임이나 그룹 안의 자식 레이어를 선택하세요. 오토 레이아웃에 참여 중이라면 먼저 **절대 위치**를 켭니다.
2. 오른쪽 **고정점**에서 가로와 세로를 따로 지정하세요. 기준은 부모의 바깥 경계입니다. 직접 이동하거나 크기를 바꾸면 편집한 축의 기준만 갱신합니다.
3. 시험할 프레임을 선택한 뒤 상단 **미리보기**를 누르세요. 자식을 선택하면 가장 가까운 상위 프레임을 엽니다. 해당 프레임이 없으면 페이지에서 보이는 첫 최상위 프레임을 사용합니다.
4. 너비와 높이로 1~50000px을 시험하세요. 높이를 비우면 기존 높이 규칙을 유지합니다. 크기 제한까지 적용한 결과가 입력란 옆에 표시됩니다. **초기화**는 처음 크기로 돌아갑니다. Esc나 닫기는 변경을 버립니다.
5. **크기 적용**을 누르면 바꾼 축을 고정 크기로 전환해 한 번 저장합니다. 실행 취소로 되돌릴 수 있습니다. 잠긴 프레임은 미리보기만 가능합니다.

| 고정점 | 부모 크기가 바뀔 때 | CLI 값 |
| --- | --- | --- |
| 시작 | 왼쪽 또는 위쪽 여백을 유지합니다. | `start` |
| 끝 | 오른쪽 또는 아래쪽 여백을 유지합니다. | `end` |
| 양쪽 | 두 여백을 유지하도록 크기를 바꿉니다. | `both` |
| 중앙 | 부모 중심과 자식 중심 사이의 거리를 유지합니다. | `center` |
| 비율 | 부모 크기 비율만큼 위치와 크기를 바꿉니다. | `scale` |
| 기본 | 해당 축의 고정점을 지우고 현재 배치를 남깁니다. | `none` |

최소와 최대 크기가 우선입니다. 양쪽은 시작 여백을, 비율은 환산한 시작 위치를 유지하므로 끝부분이 잘릴 수 있습니다. 양쪽이나 비율을 선택하면 같은 축의 내용 맞춤을 끕니다. 내용 맞춤을 다시 선택하면 해당 축의 양쪽 또는 비율 고정이 풀립니다. 오토 레이아웃에 참여하면 두 축의 고정점을 지웁니다.

### CLI로 시험하기

[반응형 예제](../examples/responsive.json)를 한 번 추가하고 **반응형 예제** 페이지의 **가입 화면**을 선택하세요. 390px에서 430px로 넓히면 닫기 버튼의 X가 350에서 390으로 바뀝니다. 300px로 좁히면 약관 카드의 너비는 260px, 설명은 세 줄입니다.

```sh
node cli.ts apply examples/responsive.json
node cli.ts set nav-close --pin-x end
node cli.ts set signup-btn --pin-x both --pin-y end
node cli.ts preview signup-screen --w 430 --h 400
node cli.ts preview signup-screen --w 300
node cli.ts export trial.svg --id signup-screen --w 430 --h 400
```

`preview`는 현재 `revision`과 계산한 `frame`을 반환합니다. `preview`와 시험 크기를 지정한 SVG 출력은 문서가 없으면 중단하며 원본을 저장하지 않습니다. 실제로 적용할 때는 `node cli.ts set signup-screen --w 430 --h 400`을 실행하세요. 앞서 확인한 리비전을 `--revision`으로 함께 주면 다른 편집이 있었을 때 중단합니다. 내용 맞춤이나 채우기인 축을 직접 지정하려면 `--width-mode fixed` 또는 `--height-mode fixed`도 지정하세요.

`add`, `set`은 `--pin-x`, `--pin-y`를 받습니다. `list`로 모드를, `get`으로 저장된 기준까지 조회합니다. 기준은 자동으로 계산합니다. 가로 고정만 해제하려면 `node cli.ts set nav-close --pin-x none`을 실행하세요. `apply`에서는 `pinX`, `pinY`를 사용하고 해제할 축에 `null`을 줍니다.

```json
[{"op":"set","id":"signup-btn","props":{"pinX":"both","pinY":null}}]
```

## Codex와 함께 쓰기

프로젝트 폴더를 열고 Codex에 이렇게 요청하세요.

> node cli.ts list로 현재 페이지를 확인해 줘. 새 페이지에 390×844 회원가입 시안을 만들어 줘. examples/login.json의 작업 형식을 참고해서 제목, 입력창, 버튼을 각각 편집할 수 있는 레이어로 나누고 apply로 한 번에 저장해 줘. 기존 페이지를 유지하고 새 프레임을 SVG로 내보내 줘.

편집기를 열지 않아도 프로젝트 폴더에서 CLI를 실행할 수 있습니다. 아래 명령으로 예제를 추가한 뒤 편집기 왼쪽에서 **모바일 로그인**을 선택하세요. 같은 문서에 예제를 다시 추가하면 ID가 중복되어 저장되지 않습니다.

```sh
node cli.ts apply examples/login.json
node cli.ts get welcome
node cli.ts set welcome --text '어서 오세요' --fontSize 30
node cli.ts set submit-bg --fill '#20232B'
node cli.ts export designs/login.svg --id login
```

![CLI로 만든 로그인 시안](mobile.png)

### 명령과 좌표

`node cli.ts --help`는 작업별 사용법을, `node cli.ts tools`는 현재 문서에서 허용한 명령을 보여 줍니다.

아래 예시는 기본 랜딩 페이지가 있는 문서에서 시작합니다. 같은 프로필 ID를 재사용하지 마세요. SVG 출력은 지정한 경로에 쓰므로 보존할 파일과 이름이 겹치지 않는지 확인하세요.

```sh
node cli.ts --help
node cli.ts list
node cli.ts get desktop
node cli.ts page '프로필' --id profile
node cli.ts add frame --page profile --id phone --name '프로필' --w 390 --h 844
node cli.ts add text --parent phone --id heading --text '내 프로필' --x 24 --y 60
node cli.ts set heading --weight 700 --fill '#212431'
node cli.ts export designs/profile.svg --page profile
node cli.ts remove heading
```

- `list`에서 문서의 최신 `revision`과 ID를 확인합니다. 편집 명령에 `--revision 값`을 넣으면 그 사이 파일이 바뀌었을 때 작업을 거부합니다.
- `apply 파일.json` 또는 `apply -`로 JSON 작업 배열을 읽습니다. 예제는 [login.json](../examples/login.json)에 있습니다. 순서대로 임시 문서에 적용하고 전체 검증에 성공하면 한 번 저장합니다.
- 작업은 `page`, `add`, `set`, `remove`, `move`, `duplicate`, `reorder`, `group`, `ungroup`, `boolean`, `reparent`, `copyToPage`입니다. 레이어 유형은 `frame`, `group`, `rect`, `ellipse`, `line`, `text`, `image`, `path`입니다. 부모를 지정하지 않으면 지정한 페이지 또는 첫 페이지에 추가합니다.
- 좌표 `x`, `y`는 부모 왼쪽 위 기준이며 너비와 높이는 `w`, `h`입니다. 색은 `#RRGGBB` 또는 `none`, 불투명도는 0~1입니다. 속성 목록과 기본값은 [model.ts](../src/model.ts)를 참고하세요.
- 프레임은 바깥 내용을 잘라냅니다. 그룹 크기만 바꿔도 내부 요소가 자동으로 늘어나지는 않습니다.

### CLI 변경 계획 확인하기

**먼저 `plan`으로 확인하세요.** 기존 `apply`는 바로 저장합니다. 프레임 크기를 시험하는 `preview`와 작업 배열의 결과를 확인하는 `plan`은 별도 명령입니다. `--dry-run`은 지원하지 않습니다.

1. 기본 예제에서 `node cli.ts list --page home --parent header --type text --name Work`를 실행하세요. 페이지 ID, 직계 부모 ID, 유형과 이름이 모두 일치하는 레이어를 찾습니다. 이름은 대소문자까지 일치해야 합니다. 필요한 조건만 지정해도 됩니다. 최상위 레이어의 부모 ID는 페이지 ID입니다.
2. 아래 작업을 `plan-ops.json`으로 저장하세요. 첫 작업은 Work의 글자색을 바꾸고 다음 작업은 About을 복제합니다.
3. `node cli.ts plan plan-ops.json --revision 기준값`에서 기준값에 조회한 `revision`을 넣으세요. 기준값을 생략하면 현재 파일에서 계획합니다. 출력에서 대상과 좌표, 경고를 확인하세요.
4. 저장하려면 `node cli.ts apply plan-ops.json --revision 기준값 --plan 계획ID`에 계획의 `baseRevision`과 `planId`를 넣으세요. 표준 입력을 쓰려면 두 명령 모두 파일명 대신 `-`를 사용합니다.

```json
[
  {"op":"set","id":"work","props":{"fill":"#5544DD"}},
  {"op":"duplicate","id":"about"}
]
```

| 결과 | 확인할 값 |
| --- | --- |
| `baseRevision`, `planId` | 기준 파일과 작업, 결과를 확인하는 값입니다. 작업 순서와 JSON 키 순서를 유지하세요. 공백과 줄바꿈은 달라도 됩니다. |
| `changed`, `direct`, `reflowed` | 작업 순서별 반환 ID, 최종 값이 직접 바뀐 ID, 간접적으로 위치나 크기 또는 순서가 바뀐 ID입니다. |
| `changes` | ID별 `before`와 `after`입니다. 추가 전과 삭제 후는 `null`입니다. 부모 기준 `x`, `y`, 문서 기준 `documentX`, `documentY`, 형제 순서 `index`를 확인하세요. 자손은 별도 항목이며 이미지 원본 대신 `imageHash`를 표시합니다. |
| `warnings` | 새로 생기거나 크기가 달라진 자동 배치 넘침 `overflow`와 자동 줄 바꿈 문구 잘림 `text_clipped`을 픽셀 단위로 알립니다. |
| `applied`, `revision` | 계획은 `false`와 기준 리비전, 계획을 지정한 적용은 `true`와 저장한 리비전을 반환합니다. |

`plan`은 문서와 수정 시각을 유지하며 계획 파일을 만들지 않습니다. 같은 기준 파일과 작업 배열을 쓰면 자동 발급한 자손 ID까지 재현됩니다. `--revision`만 주면 작업 배열 변경을 확인할 수 없으므로 검토한 계획을 적용할 때는 두 값을 함께 지정하세요.

`plan`과 `apply`가 실패하면 표준 오류에 JSON을 출력하고 종료 코드 1을 반환합니다. 작업 오류는 `operation`이 1부터 시작하는 순번이며 `action`, `target`, `error`로 원인을 찾습니다. `code`가 `conflict`이면 다시 조회하고 새 계획을 확인하세요. 잘못된 옵션이나 실패한 작업은 저장하지 않습니다.

### 레이어 일괄 편집

아래 예시는 기본 시안의 제목을 복제한 뒤 오른쪽으로 12px, 아래로 24px 더 옮기고 한 칸 뒤로 보냅니다. 배열을 `edits.json`에 저장하고 `node cli.ts apply edits.json`을 실행하세요. 같은 문서에서 다시 실행할 때는 새 ID를 지정하세요.

```json
[
  {"op":"duplicate","id":"title","newId":"title-copy"},
  {"op":"move","id":"title-copy","dx":12,"dy":24},
  {"op":"reorder","id":"title-copy","delta":-1}
]
```

- `duplicate`는 같은 부모 안에 복제합니다. `newId`를 생략하면 자동으로 발급합니다. 자식은 각각 새 ID를 받습니다. 결과의 `changed`에는 작업 순서대로 대상 ID가 나오며 복제 작업에는 복제본의 ID가 나옵니다.
- `move`는 현재 위치에서 이동할 거리 `dx`, `dy`를 둘 다 받습니다. 자동 배치에 참여하는 항목은 드래그와 같은 규칙으로 순서를 바꿉니다. `reorder`의 `delta`는 앞으로 한 칸이면 1, 뒤로 한 칸이면 -1입니다.
- 잠금을 풀 때는 `{"op":"set","id":"title","props":{"locked":false}}`처럼 잠금만 변경하세요. 다른 속성은 다음 작업에서 수정합니다.
- 각 작업의 결과가 유효해야 합니다. 오류에 작업 번호 3과 `title-copy`가 표시되면 배열의 세 번째 작업에서 해당 ID를 확인하세요. 실패한 배열은 앞의 변경도 저장하지 않습니다.

### 여러 레이어를 CLI로 편집하기

기본 예제에서 아래 배열을 `multi.json`에 저장하고 `node cli.ts apply multi.json`을 실행하세요. 두 메뉴를 묶고 16px 옮긴 뒤 그룹을 풀어 글자색을 변경합니다.

```json
[
  {"op":"group","ids":["work","about"],"newId":"nav-pair","name":"메뉴"},
  {"op":"move","id":"nav-pair","dx":16,"dy":0},
  {"op":"ungroup","id":"nav-pair"},
  {"op":"set","ids":["work","about"],"props":{"fill":"#5544DD"}}
]
```

- `set`, `move`, `duplicate`, `reorder`, `remove`는 `id` 대신 `ids`를 받습니다. 같은 부모의 표시된 잠금 해제 레이어 두 개 이상을 지정하세요. 여러 항목의 자식 목록을 한 번에 교체할 수 없습니다.
- [도형 연산](#도형-연산) `boolean`은 `ids`, `mode`, 선택 사항인 `newId`를 받습니다.
- `group`은 `ids`, 선택 사항인 `newId`, `name`, [마스크 도형](#마스크-만들기) `maskId`를 받습니다. 변경과 추가 권한이 필요합니다. `ungroup`은 그룹의 `id`를 받으며 변경과 삭제 권한이 필요합니다.
- 다중 복제는 `{"op":"duplicate","ids":["work","about"],"newIds":["work-copy","about-copy"]}`처럼 씁니다. `newIds`를 생략하면 자동 발급합니다. 새 ID는 문서의 형제 순서로 대응합니다. `changed`에는 복제본, 새 그룹 또는 해제한 자식의 ID가 작업 순서대로 나옵니다.

[정렬과 간격](#스냅과-가이드-사용하기) 결과는 부모 기준 좌표로 적용합니다. [검증 예제](pdd/editing.md#f07)에서 너비 40인 세 항목의 X가 0, 70, 200이면 가운데 항목만 옮깁니다. 작업 배열은 `[{"op":"set","id":"b","props":{"x":100}}]`입니다. CLI에서 좌표를 지정할 때는 화면 스냅이 적용되지 않습니다.

### CLI로 레이어 옮기기

기본 예제에서 아래 배열을 `tree.json`에 저장하고 `node cli.ts apply tree.json`을 실행하세요. 연락 버튼을 헤더에서 데스크톱 프레임으로 꺼낸 뒤 새 페이지에 복사합니다.

```json
[
  {"op":"reparent","id":"contact","parent":"desktop","index":1},
  {"op":"page","id":"buttons","name":"버튼"},
  {"op":"copyToPage","id":"contact","targetPage":"buttons"}
]
```

- 두 작업 모두 `id` 하나 또는 같은 부모의 `ids` 배열을 받습니다. `page`를 지정하면 출발 페이지를 확인합니다.
- `reparent`의 `parent`에는 같은 페이지의 프레임, 그룹 또는 페이지 자체의 ID를 씁니다. 이동할 항목을 뺀 뒤 남은 자식을 0부터 세어 `index`를 지정하세요. 자식 수와 같은 값은 맨 끝입니다. 변경 권한이 필요합니다.
- `copyToPage`의 `targetPage`에는 다른 페이지 ID를 씁니다. `index`를 생략하면 맨 끝에 추가합니다. 복사한 자손까지 새 ID를 받습니다. `changed`에서 새 최상위 ID를 확인하세요. 조회와 추가 권한이 필요합니다. 라이브러리 연결을 추가하면 라이브러리 변경 권한도 필요합니다.
- 잘못된 부모, 페이지, 순서나 권한이 있으면 배열 전체를 저장하지 않습니다.

## 저장과 복구

기본 문서는 `designs/workspace.json`입니다. 서버 시작이나 조건 없는 `list`, `get`은 기본 문서가 없으면 예제를 생성합니다. 조건을 넣은 `list`와 `plan`은 없는 문서를 만들지 않습니다. 파일이 있는지만 검사할 때는 `validate`를 쓰세요. 다른 작업 경로를 쓸 때는 서버와 CLI에 같은 경로를 지정하세요.

```sh
FORMA_FILE=designs/second.json PORT=4174 npm start
# 다른 터미널에서
FORMA_FILE=designs/second.json node cli.ts list
```

- 기존 버전 1 파일은 그대로 열립니다. 구버전은 지원하지 않는 속성(`minW`, `maxW`, `minH`, `maxH`, `textWrap`, `pinX`, `pinY`, `pinBaseX`, `pinBaseY` 등)이 있으면 문서를 거부합니다. `textWrap`은 값이 `manual`이어도 속성이 남습니다. 구버전과 함께 쓴다면 여러 채우기, 개별 반경, 선 위치, 점선, 효과나 배치 설정을 적용하기 전에 JSON을 백업하세요. 구버전에서 열 때는 설정 전 백업을 복사한 뒤 그 사본의 경로를 `FORMA_FILE`로 지정하세요.
- 서버는 127.0.0.1에서만 수신합니다. 같은 컴퓨터에서 접근할 수 있는 개인용 서버이며 별도 사용자 인증은 없습니다.
- 편집기는 파일 변경 알림을 받으면 현재 문서의 리비전을 확인합니다. 알림을 놓쳐도 약 1.3초마다 다시 확인합니다. 입력하거나 드래그하는 동안에는 갱신을 미룹니다. 저장하지 않은 편집이 있으면 먼저 저장하거나 충돌을 해결하세요. 외부 변경을 반영하면 실행 취소 기록을 초기화합니다. 외부 편집 전 상태를 남기려면 문서명 메뉴에서 **버전 기록**을 여세요.
- 편집 중 원본이 바뀌면 저장을 멈춥니다. **충돌 비교**에서 먼저 저장한 파일과 내 초안을 확인하세요. 두 문서가 자동으로 합쳐지지는 않습니다.
- 업로드 이미지 한 장은 최대 10MB, 문서는 최대 32MB입니다. 업로드한 이미지는 문서에 포함됩니다. 기본 예제의 매듭 이미지는 프로젝트의 `examples/knot.png`를 참조합니다.
- 브라우저 편집은 데스크톱 기준입니다. 좁은 창에서는 일부 패널이 숨겨집니다.

### 버전 비교와 복원

1. AI에 수정을 맡기기 전에 문서명을 누르고 [버전 기록](pdd/evidence/history/history.png)을 엽니다. ‘AI 편집 전’처럼 이름을 입력하고 **현재 버전 보관**을 누르세요. 시안은 그대로 유지됩니다.
2. 편집이 끝나면 같은 창에서 보관한 버전을 선택합니다. [비교 화면](pdd/evidence/history/compare.png)의 왼쪽은 현재 파일, 오른쪽은 선택한 버전입니다. 두 과거 시안을 비교하려면 왼쪽 **기준**을 바꾸세요.
3. 오른쪽 시안으로 돌아가려면 **이 버전 복원**을 누르세요. 확인 화면에서는 지금 파일에서 바뀔 내용을 다시 보여 줍니다. **복원 확정**을 누르면 현재 내용을 **복원 직전**으로 보관한 뒤 선택한 시안을 엽니다. 비교 중에 다른 편집자가 먼저 저장했다면 창을 닫고 최신 파일에서 다시 비교하세요.

복원을 되돌리려면 **버전 기록 → 복원 직전**에서 해당 시각의 기록을 선택하세요. 복원하면 편집기의 실행 취소 기록은 비워집니다.

**두 탭에서 동시에 저장했다면** [충돌 비교](pdd/evidence/history/conflict.png)에서 두 문구를 대조하세요. 내 초안을 쓰려면 오른쪽의 **저장하지 못한 초안**을 복원합니다. 먼저 저장한 시안을 유지하려면 비교 창을 닫고 **파일 다시 열기**를 누르세요. 두 사본 모두 목록에 남습니다. 보관에 실패했거나 충돌 후 더 편집했다면 **현재 작업 백업**으로 초안을 내려받은 뒤 파일을 다시 여세요.

**보관 위치와 용량**은 문서마다 따로 관리합니다. `work.json`의 기록은 같은 폴더의 `work.json.history`에 남습니다. 다른 이름으로 저장하거나 이동용 파일로 옮기면 이전 기록은 따라가지 않습니다.

- 첫 변경 직전과 마지막 자동 기록에서 10분 이상 지난 뒤 처음 변경할 때 직전 시안을 보관합니다. 편집하지 않는 동안에는 기록이 늘지 않습니다.
- 자동 기록은 최근 20개까지, 보관한 문서 합계 128MiB 이내로 유지합니다. 이름을 붙인 기록, 충돌 사본과 복원 직전 기록은 자동으로 지우지 않아 디스크 사용량이 늘 수 있습니다.
- 문서 자체가 열리지 않으면 [백업 검사와 가져오기](#백업-검사와-가져오기)에서 정상 JSON을 선택하세요. 버전 기록과 같은 디스크에 문제가 생길 때를 대비해 중요한 파일은 다른 저장 장치에도 백업하세요.

### CLI로 버전 관리하기

편집기의 **CLI**에서 **버전 기록**과 **문서 조회**를 켜고 **설정 저장**을 누르세요. 버전 기록은 기본으로 꺼져 있습니다. 복원에는 **파일 가져오기와 복구**가 필요합니다. 현재 파일이나 복원할 버전에 라이브러리가 있으면 **라이브러리 변경**도 켜세요.

```sh
node cli.ts history list
node cli.ts history save "AI 편집 전" --revision 기준값
```

`기준값`은 `list` 응답 맨 위의 `revision`입니다. `save`가 돌려준 `id`가 버전 ID입니다. 편집 후에는 목록을 다시 읽어 최신 `revision`으로 비교하세요. 화면에 보이는 앞 8자리 대신 응답의 ID 전체를 사용합니다.

```sh
node cli.ts history list
node cli.ts history compare current 버전ID --revision 최신값
node cli.ts history compare 이전ID 이후ID --revision 최신값
```

비교 결과에서 `changes`는 페이지와 레이어의 추가, 삭제, 속성 변경입니다. `library`는 라이브러리 정의가 바뀌었는지 알려 줍니다. 선택한 버전으로 교체할 때만 아래 명령을 실행하세요. `최신값`에는 비교에 사용한 리비전을 넣습니다.

```sh
node cli.ts history restore 버전ID --revision 최신값
```

복원 응답의 `prior`는 교체 직전 기록의 ID입니다. 오래된 리비전으로 편집 명령을 보내면 적용 전에 중단됩니다. 이때는 원래 작업 배열을 보관하고 [변경 계획](#cli-변경-계획-확인하기)을 다시 확인하세요.

### 백업 검사와 가져오기

1. 상단 문서명을 눌러 **JSON 백업 다운로드**로 현재 문서를 보관하세요. 저장 실패 상태라면 **현재 작업 백업**을 먼저 사용하세요.
2. 문서명 메뉴의 **JSON 가져오기**에서 **JSON 파일 선택**을 누르세요. 처음부터 파일을 열 수 없다면 오류 화면에서 바로 선택할 수 있습니다.
3. [검사 결과](pdd/evidence/recovery/check.png)에서 문서명, 버전, 페이지 수와 레이어 수를 확인하세요. 검사만 했다면 Esc로 닫으세요. 선택한 파일과 현재 파일은 그대로 남습니다.
4. **새 파일로 열기**를 누르면 기본 작업 파일과 같은 폴더에 `forma-copy-<ID>.json`을 저장하고 그 사본을 엽니다. 상단에 **사본**이 표시됩니다. 같은 서버에서는 `?copy=<ID>` 주소나 **프로젝트 열기**에서 사본을 다시 열 수 있습니다. 기본 문서로 돌아가려면 **기본 작업 열기**를 누르세요.
5. 사본을 CLI로 편집하려면 서버와 같은 작업 폴더 설정에서 상단 **CLI**가 보여 주는 `FORMA_COPY` 포함 명령을 쓰세요. 또는 사본 파일의 경로를 `FORMA_FILE`로 직접 지정하세요.

아래 명령에서 `backup.json`은 내려받은 문서 파일입니다. `examples/*.json`은 `apply`에 전달하는 작업 배열입니다.

```sh
node cli.ts validate backup.json
node cli.ts import backup.json --out recovered.json
FORMA_FILE=recovered.json node cli.ts validate
```

`validate`는 경로를 생략하면 현재 문서를 검사합니다. 성공하면 `valid`, `file`, `revision`, `version`, `name`, `pages`, `layers`를 출력합니다. 실패하면 종료 코드 1과 함께 표준 오류에 오류 코드와 안내를 JSON으로 출력합니다. `import`는 `--out`을 생략하면 현재 문서 경로를 사용합니다. 대상이 이미 있으면 중단합니다. 앞서 검사한 원본의 `revision`을 `--source-revision`으로 주면 변경된 원본을 거부합니다.

| 검사 결과 | 확인할 내용 |
| --- | --- |
| `missing`, `file_type` | 경로와 파일 종류를 확인하세요. 일반 파일을 사용하세요. 심볼릭 링크와 폴더는 열 수 없습니다. |
| `encoding`, `json` | UTF-8로 저장한 전체 JSON인지 확인하세요. 잘린 파일은 원본을 남기고 백업을 선택하세요. |
| `version`, `future_version` | 현재는 버전 1만 지원합니다. 버전 번호를 고치지 말고 호환되는 프로그램에서 여세요. |
| `duplicate_id`, `depth`, `invalid` | 문서 전체의 ID 중복, 32단계를 넘는 중첩, 지원하지 않는 속성이나 잘못된 고정점 기준을 확인하세요. |
| `reference`, `image_size`, `too_large` | 예제의 `knot.png`나 포함된 로컬 이미지인지 확인하세요. 이미지 한 장은 10MiB, 문서는 입력과 저장 형식 모두 32MiB가 상한입니다. |

### 현재 파일 복구

**현재 파일 복구**를 선택하고 [교체 대상과 백업 이름](pdd/evidence/recovery/restore.png)을 확인하세요. **백업 후 복구**를 눌러야 현재 파일을 바꿉니다. 같은 폴더의 `기존파일명.<이전 리비전 앞 12자리>.bak.json`에 기존 바이트를 보관합니다. 손상된 파일을 복구했다면 이 백업도 손상된 상태입니다. 성공하면 편집기가 다시 열리고 실행 취소 기록은 초기화됩니다.

CLI에서는 서버와 같은 `FORMA_FILE` 설정에서 먼저 다음 명령으로 계획만 확인하세요.

```sh
node cli.ts restore backup.json
```

`applied`가 `false`인 결과에서 대상 `file`, 선택한 원본 `source`, 이전 내용을 보관할 `backup`을 확인하세요. 적용할 때만 아래 두 값을 실제 `revision`과 `sourceRevision`으로 바꾸세요.

```sh
node cli.ts restore backup.json --revision 대상리비전 --source-revision 원본리비전
```

- 원본이나 대상이 변경되면 최신 상태를 다시 검사하세요. 백업 경로가 이미 있거나 저장 공간이 부족하면 교체하지 않습니다. 기존 백업은 안전한 곳에 보관한 뒤 재시도하세요.
- 복구를 되돌리려면 자동 백업을 먼저 검사하고 같은 절차로 가져오세요. 백업은 자동 삭제되지 않습니다.
- 복구할 대상 파일이 없으면 새 파일로 가져오세요. 버전을 알 수 없거나 현재 편집기보다 버전이 높거나 용량을 초과한 파일은 그대로 두세요. 호환되는 백업을 선택하고 **새 파일로 열기**를 누르세요.
