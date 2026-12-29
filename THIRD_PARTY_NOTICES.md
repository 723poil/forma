# 외부 라이브러리와 자산

[잠금 파일](package-lock.json)에 고정한 버전과 저장소에 포함한 자산을 기준으로 정리했다. 각 라이선스는 해당 구성 요소에 적용된다.

## Forma 예제 이미지

[매듭 이미지](examples/knot.png)는 2026-12-27 Forma 예제를 만들 때 Node.js 스크립트로 렌더링한 1152×1152 PNG다. 곡선의 반경과 위상, 회전, 명암을 조정하고 400px 미리보기를 거쳐 원본을 생성했다. [프로젝트 MIT 라이선스](LICENSE)를 적용한다.

## 저장소에 포함한 외부 자산

| 자산 | 라이선스와 저작권 고지 | 사용 위치 |
| --- | --- | --- |
| Pretendard | [OFL 1.1](assets/pretendard-LICENSE.txt) | [글꼴 파일](assets/pretendard.woff2) |
| Inter, Space Grotesk | [Inter OFL 1.1](assets/inter-LICENSE.txt), [Space Grotesk OFL 1.1](assets/space-grotesk-LICENSE.txt) | [자르기](docs/pdd/evidence/paints/crop.svg), [효과 포함](docs/pdd/evidence/paints/effects.svg) SVG에 포함한 Fontsource Variable 6.0.0 글꼴 |
| Lucide, Feather | [ISC, MIT](assets/lucide-LICENSE.txt) | 편집기 화면의 아이콘 |

[OFL 1.1](https://openfontlicense.org/open-font-license-official-text/)은 글꼴을 앱에 포함해 배포할 수 있도록 허용한다. 글꼴 파일을 배포할 때 저작권 고지와 라이선스를 함께 제공한다. 글꼴 자체를 단독으로 판매할 수 없다. Pretendard를 수정해 배포할 때는 예약된 글꼴 이름 조건을 확인한다.

## 설치할 때 받는 코드

| 구성 요소 | 라이선스 |
| --- | --- |
| React, React DOM 19.3.1, scheduler 0.28.0 | MIT |
| lucide-react 0.544.0 | ISC, Feather 유래 부분은 MIT |
| clipper-lib 6.4.2 | [Boost Software License 1.0](assets/clipper-LICENSE.txt), [내장 JSBN 고지](assets/jsbn-LICENSE.txt) |
| saxes 6.0.0 | ISC |
| svg-pathdata 8.0.0, xmlchars 2.2.0 | MIT |
| esbuild 0.28.2와 플랫폼별 실행 파일 | MIT |
| pdf-lib 1.17.1, @pdf-lib/standard-fonts 1.0.0, @pdf-lib/upng 1.0.1, fflate 0.8.4 | MIT |
| @open-pencil/fig, kiwi, scene-graph, std 0.19.0 | MIT, Kiwi 고지 포함 |
| @hpcc-js/wasm-zstd | Apache-2.0, 내장 zstd와 관련 고지 포함 |
| js-base64 | BSD-3-Clause |
| @noble/hashes, bidi-js, culori, es-toolkit, image-size, nanoevents, postcss-value-parser, require-from-string, svgpath, ufo, valibot | MIT |
| pako 1.0.11 | MIT, Zlib |
| tslib 1.14.1 | 0BSD |
| TypeScript 5.9.3, playwright-core 1.66.1 | Apache-2.0 |
| Prettier, @types 패키지, csstype, undici-types | MIT |

## Clipper와 JSBN

clipper-lib의 BSL은 [Boost Software License 1.0](https://www.boost.org/LICENSE_1_0.txt)이다. 도형 연산에 쓰는 JavaScript 이식본 6.4.2.2에는 Tom Wu의 JSBN이 들어 있다. JSBN은 수정과 상업적 재배포를 허용하며 저작권 고지, 허가문과 면책문을 온전히 보존해야 한다.

[JSBN 보관본](https://github.com/andyperlitch/jsbn/blob/8c0e93ee5dc989013d3fde318c383e7a692ab712/LICENSE)의 원문에 더해 Clipper에 남은 2005년과 2005–2009년 저작권 표기를 함께 보존한다. [빌드 스크립트](scripts/build.mjs)는 두 라이선스를 `app.js` 끝에 주석으로 넣는다. 데스크톱 앱에서 코드를 다시 압축하거나 별도로 묶을 때도 같은 고지를 유지한다.

## macOS 설치본

[설치본 빌드](desktop/prepare.mjs)는 사용한 라이브러리와 글꼴의 고지를 Resources/runtime/NOTICES.txt에 모은다. saxes 6.0.0은 [해당 태그의 원문](desktop/licenses/saxes.txt)을 사용한다. SVG는 포함한 글꼴의 고지를 스타일에 기록한다.

Electron 45.8.1의 MIT 라이선스와 Chromium 고지는 Resources의 LICENSE.electron.txt와 LICENSES.chromium.html에 있다. FFmpeg의 대응 소스와 패치, [빌드 안내](desktop/licenses/SOURCES.md)는 설치 파일과 같은 릴리스의 소스 ZIP으로 제공한다. 이 라이브러리의 수정과 디버깅을 위한 역공학을 제한하지 않는다.
