# 🧾 영수증 정리 (Receipt Auto-Organizer)

영수증을 찍으면 **상호·날짜·시간·금액·결제수단·카테고리·품목**을 자동으로 뽑아 월별 가계부로 정리해 주는 모바일 웹앱(PWA)입니다.
서버 없이 동작하며, 모든 데이터는 기기의 브라우저(IndexedDB)에만 저장됩니다.

## 기능

- 📷 **촬영/갤러리 업로드**: 여러 장 한꺼번에 선택하면 한 장씩 확인하며 저장합니다. PC에서는 끌어다 놓기도 됩니다.
- 🤖 **세 가지 인식 방식** (⚙️ 설정에서 선택)
  - **기기 OCR (기본, 무료)**: Tesseract.js(한국어+영어)로 글자를 읽고, 규칙 기반 파서가 `합계/결제금액/받을금액`, 날짜 형식, `상호:` 라벨 등을 찾아냅니다. 언어 데이터는 처음 한 번 내려받은 뒤 캐시됩니다.
  - **Claude**: Anthropic API 키로 Claude가 사진을 직접 읽어 구조화된 JSON으로 돌려줍니다. 흐릿하거나 구겨진 영수증, 품목 정리에 강합니다.
  - **Gemini**: Google AI Studio API 키로 Gemini가 같은 방식으로 읽습니다. 무료 사용량이 있습니다.
  - AI 인식이 실패하면 자동으로 기기 OCR로 대신 읽습니다.
- 🏷️ **자동 카테고리**: 식비 / 카페·간식 / 마트·생활 / 교통·차량 / 쇼핑 / 의료·건강 / 문화·여가 / 주거·통신 / 기타
- ✏️ **직접 입력**: 영수증 없는 현금 지출·계좌이체도 ✏️ 버튼으로 기록
- 📌 **가게별 카테고리 기억**: 한 번 고친 카테고리를 가게 이름 기준(지점명 무시)으로 기억해 다음부터 자동 적용. 기존 영수증 카테고리를 바꾸면 같은 가게 영수증도 함께 바꿀지 물어봄
- 💾 **백업/복원**: 사진·카테고리 규칙까지 JSON 파일 하나로 저장(휴대폰에서는 공유 시트로 iCloud·Google Drive 등에 저장), 다른 기기에서 불러오기. 같은 영수증은 더 최근에 고친 쪽을 유지. 백업 안 된 영수증이 쌓이면 메인 화면에서 알림 (API 키는 포함하지 않음)
- ✏️ **저장 전 확인·수정**, 같은 날 같은 금액의 **중복 경고**
- 📊 **월별 합계 + 카테고리별 비율**, 날짜별 그룹 목록, 검색·카테고리 필터
- 📥 **CSV 내보내기** (Excel에서 한글이 깨지지 않도록 BOM 포함)
- 📱 홈 화면에 설치 가능 (PWA), 다크 모드 지원

## 실행

```bash
cd receipt-app
npm install
npm run dev        # http://localhost:5173 (같은 Wi‑Fi의 휴대폰에서 접속 가능)
npm test           # 파서 단위 테스트
npm run build      # dist/ 에 정적 파일 생성 → 아무 정적 호스팅에 올리면 끝
```

> 휴대폰 카메라 바로 열기와 PWA 설치는 **HTTPS**(또는 localhost)에서만 동작합니다. GitHub Pages, Netlify, Vercel 등에 `dist/`를 올리면 됩니다.

## 휴대폰에서 쓰기 (GitHub Pages 배포)

`.github/workflows/deploy-pages.yml`이 `main`에 `receipt-app/` 변경이 올라올 때마다 자동으로 빌드·배포합니다.

1. 저장소 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 설정 (처음 한 번만)
2. 이 브랜치를 `main`에 병합
3. **Actions** 탭에서 배포가 끝나면 `https://<사용자명>.github.io/<저장소명>/` 으로 접속
4. 휴대폰 브라우저 메뉴에서 **홈 화면에 추가** → 앱처럼 사용

## AI 인식(Claude / Gemini) 사용 시 참고

- **Claude 키**: [Claude Console](https://platform.claude.com) → API Keys (크레딧 충전 필요). 기본 모델은 Opus 5.5이고 Sonnet 5.5 / Haiku 5.5(가장 저렴)로 바꿀 수 있습니다.
- **Gemini 키**: [Google AI Studio](https://aistudio.google.com) → Get API key. 기본 모델은 `gemini-3.8-flash`이고, 설정에서 다른 모델 이름을 직접 입력할 수 있습니다. 무료 등급에서는 보낸 데이터가 Google 서비스 개선에 쓰일 수 있으니 조건을 확인하세요.
- 키는 해당 기기의 `localStorage`에만 저장되고, 사진은 인식할 때만 선택한 AI로 전송됩니다.
- 정적 앱이라 브라우저에서 API를 직접 호출합니다. **본인 기기에서 본인 키로 쓰는 용도**에 맞는 방식이며, 여러 사람에게 공개 서비스로 배포하려면 키를 서버 쪽에 두는 작은 프록시를 두는 것이 안전합니다.

## 구조

```
src/
  main.js        화면·흐름 (촬영 → 인식 → 확인 → 저장, 목록/요약, CSV)
  parser.js      OCR 텍스트 → 영수증 필드 (규칙 기반)
  categories.js  카테고리 정의와 키워드 분류
  ocr.js         Tesseract.js 래퍼
  extract-prompt.js  AI 공통 지시문·JSON 스키마
  claude.js      Claude 비전
  gemini.js      Gemini 비전
  image.js       사진 축소/썸네일
  db.js          IndexedDB 저장소
  rules.js       가게별 카테고리 기억
  backup.js      백업 파일 만들기·읽기·병합
tests/          파서·규칙·백업 단위 테스트
public/          manifest, service worker, 아이콘
```
