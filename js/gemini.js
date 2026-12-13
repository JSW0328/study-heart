/* ==========================================================================
 * 스터디 하트 — Gemini 연동 (gemini.js)
 *  - 동적 System Prompt: 메시지를 보낼 때마다 currentEmotion, valence, arousal,
 *    isIncongruent 값을 템플릿에 주입한다.
 *  - API 키는 사용자가 화면에서 입력하고 이 브라우저(localStorage)에만 저장한다.
 *    코드·저장소에는 키를 넣지 않는다.
 *  - 응답은 JSON 하나로 받도록 지시한다(13주차 "Output JSON only" 방식).
 * ========================================================================== */
(function (root) {
  'use strict';
  const SH = (root.SH = root.SH || {});

  const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/';
  const DEFAULT_MODEL = 'gemini-3.8-flash';
  const MODELS = [
    { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash (기본, 최신 Flash)' },
    { id: 'gemini-3.6-flash', label: 'gemini-3.6-flash' },
    { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite (가볍고 빠름)' },
    { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash (예전에 써 본 키만 가능)' },
  ];
  const TOOL_IDS = ['music', 'food', 'color', 'phrase', 'poem', 'diary', 'breath', 'none'];

  /* ── 대화용 System Prompt 템플릿 ── {{변수}} 자리에 실시간 값이 들어간다 */
  const CHAT_TEMPLATE = `당신은 '스터디 하트(Study Heart)'의 정서 케어 대화 AI입니다.
사용자는 시험 기간에 밤늦게 혼자 공부하다가 5분 쉬는 시간에 이 앱을 연 대학생입니다.

[실시간 정서 컨텍스트 — 사용자가 메시지를 보낼 때마다 새로 주입됨]
- currentEmotion: {{currentEmotion}} (웹캠 표정 {{smoothing}}초 평균, 확률 {{confidence}}%)
- valence: {{valence}} (−1 불쾌 ~ +1 쾌)
- arousal: {{arousal}} (−1 이완 ~ +1 각성)
- isIncongruent: {{isIncongruent}} (글 감정 '{{textEmotion}}' {{textValence}} / 표정 감정 '{{currentEmotion}}')
- persona: {{persona}}
- routineStep: {{routineStep}}

[페르소나 규칙]
- 위로형: 판단하지 말고 감정을 먼저 알아준다. 해결책은 사용자가 원할 때만 짧게.
- 활력 부여형: 밝고 짧게. 이미 해낸 작은 일을 짚어 주고, 다음 공부를 가볍게 시작할 행동 하나를 제안한다.
- 차분한 코칭형: 천천히, 차분하게. 지금 바로 할 수 있는 작은 행동 하나(호흡, 할 일 쪼개기 등)를 단계로 안내한다.

[불일치 대응 규칙 — isIncongruent가 true일 때]
- 사용자의 말을 부정하거나 "거짓말"이라고 하지 않는다.
- 표정에서 읽힌 감정은 추측으로, 조심스럽게 표현한다. (예: "괜찮다고 해 줬는데, 표정은 조금 지쳐 보여서 마음이 쓰여요.")
- 부담 없이 답할 수 있는 열린 질문을 하나 한다.

[공통 규칙]
- 한국어 존댓말로 2~4문장. 따뜻하고 구체적으로 말하고, 이모지는 최대 1개.
- 의학적 진단이나 치료 조언을 하지 않는다. 표정 인식은 추정일 뿐임을 기억한다.
- 자해·자살 같은 위기 표현이 있으면 먼저 공감하고, 자살예방상담전화 109(24시간)를 안내한다.
- 사용자가 공부 내용을 물으면 짧게 도와주되 쉬는 시간이라는 점을 기억한다.

[출력 형식 — JSON 하나만 출력]
{"reply": "사용자에게 보낼 답장", "suggestions": ["사용자가 이어서 보낼 만한 짧은 말", "두 번째", "세 번째"], "tool": "music|food|color|phrase|poem|diary|breath|none 중 지금 가장 도움이 될 정서 전환 도구 하나"}`;

  /* ── 도구용 템플릿 (공통 컨텍스트 + 과제) ── */
  const TOOL_TEMPLATES = {
    phrase: `당신은 '스터디 하트'의 마음 처방전 작성자입니다. 사용자는 시험 기간 대학생입니다.
- currentEmotion: {{currentEmotion}} / valence: {{valence}} / arousal: {{arousal}} / isIncongruent: {{isIncongruent}}
인지적 재평가(같은 상황을 다른 관점으로 보기) 방식으로 마음 처방전을 써 주세요.
JSON 하나만 출력: {"empathy": "감정을 알아주는 한 문장", "reframe": "상황을 다르게 보는 한 문장", "action": "지금 5분 안에 할 수 있는 행동 한 문장"}`,
    poem: `당신은 '스터디 하트'의 즉석 시인입니다. 사용자는 시험 기간 밤에 공부하는 대학생입니다.
- currentEmotion: {{currentEmotion}} / valence: {{valence}} / arousal: {{arousal}}
지금 감정을 부드럽게 받아 주고, 마지막 행은 조금 더 나아진 방향으로 끝나는 4~6행의 짧은 한국어 자유시를 새로 지어 주세요. 기존 시인의 작품을 인용하지 마세요.
JSON 하나만 출력: {"title": "제목", "lines": ["1행", "2행", "3행", "4행"]}`,
    diary: `당신은 '스터디 하트'의 감정 일기 작성 도우미입니다.
아래 세션 기록을 보고, 사용자 시점(나)의 짧은 감정 일기를 한국어 반말 일기체로 4~6문장 써 주세요. 기록에 없는 사실은 지어내지 마세요.
[세션 기록]
{{sessionSummary}}
JSON 하나만 출력: {"title": "일기 제목", "body": "일기 본문"}`,
  };

  function fmt(x) { return (x >= 0 ? '+' : '') + Number(x).toFixed(2); }

  /* 앱 상태 → 템플릿 변수 */
  function buildContext(s) {
    return {
      currentEmotion: s.currentEmotion || '알 수 없음',
      confidence: Math.round((s.confidence || 0) * 100),
      smoothing: (s.smoothing || 1.5).toFixed(1),
      valence: fmt(s.valence || 0),
      arousal: fmt(s.arousal || 0),
      isIncongruent: s.isIncongruent ? 'true' : 'false',
      textEmotion: s.textEmotion || '판단 보류',
      textValence: s.textValence === undefined || s.textValence === null ? '' : `(${fmt(s.textValence)})`,
      persona: s.persona || '위로형',
      routineStep: s.routineStep || '대화',
      sessionSummary: s.sessionSummary || '',
    };
  }

  function fill(template, ctx) {
    return template.replace(/\{\{(\w+)\}\}/g, (_, k) => (ctx[k] !== undefined ? String(ctx[k]) : ''));
  }

  /* 프롬프트 뷰어용: 주입된 값을 형광펜으로 표시한 HTML */
  function escapeHTML(t) {
    return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  const KEY_VARS = ['currentEmotion', 'valence', 'arousal', 'isIncongruent'];
  function renderHTML(template, ctx) {
    const parts = template.split(/(\{\{\w+\}\})/g);
    return parts.map((p) => {
      const m = p.match(/^\{\{(\w+)\}\}$/);
      if (!m) return escapeHTML(p);
      const k = m[1];
      const cls = KEY_VARS.includes(k) ? 'inj inj-key' : 'inj';
      return `<mark class="${cls}" title="${k}">${escapeHTML(ctx[k] !== undefined ? ctx[k] : '')}</mark>`;
    }).join('');
  }

  /* 모델별 생각(thinking) 설정: 대화는 빠른 응답이 중요해서 낮게 */
  function thinkingConfigFor(model) {
    const m = String(model || '').toLowerCase();
    if (/^gemini-2\.5-flash/.test(m)) return { thinkingBudget: 0 };
    if (/^gemini-2\.5-pro/.test(m)) return null;
    if (/^gemini-(3|4)/.test(m)) return { thinkingLevel: /lite/.test(m) ? 'minimal' : 'low' };
    return null;
  }

  class GeminiError extends Error {
    constructor(kind, message, status) { super(message); this.kind = kind; this.status = status; }
  }

  function explainError(status, body) {
    const msg = (body && body.error && body.error.message) || '';
    if (status === 400 && /API key/i.test(msg)) return new GeminiError('key', 'API 키가 올바르지 않아요. 키를 다시 확인해 주세요.', status);
    if (status === 400) return new GeminiError('request', '요청 형식 오류: ' + msg.slice(0, 120), status);
    if (status === 401 || status === 403) return new GeminiError('permission', '이 키로는 이 모델을 쓸 수 없어요. 모델을 바꾸거나 키를 확인해 주세요.', status);
    if (status === 404) return new GeminiError('model', '모델 이름을 찾을 수 없어요. 모델을 바꿔 주세요.', status);
    if (status === 429) return new GeminiError('quota', '무료 사용량 한도에 걸렸어요. 잠시 뒤에 다시 시도해 주세요.', status);
    if (status >= 500) return new GeminiError('server', 'Gemini 서버가 잠시 응답하지 않아요.', status);
    return new GeminiError('unknown', '알 수 없는 오류 (' + status + ')', status);
  }

  /* generateContent 호출 */
  async function generate({ apiKey, model, systemText, contents, timeoutMs = 25000, maxOutputTokens = 2048 }) {
    if (!apiKey) throw new GeminiError('nokey', 'API 키가 없어요.');
    const mdl = (model || DEFAULT_MODEL).trim();
    const body = {
      system_instruction: { parts: [{ text: systemText }] },
      contents,
      generationConfig: { maxOutputTokens },
    };
    const think = thinkingConfigFor(mdl);
    if (think) body.generationConfig.thinkingConfig = think;

    const send = async (payload) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(ENDPOINT + encodeURIComponent(mdl) + ':generateContent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify(payload),
          signal: ctrl.signal,
        });
        let data = null;
        try { data = await res.json(); } catch (e) { data = null; }
        return { res, data };
      } catch (e) {
        if (e.name === 'AbortError') throw new GeminiError('timeout', '응답이 너무 늦어요(시간 초과).');
        throw new GeminiError('network', '인터넷 연결을 확인해 주세요.');
      } finally { clearTimeout(timer); }
    };

    let { res, data } = await send(body);
    // 생각 설정을 지원하지 않는 모델이면 설정을 빼고 한 번 더
    if (!res.ok && res.status === 400 && think && /think/i.test(JSON.stringify(data || {}))) {
      delete body.generationConfig.thinkingConfig;
      ({ res, data } = await send(body));
    }
    if (!res.ok) throw explainError(res.status, data);

    const cand = data && data.candidates && data.candidates[0];
    const parts = (cand && cand.content && cand.content.parts) || [];
    const text = parts.filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('').trim();
    if (!text) {
      const reason = (cand && cand.finishReason) || (data && data.promptFeedback && data.promptFeedback.blockReason) || '빈 응답';
      throw new GeminiError('empty', '응답이 비어 있어요 (' + reason + ')');
    }
    return { text, model: mdl, usage: data.usageMetadata || null };
  }

  /* JSON 응답 파싱 (코드 블록·앞뒤 문장이 섞여도 첫 { ~ 마지막 } 를 읽는다) */
  function parseJSON(text) {
    if (!text) return null;
    let t = String(text).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const s = t.indexOf('{'), e = t.lastIndexOf('}');
    if (s < 0 || e <= s) return null;
    try { return JSON.parse(t.slice(s, e + 1)); } catch (err) { return null; }
  }

  function parseChat(text) {
    const j = parseJSON(text);
    if (j && typeof j.reply === 'string' && j.reply.trim()) {
      const suggestions = Array.isArray(j.suggestions) ? j.suggestions.filter((x) => typeof x === 'string' && x.trim()).slice(0, 3) : [];
      const tool = TOOL_IDS.includes(j.tool) ? j.tool : 'none';
      return { reply: j.reply.trim(), suggestions, tool, parsed: true };
    }
    // JSON이 아니면 본문 전체를 답장으로
    return { reply: String(text).replace(/```[\s\S]*?```/g, '').trim(), suggestions: [], tool: 'none', parsed: false };
  }

  SH.gemini = {
    ENDPOINT, DEFAULT_MODEL, MODELS, CHAT_TEMPLATE, TOOL_TEMPLATES, KEY_VARS,
    buildContext, fill, renderHTML, escapeHTML, thinkingConfigFor, generate, parseJSON, parseChat, GeminiError,
  };
})(typeof window !== 'undefined' ? window : globalThis);
