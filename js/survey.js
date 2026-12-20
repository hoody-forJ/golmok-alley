// 성수 가게에 직접 물어본 답. 가게 이름 없이 수만 적고, 가게의 말은 옮기지 않는다.
// 다른 구의 가게 답은 여기에 넣지 않는다. 성수 가게에 물은 것만 센다.
// 상인회·자치구용 보고서(js/buyer.js)에만 나온다. 첫 화면과 가게의 보고서에는 넣지 않는다.
// 수가 서로 맞지 않거나 날짜가 없으면 아무것도 보이지 않는다.
(function (A) {
  const data = {
    from: '2026-12-17', // 물어본 첫날
    to: '2026-12-18',   // 물어본 마지막 날
    phone: 30,          // 전화로 물은 가게
    message: 8,         // 메시지로 물은 가게
    asked: 38,          // 모두
    answered: 3,        // 답한 가게
    join: 0,            // 지금 참여하겠다
    look: 1,            // 조건을 더 봐야 한다
    hard: 2             // 어렵다, 안 한다
  };

  const count = (x) => Number.isSafeInteger(x) && x >= 0;
  const iso = (x) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
  // 맞으면 그대로, 하나라도 어긋나면 null
  function facts(d) {
    const s = d || data;
    if (!s || !iso(s.from) || !iso(s.to) || s.from > s.to) return null;
    if (!['phone', 'message', 'asked', 'answered', 'join', 'look', 'hard'].every((k) => count(s[k]))) return null;
    if (s.phone + s.message !== s.asked || s.answered > s.asked || s.join + s.look + s.hard !== s.answered) return null;
    return s;
  }
  // 답의 세 줄: 지금 참여하겠다, 조건을 더 봐야 한다, 어렵다. 맞지 않으면 빈 목록
  const rows = (d) => {
    const s = facts(d);
    return s && A.copy && A.copy.survey ? A.copy.survey.rows(s) : [];
  };
  // 화면에 적을 문장. 맞지 않으면 빈 목록
  const lines = (d) => {
    const s = facts(d);
    return s && A.copy && A.copy.survey ? A.copy.survey.lines(s) : [];
  };
  A.survey = { data, facts, lines, rows };
  if (typeof module !== 'undefined') module.exports = A.survey;
})(globalThis.Alley = globalThis.Alley || {});
