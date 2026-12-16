// ==========================================
// ACE² Lab 상주 맛집 지도 & 룰렛 애플리케이션
// ==========================================

// 기본 설정 및 정확한 중심 좌표 (경북대학교 상주캠퍼스 제7호관 ACE² Lab: 07번 건물)
const CAMPUS_COORDS = [36.3798, 128.1456]; // 경북대 상주캠퍼스 7호관 (ACE² Lab 실제 건물 좌표)
const DEFAULT_CENTER = [36.4300, 128.1600]; // 상주캠퍼스, 시내, 외서면 조망 뷰
const DEFAULT_ZOOM = 11;

let map;
let markers = [];
let restaurants = [];
let currentRegion = 'ALL';
let currentCategory = 'ALL';
let currentSearch = '';
let currentSort = 'rating';
let selectedRestaurant = null;

// DOM 요소 캐싱
const restaurantListEl = document.getElementById('restaurantList');
const searchInputEl = document.getElementById('searchInput');
const regionSelectEl = document.getElementById('regionSelect');
const categoryFiltersEl = document.getElementById('categoryFilters');
const resultSummaryEl = document.getElementById('resultSummary');
const countAllEl = document.getElementById('countAll');
const sortSelectEl = document.getElementById('sortSelect');
const resetMapBtn = document.getElementById('resetMapBtn');

// 룰렛 모달 관련 요소
const rouletteBtn = document.getElementById('rouletteBtn');
const rouletteModal = document.getElementById('rouletteModal');
const closeModalBtn = document.getElementById('closeModalBtn');
const startRouletteBtn = document.getElementById('startRouletteBtn');
const rouletteRegionSelectEl = document.getElementById('rouletteRegionSelect');
const rouletteRoller = document.getElementById('rouletteRoller');
const rollerName = document.getElementById('rollerName');
const rollerSub = document.getElementById('rollerSub');
const diceGraphic = document.getElementById('diceGraphic');
const resultCard = document.getElementById('resultCard');
const resultBadge = document.getElementById('resultBadge');
const resultName = document.getElementById('resultName');
const resultSignature = document.getElementById('resultSignature');
const resultReview = document.getElementById('resultReview');
const resultNaverLink = document.getElementById('resultNaverLink');
const focusMapBtn = document.getElementById('focusMapBtn');

// 주소 기반 자동 지역 추출 (신규 지역 추가 시 자동 반영)
function getRegion(item) {
  if (item.region) return item.region;
  const addr = item.address || '';
  if (addr.includes('상주시')) return '상주';
  if (addr.includes('경주시')) return '경주';
  if (addr.startsWith('서울')) return '서울';
  if (addr.startsWith('경기')) return '경기';
  if (addr.startsWith('인천')) return '인천';
  if (addr.startsWith('대구')) return '대구';
  if (addr.startsWith('울산')) return '울산';
  if (addr.startsWith('부산')) return '부산';
  if (addr.startsWith('대전')) return '대전';
  if (addr.startsWith('광주') || addr.startsWith('전남광주')) return '광주';
  if (addr.startsWith('세종')) return '세종';
  if (addr.startsWith('제주')) return '제주';
  if (addr.startsWith('강원')) return '강원';
  if (addr.startsWith('충청북') || addr.startsWith('충북')) return '충북';
  if (addr.startsWith('충청남') || addr.startsWith('충남')) return '충남';
  if (addr.startsWith('전북') || addr.startsWith('전라북')) return '전북';
  if (addr.startsWith('전라남') || addr.startsWith('전남')) return '전남';
  if (addr.startsWith('경상북') || addr.startsWith('경북')) return '경북';
  if (addr.startsWith('경상남') || addr.startsWith('경남')) return '경남';
  return '기타';
}

// 지역 드롭다운 옵션 동적 생성 (사이드바 + 룰렛 모달 공용)
function populateRegionSelects() {
  const counts = {};
  restaurants.forEach(item => {
    const r = getRegion(item);
    counts[r] = (counts[r] || 0) + 1;
  });

  // 상주(연구실 본거지)를 최상단, 나머지는 등록 수 내림차순 정렬
  const regions = Object.keys(counts).sort((a, b) => {
    if (a === '상주') return -1;
    if (b === '상주') return 1;
    if (counts[b] !== counts[a]) return counts[b] - counts[a];
    return a.localeCompare(b, 'ko');
  });

  const optionsHtml = [
    `<option value="ALL">🗺️ 전국 전체 (${restaurants.length}곳)</option>`,
    ...regions.map(r => `<option value="${r}">📍 ${r} (${counts[r]}곳)</option>`)
  ].join('');

  if (regionSelectEl) {
    regionSelectEl.innerHTML = optionsHtml;
    regionSelectEl.value = currentRegion;
  }
  if (rouletteRegionSelectEl) {
    rouletteRegionSelectEl.innerHTML = optionsHtml;
    rouletteRegionSelectEl.value = currentRegion;
  }
}

// 선택 지역에 맞게 지도 자동 이동 (flyTo / flyToBounds)
function flyToRegion(region) {
  const targets = region === 'ALL'
    ? restaurants
    : restaurants.filter(item => getRegion(item) === region);

  if (targets.length === 0) return;

  if (targets.length === 1) {
    map.flyTo([targets[0].lat, targets[0].lng], 15, { animate: true, duration: 0.9 });
    return;
  }

  const latLngs = targets.map(t => [t.lat, t.lng]);
  if (region === '상주') {
    latLngs.push(CAMPUS_COORDS);
  }
  const bounds = L.latLngBounds(latLngs);
  map.flyToBounds(bounds, {
    padding: [45, 45],
    maxZoom: region === 'ALL' ? 8 : 14,
    duration: 0.9
  });
}

// 1. 지도 초기화 (Leaflet: API Key 불필요)
function initMap() {
  map = L.map('map', {
    zoomControl: false
  }).setView(DEFAULT_CENTER, DEFAULT_ZOOM);

  // 줌 컨트롤 위치 우하단으로 이동
  L.control.zoom({ position: 'bottomright' }).addTo(map);

  // OpenStreetMap 타일 레이어 추가
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors | ACE² Lab'
  }).addTo(map);

  // 캠퍼스 메인 랜드마크 마커 (경북대학교 ACE² LAB - 윗첨자 완벽 적용)
  const campusIcon = L.divIcon({
    className: 'custom-campus-marker',
    html: `<div style="background:#c51b27;color:#fff;padding:6px 14px;border-radius:20px;font-size:12px;font-weight:700;white-space:nowrap;box-shadow:0 3px 8px rgba(0,0,0,0.35);border:2px solid #fff;display:inline-flex;align-items:center;gap:6px;"><i class="fa-solid fa-flask"></i> 경북대학교 ACE&sup2;&nbsp;LAB</div>`,
    iconSize: [175, 30],
    iconAnchor: [87, 15]
  });
  L.marker(CAMPUS_COORDS, { icon: campusIcon })
    .addTo(map)
    .bindPopup(`
      <div style="padding:4px;min-width:180px;">
        <strong style="font-size:14px;color:#0f172a;">경북대학교 ACE&sup2; LAB</strong><br>
        <span style="font-size:12px;color:#c51b27;font-weight:700;"><i class="fa-solid fa-location-dot"></i> 상주캠퍼스 7호관</span><br>
        <small style="color:#64748b;font-size:11px;">(Active Cognition, Embodiment & Environment)</small>
      </div>
    `);
}

// 2. 맛집 데이터 로드 (JSON fetch + Fallback)
async function loadRestaurants() {
  try {
    const res = await fetch('./data/restaurants.json?v=32.0');
    if (!res.ok) throw new Error('Fetch failed');
    restaurants = await res.json();
  } catch (error) {
    console.warn('JSON 직접 로드 실패 (file:// 프로토콜 등). 기본 내장 데이터를 활용합니다.', error);
    // Fallback 데이터 (실제 등록된 전국 맛집 103곳)
    restaurants = [
      {
        id: 1,
        name: "청자",
        category: "중식",
        signature: "불맛 짬뽕, 탕수육, 짜장면",
        price_range: "8,000원 ~ 20,000원",
        rating: 4.8,
        lab_review: "상주 외서면 북상주로의 숨은 로컬 찐 맛집! 얼큰한 불맛 짬뽕과 바삭한 탕수육으로 연구실원들이 손꼽는 중식당입니다.",
        address: "경상북도 상주시 외서면 북상주로 539-5",
        lat: 36.4782,
        lng: 128.1733,
        naver_search_url: "https://map.naver.com/p/search/상주 외서면 청자",
        tags: ["연구실추천", "로컬맛집", "짬뽕", "중식"]
      },
      {
        id: 2,
        name: "무양주택",
        category: "카페",
        signature: "무양 크림라떼, 바닐라빈 라떼, 수제 디저트",
        price_range: "5,000원대",
        rating: 4.9,
        lab_review: "상주 동수1길에 위치한 옛 주택 개조 감성 카페. 커피 향이 깊고 조용해서 랩미팅 후 커피 한잔이나 페이퍼 정리하기에 최적입니다.",
        address: "경상북도 상주시 동수1길 67 무양주택",
        lat: 36.4197,
        lng: 128.1550,
        naver_search_url: "https://map.naver.com/p/search/상주 무양주택",
        tags: ["연구실픽", "감성카페", "크림라떼", "디저트"]
      },
      {
        id: 3,
        name: "선산 김치 곱창",
        category: "회식/고기",
        signature: "김치 곱창전골, 볶음밥",
        price_range: "10,000원 ~ 15,000원",
        rating: 4.7,
        lab_review: "얼큰하고 칼칼한 김치 곱창전골에 라면사리와 볶음밥은 국룰! 연구실 회식 및 든든한 저녁 메뉴로 강력 추천.",
        address: "경상북도 상주시 성동로 16",
        lat: 36.4135,
        lng: 128.1709,
        naver_search_url: "https://map.naver.com/p/search/상주 선산김치곱창",
        tags: ["곱창전골", "회식추천", "칼칼한국물", "성동동"]
      },
      {
        id: 4,
        name: "신라스시",
        category: "일식",
        signature: "모둠 초밥, 특선 스시 세트, 연어 초밥",
        price_range: "12,000원 ~ 25,000원",
        rating: 4.6,
        lab_review: "상주 서문동(서문사거리 인근)에 위치한 신선한 네타와 깔끔한 손맛의 로컬 스시 맛집. 정갈하고 맛있는 초밥이 생각날 때 연구원들이 즐겨 찾는 일식당.",
        address: "경상북도 상주시 서문동 51-5 (삼백로 121)",
        lat: 36.4162,
        lng: 128.1583,
        naver_search_url: "https://map.naver.com/p/search/상주 서문동 51-5",
        tags: ["일식", "초밥", "스시맛집", "서문동", "점심추천"]
      },
      {
        id: 5,
        name: "양식당",
        category: "양식",
        signature: "수제 파스타, 리조또, 스테이크 플레이트",
        price_range: "13,000원 ~ 28,000원",
        rating: 4.6,
        lab_review: "상주 복룡동 골목에 위치한 분위기 좋은 양식 레스토랑. 감각적인 요리와 정갈한 파스타로 특별한 날 식사하기 좋은 곳.",
        address: "경상북도 상주시 복룡3길 41-26",
        lat: 36.4178,
        lng: 128.1728,
        naver_search_url: "https://map.naver.com/p/search/상주 복룡3길 양식당",
        tags: ["양식", "파스타", "복룡동", "분위기", "데이트"]
      },
      {
        id: 6,
        name: "상주공간",
        category: "카페",
        signature: "브런치 플레이트, 시그니처 커피, 수제 베이커리",
        price_range: "6,000원 ~ 14,000원",
        rating: 4.8,
        lab_review: "상주 남성동 골목에 위치한 아늑하고 감각적인 브런치 카페. 주말 브런치나 여유로운 미팅에 안성맞춤입니다.",
        address: "경상북도 상주시 남성2길 22",
        lat: 36.4132,
        lng: 128.1640,
        naver_search_url: "https://map.naver.com/p/search/상주공간",
        tags: ["브런치", "감성카페", "디저트", "남성동"]
      },
      {
        id: 7,
        name: "노고록",
        category: "한식",
        signature: "한우곰탕, 돼지곰탕, 지슬사리곰탕",
        price_range: "8,000원 ~ 12,000원",
        rating: 4.8,
        lab_review: "제주 서귀포 중문동에 위치한 정갈하고 맑은 곰탕 맛집. '여유롭고 편안하게'라는 뜻의 제주어처럼 깔끔한 분위기와 깊은 국물이 일품으로, 학회나 제주 일정 시 든든한 식사로 손꼽히는 곳.",
        address: "제주특별자치도 서귀포시 천제연로207번길 7 가동 1층 103호",
        lat: 33.2523,
        lng: 126.4266,
        naver_search_url: "https://map.naver.com/p/search/제주 서귀포 노고록",
        tags: ["한식", "곰탕", "제주도", "중문맛집", "착한가격"]
      },
      {
        id: 8,
        name: "무드 (MOOD)",
        category: "카페",
        signature: "수제 소금빵, 명란소금빵, 트러플소금빵, 커피",
        price_range: "3,500원 ~ 6,500원",
        rating: 4.9,
        lab_review: "제주공항 인근 연동에 위치한 소금빵 전문 베이커리. 겉바속촉의 식감과 진한 버터 풍미로 웨이팅이 이어지는 베이커리 맛집. 제주 학회나 출장 시 공항 오가는 길에 들르기 좋습니다.",
        address: "제주특별자치도 제주시 제성1길 25 1층",
        lat: 33.5023,
        lng: 126.5047,
        naver_search_url: "https://map.naver.com/p/search/제주 제성1길 무드",
        tags: ["베이커리", "소금빵", "디저트", "제주공항", "카페"]
      },
      {
        id: 9,
        name: "하이디라오 명동점",
        category: "중식",
        signature: "마라·토마토·삼선 훠궈, 새우완자, 쿵푸면",
        price_range: "30,000원 ~ 50,000원",
        rating: 4.7,
        lab_review: "을지로입구역 인근 명동 중심에 위치한 하이디라오 대표 지점. 다양한 탕 조합과 셀프 소스바, 친절한 서비스로 서울 일정이나 모임 때 방문하기 좋습니다.",
        address: "서울특별시 중구 명동3길 36, 마이티빌딩 1층",
        lat: 37.5653,
        lng: 126.9837,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 명동점",
        tags: ["중식", "훠궈", "하이디라오", "서울", "명동"]
      },
      {
        id: 10,
        name: "하이디라오 서초점",
        category: "중식",
        signature: "마라·토마토·삼선 훠궈, 새우완자, 쿵푸면",
        price_range: "30,000원 ~ 50,000원",
        rating: 4.7,
        lab_review: "강남·신논현역 인근(구 강남점)에 위치한 하이디라오 인기 매장. 진한 마라탕·토마토탕 조합과 수준 높은 서비스로 학회·세미나 후 회식 장소로 제격입니다.",
        address: "서울특별시 서초구 서초대로77길 54, 서초W타워 2층",
        lat: 37.5026,
        lng: 127.0248,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 서초점",
        tags: ["중식", "훠궈", "하이디라오", "서울", "강남서초"]
      },
      {
        id: 11,
        name: "하이디라오 홍대점",
        category: "중식",
        signature: "마라·토마토·삼선 훠궈, 새우완자, 쿵푸면",
        price_range: "30,000원 ~ 50,000원",
        rating: 4.7,
        lab_review: "홍대입구역 바로 앞 와이즈파크 5층에 자리한 하이디라오. 접근성이 뛰어나고 활기찬 분위기로 늦은 시간까지 훠궈를 즐기기 좋습니다.",
        address: "서울특별시 마포구 양화로 176, 와이즈파크 5층",
        lat: 37.5572,
        lng: 126.9250,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 홍대점",
        tags: ["중식", "훠궈", "하이디라오", "서울", "홍대"]
      },
      {
        id: 12,
        name: "하이디라오 건대지점",
        category: "중식",
        signature: "마라·토마토·삼선 훠궈, 새우완자, 쿵푸면",
        price_range: "30,000원 ~ 50,000원",
        rating: 4.7,
        lab_review: "건대입구역 스타시티 영존에 위치한 하이디라오. 넓고 쾌적한 매장과 탄탄한 셀프 소스바 구성으로 성수·건대권 모임 장소로 인기가 높습니다.",
        address: "서울특별시 광진구 능동로 110, 스타시티 영존 A동 2층",
        lat: 37.5409,
        lng: 127.0714,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 건대지점",
        tags: ["중식", "훠궈", "하이디라오", "서울", "건대"]
      },
      {
        id: 13,
        name: "하이디라오 대학로점",
        category: "중식",
        signature: "마라·토마토·삼선 훠궈, 새우완자, 쿵푸면",
        price_range: "30,000원 ~ 50,000원",
        rating: 4.7,
        lab_review: "혜화역 1번 출구 인근 대학로에 위치한 하이디라오. 공연 관람 전후나 종로권 방문 시 깔끔한 훠궈와 쿵푸면 퍼포먼스를 즐길 수 있습니다.",
        address: "서울특별시 종로구 대학로 146, 혜화동씨티밸리 3층",
        lat: 37.5842,
        lng: 127.0019,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 대학로점",
        tags: ["중식", "훠궈", "하이디라오", "서울", "대학로"]
      },
      {
        id: 14,
        name: "하이디라오 영등포지점",
        category: "중식",
        signature: "마라·토마토·삼선 훠궈, 새우완자, 쿵푸면",
        price_range: "30,000원 ~ 50,000원",
        rating: 4.7,
        lab_review: "영등포역 인근 페어필드 메리어트 호텔 2층에 위치한 하이디라오. KTX·기차 이용 시 동선이 편리해 서울 출장 중 들르기 좋은 지점입니다.",
        address: "서울특별시 영등포구 경인로 870, 페어필드 바이 메리어트 서울 2층",
        lat: 37.5170,
        lng: 126.9093,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 영등포지점",
        tags: ["중식", "훠궈", "하이디라오", "서울", "영등포"]
      },
      {
        id: 15,
        name: "하이디라오 코엑스점",
        category: "중식",
        signature: "마라·토마토·삼선 훠궈, 새우완자, 쿵푸면",
        price_range: "30,000원 ~ 50,000원",
        rating: 4.7,
        lab_review: "삼성역 코엑스 컨벤션별관 지하 2층에 위치한 하이디라오. 코엑스 학회나 전시회 일정 후 연구실 멤버들과 든든하게 훠궈를 즐기기 최적입니다.",
        address: "서울특별시 강남구 테헤란로87길 58, 컨벤션별관 지하 2층",
        lat: 37.5120,
        lng: 127.0575,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 코엑스점",
        tags: ["중식", "훠궈", "하이디라오", "서울", "코엑스"]
      },
      {
        id: 16,
        name: "하이디라오 가산점",
        category: "중식",
        signature: "마라·토마토·삼선 훠궈, 새우완자, 쿵푸면",
        price_range: "30,000원 ~ 50,000원",
        rating: 4.8,
        lab_review: "현대시티아울렛 가산점 6층에 오픈한 깔끔하고 넓은 하이디라오 매장. 칸막이 좌석과 단체 룸이 잘 갖춰져 있고 주차 접근성이 우수합니다.",
        address: "서울특별시 금천구 디지털로10길 9, 현대시티아울렛 가산점 6층",
        lat: 37.4778,
        lng: 126.8889,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 가산점",
        tags: ["중식", "훠궈", "하이디라오", "서울", "가산"]
      },
      {
        id: 17,
        name: "하이디라오 청량리점",
        category: "중식",
        signature: "마라·토마토·삼선 훠궈, 새우완자, 쿵푸면",
        price_range: "30,000원 ~ 50,000원",
        rating: 4.8,
        lab_review: "롯데몰 청량리점 4층에 자리한 강북 최대 규모 하이디라오 신규 매장. 고급스러운 인테리어와 프라이빗 단체 룸, 변검·쿵푸면 볼거리가 풍성합니다.",
        address: "서울특별시 동대문구 왕산로 200, 롯데몰 청량리점 4층",
        lat: 37.5798,
        lng: 127.0465,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 청량리점",
        tags: ["중식", "훠궈", "하이디라오", "서울", "청량리"]
      },
      {
        id: 18,
        name: "하이디라오 부천점",
        category: "중식",
        signature: "마라·토마토·삼선 훠궈, 새우완자, 쿵푸면",
        price_range: "30,000원 ~ 50,000원",
        rating: 4.7,
        lab_review: "1호선 부천역 3번 출구 인근에 위치한 경기권 하이디라오 지점. 쾌적한 매장 환경과 비교적 여유로운 분위기로 수도권 서부에서 방문하기 좋습니다.",
        address: "경기도 부천시 원미구 부천로 11, 해태쇼핑 2층",
        lat: 37.4856,
        lng: 126.7823,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 부천점",
        tags: ["중식", "훠궈", "하이디라오", "경기", "부천"]
      },
      {
        id: 19,
        name: "하이디라오 부산역점",
        category: "중식",
        signature: "마라·토마토·삼선 훠궈, 새우완자, 쿵푸면",
        price_range: "30,000원 ~ 50,000원",
        rating: 4.8,
        lab_review: "부산역 차이나타운 초입에 위치한 하이디라오. KTX 부산역에서 도보로 바로 이동할 수 있어 부산 출장·학회 일정의 시작과 마무리에 딱 좋습니다.",
        address: "부산광역시 동구 중앙대로 175, 2층",
        lat: 35.1133,
        lng: 129.0384,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 부산역점",
        tags: ["중식", "훠궈", "하이디라오", "부산", "부산역"]
      },
      {
        id: 20,
        name: "하이디라오 부산서면점",
        category: "중식",
        signature: "마라·토마토·삼선 훠궈, 새우완자, 쿵푸면",
        price_range: "30,000원 ~ 50,000원",
        rating: 4.8,
        lab_review: "부산 서면 중심가에 새롭게 오픈한 하이디라오 지점. 최신 시설과 세심한 서비스로 부산역점에 이어 서면권에서도 하이디라오 훠궈를 즐길 수 있습니다.",
        address: "부산광역시 부산진구 중앙대로 654, 서면푸르지오시티 시그니처 2층",
        lat: 35.1510,
        lng: 129.0596,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 부산서면점",
        tags: ["중식", "훠궈", "하이디라오", "부산", "서면"]
      },
      {
        id: 21,
        name: "하이디라오 대구점",
        category: "중식",
        signature: "마라·토마토·삼선 훠궈, 새우완자, 쿵푸면",
        price_range: "30,000원 ~ 50,000원",
        rating: 4.8,
        lab_review: "대구 동성로 중심가에 위치한 하이디라오. 경북대 대구캠퍼스나 대구 시내 방문 시 상주에서 가장 가깝게 즐길 수 있는 하이디라오 직영점입니다.",
        address: "대구광역시 중구 동성로1길 15, 2층",
        lat: 35.8670,
        lng: 128.5946,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 대구점",
        tags: ["중식", "훠궈", "하이디라오", "대구", "동성로"]
      },
      {
        id: 22,
        name: "하이디라오 제주도점",
        category: "중식",
        signature: "마라·토마토·삼선 훠궈, 제주 흑돼지목살, 새우완자",
        price_range: "30,000원 ~ 50,000원",
        rating: 4.8,
        lab_review: "제주시 연동 신라면세점 맞은편 볼튼호텔 5층에 위치한 하이디라오. 제주공항과 가깝고 제주 흑돼지목살 등 특화 메뉴와 깔끔한 시설을 자랑합니다.",
        address: "제주특별자치도 제주시 연동4길 2, 제주볼튼호텔 5층",
        lat: 33.4857,
        lng: 126.4879,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 제주도점",
        tags: ["중식", "훠궈", "하이디라오", "제주도", "연동"]
      },
      {
        id: 23,
        name: "혜화곱창",
        category: "회식/고기",
        signature: "모듬곱창, 매운모듬곱창, 소곱창, 볶음밥",
        price_range: "18,000원 ~ 25,000원",
        rating: 4.7,
        lab_review: "혜화역 4번 출구 인근 대학로 골목의 인기 소곱창 맛집! 고소한 모듬곱창과 매콤한 양념 곱창, 마무리 볶음밥까지 완벽해 서울 대학로 회식·저녁 모임 장소로 추천합니다.",
        address: "서울특별시 종로구 대명1길 20, 1층",
        lat: 37.5829,
        lng: 127.0001,
        naver_search_url: "https://map.naver.com/p/search/혜화곱창",
        tags: ["곱창", "소곱창", "모듬곱창", "서울", "혜화", "대학로"]
      },
      {
        id: 24,
        name: "초밥어선생",
        category: "일식",
        signature: "오늘의초밥, 어선생추천초밥, 생연어초밥, 생선초밥",
        price_range: "16,000원 ~ 25,000원",
        rating: 4.8,
        lab_review: "대전 용문역·롯데백화점 인근 괴정동의 정성 가득한 수제초밥 전문점. 두툼하고 신선한 네타와 아늑한 다찌·칸막이 좌석 덕분에 혼밥부터 소규모 식사까지 만족도가 높습니다.",
        address: "대전광역시 서구 도솔로388번길 52, 1층 109호",
        lat: 36.3402,
        lng: 127.3896,
        naver_search_url: "https://map.naver.com/p/search/대전 초밥어선생",
        tags: ["일식", "초밥", "수제초밥", "대전", "괴정동"]
      },
      {
        id: 25,
        name: "에퀼리브르 (ÉQUILIBRE)",
        category: "카페",
        signature: "피스타치오 타르트, 플랑, 빵 스위스, 크루아상",
        price_range: "5,000원 ~ 10,000원",
        rating: 4.9,
        lab_review: "대전 탄방동 골목에 자리한 정통 프랑스 디저트 전문점. 프랑스 현지에서 수학한 파티시에가 선보이는 섬세한 쁘띠 갸토와 페스츄리·구움과자로 대전 디저트 투어 필수 코스입니다.",
        address: "대전광역시 서구 도솔로412번길 14",
        lat: 36.3413,
        lng: 127.3918,
        naver_search_url: "https://map.naver.com/p/search/대전 에퀼리브르",
        tags: ["프랑스디저트", "베이커리", "타르트", "대전", "탄방동", "에퀄리브르"]
      },
      {
        id: 26,
        name: "대선칼국수 본점",
        category: "한식",
        signature: "칼국수, 비빔국수, 수육, 오징어두부두루치기",
        price_range: "9,000원 ~ 35,000원",
        rating: 4.8,
        lab_review: "대전 시청역 인근 둔산동의 오랜 전통을 자랑하는 대전 대표 칼국수 노포. 깔끔하고 깊은 멸치 육수 칼국수와 매콤한 오징어두부두루치기, 부드러운 수육 조합이 일품입니다.",
        address: "대전광역시 서구 둔산중로40번길 28, 오성빌딩 2층",
        lat: 36.3501,
        lng: 127.3872,
        naver_search_url: "https://map.naver.com/p/search/대전 대선칼국수 본점",
        tags: ["한식", "칼국수", "두루치기", "수육", "대전", "둔산동"]
      },
      {
        id: 27,
        name: "떡반집 본점",
        category: "분식",
        signature: "국물 떡반, 치즈떡반, 햄피자 토스트, 생과일 주스",
        price_range: "4,000원 ~ 9,000원",
        rating: 4.7,
        lab_review: "대전 둔산여고 인근의 추억의 로컬 분식 성지! 달달·칼칼한 국물떡볶이(떡반)에 바삭한 토스트를 곁들여 먹는 조합은 대전 사람이라면 누구나 인정하는 소울푸드입니다.",
        address: "대전광역시 서구 둔산로 8, 밀레니엄프라자 1층 109호",
        lat: 36.3524,
        lng: 127.3750,
        naver_search_url: "https://map.naver.com/p/search/대전 떡반집 본점",
        tags: ["분식", "떡볶이", "토스트", "로컬맛집", "대전", "둔산동"]
      },
      {
        id: 28,
        name: "빨간지붕",
        category: "분식",
        signature: "냄비돈까스, 떡볶이, 빨간오뎅, 빨간잡채, 꼬마김밥",
        price_range: "3,300원 ~ 8,000원",
        rating: 4.7,
        lab_review: "상주 남성동의 대표 로컬 분식 맛집! 매콤달콤한 국물이 매력적인 냄비돈까스와 빨간오뎅, 빨간잡채로 가볍고 든든하게 한 끼 해결하기 좋은 곳입니다.",
        address: "경상북도 상주시 상서문3길 100-25",
        lat: 36.4141,
        lng: 128.1553,
        naver_search_url: "https://map.naver.com/p/search/상주 빨간지붕",
        tags: ["분식", "떡볶이", "냄비돈까스", "상주", "남성동"]
      },
      {
        id: 29,
        name: "미랑시에3",
        category: "카페",
        signature: "수제 휘낭시에, 구움과자, 아메리카노, 시그니처 라떼",
        price_range: "3,000원 ~ 6,500원",
        rating: 4.8,
        lab_review: "상주 남성동 골목에 자리한 겉바속촉 휘낭시에 전문 디저트 카페. 다양한 맛의 수제 구움과자와 커피 조합이 훌륭해 연구실 간식 포장이나 티타임으로 추천합니다.",
        address: "경상북도 상주시 상서문2길 114-10",
        lat: 36.4136,
        lng: 128.1565,
        naver_search_url: "https://map.naver.com/p/search/상주 미랑시에3",
        tags: ["카페", "휘낭시에", "구움과자", "디저트", "상주", "남성동"]
      },
      {
        id: 30,
        name: "누리마을감자탕 상주점",
        category: "한식",
        signature: "누리감자탕, 묵은지감자탕, 뼈다귀해장국, 등뼈찜",
        price_range: "10,000원 ~ 40,000원",
        rating: 4.6,
        lab_review: "경상대로 변 낙양동에 위치한 넓은 주차장 완비 감자탕·해장국 전문점. 진한 국물의 뼈다귀해장국과 푸짐한 감자탕으로 점심 해장부터 연구실 단체 식사까지 편하게 이용하기 좋습니다.",
        address: "경상북도 상주시 경상대로 2978",
        lat: 36.4126,
        lng: 128.1510,
        naver_search_url: "https://map.naver.com/p/search/누리마을감자탕 상주점",
        tags: ["한식", "감자탕", "뼈해장국", "주차편리", "상주", "낙양동"]
      },
      {
        id: 31,
        name: "개운집",
        category: "분식",
        signature: "돈까스, 치즈돈까스, 가래떡볶이, 쫄면, 고기짬뽕라면",
        price_range: "6,000원 ~ 11,000원",
        rating: 4.7,
        lab_review: "상주초 인근 서문동의 깔끔한 돈까스·분식 전문점. 바삭한 수제 스타일 돈까스와 쫀득한 가래떡볶이, 쫄면 조합이 좋아 연구원 점심 메뉴로 손색없습니다.",
        address: "경상북도 상주시 동수로 36, 1층",
        lat: 36.4183,
        lng: 128.1558,
        naver_search_url: "https://map.naver.com/p/search/상주 개운집",
        tags: ["분식", "돈까스", "떡볶이", "점심추천", "상주", "서문동"]
      },
      {
        id: 32,
        name: "칸도라멘",
        category: "일식",
        signature: "돈코츠라멘, 쿠로마유라멘, 사케동(생연어덮밥), 유케동",
        price_range: "9,000원 ~ 14,000원",
        rating: 4.7,
        lab_review: "상주 서성동(중앙시장·왕산역사공원 인근)의 일본식 라멘·덮밥 전문점. 진하고 깊은 국물의 돈코츠라멘과 신선한 연어가 올라간 사케동으로 상주에서 일식 면·덮밥이 생각날 때 딱입니다.",
        address: "경상북도 상주시 서성로 2, 1층",
        lat: 36.4176,
        lng: 128.1611,
        naver_search_url: "https://map.naver.com/p/search/상주 칸도라멘",
        tags: ["일식", "라멘", "돈코츠라멘", "사케동", "상주", "서성동"]
      },
      {
        id: 33,
        name: "거장돼지국밥",
        category: "한식",
        signature: "돼지국밥, 순대국밥, 수육백반, 모듬수육",
        price_range: "9,000원 ~ 30,000원",
        rating: 4.7,
        lab_review: "상주 성하동에서 깊고 구수한 국물로 사랑받는 로컬 돼지국밥 맛집. 푸짐한 고기와 깔끔한 육수로 사계절 언제 먹어도 속이 든든해지는 연구실 단골 국밥집입니다.",
        address: "경상북도 상주시 성하1길 2",
        lat: 36.4151,
        lng: 128.1646,
        naver_search_url: "https://map.naver.com/p/search/상주 거장돼지국밥",
        tags: ["한식", "돼지국밥", "국밥", "수육", "상주", "성하동"]
      },
      {
        id: 34,
        name: "화원베이커리",
        category: "카페",
        signature: "황금사과빵, 소금빵, 수제 식빵, 상주 샤인머스켓 그린티",
        price_range: "3,500원 ~ 7,500원",
        rating: 4.8,
        lab_review: "상주역 바로 앞에 위치한 상주 감성 베이커리 카페. 황금사과빵과 소금빵, 쫄깃한 식빵류는 물론 상주 특산 샤인머스켓 음료까지 즐길 수 있어 손님 맞이·포장 코스로 추천합니다.",
        address: "경상북도 상주시 남문1길 15, 1층",
        lat: 36.4106,
        lng: 128.1634,
        naver_search_url: "https://map.naver.com/p/search/상주 화원베이커리",
        tags: ["카페", "베이커리", "소금빵", "황금사과빵", "상주역", "상주"]
      },
      {
        id: 35,
        name: "소쿠리안",
        category: "카페",
        signature: "아인슈패너, 여린쑥라떼, 당근케이크, 수제 쿠키",
        price_range: "3,500원 ~ 6,500원",
        rating: 4.8,
        lab_review: "상주 북천 고수부지 인근 만산동의 아늑한 우드톤 감성 카페. 커다란 창밖 풍경을 보며 즐기는 아인슈패너와 여린쑥라떼, 디저트가 매력적인 힐링 공간입니다.",
        address: "경상북도 상주시 북천로 53",
        lat: 36.4286,
        lng: 128.1596,
        naver_search_url: "https://map.naver.com/p/search/상주 소쿠리안",
        tags: ["카페", "감성카페", "아인슈패너", "북천", "상주", "만산동"]
      },
      {
        id: 36,
        name: "이바고",
        category: "회식/고기",
        signature: "숯불구이, 고기류, 식사 메뉴",
        price_range: "12,000원 ~ 20,000원",
        rating: 4.6,
        lab_review: "상주 무양동 골목에 위치한 로컬 맛집. 편안한 분위기에서 연구실 멤버들과 든든한 저녁 식사 및 회식을 즐기기 좋은 곳입니다.",
        address: "경상북도 상주시 동수3길 99, 1층",
        lat: 36.4215,
        lng: 128.1542,
        naver_search_url: "https://map.naver.com/p/search/상주 이바고",
        tags: ["고기", "회식추천", "로컬맛집", "상주", "무양동"]
      },
      {
        id: 37,
        name: "꼭꼭씹어라",
        category: "회식/고기",
        signature: "통삼겹살, 꽃삼겹살, 숯불구이",
        price_range: "12,000원 ~ 16,000원",
        rating: 4.7,
        lab_review: "상주 현지인들이 오랜 기간 찾는 숯불 삼겹살·고기 전문점. 육즙 가득한 통삼겹과 꽃삼겹으로 연구실 회식이나 저녁 고기 파티에 강력 추천합니다.",
        address: "경상북도 상주시 문무2길 31",
        lat: 36.4188,
        lng: 128.1545,
        naver_search_url: "https://map.naver.com/p/search/상주 꼭꼭씹어라",
        tags: ["고기", "삼겹살", "숯불구이", "회식추천", "상주", "서문동"]
      },
      {
        id: 38,
        name: "우정분식",
        category: "분식",
        signature: "칼국수, 비빔밥, 분식류",
        price_range: "6,000원 ~ 9,000원",
        rating: 4.7,
        lab_review: "울산 중구 우정동 선경아파트 인근의 정겨운 로컬 칼국수·분식 맛집. 깔끔하고 깊은 국물의 칼국수에 땡초와 김치를 곁들여 먹는 따뜻한 한 끼로 현지 단골들이 아끼는 곳입니다.",
        address: "울산광역시 중구 우정6길 1, 1층",
        lat: 35.5600,
        lng: 129.3126,
        naver_search_url: "https://map.naver.com/p/search/울산 우정동 우정분식",
        tags: ["분식", "칼국수", "비빔밥", "로컬맛집", "울산", "우정동"]
      },
      {
        id: 39,
        name: "디비디비딥 (DBDB DEEP)",
        category: "양식",
        signature: "문어 파스타, 가지 파스타, 언양불고기&해물파전 피자, 살치 스테이크",
        price_range: "18,000원 ~ 38,000원",
        rating: 4.8,
        lab_review: "태화강 국가정원 뷰와 야경이 어우러진 울산 감성 이탈리안 레스토랑. 수제 화덕피자와 생면 파스타, 스테이크까지 분위기와 맛을 모두 잡은 특별한 날 추천 코스입니다.",
        address: "울산광역시 중구 화진4길 97-1, 2층",
        lat: 35.5547,
        lng: 129.3036,
        naver_search_url: "https://map.naver.com/p/search/울산 디비디비딥",
        tags: ["양식", "파스타", "화덕피자", "태화강뷰", "울산", "태화동"]
      },
      {
        id: 40,
        name: "유어가든 (Your Garden)",
        category: "양식",
        signature: "부채살 스테이크, 용암 토마토 파스타, 전복내장 리조또, 생과일 피자",
        price_range: "15,000원 ~ 30,000원",
        rating: 4.8,
        lab_review: "울산 중구 우정동의 세련되고 아늑한 양식 다이닝. 용암 토마토 파스타와 전복내장 리조또, 부채살 스테이크 등 개성 있는 메뉴 완성도가 높아 모임·데이트 장소로 인기입니다.",
        address: "울산광역시 중구 종가6길 22, 1층",
        lat: 35.5637,
        lng: 129.3114,
        naver_search_url: "https://map.naver.com/p/search/울산 유어가든",
        tags: ["양식", "파스타", "리조또", "스테이크", "울산", "우정동"]
      },
      {
        id: 41,
        name: "복산돈가스 본점",
        category: "일식",
        signature: "흑돈 일식 돈가스, 흑돈 안심 돈가스, 치즈부운돈가스, 경양식 돈가스",
        price_range: "15,000원 ~ 16,000원",
        rating: 4.8,
        lab_review: "울산 복산동에서 두툼한 흑돈 카츠로 손꼽히는 돈가스 맛집. 육즙 살아있는 일식 돈가스부터 취향대로 고르는 경양식·치즈돈가스까지 퀄리티가 뛰어납니다.",
        address: "울산광역시 중구 손골2길 17-6, 동덕현대아파트 상가동 1층",
        lat: 35.5655,
        lng: 129.3267,
        naver_search_url: "https://map.naver.com/p/search/울산 복산돈가스 본점",
        tags: ["일식", "돈가스", "흑돈카츠", "울산", "복산동"]
      },
      {
        id: 42,
        name: "히노우미",
        category: "회식/고기",
        signature: "야끼니꾸 세트(우설·갈비살·살치살), 토마토 수제비, 토마토 해장라면",
        price_range: "25,000원 ~ 45,000원",
        rating: 4.8,
        lab_review: "울산 우정동의 일본 감성 숯불 야끼니꾸 전문점. 신선한 우설과 다양한 소고기 특수부위 구이는 물론, 별미인 토마토 수제비·해장라면까지 완벽한 저녁 회식 스팟입니다.",
        address: "울산광역시 중구 당산3길 31, 우정아파트 1층",
        lat: 35.5544,
        lng: 129.3105,
        naver_search_url: "https://map.naver.com/p/search/울산 히노우미",
        tags: ["야끼니꾸", "소고기", "우설", "회식추천", "울산", "우정동"]
      },
      {
        id: 43,
        name: "함경면옥",
        category: "한식",
        signature: "함흥 물냉면, 비빔냉면, 회냉면, 왕만두, 갈비탕",
        price_range: "10,000원 ~ 14,000원",
        rating: 4.8,
        lab_review: "KBS 울산방송국 맞은편의 울산 대표 함흥냉면·만두 노포. 진한 주전자 온육수와 쫄깃한 냉면, 속이 꽉 찬 왕만두로 또간집에도 소개된 검증된 울산 맛집입니다.",
        address: "울산광역시 남구 돋질로183번길 24",
        lat: 35.5433,
        lng: 129.3246,
        naver_search_url: "https://map.naver.com/p/search/울산 함경면옥",
        tags: ["한식", "함흥냉면", "왕만두", "갈비탕", "울산", "신정동"]
      },
      {
        id: 44,
        name: "멘타이쇼",
        category: "일식",
        signature: "시오라멘, 쇼유라멘, 츠케멘, 카니아부라소바, 야끼교자",
        price_range: "10,000원 ~ 13,500원",
        rating: 4.8,
        lab_review: "울산 삼산동의 일본 현지 감성 다찌석 라멘 전문점. 깔끔하고 깊은 풍미의 시오·쇼유라멘과 진한 츠케멘, 중독성 있는 아부라소바까지 라멘 마니아들의 필수 코스입니다.",
        address: "울산광역시 남구 월평로195번길 1, 승유아트빌 1층 101호",
        lat: 35.5468,
        lng: 129.3259,
        naver_search_url: "https://map.naver.com/p/search/울산 멘타이쇼",
        tags: ["일식", "라멘", "츠케멘", "아부라소바", "울산", "삼산동"]
      },
      {
        id: 45,
        name: "몬드제과",
        category: "카페",
        signature: "링소금빵, 매콤명란소금빵, 고추마요소금빵, 두바이쫀득쿠키",
        price_range: "4,000원 ~ 7,000원",
        rating: 4.9,
        lab_review: "울산 달동에서 오픈런·조기 품절로 유명한 감성 수제 베이커리. 시그니처 링소금빵과 명란·고추마요 소금빵, 쫀득쿠키 등 디저트 퀄리티가 탁월합니다.",
        address: "울산광역시 남구 왕생로144번길 11, 1층",
        lat: 35.5467,
        lng: 129.3311,
        naver_search_url: "https://map.naver.com/p/search/울산 몬드제과",
        tags: ["카페", "베이커리", "소금빵", "디저트", "울산", "달동"]
      },
      {
        id: 46,
        name: "셔터",
        category: "일식",
        signature: "연어사시미, 연어초밥, 연어데마끼, 차돌박이버섯덮밥, 튀긴염통꼬지",
        price_range: "13,000원 ~ 30,000원",
        rating: 4.7,
        lab_review: "울산 달동 골목에 위치한 감각적인 일식 다이닝·이자카야. 신선한 연어사시미·데마끼와 든든한 덮밥, 꼬치 메뉴까지 분위기 좋게 한잔하기 좋은 아지트입니다.",
        address: "울산광역시 남구 신정로30번길 19-6, 1층",
        lat: 35.5349,
        lng: 129.3237,
        naver_search_url: "https://map.naver.com/p/search/울산 달동 셔터",
        tags: ["일식", "이자카야", "연어사시미", "연어초밥", "울산", "달동"]
      },
      {
        id: 47,
        name: "떡볶이가 좋다",
        category: "분식",
        signature: "즉석떡볶이, 모듬떡볶이, 피자떡볶이, 볶음밥",
        price_range: "3,000원 ~ 6,000원",
        rating: 4.8,
        lab_review: "울산 성남동 젊음의 거리 인근의 착한가격업소 즉석떡볶이 노포. 놀라운 가성비로 푸짐한 모듬·피자 즉석떡볶이와 마무리 볶음밥까지 즐길 수 있는 울산 추억의 분식 성지입니다.",
        address: "울산광역시 중구 중앙시장길 2-7, 1층",
        lat: 35.5549,
        lng: 129.3228,
        naver_search_url: "https://map.naver.com/p/search/울산 떡볶이가좋다",
        tags: ["분식", "즉석떡볶이", "착한가격", "로컬맛집", "울산", "성남동"]
      },
      {
        id: 48,
        name: "막삼가 교동 본점",
        category: "회식/고기",
        signature: "막삼가 생막창, 막창순대, 불오징어, 돼지꼬리구이, 눈꽃살",
        price_range: "13,000원 ~ 20,000원",
        rating: 4.8,
        lab_review: "대구 교동 핫플레이스의 대표 막창 맛집! 숙성·스팀·그릴링 3단 공정으로 겉바속촉하게 구워내는 생막창과 막창순대, 알싸한 제피라면 조합이 환상적인 대구 회식 성지입니다.",
        address: "대구광역시 중구 교동길 70, 1층",
        lat: 35.8733,
        lng: 128.5968,
        naver_search_url: "https://map.naver.com/p/search/대구 막삼가 교동 본점",
        tags: ["막창", "막창집", "교동", "회식추천", "대구"]
      },
      {
        id: 49,
        name: "신라식당",
        category: "한식",
        signature: "돌판 낙지볶음, 돌판 낙지·양 볶음, 돌판 낙지·새우 볶음, 순두부찌개",
        price_range: "9,000원 ~ 17,000원",
        rating: 4.8,
        lab_review: "중앙로역 인근 동성로에서 30년 넘게 사랑받는 대구 대표 돌판 낙지볶음 노포. 지글지글 뜨거운 돌판 위 매콤달콤한 낙지볶음에 밥을 비벼 먹으면 밥도둑이 따로 없습니다.",
        address: "대구광역시 중구 중앙대로 406-8",
        lat: 35.8703,
        lng: 128.5941,
        naver_search_url: "https://map.naver.com/p/search/대구 신라식당",
        tags: ["한식", "돌판낙지볶음", "노포맛집", "동성로", "대구"]
      },
      {
        id: 51,
        name: "명동돼지한마리",
        category: "회식/고기",
        signature: "초벌 수제 돼지갈비, 양념갈비, 된장찌개, 냉면",
        price_range: "11,000원 ~ 15,000원",
        rating: 4.8,
        lab_review: "대구 범어동 범어천로 변에 자리한 전통 수제 돼지갈비 노포. 은은한 숯불 향이 배어든 초벌 양념갈비와 착한 가격대로 대구 현지인들이 꾸준히 찾는 고기 맛집입니다.",
        address: "대구광역시 수성구 범어천로 78, 명국빌딩 1층",
        lat: 35.8564,
        lng: 128.6224,
        naver_search_url: "https://map.naver.com/p/search/대구 명동돼지한마리",
        tags: ["고기", "돼지갈비", "노포맛집", "회식추천", "대구", "범어동"]
      },
      {
        id: 52,
        name: "마티네 (Matinee)",
        category: "카페",
        signature: "수플레 팬케이크, 브런치 플레이트, 핸드드립 커피",
        price_range: "5,500원 ~ 18,000원",
        rating: 4.8,
        lab_review: "동대구역 인근 신천동의 감성 브런치·디저트 카페. 포슬포슬한 수플레 팬케이크와 직접 로스팅한 핸드드립 커피로 동대구역 일정 전후 여유롭게 쉬어가기 좋습니다.",
        address: "대구광역시 동구 동부로30길 77, 서린빌딩 1층",
        lat: 35.8748,
        lng: 128.6290,
        naver_search_url: "https://map.naver.com/p/search/대구 마티네",
        tags: ["카페", "브런치", "수플레팬케이크", "동대구역", "대구", "신천동"]
      },
      {
        id: 53,
        name: "사파키친",
        category: "양식",
        signature: "새우 팟타이, 쌀국수, 쉬림프 라이스, 분짜, 나시고랭",
        price_range: "10,000원 ~ 15,000원",
        rating: 4.8,
        lab_review: "동대구역·신세계백화점 인근 골목의 인기 동남아·아시안 요리 전문점. 불향 살아있는 새우 팟타이와 깊고 깔끔한 쌀국수, 분짜까지 가성비와 맛 모두 뛰어난 동대구역 대표 맛집입니다.",
        address: "대구광역시 동구 동부로34길 10",
        lat: 35.8760,
        lng: 128.6319,
        naver_search_url: "https://map.naver.com/p/search/대구 사파키친",
        tags: ["아시안", "팟타이", "쌀국수", "분짜", "동대구역", "대구"]
      },
      {
        id: 54,
        name: "모립 (Molib)",
        category: "회식/고기",
        signature: "우대갈비, 시오타래 갈비, 170h 숙성 삼겹살·목살, 목살필라프",
        price_range: "12,000원 ~ 29,000원",
        rating: 4.9,
        lab_review: "동대구역 인근 신천동의 프리미엄 숯불구이 전문점. 170시간 숙성 돼지고기와 육즙 가득한 우대갈비, 시오타래 갈비에 하이볼·목살필라프를 곁들이기 완벽한 저녁 모임 스팟입니다.",
        address: "대구광역시 동구 동부로30길 39-1, 1층",
        lat: 35.8712,
        lng: 128.6289,
        naver_search_url: "https://map.naver.com/p/search/대구 모립",
        tags: ["고기", "우대갈비", "숙성삼겹살", "동대구역", "회식추천", "대구"]
      },
      {
        id: 55,
        name: "로타리냉면",
        category: "한식",
        signature: "냉면",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "포항 북구 상원동 · 냉면 (네이버 '맛집' 리스트)",
        address: "경상북도 포항시 북구 상원동 441-4",
        lat: 36.04026,
        lng: 129.36686,
        naver_search_url: "https://map.naver.com/p/entry/place/15137317",
        tags: ["한식", "냉면", "포항", "경북", "상원동"]
      },
      {
        id: 56,
        name: "유키소",
        category: "일식",
        signature: "초밥, 롤",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 수성구 수성동3가 · 초밥,롤 (네이버 '맛집' 리스트)",
        address: "대구광역시 수성구 수성동3가 237-7 1층",
        lat: 35.8515353,
        lng: 128.6185582,
        naver_search_url: "https://map.naver.com/p/entry/place/1254182364",
        tags: ["일식", "초밥", "롤", "대구", "수성동"]
      },
      {
        id: 57,
        name: "오스테리아밀즈",
        category: "양식",
        signature: "양식",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 수성구 범어동 · 양식 (네이버 '맛집' 리스트)",
        address: "대구광역시 수성구 범어동 231-9 1층",
        lat: 35.8598062,
        lng: 128.6386169,
        naver_search_url: "https://map.naver.com/p/entry/place/1634025271",
        tags: ["양식", "대구", "수성구", "범어동"]
      },
      {
        id: 58,
        name: "체보파스타바",
        category: "양식",
        signature: "양식",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "서울 마포구 연남동 · 양식 (네이버 '맛집' 리스트)",
        address: "서울특별시 마포구 연남동 390-78 2.5층",
        lat: 37.56194,
        lng: 126.92515,
        naver_search_url: "https://map.naver.com/p/entry/place/2066012270",
        tags: ["양식", "파스타", "서울", "연남동"]
      },
      {
        id: 59,
        name: "연희동양꼬치",
        category: "중식",
        signature: "양꼬치",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "서울 서대문구 연희동 · 양꼬치 (네이버 '맛집' 리스트)",
        address: "서울특별시 서대문구 연희동 193-2",
        lat: 37.5656225,
        lng: 126.9294937,
        naver_search_url: "https://map.naver.com/p/entry/place/1686817844",
        tags: ["중식", "양꼬치", "회식", "서울", "연희동"]
      },
      {
        id: 60,
        name: "셔우드",
        category: "양식",
        signature: "피자",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "서울 마포구 동교동 · 피자 (네이버 '맛집' 리스트)",
        address: "서울특별시 마포구 동교동 189-5 2층",
        lat: 37.55607,
        lng: 126.93019,
        naver_search_url: "https://map.naver.com/p/entry/place/1063879379",
        tags: ["양식", "피자", "서울", "동교동"]
      },
      {
        id: 61,
        name: "랑골로",
        category: "양식",
        signature: "이탈리아음식",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "깔끔한 생면파스타집 (네이버 '맛집' 리스트)",
        address: "대전광역시 서구 도안동로 234-36 2층 랑골로 베키오폰테",
        lat: 36.3261751,
        lng: 127.3509369,
        naver_search_url: "https://map.naver.com/p/entry/place/36699962",
        tags: ["양식", "이탈리아음식", "생면파스타", "대전", "도안동"]
      },
      {
        id: 62,
        name: "용궁단골식당 상주점",
        category: "한식",
        signature: "순대, 순댓국",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "상주 신봉동 · 순대,순댓국 (네이버 '맛집' 리스트)",
        address: "경상북도 상주시 신봉동 483-1",
        lat: 36.39593,
        lng: 128.15474,
        naver_search_url: "https://map.naver.com/p/entry/place/33877589",
        tags: ["한식", "순대", "순댓국", "상주", "신봉동"]
      },
      {
        id: 63,
        name: "극동구이",
        category: "회식/고기",
        signature: "소고기구이",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 수성구 상동 · 소고기구이 (네이버 '맛집' 리스트)",
        address: "대구광역시 수성구 상동 406-8",
        lat: 35.8299202,
        lng: 128.6163926,
        naver_search_url: "https://map.naver.com/p/entry/place/13571674",
        tags: ["고기", "소고기구이", "회식", "대구", "상동"]
      },
      {
        id: 64,
        name: "후꾸스시",
        category: "일식",
        signature: "초밥, 롤",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 수성구 지산동 · 초밥,롤 (네이버 '맛집' 리스트)",
        address: "대구광역시 수성구 지산동 967-6 후꾸",
        lat: 35.8380751,
        lng: 128.627882,
        naver_search_url: "https://map.naver.com/p/entry/place/1480217835",
        tags: ["일식", "초밥", "롤", "대구", "지산동"]
      },
      {
        id: 65,
        name: "여원찜갈비 엑스코 코스트코 검단동 본점",
        category: "회식/고기",
        signature: "육류, 고기요리",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 북구 검단동 · 육류,고기요리 (네이버 '맛집' 리스트)",
        address: "대구광역시 북구 검단동 936-34",
        lat: 35.9065861,
        lng: 128.6201309,
        naver_search_url: "https://map.naver.com/p/entry/place/16059877",
        tags: ["고기", "찜갈비", "엑스코", "대구", "검단동"]
      },
      {
        id: 66,
        name: "고인돌",
        category: "회식/고기",
        signature: "치킨, 닭강정",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 동구 신암동 · 치킨,닭강정 (네이버 '맛집' 리스트)",
        address: "대구광역시 동구 신암동 596-4 1층고인돌",
        lat: 35.882682,
        lng: 128.618825,
        naver_search_url: "https://map.naver.com/p/entry/place/16041492",
        tags: ["치킨", "닭강정", "회식", "대구", "신암동"]
      },
      {
        id: 67,
        name: "고운라멘",
        category: "일식",
        signature: "일본식라면",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 북구 산격동 · 일본식라면 (네이버 '맛집' 리스트)",
        address: "대구광역시 북구 산격동 1309-40",
        lat: 35.8941276,
        lng: 128.6097174,
        naver_search_url: "https://map.naver.com/p/entry/place/1445099526",
        tags: ["일식", "라멘", "일본식라면", "대구", "산격동"]
      },
      {
        id: 68,
        name: "푸둥",
        category: "중식",
        signature: "중식당",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 북구 산격동 · 중식당 (네이버 '맛집' 리스트)",
        address: "대구광역시 북구 산격동 1393-8",
        lat: 35.892807,
        lng: 128.6084411,
        naver_search_url: "https://map.naver.com/p/entry/place/482463541",
        tags: ["중식", "중식당", "대구", "산격동"]
      },
      {
        id: 69,
        name: "모루",
        category: "일식",
        signature: "일식당",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 동구 신천동 · 일식당 (네이버 '맛집' 리스트)",
        address: "대구광역시 동구 신천동 388-5 1층",
        lat: 35.877096,
        lng: 128.6306365,
        naver_search_url: "https://map.naver.com/p/entry/place/1030297989",
        tags: ["일식", "일식당", "대구", "신천동"]
      },
      {
        id: 70,
        name: "심지",
        category: "일식",
        signature: "일식당",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 동구 신천동 · 일식당 (네이버 '맛집' 리스트)",
        address: "대구광역시 동구 신천동 385-6 1층 심지",
        lat: 35.8767349,
        lng: 128.6300384,
        naver_search_url: "https://map.naver.com/p/entry/place/1916147395",
        tags: ["일식", "일식당", "대구", "신천동"]
      },
      {
        id: 71,
        name: "카츠우리",
        category: "일식",
        signature: "돈가스",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 공평동 · 돈가스 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 공평동 82-2 1층 카츠우리",
        lat: 35.8696552,
        lng: 128.5997052,
        naver_search_url: "https://map.naver.com/p/entry/place/1965315559",
        tags: ["일식", "돈가스", "대구", "공평동"]
      },
      {
        id: 72,
        name: "파마산",
        category: "양식",
        signature: "피자",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 동문동 · 피자 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 동문동 4-13 1층",
        lat: 35.8716043,
        lng: 128.5997171,
        naver_search_url: "https://map.naver.com/p/entry/place/1904576033",
        tags: ["양식", "피자", "대구", "동문동"]
      },
      {
        id: 73,
        name: "교동골방",
        category: "양식",
        signature: "와인",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 교동 · 와인 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 교동 69-17 2층",
        lat: 35.873198,
        lng: 128.59735,
        naver_search_url: "https://map.naver.com/p/entry/place/1872016510",
        tags: ["양식", "와인", "바", "대구", "교동"]
      },
      {
        id: 74,
        name: "야키토리도쿄",
        category: "일식",
        signature: "이자카야",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 동문동 · 이자카야 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 동문동 35-3 지상 1층",
        lat: 35.8719999,
        lng: 128.5961603,
        naver_search_url: "https://map.naver.com/p/entry/place/1274885713",
        tags: ["일식", "이자카야", "야키토리", "대구", "동문동"]
      },
      {
        id: 75,
        name: "소베",
        category: "카페",
        signature: "베이커리",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 남일동 · 베이커리 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 남일동 126-2 1층",
        lat: 35.8692515,
        lng: 128.5932568,
        naver_search_url: "https://map.naver.com/p/entry/place/1632864136",
        tags: ["카페", "베이커리", "대구", "남일동"]
      },
      {
        id: 76,
        name: "후꾸스시 시부야",
        category: "일식",
        signature: "일식당",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 삼덕동2가 · 일식당 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 삼덕동2가 285-1 1층",
        lat: 35.8633344,
        lng: 128.605026,
        naver_search_url: "https://map.naver.com/p/entry/place/1497653807",
        tags: ["일식", "스시", "일식당", "대구", "삼덕동"]
      },
      {
        id: 77,
        name: "마리타운",
        category: "일식",
        signature: "이자카야",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 동문동 · 이자카야 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 동문동 14-5 1층 & 2층",
        lat: 35.8716593,
        lng: 128.598747,
        naver_search_url: "https://map.naver.com/p/entry/place/1606065218",
        tags: ["일식", "이자카야", "대구", "동문동"]
      },
      {
        id: 78,
        name: "동아식당",
        category: "한식",
        signature: "한식",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 공평동 · 한식 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 공평동 10-2",
        lat: 35.8710097,
        lng: 128.5989613,
        naver_search_url: "https://map.naver.com/p/entry/place/1806157537",
        tags: ["한식", "대구", "공평동"]
      },
      {
        id: 79,
        name: "사야까",
        category: "일식",
        signature: "일식당",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 공평동 · 일식당 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 공평동 8-6 1층",
        lat: 35.8706436,
        lng: 128.5987732,
        naver_search_url: "https://map.naver.com/p/entry/place/1037927452",
        tags: ["일식", "일식당", "대구", "공평동"]
      },
      {
        id: 80,
        name: "낭만젊음사랑",
        category: "카페",
        signature: "카페, 디저트",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 공평동 · 카페,디저트 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 공평동 81-1 2층",
        lat: 35.8698572,
        lng: 128.5999461,
        naver_search_url: "https://map.naver.com/p/entry/place/1990092684",
        tags: ["카페", "디저트", "대구", "공평동"]
      },
      {
        id: 81,
        name: "카페 루시드",
        category: "카페",
        signature: "카페",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 공평동 · 카페 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 공평동 70-2",
        lat: 35.8688422,
        lng: 128.5996332,
        naver_search_url: "https://map.naver.com/p/entry/place/20601185",
        tags: ["카페", "대구", "공평동"]
      },
      {
        id: 82,
        name: "바스코타코 대구동성로",
        category: "양식",
        signature: "멕시코, 남미음식",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 공평동 · 멕시코,남미음식 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 공평동 69-2 vasco",
        lat: 35.8691568,
        lng: 128.5997501,
        naver_search_url: "https://map.naver.com/p/entry/place/33068014",
        tags: ["양식", "멕시코음식", "타코", "대구", "공평동"]
      },
      {
        id: 83,
        name: "wcrd 나의피는라멘으로되어있어",
        category: "일식",
        signature: "일본식라면",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 공평동 · 일본식라면 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 공평동 70",
        lat: 35.8689509,
        lng: 128.5998023,
        naver_search_url: "https://map.naver.com/p/entry/place/1787864985",
        tags: ["일식", "라멘", "일본식라면", "대구", "공평동"]
      },
      {
        id: 84,
        name: "일태각",
        category: "회식/고기",
        signature: "술집",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 삼덕동1가 · 술집 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 삼덕동1가 40-32 2층 일태각",
        lat: 35.8650908,
        lng: 128.5984845,
        naver_search_url: "https://map.naver.com/p/entry/place/1034740470",
        tags: ["술집", "회식", "대구", "삼덕동"]
      },
      {
        id: 85,
        name: "스시준",
        category: "일식",
        signature: "일식당",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 남성로 · 일식당 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 남성로 102-1",
        lat: 35.8673006,
        lng: 128.5911829,
        naver_search_url: "https://map.naver.com/p/entry/place/34646674",
        tags: ["일식", "스시", "일식당", "대구", "남성로"]
      },
      {
        id: 86,
        name: "몬도카츠 더현대점",
        category: "일식",
        signature: "돈가스",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 남성로 · 돈가스 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 남성로 102-1 1층 몬도카츠",
        lat: 35.867223,
        lng: 128.591058,
        naver_search_url: "https://map.naver.com/p/entry/place/1139802437",
        tags: ["일식", "돈가스", "대구", "남성로"]
      },
      {
        id: 87,
        name: "참한집 종로점",
        category: "회식/고기",
        signature: "돼지고기구이",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 장관동 · 돼지고기구이 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 장관동 15-2 1층 참한집",
        lat: 35.8695344,
        lng: 128.591106,
        naver_search_url: "https://map.naver.com/p/entry/place/1481646914",
        tags: ["고기", "돼지고기구이", "회식", "대구", "장관동"]
      },
      {
        id: 88,
        name: "연못식당",
        category: "한식",
        signature: "닭발",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "구미 고아읍 송림리 · 닭발 (네이버 '맛집' 리스트)",
        address: "경상북도 구미시 고아읍 송림리 365 연못식당",
        lat: 36.16767,
        lng: 128.35555,
        naver_search_url: "https://map.naver.com/p/entry/place/15539243",
        tags: ["한식", "닭발", "구미", "경북", "고아읍"]
      },
      {
        id: 89,
        name: "대한곱창",
        category: "회식/고기",
        signature: "곱창, 막창, 양",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "구미 선산읍 완전리 · 곱창,막창,양 (네이버 '맛집' 리스트)",
        address: "경상북도 구미시 선산읍 완전리 195-2",
        lat: 36.24158,
        lng: 128.30019,
        naver_search_url: "https://map.naver.com/p/entry/place/15529712",
        tags: ["고기", "곱창", "막창", "구미", "경북", "선산읍"]
      },
      {
        id: 90,
        name: "혜옥당 대구종로 본점",
        category: "회식/고기",
        signature: "돼지고기구이",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 중구 종로1가 · 돼지고기구이 (네이버 '맛집' 리스트)",
        address: "대구광역시 중구 종로1가 52-1 지상1, 2층",
        lat: 35.86975,
        lng: 128.59211,
        naver_search_url: "https://map.naver.com/p/entry/place/1270409698",
        tags: ["고기", "돼지고기구이", "회식", "대구", "종로"]
      },
      {
        id: 91,
        name: "백서냉면",
        category: "한식",
        signature: "한식",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "통영 봉평동 · 한식 (네이버 '맛집' 리스트)",
        address: "경상남도 통영시 봉평동 208",
        lat: 34.82589,
        lng: 128.41686,
        naver_search_url: "https://map.naver.com/p/entry/place/1361817737",
        tags: ["한식", "냉면", "통영", "경남", "봉평동"]
      },
      {
        id: 92,
        name: "연교",
        category: "중식",
        signature: "딤섬, 중식만두",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "서울 마포구 연남동 · 딤섬,중식만두 (네이버 '맛집' 리스트)",
        address: "서울특별시 마포구 연남동 383-95 1층",
        lat: 37.5615994,
        lng: 126.9267309,
        naver_search_url: "https://map.naver.com/p/entry/place/1051220427",
        tags: ["중식", "딤섬", "만두", "서울", "연남동"]
      },
      {
        id: 93,
        name: "야키토리 묵",
        category: "일식",
        signature: "일식튀김, 꼬치",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "서울 마포구 연남동 · 일식튀김,꼬치 (네이버 '맛집' 리스트)",
        address: "서울특별시 마포구 연남동 223-102 1층 우측",
        lat: 37.5646016,
        lng: 126.9245525,
        naver_search_url: "https://map.naver.com/p/entry/place/195609594",
        tags: ["일식", "야키토리", "꼬치", "서울", "연남동"]
      },
      {
        id: 94,
        name: "작당모의",
        category: "카페",
        signature: "카페, 디저트",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "서울 마포구 연남동 · 카페,디저트 (네이버 '맛집' 리스트)",
        address: "서울특별시 마포구 연남동 381-15 1층",
        lat: 37.5606,
        lng: 126.92535,
        naver_search_url: "https://map.naver.com/p/entry/place/1179910659",
        tags: ["카페", "디저트", "서울", "연남동"]
      },
      {
        id: 95,
        name: "박소영왕만두",
        region: "광주",
        category: "분식",
        signature: "만두",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "광주 북구 운암동 · 만두 (네이버 '맛집' 리스트)",
        address: "전남광주통합특별시 북구 운암동 443-3",
        lat: 35.17323,
        lng: 126.87916,
        naver_search_url: "https://map.naver.com/p/entry/place/37503551",
        tags: ["분식", "만두", "광주", "운암동"]
      },
      {
        id: 96,
        name: "오션횟집",
        category: "일식",
        signature: "생선회",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "제주 제주시 용담2동 · 생선회 (네이버 '맛집' 리스트)",
        address: "제주특별자치도 제주시 용담2동 433",
        lat: 33.515675,
        lng: 126.514125,
        naver_search_url: "https://map.naver.com/p/entry/place/32155884",
        tags: ["일식", "생선회", "횟집", "제주", "용담동"]
      },
      {
        id: 97,
        name: "송도옥",
        category: "일식",
        signature: "일식당",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "제주 제주시 용담2동 · 일식당 (네이버 '맛집' 리스트)",
        address: "제주특별자치도 제주시 용담2동 445 1층",
        lat: 33.5152643,
        lng: 126.5135849,
        naver_search_url: "https://map.naver.com/p/entry/place/36940093",
        tags: ["일식", "일식당", "제주", "용담동"]
      },
      {
        id: 98,
        name: "호근동",
        category: "한식",
        signature: "한식",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "제주 제주시 이도이동 · 한식 (네이버 '맛집' 리스트)",
        address: "제주특별자치도 제주시 이도이동 1766-4",
        lat: 33.4986629,
        lng: 126.5284609,
        naver_search_url: "https://map.naver.com/p/entry/place/16712303",
        tags: ["한식", "제주", "이도이동"]
      },
      {
        id: 99,
        name: "대춘해장국 본점",
        category: "한식",
        signature: "해장국",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "제주 제주시 도남동 · 해장국 (네이버 '맛집' 리스트)",
        address: "제주특별자치도 제주시 도남동 380-2",
        lat: 33.4804147,
        lng: 126.5238349,
        naver_search_url: "https://map.naver.com/p/entry/place/38540397",
        tags: ["한식", "해장국", "제주", "도남동"]
      },
      {
        id: 100,
        name: "경아회수산",
        category: "일식",
        signature: "생선회",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "포항 북구 대신동 · 생선회 (네이버 '맛집' 리스트)",
        address: "경상북도 포항시 북구 대신동 63-24 영일대북부시장내 경아횟집",
        lat: 36.04669,
        lng: 129.36877,
        naver_search_url: "https://map.naver.com/p/entry/place/11678798",
        tags: ["일식", "생선회", "횟집", "포항", "경북", "대신동"]
      },
      {
        id: 101,
        name: "대쿠이 본점",
        category: "일식",
        signature: "돈가스",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "대구 남구 대명동 · 돈가스 (네이버 '맛집' 리스트)",
        address: "대구광역시 남구 대명동 1807-25 1층 대쿠이",
        lat: 35.8563364,
        lng: 128.5885092,
        naver_search_url: "https://map.naver.com/p/entry/place/1132965955",
        tags: ["일식", "돈가스", "대구", "대명동"]
      },
      {
        id: 102,
        name: "마츠",
        category: "일식",
        signature: "일식당",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "영주 가흥동 · 일식당 (네이버 '맛집' 리스트)",
        address: "경상북도 영주시 가흥동 1617-5 마츠",
        lat: 36.8187,
        lng: 128.60758,
        naver_search_url: "https://map.naver.com/p/entry/place/1682843863",
        tags: ["일식", "일식당", "영주", "경북", "가흥동"]
      },
      {
        id: 103,
        name: "중앙탑막국수",
        category: "한식",
        signature: "한식",
        price_range: "네이버 플레이스 참고",
        rating: 4.5,
        lab_review: "충주 중앙탑면 탑평리 · 한식 (네이버 '맛집' 리스트)",
        address: "충청북도 충주시 중앙탑면 탑평리 41",
        lat: 37.01805,
        lng: 127.8642,
        naver_search_url: "https://map.naver.com/p/entry/place/17573636",
        tags: ["한식", "막국수", "충주", "충북", "중앙탑면"]
      },
      {
        id: 104,
        name: "신라제면",
        category: "한식",
        signature: "신라칼낙지, 신라칼낙새, 생바지락 칼국수, 감자전",
        price_range: "10,000원 ~ 15,000원",
        rating: 4.8,
        lab_review: "경주 황리단길의 고풍스러운 한옥 칼국수·낙지 맛집! 매콤한 칼낙지(낙지볶음칼국수)와 얇고 바삭한 감자전, 마무리 비빔밥 조합이 일품인 경주 필수 코스입니다.",
        address: "경상북도 경주시 첨성로81번길 22-11",
        lat: 35.8346,
        lng: 129.2111,
        naver_search_url: "https://map.naver.com/p/search/경주 신라제면",
        tags: ["한식", "칼낙지", "감자전", "황리단길", "경주"]
      }
    ];
  }

  populateRegionSelects();
  renderApp();
}

// 3. 필터 및 정렬 적용 후 데이터 반환
function getFilteredRestaurants() {
  let list = restaurants.filter(item => {
    const itemRegion = getRegion(item);
    const matchRegion = currentRegion === 'ALL' || itemRegion === currentRegion;
    const matchCat = currentCategory === 'ALL' || item.category === currentCategory;
    const q = currentSearch.toLowerCase().trim();
    const matchSearch = !q || 
      item.name.toLowerCase().includes(q) ||
      itemRegion.toLowerCase().includes(q) ||
      item.signature.toLowerCase().includes(q) ||
      item.lab_review.toLowerCase().includes(q) ||
      item.address.toLowerCase().includes(q) ||
      item.tags.some(t => t.toLowerCase().includes(q));
    return matchRegion && matchCat && matchSearch;
  });

  if (currentSort === 'rating') {
    list.sort((a, b) => b.rating - a.rating);
  } else if (currentSort === 'name') {
    list.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  }

  return list;
}

// 4. 전체 화면 렌더링 (리스트 + 지도 마커)
function renderApp() {
  // 현재 선택된 지역 기준 전체 건수를 카테고리 '전체' 뱃지에 반영
  const regionTotal = currentRegion === 'ALL'
    ? restaurants.length
    : restaurants.filter(item => getRegion(item) === currentRegion).length;
  countAllEl.textContent = regionTotal;

  if (regionSelectEl) {
    regionSelectEl.classList.toggle('region-active', currentRegion !== 'ALL');
  }

  const filtered = getFilteredRestaurants();
  const regionPrefix = currentRegion === 'ALL' ? '' : `[${currentRegion}] `;
  resultSummaryEl.innerHTML = `${regionPrefix}총 <strong>${filtered.length}</strong>개의 맛집`;

  // 리스트 렌더링
  restaurantListEl.innerHTML = '';
  if (filtered.length === 0) {
    restaurantListEl.innerHTML = `
      <div style="text-align:center;padding:2.5rem 1rem;color:#94a3b8;">
        <i class="fa-solid fa-store-slash" style="font-size:2rem;margin-bottom:0.5rem;"></i>
        <p>조건에 맞는 맛집을 찾을 수 없습니다.</p>
      </div>`;
  } else {
    filtered.forEach(item => {
      const region = getRegion(item);
      const card = document.createElement('div');
      card.className = 'restaurant-card';
      card.dataset.id = item.id;
      if (selectedRestaurant && selectedRestaurant.id === item.id) {
        card.classList.add('active');
      }

      card.innerHTML = `
        <div class="card-top">
          <span class="card-title">${item.name}</span>
          <div class="card-badges">
            <span class="card-region">${region}</span>
            <span class="card-category">${item.category}</span>
          </div>
        </div>
        <div class="card-signature">
          <i class="fa-solid fa-utensils"></i> ${item.signature}
        </div>
        <div class="card-review">
          "${item.lab_review}"
        </div>
        <div class="card-footer">
          <span class="rating-star"><i class="fa-solid fa-star"></i> ${item.rating.toFixed(1)}</span>
          <div class="card-tags">
            ${item.tags.map(t => `<span class="card-tag">#${t}</span>`).join('')}
          </div>
        </div>
      `;

      card.addEventListener('click', () => {
        focusRestaurant(item);
      });

      restaurantListEl.appendChild(card);
    });
  }

  // 지도 마커 동기화
  clearMarkers();
  filtered.forEach(item => {
    const marker = createCustomMarker(item);
    marker.addTo(map);
    markers.push({ id: item.id, marker: marker, data: item });
  });
}

// 5. 마커 생성 및 팝업 설정 (추천 1: 코랄 레드 + 두꺼운 화이트 테두리)
function createCustomMarker(item) {
  let iconClass = 'fa-utensils';
  if (item.category === '카페') iconClass = 'fa-mug-saucer';
  else if (item.category === '중식') iconClass = 'fa-bowl-rice';
  else if (item.category === '일식') iconClass = 'fa-fish';
  else if (item.category === '회식/고기') iconClass = 'fa-drumstick-bite';

  const redPinIcon = L.divIcon({
    className: 'custom-red-pin',
    html: `
      <div class="pin-container">
        <div class="pin-icon-wrap" title="${item.name}">
          <i class="fa-solid ${iconClass}"></i>
        </div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -38]
  });

  const marker = L.marker([item.lat, item.lng], { icon: redPinIcon });

  const region = getRegion(item);
  const popupContent = `
    <div class="popup-container">
      <div class="popup-title">${item.name}</div>
      <div class="popup-category">[${region}] ${item.category} · ★ ${item.rating}</div>
      <div class="popup-sig"><strong>대표:</strong> ${item.signature}</div>
      <p style="font-size:12px;color:#64748b;margin-bottom:8px;">${item.address}</p>
      <a href="${item.naver_search_url}" target="_blank" class="popup-link">
        <i class="fa-solid fa-location-arrow"></i> 네이버 지도에서 길찾기/리뷰 보기
      </a>
    </div>
  `;

  marker.bindPopup(popupContent);

  marker.on('click', () => {
    highlightCard(item.id);
  });

  return marker;
}

function clearMarkers() {
  markers.forEach(m => map.removeLayer(m.marker));
  markers = [];
}

// 6. 특정 식당 포커스 (지도 이동 및 팝업 열기)
function focusRestaurant(item) {
  selectedRestaurant = item;
  map.flyTo([item.lat, item.lng], 16, { animate: true, duration: 1 });

  const target = markers.find(m => m.id === item.id);
  if (target) {
    target.marker.openPopup();
  }

  highlightCard(item.id);
}

function highlightCard(id) {
  document.querySelectorAll('.restaurant-card').forEach(c => {
    if (parseInt(c.dataset.id, 10) === id) {
      c.classList.add('active');
      c.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      c.classList.remove('active');
    }
  });
}

// 7. '오늘 뭐 먹을까' 룰렛 / 주사위 추첨 로직
let isRolling = false;
let rouletteRegion = 'ALL'; // 열 때 사이드바 선택 지역 그대로 자동 연동
let rouletteCategory = 'MEAL'; // 기본값: 식사류 전체 (카페 자동 제외)

function openRoulette() {
  // 사이드바에서 고른 지역 그대로 연동
  rouletteRegion = currentRegion;
  if (rouletteRegionSelectEl) {
    rouletteRegionSelectEl.value = rouletteRegion;
  }
  rouletteModal.classList.add('open');
  resultCard.classList.add('hidden');
  updateRoulettePlaceholder();
  diceGraphic.style.transform = "rotate(0deg)";
}

function updateRoulettePlaceholder() {
  const pool = getRoulettePool();
  const regionLabel = rouletteRegion === 'ALL' ? '전국' : rouletteRegion;
  if (pool.length === 0) {
    rollerName.textContent = "등록된 맛집이 없습니다";
    rollerSub.textContent = `[${regionLabel}] 조건에 맞는 곳이 없어요. 다른 지역이나 카테고리를 선택해 보세요.`;
    startRouletteBtn.disabled = true;
  } else {
    rollerName.textContent = "주사위를 굴려보세요!";
    rollerSub.textContent = `[${regionLabel}] 선택된 ${pool.length}개 후보 중 하나가 결정됩니다.`;
    startRouletteBtn.disabled = false;
  }
}

function getRoulettePool() {
  const byRegion = rouletteRegion === 'ALL'
    ? restaurants
    : restaurants.filter(r => getRegion(r) === rouletteRegion);

  if (rouletteCategory === 'MEAL') {
    // 밥 먹을 땐 카페 자동 제외!
    return byRegion.filter(r => r.category !== '카페');
  } else if (rouletteCategory === 'ALL') {
    return byRegion;
  } else {
    return byRegion.filter(r => r.category === rouletteCategory);
  }
}

function closeRoulette() {
  rouletteModal.classList.remove('open');
  isRolling = false;
}

function runDiceRoulette() {
  const pool = getRoulettePool();
  if (isRolling || pool.length === 0) return;
  isRolling = true;

  startRouletteBtn.disabled = true;
  resultCard.classList.add('hidden');
  
  // 빠른 롤링 애니메이션
  let counter = 0;
  const totalRounds = 25;
  const intervalTime = 70;

  const interval = setInterval(() => {
    counter++;
    const randomPick = pool[Math.floor(Math.random() * pool.length)];
    rollerName.textContent = randomPick.name;
    rollerSub.textContent = `[${getRegion(randomPick)}] ${randomPick.category} | ${randomPick.signature}`;
    diceGraphic.style.transform = `rotate(${counter * 50}deg) scale(1.15)`;

    if (counter >= totalRounds) {
      clearInterval(interval);
      finalizePick(pool);
    }
  }, intervalTime);
}

function finalizePick(pool) {
  // 최종 결과 선택
  const finalPick = pool[Math.floor(Math.random() * pool.length)];
  isRolling = false;
  startRouletteBtn.disabled = false;

  rollerName.textContent = `🎉 ${finalPick.name} 당첨!`;
  rollerSub.textContent = "오늘의 연구실 추천 메뉴로 결정되었습니다!";
  diceGraphic.style.transform = "rotate(0deg) scale(1)";

  // 당첨 상세 카드 업데이트
  const winRegion = getRegion(finalPick);
  if (resultBadge) {
    resultBadge.textContent = `🏆 오늘의 당첨 픽! · ${winRegion}`;
  }
  resultName.textContent = finalPick.name;
  resultSignature.textContent = `대표 메뉴: ${finalPick.signature} (${finalPick.price_range})`;
  resultReview.textContent = `"${finalPick.lab_review}"`;
  resultNaverLink.href = finalPick.naver_search_url;

  resultCard.classList.remove('hidden');

  // 축하 폭죽 효과 (canvas-confetti)
  if (typeof confetti === 'function') {
    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 }
    });
  }

  // '지도에서 위치 확인' 버튼 리스너 바인딩 (필터에 가려져 있어도 자동 표시)
  focusMapBtn.onclick = () => {
    closeRoulette();
    let needRerender = false;
    if (currentRegion !== 'ALL' && getRegion(finalPick) !== currentRegion) {
      currentRegion = getRegion(finalPick);
      if (regionSelectEl) regionSelectEl.value = currentRegion;
      needRerender = true;
    }
    if (currentCategory !== 'ALL' && finalPick.category !== currentCategory) {
      currentCategory = 'ALL';
      document.querySelectorAll('.filter-chip').forEach(c => {
        c.classList.toggle('active', c.dataset.category === 'ALL');
      });
      needRerender = true;
    }
    if (currentSearch.trim() !== '') {
      currentSearch = '';
      searchInputEl.value = '';
      needRerender = true;
    }
    if (needRerender) renderApp();
    focusRestaurant(finalPick);
  };
}

// 8. 이벤트 리스너 등록
function setupEventListeners() {
  // 지역 드롭다운 변경 -> 필터링 + 지도 자동 이동
  if (regionSelectEl) {
    regionSelectEl.addEventListener('change', (e) => {
      currentRegion = e.target.value;
      renderApp();
      flyToRegion(currentRegion);
    });
  }

  // 카테고리 필터 클릭
  categoryFiltersEl.addEventListener('click', (e) => {
    const chip = e.target.closest('.filter-chip');
    if (!chip) return;

    document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    currentCategory = chip.dataset.category;
    renderApp();
  });

  // 검색어 입력 (디바운스 처리)
  let timer;
  searchInputEl.addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      currentSearch = e.target.value;
      renderApp();
    }, 200);
  });

  // 정렬 변경
  sortSelectEl.addEventListener('change', (e) => {
    currentSort = e.target.value;
    renderApp();
  });

  // 캠퍼스 7호관 ACE² Lab 중심 리셋 (건물 레벨 정밀 줌인)
  resetMapBtn.addEventListener('click', () => {
    map.flyTo(CAMPUS_COORDS, 17, { animate: true });
  });

  // 룰렛 모달 트리거
  rouletteBtn.addEventListener('click', openRoulette);
  closeModalBtn.addEventListener('click', closeRoulette);
  startRouletteBtn.addEventListener('click', runDiceRoulette);

  // 룰렛 지역 드롭다운 변경
  if (rouletteRegionSelectEl) {
    rouletteRegionSelectEl.addEventListener('change', (e) => {
      rouletteRegion = e.target.value;
      resultCard.classList.add('hidden');
      updateRoulettePlaceholder();
    });
  }

  // 룰렛 카테고리 칩 선택
  const rouletteCatChipsEl = document.getElementById('rouletteCatChips');
  if (rouletteCatChipsEl) {
    rouletteCatChipsEl.addEventListener('click', (e) => {
      const chip = e.target.closest('.roulette-chip');
      if (!chip) return;

      document.querySelectorAll('.roulette-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      rouletteCategory = chip.dataset.target;
      resultCard.classList.add('hidden');
      updateRoulettePlaceholder();
    });
  }

  // 모달 바깥 클릭 시 닫기
  rouletteModal.addEventListener('click', (e) => {
    if (e.target === rouletteModal) closeRoulette();
  });
}

// 앱 실행
document.addEventListener('DOMContentLoaded', () => {
  initMap();
  setupEventListeners();
  loadRestaurants();
});
