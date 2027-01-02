# Forma 작업 기록

[진행 중인 작업과 예정 작업](roadmap.md) | [기능별 검증 기록](pdd/README.md)

## 완료한 작업

| ID | 기능과 설계 | 선행 | 상태 |
| --- | --- | --- | --- |
| F01 | [한글과 영문 자동 줄 나눔, 텍스트 높이](pdd/layout.md#f01) | — | 완료 |
| F02 | [최소와 최대 크기, 채우기 재분배](pdd/layout.md#f02) | — | 완료 |
| F03 | [부모 크기 변경 시 고정점, 비율, 반응형 미리보기](pdd/layout.md#f03) | F01, F02 | 완료 |
| F04 | [열 그리드와 세로 항목 줄 바꿈](pdd/layout.md#f04) | F02, F03 | 완료 |
| F05 | [영역 선택과 다중 편집, 그룹과 해제](pdd/editing.md#f05) | F13 | 완료 |
| F06 | [레이어 트리 이동, 중첩과 다른 페이지로 복사](pdd/editing.md#f06) | F05 | 완료 |
| F07 | [스냅, 가이드, 거리 측정, 정렬과 균등 배분](pdd/editing.md#f07) | F05 | 완료 |
| F08 | [탐색, 화면 연결, 단축키, 좁은 창, 키보드 접근성](pdd/editing.md#f08) | — | 완료 |
| F09 | [파일 호환성, 검증, 안전한 가져오기와 복구](pdd/workspace.md#f09) | — | 완료 |
| F10 | [프로젝트별 파일 관리, 최근 작업, 자산을 포함한 이동](pdd/workspace.md#f10) | F09 | 완료 |
| F11 | [버전 기록, 비교, 충돌 사본과 복원](pdd/workspace.md#f11) | F09, F14 | 완료 |
| F12 | [큰 문서의 저장과 렌더링 성능](pdd/workspace.md#f12) | F10 | 완료 |
| F13 | [편집기와 CLI의 작업 단위 통일](pdd/automation.md#f13) | F09 | 완료 |
| F14 | [CLI 조회, 변경 미리보기, 차이와 일괄 적용](pdd/automation.md#f14) | F13 | 완료 |
| F15 | [레이아웃과 접근성 검사, 수정안 생성](pdd/automation.md#f15) | F01, F02, F14 | 완료 |
| F17 | [다중 채우기, 그라디언트, 선, 반경과 효과](pdd/graphics.md#f17) | F09 | 완료 |
| F18 | [이미지 자르기, 마스크, 안전한 SVG 가져오기](pdd/graphics.md#f18) | F10, F17 | 완료 |
| F19 | [회전, 벡터 경로와 도형 연산](pdd/graphics.md#f19) | F05, F17 | 완료 |
| F20 | [문자 범위 스타일, 인라인 편집, 로컬 글꼴](pdd/graphics.md#f20) | F01, F09 | 완료 |
| F21 | [디자인 토큰과 별칭](pdd/library.md#f21) | F09, F13 | 완료 |
| F22 | [공유 스타일, 테마와 모드](pdd/library.md#f22) | F17, F20, F21 | 완료 |
| F23 | [컴포넌트, 인스턴스와 개별 속성](pdd/library.md#f23) | F06, F21 | 완료 |
| F24 | [상태별 변형, 슬롯, UI 키트와 템플릿](pdd/library.md#f24) | F22, F23 | 완료 |
| F25 | [프레임 연결과 인터랙티브 미리보기](pdd/delivery.md#f25) | F09 | 완료 |
| F26 | [오버레이, 스크롤과 전환](pdd/delivery.md#f26) | F25 | 완료 |
| F27 | [개발자 검사, 치수, 스타일과 자산 명세](pdd/delivery.md#f27) | F22, F23 | 완료 |
| F28 | [배율별 일괄 내보내기와 PDF](pdd/delivery.md#f28) | F18, F20 | 완료 |
| F33 | [Forma 디자인 프로젝트, 공통 기능 API와 CLI 공개 설정](pdd/forma.md#f33) | F09 | 완료 |
| F34 | [편집기 토큰과 공통 컴포넌트 관리, API와 CLI](pdd/forma.md#f34) | F33 | 완료 |
| F35 | [프로젝트별 라이브러리, 토큰 별칭, 중첩과 Variant](pdd/library.md#f35) | F34 | 완료 |
| F36 | [자동 전환, 아이콘 슬롯, 트리 등록과 병합](pdd/library.md#f36) | F35 | 완료 |
| F37 | [원본 자동 반영과 프로젝트 동기화](pdd/library.md#f37) | F36 | 완료 |
| F41 | [Figma 파일 가져오기와 내보내기](pdd/delivery.md#f41) | F20, F22, F23 | 완료 |
| F43 | [로컬 FIG 왕복 검사](pdd/delivery.md#f43), [변형 전환](pdd/delivery.md#0052-변형-전환) | F41 | 완료 |

## 보류한 작업

F43의 [외부 라이브러리 게시와 수신](pdd/delivery.md#외부-라이브러리-전파-보류)은 보류했다.

| ID | 기능과 설계 | 선행 | 상태 |
| --- | --- | --- | --- |
| F16 | [선택형 로컬 MCP 어댑터](pdd/automation.md#f16) | F14 | 보류 |
| F29 | [React, CSS와 Tailwind 코드 생성](pdd/platform.md#f29) | F03, F27 | 보류 |
| F30 | [SwiftUI 코드 생성](pdd/platform.md#f30) | F03, F27 | 보류 |
