# 아키텍처 결정 기록

[현재 구조](../architecture.md) | [기능별 검증](../pdd/README.md) | [로드맵](../roadmap.md) | [사용 설명서](../usage.md)

기능별 진행 상태는 [로드맵](../roadmap.md#작업-목록)과 [완료, 보류 기록](../roadmap-archive.md)에서 확인한다.

## 주제별로 찾기

| 작업 | 현재 적용하는 규칙 | 관련 결정 |
| --- | --- | --- |
| 로컬 글꼴 | 앱과 CLI가 등록을 공유한다. 다른 Mac에서는 허용한 폴더의 글꼴만 자동 등록한다. | [0050 글꼴](0050-font-registry.md), [0053 공유 문서 자동 등록](0053-shared-fonts.md) |
| 글자 렌더링과 이미지 음영 | 선택한 레이어에만 적용한다. | [0051 렌더링 정밀도](0051-render-precision.md) |
| Figma 파일 교환 | .fig의 반복 이미지는 [문서 안에서 공유](0006-format.md#문서-안에서-이미지-공유)한다. [변수와 스타일 연결](0044-figma.md#2027-01-01-변수와-스타일-연결), [원본 모양과 편집](0044-figma.md#2027-01-01-원본-모양과-편집-유지)을 함께 유지한다. 내보낼 때 WebP와 음영은 PNG로 변환한다. | [오토레이아웃](0044-figma.md#오토레이아웃-원본-설정), [컴포넌트 내보내기](0044-figma.md#2027-01-01-컴포넌트-내보내기), [원본 라이브러리 정보](0044-figma.md#2027-01-01-원본-라이브러리-정보), [변수와 스타일 내보내기](0044-figma.md#2027-01-01-변수와-스타일-내보내기), [0044 파일 교환](0044-figma.md) |
| FIG 왕복 검사 | 원본과 출력의 Figma 재저장본을 대조하고 재생 순서와 편집 결과를 별도로 판정한다. | [0052 손실 판정과 수정 순서](0052-fig-roundtrip.md), [0054 편집 차이](0054-fig-editing.md) |
| 디자인 검사 | 규칙과 측정값을 공유하고 변경 계획을 대조한 뒤 적용한다. | [0043 디자인 검사](0043-design-audit.md) |
| 일괄 내보내기 | 프레임 순서와 배율은 출력할 때만 적용한다. PDF는 프레임마다 한 페이지로 만든다. | [0042 출력](0042-batch-export.md) |
| 화면 연결과 개발 명세 | 시작 화면과 클릭 동작만 저장한다. 검사 탭과 CLI는 문서 좌표를 사용한다. | [0040 재생](0040-prototype.md), [0041 검사](0041-inspection.md) |
| 설치 앱 디자인 원본 | 연결한 원본을 우선한다. 기본 디자인은 배포 시안이 바뀔 때 백업 후 갱신한다. | [0038 원본 연결](0038-design-source.md) |
| 문서 저장과 복구 | 편집기와 CLI가 같은 v1 JSON을 쓴다. 저장 직전 리비전을 확인하고 복구할 때는 교체 전 원본을 백업한다. | [0001 저장](0001-local-document.md), [0006 복구](0006-format.md), [0022 프로젝트](0022-projects.md), [0023 버전 기록](0023-version-history.md) |
| 레이아웃과 출력 | 너비를 배분하고 고정점과 크기 제한을 반영한 뒤 텍스트 줄과 높이를 계산한다. 편집기와 내보내기는 SVG 렌더러를 공유한다. | [0003 배치](0003-layout.md), [0005 텍스트](0005-text.md), [0009 크기 제한](0009-size-limits.md), [0010 고정점](0010-responsive.md), [0021 그리드](0021-grid.md), [0024 큰 문서](0024-large-documents.md), [0032 인라인 입력](0032-inline-text.md), [0033 문자 굵기](0033-text-styles.md) |
| 레이어 스타일과 이미지 | 효과 여백은 출력할 때 계산한다. 이미지 구도는 원본과 따로 저장하고 마스크는 도형 ID로 지정한다. SVG는 지원하는 요소만 포함할 때 가져온다. | [0025 채우기, 글자 외곽선과 효과](0025-layer-paints.md), [0026 이미지 자르기](0026-image-framing.md), [0027 마스크](0027-mask-groups.md), [0028 SVG 가져오기](0028-svg-import.md), [0029 레이어 변환](0029-transforms.md), [0030 펜과 점 편집](0030-path-editing.md), [0031 도형 연산](0031-boolean.md) |
| 선택과 레이어 이동 | 같은 부모의 항목을 함께 선택한다. 같은 페이지에서는 부모를 바꾸고 다른 페이지에는 복사한다. 스냅은 화면 거리로 판정하고 부모 기준 좌표를 저장한다. | [0016 선택](0016-selection.md), [0017 트리](0017-layer-tree.md), [0019 정렬](0019-guides.md) |
| 화면 탐색과 입력 | 대화상자, 메뉴, 서랍, 편집 화면 순으로 입력을 처리한다. 가이드는 탭을 새로고침하면 사라진다. 위치, 배율과 대표 선택은 브라우저에 남긴다. | [0004 표시 순서](0004-ui-layers.md), [0019 가이드](0019-guides.md), [0020 탐색](0020-navigation.md), [0047 문서 탭](0047-document-tabs.md) |
| CLI와 편집 작업 | 파일별 권한을 확인하고 사본에서 각 작업을 검증한다. `plan`은 저장하지 않는다. `apply`는 바로 저장하며 계획을 지정하면 리비전과 결과를 다시 확인한다. | [0011 API와 권한](0011-feature-api.md), [0007 공통 작업](0007-operations.md), [0018 변경 계획](0018-change-plan.md) |
| 테마와 인스턴스 | Forma 자체 프로젝트의 정의는 편집기 테마에 적용한다. 일반 프로젝트의 토큰과 모드는 해당 시안에만 적용한다. 인스턴스에는 참조 ID와 실제 레이어를 함께 둔다. | [0008 참조](0008-references.md), [0012 편집기](0012-editor-library.md), [0049 선과 테마](0049-editor-bindings.md), [0013 일반 프로젝트](0013-project-library.md), [0039 공유 스타일](0039-shared-styles.md) |
| 원본과 프로젝트 연결 | 레이어 트리를 등록하면 같은 문서의 원본 변경을 기본으로 반영한다. 프로젝트 간 병합은 한 번만 복사한다. 이후 변경을 받으려면 별도 연결을 만든다. | [0014 등록과 병합](0014-library-interactions.md), [0015 자동 반영과 동기화](0015-live-library.md) |
| 작업 공간 | 기본 디자인만 제공하고 기존 작업의 ID와 휴지통 상태를 보존한다. | [0035 파일 관리](0035-workspace.md) |
| macOS 설치 | 앱과 CLI가 사용자 문서를 공유한다. | [0034 설치와 배포](0034-desktop.md), [0045 AI 스킬](0045-ai-skills.md), [0036 앱 업데이트](0036-updates.md), [0046 새 버전 알림](0046-update-notice.md), [0048 공유 폴더](0048-shared-file.md) |
| 기능 검증 | 구현 전에 PDD에 입력과 판정 기준을 쓴다. 계산 검사와 실제 사용 결과, 미검증 범위를 구분한다. | [0002 검증 증거](0002-feature-proof.md) |

## 결정 목록

0001부터 0004까지는 2026-12-27에 당시 제품과 작업 방식을 정리한 기록이다.

| 번호 | 결정 | 상태 | 후속 기록 | 검증 |
| --- | --- | --- | --- | --- |
| 0001 | [한 컴퓨터에서 공유하는 JSON과 저장 충돌 처리](0001-local-document.md) | 채택 | [0006 복구](0006-format.md), [0011 프로젝트](0011-feature-api.md), [0015 연결 설정](0015-live-library.md), [0018 계획 적용](0018-change-plan.md), [0022 프로젝트](0022-projects.md), [0023 버전 기록](0023-version-history.md), [0024 큰 문서](0024-large-documents.md) | [저장과 충돌](../pdd/editor.md#검증-기록) |
| 0002 | [기능별 PDD와 검증 증거](0002-feature-proof.md) | 채택 | — | [기록 방식](../pdd/README.md#같은-기록을-이어-쓰는-방법) |
| 0003 | [공통 레이아웃 계산과 SVG 출력](0003-layout.md) | 채택 | [0005 줄 나눔](0005-text.md), [0009 크기 제한](0009-size-limits.md), [0010 고정점](0010-responsive.md), [0021 그리드](0021-grid.md), [0024 큰 문서](0024-large-documents.md), [0025 채우기와 효과](0025-layer-paints.md), [0026 이미지 자르기](0026-image-framing.md), [0027 마스크](0027-mask-groups.md), [0028 SVG 가져오기](0028-svg-import.md), [0029 레이어 변환](0029-transforms.md) | [배치와 출력](../proof/README.md) |
| 0004 | [캔버스, 패널, 메뉴와 모달의 표시 순서](0004-ui-layers.md) | 채택 | [0011 편집기](0011-feature-api.md), [0014 미리보기](0014-library-interactions.md), [0020 서랍과 포커스](0020-navigation.md) | [클릭 대상](../proof/README.md), [모달 하단](../pdd/library.md#하단-동작-고정과-구분선) |
| 0005 | [텍스트 측정과 줄 나눔의 기준](0005-text.md) | 채택 | [0033 문자 굵기](0033-text-styles.md), [0032 인라인 입력](0032-inline-text.md), [0009 너비 재분배](0009-size-limits.md), [0010 고정점](0010-responsive.md), [0021 그리드](0021-grid.md) | [F01](../pdd/layout.md#f01), [버튼 정렬](../pdd/library.md#신청하기-버튼-정렬) |
| 0006 | [파일 형식 변경과 복원](0006-format.md) | 채택 | [0033 문자 굵기](0033-text-styles.md), [0012 편집기 정의](0012-editor-library.md), [0013 프로젝트 정의](0013-project-library.md), [0014 트리](0014-library-interactions.md), [0015 원본 ID](0015-live-library.md), [0021 그리드](0021-grid.md), [0022 프로젝트](0022-projects.md), [0023 버전 기록](0023-version-history.md), [0025 채우기와 효과](0025-layer-paints.md), [0026 이미지 자르기](0026-image-framing.md), [0027 마스크](0027-mask-groups.md), [0028 SVG 가져오기](0028-svg-import.md), [0029 레이어 변환](0029-transforms.md) | [F09](../pdd/workspace.md#f09) |
| 0007 | [편집 작업과 AI 도구의 공통 실행 경로](0007-operations.md) | 채택 | [0011 권한](0011-feature-api.md), [0016 다중 편집](0016-selection.md), [0017 트리](0017-layer-tree.md), [0018 계획](0018-change-plan.md), [0019 정렬](0019-guides.md), [0024 큰 문서](0024-large-documents.md), [0025 채우기와 효과](0025-layer-paints.md), [0028 SVG 가져오기](0028-svg-import.md), [0031 도형 연산](0031-boolean.md) | [F13](../pdd/automation.md#f13) |
| 0008 | [토큰과 컴포넌트 참조](0008-references.md) | 채택 | [0012 테마](0012-editor-library.md), [0013 중첩](0013-project-library.md), [0014 병합](0014-library-interactions.md), [0015 동기화](0015-live-library.md) | [채택한 범위](0008-references.md#채택한-범위), [삭제와 화면 재사용](0008-references.md#삭제와-화면-재사용) |
| 0009 | [최소와 최대 크기, 채우기 재분배](0009-size-limits.md) | 채택 | [0010 고정점](0010-responsive.md), [0021 그리드](0021-grid.md) | [F02](../pdd/layout.md#f02) |
| 0010 | [부모 기준 고정점과 반응형 미리보기](0010-responsive.md) | 채택 | [0016 그룹](0016-selection.md), [0017 부모 변경](0017-layer-tree.md), [0021 그리드](0021-grid.md) | [F03](../pdd/layout.md#f03) |
| 0011 | [편집기 디자인 프로젝트와 기능 API](0011-feature-api.md) | 채택 | [0012 테마 적용](0012-editor-library.md), [0015 동기화 권한](0015-live-library.md), [0018 계획 권한](0018-change-plan.md), [0022 프로젝트](0022-projects.md), [0023 버전 기록](0023-version-history.md), [0028 SVG 가져오기](0028-svg-import.md) | [F33](../pdd/forma.md#f33) |
| 0012 | [자체 프로젝트의 편집기 라이브러리](0012-editor-library.md) | 채택 | [0013 일반 프로젝트](0013-project-library.md), [0014 트리 등록](0014-library-interactions.md), [0015 원본 연결](0015-live-library.md) | [F34](../pdd/forma.md#f34) |
| 0013 | [프로젝트 라이브러리와 중첩 인스턴스](0013-project-library.md) | 채택 | [0014 트리와 병합](0014-library-interactions.md), [0015 자동 반영](0015-live-library.md) | [F35](../pdd/library.md#f35) |
| 0014 | [컴포넌트 원본, 전환과 프로젝트 병합](0014-library-interactions.md) | 채택 | [0015 자동 반영](0015-live-library.md) | [F36](../pdd/library.md#f36) |
| 0015 | [원본 레이어와 로컬 프로젝트 연결](0015-live-library.md) | 채택 | [0017 복사 시 참조](0017-layer-tree.md), [0022 프로젝트](0022-projects.md) | [F37](../pdd/library.md#f37) |
| 0016 | [형제 선택과 그룹 편집](0016-selection.md) | 채택 | [0017 부모 변경과 복사](0017-layer-tree.md), [0019 정렬](0019-guides.md), [0020 선택 복원](0020-navigation.md), [0027 마스크](0027-mask-groups.md), [0029 레이어 변환](0029-transforms.md), [0031 도형 연산](0031-boolean.md) | [F05](../pdd/editing.md#f05) |
| 0017 | [레이어 부모 변경과 페이지 복사](0017-layer-tree.md) | 채택 | [0027 마스크](0027-mask-groups.md) | [F06](../pdd/editing.md#f06) |
| 0018 | [CLI 변경 계획과 적용 확인](0018-change-plan.md) | 채택 | [0023 버전 기록](0023-version-history.md), [0031 도형 연산](0031-boolean.md) | [F14](../pdd/automation.md#f14) |
| 0019 | [화면 거리로 스냅하고 문서 좌표로 정렬하기](0019-guides.md) | 채택 | [0020 화면 복원](0020-navigation.md) | [F07](../pdd/editing.md#f07) |
| 0020 | [페이지별 화면 복원과 키보드 입력 순서](0020-navigation.md) | 채택 | [0032 인라인 입력](0032-inline-text.md), [0022 프로젝트](0022-projects.md), [0024 큰 문서](0024-large-documents.md) | [F08](../pdd/editing.md#f08) |
| 0021 | [열 수와 높이로 줄 바꿈 결정하기](0021-grid.md) | 채택 | — | [F04](../pdd/layout.md#f04) |
| 0022 | [프로젝트 선택과 자산 이동](0022-projects.md) | 채택 | [0023 버전 기록](0023-version-history.md), [0026 이미지 자르기](0026-image-framing.md) | [F10](../pdd/workspace.md#f10) |
| 0023 | [버전 기록과 충돌 복원](0023-version-history.md) | 채택 | [0024 큰 문서](0024-large-documents.md) | [F11](../pdd/workspace.md#f11) |
| 0024 | [큰 문서에서 다시 그릴 범위와 외부 변경 감지](0024-large-documents.md) | 채택 | [미리보기 저장](0024-large-documents.md#첫-화면-준비와-미리보기-저장), [전체 보기 타일](0024-large-documents.md#전체-보기-타일), [전체 보기](0024-large-documents.md#전체-보기와-문서-열기), [화면 범위](0024-large-documents.md#화면-밖-레이어와-화면-위치-구독), [조회와 미리보기](0024-large-documents.md#2026-12-28-문서-조회와-라이브러리-미리보기) | [F12](../pdd/workspace.md#f12) |
| 0025 | [겹친 채우기와 효과의 출력 범위](0025-layer-paints.md) | 채택 | [0026 이미지 자르기](0026-image-framing.md), [0029 레이어 변환](0029-transforms.md) | [F17](../pdd/graphics.md#f17) |
| 0026 | [이미지 원본과 표시 영역 분리](0026-image-framing.md) | 채택 | — | [F18](../pdd/graphics.md#2026-12-27-이미지-구도와-이동-검증) |
| 0027 | [도형을 참조하는 마스크 그룹](0027-mask-groups.md) | 채택 | — | [F18](../pdd/graphics.md#2026-12-27-마스크-그룹-검증) |
| 0028 | [로컬 SVG를 내부 레이어로 가져오기](0028-svg-import.md) | 채택 | [0030 펜과 점 편집](0030-path-editing.md) | [F18](../pdd/graphics.md#2026-12-27-로컬-svg-검증과-f18-판정) |
| 0029 | [배치 후 레이어 변환](0029-transforms.md) | 채택 | [0030 펜과 점 편집](0030-path-editing.md) | [F19](../pdd/graphics.md#f19) |
| 0030 | [펜과 경로 점 편집](0030-path-editing.md) | 채택 | [0031 도형 연산](0031-boolean.md) | [F19](../pdd/graphics.md#f19) |
| 0031 | [도형 연산 결과와 원본 복원](0031-boolean.md) | 채택 | — | [F19](../pdd/graphics.md#f19) |
| 0032 | [캔버스 텍스트 입력과 선택 범위](0032-inline-text.md) | 채택 | [0033 문자 굵기](0033-text-styles.md) | [F20](../pdd/graphics.md#f20) |
| 0033 | [문자 서식과 문단 정렬](0033-text-styles.md) | 채택 | [0037 로컬 글꼴](0037-local-fonts.md) | [F20](../pdd/graphics.md#f20) |
| 0034 | [macOS 편집기와 CLI 배포](0034-desktop.md) | 채택 | [0001 저장](0001-local-document.md) | [F31](../pdd/platform.md#f31), [F32](../pdd/platform.md#f32) |
| 0035 | [프로젝트와 파일 관리](0035-workspace.md) | 채택 | [0022 프로젝트](0022-projects.md), [0006 형식](0006-format.md) | [F10](../pdd/workspace.md#f10) |
| 0036 | [앱에서 Homebrew 업데이트 실행](0036-updates.md) | 채택 | [0034 설치와 배포](0034-desktop.md) | [F32](../pdd/platform.md#f32) |
| 0037 | [로컬 글꼴 등록과 대체 표시](0037-local-fonts.md) | 채택 | [0005 줄 나눔](0005-text.md), [0033 문자 서식](0033-text-styles.md) | [F20](../pdd/graphics.md#로컬-글꼴-등록과-대체-표시) |
| 0038 | [설치 앱 디자인 원본 연결](0038-design-source.md) | 채택 | [0011 디자인](0011-feature-api.md), [0022 프로젝트](0022-projects.md) | [F33](../pdd/forma.md#디자인-원본-연결) |
| 0039 | [프레임별 모드와 공유 스타일](0039-shared-styles.md) | 채택 | [0008 참조](0008-references.md), [0013 라이브러리](0013-project-library.md), [0025 효과](0025-layer-paints.md) | [F22](../pdd/library.md#f22) |
| 0040 | [화면 연결과 미리보기 기록](0040-prototype.md) | 채택 | [0014 상태 전환](0014-library-interactions.md) | [F25](../pdd/delivery.md#f25), [F26](../pdd/delivery.md#f26) |
| 0041 | [개발 명세](0041-inspection.md) | 채택 | [0039 토큰](0039-shared-styles.md) | [F27](../pdd/delivery.md#f27) |
| 0042 | [배율별 일괄 출력과 PDF](0042-batch-export.md) | 채택 | [0003 공통 출력](0003-layout.md), [0025 효과](0025-layer-paints.md), [0037 글꼴](0037-local-fonts.md) | [F28](../pdd/delivery.md#f28) |
| 0043 | [디자인 검사와 수정안 확인](0043-design-audit.md) | 채택 | [0018 계획](0018-change-plan.md), [0005 글자 측정](0005-text.md) | [F15](../pdd/automation.md#f15) |
| 0044 | [Figma 파일 교환](0044-figma.md) | 채택 | [0039 공유 스타일](0039-shared-styles.md), [0052 FIG 왕복](0052-fig-roundtrip.md) | [F38](../pdd/delivery.md#f38), [F39](../pdd/delivery.md#f39), [F40](../pdd/delivery.md#f40), [F41](../pdd/delivery.md#f41) |
| 0045 | [설치 앱의 AI 스킬 연결](0045-ai-skills.md) | 채택 | [0034 설치와 배포](0034-desktop.md) | [F31](../pdd/platform.md#f31) |
| 0046 | [새 버전 알림](0046-update-notice.md) | 채택 | [0036 앱 업데이트](0036-updates.md) | [F32](../pdd/platform.md#f32) |
| 0047 | [문서 전환 중 탭 바 유지](0047-document-tabs.md) | 채택 | [0020 탐색](0020-navigation.md), [0024 큰 문서](0024-large-documents.md) | [문서 탭](../pdd/workspace.md#문서-탭-유지) |
| 0048 | [공유 폴더에서 같은 문서 편집](0048-shared-file.md) | 채택 | [0022 프로젝트](0022-projects.md), [0034 설치 앱](0034-desktop.md) | [F42](../pdd/workspace.md#f42) |
| 0049 | [자체 시안의 선과 테마 연결](0049-editor-bindings.md) | 채택 | [0012 라이브러리](0012-editor-library.md), [0039 공유 스타일](0039-shared-styles.md) | [F34](../pdd/forma.md#선과-글자-크기-테마-연결) |
| 0050 | [앱과 CLI의 로컬 글꼴 공유](0050-font-registry.md) | 채택 | [0037 등록](0037-local-fonts.md), [0042 출력](0042-batch-export.md), [0044 Figma](0044-figma.md) | [F20](../pdd/graphics.md#로컬-글꼴-관리), [F28](../pdd/delivery.md#cli에서-로컬-글꼴로-출력하기) |
| 0051 | [글자 렌더링과 이미지 음영](0051-render-precision.md) | 채택 | [0026 이미지 구도](0026-image-framing.md), [0050 글꼴](0050-font-registry.md) | [검증](../pdd/graphics.md#글자-렌더링과-이미지-음영) |
| 0052 | [FIG 왕복 변환의 손실 판정과 수정 순서](0052-fig-roundtrip.md) | 채택 | [0044 파일 교환](0044-figma.md), [0040 화면 연결](0040-prototype.md), [0054 편집 차이](0054-fig-editing.md) | [F43](../pdd/delivery.md#f43), [지연과 클릭](../pdd/delivery.md#0052-동작이-있는-예제), [변형 전환](../pdd/delivery.md#0052-변형-전환) |
| 0053 | [공유 문서의 글꼴을 다른 Mac에서 자동 등록](0053-shared-fonts.md) | 일부 채택 | [0048 공유 폴더](0048-shared-file.md), [0050 글꼴](0050-font-registry.md) | [F42](../pdd/workspace.md#f42), [F20](../pdd/graphics.md#로컬-글꼴-관리) |
| 0054 | [FIG 왕복 후 편집 차이의 판정 기준](0054-fig-editing.md) | 일부 채택 | [0052 FIG 왕복](0052-fig-roundtrip.md) | [F43 편집 검증](../pdd/delivery.md#0054-편집-검증) |

## 남은 결정

- [0053](0053-shared-fonts.md)은 [문자별 대체](../pdd/graphics.md#원본-윤곽과-문자별-대체-표시)와 [오류 복구](../pdd/workspace.md#공유-글꼴의-도착-순서와-복구)를 확인했다. 두 Mac의 iCloud Drive에서 전송과 재열기를 확인한다.
- [0054](0054-fig-editing.md)는 [변수 표시, 배율과 채우기](../pdd/delivery.md#0054-편집-검증)를 확인했다. [그림자, 벡터 직접 편집](../pdd/delivery.md#0054-직접-편집)을 확인했고 [외부 라이브러리 게시와 수신](../pdd/delivery.md#외부-라이브러리-전파-보류)은 보류했다.

[MCP 어댑터 F16](../pdd/automation.md#f16)은 보류 중이다. AI 도구는 [로컬 CLI](0007-operations.md)로 편집한다.

## 기록 방법

1. 기존 결정과 후속 기록을 확인한다. 새 파일명은 네 자리 일련번호와 짧은 영문 주제로 짓는다.
2. 제목 아래에 날짜와 상태를 쓴다. 상태는 제안, 일부 채택, 채택, 보류, 대체 중에서 고른다. 제안에는 판정 조건을, 일부 채택에는 적용 범위와 남은 조건을 적는다.
3. 문제, 대안별 제약, 선택한 규칙과 이유, 영향을 적는다. 관련 코드와 PDD를 상대 링크로 연결한다. 실행 환경, 명령, 관측값은 PDD에 남긴다.
4. 주제별 표와 결정 목록에 새 기록을 추가한다. 기존 결정을 바꾸면 원문을 보존하고 두 기록을 서로 연결한다. 바뀐 규칙과 유지한 규칙을 구분한다.
