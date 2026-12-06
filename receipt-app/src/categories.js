// 카테고리 정의와 키워드 기반 자동 분류
export const CATEGORIES = [
  { id: 'food', label: '식비', emoji: '🍚', color: '#f97316' },
  { id: 'cafe', label: '카페·간식', emoji: '☕', color: '#a16207' },
  { id: 'grocery', label: '마트·생활', emoji: '🛒', color: '#16a34a' },
  { id: 'transport', label: '교통·차량', emoji: '🚗', color: '#2563eb' },
  { id: 'shopping', label: '쇼핑', emoji: '🛍️', color: '#db2777' },
  { id: 'health', label: '의료·건강', emoji: '💊', color: '#dc2626' },
  { id: 'culture', label: '문화·여가', emoji: '🎬', color: '#7c3aed' },
  { id: 'bills', label: '주거·통신', emoji: '🏠', color: '#0891b2' },
  { id: 'etc', label: '기타', emoji: '🧾', color: '#64748b' },
];

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id);

export function getCategory(id) {
  return CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
}

// 순서가 중요: 먼저 매칭되는 카테고리를 사용 (더 구체적인 것을 위에)
const KEYWORDS = [
  ['cafe', ['스타벅스', 'starbucks', '이디야', '투썸', '메가커피', '메가mgc', '컴포즈', '빽다방', '폴바셋', '할리스', '커피', 'coffee', '카페', 'cafe', '베이커리', '파리바게뜨', '뚜레쥬르', '던킨', '배스킨', '설빙', '디저트', '공차', '아이스크림']],
  ['transport', ['주유', '오일', 'gs칼텍스', 'sk에너지', 's-oil', '에쓰오일', '현대오일뱅크', '충전소', '택시', '주차', '하이패스', '톨게이트', '고속도로', '코레일', 'korail', 'srt', '버스', '지하철', '티머니', '카카오t', '세차', '정비']],
  ['health', ['약국', '병원', '의원', '치과', '한의원', '안과', '피부과', '내과', '정형외과', '소아과', '이비인후과', '메디컬', '헬스', '올리브영', '랄라블라']],
  ['grocery', ['이마트', 'emart', '홈플러스', '롯데마트', '코스트코', 'costco', '트레이더스', '하나로', '농협', '마트', 'gs25', 'cu ', 'cu편의점', '세븐일레븐', '7-eleven', '이마트24', '미니스톱', '편의점', '다이소', '슈퍼', '정육', '청과', '쿠팡', '마켓컬리', '컬리']],
  ['culture', ['cgv', '메가박스', '롯데시네마', '영화', '서점', '교보문고', '영풍문고', '알라딘', 'yes24', '노래', '코인노래', 'pc방', '볼링', '당구', '공연', '티켓', '박물관', '전시', '놀이공원', '에버랜드', '롯데월드', '헬스장', '필라테스', '요가']],
  ['bills', ['통신', 'skt', 'kt ', 'lg유플러스', '유플러스', '관리비', '전기', '가스', '수도', '한국전력', '도시가스', '월세', '인터넷']],
  ['shopping', ['백화점', '아울렛', '유니클로', '무신사', '자라', 'zara', 'h&m', '나이키', '아디다스', '전자', '하이마트', '삼성스토어', '애플', '의류', '패션', '신발', '쇼핑']],
  ['food', ['식당', '음식', '김밥', '분식', '치킨', '피자', '버거', '맥도날드', '롯데리아', '버거킹', '맘스터치', 'kfc', '서브웨이', '국밥', '고기', '갈비', '삼겹', '횟집', '초밥', '스시', '라멘', '우동', '짜장', '중국집', '반점', '마라', '쌀국수', '돈까스', '떡볶이', '족발', '보쌈', '찌개', '냉면', '포차', '호프', '주점', '이자카야', '레스토랑', '뷔페', '배달의민족', '요기요', '한식', '양식', '일식', '중식', '푸드', 'food', '키친', 'kitchen', '식육', '정식', '밥']],
];

export function guessCategory(text) {
  if (!text) return 'etc';
  const t = String(text).toLowerCase();
  for (const [id, words] of KEYWORDS) {
    if (words.some((w) => t.includes(w))) return id;
  }
  return 'etc';
}
