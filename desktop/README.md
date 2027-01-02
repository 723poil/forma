# Forma macOS 배포

Apple Silicon Mac에서 Node.js 24, Python 3.11 이상, Homebrew, Xcode 명령줄 도구와 GitHub CLI를 사용한다. 저장소 루트에서 실행한다.

```sh
npm ci
npm ci --prefix desktop
npm run desktop
npm test
npm run test:desktop
python3 desktop/codec_sources.py
tap="$(mktemp -d)/tap"
gh repo clone 723poil/homebrew-tap "$tap" -- --depth=1
(cd desktop && node release.mjs "$tap")
bash desktop/check-tap.sh
```

[앱 검사](test.mjs)는 임시 프로필로 패키지의 실행 파일을 두 번 연다. [설치 검사](check-tap.sh)는 기존 Forma Cask와 forma 명령이 없는 Mac에서 임시 Tap을 쓴다. 같은 DMG를 이전 버전으로 등록한 다음 실제 버전으로 올려 문서가 남는지 확인한다. 검사용 Tap과 Cask는 종료 시 제거한다.

## 디자인 원본 연결 검사

앱 빌드 뒤 저장소 루트에서 `(cd desktop && node design-source.test.mjs)`를 실행한다. 임시 프로필에서 앱과 CLI를 각각 먼저 실행해 기본 디자인 갱신과 백업을 확인한다. 원본 연결, 저장, 연결 해제와 재실행을 검사한다. [절차와 결과](../docs/pdd/forma.md#기본-디자인-갱신)

## 공유 폴더 검사

패키지 빌드 후 `desktop` 폴더에서 `node shared-files.test.mjs dist/mac-arm64/Forma.app`을 실행한다. 임시 홈에 iCloud Drive와 같은 구조의 폴더를 만들고 파일 선택 창과 Mac 휴지통 호출을 대체한다. 실제 계정이나 사용자 문서는 사용하지 않는다. [검증 범위](../docs/pdd/workspace.md#구현-검사)

## 업데이트 검사

Node.js 24.24.0에서 `node --experimental-test-module-mocks --test desktop/update-notice.test.mjs`로 가상 시계를 돌려 30분 주기와 조회 실패 후 복구를 확인한다. 기본 앱 검사는 임시 프로필에서 외부 조회를 차단하고 가상 새 버전으로 알림 배치와 조작을 확인한다.

[앱 정보](updater/main.mjs)는 메인 프로세스에서 `gh api`로 고정된 탭의 업데이트 내역을 확인한다. 로컬 조회 검사는 `npm run test:desktop`, 로그인한 GitHub CLI로 실제 조회까지 확인하려면 배포 전 `FORMA_TEST_LIVE=1 npm run test:desktop`을 실행한다. [설치 검사](../tests/updater.test.ts)는 임시 폴더의 가짜 Homebrew로 실행한다. 실제 앱 교체 검사는 별도 Mac에서 진행한다.

새 버전의 빌드 전 `gh api repos/723poil/homebrew-tap/contents/updates/forma.json -H 'Accept: application/vnd.github.raw+json'` 결과를 `desktop/previous.json`에 저장한다. 직전 배포본의 기록과 패키지에 넣은 이력이 다르면 배포가 중단된다.

## 새 버전 배포

공개 후 [설치 링크](../README.md#macos-앱-설치)와 [변경 이력](../docs/changes.md)을 갱신한다. 실행 명령, 체크섬과 관측값은 [버전별 배포 검증 기록](../docs/pdd/releases.md)에 남긴다. [F32](../docs/pdd/platform.md#현재-검증-상태)에는 확인한 경로와 남은 검사를 구분한다.

앱의 업데이트 내역에는 `## 새로운 기능`, `## 개선 사항`, `## 오류 수정` 중 필요한 제목만 쓴다. 사용자가 할 수 있는 일이나 해결된 문제를 한 줄에 하나씩 `- `로 적는다. 설치 명령과 배포 절차는 별도 안내로 둔다.

1. [앱 버전](package.json)과 잠금 파일을 함께 올리고 [변경 사항](notes.md)을 작성한다. Electron 변경 시 [FFmpeg 리비전과 패치](licenses/codecs.json), [소스 빌드 안내](licenses/SOURCES.md)를 재검토한다.
2. main에 반영한 커밋에서 위 절차로 DMG와 소스 ZIP을 검사한다. 기본 출력은 desktop/dist다.
3. 로컬에서 게시하려면 위 셸의 tap 변수를 유지하고 `bash desktop/publish.sh "$tap" "forma-v$(node -p 'require("./desktop/package.json").version')"`을 실행한다. [게시 스크립트](publish.sh)는 두 파일의 SHA256을 원격 해시와 대조한 뒤 탭의 Casks/forma.rb와 updates/forma.json만 갱신한다. 기존 공개 파일은 덮어쓰지 않는다. 게시 중단 시 같은 산출물로 다시 실행한다.
4. [Actions](../.github/workflows/desktop.yml)에서는 수동 실행으로 검사만 한다. 자동 게시를 쓰려면 Forma 저장소에 탭 콘텐츠 쓰기 권한이 있는 HOMEBREW_TAP_TOKEN을 등록하고 검증한 main 커밋에 forma-v로 시작하는 앱 버전 태그를 푸시한다. 같은 버전을 로컬과 Actions 양쪽에서 게시하지 않는다.

설치 앱은 임시 서명이며 Apple 공증은 받지 않았다. 개발용 포트와 설치 앱 포트는 분리된다. 기본 프로필을 쓰는 사용자에게는 [설치와 사용법](../docs/usage.md#macos-앱)을 안내한다.

## FIG와 공유 글꼴 검사

저장소 루트에서 빌드한 패키지를 지정한다. [FIG 검사](fig-roundtrip.test.mjs)는 새 문서 열기, 클릭 이동과 키보드로 돌아가기, 내보내기까지 확인한다. [공유 글꼴 검사](../tests/shared-fonts.mjs)는 임시 프로필 두 개와 가상 폴더에서 복사, 등록, 재시도와 CLI 출력을 확인한다. 인자 없이 실행하면 Chrome에서 검사한다.

```sh
node desktop/fig-roundtrip.test.mjs desktop/dist/mac-arm64/Forma.app
node tests/shared-fonts.mjs desktop/dist/mac-arm64/Forma.app
```

[실제 글자 윤곽 검사](../docs/pdd/graphics.md#원본-윤곽과-문자별-대체-표시)는 `FORMA_TEST_FIG`에 Inter Bold 40px 두 자리 숫자의 윤곽이 있는 로컬 FIG 사본 경로를 지정한다.
