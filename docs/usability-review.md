# 디자인 편집 사용성 점검

2026-12-28, macOS, Node 24.24.0, Chrome 159. 임시 문서의 신청 카드와 완료 화면으로 검색, 편집, 검사, 수정, 복구를 시험했다. 데스크톱은 1440 × 900, 좁은 창은 390 × 760이다. 참여자를 모집한 사용자 조사는 진행하지 않았다.

## 발견한 문제와 개선 결과

| 작업 | 수정 전 | 수정 후 |
| --- | --- | --- |
| 문구로 레이어 찾기 | 레이어 이름이 설명인 경우 [모집 기간 검색](pdd/evidence/audit/search-before.png)과 ID 검색이 각각 0건이었다. | [문구와 ID](pdd/evidence/audit/search.png)로 각각 1건을 찾았다. 방향키와 Enter로 선택하고 이동한다. Esc는 선택을 유지한다. |
| 긴 속성 패널에서 탭 바꾸기 | [데스크톱](pdd/evidence/audit/scroll-before.png)과 [좁은 창](pdd/evidence/audit/mobile-before.png)에서 스크롤 후 탭 상단이 화면 위로 180px, 263px 벗어났다. | [데스크톱](pdd/evidence/audit/scroll.png)은 화면 상단에서 60px, [좁은 창](pdd/evidence/audit/mobile.png)은 45px에 남았다. 탭 중앙을 눌러 다른 보기로 전환했다. |
| 도구 찾기 | 명령 검색에서 영문 대소문자를 구분했다. | 소문자 svg로 SVG 가져오기를 찾았다. 공백 없이 디자인검사를 입력하고 Enter로 열었다. |
| 다른 페이지의 문제 찾기 | 레이어 위치를 따로 찾아야 했다. | [검사 결과](pdd/evidence/audit/mobile-report.png)에서 이름을 누르면 페이지와 선택이 바뀌고 좁은 창의 서랍이 닫힌다. |
| 일괄 수정의 영향 확인 | 좌표만 보면 자식의 이동을 알기 어려웠다. | [변경 계획](pdd/evidence/audit/plan.png)에 버튼의 부모 기준 X와 자식의 문서 기준 X가 함께 표시됐다. [외부 변경](pdd/evidence/audit/conflict.png)이 있으면 적용을 막았다. |

## 시안과 예제 검사

[검사 엔진](../src/audit.ts)으로 문서 전체를 확인했다. [자체 시안](../projects/forma.json)에서 검색 입력 문구와 코드 마지막 행이 각각 14px, 3px 넘쳐 너비와 위치를 조정했다. 슬라이드 번호는 8개 시안과 [기본 예제](../examples/studio.ts)에서 색을 바꿨다. [오토 레이아웃 예제](../examples/auto-layout.json)의 기간 문구는 대비가 4.24대 1에서 5.18대 1로 높아졌다.

배경 도형과 그 안의 아이콘을 겹침으로 잡는 경우를 줄였다. 둥근 사각형의 내부가 글자 영역을 온전히 덮는 경우에는 단색 대비를 계산한다. 아래 수치는 마지막 검사 결과다.

| 문서 | 문제 | 확인 필요 |
| --- | ---: | --- |
| Forma 자체 시안 | 0 | 겹침 539건, 대비 290건, 글자 크기 추정 8건 |
| 화면 키트 | 0 | 0건 |
| 화면 연결 예제 | 0 | 대비 5건 |
| 오토 레이아웃 예제 | 0 | 대비 1건, 글자 크기 추정 5건 |

확인 필요 항목은 결함으로 확정하지 않았다. 많은 도형을 겹쳐 표현한 자체 시안은 경계 상자만으로 의도를 판단하기 어렵다. 실제 시안에서는 현재 페이지부터 검사하고 의도된 겹침에 사유를 남길 수 있다.

## 함께 확인한 작업

- [탐색](../tests/navigation.mjs), [레이어 이동](../tests/tree.mjs), [여러 레이어 선택](../tests/selection.mjs), [큰 문서](../tests/large-document.mjs)에서 키보드, 스크롤, 드래그, 실행 취소와 저장을 확인했다.
- [반응형 배치](../tests/responsive.mjs), [그리드](../tests/grid.mjs), [텍스트 편집](../tests/inline-text.mjs), [이미지](../tests/image.mjs), [펜](../tests/pen.mjs)과 [도형 연산](../tests/boolean.mjs)을 회귀 검사했다.
- [라이브러리](../tests/screen-kit.mjs), [테마](../tests/themes.mjs), [화면 재생과 명세](../tests/delivery.mjs), [일괄 출력](../tests/batch.mjs), [검사와 수정](../tests/audit.mjs)을 확인했다.

실제 터치 입력, 스크린 리더, 설치 앱과 다른 브라우저는 확인하지 않았다. 규칙 검사만으로 접근성 적합 여부를 판정하지 않는다.
