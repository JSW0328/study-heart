/* ==========================================================================
 * 스터디 하트 — 한국어 글 감정 분석 (lexicon.js)
 *  11주차 수업 방식 응용: 감정 사전(Lexicon) + 부정어 처리 + 강조어 처리
 *   - "안 좋다"의 '안'처럼 앞뒤 부정어가 감정을 뒤집음 (교수님 강조)
 *   - "완전"은 뒤 단어의 감정을 더 세게 만듦 (긍정이면 더 긍정, 부정이면 더 부정)
 *   - 시험 기간 말투(망했다, 멘붕, 현타)와 이모티콘(ㅋㅋ, ㅠㅠ)도 사전에 포함
 *  모든 계산은 브라우저 안에서 하고, 결과(V, A)는 불일치 판단에 쓴다.
 * ========================================================================== */
(function (root) {
  'use strict';
  const SH = (root.SH = root.SH || {});

  /* 감정별 [어간, valence(−1~+1), arousal(−1~+1)] — 분석할 때는 긴 어간부터 먼저 찾는다 */
  const LEXICON_GROUPS = {
    joy: [
    ['행복', 0.8, 0.3], ['기쁘', 0.8, 0.5], ['기뻐', 0.8, 0.5], ['기뻤', 0.8, 0.5], ['신나', 0.7, 0.6], ['신난', 0.7, 0.6], ['신났', 0.7, 0.6],
    ['설레', 0.7, 0.5], ['설렌', 0.7, 0.5], ['설렜', 0.7, 0.5], ['재밌', 0.6, 0.4], ['재미있', 0.6, 0.4], ['즐겁', 0.7, 0.4], ['즐거', 0.7, 0.4],
    ['뿌듯', 0.7, 0.3], ['다행', 0.5, -0.1], ['고마', 0.6, 0.1], ['고맙', 0.6, 0.1], ['감사', 0.6, 0.1], ['최고', 0.8, 0.5],
    ['사랑', 0.7, 0.3], ['만족', 0.6, 0.1], ['해냈', 0.7, 0.4], ['잘됐', 0.6, 0.3], ['합격', 0.8, 0.6], ['자신있', 0.6, 0.3],
    ['좋아', 0.6, 0.3], ['좋다', 0.6, 0.3], ['좋네', 0.6, 0.3], ['좋은', 0.5, 0.2], ['좋았', 0.6, 0.3], ['좋', 0.5, 0.2],
    ['웃기', 0.5, 0.4], ['웃겨', 0.5, 0.4], ['웃겼', 0.5, 0.4], ['웃음', 0.5, 0.3], ['신기', 0.4, 0.5], ['대박', 0.5, 0.6],
    ['기대', 0.5, 0.4], ['든든', 0.6, 0.0], ['할수있', 0.4, 0.3], ['파이팅', 0.5, 0.5], ['화이팅', 0.5, 0.5], ['수고', 0.4, 0.0], ['힘나', 0.6, 0.5], ['힘이 나', 0.6, 0.5], ['할만', 0.4, 0.1], ['할 만', 0.4, 0.1],
    ],
    calm: [
    ['괜찮', 0.5, -0.2], ['아무렇지않', 0.4, -0.2], ['문제없', 0.4, -0.2], ['걱정없', 0.4, -0.3], ['편안', 0.6, -0.5], ['편해', 0.6, -0.4],
    ['평온', 0.6, -0.6], ['차분', 0.4, -0.5], ['여유', 0.5, -0.4], ['개운', 0.5, -0.2], ['상쾌', 0.6, 0.1], ['멀쩡', 0.4, -0.1],
    ['안심', 0.5, -0.4], ['안정', 0.5, -0.4], ['불안정', -0.5, 0.5], ['홀가분', 0.6, -0.3], ['살 것 같', 0.5, -0.2], ['살것같', 0.5, -0.2],
    ],
    sadness: [
    ['슬프', -0.7, -0.3], ['슬퍼', -0.7, -0.3], ['슬펐', -0.7, -0.3], ['우울', -0.8, -0.5], ['외로', -0.6, -0.4], ['외롭', -0.6, -0.4],
    ['눈물', -0.6, -0.1], ['울고', -0.6, 0.0], ['울었', -0.6, 0.0], ['울컥', -0.6, 0.2], ['허무', -0.6, -0.4], ['공허', -0.6, -0.4],
    ['지쳤', -0.6, -0.6], ['지친', -0.6, -0.6], ['지쳐', -0.6, -0.6], ['피곤', -0.4, -0.6], ['졸려', -0.2, -0.7], ['졸리', -0.2, -0.7],
    ['힘들', -0.6, -0.1], ['힘드', -0.6, -0.1], ['힘듦', -0.6, -0.1], ['힘없', -0.5, -0.5], ['포기', -0.6, -0.2], ['의욕없', -0.6, -0.5],
    ['현타', -0.5, -0.3], ['번아웃', -0.7, -0.6], ['무기력', -0.7, -0.7], ['속상', -0.6, 0.0], ['서운', -0.5, -0.1], ['실망', -0.6, -0.1],
    ['후회', -0.5, 0.0], ['자괴감', -0.7, -0.2], ['막막', -0.6, 0.1], ['재미없', -0.5, -0.3], ['노잼', -0.4, -0.3], ['지겹', -0.4, -0.4],
    ['지루', -0.3, -0.5], ['잘안됐', -0.5, -0.1], ['안됐', -0.4, 0.0], ['집중안', -0.4, -0.2], ['괴로', -0.7, 0.2], ['괴롭', -0.7, 0.2], ['멍하', -0.2, -0.5], ['착잡', -0.5, -0.2], ['아파', -0.5, 0.0], ['아프', -0.5, 0.0], ['외롭다', -0.6, -0.4],
    ],
    anxiety: [
    ['불안', -0.6, 0.6], ['걱정', -0.5, 0.5], ['긴장', -0.4, 0.6], ['떨려', -0.3, 0.7], ['떨리', -0.3, 0.7], ['떨린', -0.3, 0.7], ['떨렸', -0.3, 0.7], ['어렵', -0.4, 0.3], ['어려', -0.4, 0.3], ['헷갈', -0.3, 0.3], ['모르겠', -0.3, 0.2], ['무서', -0.6, 0.6], ['무섭', -0.6, 0.6],
    ['초조', -0.6, 0.6], ['조마조마', -0.5, 0.6], ['망했', -0.7, 0.4], ['망함', -0.7, 0.4], ['망할', -0.6, 0.4], ['망한', -0.7, 0.4], ['망치', -0.6, 0.4],
    ['큰일', -0.6, 0.6], ['시간없', -0.5, 0.6], ['멘붕', -0.6, 0.6], ['자신없', -0.5, 0.3], ['두렵', -0.6, 0.5], ['두려', -0.6, 0.5],
    ['부담', -0.5, 0.4], ['압박', -0.5, 0.5], ['어떡해', -0.5, 0.6], ['어떡하', -0.5, 0.6], ['어쩌지', -0.4, 0.5], ['막히', -0.4, 0.3],
    ],
    anger: [
    ['짜증', -0.7, 0.7], ['화나', -0.7, 0.8], ['화가', -0.7, 0.8], ['화난', -0.7, 0.8], ['화났', -0.7, 0.8], ['열받', -0.7, 0.8], ['빡치', -0.8, 0.8],
    ['빡쳐', -0.8, 0.8], ['빡침', -0.8, 0.8], ['스트레스', -0.6, 0.6], ['미치겠', -0.6, 0.7], ['답답', -0.5, 0.4], ['억울', -0.6, 0.6],
    ['싫어', -0.6, 0.3], ['싫다', -0.6, 0.3], ['싫', -0.5, 0.3], ['귀찮', -0.4, -0.2], ['최악', -0.8, 0.5], ['어이없', -0.5, 0.5], ['킹받', -0.6, 0.7],
    ],
    surprise: [
    ['놀랐', 0.1, 0.8], ['놀라', 0.1, 0.8], ['놀람', 0.1, 0.8], ['깜짝', 0.1, 0.8], ['헐', 0.0, 0.6], ['충격', -0.3, 0.8],
    ],
  };
  const LEXICON = [];
  for (const cat in LEXICON_GROUPS) for (const [stem, v, a] of LEXICON_GROUPS[cat]) LEXICON.push([stem, v, a, cat]);
  LEXICON.sort((x, y) => y[0].length - x[0].length);

  /* 띄어 쓴 표현을 하나로 묶기 (어간 사전이 잡을 수 있게) */
  const PHRASES = [
    [/자신(감)?(이)?\s*없/g, '자신없'], [/의욕(이)?\s*없/g, '의욕없'], [/시간(이)?\s*없/g, '시간없'], [/문제(가)?\s*없/g, '문제없'],
    [/걱정(이|은)?\s*없/g, '걱정없'], [/재미(가)?\s*없/g, '재미없'], [/재미(가)?\s*있/g, '재미있'], [/힘(이)?\s*없/g, '힘없'],
    [/아무렇지(도)?\s*않/g, '아무렇지않'], [/잘\s*안\s*(됐|돼|되)/g, '잘안됐'], [/(^|\s)안\s+(됐|돼|되)/g, '$1안됐'], [/집중(이)?\s*안/g, '집중안'], [/할\s*수\s*있/g, '할수있'], [/잘\s+됐/g, '잘됐'], [/자신(이)?\s*있/g, '자신있'], [/살\s*것\s*같/g, '살것같'],
    [/지\s+(않|못)/g, '지$1'], [/지도\s+(않|못)/g, '지$1'],
  ];

  /* 강조어(×)·완화어(×) — 뒤에 오는 감정 단어의 세기를 바꿈 */
  const INTENSIFIERS = { '완전': 1.5, '너무': 1.4, '진짜': 1.4, '정말': 1.4, '엄청': 1.5, '매우': 1.4, '되게': 1.3, '진심': 1.3, '넘': 1.3, '아주': 1.3, '많이': 1.3, '겁나': 1.4, '존나': 1.5, '개': 1.5, '전혀': 1.2, '하나도': 1.2, '레알': 1.3 };
  const DOWNTONERS = { '조금': 0.6, '좀': 0.7, '약간': 0.6, '살짝': 0.6, '그나마': 0.7, '덜': 0.6, '별로': 0.8 };
  const PRE_NEGATORS = ['안', '못'];
  /* 뒤에서 앞 단어를 세게 만드는 말: "힘들어 죽겠다", "웃겨 죽겠다" */
  const POST_INTENSIFIERS = ['죽겠', '죽을', '미치겠', '돌겠', '터지겠'];
  const NEG_FACTOR = -0.6; // 부정어가 붙으면 방향을 뒤집고 세기를 줄임 ("안 좋아" = 약한 부정)

  /* 이모티콘 */
  const EMOTICONS = [
    { re: /ㅋ{2,}/g, word: 'ㅋㅋ', v: 0.4, a: 0.4, cat: 'joy' },
    { re: /ㅎ{2,}/g, word: 'ㅎㅎ', v: 0.4, a: 0.2, cat: 'joy' },
    { re: /[ㅠㅜ]{2,}/g, word: 'ㅠㅠ', v: -0.5, a: -0.1, cat: 'sadness' },
    { re: /ㅡㅡ+/g, word: 'ㅡㅡ', v: -0.4, a: 0.4, cat: 'anger' },
    { re: /\^\^+/g, word: '^^', v: 0.5, a: 0.2, cat: 'joy' },
    { re: /;;+/g, word: ';;', v: -0.2, a: 0.3, cat: 'anxiety' },
    { re: /[😊🙂😄😁😆🥰😍]/gu, word: '😊', v: 0.6, a: 0.4, cat: 'joy' },
    { re: /[😢😭😞😔🥲]/gu, word: '😢', v: -0.6, a: -0.1, cat: 'sadness' },
    { re: /[😡😠🤬]/gu, word: '😠', v: -0.7, a: 0.8, cat: 'anger' },
    { re: /[😰😨😱😟]/gu, word: '😟', v: -0.5, a: 0.6, cat: 'anxiety' },
    { re: /[😌😴]/gu, word: '😌', v: 0.4, a: -0.5, cat: 'calm' },
  ];

  /* 위기 표현 (자해·자살 관련) — "힘들어 죽겠다" 같은 과장 표현은 제외하고 분명한 표현만 */
  const CRISIS_PATTERNS = [
    /죽고\s*싶/, /자살/, /사라지고\s*싶/, /없어지고\s*싶/, /살기\s*싫/, /살고\s*싶지\s*않/, /자해/, /목숨을?\s*끊/, /죽어\s*버리고\s*싶/, /뛰어\s*내리고\s*싶/, /그만\s*살고\s*싶/,
  ];

  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const round2 = (x) => Math.round(x * 100) / 100;

  function detectCrisis(text) {
    const t = String(text || '');
    return CRISIS_PATTERNS.some((re) => re.test(t));
  }

  function normalize(text) {
    let t = String(text || '').replace(/[“”"'`~@#$%&*()_+=\[\]{}<>\\|/]/g, ' ');
    for (const [re, rep] of PHRASES) t = t.replace(re, rep);
    return t;
  }

  /* 한 어절 안에서 사전 단어 찾기 (긴 것 먼저, 겹치지 않게) */
  function matchToken(tok) {
    const used = new Array(tok.length).fill(false);
    const hits = [];
    for (const [stem, v, a, cat] of LEXICON) {
      let from = 0;
      while (true) {
        const idx = tok.indexOf(stem, from);
        if (idx < 0) break;
        let free = true;
        for (let i = idx; i < idx + stem.length; i++) if (used[i]) { free = false; break; }
        if (free) {
          for (let i = idx; i < idx + stem.length; i++) used[i] = true;
          hits.push({ stem, v, a, cat, idx });
        }
        from = idx + stem.length;
      }
    }
    return hits.sort((x, y) => x.idx - y.idx);
  }

  function isModifierToken(tok) {
    return tok in INTENSIFIERS || tok in DOWNTONERS || PRE_NEGATORS.includes(tok);
  }

  function analyze(text) {
    const raw = String(text || '');
    const hits = [];
    let exclaim = 0;
    let body = raw;

    for (const em of EMOTICONS) {
      const m = body.match(em.re);
      if (m) {
        hits.push({ word: em.word, base: em.v, v: em.v, a: em.a, cat: em.cat, mult: 1, neg: false, mods: [] });
        body = body.replace(em.re, ' ');
      }
    }
    exclaim = Math.min(3, (raw.match(/!/g) || []).length);
    body = body.replace(/[!?.,…~]/g, ' ');

    const tokens = normalize(body).split(/\s+/).filter(Boolean);
    let prevHits = [];

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];

      // 뒤에서 앞 단어를 세게 만드는 말 ("~ 죽겠다")
      if (prevHits.length && POST_INTENSIFIERS.some((p) => tok.startsWith(p))) {
        prevHits.forEach((h) => { h.mult *= 1.5; h.mods.push(tok.replace(/[다어요네]+$/, '') + '×1.5'); });
        prevHits = [];
        continue;
      }
      if (isModifierToken(tok)) { continue; }

      const found = matchToken(tok);
      if (!found.length) {
        // '별로' 단독 서술 ("별로야", "별로네")
        if (/^별로./.test(tok)) found.push({ stem: '별로', v: -0.4, a: 0.0, cat: 'sadness', idx: 0 });
        else if (tok === '별로' && (i === tokens.length - 1 || matchToken(tokens[i + 1] || '').length === 0)) found.push({ stem: '별로', v: -0.4, a: 0.0, cat: 'sadness', idx: 0 });
      }
      if (!found.length) { prevHits = []; continue; }

      // 앞쪽 수식어 토큰들 모으기 (최대 3개)
      const preMods = [];
      for (let j = i - 1; j >= 0 && j >= i - 3; j--) {
        if (isModifierToken(tokens[j])) preMods.unshift(tokens[j]); else break;
      }

      const created = [];
      found.forEach((f, k) => {
        const h = { word: f.stem, base: f.v, v: f.v, a: f.a, cat: f.cat, mult: 1, neg: false, mods: [] };
        // 어절 안 앞부분 (붙여 쓴 '안좋아', '완전좋아', '개힘들어')
        const prefix = tok.slice(0, f.idx);
        if (k === 0 && prefix) {
          if (PRE_NEGATORS.includes(prefix)) { h.neg = true; h.mods.push(prefix + '(부정)'); }
          else if (prefix in INTENSIFIERS) { h.mult *= INTENSIFIERS[prefix]; h.mods.push(prefix + '×' + INTENSIFIERS[prefix]); }
          else if (prefix in DOWNTONERS) { h.mult *= DOWNTONERS[prefix]; h.mods.push(prefix + '×' + DOWNTONERS[prefix]); }
        }
        // 앞 토큰 수식어 (첫 감정 단어에만)
        if (k === 0) {
          for (const m of preMods) {
            if (PRE_NEGATORS.includes(m)) { h.neg = !h.neg; h.mods.push(m + '(부정)'); }
            else if (m in INTENSIFIERS) { h.mult *= INTENSIFIERS[m]; h.mods.push(m + '×' + INTENSIFIERS[m]); }
            else if (m in DOWNTONERS) { h.mult *= DOWNTONERS[m]; h.mods.push(m + '×' + DOWNTONERS[m]); }
          }
        }
        // 뒤쪽 부정: "괜찮지 않아" → '괜찮지않아' (어간 뒤에 '지않/지못'), 또는 다음 토큰이 '않/못'
        const rest = tok.slice(f.idx + f.stem.length);
        const nextTok = tokens[i + 1] || '';
        if (k === found.length - 1 && (/^[^ ]{0,2}지(않|못)/.test(rest) || (/지$/.test(rest) && /^(않|못|마|말)/.test(nextTok)))) {
          h.neg = !h.neg; h.mods.push('~지 않(부정)');
        }
        created.push(h);
      });

      created.forEach((h) => { hits.push(h); });
      prevHits = created;
    }

    // 최종 값 계산
    const scored = hits.map((h) => {
      const mult = Math.min(1.9, h.mult || 1);
      let v = h.base * mult;
      let a = h.a * (mult > 1 ? Math.min(1.5, mult) : mult);
      if (h.neg) { v = h.base * NEG_FACTOR * Math.min(1.3, mult); a = h.a * 0.5; }
      const fv = round2(clamp(v, -1, 1)), fa = round2(clamp(a, -1, 1));
      // 부정어로 뒤집힌 단어는 뒤집힌 좌표에서 가장 가까운 감정으로 분류
      const cat = h.neg && SH.emotion ? SH.emotion.nearestEmotion(fv, fa).key : h.cat;
      return { word: h.word, base: h.base, v: fv, a: fa, cat, neg: !!h.neg, mods: h.mods || [] };
    });

    if (!scored.length) {
      return { text: raw, valence: 0, arousal: 0, hits: [], sign: 0, polarity: '판단 보류', label: '감정 단어 없음', category: null, crisis: detectCrisis(raw) };
    }
    let v = scored.reduce((s, h) => s + h.v, 0) / scored.length;
    let a = scored.reduce((s, h) => s + h.a, 0) / scored.length + exclaim * 0.1;
    v = round2(clamp(v, -1, 1));
    a = round2(clamp(a, -1, 1));
    const sign = v >= 0.2 ? 1 : v <= -0.2 ? -1 : 0;
    const polarity = sign > 0 ? '긍정' : sign < 0 ? '부정' : '중립·복합';
    // 글 감정 이름: 같은 방향 단어들 중 세기(|v|) 합이 가장 큰 감정
    const weight = {};
    scored.forEach((h) => { if (Math.sign(h.v) === Math.sign(v) || sign === 0) weight[h.cat] = (weight[h.cat] || 0) + Math.abs(h.v); });
    const topCat = Object.keys(weight).sort((x, y) => weight[y] - weight[x])[0];
    const emo = SH.emotion && topCat ? SH.emotion.BY_KEY[topCat] : null;
    return {
      text: raw, valence: v, arousal: a, hits: scored, sign, polarity,
      label: sign === 0 ? '중립·복합' : (emo ? emo.name : polarity),
      category: sign === 0 ? null : topCat || null, crisis: detectCrisis(raw),
    };
  }

  /* 화면 표시용: "괜찮(+0.5) ×완전1.5 → +0.75" */
  function explain(result) {
    if (!result || !result.hits.length) return '감정 단어 없음';
    return result.hits.map((h) => {
      const mods = h.mods.length ? ' [' + h.mods.join(', ') + ']' : '';
      const sign = h.v > 0 ? '+' : '';
      return `${h.word}${mods} ${sign}${h.v.toFixed(2)}`;
    }).join(', ');
  }

  SH.lexicon = { LEXICON, LEXICON_GROUPS, INTENSIFIERS, DOWNTONERS, PRE_NEGATORS, POST_INTENSIFIERS, CRISIS_PATTERNS, analyze, explain, detectCrisis, normalize, matchToken };
})(typeof window !== 'undefined' ? window : globalThis);
