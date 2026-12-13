/* ==========================================================================
 * 스터디 하트 — 감정 모델 (emotion.js)
 *  1) MediaPipe Blendshape 52종 → 핵심 표정 특징 13개
 *  2) 무표정 기준선(Baseline)을 뺀 변화량(Δ) → 6감정 점수
 *  3) Softmax로 6감정 확률 → 1.5초 지수 평활화
 *  4) 확률 가중 평균으로 Russell Valence-Arousal 좌표
 *  5) 글 감정과 표정 감정의 불일치(Incongruence) 판단, 페르소나 선택
 * ========================================================================== */
(function (root) {
  'use strict';
  const SH = (root.SH = root.SH || {});

  /* 6감정과 Russell 2D 좌표 (V: 쾌-불쾌, A: 각성-이완) */
  const EMOTIONS = [
    { key: 'joy',      name: '기쁨/설렘',     short: '기쁨', emoji: '😊', v: 0.8,  a: 0.5,  color: '#E0A100' },
    { key: 'surprise', name: '놀람',          short: '놀람', emoji: '😮', v: 0.2,  a: 0.8,  color: '#8B5CF6' },
    { key: 'anger',    name: '분노/스트레스', short: '분노', emoji: '😠', v: -0.6, a: 0.8,  color: '#D93B30' },
    { key: 'anxiety',  name: '불안/긴장',     short: '불안', emoji: '😟', v: -0.5, a: 0.6,  color: '#EA7A1A' },
    { key: 'sadness',  name: '슬픔/우울',     short: '슬픔', emoji: '😢', v: -0.7, a: -0.4, color: '#2F6FE0' },
    { key: 'calm',     name: '평온함',        short: '평온', emoji: '😌', v: 0.5,  a: -0.5, color: '#1E9E6E' },
  ];
  const KEYS = EMOTIONS.map((e) => e.key);
  const BY_KEY = Object.fromEntries(EMOTIONS.map((e, i) => [e.key, Object.assign({ index: i }, e)]));

  /* Blendshape 52종 중 감정 판단에 쓰는 특징 (좌우는 평균) */
  const FEATURES = {
    smile:        ['mouthSmileLeft', 'mouthSmileRight'],   // AU12 입꼬리 올림
    cheekSquint:  ['cheekSquintLeft', 'cheekSquintRight'], // AU6 볼 올림 (진짜 미소)
    eyeSquint:    ['eyeSquintLeft', 'eyeSquintRight'],     // AU7 눈꺼풀 긴장
    frown:        ['mouthFrownLeft', 'mouthFrownRight'],   // AU15 입꼬리 내림
    browDown:     ['browDownLeft', 'browDownRight'],       // AU4 눈썹 내림
    browInnerUp:  ['browInnerUp'],                         // AU1 눈썹 안쪽 올림
    browOuterUp:  ['browOuterUpLeft', 'browOuterUpRight'], // AU2 눈썹 바깥 올림
    eyeWide:      ['eyeWideLeft', 'eyeWideRight'],         // AU5 눈 크게 뜸
    jawOpen:      ['jawOpen'],                             // AU26 입 벌림
    noseSneer:    ['noseSneerLeft', 'noseSneerRight'],     // AU9 코 찡그림
    mouthPress:   ['mouthPressLeft', 'mouthPressRight'],   // AU24 입술 누름
    mouthStretch: ['mouthStretchLeft', 'mouthStretchRight'], // AU20 입술 옆으로 당김
    shrugLower:   ['mouthShrugLower'],                     // AU17 턱 올림
  };
  const FEATURE_KEYS = Object.keys(FEATURES);

  /* 6감정 점수 가중치 (FACS 근거 + 실제 웹캠 테스트로 조정) — 음수는 억제
   * 2026-12-13 노트북 테스트: 슬픔·불안이 약하게 잡힘 → MediaPipe의 mouthFrown·mouthStretch 값이
   * 실제로 작게(0.1~0.3) 나오는 점을 반영해 가중치를 키우고, 슬픈 눈썹(browInnerUp)이 분노로 가지 않게 억제 */
  const WEIGHTS = {
    joy:      { smile: 1.0, cheekSquint: 0.35, eyeSquint: 0.1 },
    surprise: { eyeWide: 0.6, jawOpen: 0.5, browOuterUp: 0.35, browInnerUp: 0.2, smile: -0.5 },
    anger:    { browDown: 0.9, noseSneer: 0.45, mouthPress: 0.35, eyeSquint: 0.15, smile: -0.5, browInnerUp: -0.45 },
    anxiety:  { browInnerUp: 0.6, mouthStretch: 1.5, eyeWide: 0.5, mouthPress: 0.3, browDown: 0.15, smile: -0.5, jawOpen: -0.35, frown: -0.3 },
    sadness:  { frown: 2.4, browInnerUp: 0.7, shrugLower: 0.6, browDown: 0.15, smile: -0.6, eyeWide: -0.3, browOuterUp: -0.3, mouthStretch: -0.3 },
  };
  const CALM_BASE = 0.3;       // 평온함 = 뚜렷한 표정 변화가 없을 때의 기본 점수
  const DEFAULT_BETA = 10;     // Softmax 온도 역수(클수록 확률이 한쪽으로 몰림)
  const UNCALIBRATED_DEADZONE = 0.08; // 기준선이 없을 때 작은 떨림 무시

  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

  function toMap(categories) {
    const m = {};
    (categories || []).forEach((c) => { m[c.categoryName] = c.score; });
    return m;
  }

  function extractFeatures(bsMap) {
    const f = {};
    for (const k of FEATURE_KEYS) {
      const names = FEATURES[k];
      let s = 0;
      for (const n of names) s += bsMap[n] || 0;
      f[k] = s / names.length;
    }
    return f;
  }

  /* 기준선(무표정)을 뺀 변화량 Δ: 0~1 */
  function applyBaseline(f, baseline) {
    const d = {};
    for (const k of FEATURE_KEYS) {
      if (baseline) {
        const b = clamp(baseline[k] || 0, 0, 0.95);
        d[k] = clamp((f[k] - b) / (1 - b), 0, 1);
      } else {
        d[k] = clamp(f[k] - UNCALIBRATED_DEADZONE, 0, 1);
      }
    }
    return d;
  }

  function averageFeatures(list) {
    const out = {};
    for (const k of FEATURE_KEYS) out[k] = list.reduce((s, f) => s + (f[k] || 0), 0) / Math.max(1, list.length);
    return out;
  }

  function scores(delta, sensitivity = 1) {
    const s = [];
    for (const key of KEYS) {
      if (key === 'calm') { s.push(CALM_BASE); continue; }
      const w = WEIGHTS[key];
      let v = 0;
      for (const fk in w) v += w[fk] * clamp((delta[fk] || 0) * sensitivity, 0, 1);
      s.push(Math.max(0, v));
    }
    return s;
  }

  function softmax(arr, beta = DEFAULT_BETA) {
    const m = Math.max(...arr);
    const ex = arr.map((x) => Math.exp(beta * (x - m)));
    const sum = ex.reduce((a, b) => a + b, 0);
    return ex.map((x) => x / sum);
  }

  /* 확률 가중 평균 → V, A */
  function toVA(p) {
    let v = 0, a = 0;
    p.forEach((pi, i) => { v += pi * EMOTIONS[i].v; a += pi * EMOTIONS[i].a; });
    return { v: clamp(v, -1, 1), a: clamp(a, -1, 1) };
  }

  function dominant(p) {
    let best = 0;
    for (let i = 1; i < p.length; i++) if (p[i] > p[best]) best = i;
    return { index: best, key: KEYS[best], emotion: EMOTIONS[best], confidence: p[best] };
  }

  function analyzeBlendshapes(bsMap, { baseline = null, sensitivity = 1, beta = DEFAULT_BETA } = {}) {
    const features = extractFeatures(bsMap);
    const delta = applyBaseline(features, baseline);
    const sc = scores(delta, sensitivity);
    return { features, delta, scores: sc, probs: softmax(sc, beta) };
  }

  function analyzeDelta(delta, { sensitivity = 1, beta = DEFAULT_BETA } = {}) {
    const sc = scores(delta, sensitivity);
    return { delta, scores: sc, probs: softmax(sc, beta) };
  }

  /* 지수 이동 평균(EMA) 평활화: 한 프레임이 아니라 약 tau초 동안의 흐름으로 판단 */
  function createSmoother(tau = 1.5) {
    let p = null, last = null;
    return {
      update(raw, tSec) {
        if (!p || last === null) { p = raw.slice(); last = tSec; return p.slice(); }
        const dt = clamp(tSec - last, 0, 1);
        last = tSec;
        const alpha = 1 - Math.exp(-dt / Math.max(0.05, tau));
        p = p.map((x, i) => x + alpha * (raw[i] - x));
        const s = p.reduce((a, b) => a + b, 0) || 1;
        p = p.map((x) => x / s);
        return p.slice();
      },
      reset() { p = null; last = null; },
      setTau(t) { tau = t; },
      getTau() { return tau; },
      get() { return p ? p.slice() : null; },
    };
  }

  /* Russell 사분면 */
  function quadrant(v, a) {
    if (v >= 0 && a >= 0) return { n: 1, name: '제1사분면', label: '기쁨/활력', sign: '+V, +A' };
    if (v < 0 && a >= 0) return { n: 2, name: '제2사분면', label: '긴장/분노', sign: '−V, +A' };
    if (v < 0 && a < 0) return { n: 3, name: '제3사분면', label: '우울/피로', sign: '−V, −A' };
    return { n: 4, name: '제4사분면', label: '평온/이완', sign: '+V, −A' };
  }

  /* 가장 가까운 감정 (글 감정 이름 붙이기용) */
  function nearestEmotion(v, a) {
    let best = EMOTIONS[0], bd = Infinity;
    for (const e of EMOTIONS) {
      const d = (e.v - v) ** 2 + (e.a - a) ** 2;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  /* 언어-비언어 불일치 판단
   *  text: lexicon.analyze() 결과, face: {v, a, key, confidence}
   *  - 글 극성: V ≥ +0.2 긍정, ≤ −0.2 부정 (감정 단어가 없으면 판단 보류)
   *  - 표정 극성: V ≤ −0.2 부정, ≥ +0.45 긍정 (그 사이는 중립 표정)
   *  - 두 극성이 반대면 불일치 */
  const THRESH = { text: 0.2, faceNeg: -0.2, facePos: 0.45 };
  function checkIncongruence(text, face) {
    if (!face) return { state: 'unknown', isIncongruent: false, reason: '표정 데이터가 없어요 (웹캠이나 시뮬레이션을 켜 주세요)' };
    if (!text || !text.hits || text.hits.length === 0) return { state: 'unknown', isIncongruent: false, reason: '글에서 감정 단어를 찾지 못했어요', gap: 0 };
    const tSign = text.valence >= THRESH.text ? 1 : text.valence <= -THRESH.text ? -1 : 0;
    const fSign = face.v <= THRESH.faceNeg ? -1 : face.v >= THRESH.facePos ? 1 : 0;
    const gap = Math.abs(text.valence - face.v);
    if (tSign === 0) return { state: 'unknown', isIncongruent: false, reason: '글 감정이 중립·복합이라 판단을 보류해요', gap, tSign, fSign };
    if (fSign === 0) return { state: 'congruent', isIncongruent: false, reason: '표정이 중립에 가까워 말과 충돌하지 않아요', gap, tSign, fSign };
    if (tSign !== fSign) {
      const type = tSign > 0 ? 'masking' : 'joking';
      const reason = type === 'masking'
        ? '말은 긍정적인데 표정은 부정적이에요 (괜찮은 척일 수 있어요)'
        : '말은 부정적인데 표정은 밝아요 (웃으며 넘기는 중일 수 있어요)';
      return { state: 'incongruent', isIncongruent: true, type, reason, gap, tSign, fSign };
    }
    return { state: 'congruent', isIncongruent: false, reason: '말과 표정의 감정 방향이 같아요', gap, tSign, fSign };
  }

  /* 페르소나 */
  const PERSONAS = {
    comfort:  { key: 'comfort',  name: '위로형',        icon: '🫶', desc: '판단하지 않고 마음을 먼저 알아주는 말투' },
    energize: { key: 'energize', name: '활력 부여형',   icon: '⚡', desc: '밝고 짧게, 다음 공부를 가볍게 시작하게 돕는 말투' },
    coach:    { key: 'coach',    name: '차분한 코칭형', icon: '🧭', desc: '천천히, 지금 할 수 있는 작은 행동 하나를 안내하는 말투' },
  };
  /* 규칙: 불일치 → 위로형 / 불쾌+각성(분노·불안) → 코칭형 / 불쾌+이완(슬픔) → 위로형 / 그 외 → 활력 부여형 */
  function choosePersona({ v, a, isIncongruent }) {
    if (isIncongruent) return { key: 'comfort', why: '말과 표정이 달라 마음을 먼저 살펴요' };
    if (v < -0.15 && a >= 0.1) return { key: 'coach', why: '불쾌하고 각성이 높아(분노·불안 쪽) 차분히 진정을 도와요' };
    if (v < -0.15) return { key: 'comfort', why: '불쾌하고 에너지가 낮아(슬픔·지침 쪽) 위로가 먼저예요' };
    return { key: 'energize', why: '정서가 안정적이라 다음 공부를 시작할 힘을 보태요' };
  }

  SH.emotion = {
    EMOTIONS, KEYS, BY_KEY, FEATURES, FEATURE_KEYS, WEIGHTS, CALM_BASE, DEFAULT_BETA, THRESH, PERSONAS,
    toMap, extractFeatures, applyBaseline, averageFeatures, scores, softmax, toVA, dominant,
    analyzeBlendshapes, analyzeDelta, createSmoother, quadrant, nearestEmotion, checkIncongruence, choosePersona,
    clamp, round,
  };
})(typeof window !== 'undefined' ? window : globalThis);
