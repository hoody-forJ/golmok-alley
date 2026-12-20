// 왜 성수부터인가: 같은 다섯 밤에 기록한 여덟 곳의 밤(21~24시)을 저녁(17~21시)과 견준 값. 저녁을 100으로 본다.
// pop은 사람, pay는 문을 연 식음료 가게의 결제(신한카드 국내, 공개된 건수)다. 결제가 남는 비율이 낮은 곳부터 적는다.
// 성수카페거리 줄은 js/nights.js의 다섯 밤 평균과 같아야 한다 (tests/buyer.test.js가 본다).
(function (A) {
  A.towns = {
    period: '2026년 12월 5·6·7·8·15일 직접 기록',
    source: '서울시 실시간 도시데이터 OA-21285',
    // 시범을 제안하는 곳과, 같은 잣대로 본 다음 후보
    pilot: '성수카페거리',
    next: '연남동',
    rows: [
      { place: '성수카페거리', pop: 55.8, pay: 24.0 },
      { place: '연남동', pop: 80.8, pay: 28.1 },
      { place: '혜화역', pop: 68.1, pay: 32.0 },
      { place: '신촌·이대역', pop: 79.8, pay: 37.0 },
      { place: '가로수길', pop: 66.1, pay: 43.8 },
      { place: '홍대 관광특구', pop: 69.8, pay: 49.3 },
      { place: '수유역', pop: 86.7, pay: 53.7 },
      { place: '건대입구역', pop: 86.8, pay: 55.4 }
    ]
  };
  if (typeof module !== 'undefined') module.exports = A.towns;
})(globalThis.Alley = globalThis.Alley || {});
