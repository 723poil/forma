# 기능별 검증 기록

[기능 로드맵](../roadmap.md) | [설계 결정](../adr/README.md) | [개발 노트](../development-notes.md)

[편집, 저장과 CLI](editor.md) | [자동 배치, 드래그와 화면 우선순위](../proof/README.md)

## 기능별 시나리오와 설계

진행 상태는 [로드맵](../roadmap.md#작업-목록)과 [완료, 보류 기록](../roadmap-archive.md)에서 확인한다. 미구현 명령과 속성은 설계 제안이다. 현재 지원하는 명령은 [사용 설명서](../usage.md)와 `node cli.ts --help`에서 확인한다.

| ID | 시나리오와 합격 조건 | 관련 자료 |
| --- | --- | --- |
| F01 | [한글과 영문 자동 줄 나눔, 텍스트 높이](layout.md#f01) | — |
| F02 | [최소와 최대 크기, 채우기 재분배](layout.md#f02) | — |
| F03 | [부모 크기 변경 시 고정점, 비율, 반응형 미리보기](layout.md#f03) | — |
| F04 | [열 그리드와 세로 항목 줄 바꿈](layout.md#f04) | [카드 배치](evidence/grid/grid.png), [세로 목록](evidence/grid/columns.png) |
| F05 | [영역 선택과 다중 편집, 그룹과 해제](editing.md#f05) | [영역](evidence/selection/region.png), [혼합 표시](evidence/selection/mixed.png), [선택 출력](evidence/selection/selection.png) |
| F06 | [레이어 트리 이동, 중첩과 다른 페이지로 복사](editing.md#f06) | [새 부모](evidence/tree/nested.png), [형제 순서](evidence/tree/before.png), [페이지 복사](evidence/tree/copy.png) |
| F07 | [스냅, 가이드, 거리 측정, 정렬과 균등 배분](editing.md#f07) | [거리 측정](evidence/guides/distance.png), [가이드](evidence/guides/guide.png), [같은 간격](evidence/guides/equal.png) |
| F08 | [탐색, 단축키, 좁은 창, 키보드 접근성](editing.md#f08) | [레이어](evidence/navigation/layers.png), [속성](evidence/navigation/properties.png), [명령 검색](evidence/navigation/search.png), [선택 확대](evidence/navigation/zoom.png) |
| F09 | [파일 호환성, 검증, 안전한 가져오기와 복구](workspace.md#f09) | — |
| F10 | [프로젝트별 파일 관리, 최근 작업, 자산을 포함한 이동](workspace.md#f10) | [최근 작업](evidence/exchange/home.png), [이미지 연결](evidence/projects/relink.png), [다시 연 시안](evidence/projects/opened.png) |
| F11 | [버전 기록, 비교, 충돌 사본과 복원](workspace.md#f11) | [변경 내용](evidence/history/compare.png), [충돌한 초안](evidence/history/conflict.png), [좁은 창](evidence/history/small.png) |
| F12 | [큰 문서의 저장과 렌더링 성능](workspace.md#f12) | [재실행 캐시](workspace.md#다시-열-때-미리보기-재사용), [전체 보기 타일](workspace.md#전체-보기-타일과-백그라운드-렌더링), [시작과 페이지 전환 표시](workspace.md#시작과-페이지-전환-표시), [전체 보기와 첫 열기](workspace.md#큰-페이지-전체-보기와-첫-열기), [개선 전](evidence/performance/before.json), [개선 후](evidence/performance/after.json), [긴 목록](evidence/performance/layers.png), [라이브러리와 일괄 편집](workspace.md#f12-라이브러리-열기와-컴포넌트-전환) |
| F13 | [편집기와 CLI의 작업 단위 통일](automation.md#f13) | [잠금 거부 화면](evidence/operations/locked.png) |
| F14 | [CLI 조회, 변경 미리보기, 차이와 일괄 적용](automation.md#f14) | [명령 예시](evidence/plan/plan.png), [좁은 창](evidence/plan/plan-small.png) |
| F15 | [레이아웃과 접근성 검사, 수정안 생성](automation.md#f15) | [검사](evidence/audit/report.png), [수정안](evidence/audit/plan.png), [편집 흐름](../usability-review.md) |
| F16 | [선택형 로컬 MCP 어댑터](automation.md#f16) | — |
| F17 | [다중 채우기, 그라디언트, 선, 반경과 효과](graphics.md#f17) | [그라디언트](evidence/paints/gradient.png), [선택 크기](evidence/paints/crop.png), [효과 포함](evidence/paints/effects.png), [글자 외곽선](graphics.md#텍스트-바깥선과-선-불투명도), [선 연결](graphics.md#텍스트-선-연결), [글자 렌더링과 이미지 음영](graphics.md#글자-렌더링과-이미지-음영) |
| F18 | [이미지 자르기, 마스크, 안전한 SVG 가져오기](graphics.md#f18) | [이미지 검증](graphics.md#2026-12-27-이미지-구도와-이동-검증), [아바타와 배너](evidence/image/crop.png)<br>[마스크 검증](graphics.md#2026-12-27-마스크-그룹-검증), [마스크 그룹](evidence/image/mask.png), [좁은 창](evidence/image/mask-mobile.png)<br>[SVG 검증](graphics.md#2026-12-27-로컬-svg-검증과-f18-판정), [레이어 변환](evidence/svg-import/imported.png), [외부 이미지 거부](evidence/svg-import/rejected.png) |
| F19 | [회전, 벡터 경로와 도형 연산](graphics.md#f19) | [회전한 부모와 자식 핸들](evidence/transform/nested.png), [펜](evidence/pen/draft.png), [점 편집](evidence/pen/edit.png), [가져온 경로](evidence/pen/imported.png)<br>[도형 연산](evidence/boolean/controls.png), [세 가지 결과](evidence/boolean/results.png), [좁은 창](evidence/boolean/mobile.png) |
| F20 | [문자 범위 스타일, 인라인 편집, 로컬 글꼴](graphics.md#f20) | [문자 선택](evidence/inline/edit.png), [좁은 창](evidence/inline/mobile.png), [굵게](evidence/inline/bold-mobile.png), [서식 복원](evidence/inline/bold.png), [로컬 글꼴 대체](evidence/inline/font-fallback.png), [글꼴 관리](graphics.md#로컬-글꼴-관리) |
| F21 | [디자인 토큰과 별칭](library.md#f21) | [사용처](evidence/project-library/token-uses.png), [저장 결과 비교](library.md#f21-검증-결과) |
| F22 | [공유 스타일, 테마와 모드](library.md#f22) | [스타일 탭](library.md#f22-라이브러리-스타일-탭), [카드 비교](evidence/themes/cards.png), [좁은 창](evidence/themes/mobile.png), [출력 검사](../../tests/themes.mjs) |
| F23 | [컴포넌트, 인스턴스와 개별 속성](library.md#f23) | [삭제 영향](evidence/kit/impact.png), [원본 자식](evidence/kit/remove.png) |
| F24 | [상태별 변형, 슬롯, UI 키트와 템플릿](library.md#f24) | [세 화면](evidence/kit/screens.png), [키트](../../examples/screen-kit.json) |
| F25 | [프레임 연결과 인터랙티브 미리보기](delivery.md#f25) | [화면](evidence/delivery/connections.png), [브라우저 검사](../../tests/delivery.mjs) |
| F26 | [오버레이, 스크롤과 전환](delivery.md#f26) | [화면](evidence/delivery/overlays.png), [브라우저 검사](../../tests/delivery.mjs) |
| F27 | [개발자 검사, 치수, 스타일과 자산 명세](delivery.md#f27) | [화면](evidence/delivery/inspect.png), [브라우저 검사](../../tests/delivery.mjs) |
| F28 | [배율별 일괄 내보내기와 PDF](delivery.md#f28) | [대상](evidence/batch/export-options.png), [목록](evidence/batch/choices.png), [PDF](evidence/batch/screens.pdf), [검사](../../tests/batch.mjs), [공유 글꼴 출력](delivery.md#cli에서-로컬-글꼴로-출력하기) |
| F29 | [React, CSS와 Tailwind 코드 생성](platform.md#f29) | [보류](../roadmap-archive.md#보류한-작업) |
| F30 | [SwiftUI 코드 생성](platform.md#f30) | — |
| F31 | [macOS 설치형 앱과 로컬 파일 연동](platform.md#f31) | [기본 창](evidence/desktop/editor-1440.png), [좁은 창](evidence/desktop/editor-760.png), [AI 안내 복사](evidence/desktop/ai-guide.png) |
| F32 | [오프라인 설치, 앱에서 업데이트와 이전 버전 복구](platform.md#f32) | [새 버전 알림](evidence/desktop/update-card.png), [업데이트 내역](evidence/desktop/update-sections.png), [설치 검사](../../desktop/check-tap.sh), [현재 검증 상태](platform.md#현재-검증-상태), [버전별 배포 기록](releases.md) |
| F33 | [Forma 디자인 프로젝트, 공통 기능 API와 CLI 공개 설정](forma.md#f33) | [권한 도움말](evidence/forma/cli-floating.png) |
| F34 | [편집기 토큰과 공통 컴포넌트 관리, API와 CLI](forma.md#f34) | [선과 모드](forma.md#선과-글자-크기-테마-연결), [모드 견본](evidence/editor-tokens/modes.png), [컨트롤과 상태](evidence/forma/controls.png), [토큰](evidence/library/tokens.png), [컴포넌트](evidence/library/components.png), [좁은 화면](evidence/library/mobile.png) |
| F35 | [프로젝트별 라이브러리, 토큰 별칭, 중첩과 Variant](library.md#f35) | [카드](evidence/project-library/card.png), [모바일](evidence/project-library/mobile.png) |
| F36 | [자동 전환, 아이콘 슬롯, 트리 등록과 병합](library.md#f36) | [정렬](evidence/interactions/centered.png), [아이콘](evidence/interactions/icons.png), [병합](evidence/interactions/merge.png) |
| F37 | [원본 자동 반영과 프로젝트 동기화](library.md#f37) | [트리 등록](evidence/sync/auto.png), [연결](evidence/sync/connected.png), [모바일](evidence/sync/mobile.png) |
| F38 | [Forma JSON 가져오기용 Figma 플러그인](delivery.md#f38) | [내보내기](evidence/exchange/figma-export.png), [0044 파일 교환](../adr/0044-figma.md) |
| F39 | [Figma 선택 프레임을 Forma JSON으로 내보내기](delivery.md#f39) | [가져오기](evidence/exchange/editor-pick.png), [0044 파일 교환](../adr/0044-figma.md) |
| F40 | [Figma와 Forma 간 왕복 변환 손실 검사](delivery.md#f40) | [0044 파일 교환](../adr/0044-figma.md) |
| F41 | [Figma 파일 가져오기와 내보내기](delivery.md#f41) | [가져오기](evidence/exchange/import-formats.png), [내보내기](evidence/exchange/figma-formats.png), [WebP와 등록 서체](delivery.md#f41-webp와-등록-서체-내보내기), [반복 이미지](delivery.md#f41-반복-이미지가-많은-로컬-사본), [변수와 스타일 내보내기](delivery.md#f41-변수와-공유-스타일-내보내기), [Figma 편집 전파](delivery.md#f41-원본-라이브러리-정보와-편집-전파), [컴포넌트 연결](delivery.md#f41-컴포넌트-연결과-편집-전파), [오토레이아웃](delivery.md#f41-오토레이아웃과-문구-편집) |
| F42 | [공유 폴더에서 문서 열기와 저장](workspace.md#f42) | [기존 문서 이동](evidence/shared-file/move.png), [저장과 열기](evidence/shared-file/flow.png), [최근 작업](evidence/shared-file/recent.png), [파일 재연결](evidence/shared-file/recovery.png), [앱 검사](workspace.md#구현-검사), [공유 글꼴](workspace.md#공유-문서의-글꼴-자동-등록), [글꼴 공유 화면](graphics.md#공유-문서의-글꼴), [문구 수정](graphics.md#공유-글꼴-등록-후-문구-수정), [문자별 대체](graphics.md#원본-윤곽과-문자별-대체-표시), [도착 순서와 복구](workspace.md#공유-글꼴의-도착-순서와-복구), 진행 |
| F43 | [로컬 FIG 왕복 검사](delivery.md#f43) 완료 | [0052 손실 판정](../adr/0052-fig-roundtrip.md), [0054 편집 차이](../adr/0054-fig-editing.md), [기준 측정](delivery.md#01410-기준-측정), [재생 정보](delivery.md#가상-fig-재생-정보-검증), [설치 앱](delivery.md#설치-앱과-여러-페이지의-재생-검사), [실제 원본](delivery.md#01411-실제-원본-검증), [편집](delivery.md#0054-편집-검증), [지연과 클릭](delivery.md#0052-동작이-있는-예제), [그림자와 벡터](delivery.md#0054-직접-편집), [외부 참조](delivery.md#외부-참조와-실제-파일-재검사), [전파 보류](delivery.md#외부-라이브러리-전파-보류), [변형 전환](delivery.md#0052-변형-전환) |

## 같은 기록을 이어 쓰는 방법

구현 전에 사용자 입력과 기대값, 실패해도 보존할 상태를 적는다. 같은 기능을 다시 확인할 때는 이전 기록 아래에 날짜를 붙여 추가한다.

| 기록 | 남길 내용 |
| --- | --- |
| 작업과 환경 | 날짜, ID, 운영체제, Node와 브라우저 버전, 가상 입력 또는 예제 경로 |
| 재현 | 실제 UI 행동이나 CLI 명령, 기준 문서와 최초 상태 |
| 기대와 관찰 | 독립적으로 정한 합격 기준, 수정 전 실패, 수정 후 실제 수치와 오류 |
| 증거 | 재실행할 테스트 경로, 필요한 캡처나 출력 파일 경로. 새 자료는 `docs/pdd/evidence/<주제>/`에 둔다. |
| 판정 | 지원 범위와 중단 조건을 적는다. 실패하거나 확인하지 못한 조건에는 다음 검사 한 가지를 남긴다. |

수치 계산과 파일 검증은 Node 테스트로, 클릭, 저장, 다시 열기는 실제 앱에서 확인한다. UI를 바꾸면 시각 검증과 클릭 대상 검증을 함께 남긴다. 새 기능이 기존 문서에 속하지 않으면 이 색인과 로드맵에 추가한다.
