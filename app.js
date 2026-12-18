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

  // 지도 타일 레이어 추가 (로컬 file:// 직접 실행 시 OSM.org 403 차단 회피)
  const isLocalFile = window.location.protocol === 'file:';
  const tileUrl = isLocalFile
    ? 'https://tile.openstreetmap.de/{z}/{x}/{y}.png'
    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  L.tileLayer(tileUrl, {
    maxZoom: isLocalFile ? 18 : 19,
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
    const res = await fetch('./data/restaurants.json?v=34.2');
    if (!res.ok) throw new Error('Fetch failed');
    restaurants = await res.json();
  } catch (error) {
    console.warn('JSON 직접 로드 실패 (file:// 프로토콜 등). 기본 내장 데이터를 활용합니다.', error);
    // Fallback 데이터 (실제 등록된 전국 맛집 175곳)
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
        tags: ["연구실추천","로컬맛집","짬뽕","중식"]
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
        lng: 128.155,
        naver_search_url: "https://map.naver.com/p/search/상주 무양주택",
        tags: ["연구실픽","감성카페","크림라떼","디저트"]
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
        tags: ["곱창전골","회식추천","칼칼한국물","성동동"]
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
        tags: ["일식","초밥","스시맛집","서문동","점심추천"]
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
        tags: ["양식","파스타","복룡동","분위기","데이트"]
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
        lng: 128.164,
        naver_search_url: "https://map.naver.com/p/search/상주공간",
        tags: ["브런치","감성카페","디저트","남성동"]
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
        tags: ["한식","곰탕","제주도","중문맛집","착한가격"]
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
        tags: ["베이커리","소금빵","디저트","제주공항","카페"]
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
        tags: ["중식","훠궈","하이디라오","서울","명동"]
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
        tags: ["중식","훠궈","하이디라오","서울","강남서초"]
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
        lng: 126.925,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 홍대점",
        tags: ["중식","훠궈","하이디라오","서울","홍대"]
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
        tags: ["중식","훠궈","하이디라오","서울","건대"]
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
        tags: ["중식","훠궈","하이디라오","서울","대학로"]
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
        lat: 37.517,
        lng: 126.9093,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 영등포지점",
        tags: ["중식","훠궈","하이디라오","서울","영등포"]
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
        lat: 37.512,
        lng: 127.0575,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 코엑스점",
        tags: ["중식","훠궈","하이디라오","서울","코엑스"]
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
        tags: ["중식","훠궈","하이디라오","서울","가산"]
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
        tags: ["중식","훠궈","하이디라오","서울","청량리"]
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
        tags: ["중식","훠궈","하이디라오","경기","부천"]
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
        tags: ["중식","훠궈","하이디라오","부산","부산역"]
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
        lat: 35.151,
        lng: 129.0596,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 부산서면점",
        tags: ["중식","훠궈","하이디라오","부산","서면"]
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
        lat: 35.867,
        lng: 128.5946,
        naver_search_url: "https://map.naver.com/p/search/하이디라오 대구점",
        tags: ["중식","훠궈","하이디라오","대구","동성로"]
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
        tags: ["중식","훠궈","하이디라오","제주도","연동"]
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
        tags: ["곱창","소곱창","모듬곱창","서울","혜화","대학로"]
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
        tags: ["일식","초밥","수제초밥","대전","괴정동"]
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
        tags: ["프랑스디저트","베이커리","타르트","대전","탄방동","에퀄리브르"]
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
        tags: ["한식","칼국수","두루치기","수육","대전","둔산동"]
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
        lng: 127.375,
        naver_search_url: "https://map.naver.com/p/search/대전 떡반집 본점",
        tags: ["분식","떡볶이","토스트","로컬맛집","대전","둔산동"]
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
        tags: ["분식","떡볶이","냄비돈까스","상주","남성동"]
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
        tags: ["카페","휘낭시에","구움과자","디저트","상주","남성동"]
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
        lng: 128.151,
        naver_search_url: "https://map.naver.com/p/search/누리마을감자탕 상주점",
        tags: ["한식","감자탕","뼈해장국","주차편리","상주","낙양동"]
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
        tags: ["분식","돈까스","떡볶이","점심추천","상주","서문동"]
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
        tags: ["일식","라멘","돈코츠라멘","사케동","상주","서성동"]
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
        tags: ["한식","돼지국밥","국밥","수육","상주","성하동"]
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
        tags: ["카페","베이커리","소금빵","황금사과빵","상주역","상주"]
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
        tags: ["카페","감성카페","아인슈패너","북천","상주","만산동"]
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
        tags: ["고기","회식추천","로컬맛집","상주","무양동"]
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
        tags: ["고기","삼겹살","숯불구이","회식추천","상주","서문동"]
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
        lat: 35.56,
        lng: 129.3126,
        naver_search_url: "https://map.naver.com/p/search/울산 우정동 우정분식",
        tags: ["분식","칼국수","비빔밥","로컬맛집","울산","우정동"]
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
        tags: ["양식","파스타","화덕피자","태화강뷰","울산","태화동"]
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
        tags: ["양식","파스타","리조또","스테이크","울산","우정동"]
      },
      {
        id: 41,
        name: "복산돈까스",
        category: "일식",
        signature: "흑돈 일식 돈가스, 흑돈 안심 돈가스, 치즈부운돈가스, 경양식 돈가스",
        price_range: "15,000원 ~ 16,000원",
        rating: 4.8,
        lab_review: "울산 복산동에서 두툼한 흑돈 카츠로 손꼽히는 돈가스 맛집. 육즙 살아있는 일식 돈가스부터 취향대로 고르는 경양식·치즈돈가스까지 퀄리티가 뛰어납니다.",
        address: "울산광역시 중구 손골2길 17-6, 동덕현대아파트 상가동 1층",
        lat: 35.5654248,
        lng: 129.326082,
        naver_search_url: "https://map.naver.com/p/entry/place/1767347372",
        tags: ["일식","돈까스","복산돈가스","흑돈카츠","울산","복산동"]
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
        tags: ["야끼니꾸","소고기","우설","회식추천","울산","우정동"]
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
        tags: ["한식","함흥냉면","왕만두","갈비탕","울산","신정동"]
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
        tags: ["일식","라멘","츠케멘","아부라소바","울산","삼산동"]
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
        tags: ["카페","베이커리","소금빵","디저트","울산","달동"]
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
        tags: ["일식","이자카야","연어사시미","연어초밥","울산","달동"]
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
        tags: ["분식","즉석떡볶이","착한가격","로컬맛집","울산","성남동"]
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
        tags: ["막창","막창집","교동","회식추천","대구"]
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
        tags: ["한식","돌판낙지볶음","노포맛집","동성로","대구"]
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
        tags: ["고기","돼지갈비","노포맛집","회식추천","대구","범어동"]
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
        lng: 128.629,
        naver_search_url: "https://map.naver.com/p/search/대구 마티네",
        tags: ["카페","브런치","수플레팬케이크","동대구역","대구","신천동"]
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
        lat: 35.876,
        lng: 128.6319,
        naver_search_url: "https://map.naver.com/p/search/대구 사파키친",
        tags: ["아시안","팟타이","쌀국수","분짜","동대구역","대구"]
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
        tags: ["고기","우대갈비","숙성삼겹살","동대구역","회식추천","대구"]
      },
      {
        id: 55,
        name: "로타리냉면",
        category: "한식",
        signature: "물냉면, 비빔냉면, 돼지고기 수육",
        price_range: "10,000원 ~ 15,000원",
        rating: 4.8,
        lab_review: "포항 상원동 육거리 인근에서 50년 넘게 이어온 정통 냉면 노포. 밤새 고아 기름기를 걷어낸 맑고 깊은 육수의 물냉면과 자가제면, 담백한 돼지고기 수육의 조화가 일품입니다.",
        address: "경상북도 포항시 북구 상원동 441-4",
        lat: 36.04026,
        lng: 129.36686,
        naver_search_url: "https://map.naver.com/p/entry/place/15137317",
        tags: ["한식","냉면","수육","노포","상원동","포항"]
      },
      {
        id: 56,
        name: "유키소",
        category: "일식",
        signature: "모둠초밥 A, 모둠초밥 B, 후토마끼, 우동",
        price_range: "19,000원 ~ 30,000원",
        rating: 4.7,
        lab_review: "대구 수성동 들안길 골목의 차분한 우드톤 오픈키친 초밥 전문점. 두툼하고 선도 높은 숙성 네타의 모둠초밥과 알찬 후토마끼, 깊은 국물의 우동으로 정갈한 식사를 즐기기 좋습니다.",
        address: "대구광역시 수성구 수성동3가 237-7 1층",
        lat: 35.8515353,
        lng: 128.6185582,
        naver_search_url: "https://map.naver.com/p/entry/place/1254182364",
        tags: ["일식","초밥","모둠초밥","수성동","대구"]
      },
      {
        id: 57,
        name: "오스테리아밀즈",
        category: "양식",
        signature: "카프레제 콜드 카펠리니, 한치 먹물 리조또, 고등어 크림 리조또, 제노베제 오르끼에떼",
        price_range: "16,000원 ~ 22,000원",
        rating: 4.8,
        lab_review: "대구 범어동 수성구청역 인근의 아늑한 우드톤 이탈리안 레스토랑. 바질 향이 산뜻한 카프레제 콜드 카펠리니와 통한치가 올라간 진한 한치 먹물 리조또가 매력적인 데이트 맛집입니다.",
        address: "대구광역시 수성구 범어동 231-9 1층",
        lat: 35.8598062,
        lng: 128.6386169,
        naver_search_url: "https://map.naver.com/p/entry/place/1634025271",
        tags: ["양식","파스타","리조또","데이트","범어동","대구"]
      },
      {
        id: 58,
        name: "체보파스타바",
        category: "양식",
        signature: "한우 라구 파스타, 트러플 타야린, 토르텔리니 인 브로도, 홍새우 카르파치오",
        price_range: "15,000원 ~ 39,000원",
        rating: 4.8,
        lab_review: "서울 연남동 동진시장 부근에 자리한 정통 생면 파스타 및 와인 바. 오리 육수를 곁들인 토르텔리니부터 진한 한우 라구와 트러플 타야린까지, 다채로운 이탈리아 요리와 와인 페어링이 빛납니다.",
        address: "서울특별시 마포구 연남동 390-78 2.5층",
        lat: 37.56194,
        lng: 126.92515,
        naver_search_url: "https://map.naver.com/p/entry/place/2066012270",
        tags: ["양식","생면파스타","와인바","연남동","서울"]
      },
      {
        id: 59,
        name: "연희동양꼬치",
        category: "중식",
        signature: "생숄더랙, 양삼겹꼬치, 양념꼬치, 꿔바로우, 마파두부",
        price_range: "15,000원 ~ 34,000원",
        rating: 4.7,
        lab_review: "서대문구 연희동의 깔끔하고 세련된 분위기가 돋보이는 양고기 전문점. 잡내 없이 육즙이 살아있는 생숄더랙·양꼬치와 겉바속쫄한 새콤달콤 꿔바로우 조합으로 모임과 회식에 제격입니다.",
        address: "서울특별시 서대문구 연희동 193-2",
        lat: 37.5656225,
        lng: 126.9294937,
        naver_search_url: "https://map.naver.com/p/entry/place/1686817844",
        tags: ["중식","양꼬치","숄더랙","꿔바로우","연희동","서울"]
      },
      {
        id: 60,
        name: "셔우드",
        category: "양식",
        signature: "루꼴라 리코타 피자, 루꼴라 프로슈토 피자, 화이트 머쉬룸 피자, 해쉬포테이토 피자",
        price_range: "22,000원 ~ 29,000원",
        rating: 4.7,
        lab_review: "서울 동교동 경의선숲길 인근의 감각적인 화덕피자 맛집. 48시간 숙성한 쫄깃한 도우에 신선한 루꼴라와 리코타 치즈, 수제 토핑을 넉넉히 올린 화덕피자로 홍대 모임 코스로 사랑받습니다.",
        address: "서울특별시 마포구 동교동 189-5 2층",
        lat: 37.55607,
        lng: 126.93019,
        naver_search_url: "https://map.naver.com/p/entry/place/1063879379",
        tags: ["양식","화덕피자","피자","동교동","홍대","서울"]
      },
      {
        id: 61,
        name: "랑골로",
        category: "양식",
        signature: "관자 바질 페스토 트로피에, 어란 봉골레 링귀니, 에볼루치오네 카르보나라 피치, 나폴리 화덕피자",
        price_range: "18,000원 ~ 35,000원",
        rating: 4.8,
        lab_review: "대전 도안동에서 만나는 이탈리아 본토 스타일의 깔끔한 생면 파스타 전문점. 셰프가 직접 뽑은 쫄깃한 생면의 관자 바질 트로피에·어란 봉골레와 현대식 나폴리 화덕피자가 훌륭합니다.",
        address: "대전광역시 서구 도안동로 234-36 2층 랑골로 베키오폰테",
        lat: 36.3261751,
        lng: 127.3509369,
        naver_search_url: "https://map.naver.com/p/entry/place/36699962",
        tags: ["양식","생면파스타","화덕피자","도안동","대전"]
      },
      {
        id: 62,
        name: "용궁단골식당 상주점",
        category: "한식",
        signature: "오징어불고기, 순대국밥, 돼지불고기, 모듬순대",
        price_range: "8,000원 ~ 12,000원",
        rating: 4.7,
        lab_review: "경북 상주 신봉동에 자리한 예천 원조 맛집의 직영 한식당. 진한 직화 불향과 매콤달콤한 양념이 중독적인 오징어불고기에 잡내 없이 맑고 진한 순대국밥을 곁들이는 조합이 일품입니다.",
        address: "경상북도 상주시 신봉동 483-1",
        lat: 36.39593,
        lng: 128.15474,
        naver_search_url: "https://map.naver.com/p/entry/place/33877589",
        tags: ["한식","오징어불고기","순대국밥","신봉동","상주"]
      },
      {
        id: 63,
        name: "극동구이",
        category: "회식/고기",
        signature: "생고기(뭉티기), 양지 오드레기, 육회, 등골",
        price_range: "60,000원",
        rating: 4.8,
        lab_review: "대구 상동 들안길 삼거리에서 40년 넘게 사랑받는 뭉티기·오드레기 노포. 당일 도축한 두툼하고 찰진 한우 생고기와 특제 마늘 양념장, 오도독한 식감의 양지·오드레기가 환상적인 술안주입니다.",
        address: "대구광역시 수성구 상동 406-8",
        lat: 35.8299202,
        lng: 128.6163926,
        naver_search_url: "https://map.naver.com/p/entry/place/13571674",
        tags: ["뭉티기","오드레기","노포","들안길","상동","대구"]
      },
      {
        id: 64,
        name: "후꾸스시",
        category: "일식",
        signature: "후꾸 스페셜 스시(12p), 후꾸 스시(12p), 새우튀김(4p)",
        price_range: "25,000원 ~ 30,000원",
        rating: 4.8,
        lab_review: "대구 지산동 황금역 인근에서 웨이팅이 끊이지 않는 대표 판초밥 전문점. 광어·방어·참돔 등 숙성 회의 찰진 식감이 살아있는 12피스 스페셜 스시와 바삭한 새우튀김 조합이 뛰어납니다.",
        address: "대구광역시 수성구 지산동 967-6 후꾸",
        lat: 35.8380751,
        lng: 128.627882,
        naver_search_url: "https://map.naver.com/p/entry/place/1480217835",
        tags: ["일식","초밥","판초밥","지산동","황금역","대구"]
      },
      {
        id: 65,
        name: "여원찜갈비 엑스코 코스트코 검단동 본점",
        category: "회식/고기",
        signature: "동인동 돼지 찜갈비, 간장 돼지 찜갈비, 동인동 소 찜갈비",
        price_range: "10,000원 ~ 24,000원",
        rating: 4.8,
        lab_review: "대구 검단동 엑스코·코스트코 인근을 대표하는 동인동 찜갈비 노포 맛집! 마늘향이 진하게 배어든 매콤한 돼지찜갈비와 남은 양념에 비벼 먹는 볶음밥 조합이 중독적인 회식·외식 성지입니다.",
        address: "대구광역시 북구 검단동 936-34",
        lat: 35.9065861,
        lng: 128.6201309,
        naver_search_url: "https://map.naver.com/p/entry/place/16059877",
        tags: ["찜갈비","동인동찜갈비","검단동","엑스코맛집","회식추천","대구"]
      },
      {
        id: 66,
        name: "고인돌",
        category: "회식/고기",
        signature: "모듬똥집, 뚝배기 찜닭, 마늘 누들 똥집, 통닭",
        price_range: "13,000원 ~ 24,000원",
        rating: 4.7,
        lab_review: "대구 신암동 평화시장 닭똥집 골목의 터줏대감 치킨·닭똥집 전문점! 후라이드·양념·간장을 한 번에 즐기는 모듬똥집과 뜨끈한 뚝배기 찜닭이 어우러져 모임·회식 자리로 제격입니다.",
        address: "대구광역시 동구 신암동 596-4 1층고인돌",
        lat: 35.882682,
        lng: 128.618825,
        naver_search_url: "https://map.naver.com/p/entry/place/16041492",
        tags: ["닭똥집","평화시장","찜닭","신암동","회식추천","대구"]
      },
      {
        id: 67,
        name: "고운라멘",
        category: "일식",
        signature: "고운라멘, 곱창라멘, 마제소바, 바질라멘, 차슈덮밥",
        price_range: "8,500원 ~ 10,000원",
        rating: 4.7,
        lab_review: "대구 산격동 경북대 북문 골목에서 가성비 있게 즐기는 일본식 라멘 맛집. 진하고 깔끔한 돈코츠 육수의 고운라멘과 고소하고 얼큰한 곱창라멘, 감칠맛 나는 마제소바까지 학생·혼밥족 모두에게 인기입니다.",
        address: "대구광역시 북구 산격동 1309-40",
        lat: 35.8941276,
        lng: 128.6097174,
        naver_search_url: "https://map.naver.com/p/entry/place/1445099526",
        tags: ["일식","라멘","마제소바","경북대","산격동","대구"]
      },
      {
        id: 68,
        name: "푸둥",
        category: "중식",
        signature: "중화비빔밥, 삼선간짜장, 차돌박이 짬뽕, 탕수육",
        price_range: "9,000원 ~ 23,000원",
        rating: 4.8,
        lab_review: "대구 산격동 경북대 북문 인근에 자리한 정겨운 노포 감성 중식당. 불향 가득하고 매콤달콤한 중화비빔밥과 바삭한 탕수육·짬뽕 세트가 탄탄해 든든한 한 끼를 찾는 발길이 끊이지 않습니다.",
        address: "대구광역시 북구 산격동 1393-8",
        lat: 35.892807,
        lng: 128.6084411,
        naver_search_url: "https://map.naver.com/p/entry/place/482463541",
        tags: ["중식","중화비빔밥","탕수육","경북대","산격동","대구"]
      },
      {
        id: 69,
        name: "모루",
        category: "일식",
        signature: "카이센동, 사케동, 스키야키 정식, 새우장덮밥",
        price_range: "11,000원 ~ 18,000원",
        rating: 4.8,
        lab_review: "대구 신천동 동대구역 건너편 골목의 차분하고 정갈한 일식당. 신선한 해산물을 아낌없이 올린 카이센동과 연어가 두툼한 사케동, 따뜻한 스키야키 정식 덕분에 혼밥이나 데이트 코스로 손색없습니다.",
        address: "대구광역시 동구 신천동 388-5 1층",
        lat: 35.877096,
        lng: 128.6306365,
        naver_search_url: "https://map.naver.com/p/entry/place/1030297989",
        tags: ["일식","카이센동","사케동","동대구역","신천동","대구"]
      },
      {
        id: 70,
        name: "심지",
        category: "일식",
        signature: "특등심카츠, 모듬카츠, 안심카츠, 심지 스프 카레",
        price_range: "12,000원 ~ 16,000원",
        rating: 4.8,
        lab_review: "대구 신천동 동대구역·신세계백화점 인근의 숙성 돈카츠 및 스프 카레 맛집! 다시마·웻에이징 숙성 한돈으로 바삭 촉촉하게 튀긴 카츠와 채소 풍미 가득한 북해도식 스프 카레가 조화롭습니다.",
        address: "대구광역시 동구 신천동 385-6 1층 심지",
        lat: 35.8767349,
        lng: 128.6300384,
        naver_search_url: "https://map.naver.com/p/entry/place/1916147395",
        tags: ["일식","돈카츠","스프카레","동대구역","신천동","대구"]
      },
      {
        id: 71,
        name: "카츠우리",
        category: "일식",
        signature: "로스 카츠 정식, 히레 카츠 정식, 모듬카츠 정식, 한입 카레",
        price_range: "14,000원 ~ 16,000원",
        rating: 4.8,
        lab_review: "대구 공평동 동성로 골목에서 만나는 다찌석 중심의 프리미엄 숙성 돈카츠 전문점. 육즙 가득한 로스·히레 카츠에 트러플 오일과 와사비를 곁들이고 마무리 꿀 요거트까지 즐길 수 있는 데이트 맛집입니다.",
        address: "대구광역시 중구 공평동 82-2 1층 카츠우리",
        lat: 35.8696552,
        lng: 128.5997052,
        naver_search_url: "https://map.naver.com/p/entry/place/1965315559",
        tags: ["일식","돈카츠","동성로","공평동","혼밥추천","대구"]
      },
      {
        id: 72,
        name: "파마산",
        category: "양식",
        signature: "마르게리따, 바질페스토 피자, 초리조 디아볼라, 나폴리탄 파스타",
        price_range: "17,000원 ~ 19,000원",
        rating: 4.8,
        lab_review: "대구 동문동·교동 골목에 자리한 이자카야 감성의 화덕피자 ‘피자카야’ 아지트! 화덕에서 갓 구운 쫄깃한 나폴리식 도우의 마르게리따·바질페스토 피자에 맥주나 위스키를 곁들이기 좋습니다.",
        address: "대구광역시 중구 동문동 4-13 1층",
        lat: 35.8716043,
        lng: 128.5997171,
        naver_search_url: "https://map.naver.com/p/entry/place/1904576033",
        tags: ["양식","화덕피자","피자카야","교동","동문동","대구"]
      },
      {
        id: 73,
        name: "교동골방",
        category: "양식",
        signature: "골방나쵸, 와인, 하이볼, 위스키",
        price_range: "10,000원 ~ 35,000원",
        rating: 4.7,
        lab_review: "대구 교동 2층 골목에 숨어 있는 LP 음악과 감성이 흐르는 아늑한 와인 바. 고소한 골방나쵸 같은 가벼운 안주에 와인이나 하이볼을 곁들이며 조용히 혼술하거나 대화하기 좋은 공간입니다.",
        address: "대구광역시 중구 교동 69-17 2층",
        lat: 35.873198,
        lng: 128.59735,
        naver_search_url: "https://map.naver.com/p/entry/place/1872016510",
        tags: ["와인바","혼술추천","하이볼","교동","분위기맛집","대구"]
      },
      {
        id: 74,
        name: "야키토리도쿄",
        category: "일식",
        signature: "수제 모듬꼬치 5종, 수제 모듬꼬치 7종, 얼큰 오뎅탕, 모츠나베",
        price_range: "12,000원 ~ 29,000원",
        rating: 4.7,
        lab_review: "대구 동문동·교동에 위치한 비장탄 숯불 꼬치구이 전문 이자카야. 불향 진하게 구워낸 수제 모듬꼬치와 칼칼한 얼큰 오뎅탕·나베 세트가 알차 가볍게 하이볼이나 사케 한잔 기울이기 좋습니다.",
        address: "대구광역시 중구 동문동 35-3 지상 1층",
        lat: 35.8719999,
        lng: 128.5961603,
        naver_search_url: "https://map.naver.com/p/entry/place/1274885713",
        tags: ["일식","이자카야","야키토리","교동","동문동","대구"]
      },
      {
        id: 75,
        name: "소베",
        category: "카페",
        signature: "두바이 소금빵, 명란 소금빵, 팥빵, 피스타치오 크림치즈빵",
        price_range: "3,500원 ~ 7,000원",
        rating: 4.8,
        lab_review: "대구 남일동 약령시 인근의 줄 서는 베이커리 카페! 얇고 쫀득한 빵피에 담백한 팥이 가득 들어찬 팥빵과 피스타치오·카다이프가 어우러진 두바이 소금빵으로 대구 빵지순례 필수 코스입니다.",
        address: "대구광역시 중구 남일동 126-2 1층",
        lat: 35.8692515,
        lng: 128.5932568,
        naver_search_url: "https://map.naver.com/p/entry/place/1632864136",
        tags: ["베이커리","소금빵","팥빵","빵지순례","남일동","대구"]
      },
      {
        id: 76,
        name: "후꾸스시 시부야",
        category: "일식",
        signature: "시부야스시, 후꾸동, 삼덕마끼, 시부야 치라시즈시, 치킨난반",
        price_range: "18,000원 ~ 30,000원",
        rating: 4.8,
        lab_review: "대구 삼덕동 골목 모퉁이에 자리한 숙성초밥·카이센동 맛집! 두툼한 제철 숙성회가 올라간 시부야스시와 신선한 해산물이 듬뿍 담긴 후꾸동, 푸짐한 삼덕마끼가 일품인 데이트 성지입니다.",
        address: "대구광역시 중구 삼덕동2가 285-1 1층",
        lat: 35.8633344,
        lng: 128.605026,
        naver_search_url: "https://map.naver.com/p/entry/place/1497653807",
        tags: ["일식","숙성초밥","카이센동","후토마끼","삼덕동","대구"]
      },
      {
        id: 77,
        name: "마리타운",
        category: "일식",
        signature: "후토마끼, 구운 고등어초밥, 전복 파스타, 치킨난반",
        price_range: "15,000원 ~ 25,000원",
        rating: 4.7,
        lab_review: "대구 동문동 교동 인근의 이국적인 홍콩·일본 감성 이자카야! 입안 가득 차는 두툼한 후토마끼와 당일 한정 수량으로 선보이는 고소한 구운 고등어초밥, 진한 전복 파스타가 인기인 핫플레이스입니다.",
        address: "대구광역시 중구 동문동 14-5 1층 & 2층",
        lat: 35.8716593,
        lng: 128.598747,
        naver_search_url: "https://map.naver.com/p/entry/place/1606065218",
        tags: ["이자카야","후토마끼","고등어초밥","교동","동문동","대구"]
      },
      {
        id: 78,
        name: "동아식당",
        category: "한식",
        signature: "계란김밥, 고등어국수, 들기름국수, 차돌깻잎국수, 된장비빔면",
        price_range: "8,000원 ~ 12,000원",
        rating: 4.8,
        lab_review: "대구 공평동 골목에 자리한 아담한 계절 한식 맛집! 포슬포슬한 달걀이 가득 들어간 시그니처 계란김밥과 감칠맛 깊은 고등어국수, 고소한 들기름국수 조합으로 소박하지만 든든한 한 끼를 즐길 수 있습니다.",
        address: "대구광역시 중구 공평동 10-2",
        lat: 35.8710097,
        lng: 128.5989613,
        naver_search_url: "https://map.naver.com/p/entry/place/1806157537",
        tags: ["한식","계란김밥","고등어국수","동성로","공평동","대구"]
      },
      {
        id: 79,
        name: "사야까",
        category: "일식",
        signature: "규코츠라멘, 규코츠 소유라멘, 규코츠 탄탄멘, 차슈 규코츠라멘",
        price_range: "11,000원 ~ 14,000원",
        rating: 4.7,
        lab_review: "대구 공평동 동성로 인근의 한우 사골 베이스 일본 라멘 전문점! 묵직하고 구수하게 우려낸 규코츠 육수에 쫄깃한 면발이 어우러진 규코츠라멘과 칼칼한 규코츠 탄탄멘이 일품입니다.",
        address: "대구광역시 중구 공평동 8-6 1층",
        lat: 35.8706436,
        lng: 128.5987732,
        naver_search_url: "https://map.naver.com/p/entry/place/1037927452",
        tags: ["일식","라멘","규코츠라멘","동성로","공평동","대구"]
      },
      {
        id: 80,
        name: "낭만젊음사랑",
        category: "카페",
        signature: "드립커피 낭만, 드립커피 사랑, 티라미수, 깻잎 라임 모히토",
        price_range: "5,500원 ~ 7,500원",
        rating: 4.7,
        lab_review: "대구 공평동 2층에 자리한 8090 레트로 감성 카페! 신청곡 음악이 흐르는 아날로그 분위기 속에서 취향대로 고르는 드립커피 낭만·사랑과 부드러운 수제 티라미수를 즐기기 좋은 아지트입니다.",
        address: "대구광역시 중구 공평동 81-1 2층",
        lat: 35.8698572,
        lng: 128.5999461,
        naver_search_url: "https://map.naver.com/p/entry/place/1990092684",
        tags: ["카페","레트로카페","드립커피","티라미수","공평동","대구"]
      },
      {
        id: 81,
        name: "카페 루시드",
        category: "카페",
        signature: "푸딩빙수, 녹차빙수, 딸기 푸딩빙수, 바스크 치즈 케이크",
        price_range: "5,000원 ~ 26,000원",
        rating: 4.8,
        lab_review: "대구 동성로 공평동의 오랜 사랑을 받는 프리미엄 빙수·디저트 카페! 탱글한 커스터드 푸딩이 통째로 올라간 시그니처 푸딩빙수와 진한 풍미의 녹차빙수가 여름은 물론 사계절 내내 인기입니다.",
        address: "대구광역시 중구 공평동 70-2",
        lat: 35.8688422,
        lng: 128.5996332,
        naver_search_url: "https://map.naver.com/p/entry/place/20601185",
        tags: ["디저트카페","푸딩빙수","녹차빙수","동성로","공평동","대구"]
      },
      {
        id: 82,
        name: "바스코타코 대구동성로",
        category: "양식",
        signature: "그릴드 핫 치킨 퀘사디아, 포크 치미창가, 칠리 새우 타코, 아보카도 크림 파스타",
        price_range: "15,000원 ~ 20,000원",
        rating: 4.7,
        lab_review: "대구 동성로 공평동에서 10년 넘게 사랑받는 멕시칸 퓨전 레스토랑! 매콤하고 고소한 그릴드 핫 치킨 퀘사디아와 바삭한 포크 치미창가, 아보카도 크림 파스타까지 2층 통창 뷰와 함께 즐기기 좋습니다.",
        address: "대구광역시 중구 공평동 69-2 vasco",
        lat: 35.8691568,
        lng: 128.5997501,
        naver_search_url: "https://map.naver.com/p/entry/place/33068014",
        tags: ["멕시칸","타코","퀘사디아","동성로","공평동","대구"]
      },
      {
        id: 83,
        name: "wcrd 나의피는라멘으로되어있어",
        category: "일식",
        signature: "쇼유 지로케 라멘, 이에케 라멘, 아부라소바, 마늘 볶음밥",
        price_range: "11,000원 ~ 13,000원",
        rating: 4.8,
        lab_review: "대구 동성로 공평동에 위치한 힙한 감성의 정통 일식 라멘집! 두툼한 차슈와 숙주가 산처럼 쌓인 진한 쇼유 지로케 라멘과 짙은 풍미의 이에케 라멘, 감칠맛 나는 마늘 볶음밥이 일품입니다.",
        address: "대구광역시 중구 공평동 70",
        lat: 35.8689509,
        lng: 128.5998023,
        naver_search_url: "https://map.naver.com/p/entry/place/1787864985",
        tags: ["일식","라멘","지로계라멘","아부라소바","공평동","대구"]
      },
      {
        id: 84,
        name: "일태각",
        category: "양식",
        signature: "대파 스파게티, 포르치니 리가토니, 수제 샤퀴테리, 양고기 만두",
        price_range: "14,000원 ~ 29,000원",
        rating: 4.7,
        lab_review: "대구 삼덕동 반월당역 인근의 감각적인 향신료 퓨전 다이닝 바! 풍미 짙은 대파 스파게티·포르치니 리가토니와 직접 숙성한 수제 샤퀴테리, 이국적인 양고기 만두에 다양한 주류를 페어링하기 좋습니다.",
        address: "대구광역시 중구 삼덕동1가 40-32 2층 일태각",
        lat: 35.8650908,
        lng: 128.5984845,
        naver_search_url: "https://map.naver.com/p/entry/place/1034740470",
        tags: ["다이닝바","파스타","샤퀴테리","반월당","삼덕동","대구"]
      },
      {
        id: 85,
        name: "스시준",
        category: "일식",
        signature: "스시준 스시 A세트, 스시준 스시 B세트, 모듬스시, 생연어스시",
        price_range: "15,000원 ~ 20,000원",
        rating: 4.7,
        lab_review: "더현대 대구 뒤편 남성로 골목의 줄 서는 초밥 맛집! 신선한 활어 위주의 A세트와 토치로 구운 불초밥 B세트, 리필되는 미니 우동과 샐러드 구성까지 알차 대구 시내 데이트·식사 코스로 제격입니다.",
        address: "대구광역시 중구 남성로 102-1",
        lat: 35.8673006,
        lng: 128.5911829,
        naver_search_url: "https://map.naver.com/p/entry/place/34646674",
        tags: ["일식","초밥","스시","더현대대구","남성로","대구"]
      },
      {
        id: 86,
        name: "몬도카츠 더현대점",
        category: "일식",
        signature: "로스카츠 정식, 히레카츠 정식, 특로스카츠 정식",
        price_range: "14,000원 ~ 16,000원",
        rating: 4.8,
        lab_review: "대구 더현대 인근 남성로에 위치한 프리미엄 숙성 돈카츠 전문점! 120시간 이상 교차 숙성한 등심·안심을 숯불향 은은하게 튀겨내 육즙이 가득하며, 로즈마리 오일과 레몬코쇼, 미니 김밥 곁들임이 색다른 미식을 선사합니다.",
        address: "대구광역시 중구 남성로 102-1 1층 몬도카츠",
        lat: 35.867223,
        lng: 128.591058,
        naver_search_url: "https://map.naver.com/p/entry/place/1139802437",
        tags: ["일식","돈카츠","숙성카츠","더현대대구","반월당","대구"]
      },
      {
        id: 87,
        name: "참한집 종로점",
        category: "회식/고기",
        signature: "참한 삼겹살, 참한 목살, 벌집껍데기, 모소리살, 게장비빔밥",
        price_range: "11,000원 ~ 14,000원",
        rating: 4.7,
        lab_review: "대구 종로 먹거리 골목에서 직원이 직접 구워주는 숯불 숙성 돼지고기 맛집! 커피나무 숯불에 육즙 가득 구워낸 삼겹살·모소리살과 쫀득한 벌집껍데기, 별미 게장비빔밥까지 즐길 수 있어 대구 회식·모임 장소로 제격입니다.",
        address: "대구광역시 중구 장관동 15-2 1층 참한집",
        lat: 35.8695344,
        lng: 128.591106,
        naver_search_url: "https://map.naver.com/p/entry/place/1481646914",
        tags: ["돼지고기","삼겹살","껍데기","종로","회식추천","대구"]
      },
      {
        id: 88,
        name: "연못식당",
        category: "한식",
        signature: "닭발, 닭발+돼지고기, 닭발 편육, 우리밀 칼국수",
        price_range: "7,000원 ~ 30,000원",
        rating: 4.7,
        lab_review: "구미 고아읍에서 3대째 이어온 정겨운 닭발·칼국수 노포! 매콤달짝지근한 닭발과 돼지고기 반반 메뉴, 별미 닭발 편육에 콩가루 넣어 구수하게 끓여낸 우리밀 칼국수를 함께 곁들이면 환상적인 조화를 이룹니다.",
        address: "경상북도 구미시 고아읍 송림리 365 연못식당",
        lat: 36.16767,
        lng: 128.35555,
        naver_search_url: "https://map.naver.com/p/entry/place/15539243",
        tags: ["한식","닭발","칼국수","노포맛집","고아읍","구미"]
      },
      {
        id: 89,
        name: "대한곱창",
        category: "회식/고기",
        signature: "선산 곱창전골, 볶음밥, 라면사리",
        price_range: "10,000원 ~ 15,000원",
        rating: 4.8,
        lab_review: "구미 선산읍의 명물, 원조 선산곱창전골을 맛볼 수 있는 로컬 노포! 뽀얀 육수에 신선한 돼지곱창과 숙성 김치를 듬뿍 넣고 보글보글 끓여낸 진한 전골과 마무리 볶음밥은 식사는 물론 술안주로도 최고입니다.",
        address: "경상북도 구미시 선산읍 완전리 195-2",
        lat: 36.24158,
        lng: 128.30019,
        naver_search_url: "https://map.naver.com/p/entry/place/15529712",
        tags: ["곱창전골","선산곱창","노포맛집","선산읍","구미"]
      },
      {
        id: 90,
        name: "혜옥당 대구종로 본점",
        category: "회식/고기",
        signature: "숙성 목살, 삼겹살, 양념목갈비, 묵은지김치찌개, 된장말이밥",
        price_range: "14,000원 ~ 16,000원",
        rating: 4.8,
        lab_review: "대구 종로1가에서 두툼한 숙성 목살로 손꼽히는 숯불구이 전문점! 겉은 바삭하고 속은 촉촉하게 육즙을 가둔 목살과 구수한 된장말이밥 조합이 일품이며, 1·2층 넓은 좌석과 룸을 갖춰 단체 회식 장소로 인기 만점입니다.",
        address: "대구광역시 중구 종로1가 52-1 지상1, 2층",
        lat: 35.86975,
        lng: 128.59211,
        naver_search_url: "https://map.naver.com/p/entry/place/1270409698",
        tags: ["목살","돼지고기","숯불구이","종로","회식추천","대구"]
      },
      {
        id: 91,
        name: "백서냉면",
        category: "한식",
        signature: "물냉면, 비빔냉면, 한우수육, 찐만두",
        price_range: "9,000원 ~ 30,000원",
        rating: 4.8,
        lab_review: "통영 봉평동 봉숫골에 자리한 슴슴한 평양냉면 스타일의 로컬 맛집! 자극 없이 깊고 깔끔한 육수의 물냉면과 고소한 참기름 향이 감도는 비빔냉면, 야들야들한 한우수육까지 합리적인 가격에 즐기는 통영 별미 코스입니다.",
        address: "경상남도 통영시 봉평동 208",
        lat: 34.82589,
        lng: 128.41686,
        naver_search_url: "https://map.naver.com/p/entry/place/1361817737",
        tags: ["한식","평양냉면","물냉면","한우수육","봉평동","통영"]
      },
      {
        id: 92,
        name: "연교",
        category: "중식",
        signature: "성젠바오, 샤오롱바오, 챠우셔우, 우육탕면, 꿔티에",
        price_range: "7,000원 ~ 11,000원",
        rating: 4.8,
        lab_review: "서울 연남동 골목에서 늘 웨이팅이 이어지는 수제 딤섬·만두 성지! 밑면은 바삭하고 속은 육즙 가득한 성젠바오와 얇은 피의 샤오롱바오, 깊고 진한 우육탕면까지 합리적인 가격에 본토 중식의 매력을 만끽할 수 있습니다.",
        address: "서울특별시 마포구 연남동 383-95 1층",
        lat: 37.5615994,
        lng: 126.9267309,
        naver_search_url: "https://map.naver.com/p/entry/place/1051220427",
        tags: ["중식","딤섬","샤오롱바오","성젠바오","연남동","서울"]
      },
      {
        id: 93,
        name: "야키토리 묵",
        category: "일식",
        signature: "야키토리 오마카세 (1·2부), 안주 오마카세 (3부), 츠쿠네, 닭카레",
        price_range: "28,000원 ~ 45,000원",
        rating: 4.9,
        lab_review: "미쉐린 빕구르망에 선정된 연남동의 대표 닭 특수부위 꼬치 오마카세 전문점! 매일 손질한 토종닭 부위별 숯불 야키토리와 볏짚 훈연 요리, 수란을 곁들인 츠쿠네에 술 한 잔 기울이기 좋은 프라이빗한 미식 공간입니다.",
        address: "서울특별시 마포구 연남동 223-102 1층 우측",
        lat: 37.5646016,
        lng: 126.9245525,
        naver_search_url: "https://map.naver.com/p/entry/place/195609594",
        tags: ["일식","야키토리","오마카세","빕구르망","연남동","서울"]
      },
      {
        id: 94,
        name: "작당모의",
        category: "카페",
        signature: "작당모의 티라미수, 롤 다쿠아즈, 작당모의 플레이트, 우베크림라떼",
        price_range: "6,500원 ~ 12,000원",
        rating: 4.7,
        lab_review: "연남동 특유의 아늑한 우드톤과 초록 식물이 어우러진 감성 디저트 카페! 제철 과일을 듬뿍 올린 티라미수·롤 다쿠아즈와 달콤 부드러운 우베크림라떼의 비주얼과 풍미가 뛰어나 연남동 데이트·카페 투어 코스로 사랑받습니다.",
        address: "서울특별시 마포구 연남동 381-15 1층",
        lat: 37.5606,
        lng: 126.92535,
        naver_search_url: "https://map.naver.com/p/entry/place/1179910659",
        tags: ["카페","디저트","티라미수","크림라떼","연남동","서울"]
      },
      {
        id: 95,
        name: "박소영왕만두",
        region: "광주",
        category: "분식",
        signature: "작은고기만두, 작은김치만두",
        price_range: "6,000원 ~ 12,000원",
        rating: 4.8,
        lab_review: "광주 운암동에서 전화 예약이 필수인 수제 만두 포장 전문점. 야들야들한 얇은 피 속에 육즙 가득한 고기소와 칼칼한 김치소를 꽉 채운 작은만두가 한 입 거리로 끊임없이 들어가는 별미입니다.",
        address: "전남광주통합특별시 북구 운암동 443-3",
        lat: 35.17323,
        lng: 126.87916,
        naver_search_url: "https://map.naver.com/p/entry/place/37503551",
        tags: ["분식","수제만두","작은만두","운암동","광주"]
      },
      {
        id: 96,
        name: "오션횟집",
        category: "일식",
        signature: "돔모듬회, 벵에돔, 다금바리, 옥돔구이, 회덮밥",
        price_range: "15,000원 ~ 200,000원",
        rating: 4.6,
        lab_review: "제주공항 인근 용담해안도로에서 탁 트인 바다를 보며 회를 즐길 수 있는 오션뷰 횟집. 쫀득한 돔모듬회와 벵에돔 등 신선한 제주 활어회와 푸짐한 해산물 곁들임찬이 어우러져 여행 첫날이나 마지막 코스 식사로 제격입니다.",
        address: "제주특별자치도 제주시 용담2동 433",
        lat: 33.515675,
        lng: 126.514125,
        naver_search_url: "https://map.naver.com/p/entry/place/32155884",
        tags: ["일식","생선회","오션뷰","용담해안도로","제주시"]
      },
      {
        id: 97,
        name: "송도옥",
        category: "일식",
        signature: "시메사바동, 카이센동, 우니소바, 사케동",
        price_range: "18,000원 ~ 40,000원",
        rating: 4.8,
        lab_review: "제주 용담해안도로 근처 아담하고 정갈한 분위기의 해산물 덮밥 전문점. 토치로 겉면을 살짝 그을려 고소함이 살아있는 시메사바동과 신선한 회가 듬뿍 올라간 카이센동이 제주 여행의 산뜻한 한 끼를 완성합니다.",
        address: "제주특별자치도 제주시 용담2동 445 1층",
        lat: 33.5152643,
        lng: 126.5135849,
        naver_search_url: "https://map.naver.com/p/entry/place/36940093",
        tags: ["일식","카이센동","시메사바동","용담동","제주시"]
      },
      {
        id: 98,
        name: "호근동",
        category: "한식",
        signature: "돔베고기, 몸국, 순댓국, 한치물회",
        price_range: "10,000원 ~ 32,000원",
        rating: 4.7,
        lab_review: "제주시청 인근 이도이동 골목에서 밤늦게까지 불을 밝히는 로컬 노포 한식당. 잡내 없이 부드럽고 촉촉한 돔베고기와 걸쭉하고 구수한 제주 전통 몸국 한 그릇에 도민들처럼 한라산 소주 한잔 기울이기 좋습니다.",
        address: "제주특별자치도 제주시 이도이동 1766-4",
        lat: 33.4986629,
        lng: 126.5284609,
        naver_search_url: "https://map.naver.com/p/entry/place/16712303",
        tags: ["한식","돔베고기","몸국","이도이동","제주시"]
      },
      {
        id: 99,
        name: "대춘해장국 본점",
        category: "한식",
        signature: "해장국, 내장탕",
        price_range: "11,000원 ~ 12,000원",
        rating: 4.8,
        lab_review: "제주 도남동에서 이른 새벽부터 문을 여는 제주 대표 아침 해장국 명가. 소머리와 선지, 우거지가 어우러진 맑고 시원한 해장국과 쫄깃한 내장이 푸짐한 얼큰한 내장탕 단 두 가지 메뉴로 깊은 내공을 보여줍니다.",
        address: "제주특별자치도 제주시 도남동 380-2",
        lat: 33.4804147,
        lng: 126.5238349,
        naver_search_url: "https://map.naver.com/p/entry/place/38540397",
        tags: ["한식","해장국","내장탕","도남동","제주시"]
      },
      {
        id: 100,
        name: "경아회수산",
        category: "일식",
        signature: "막회, 포항식 물회, 모둠회",
        price_range: "15,000원 ~ 70,000원",
        rating: 4.7,
        lab_review: "포항 영일대북부시장 골목에서 정통 포항의 맛을 지키는 시장 노포 횟집. 낚시로 잡은 싱싱한 제철 활어를 큼직하게 썰어낸 막회와 육수 없이 고추장에 비벼 먹는 구수한 전통 물회가 현지인들의 오랜 사랑을 받습니다.",
        address: "경상북도 포항시 북구 대신동 63-24 영일대북부시장내 경아횟집",
        lat: 36.04669,
        lng: 129.36877,
        naver_search_url: "https://map.naver.com/p/entry/place/11678798",
        tags: ["일식","막회","포항물회","영일대북부시장","포항"]
      },
      {
        id: 101,
        name: "대쿠이 본점",
        category: "일식",
        signature: "쿠이 모듬카츠, 안심·등심·목살 카츠",
        price_range: "17,000원",
        rating: 4.8,
        lab_review: "대구 명덕역 인근 대명동에서 웨이팅이 끊이지 않는 일본식 돈카츠 전문점. 안심·등심·목살 세 부위를 한 판에 담아낸 단일 메뉴 쿠이 모듬카츠와 입가심으로 곁들이는 시원한 국수 조합이 압도적인 만족감을 줍니다.",
        address: "대구광역시 남구 대명동 1807-25 1층 대쿠이",
        lat: 35.8563364,
        lng: 128.5885092,
        naver_search_url: "https://map.naver.com/p/entry/place/1132965955",
        tags: ["일식","돈카츠","모듬카츠","대명동","명덕역","대구"]
      },
      {
        id: 102,
        name: "마츠",
        category: "일식",
        signature: "특선초밥, 모듬초밥, 광어연어초밥, 연어초밥",
        price_range: "16,000원 ~ 21,000원",
        rating: 4.7,
        lab_review: "경북 영주 가흥동에서 정갈한 초밥으로 입소문 난 아늑한 일식 스시 전문점. 두툼하고 신선한 네타를 올린 특선초밥·모듬초밥과 따뜻한 미니우동이 알차게 어우러져 홀 식사는 물론 포장 손님에게도 인기가 높습니다.",
        address: "경상북도 영주시 가흥동 1617-5 마츠",
        lat: 36.8187,
        lng: 128.60758,
        naver_search_url: "https://map.naver.com/p/entry/place/1682843863",
        tags: ["일식","초밥","특선초밥","가흥동","영주"]
      },
      {
        id: 103,
        name: "중앙탑막국수",
        category: "한식",
        signature: "물막국수, 비빔막국수, 메밀치킨, 메밀 왕만두",
        price_range: "9,000원 ~ 20,000원",
        rating: 4.7,
        lab_review: "충주 중앙탑공원과 탄금호 인근을 대표하는 메밀 막국수 명가. 구수한 메밀향의 새콤달콤한 막국수에 얇고 바삭하게 튀겨낸 담백한 메밀치킨을 곁들이는 충주 특유의 이색 조합으로 나들이객들의 발길이 이어집니다.",
        address: "충청북도 충주시 중앙탑면 탑평리 41",
        lat: 37.01805,
        lng: 127.8642,
        naver_search_url: "https://map.naver.com/p/entry/place/17573636",
        tags: ["한식","막국수","메밀치킨","중앙탑","충주"]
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
        tags: ["한식","칼낙지","감자전","황리단길","경주"]
      },
      {
        id: 105,
        name: "원조태평소국밥",
        category: "한식",
        signature: "소국밥, 따로국밥, 한우 육사시미, 소내장탕, 소갈비찜",
        price_range: "9,500원 ~ 19,000원",
        rating: 4.8,
        lab_review: "대전 중구 태평동에 자리한 대전의 명물 소국밥 노포 본점. 무와 쇠고기를 푹 끓여내 시원하고 깔끔한 토렴식 소국밥에 쫀득하고 찰진 한우 육사시미를 곁들이는 합리적인 조합이 남녀노소 모두에게 사랑받습니다.",
        address: "대전광역시 중구 태평동 375-18",
        lat: 36.32679,
        lng: 127.39547,
        naver_search_url: "https://map.naver.com/p/entry/place/34615621",
        tags: ["한식","소국밥","육사시미","태평동","대전"]
      },
      {
        id: 106,
        name: "미미왕십리야채불곱창",
        category: "회식/고기",
        signature: "야채불곱창, 치즈불곱창, 야채오돌뼈, 양념막창, 무뼈불닭발",
        price_range: "18,000원 ~ 24,000원",
        rating: 4.7,
        lab_review: "대전 유천동에 자리한 야장 포차 감성의 곱창 노포! 잡내 없이 쫄깃한 야채불곱창과 고소한 치즈불곱창에 은은한 불향이 배어 있어 퇴근 후 술 한잔 기울이기 딱 좋은 모임 맛집입니다.",
        address: "대전광역시 중구 유천동 10-3 미미왕십리야채불곱창",
        lat: 36.3214779,
        lng: 127.3987445,
        naver_search_url: "https://map.naver.com/p/entry/place/1084023317",
        tags: ["곱창","야채불곱창","노포감성","유천동","대전"]
      },
      {
        id: 107,
        name: "우람낙지 유천점",
        category: "한식",
        signature: "철판낙지볶음, 소면사리, 볶음밥",
        price_range: "48,000원 ~ 72,000원",
        rating: 4.7,
        lab_review: "대전 유천동의 단일 메뉴 승부사 철판낙지볶음 전문점. 매콤 칼칼한 양념에 탱글하고 쫄깃한 낙지를 볶아낸 뒤 소면사리와 볶음밥으로 마무리하는 맛이 일품인 로컬 맛집입니다.",
        address: "대전광역시 중구 유천동 325-31 1층",
        lat: 36.3189141,
        lng: 127.3929143,
        naver_search_url: "https://map.naver.com/p/entry/place/1999607553",
        tags: ["한식","철판낙지볶음","낙지볶음","유천동","대전"]
      },
      {
        id: 108,
        name: "리코타코 RICOTACO",
        category: "양식",
        signature: "화이타, 소프트타코, 퀘사디아, 치미창가, 마리스코 엔칠라다",
        price_range: "9,500원 ~ 26,000원",
        rating: 4.8,
        lab_review: "대전 궁동 충남대 인근에서 오랫동안 사랑받는 정통 멕시칸 레스토랑. 푸짐한 화이타와 타코·퀘사디아에 마가리타나 모히또를 곁들이면 이국적인 무드로 즐거운 식사가 완성됩니다.",
        address: "대전광역시 유성구 궁동 409-3 101호",
        lat: 36.3621377,
        lng: 127.3504813,
        naver_search_url: "https://map.naver.com/p/entry/place/37433006",
        tags: ["양식","멕시칸","타코","화이타","궁동","대전"]
      },
      {
        id: 109,
        name: "철수네매운갈비찜",
        category: "회식/고기",
        signature: "매운갈비찜, 치즈볶음밥, 야채볶음밥",
        price_range: "16,000원 ~ 20,000원",
        rating: 4.8,
        lab_review: "대전 봉명동의 든든한 회식·모임 명소인 매운갈비찜 전문점! 국내산 암퇘지 등갈비에 아삭한 콩나물과 신김치가 어우러져 매콤 감칠맛이 폭발하며, 기본 계란후라이와 치즈볶음밥 마무리가 필수입니다.",
        address: "대전광역시 유성구 봉명동 535-5 한진 오피스텔 1층 뒷편 주차장 입구",
        lat: 36.3565702,
        lng: 127.3417067,
        naver_search_url: "https://map.naver.com/p/entry/place/15939064",
        tags: ["매운갈비찜","갈비찜","봉명동","회식추천","대전"]
      },
      {
        id: 110,
        name: "헤이마오차이",
        category: "중식",
        signature: "셀프 마라탕(마오차이), 마라팽이무침, 마라메추리알",
        price_range: "13,000원 ~ 31,000원",
        rating: 4.7,
        lab_review: "대전 어은동 골목에 자리한 사천식 마오차이·마라탕 전문점. 땅콩소스 없이 깔끔하고 깊은 감칠맛의 육수에 신선한 채소와 고기를 취향껏 담아 얼얼하게 즐기기 좋은 로컬 단골 맛집입니다.",
        address: "대전광역시 유성구 어은동 114-14 1층",
        lat: 36.3628322,
        lng: 127.3582306,
        naver_search_url: "https://map.naver.com/p/entry/place/277437173",
        tags: ["중식","마오차이","마라탕","어은동","대전"]
      },
      {
        id: 111,
        name: "수정자갈치꼼장어",
        category: "회식/고기",
        signature: "꼼장어 소금구이, 꼼장어 양념구이, 닭숯불구이, 숯불 무뼈닭발, 어묵탕",
        price_range: "18,000원 ~ 25,000원",
        rating: 4.7,
        lab_review: "대전 탄방동 저녁 모임 손님들로 북적이는 숯불 꼼장어 맛집! 숯불 위에서 쫄깃하고 고소하게 구워내는 소금·양념 꼼장어와 매콤한 숯불닭발에 술 한잔 곁들이기 제격인 회식 장소입니다.",
        address: "대전광역시 서구 탄방동 711 102호",
        lat: 36.3487458,
        lng: 127.3882069,
        naver_search_url: "https://map.naver.com/p/entry/place/1293280981",
        tags: ["꼼장어","숯불구이","탄방동","회식추천","대전"]
      },
      {
        id: 112,
        name: "복기할매불닭발 달동본점",
        category: "회식/고기",
        signature: "무뼈불닭발, 영계통구이, 계란찜, 셀프주먹밥",
        price_range: "22,000원 ~ 41,000원",
        rating: 4.8,
        lab_review: "울산 달동의 레트로한 포차 감성이 살아있는 석쇠 불닭발 본점! 은은한 불향이 밴 꼬들꼬들한 무뼈불닭발을 셀프주먹밥·계란찜·바삭한 영계통구이와 함께 쌈 싸 먹으면 스트레스가 확 풀립니다.",
        address: "울산광역시 남구 달동 703-5 복기할매불닭발",
        lat: 35.53455,
        lng: 129.32109,
        naver_search_url: "https://map.naver.com/p/entry/place/38500902",
        tags: ["불닭발","무뼈닭발","달동","포차감성","울산"]
      },
      {
        id: 113,
        name: "현암뚝방구이",
        category: "한식",
        signature: "돼지고추장구이, 청국장, 소내장우거지국밥",
        price_range: "15,000원 ~ 20,000원",
        rating: 4.9,
        lab_review: "대전 삼성동 뚝방길의 오픈런 필수 연탄구이 노포 맛집! 매콤달콤한 특제 고추장 양념을 발라 연탄불에 초벌한 돼지구이와 구수한 청국장·우거지국밥 서비스가 일품인 진정한 로컬 성지입니다.",
        address: "대전광역시 동구 삼성동 338-12 현암뚝방구이",
        lat: 36.3398224,
        lng: 127.4168051,
        naver_search_url: "https://map.naver.com/p/entry/place/13431645",
        tags: ["한식","연탄구이","돼지고추장구이","삼성동","대전"]
      },
      {
        id: 114,
        name: "숯골원냉면 본점",
        category: "한식",
        signature: "꿩냉면, 물냉면, 비빔냉면, 평양식 왕만두",
        price_range: "8,000원 ~ 15,000원",
        rating: 4.8,
        lab_review: "대전 신성동에서 오랜 전통을 이어온 담백한 평양냉면 노포 본점. 시원한 물냉면과 깊은 육향의 별미 꿩냉면이 일품이며, 두부가 듬뿍 들어간 담백한 이북식 손만두도 꼭 함께 맛보길 추천합니다.",
        address: "대전광역시 유성구 신성동 136-3",
        lat: 36.3901463,
        lng: 127.3502494,
        naver_search_url: "https://map.naver.com/p/entry/place/11481457",
        tags: ["한식","평양냉면","꿩냉면","손만두","신성동","대전"]
      },
      {
        id: 115,
        name: "신날개",
        category: "회식/고기",
        signature: "불날개, 불닭발, 치즈불닭살, 영계통구이, 주먹밥",
        price_range: "18,000원 ~ 21,000원",
        rating: 4.7,
        lab_review: "대전 갈마동의 화끈한 매운맛으로 손님들을 사로잡는 불닭·불날개 전문점! 직화 불향이 진하게 배어든 불날개와 불닭발에 부드러운 계란찜, 주먹밥, 영계통구이를 곁들이면 중독성 넘치는 야식·술자리가 됩니다.",
        address: "대전광역시 서구 갈마동 352-5",
        lat: 36.3466762,
        lng: 127.370943,
        naver_search_url: "https://map.naver.com/p/entry/place/16210035",
        tags: ["불날개","불닭발","갈마동","야식추천","대전"]
      },
      {
        id: 116,
        name: "카츠야 코겐",
        category: "일식",
        signature: "로스카츠, 히레카츠, 상로스카츠, 모듬카츠",
        price_range: "13,000원 ~ 20,000원",
        rating: 4.8,
        lab_review: "문경 모전동의 아담한 오픈 키친 수제 숙성 돈카츠 전문점. 지역 특산물 문경쑥돈을 저온 숙성해 바삭하고 촉촉하게 튀겨낸 로스·히레카츠를 말돈 소금·와사비와 함께 맛보는 지역 대표 일식 맛집입니다.",
        address: "경상북도 문경시 모전동 869 대동타운상가1동 1층 102호",
        lat: 36.58686,
        lng: 128.18404,
        naver_search_url: "https://map.naver.com/p/entry/place/2041758813",
        tags: ["일식","돈카츠","숙성카츠","모전동","문경"]
      },
      {
        id: 117,
        name: "이끼이끼",
        category: "일식",
        signature: "안심 돈까스, 등심 돈까스, 특등심 돈까스, 치즈 돈까스",
        price_range: "8,500원 ~ 12,000원",
        rating: 4.7,
        lab_review: "울산 옥동 골목에 자리한 웨이팅 인기 수제 돈가스 전문점. 육즙 가득한 한정 수량 특등심과 부드러운 안심, 치즈가 듬뿍 들어찬 치즈 돈까스를 바삭하게 즐길 수 있는 지역 숨은 맛집입니다.",
        address: "울산광역시 남구 옥동 255-2",
        lat: 35.5350064,
        lng: 129.2865138,
        naver_search_url: "https://map.naver.com/p/entry/place/31205667",
        tags: ["일식","돈까스","특등심","치즈돈까스","옥동","울산"]
      },
      {
        id: 118,
        name: "스시라스또",
        category: "일식",
        signature: "오늘의초밥, 모듬초밥, 라스또초밥, 사케동, 우나기동",
        price_range: "13,000원 ~ 20,000원",
        rating: 4.7,
        lab_review: "대구 유천동의 가성비 좋은 두툼한 네타 초밥 전문점. 밥 위로 길고 큼직하게 올라간 신선한 활어와 연어초밥, 푸짐한 모듬초밥과 사케동까지 한 끼 든든하게 즐기기 좋은 일식집입니다.",
        address: "대구광역시 달서구 유천동 110 1층 105호",
        lat: 35.8156257,
        lng: 128.5165407,
        naver_search_url: "https://map.naver.com/p/entry/place/1707827132",
        tags: ["일식","초밥","스시","사케동","유천동","대구"]
      },
      {
        id: 119,
        name: "녹양구이 두산동점",
        category: "회식/고기",
        signature: "생고기(뭉티기), 육회, 양지오드레기, 곱창전골",
        price_range: "50,000원 ~ 60,000원",
        rating: 4.8,
        lab_review: "대구 들안길의 오랜 전통을 지닌 한우 생고기(뭉티기) 명가. 당일 도축해 찰지게 붙는 뭉티기와 고소한 양지오드레기, 특제 마늘·고추씨 양념장과 푸짐한 밑반찬이 어우러진 대구 대표 회식 장소입니다.",
        address: "대구광역시 수성구 두산동 174-3",
        lat: 35.8302629,
        lng: 128.617669,
        naver_search_url: "https://map.naver.com/p/entry/place/20601144",
        tags: ["뭉티기","생고기","오드레기","들안길","두산동","대구"]
      },
      {
        id: 120,
        name: "커리킹덤 앞산점",
        category: "양식",
        signature: "버터치킨 커리, 시금치 양고기 커리, 케랄라 치킨 커리, 탄두리 치킨, 갈릭 난",
        price_range: "13,000원 ~ 38,000원",
        rating: 4.7,
        lab_review: "대구 앞산 대명동의 이국적인 분위기가 돋보이는 정통 인도 요리 전문점. 현지 셰프가 빚어낸 부드러운 버터치킨 커리와 진한 시금치 양고기 커리에 쫄깃한 난, 화덕 탄두리 치킨을 곁들이는 데이트 맛집입니다.",
        address: "대구광역시 남구 대명동 493-40 2층",
        lat: 35.83589,
        lng: 128.57987,
        naver_search_url: "https://map.naver.com/p/entry/place/1858629540",
        tags: ["인도음식","커리","탄두리치킨","앞산","대명동","대구"]
      },
      {
        id: 121,
        name: "커리킹덤",
        category: "양식",
        signature: "버터치킨 커리, 시금치 양고기 커리, 치킨 티카, 버터 난, 라씨",
        price_range: "13,000원 ~ 38,000원",
        rating: 4.7,
        lab_review: "대구 달서구 감삼동에서 즐기는 현지 인도 셰프의 정통 커리 전문점. 부드러운 버터치킨 커리와 향신료 풍미 가득한 시금치 양고기 커리, 갓 구운 난과 상큼한 라씨 구성이 든든한 모임·외식 맛집입니다.",
        address: "대구광역시 달서구 감삼동 707 401동 2층 206, 207호",
        lat: 35.84959,
        lng: 128.53834,
        naver_search_url: "https://map.naver.com/p/entry/place/3228435425",
        tags: ["인도음식","커리","난","감삼동","달서구","대구"]
      },
      {
        id: 122,
        name: "왕거미식당",
        category: "회식/고기",
        signature: "생고기(뭉티기), 오드레기, 양지머리, 육회, 대창구이",
        price_range: "35,000원 ~ 50,000원",
        rating: 4.9,
        lab_review: "대구 동인동의 전국구 뭉티기·오드레기 노포 성지! 평일 당일 도축한 쫀득한 한우 생고기와 고소하게 볶아낸 오드레기, 알싸한 특제 양념장의 조화가 일품인 대구 대표 회식·미식 코스입니다.",
        address: "대구광역시 중구 동인동4가 179",
        lat: 35.8685009,
        lng: 128.6067268,
        naver_search_url: "https://map.naver.com/p/entry/place/12795963",
        tags: ["뭉티기","오드레기","노포맛집","동인동","대구"]
      },
      {
        id: 123,
        name: "삼일통닭",
        category: "회식/고기",
        signature: "누룽지통닭(전기구이), 떡볶이, 어묵탕",
        price_range: "20,000원 ~ 25,000원",
        rating: 4.7,
        lab_review: "대구 종로 골목에서 사랑받는 담백한 누룽지 전기구이 통닭 전문점. 기름기 쏙 뺀 바삭한 닭껍질과 아래에 깔린 쫀득·고소한 누룽지, 달콤매콤한 옛날 떡볶이 조합이 매력적인 치맥 명소입니다.",
        address: "대구광역시 중구 종로1가 60-3 삼일통닭",
        lat: 35.86988,
        lng: 128.59146,
        naver_search_url: "https://map.naver.com/p/entry/place/1275756336",
        tags: ["누룽지통닭","전기구이","치맥","종로","대구"]
      },
      {
        id: 124,
        name: "중앙감속기",
        category: "중식",
        signature: "바질새우춘권, 발사믹 꿔바로우, 어향가지와 부라타치즈 튀김, 탄탄 파스타, 봉골레 울면",
        price_range: "16,000원 ~ 25,000원",
        rating: 4.8,
        lab_review: "성수동 옛 감속기 공장의 빈티지한 무드를 살린 최현석 셰프의 차이니즈 이탈리안 퓨전 레스토랑. 바질새우춘권과 발사믹 꿔바로우, 어향가지 부라타치즈 등 감각적인 요리로 데이트·모임에 제격입니다.",
        address: "서울특별시 성동구 성수동2가 301-98 1층 중앙감속기",
        lat: 37.5455751,
        lng: 127.0510924,
        naver_search_url: "https://map.naver.com/p/entry/place/20937806",
        tags: ["중식퓨전","차이니즈이탈리안","꿔바로우","성수동","서울"]
      },
      {
        id: 125,
        name: "능동미나리 신용산점",
        category: "한식",
        signature: "능동미나리곰탕, 능동 육회비빔밥, 미나리 수육전골, 접시 수육, 육전",
        price_range: "15,000원 ~ 29,000원",
        rating: 4.8,
        lab_review: "용리단길을 대표하는 미쉐린 빕구르망 선정 미나리 곰탕·육회비빔밥 명소! 향긋한 미나리를 듬뿍 올린 깊고 맑은 미나리곰탕과 감칠맛 넘치는 육회비빔밥, 푸짐한 수육전골까지 언제 가도 만족스러운 곳입니다.",
        address: "서울특별시 용산구 한강로2가 148-6 1, 2층",
        lat: 37.53013,
        lng: 126.97081,
        naver_search_url: "https://map.naver.com/p/entry/place/1036043935",
        tags: ["한식","미나리곰탕","육회비빔밥","용리단길","신용산","서울"]
      },
      {
        id: 126,
        name: "서령 청담",
        category: "한식",
        signature: "서령순면, 비빔순면, 들기름순면, 항정 제육, 접시만두",
        price_range: "15,000원 ~ 37,000원",
        rating: 4.9,
        lab_review: "청담동에 자리한 평양냉면 강자! 100% 메밀을 자가제분·제면한 구수한 순면과 진한 육향의 육수가 인상적이며, 잡내 없이 부드러운 항정 제육과 접시만두를 곁들이기 좋은 깔끔한 다이닝 공간입니다.",
        address: "서울특별시 강남구 청담동 133-2 1층",
        lat: 37.52061,
        lng: 127.05738,
        naver_search_url: "https://map.naver.com/p/entry/place/2071681252",
        tags: ["한식","평양냉면","순면","항정제육","청담동","서울"]
      },
      {
        id: 127,
        name: "숯불닭구이 호연재",
        category: "회식/고기",
        signature: "숯불닭갈비, 화계살, 마늘 갈비살, 해물 순두부찌개",
        price_range: "13,000원 ~ 29,000원",
        rating: 4.8,
        lab_review: "대전 유성구 봉명동의 감각적인 숯불닭구이 전문점! 계룡산 모양 특제 도자기 그릇에 정갈하게 내어주는 부드러운 화계살과 숯불 향 가득한 닭갈비에 얼큰한 해물 순두부찌개까지 곁들이기 좋은 회식·모임 장소입니다.",
        address: "대전광역시 유성구 봉명동 623-3 1층 104호",
        lat: 36.3582815,
        lng: 127.3467936,
        naver_search_url: "https://map.naver.com/p/entry/place/1577788334",
        tags: ["숯불닭구이","닭갈비","화계살","봉명동","유성","대전"]
      },
      {
        id: 128,
        name: "잇마이타이",
        category: "양식",
        signature: "뿌 팟퐁 카레, 팟타이, 타이 소고기 쌀국수, 팟카파오 무쌉, 카이 룩커이",
        price_range: "9,500원 ~ 27,000원",
        rating: 4.8,
        lab_review: "대전 봉명동에서 현지 풍미를 그대로 느낄 수 있는 태국 음식 전문점! 바삭한 게 튀김에 부드러운 커리가 어우러진 뿌 팟퐁 카레와 불향 살아있는 팟타이, 든든한 팟카파오 무쌉이 매력적인 캐주얼 데이트 맛집입니다.",
        address: "대전광역시 유성구 봉명동 611-1 그랑펠리체 상가 1층 103호",
        lat: 36.3594228,
        lng: 127.3443095,
        naver_search_url: "https://map.naver.com/p/entry/place/37625201",
        tags: ["태국음식","뿌팟퐁카레","팟타이","봉명동","유성","대전"]
      },
      {
        id: 129,
        name: "맛찬들왕소금구이 봉명점",
        category: "회식/고기",
        signature: "숙성 생삼겹살, 숙성 생목살, 숙성 오겹살, 특수부위 모듬, 돌솥밥",
        price_range: "17,000원 ~ 30,000원",
        rating: 4.7,
        lab_review: "대전 봉명동에서 두툼한 숙성 돼지고기로 꾸준히 사랑받는 회식 명소! 직원이 직접 알맞게 구워 육즙이 살아있는 생삼겹살과 생목살을 장아찌·콩나물무침, 구수한 돌솥밥과 함께 즐기기 좋은 곳입니다.",
        address: "대전광역시 유성구 봉명동 612-3",
        lat: 36.3586462,
        lng: 127.3447125,
        naver_search_url: "https://map.naver.com/p/entry/place/205715248",
        tags: ["삼겹살","목살","숙성고기","회식추천","봉명동","대전"]
      },
      {
        id: 130,
        name: "INDY",
        category: "양식",
        signature: "치킨 마크니, 탄두리 치킨, 팔락 파니르, 갈릭 난, 탈리 세트",
        price_range: "13,000원 ~ 25,000원",
        rating: 4.8,
        lab_review: "대전 둔산동 넥서스밸리에 위치한 분위기도 맛도 좋은 정통 인도 레스토랑! 현지 요리사가 화덕에 구워낸 담백한 탄두리 치킨과 부드럽고 진한 치킨 마크니, 쫄깃한 난 조합은 꼭 맛봐야 할 둔산동 외식 코스입니다.",
        address: "대전광역시 서구 둔산동 1369 넥서스밸리B동 102호",
        lat: 36.3546614,
        lng: 127.3797752,
        naver_search_url: "https://map.naver.com/p/entry/place/20596960",
        tags: ["인도음식","치킨마크니","탄두리치킨","커리","둔산동","대전"]
      },
      {
        id: 131,
        name: "굴다리손칼국수",
        category: "한식",
        signature: "손칼국수, 손수제비, 냉칼국수, 콩국수",
        price_range: "6,000원 ~ 8,000원",
        rating: 4.7,
        lab_review: "울산 옥교동 성남동 골목에서 오랜 세월 사랑받아온 가성비 노포 칼국수집! 직접 반죽해 쫄깃한 손칼국수와 손수제비, 자극 없이 개운한 멸치 육수에 석박지와 매콤한 다대기를 곁들이면 든든한 한 끼로 제격입니다.",
        address: "울산광역시 중구 옥교동 84-16",
        lat: 35.55352,
        lng: 129.32262,
        naver_search_url: "https://map.naver.com/p/entry/place/32022972",
        tags: ["한식","손칼국수","수제비","노포","옥교동","울산"]
      },
      {
        id: 132,
        name: "도군샤부",
        category: "한식",
        signature: "형샤부, 동생샤부, 살찐 형샤부, 살찐 동생샤부",
        price_range: "10,900원 ~ 13,000원",
        rating: 4.7,
        lab_review: "대전 둔산동에서 개별 화로로 즐기는 깔끔한 1인 샤브샤브 전문점! 담백하고 맑은 육수의 형샤부와 칼칼한 매력의 동생샤부에 신선한 채소와 소고기, 칼국수까지 알차게 즐길 수 있어 혼밥하기에도 편안한 곳입니다.",
        address: "대전광역시 서구 둔산동 1195 1층 도군샤부",
        lat: 36.3502123,
        lng: 127.3787558,
        naver_search_url: "https://map.naver.com/p/entry/place/1741505764",
        tags: ["한식","샤브샤브","1인샤브","혼밥추천","둔산동","대전"]
      },
      {
        id: 133,
        name: "우츠",
        category: "일식",
        signature: "안심 가츠, 등심 가츠, 특 등심 가츠, 가츠산도",
        price_range: "13,500원 ~ 15,000원",
        rating: 4.9,
        lab_review: "대전 갈마동 갈리단길의 웨이팅 끊이지 않는 저온 조리 돈카츠 전문점! 선홍빛 육색과 촉촉한 육즙이 살아있는 안심·등심 가츠를 말돈소금·유자단무지와 곁들이고, 건더기 듬뿍 든 돈지루까지 즐길 수 있는 맛집입니다.",
        address: "대전광역시 서구 갈마동 876",
        lat: 36.3527208,
        lng: 127.3722359,
        naver_search_url: "https://map.naver.com/p/entry/place/1316400182",
        tags: ["일식","돈카츠","안심가츠","갈리단길","갈마동","대전"]
      },
      {
        id: 134,
        name: "라오송",
        category: "중식",
        signature: "항저우 동파육덮밥, 란저우 우육면, 동파육짜장, 지삼선, 수제새우춘권",
        price_range: "10,000원 ~ 21,000원",
        rating: 4.8,
        lab_review: "대전 갈마동 골목에서 현지식 중화요리를 선보이는 인기 중식당! 야들야들하고 진한 풍미의 항저우 동파육덮밥과 깊고 향긋한 국물의 란저우 우육면, 바삭 촉촉한 지삼선까지 색다른 중식을 맛볼 수 있는 곳입니다.",
        address: "대전광역시 서구 갈마동 848 1층",
        lat: 36.3523753,
        lng: 127.3733733,
        naver_search_url: "https://map.naver.com/p/entry/place/1265938403",
        tags: ["중식","동파육","우육면","갈리단길","갈마동","대전"]
      },
      {
        id: 135,
        name: "할머니딸곱창",
        category: "회식/고기",
        signature: "소곱창 모둠 무한리필, 한우소곱창, 특양구이, 대창, 치즈볶음밥",
        price_range: "20,000원 ~ 30,000원",
        rating: 4.6,
        lab_review: "대전 둔산동 갈마역 인근에서 소곱창·대창·막창·염통을 푸짐하게 즐길 수 있는 곱창 전문점! 고소하게 구워낸 모둠 구이를 무한리필 또는 단품으로 취향껏 맛보고 전골과 볶음밥으로 마무리하기 좋은 회식 장소입니다.",
        address: "대전광역시 서구 둔산동 1075 할머니딸곱창",
        lat: 36.351224,
        lng: 127.3758011,
        naver_search_url: "https://map.naver.com/p/entry/place/1506101324",
        tags: ["곱창","대창","무한리필","회식추천","둔산동","대전"]
      },
      {
        id: 136,
        name: "아자자야채치킨",
        category: "회식/고기",
        signature: "야채후라이드치킨, 반반치킨(후라이드·양념), 실속세트, 모둠 야채튀김",
        price_range: "20,000원 ~ 27,000원",
        rating: 4.8,
        lab_review: "대전 월평동에서 전날 전화 예약 전쟁을 치러야 맛볼 수 있는 100% 포장 전문 로컬 치킨 맛집입니다. 담백하고 바삭한 후라이드 치킨 위에 모둠 야채튀김이 산처럼 얹어져 나와 맥주 안주로 최고입니다.",
        address: "대전광역시 서구 월평동 827 아자자야채치킨",
        lat: 36.3548139,
        lng: 127.3647957,
        naver_search_url: "https://map.naver.com/p/entry/place/36170726",
        tags: ["치킨","야채치킨","야채튀김","포장맛집","월평동","대전"]
      },
      {
        id: 137,
        name: "임프레션 커피컴퍼니",
        category: "카페",
        signature: "카페그랏세, 임프레션 라떼, 플랫화이트, 필터커피, 휘낭시에",
        price_range: "4,500원 ~ 7,500원",
        rating: 4.8,
        lab_review: "대전 탄방동 골목의 차분하고 정숙한 분위기가 매력적인 로스터리 카페입니다. 진한 리스트레토 샷에 부드러운 아이스크림이 올라간 카페그랏세와 직접 로스팅한 필터커피를 온전히 음미하기 좋습니다.",
        address: "대전광역시 서구 탄방동 56-1 1층",
        lat: 36.3436996,
        lng: 127.3909921,
        naver_search_url: "https://map.naver.com/p/entry/place/255405646",
        tags: ["로스터리카페","스페셜티커피","카페그랏세","탄방동","대전"]
      },
      {
        id: 138,
        name: "미진",
        category: "한식",
        signature: "메밀국수(소바), 모듬튀김, 유부초밥, 비빔메밀, 수육",
        price_range: "7,000원 ~ 15,000원",
        rating: 4.7,
        lab_review: "대전 둔산동 시청역 인근의 오랜 전통을 지닌 메밀소바 맛집입니다. 간 무와 파를 듬뿍 넣은 시원하고 감칠맛 나는 육수에 쫄깃한 메밀면을 적셔 바삭한 모듬튀김과 함께 곁들여 먹는 조합이 일품입니다.",
        address: "대전광역시 서구 둔산동 1440",
        lat: 36.3499601,
        lng: 127.3882696,
        naver_search_url: "https://map.naver.com/p/entry/place/12016870",
        tags: ["한식","메밀소바","모듬튀김","유부초밥","둔산동","대전"]
      },
      {
        id: 139,
        name: "미세노센세",
        category: "일식",
        signature: "소프트 카레, 카레우동, 토마토 치즈 베이컨말이, 모짜렐라 치즈돈가스, 감자 고로케",
        price_range: "7,500원 ~ 15,000원",
        rating: 4.7,
        lab_review: "대전 탄방동에서 오랫동안 사랑받아온 부드럽고 진한 일본식 카레 전문점입니다. 취향에 맞춰 매운맛 단계를 고르고 돈가스나 토마토 치즈 베이컨말이 등 다채로운 토핑을 얹어 먹는 재미가 쏠쏠합니다.",
        address: "대전광역시 서구 탄방동 757 웨스턴빌딩 1층 102호",
        lat: 36.3460452,
        lng: 127.3888446,
        naver_search_url: "https://map.naver.com/p/entry/place/13472781",
        tags: ["일식","일본식카레","카레우동","탄방동","대전"]
      },
      {
        id: 140,
        name: "오문창순대국밥",
        category: "한식",
        signature: "순대국밥, 모둠순대, 돼지미니족발, 곱창전골",
        price_range: "7,000원 ~ 17,000원",
        rating: 4.8,
        lab_review: "대전 중리동을 대표하는 백년가게 인증 24시간 노포 순대국밥 맛집입니다. 잡내 없이 진하고 구수한 토렴식 국밥에 알싸한 파무침을 듬뿍 풀고 미니족발이나 모둠순대를 곁들이면 든든한 한 끼가 완성됩니다.",
        address: "대전광역시 대덕구 중리동 203-2",
        lat: 36.359233,
        lng: 127.4265662,
        naver_search_url: "https://map.naver.com/p/entry/place/16052530",
        tags: ["한식","순대국밥","모둠순대","노포맛집","중리동","대전"]
      },
      {
        id: 141,
        name: "농민순대",
        category: "한식",
        signature: "순대국밥, 모둠순대, 막창구이, 내장전골, 미니족발",
        price_range: "6,000원 ~ 13,000원",
        rating: 4.6,
        lab_review: "대전 부사동에서 압도적인 가성비와 푸짐한 인심으로 손꼽히는 로컬 순대·국밥 노포입니다. 사골로 진하게 고아 낸 토렴식 국밥에 들깻가루와 파무침을 곁들이거나 저렴한 막창구이로 가볍게 한잔하기 좋습니다.",
        address: "대전광역시 중구 부사동 89-8",
        lat: 36.3191133,
        lng: 127.4318557,
        naver_search_url: "https://map.naver.com/p/entry/place/16074209",
        tags: ["한식","순대국밥","막창구이","가성비맛집","부사동","대전"]
      },
      {
        id: 142,
        name: "옹심이메밀칼국수",
        category: "한식",
        signature: "옹심이메밀칼국수, 옹심이만, 메밀칼국수, 메밀전병",
        price_range: "6,000원 ~ 11,500원",
        rating: 4.8,
        lab_review: "대전 대사동 보문산 인근에서 현지인들이 줄 서서 찾는 진정한 감자옹심이 맛집입니다. 식전 보리밥으로 입맛을 돋운 뒤 들깨가 어우러진 구수하고 걸쭉한 국물 속 쫀득한 옹심이와 부드러운 메밀면을 즐기면 일품입니다.",
        address: "대전광역시 중구 대사동 121-2 1층",
        lat: 36.3159988,
        lng: 127.4254606,
        naver_search_url: "https://map.naver.com/p/entry/place/31486047",
        tags: ["한식","감자옹심이","메밀칼국수","보문산맛집","대사동","대전"]
      },
      {
        id: 143,
        name: "세호불백",
        category: "한식",
        signature: "세호불백(불고기·김치찌개), 어린이불백, 셀프 볶음밥",
        price_range: "10,000원 ~ 12,000원",
        rating: 4.7,
        lab_review: "대전 선화동에서 직장인과 학생들에게 사랑받는 가성비 좋은 한식 백반 맛집입니다. 달달한 숙성 목살 불고기와 칼칼한 생고기 김치찌개가 세트로 나와 푸짐하며, 남은 양념에 김가루를 넣어 비벼 먹는 셀프 볶음밥이 별미입니다.",
        address: "대전광역시 중구 선화동 288-4 1층",
        lat: 36.3279234,
        lng: 127.4190851,
        naver_search_url: "https://map.naver.com/p/entry/place/1833696468",
        tags: ["한식","불고기백반","김치찌개","가성비","선화동","대전"]
      },
      {
        id: 144,
        name: "매쉬잇 대전점",
        category: "양식",
        signature: "쉬림프 머쉬룸 오일 파스타, 트러플 화이트 라구 파스타, 스테이크 로제 리조또, 마르게리따 피자",
        price_range: "9,000원 ~ 16,000원",
        rating: 4.7,
        lab_review: "대전 대흥동 골목에 자리한 깔끔한 화이트·우드톤의 캐주얼 이탈리안 다이닝입니다. 식전 토스트부터 감칠맛 나는 오일 파스타와 스테이크 로제 리조또까지 양이 넉넉하고 가성비가 좋아 데이트나 소모임 장소로 제격입니다.",
        address: "대전광역시 중구 대흥동 6-3 1층 101호",
        lat: 36.3266629,
        lng: 127.4295156,
        naver_search_url: "https://map.naver.com/p/entry/place/1583128915",
        tags: ["양식","파스타","리조또","데이트맛집","대흥동","대전"]
      },
      {
        id: 145,
        name: "복수분식",
        category: "분식",
        signature: "얼큰이칼국수, 치즈 얼큰이칼국수, 두부두루치기, 한돈 수육, 주먹밥",
        price_range: "8,000원 ~ 25,000원",
        rating: 4.7,
        lab_review: "대전 대흥동을 대표하는 40년 전통의 노포로 화끈한 매운맛이 매력적인 향토 맛집입니다. 쑥갓과 부추가 올라간 걸쭉하고 칼칼한 얼큰이칼국수와 매콤달콤한 두부두루치기에 주먹밥이나 치즈를 곁들이면 중독성이 대단합니다.",
        address: "대전광역시 중구 대흥동 467-4",
        lat: 36.3250643,
        lng: 127.4228461,
        naver_search_url: "https://map.naver.com/p/entry/place/1144624069",
        tags: ["분식","얼큰이칼국수","두부두루치기","노포맛집","대흥동","대전"]
      },
      {
        id: 146,
        name: "아도니스",
        category: "양식",
        signature: "클래식 칵테일, 싱글몰트 위스키, 치즈 크래커",
        price_range: "6,000원 ~ 15,000원",
        rating: 4.7,
        lab_review: "대전 대흥동에서 1997년부터 자리를 지켜온 클래식 바. 합리적인 가격에 즐기는 정통 칵테일과 싱글몰트 위스키 잔술, 차분하고 고즈넉한 분위기 덕분에 혼술이나 조용한 대화 장소로 좋습니다.",
        address: "대전광역시 중구 대흥동 213-1 3층",
        lat: 36.32701,
        lng: 127.42466,
        naver_search_url: "https://map.naver.com/p/entry/place/19927933",
        tags: ["클래식바","칵테일","위스키","혼술","대흥동","대전"]
      },
      {
        id: 147,
        name: "쪽방집",
        category: "회식/고기",
        signature: "쪽방치킨, 쪽방파닭, 닭목살철판구이, 김치삼겹살구이, 촌돼지김치찌개",
        price_range: "18,000원 ~ 34,000원",
        rating: 4.7,
        lab_review: "대전 대흥동의 정겨운 노포 감성 야장 술집. 바삭하게 튀겨낸 옛날식 쪽방치킨과 닭목살철판구이, 셀프로 부쳐 먹는 계란후라이까지 정겨운 분위기 속에서 회식과 뒤풀이를 즐기기 좋은 곳입니다.",
        address: "대전광역시 중구 대흥동 247-3",
        lat: 36.3264171,
        lng: 127.4248443,
        naver_search_url: "https://map.naver.com/p/entry/place/1766741279",
        tags: ["노포술집","치킨","야장","회식추천","대흥동","대전"]
      },
      {
        id: 148,
        name: "동은성",
        category: "중식",
        signature: "냄비짬뽕, 탕수육, 냄비우동, 뽕사리",
        price_range: "17,000원 ~ 29,000원",
        rating: 4.8,
        lab_review: "대전 은행동의 웨이팅 필수 냄비짬뽕·탕수육 성지! 낙지와 조개가 가득한 냄비짬뽕에 두툼하고 달콤한 탕수육은 필수이며, 성인 3인은 짬뽕 작은 사이즈와 탕수육 소에 사리 1개 추가 조합을 추천합니다.",
        address: "대전광역시 중구 은행동 23-2",
        lat: 36.331068,
        lng: 127.423161,
        naver_search_url: "https://map.naver.com/p/entry/place/16043947",
        tags: ["중식","냄비짬뽕","탕수육","은행동","대전"]
      },
      {
        id: 149,
        name: "오씨칼국수",
        category: "한식",
        signature: "손칼국수, 물총(조개탕), 해물파전",
        price_range: "9,000원 ~ 15,000원",
        rating: 4.8,
        lab_review: "대전 삼성동의 시원한 동죽조개 국물로 이름난 칼국수 명가. 칼칼한 물총을 먼저 주문해 조개살을 발라 먹다가 칼국수 면을 추가하고, 중독성 있게 매콤한 겉절이 김치를 곁들이면 완벽한 한 끼가 됩니다.",
        address: "대전광역시 동구 삼성동 304-36",
        lat: 36.3420252,
        lng: 127.425143,
        naver_search_url: "https://map.naver.com/p/entry/place/16039802",
        tags: ["한식","물총칼국수","조개탕","삼성동","대전"]
      },
      {
        id: 150,
        name: "료미",
        category: "일식",
        signature: "고마소바, 후토마키, 스테이크 덮밥, 삿포로식 스프카레",
        price_range: "12,000원 ~ 31,000원",
        rating: 4.7,
        lab_review: "경주 황리단길의 감각적인 퓨전 일식 전문점. 들기름과 깻잎 페스토 풍미가 진한 고마소바, 한입 가득 차는 후토마키, 부드러운 스테이크 덮밥이 인기라 경주 데이트·여행 코스로 손꼽힙니다.",
        address: "경상북도 경주시 황남동 308-5 료미",
        lat: 35.835637,
        lng: 129.2097548,
        naver_search_url: "https://map.naver.com/p/entry/place/1614701657",
        tags: ["일식","고마소바","후토마키","황리단길","경주"]
      },
      {
        id: 151,
        name: "기와집해물칼국수",
        category: "한식",
        signature: "부추면 해물칼국수, 부추면 들깨칼국수, 해물파전, 콩국수",
        price_range: "9,000원 ~ 13,000원",
        rating: 4.7,
        lab_review: "경주 양남 바닷가 드라이브 길에 들르기 좋은 고즈넉한 한옥 칼국수집. 부추를 갈아 넣어 쫄깃한 초록빛 면발의 해물칼국수와 고소한 들깨칼국수, 바삭한 해물파전이 편안한 집밥 감성을 전합니다.",
        address: "경상북도 경주시 양남면 하서리 431",
        lat: 35.68008,
        lng: 129.46361,
        naver_search_url: "https://map.naver.com/p/entry/place/20511234",
        tags: ["한식","해물칼국수","들깨칼국수","양남면","경주"]
      },
      {
        id: 152,
        name: "진가네대구갈비 본점",
        category: "회식/고기",
        signature: "돼지갈비찜, 간장돼지갈비찜, 소갈비찜, 갈비탕",
        price_range: "13,000원 ~ 24,000원",
        rating: 4.8,
        lab_review: "경주 황오동에서 오랜 전통을 이어온 매운 마늘 돼지갈비찜 노포. 부드러운 고기에 칼칼하고 알싸한 마늘 양념이 깊게 배어 밥도둑이 따로 없으며, 남은 양념에 비벼 먹는 마무리 볶음밥이 일품입니다.",
        address: "경상북도 경주시 황오동 329-3",
        lat: 35.8414629,
        lng: 129.215177,
        naver_search_url: "https://map.naver.com/p/entry/place/11593783",
        tags: ["돼지갈비찜","갈비찜","노포맛집","황오동","경주"]
      },
      {
        id: 153,
        name: "메콩타이 신세계백화점천안아산점",
        category: "양식",
        signature: "소고기 쌀국수, 차돌 직화 쌀국수, 분짜, 파인애플 볶음밥",
        price_range: "11,500원 ~ 16,000원",
        rating: 4.6,
        lab_review: "천안 신세계백화점 5층 식당가에 자리한 베트남·태국 요리 전문점. 진한 육수의 소고기 쌀국수부터 새콤달콤한 분짜, 고소한 파인애플 볶음밥까지 메뉴가 다양해 쇼핑 중 든든하게 즐기기 좋습니다.",
        address: "충청남도 천안시 동남구 만남로 43 신세계백화점 천안아산점 A관 5층",
        lat: 36.8197238,
        lng: 127.156664,
        naver_search_url: "https://map.naver.com/p/entry/place/31051492",
        tags: ["아시안푸드","쌀국수","분짜","신부동","천안"]
      },
      {
        id: 154,
        name: "언양기와집불고기",
        category: "회식/고기",
        signature: "언양불고기, 육회, 한우 등심, 물막국수",
        price_range: "22,000원 ~ 35,000원",
        rating: 4.8,
        lab_review: "울산 언양의 100년 고택 기와집에서 즐기는 정통 한우 불고기 명가. 곱게 다진 한우 암소를 숯불 석쇠에 구워내 은은한 불향과 촉촉한 육즙이 살아 있으며, 깔끔한 막국수와 곁들이기 좋습니다.",
        address: "울산광역시 울주군 언양읍 서부리 13",
        lat: 35.56535,
        lng: 129.12232,
        naver_search_url: "https://map.naver.com/p/entry/place/11717646",
        tags: ["언양불고기","한우","고택맛집","언양","울산"]
      },
      {
        id: 155,
        name: "나가하마만게츠",
        category: "일식",
        signature: "나가하마 라멘, 수제 야끼교자, 나가하마라멘 교자 세트",
        price_range: "8,000원 ~ 18,000원",
        rating: 4.9,
        lab_review: "부산 해운대 해리단길의 미쉐린 빕구르망 선정 정통 돈코츠 라멘집. 36시간 우려낸 깊고 깔끔한 국물의 나가하마 라멘과 육즙 가득한 5분 수제 야끼교자 조합이 일품인 라멘 마니아 성지입니다.",
        address: "부산광역시 해운대구 우동 397-22 대영빌딩1층",
        lat: 35.1665856,
        lng: 129.1575255,
        naver_search_url: "https://map.naver.com/p/entry/place/1804782359",
        tags: ["일식","돈코츠라멘","야끼교자","해리단길","해운대","부산"]
      },
      {
        id: 156,
        name: "무스비",
        category: "일식",
        signature: "사바소바, 니싱소바, 덴뿌라소바, 소보로 나스소바, 소바마키",
        price_range: "11,000원 ~ 19,500원",
        rating: 4.8,
        lab_review: "부산 해리단길 골목의 자가제면 메밀소바 전문점! 노릇하게 구운 고등어가 올라간 사바소바와 짭조름한 니싱소바, 풍성한 소바마키까지 조용한 혼밥과 데이트 모두 잘 어울리는 곳입니다.",
        address: "부산광역시 해운대구 우동 496-12 1층 무스비소바",
        lat: 35.1634406,
        lng: 129.1561818,
        naver_search_url: "https://map.naver.com/p/entry/place/1011323641",
        tags: ["일식","메밀소바","사바소바","해리단길","해운대","부산"]
      },
      {
        id: 157,
        name: "빨간떡볶이",
        category: "분식",
        signature: "떡볶이, 순대, 어묵",
        price_range: "1,000원 ~ 5,000원",
        rating: 4.7,
        lab_review: "해운대 우일종합시장에서 오랜 세월 사랑받아온 부산 대표 쌀떡볶이 노포! 중탕 방식으로 조리해 쫀득한 가래떡 속까지 달달한 감칠맛이 배어들어, 진한 어묵 국물과 포장해 즐기기 좋은 분식 성지입니다.",
        address: "부산광역시 해운대구 우동1로20번길 74 우일종합시장 1층 빨간떡볶이(2호,3호)",
        lat: 35.1655425,
        lng: 129.1605103,
        naver_search_url: "https://map.naver.com/p/entry/place/1128508039",
        tags: ["분식","쌀떡볶이","우일종합시장","노포맛집","해운대","부산"]
      },
      {
        id: 158,
        name: "초필살돼지구이 광안직영점",
        category: "회식/고기",
        signature: "필살 껍데기, 진짜 뒷고기, 소금 오겹살, 뚱돼지 갈비, 애호박찌개",
        price_range: "9,500원 ~ 12,000원",
        rating: 4.8,
        lab_review: "부산 광안리의 웨이팅 필수 돼지고기·껍데기 맛집! 벌집 칼집을 넣어 겉바속촉하게 구워내는 두툼한 필살 껍데기와 쫄깃한 뒷고기, 구수한 애호박찌개 조합이 모임과 회식에 제격입니다.",
        address: "부산광역시 수영구 광안동 198-5 1층 초필살돼지구이 광안직영점",
        lat: 35.1512657,
        lng: 129.1158782,
        naver_search_url: "https://map.naver.com/p/entry/place/1237516724",
        tags: ["고기구이","돼지껍데기","뒷고기","광안리","회식추천","부산"]
      },
      {
        id: 159,
        name: "맛찬들왕소금구이 해운대점",
        category: "회식/고기",
        signature: "숙성 생삼겹살, 숙성 생목살, 특수부위 모듬, 재래식 된장찌개, 돌솥밥",
        price_range: "14,000원 ~ 20,000원",
        rating: 4.7,
        lab_review: "해운대 우동에 자리한 14일 숙성 돼지고기 구이 전문점! 전문 서버가 두툼한 생삼겹살과 생목살을 육즙 가득하게 직접 구워주며, 구수한 재래식 된장찌개와 갓 지은 돌솥밥 조합으로 회식과 가족 외식에 추천합니다.",
        address: "부산광역시 해운대구 우동 544-19 맛찬들왕소금구이 해운대점",
        lat: 35.16108,
        lng: 129.15923,
        naver_search_url: "https://map.naver.com/p/entry/place/37704363",
        tags: ["숙성삼겹살","생목살","그릴링서비스","해운대","회식추천","부산"]
      },
      {
        id: 160,
        name: "해목 해운대점",
        category: "일식",
        signature: "히츠마부시, 특 히츠마부시, 카이센동, 특 카이센동",
        price_range: "36,000원 ~ 58,000원",
        rating: 4.8,
        lab_review: "해운대 구남로 인근의 나고야식 히츠마부시·카이센동 명소! 바삭하고 촉촉하게 구운 민물장어 덮밥과 신선한 해산물이 듬뿍 올라간 카이센동으로 특별한 날 식사나 부산 여행 코스로 손꼽힙니다.",
        address: "부산광역시 해운대구 우동 542-30",
        lat: 35.1617882,
        lng: 129.1596414,
        naver_search_url: "https://map.naver.com/p/entry/place/193024519",
        tags: ["일식","히츠마부시","카이센동","장어덮밥","해운대","부산"]
      },
      {
        id: 161,
        name: "주문진 막국수",
        category: "한식",
        signature: "물막국수, 비빔막국수, 수육, 칼국수",
        price_range: "10,000원 ~ 33,000원",
        rating: 4.7,
        lab_review: "부산 사직야구장 인근 30년 전통의 노포 막국수 전문점! 한우 사골 베이스의 슴슴하고 깊은 육수가 돋보이는 물막국수에 길쭉하게 썬 야들야들한 수육과 가자미 식해를 곁들이는 맛이 일품입니다.",
        address: "부산광역시 동래구 사직동 92-1",
        lat: 35.19598,
        lng: 129.05958,
        naver_search_url: "https://map.naver.com/p/entry/place/11831717",
        tags: ["한식","막국수","수육","사직동","노포맛집","부산"]
      },
      {
        id: 162,
        name: "미슐당 울산점",
        category: "일식",
        signature: "규카츠 정식, 채끝살 구이 정식, 찹 스테이크 정식, 마제소바, 일본식 카레정식",
        price_range: "11,000원 ~ 24,000원",
        rating: 4.7,
        lab_review: "울산 달동의 차분하고 정갈한 일식 규카츠 전문점! 미니 개인 화로에 겉바속촉 규카츠와 채끝살 구이를 취향껏 구워 먹는 재미가 있으며, 깔끔한 1인 정식 차림 덕분에 데이트와 혼밥 모두 좋습니다.",
        address: "울산광역시 남구 달동 1407-2 1층 미슐당 울산점",
        lat: 35.53365,
        lng: 129.31757,
        naver_search_url: "https://map.naver.com/p/entry/place/1272326526",
        tags: ["일식","규카츠","마제소바","달동","데이트코스","울산"]
      },
      {
        id: 163,
        name: "행루즈수제버거 본점",
        category: "양식",
        signature: "행-버거, 치즈버거, 베이컨버거, 내슈빌 비프치킨 버거, 멕시칸 프라이즈",
        price_range: "7,000원 ~ 15,000원",
        rating: 4.8,
        lab_review: "울산 삼산동 골목에 자리한 미국 본토 스타일 수제버거 본점! 육즙 가득한 100% 소고기 패티와 알싸한 할라피뇨가 어우러진 행-버거에 치즈·멕시칸 프라이즈를 곁들이기 좋은 캐주얼 맛집입니다.",
        address: "울산광역시 남구 삼산동 1499-3 1층",
        lat: 35.54679,
        lng: 129.32501,
        naver_search_url: "https://map.naver.com/p/entry/place/1315168969",
        tags: ["양식","수제버거","행버거","삼산동","캐주얼다이닝","울산"]
      },
      {
        id: 164,
        name: "아비아채 하사정1920",
        category: "카페",
        signature: "모내기 새참 세트, 뚝배기 김치파스타, 에그 베네딕트, 크림라떼, 절편구이",
        price_range: "5,500원 ~ 18,000원",
        rating: 4.7,
        lab_review: "울산 북구 어물동의 100년 고택을 개조한 고즈넉한 한옥 브런치 카페! 정갈한 모내기 새참 세트와 매콤한 뚝배기 김치파스타, 시그니처 크림라떼까지 한옥 정취 속에서 가족 나들이와 데이트를 즐기기 좋습니다.",
        address: "울산광역시 북구 어물동 152 아비아채하사정1920",
        lat: 35.57797,
        lng: 129.4498,
        naver_search_url: "https://map.naver.com/p/entry/place/1198658154",
        tags: ["한옥카페","브런치카페","어물동","주전","데이트코스","울산"]
      },
      {
        id: 165,
        name: "윤우나기",
        category: "일식",
        signature: "히츠마부시, 우나쥬",
        price_range: "38,000원 ~ 41,000원",
        rating: 4.9,
        lab_review: "울산 신정동 울산대공원 동문 맞은편의 정통 민물장어덮밥 전문점! 숯불 향이 배어 고소한 나고야식 히츠마부시와 찌고 굽기를 반복해 입안에서 살살 녹는 동경식 우나쥬가 특별한 날 보양식으로 제격입니다.",
        address: "울산광역시 남구 신정동 1106-7 1층",
        lat: 35.53049,
        lng: 129.30647,
        naver_search_url: "https://map.naver.com/p/entry/place/1142935722",
        tags: ["일식","히츠마부시","우나쥬","장어덮밥","신정동","울산"]
      },
      {
        id: 166,
        name: "댓잎장어",
        category: "일식",
        signature: "민물장어덮밥(히츠마부시), 특 민물장어덮밥, 민물장어 소금구이, 민물장어 더덕 고추장 불고기",
        price_range: "24,000원 ~ 35,000원",
        rating: 4.8,
        lab_review: "울산 구영리에 자리한 국내산 토종 민물장어 요리 전문점. 비리지 않고 부드럽게 구워낸 나고야식 히츠마부시와 정갈한 일식 정식 상차림 덕분에 부모님을 모시고 가기 좋은 보양식 맛집입니다.",
        address: "울산광역시 울주군 범서읍 구영리 394-10 댓잎장어",
        lat: 35.56702,
        lng: 129.24553,
        naver_search_url: "https://map.naver.com/p/entry/place/1351111820",
        tags: ["장어덮밥","히츠마부시","장어구이","구영리","울산","울주군"]
      },
      {
        id: 167,
        name: "부조화숲",
        category: "양식",
        signature: "뇨끼, 풍기 크림 파스타, 전복 리조또, 안심 스테이크",
        price_range: "19,000원 ~ 63,000원",
        rating: 4.7,
        lab_review: "울산 신정동 도심 속에서 숲속 통창 뷰를 감상하며 식사할 수 있는 감성 이탈리안 레스토랑. 쫀득하고 진한 풍미의 뇨끼와 부드러운 안심 스테이크가 인기 있어 데이트나 기념일 장소로 제격입니다.",
        address: "울산광역시 남구 신정동 966-4 1F, 2F, 3F",
        lat: 35.51831,
        lng: 129.3085,
        naver_search_url: "https://map.naver.com/p/entry/place/1446267251",
        tags: ["양식","파스타","뇨끼","스테이크","신정동","울산"]
      },
      {
        id: 168,
        name: "자코비버거 본점",
        category: "양식",
        signature: "내장파괴버거, 치즈버거, 칠리 프라이, 어니언링",
        price_range: "12,900원 ~ 32,900원",
        rating: 4.7,
        lab_review: "용산 해방촌 초입의 빈티지한 미국식 펍 분위기를 담은 수제버거 성지. 두툼한 소고기 패티와 베이컨, 해시브라운 등을 높게 쌓아 올린 압도적 비주얼의 내장파괴버거와 커스텀 버거가 일품입니다.",
        address: "서울특별시 용산구 용산동2가 45-6 1층 자코비버거",
        lat: 37.5417984,
        lng: 126.9874031,
        naver_search_url: "https://map.naver.com/p/entry/place/13000071",
        tags: ["수제버거","내장파괴버거","해방촌","용산","서울"]
      },
      {
        id: 169,
        name: "올리버바이쇼텐",
        category: "일식",
        signature: "사시미 플레이터, 고등어 봉초밥, 트러플 광어 세비체, 아와비 파스타, 안심 가츠 샌드",
        price_range: "18,000원 ~ 48,000원",
        rating: 4.8,
        lab_review: "압구정로데오 인근의 아늑하고 무드 있는 조명이 매력적인 캐주얼 이자카야 다이닝. 비린 맛 없이 고소한 고등어 봉초밥과 진한 전복 내장 소스의 아와비 파스타가 훌륭해 소개팅·데이트 코스로 인기입니다.",
        address: "서울특별시 강남구 신사동 657-11 2층",
        lat: 37.5261699,
        lng: 127.0377307,
        naver_search_url: "https://map.naver.com/p/entry/place/1730142162",
        tags: ["이자카야","고등어봉초밥","압구정로데오","신사동","강남","서울"]
      },
      {
        id: 170,
        name: "진미평양냉면",
        category: "한식",
        signature: "평양냉면, 비빔냉면, 제육, 접시만두, 어복쟁반",
        price_range: "15,000원 ~ 60,000원",
        rating: 4.8,
        lab_review: "논현동을 대표하는 강남의 명실상부한 평양냉면 성지. 은은한 육향과 균형 잡힌 염도의 맑은 육수에 쫄깃한 메밀면, 촉촉하게 삶아낸 제육과 담백한 접시만두 조합이 입문자부터 마니아까지 사로잡습니다.",
        address: "서울특별시 강남구 논현동 115-10",
        lat: 37.5161247,
        lng: 127.0360501,
        naver_search_url: "https://map.naver.com/p/entry/place/37912785",
        tags: ["평양냉면","제육","이북음식","논현동","강남","서울"]
      },
      {
        id: 171,
        name: "미미면가 가로수길점",
        category: "일식",
        signature: "고등어구이 온소바, 단새우와 성게알 소바, 붕장어 온소바, 새우튀김 냉소바",
        price_range: "13,000원 ~ 23,000원",
        rating: 4.8,
        lab_review: "신사동 가로수길의 바 테이블 위주 아담한 소바 전문점. 가쓰오부시와 다시마로 우려낸 깊은 국물에 겉바속촉 튀김, 통통한 고등어구이, 신선한 단새우·성게알 토핑을 얹은 온·냉소바가 일품입니다.",
        address: "서울특별시 강남구 신사동 521-16",
        lat: 37.5200428,
        lng: 127.0211102,
        naver_search_url: "https://map.naver.com/p/entry/place/21693586",
        tags: ["소바","온소바","냉소바","가로수길","신사동","서울"]
      },
      {
        id: 172,
        name: "대성정육식당",
        category: "회식/고기",
        signature: "삶아먹어도 돼지(수육), 한우 차돌박이, 생삼겹살, 김치찌개",
        price_range: "52,000원 ~ 98,000원",
        rating: 4.7,
        lab_review: "용산 보광동 골목의 진한 노포 감성이 살아있는 정육식당. 한 근 단위로 내어주는 맹물 수육 '삶아먹어도 돼지'의 야들야들한 식감과 묵은지, 고소한 차돌박이, 구수한 찌개 조합이 일품입니다.",
        address: "서울특별시 용산구 보광동 63-2",
        lat: 37.5265295,
        lng: 127.0020499,
        naver_search_url: "https://map.naver.com/p/entry/place/31107793",
        tags: ["정육식당","수육","차돌박이","노포","보광동","용산"]
      },
      {
        id: 173,
        name: "오베뉴한남",
        category: "카페",
        signature: "런던 포그, 아메리카노, 파블로바 케이크, 레몬 파운드 케이크",
        price_range: "6,000원 ~ 10,000원",
        rating: 4.6,
        lab_review: "한남동에서 갤러리처럼 세련된 공간과 넓은 테라스를 즐길 수 있는 펫프렌들리 카페 겸 라운지. 얼그레이와 크림이 어우러진 런던 포그와 바삭 달콤한 파블로바를 늦은 밤까지 여유롭게 즐길 수 있습니다.",
        address: "서울특별시 용산구 한남동 32-23 1층",
        lat: 37.5352165,
        lng: 127.0102604,
        naver_search_url: "https://map.naver.com/p/entry/place/1127705304",
        tags: ["카페","디저트","테라스카페","한남동","용산","서울"]
      },
      {
        id: 174,
        name: "오스테리아 오르조",
        category: "양식",
        signature: "화이트 라구 파스타, 한우 카르파치오, 우니 스파게티, 쉬림프 라비올리",
        price_range: "29,000원 ~ 50,000원",
        rating: 4.9,
        lab_review: "한남동에서 생면 파스타로 손꼽히는 오픈 키친 이탈리안 레스토랑. 직접 뽑은 타자린에 마스카포네와 트러플 풍미를 입힌 꾸덕한 화이트 라구 파스타와 부드러운 한우 카르파치오가 압권입니다.",
        address: "서울특별시 용산구 한남동 31-13",
        lat: 37.5349161,
        lng: 127.0095281,
        naver_search_url: "https://map.naver.com/p/entry/place/1229610281",
        tags: ["이탈리안","생면파스타","화이트라구","한남동","용산","서울"]
      },
      {
        id: 175,
        name: "Truffle di Alba",
        category: "양식",
        signature: "트러플 타야린, 풍기 크림 타야린, 포르케타, 프라임 안심 스테이크, 시그니쳐 트러플 코스",
        price_range: "27,000원 ~ 129,000원",
        rating: 4.7,
        lab_review: "한남동 독서당로의 모던한 블랙 앤 화이트 인테리어가 돋보이는 트러플 전문 이탈리안 다이닝 바. 테이블 앞에서 생 트러플을 아낌없이 갈아 올리는 트러플 타야린과 와인 페어링이 기념일에 제격입니다.",
        address: "서울특별시 용산구 독서당로 71 1층",
        lat: 37.5339931,
        lng: 127.0084134,
        naver_search_url: "https://map.naver.com/p/entry/place/1483996768",
        tags: ["이탈리안","트러플","파스타","다이닝바","한남동","용산"]
      },
      {
        id: 176,
        name: "아우프글렛 한남",
        category: "카페",
        signature: "크로플, 아이스크림 라떼, 아메리카노, 아인슈페너",
        price_range: "5,000원 ~ 12,000원",
        rating: 4.8,
        lab_review: "한강진역 인근 한남동 골목에 자리한 무채색 감성의 원조 크로플 카페. 겉바속쫄하게 구운 크로플 위에 진한 바닐라 아이스크림과 시나몬을 얹은 디저트와 아이스크림 라떼가 일품인 힙한 데이트·디저트 코스입니다.",
        address: "서울특별시 용산구 한남동 683-24 1층",
        lat: 37.536929,
        lng: 127.001461,
        naver_search_url: "https://map.naver.com/p/entry/place/1416109994",
        tags: ["카페","크로플","디저트","한남동","한강진","서울"]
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
