/* ==========================================================================
 * 스터디 하트 — 앱 본체 (app.js)
 *  Affective Loop: 인식(표정·글) → 해석(V-A, 불일치) → 개입(페르소나 대화·도구)
 *                  → 변화 확인(타임라인·체크아웃 리포트)
 * ========================================================================== */
(function () {
  'use strict';
  const SH = window.SH;
  const E = SH.emotion, L = SH.lexicon, C = SH.content, G = SH.gemini, F = SH.face;
  const $ = (id) => document.getElementById(id);
  const esc = G.escapeHTML;
  const fmt = (x) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2);
  const pct = (x) => Math.round(x * 100) + '%';
  const LS = { key: 'studyheart.apiKey', model: 'studyheart.model', on: 'studyheart.gemini', intro: 'studyheart.introSeen', mic: 'studyheart.micConsent', customModel: 'studyheart.customModel' };
  const SS = { log: 'studyheart.session.v1', base: 'studyheart.baseline' };
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 저장 불가 환경 */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* noop */ } },
  };
  const ss = {
    get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* noop */ } },
    del(k) { try { sessionStorage.removeItem(k); } catch (e) { /* noop */ } },
  };
  const zeroDelta = () => Object.fromEntries(E.FEATURE_KEYS.map((k) => [k, 0]));

  /* 시뮬레이션 프리셋: 가상의 Blendshape 변화량을 같은 감정 모델에 넣는다 */
  const SIM_PRESETS = {
    joy: { smile: 0.7, cheekSquint: 0.45, eyeSquint: 0.2 },
    sadness: { frown: 0.5, browInnerUp: 0.55, shrugLower: 0.3 },
    surprise: { eyeWide: 0.7, jawOpen: 0.6, browOuterUp: 0.6, browInnerUp: 0.5 },
    anger: { browDown: 0.7, noseSneer: 0.35, mouthPress: 0.4, eyeSquint: 0.3 },
    anxiety: { browInnerUp: 0.45, mouthStretch: 0.5, eyeWide: 0.35, mouthPress: 0.25, browDown: 0.15 },
    calm: {},
  };
  const BS_SHOW = [['smile', 'mouthSmile'], ['frown', 'mouthFrown'], ['jawOpen', 'jawOpen'], ['eyeWide', 'eyeWide'], ['browDown', 'browDown'], ['browInnerUp', 'browInnerUp']];
  const EVENT_STYLE = {
    checkin: { color: '#1E9E6E', label: '체크인' }, checkout: { color: '#1E9E6E', label: '체크아웃' },
    chat: { color: '#2F5BD3', label: '대화' }, incongruent: { color: '#D93B30', label: '불일치' },
    tool: { color: '#E0A100', label: '도구' }, self: { color: '#8B5CF6', label: '자기 보고' },
    calib: { color: '#55607A', label: '기준선' }, crisis: { color: '#D93B30', label: '위기 안내' },
    source: { color: '#55607A', label: '입력 전환' }, voice: { color: '#55607A', label: '음성 입력' },
  };

  /* ───────────── 상태 ───────────── */
  const S = {
    source: 'none', simKey: 'calm', simDelta: zeroDelta(), simTarget: zeroDelta(),
    baseline: null, calibrating: null, sensitivity: 1, tau: 1.5,
    smoother: E.createSmoother(1.5), probs: null, delta: zeroDelta(), va: { v: 0, a: 0 }, dom: null,
    lastFaceAt: -99, lastT: 0, frames: 0, fpsT: 0, fps: 0, lastDraw: 0, lastUI: 0, lastSample: 0,
    trail: [], persona: 'comfort', personaMode: 'auto', personaWhy: '',
    history: [], chatUsers: [], lastText: null, lastIncong: null, lastPromptAt: null,
    routine: { checkin: null, chat: false, tool: false, checkout: null }, pendingSelf: null,
    timer: { end: null, id: null, done: false }, selfReports: [], toolsUsed: [], recTool: null, busy: false,
    breath: null, colorTimer: null,
    t0: Date.now(), log: { samples: [], events: [] },
  };

  const video = $('video'), overlay = $('overlay'), vface = $('virtualFace');
  const octx = overlay.getContext('2d'), vctx = vface.getContext('2d');
  const russell = $('russell'), rctx = russell.getContext('2d');

  const nowSec = () => (Date.now() - S.t0) / 1000;
  const clock = (ms) => new Date(ms).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

  /* ───────────── 로그 (sessionStorage) ───────────── */
  function saveLog() { ss.set(SS.log, JSON.stringify({ t0: S.t0, samples: S.log.samples.slice(-3600), events: S.log.events.slice(-500), selfReports: S.selfReports.slice(-200) })); }
  let saveTimer = null;
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveLog, 800); };
  function logEvent(type, detail = '') {
    const ev = { t: +nowSec().toFixed(1), at: Date.now(), type, label: (EVENT_STYLE[type] || {}).label || type, detail };
    S.log.events.push(ev);
    if (chart) { chart.data.datasets[2].data.push({ x: ev.t, y: 1.12, ev }); chart.update('none'); }
    saveSoon();
    return ev;
  }

  /* ───────────── 초기 화면 구성 ───────────── */
  function buildStaticUI() {
    // 프리셋 & 자기 보고 버튼
    const presetHTML = (cls) => E.EMOTIONS.map((e) => `<button type="button" class="preset ${cls}" data-key="${e.key}" style="--emo:${e.color}"><span class="text-xl leading-none">${e.emoji}</span><span>${e.name}</span></button>`).join('');
    $('presetRow').innerHTML = presetHTML('js-preset');
    $('selfRow').innerHTML = presetHTML('js-self');
    // 확률 막대
    $('probList').innerHTML = E.EMOTIONS.map((e) => `<li style="--emo:${e.color}"><div class="flex justify-between text-[13.5px]"><span>${e.emoji} ${e.name}</span><b class="num" id="p-${e.key}">0%</b></div><div class="bar"><span id="pb-${e.key}"></span></div></li>`).join('');
    // Blendshape 칸
    $('bsGrid').innerHTML = BS_SHOW.map(([k, n]) => `<div class="bs-cell"><div class="bs-name">${n}</div><div class="num bs-val" id="bs-${k}">0.00</div><div class="bar thin"><span id="bsb-${k}"></span></div></div>`).join('');
    // 도구 버튼
    const toolBtn = (t) => `<button type="button" class="tool-btn" data-tool="${t.id}"><span class="tool-icon" aria-hidden="true">${t.icon}</span><span class="min-w-0"><span class="block font-semibold">${t.name}</span><span class="block text-[12.5px] text-ink-soft">${t.desc}</span></span><span class="rec-badge">AI 추천</span></button>`;
    $('toolsRec').innerHTML = C.TOOLS.filter((t) => t.group === '추천').map(toolBtn).join('');
    $('toolsGen').innerHTML = C.TOOLS.filter((t) => t.group === '생성').map(toolBtn).join('');
    // 모델 목록
    renderModelOptions();
  }

  function renderModelOptions() {
    const sel = $('modelSelect');
    const custom = ls.get(LS.customModel);
    const opts = G.MODELS.slice();
    if (custom && !opts.some((m) => m.id === custom)) opts.push({ id: custom, label: custom + ' (직접 입력)' });
    sel.innerHTML = opts.map((m) => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join('') + '<option value="__custom">직접 입력…</option>';
    sel.value = ls.get(LS.model) || G.DEFAULT_MODEL;
    if (!sel.value) sel.value = G.DEFAULT_MODEL;
  }

  /* ───────────── Gemini 설정 ───────────── */
  const apiKey = () => (ls.get(LS.key) || '').trim();
  const model = () => ls.get(LS.model) || G.DEFAULT_MODEL;
  const geminiOn = () => !!apiKey() && ls.get(LS.on) !== '0';
  function setGeminiStatus(kind, text) {
    const el = $('geminiStatus');
    el.dataset.kind = kind;
    el.textContent = text;
  }
  function refreshGeminiStatus() {
    $('geminiToggle').checked = geminiOn();
    $('geminiToggle').disabled = !apiKey();
    if (!apiKey()) setGeminiStatus('off', '키 없음 · 내장 응답 모드');
    else if (!geminiOn()) setGeminiStatus('off', 'Gemini 꺼짐 · 내장 응답 모드');
    else setGeminiStatus('ready', 'Gemini 사용 (' + model() + ')');
    $('apiKey').value = apiKey() ? '••••••••••••' + apiKey().slice(-4) : '';
    $('apiKey').dataset.masked = apiKey() ? '1' : '';
  }
  function bindGemini() {
    $('apiKey').addEventListener('focus', (e) => { if (e.target.dataset.masked) { e.target.value = ''; e.target.dataset.masked = ''; } });
    $('btnSaveKey').addEventListener('click', () => {
      const v = $('apiKey').value.trim();
      if (!v || $('apiKey').dataset.masked) { setGeminiStatus('error', '키를 붙여 넣은 뒤 저장을 눌러 주세요'); return; }
      if (v.length < 20 || /\s/.test(v)) { setGeminiStatus('error', '키 형식이 이상해요. 다시 복사해 주세요'); return; }
      ls.set(LS.key, v); ls.set(LS.on, '1');
      refreshGeminiStatus();
      setGeminiStatus('ready', '키 저장됨 · Gemini 사용 (' + model() + ')');
    });
    $('btnDeleteKey').addEventListener('click', () => { ls.del(LS.key); ls.set(LS.on, '0'); refreshGeminiStatus(); setGeminiStatus('off', '키 삭제됨 · 내장 응답 모드'); });
    $('geminiToggle').addEventListener('change', (e) => { ls.set(LS.on, e.target.checked ? '1' : '0'); refreshGeminiStatus(); });
    $('modelSelect').addEventListener('change', (e) => {
      if (e.target.value === '__custom') {
        const name = (window.prompt('사용할 Gemini 모델 이름을 입력해 주세요 (예: gemini-3.8-flash)', model()) || '').trim();
        if (name && /^[a-z0-9.\-]+$/i.test(name)) { ls.set(LS.customModel, name); ls.set(LS.model, name); }
        renderModelOptions();
      } else ls.set(LS.model, e.target.value);
      refreshGeminiStatus();
    });
    $('btnTestKey').addEventListener('click', async () => {
      if (!apiKey()) { setGeminiStatus('error', '먼저 키를 저장해 주세요'); return; }
      setGeminiStatus('wait', '연결 확인 중…');
      try {
        const r = await G.generate({ apiKey: apiKey(), model: model(), systemText: '짧게 답하세요.', contents: [{ role: 'user', parts: [{ text: '연결 테스트입니다. "연결 성공"이라고만 답하세요.' }] }], maxOutputTokens: 256, timeoutMs: 20000 });
        setGeminiStatus('ok', '연결 성공 (' + r.model + ')');
      } catch (e) { setGeminiStatus('error', e.message); }
    });
  }

  /* ───────────── 얼굴 입력: 웹캠 / 시뮬레이션 ───────────── */
  function setFaceMsg(t) { $('faceMsg').textContent = t || ''; }
  function setMode(text) { $('faceMode').textContent = text; }

  async function startWebcam() {
    if (S.source === 'webcam') { stopWebcam(); return; }
    $('btnWebcam').disabled = true;
    setFaceMsg('카메라 권한을 허용해 주세요…');
    try {
      await F.startCamera(video);
    } catch (e) {
      $('btnWebcam').disabled = false;
      const n = e && e.name;
      if (n === 'NotAllowedError') setFaceMsg('카메라 권한이 거부됐어요. 주소창의 카메라 아이콘에서 허용하거나, 시뮬레이션으로 계속해 주세요.');
      else if (n === 'NotFoundError' || n === 'OverconstrainedError') setFaceMsg('카메라를 찾지 못했어요. 시뮬레이션으로도 모든 기능을 시연할 수 있어요.');
      else setFaceMsg((e && e.message) || '카메라를 켜지 못했어요. 시뮬레이션으로 계속해 주세요.');
      return;
    }
    try {
      await F.loadModel(setFaceMsg);
    } catch (e) {
      F.stopCamera(video);
      $('btnWebcam').disabled = false;
      setFaceMsg('얼굴 인식 모델을 불러오지 못했어요(인터넷 연결 확인). 시뮬레이션으로 계속할 수 있어요.');
      return;
    }
    S.source = 'webcam';
    S.smoother.reset(); S.trail = []; S.lastFaceAt = -99;
    $('btnWebcam').disabled = false;
    $('btnWebcam').textContent = '📷 웹캠 끄기';
    $('videoEmpty').classList.add('hidden');
    vface.classList.add('hidden');
    video.classList.remove('hidden'); overlay.classList.remove('hidden');
    setMode('웹캠 · ' + (F.delegate() || ''));
    markPresets(null);
    logEvent('source', '웹캠');
    setFaceMsg(S.baseline ? '웹캠이 켜졌어요. 저장된 무표정 기준선을 쓰고 있어요.' : '웹캠이 켜졌어요. 편한 무표정으로 "무표정 기준 잡기"를 먼저 눌러 주세요.');
  }
  function stopWebcam() {
    F.stopCamera(video);
    S.source = 'none'; S.probs = null; S.dom = null;
    $('btnWebcam').textContent = '📷 웹캠 켜기';
    $('videoEmpty').classList.remove('hidden');
    octx.clearRect(0, 0, overlay.width, overlay.height);
    setMode('꺼짐');
    setFaceMsg('웹캠을 껐어요.');
  }
  function enterSim(key) {
    if (S.source === 'webcam') { F.stopCamera(video); $('btnWebcam').textContent = '📷 웹캠 켜기'; }
    if (S.source !== 'sim') { S.smoother.reset(); S.trail = []; logEvent('source', '시뮬레이션'); }
    S.source = 'sim';
    setSimPreset(key || S.simKey || 'calm');
    $('videoEmpty').classList.add('hidden');
    video.classList.add('hidden'); overlay.classList.add('hidden');
    vface.classList.remove('hidden');
    setMode('시뮬레이션');
    $('chipLandmarks').textContent = '가상 얼굴';
    $('chipCalib').textContent = '기준선 불필요';
    setFaceMsg('시뮬레이션 중이에요. 프리셋을 누르면 가상 표정이 바뀌고, 같은 감정 모델로 계산해요.');
  }
  function setSimPreset(key) {
    S.simKey = key;
    S.simTarget = Object.assign(zeroDelta(), SIM_PRESETS[key] || {});
    markPresets(key);
  }
  function markPresets(key) {
    document.querySelectorAll('.js-preset').forEach((b) => b.classList.toggle('is-active', b.dataset.key === key));
  }

  function startCalibration() {
    if (S.source === 'sim') { setFaceMsg('시뮬레이션은 가상 표정이라 기준선이 필요 없어요.'); return; }
    if (S.source !== 'webcam') { setFaceMsg('먼저 웹캠을 켜 주세요.'); return; }
    S.calibrating = { until: performance.now() / 1000 + 2, samples: [] };
    $('chipCalib').textContent = '기준선 측정 중…';
    setFaceMsg('2초 동안 편한 무표정을 유지해 주세요…');
  }
  function finishCalibration() {
    const c = S.calibrating; S.calibrating = null;
    if (!c || c.samples.length < 10) { $('chipCalib').textContent = '기준선 실패'; setFaceMsg('얼굴이 잘 보이지 않아 기준선을 못 잡았어요. 정면을 보고 다시 눌러 주세요.'); return false; }
    S.baseline = E.averageFeatures(c.samples);
    ss.set(SS.base, JSON.stringify(S.baseline));
    S.smoother.reset();
    $('chipCalib').textContent = `기준선 보정 완료 (${c.samples.length}f)`;
    setFaceMsg(`무표정 기준선을 잡았어요 (${c.samples.length}프레임 평균). 이제 표정 변화를 기준선 대비로 읽어요.`);
    logEvent('calib', `${c.samples.length}프레임`);
    if (S.onCalibDone) { const fn = S.onCalibDone; S.onCalibDone = null; fn(); }
    return true;
  }

  /* 메인 루프 (requestAnimationFrame) */
  let loopErrorShown = false;
  function loop(nowMs) {
    try { step(nowMs); } catch (e) {
      if (!loopErrorShown) { loopErrorShown = true; console.warn('[스터디 하트] 프레임 처리 중 오류 (계속 진행):', e); }
    }
    requestAnimationFrame(loop);
  }
  function step(nowMs) {
    const t = nowMs / 1000;
    const dt = Math.min(0.2, t - (S.lastT || t));
    S.lastT = t;
    let raw = null;

    if (S.source === 'webcam' && F.isReady()) {
      const r = F.detect(video, nowMs);
      if (r === null) {
        if (t - S.lastFaceAt > 0.6) { octx.clearRect(0, 0, overlay.width, overlay.height); $('chipLandmarks').textContent = '얼굴을 찾는 중'; }
      } else if (r) {
        S.lastFaceAt = t;
        if (overlay.width !== video.videoWidth && video.videoWidth) { overlay.width = video.videoWidth; overlay.height = video.videoHeight; }
        const feats = E.extractFeatures(r.bsMap);
        if (S.calibrating) { S.calibrating.samples.push(feats); if (t >= S.calibrating.until) finishCalibration(); }
        const res = E.analyzeDelta(E.applyBaseline(feats, S.baseline), { sensitivity: S.sensitivity });
        S.delta = res.delta; raw = res.probs;
        octx.clearRect(0, 0, overlay.width, overlay.height);
        F.drawLandmarks(octx, r.landmarks, overlay.width, overlay.height, '#2F5BD3');
        $('chipLandmarks').textContent = r.landmarks.length + ' 랜드마크';
        S.frames++;
      }
    } else if (S.source === 'sim') {
      const k = 1 - Math.exp(-dt / 0.3);
      const d = {};
      for (const f of E.FEATURE_KEYS) {
        S.simDelta[f] += k * (S.simTarget[f] - S.simDelta[f]);
        d[f] = E.clamp(S.simDelta[f] + (Math.random() - 0.5) * 0.04, 0, 1);
      }
      const res = E.analyzeDelta(d, { sensitivity: 1 });
      S.delta = d; raw = res.probs; S.lastFaceAt = t; S.frames++;
      if (t - S.lastDraw > 1 / 30) { F.drawVirtualFace(vctx, d, vface.width, vface.height, '#2F5BD3'); S.lastDraw = t; }
    }

    if (raw) {
      S.probs = S.smoother.update(raw, t);
      S.va = E.toVA(S.probs);
      S.dom = E.dominant(S.probs);
      const last = S.trail[S.trail.length - 1];
      if (!last || t - last.t > 0.1) { S.trail.push({ v: S.va.v, a: S.va.a, t }); }
    }
    while (S.trail.length && t - S.trail[0].t > 6) S.trail.shift();

    if (t - S.fpsT >= 1) { S.fps = S.frames; S.frames = 0; S.fpsT = t; $('chipFps').textContent = S.fps + ' FPS'; }
    if (t - S.lastUI > 0.1) { renderLive(); S.lastUI = t; }
    drawRussell(t);
    if (t - S.lastSample >= 1) { S.lastSample = t; sample(); }
  }

  function faceSnapshot() {
    if (!S.probs || !S.dom) return null;
    if (performance.now() / 1000 - S.lastFaceAt > 2) return null;
    return { v: S.va.v, a: S.va.a, key: S.dom.key, name: S.dom.emotion.name, emoji: S.dom.emotion.emoji, confidence: S.dom.confidence, src: S.source, probs: S.probs.slice() };
  }

  /* ───────────── 실시간 표시 ───────────── */
  function renderLive() {
    const f = faceSnapshot();
    if (f) {
      $('stateEmoji').textContent = f.emoji;
      $('stateName').textContent = f.name;
      $('stateConf').textContent = (f.confidence * 100).toFixed(1) + '%';
      E.EMOTIONS.forEach((e, i) => { $('p-' + e.key).textContent = pct(f.probs[i]); $('pb-' + e.key).style.width = (f.probs[i] * 100).toFixed(1) + '%'; });
    } else {
      $('stateEmoji').textContent = '🙂';
      $('stateName').textContent = S.source === 'webcam' ? '얼굴을 찾는 중' : '대기 중';
      $('stateConf').textContent = '–';
    }
    BS_SHOW.forEach(([k]) => { const v = S.delta[k] || 0; $('bs-' + k).textContent = v.toFixed(2); $('bsb-' + k).style.width = (v * 100).toFixed(0) + '%'; });
    const { v, a } = S.va;
    $('vVal').textContent = fmt(v); $('aVal').textContent = fmt(a);
    setCenterBar($('vBar'), v); setCenterBar($('aBar'), a);
    const q = E.quadrant(v, a);
    $('quadTag').textContent = f ? `${q.name}: ${q.label} (${q.sign})` : '–';
    const te = $('toolEmo');
    if (te) te.textContent = E.BY_KEY[toolEmotionKey()].name;
  }
  function setCenterBar(el, x) {
    const w = Math.abs(x) * 50;
    el.style.width = w + '%';
    el.style.left = (x >= 0 ? 50 : 50 - w) + '%';
    el.style.background = x >= 0 ? 'var(--color-pen)' : 'var(--color-redpen)';
  }

  /* Russell 2D 평면 그리기 */
  function drawRussell(t) {
    if (t - (S.lastRussell || 0) < 1 / 30) return;
    S.lastRussell = t;
    const W = russell.width, H = russell.height, pad = 46, R = (W - pad * 2) / 2, cx = W / 2, cy = H / 2;
    const X = (v) => cx + v * R, Y = (a) => cy - a * R;
    const c = rctx;
    c.clearRect(0, 0, W, H);
    // 사분면 바탕
    const tint = [['rgba(224,161,0,0.07)', 1, -1], ['rgba(217,59,48,0.06)', -1, -1], ['rgba(47,111,224,0.07)', -1, 1], ['rgba(30,158,110,0.07)', 1, 1]];
    tint.forEach(([col, sx, sy]) => { c.fillStyle = col; c.fillRect(sx > 0 ? cx : cx - R, sy < 0 ? cy - R : cy, R, R); });
    // 모눈
    c.strokeStyle = '#E4EBF5'; c.lineWidth = 1;
    for (let i = -10; i <= 10; i++) {
      const p = cx + (i / 10) * R; c.beginPath(); c.moveTo(p, cy - R); c.lineTo(p, cy + R); c.stroke();
      const q = cy + (i / 10) * R; c.beginPath(); c.moveTo(cx - R, q); c.lineTo(cx + R, q); c.stroke();
    }
    // 원 (세기)
    c.setLineDash([4, 5]); c.strokeStyle = '#C5D0E3';
    [0.5, 1].forEach((r) => { c.beginPath(); c.arc(cx, cy, r * R, 0, Math.PI * 2); c.stroke(); });
    c.setLineDash([]);
    // 축
    c.strokeStyle = '#1E2A4A'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(cx - R - 8, cy); c.lineTo(cx + R + 8, cy); c.moveTo(cx, cy + R + 8); c.lineTo(cx, cy - R - 8); c.stroke();
    c.fillStyle = '#1E2A4A'; c.font = '600 13px Pretendard, system-ui, sans-serif'; c.textAlign = 'center';
    c.fillText('각성 +A', cx, pad - 18); c.fillText('이완 −A', cx, H - pad + 30);
    c.textAlign = 'left'; c.fillText('쾌 +V', cx + R - 28, cy - 8);
    c.textAlign = 'right'; c.fillText('불쾌 −V', cx - R + 44, cy - 8);
    // 사분면 이름
    c.font = '600 12.5px Pretendard, system-ui, sans-serif'; c.fillStyle = '#55607A';
    c.textAlign = 'left'; c.fillText('긴장 / 분노', cx - R + 8, cy - R + 18); c.fillText('우울 / 피로', cx - R + 8, cy + R - 10);
    c.textAlign = 'right'; c.fillText('기쁨 / 활력', cx + R - 8, cy - R + 18); c.fillText('평온 / 이완', cx + R - 8, cy + R - 10);
    // 감정 기준점
    c.font = '600 12px Pretendard, system-ui, sans-serif'; c.textAlign = 'center';
    E.EMOTIONS.forEach((e) => {
      c.fillStyle = e.color; c.beginPath(); c.arc(X(e.v), Y(e.a), 4.5, 0, Math.PI * 2); c.fill();
      c.fillText(e.short, X(e.v), Y(e.a) + (e.a >= 0 ? -10 : 18));
    });
    // 이동 궤적
    if (S.trail.length > 1) {
      for (let i = 1; i < S.trail.length; i++) {
        const p0 = S.trail[i - 1], p1 = S.trail[i];
        c.strokeStyle = `rgba(47,91,211,${0.1 + 0.8 * (i / S.trail.length)})`; c.lineWidth = 2.4;
        c.beginPath(); c.moveTo(X(p0.v), Y(p0.a)); c.lineTo(X(p1.v), Y(p1.a)); c.stroke();
      }
    }
    // 현재 위치
    if (faceSnapshot()) {
      const x = X(S.va.v), y = Y(S.va.a);
      c.fillStyle = 'rgba(255,231,102,0.85)'; c.beginPath(); c.arc(x, y, 17, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#2F5BD3'; c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 8, 0, Math.PI * 2); c.fill(); c.stroke();
    }
  }

  /* ───────────── 1초마다 기록 + 타임라인 ───────────── */
  let chart = null;
  function sample() {
    const f = faceSnapshot();
    if (!f) return;
    const s = { t: +nowSec().toFixed(1), at: Date.now(), src: f.src, emo: f.key, conf: +f.confidence.toFixed(3), v: +f.v.toFixed(3), a: +f.a.toFixed(3), p: f.probs.map((x) => +x.toFixed(3)), persona: S.persona };
    S.log.samples.push(s);
    if (chart) {
      chart.data.datasets[0].data.push({ x: s.t, y: s.v });
      chart.data.datasets[1].data.push({ x: s.t, y: s.a });
      if (chart.data.datasets[0].data.length > 900) { chart.data.datasets[0].data.shift(); chart.data.datasets[1].data.shift(); }
      chart.update('none');
    }
    $('logCount').textContent = '기록 ' + S.log.samples.length + '초';
    if (S.log.samples.length % 5 === 0) saveSoon();
  }
  function mmss(sec) { sec = Math.max(0, Math.round(sec)); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); }
  function buildChart() {
    if (!window.Chart) return;
    const ctx = $('timeline').getContext('2d');
    chart = new Chart(ctx, {
      type: 'line',
      data: {
        datasets: [
          { label: 'Valence (쾌 ↔ 불쾌)', data: [], borderColor: '#2F5BD3', backgroundColor: 'rgba(47,91,211,0.08)', borderWidth: 2.2, pointRadius: 0, tension: 0.3, fill: false },
          { label: 'Arousal (각성 ↔ 이완)', data: [], borderColor: '#EA7A1A', borderDash: [6, 4], borderWidth: 2, pointRadius: 0, tension: 0.3, fill: false },
          { type: 'scatter', label: '사건 (대화·도구·체크인)', data: [], pointStyle: 'rectRot', pointRadius: 6, pointHoverRadius: 8,
            pointBackgroundColor: (c) => { const ev = c.raw && c.raw.ev; return ev ? (EVENT_STYLE[ev.type] || {}).color || '#55607A' : '#55607A'; },
            borderColor: '#fff', borderWidth: 1 },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false, parsing: true,
        interaction: { mode: 'nearest', intersect: false },
        scales: {
          x: { type: 'linear', min: 0, title: { display: true, text: '세션 경과 시간' }, ticks: { callback: (v) => mmss(v), maxTicksLimit: 8 }, grid: { color: '#EEF2F8' } },
          y: { min: -1.05, max: 1.25, title: { display: true, text: '값 (−1 ~ +1)' }, ticks: { stepSize: 0.5, callback: (v) => (v > 1.01 ? '' : v) }, grid: { color: (c) => (c.tick.value === 0 ? '#9AA7BF' : '#EEF2F8') } },
        },
        plugins: {
          legend: { labels: { usePointStyle: true, boxWidth: 10, font: { family: 'Pretendard Variable, Pretendard, system-ui' } } },
          tooltip: {
            callbacks: {
              title: (items) => mmss(items[0].parsed.x),
              label: (item) => {
                if (item.datasetIndex === 2) { const ev = item.raw.ev; return `${ev.label}${ev.detail ? ': ' + ev.detail : ''}`; }
                return `${item.dataset.label.split(' ')[0]} ${fmt(item.parsed.y)}`;
              },
            },
          },
        },
      },
    });
    // 이전 기록 복원
    S.log.samples.slice(-900).forEach((s) => { chart.data.datasets[0].data.push({ x: s.t, y: s.v }); chart.data.datasets[1].data.push({ x: s.t, y: s.a }); });
    S.log.events.forEach((ev) => chart.data.datasets[2].data.push({ x: ev.t, y: 1.12, ev }));
    chart.update('none');
  }

  /* ───────────── 대화 ───────────── */
  const chatLog = $('chatLog');
  function scrollChat() { chatLog.scrollTop = chatLog.scrollHeight; }
  function personaBadge(key) { const p = E.PERSONAS[key] || E.PERSONAS.comfort; return `${p.icon} ${p.name}`; }
  function setPersona(key, why) {
    S.persona = key; S.personaWhy = why || '';
    $('personaBadge').textContent = personaBadge(key);
    $('personaBadge').dataset.persona = key;
    $('personaWhy').textContent = why ? '· ' + why : '';
  }
  function addUser(text, face, t) {
    const meta = [];
    if (face) meta.push(`표정 ${face.emoji} ${face.name} V ${fmt(face.v)} A ${fmt(face.a)}`); else meta.push('표정 없음');
    meta.push(`글 ${t.hits.length ? t.polarity + ' ' + fmt(t.valence) : '감정 단어 없음'}`);
    const el = document.createElement('div');
    el.className = 'msg msg-user';
    el.innerHTML = `<div class="msg-meta num">${esc(meta.join('  |  '))}</div><div class="msg-body">${esc(text)}</div>`;
    chatLog.appendChild(el); scrollChat();
  }
  function addAI(text, { source, model: mdl, error, persona } = {}) {
    const el = document.createElement('div');
    el.className = 'msg msg-ai';
    const src = source === 'gemini' ? `<span class="src src-gemini">Gemini 응답 · ${esc(mdl || '')}</span>` : `<span class="src src-builtin">내장 응답</span>`;
    const err = error ? `<div class="msg-err">Gemini를 쓰지 못해 내장 응답으로 대신했어요: ${esc(error)}</div>` : '';
    el.innerHTML = `<div class="msg-head"><span class="persona-mini" data-persona="${persona || S.persona}">${esc(personaBadge(persona || S.persona))}</span>${src}</div><div class="msg-body">${esc(text)}</div>${err}`;
    chatLog.appendChild(el); scrollChat();
  }
  function addCrisisCard() {
    const c = C.CRISIS;
    const el = document.createElement('div');
    el.className = 'msg crisis-card';
    el.setAttribute('role', 'alert');
    el.innerHTML = `<div class="font-bold">${esc(c.title)}</div><p class="mt-1">${esc(c.body)}</p>
      <ul class="mt-2 grid gap-1">
        <li>📞 자살예방상담전화 <a href="tel:109" class="font-bold">109</a> <span class="text-ink-soft">(24시간, 전화)</span></li>
        <li>💬 SNS 상담 <a href="https://www.129.go.kr/109/etc/madlan" target="_blank" rel="noopener" class="font-bold">마들랜</a> <span class="text-ink-soft">(마음을 들어주는 랜선친구, 24시간)</span></li>
      </ul><p class="mt-2 text-[13px]">${esc(c.footer)}</p>`;
    chatLog.appendChild(el); scrollChat();
  }
  let typingEl = null;
  function showTyping() { typingEl = document.createElement('div'); typingEl.className = 'msg msg-ai typing'; typingEl.innerHTML = '<span></span><span></span><span></span><span class="sr-only">AI가 답장을 쓰는 중</span>'; chatLog.appendChild(typingEl); scrollChat(); }
  function hideTyping() { if (typingEl) typingEl.remove(); typingEl = null; }
  function renderChips(list) {
    $('chips').innerHTML = (list || []).map((s) => `<button type="button" class="chip">${esc(s)}</button>`).join('');
  }

  function updateIncongPanel(t, face, inc) {
    const panel = $('incongPanel');
    panel.dataset.state = inc.state;
    $('incongState').textContent = inc.state === 'incongruent' ? '서로 달라요 (불일치)' : inc.state === 'congruent' ? '일치해요' : '판단 보류';
    $('incongReason').textContent = inc.reason;
    $('incongText').textContent = t.hits.length ? `${t.polarity} ${fmt(t.valence)} (${t.label})` : '감정 단어 없음';
    $('incongWords').textContent = L.explain(t);
    $('incongFace').textContent = face ? `${face.emoji} ${face.name} ${fmt(face.v)}` : '표정 없음';
    const gap = inc.gap || 0;
    $('incongGap').textContent = face && t.hits.length ? gap.toFixed(2) + ' / 2.00' : '–';
    $('incongGapBar').style.width = Math.min(100, (gap / 2) * 100) + '%';
    $('incongGapBar').style.left = '0';
    $('incongGapBar').style.background = inc.isIncongruent ? 'var(--color-redpen)' : 'var(--color-pen)';
  }

  function routineStepName() {
    if (S.routine.checkout) return '체크아웃';
    if (S.routine.tool) return '정서 전환 도구';
    if (S.routine.chat) return '대화';
    if (S.routine.checkin) return '체크인 직후';
    return '대화';
  }
  function currentContext() {
    const f = faceSnapshot();
    const inc = S.lastIncong;
    return G.buildContext({
      currentEmotion: f ? f.name : '표정 없음',
      confidence: f ? f.confidence : 0,
      smoothing: S.tau,
      valence: f ? f.v : (S.lastText ? S.lastText.valence : 0),
      arousal: f ? f.a : (S.lastText ? S.lastText.arousal : 0),
      isIncongruent: !!(inc && inc.isIncongruent),
      textEmotion: S.lastText ? (S.lastText.hits.length ? S.lastText.label : '감정 단어 없음') : '아직 없음',
      textValence: S.lastText && S.lastText.hits.length ? S.lastText.valence : null,
      persona: E.PERSONAS[S.persona].name,
      routineStep: routineStepName(),
    });
  }

  async function sendMessage(raw) {
    const text = String(raw || '').trim();
    if (!text || S.busy) return;
    S.busy = true;
    $('chatInput').value = '';
    const t = L.analyze(text);
    const face = faceSnapshot();
    const inc = E.checkIncongruence(t, face);
    S.lastText = t; S.lastIncong = inc;
    const pc = E.choosePersona({ v: face ? face.v : t.valence, a: face ? face.a : t.arousal, isIncongruent: inc.isIncongruent });
    if (S.personaMode === 'auto') setPersona(pc.key, pc.why); else setPersona(S.personaMode, '직접 고른 페르소나');
    updateIncongPanel(t, face, inc);
    addUser(text, face, t);
    S.chatUsers.push({ at: Date.now(), text: text.slice(0, 80), face: face ? face.name : null, textV: t.valence, inc: inc.isIncongruent });
    logEvent('chat', `글 ${t.hits.length ? fmt(t.valence) : '없음'} / 표정 ${face ? face.name : '없음'} / ${E.PERSONAS[S.persona].name}`);
    if (inc.isIncongruent) logEvent('incongruent', inc.reason);
    markRoutine('chat');
    if (t.crisis) { addCrisisCard(); logEvent('crisis', '안내 카드 표시'); }

    const ctx = currentContext();
    const sys = G.fill(G.CHAT_TEMPLATE, ctx);
    S.lastCtx = ctx;
    S.lastPromptAt = Date.now();
    renderPrompt(true);
    S.history.push({ role: 'user', parts: [{ text }] });
    if (S.history.length > 16) S.history = S.history.slice(-16);
    while (S.history.length && S.history[0].role !== 'user') S.history.shift();

    showTyping();
    let result = null, source = 'builtin', error = null, mdl = null;
    if (geminiOn()) {
      try {
        const r = await G.generate({ apiKey: apiKey(), model: model(), systemText: sys, contents: S.history });
        result = G.parseChat(r.text); source = 'gemini'; mdl = r.model;
        setGeminiStatus('ok', 'Gemini 응답 받음 (' + r.model + ')');
      } catch (e) { error = e.message; setGeminiStatus('error', e.message); }
    } else {
      await new Promise((r) => setTimeout(r, 450));
    }
    if (!result) result = C.builtinReply({ persona: S.persona, emotionKey: face ? face.key : (t.category || 'calm'), incong: inc, text: t, crisis: t.crisis });
    if (!result.suggestions || !result.suggestions.length) result.suggestions = (inc.isIncongruent ? C.SUGGESTIONS.incongruent : C.SUGGESTIONS[S.persona]).slice();
    S.history.push({ role: 'model', parts: [{ text: result.reply }] });
    hideTyping();
    addAI(result.reply, { source, model: mdl, error, persona: S.persona });
    renderChips(result.suggestions);
    setRecommendedTool(result.tool);
    S.busy = false;
  }

  /* ───────────── System Prompt 뷰어 ───────────── */
  function renderPrompt(force) {
    const view = $('promptView');
    if (!force && document.activeElement === view) return;
    // 메시지를 보낸 뒤에는 '실제로 Gemini에 보낸' 프롬프트를 고정해서 보여 준다
    const ctx = S.lastCtx || currentContext();
    view.innerHTML = G.renderHTML(G.CHAT_TEMPLATE, ctx);
    $('ctxVars').innerHTML = G.KEY_VARS.map((k) => `<span class="var-chip"><code>${k}</code> = <b class="num">${esc(ctx[k])}</b></span>`).join('');
    $('promptNote').textContent = S.lastPromptAt ? clock(S.lastPromptAt) + '에 마지막 메시지와 함께 실제로 보낸 프롬프트예요' : '아직 보낸 메시지가 없어 지금 상태로 미리 보여 줘요';
  }

  /* ───────────── 정서 전환 도구 ───────────── */
  function toolEmotionKey() {
    const f = faceSnapshot();
    if (f) return f.key;
    if (S.lastText && S.lastText.category) return S.lastText.category;
    return 'calm';
  }
  function setRecommendedTool(id) {
    S.recTool = id && id !== 'none' ? id : null;
    document.querySelectorAll('.tool-btn').forEach((b) => b.classList.toggle('is-rec', b.dataset.tool === S.recTool));
    const tool = C.TOOLS.find((x) => x.id === S.recTool);
    $('toolHint').textContent = tool ? 'AI 추천: ' + tool.name : '지금 감정에 맞춰 바뀌어요';
  }
  function toolHead(tool, emo, sourceLabel) {
    return `<div class="flex flex-wrap items-center gap-2"><h3 class="text-lg font-bold">${tool.icon} ${tool.name}</h3><span class="tag">기준 감정: ${emo.emoji} ${emo.name}</span>${sourceLabel ? sourceLabel : ''}</div>`;
  }
  const srcLabel = (source, err) => source === 'gemini' ? '<span class="src src-gemini">Gemini 생성</span>' : `<span class="src src-builtin">내장 문구</span>${err ? `<span class="text-[12px] text-redpen">Gemini 오류: ${esc(err)}</span>` : ''}`;

  async function geminiTool(kind, extra = {}) {
    if (!geminiOn()) return { data: null, error: null };
    const ctx = Object.assign(currentContext(), extra);
    const sys = G.fill(G.TOOL_TEMPLATES[kind], ctx);
    try {
      const r = await G.generate({ apiKey: apiKey(), model: model(), systemText: sys, contents: [{ role: 'user', parts: [{ text: '지금 상태에 맞춰 작성해 주세요.' }] }], maxOutputTokens: 1024 });
      return { data: G.parseJSON(r.text), error: null };
    } catch (e) { return { data: null, error: e.message }; }
  }

  async function runTool(id) {
    const tool = C.TOOLS.find((x) => x.id === id);
    if (!tool) return;
    stopBreath();
    const key = toolEmotionKey();
    const emo = E.BY_KEY[key];
    const out = $('toolOut');
    document.querySelectorAll('.tool-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.tool === id));
    S.toolsUsed.push({ id, at: Date.now(), emo: key });
    logEvent('tool', `${tool.name} (${emo.name})`);
    markRoutine('tool');

    if (id === 'music') {
      const plan = C.isoPlaylist(key);
      out.innerHTML = toolHead(tool, emo) + `<p class="mt-2 text-[14px]">동질성(ISO) 원리: 처음에는 지금 기분과 비슷한 곡으로 마음을 맞추고, 점점 목표 기분의 곡으로 옮겨 가요.</p>
        <p class="mt-1 font-semibold">${esc(plan.goal)}</p>
        <ol class="iso-list mt-2">${plan.steps.map((s) => `<li><span class="step-no">${s.step}</span><div><div class="font-semibold">${esc(s.title)}</div><div class="text-[13px] text-ink-soft">${esc(s.mood)} 분위기</div></div><a class="btn btn-sm ml-auto" href="${s.url}" target="_blank" rel="noopener">유튜브에서 찾기</a></li>`).join('')}</ol>
        <p class="mt-2 text-[13px] text-ink-soft">모두 저작권이 끝난 클래식 곡이에요. 공부를 다시 시작할 때는 <a href="${plan.lofi}" target="_blank" rel="noopener" class="underline">가사 없는 lo-fi 음악</a>도 좋아요.</p>`;
    } else if (id === 'food') {
      const list = C.FOOD[key] || C.FOOD.calm;
      out.innerHTML = toolHead(tool, emo) + `<ul class="food-list mt-3">${list.map((f) => `<li><b>${esc(f.name)}</b><span class="text-ink-soft"> — ${esc(f.why)}</span></li>`).join('')}</ul><p class="mt-3 text-[13px] text-ink-soft">${esc(C.FOOD_NOTE)}</p>`;
    } else if (id === 'color') {
      const col = C.COLORS[key] || C.COLORS.calm;
      out.innerHTML = toolHead(tool, emo) + `<div class="mt-3 flex flex-wrap items-center gap-4"><div class="swatch" style="background:${col.hex}"></div><div><div class="text-lg font-bold">${esc(col.name)} <span class="num text-[13px] text-ink-soft">${col.hex}</span></div><p class="text-[14px]">${esc(col.why)}</p><button type="button" class="btn btn-primary mt-2" id="btnColorStart">1분 컬러 휴식 시작</button></div></div><p class="mt-3 text-[13px] text-ink-soft">색이 주는 느낌은 사람마다 달라요. 기분 전환을 위한 가벼운 제안으로 써 주세요.</p>`;
      $('btnColorStart').addEventListener('click', () => startColorRest(col));
    } else if (id === 'phrase') {
      out.innerHTML = toolHead(tool, emo) + '<p class="mt-3 text-ink-soft">처방전을 쓰는 중…</p>';
      const { data, error } = await geminiTool('phrase');
      const ok = data && data.empathy && data.reframe && data.action;
      const p = ok ? data : C.pick(C.PHRASES[key] || C.PHRASES.calm);
      out.innerHTML = toolHead(tool, emo, srcLabel(ok ? 'gemini' : 'builtin', error)) + `<div class="rx mt-3"><div class="rx-title font-hand">마음 처방전</div>
        <dl><dt>공감</dt><dd>${esc(p.empathy)}</dd><dt>다르게 보기</dt><dd>${esc(p.reframe)}</dd><dt>지금 할 일</dt><dd>${esc(p.action)}</dd></dl>
        <div class="rx-foot">처방: 스터디 하트 · 대상 감정 ${esc(emo.name)}</div></div>`;
    } else if (id === 'poem') {
      out.innerHTML = toolHead(tool, emo) + '<p class="mt-3 text-ink-soft">시를 쓰는 중…</p>';
      const { data, error } = await geminiTool('poem');
      const ok = data && data.title && Array.isArray(data.lines) && data.lines.length >= 3;
      const p = ok ? data : C.pick(C.POEMS[key] || C.POEMS.calm);
      out.innerHTML = toolHead(tool, emo, srcLabel(ok ? 'gemini' : 'builtin', error)) + `<div class="poem mt-3"><div class="font-hand text-3xl font-bold">${esc(p.title)}</div><div class="font-hand mt-2 text-2xl leading-snug">${p.lines.slice(0, 8).map(esc).join('<br>')}</div></div>`;
    } else if (id === 'diary') {
      out.innerHTML = toolHead(tool, emo) + '<p class="mt-3 text-ink-soft">일기를 정리하는 중…</p>';
      const summary = sessionSummary();
      const { data, error } = await geminiTool('diary', { sessionSummary: summary });
      const ok = data && data.title && data.body;
      const d = ok ? data : builtinDiary();
      out.innerHTML = toolHead(tool, emo, srcLabel(ok ? 'gemini' : 'builtin', error)) + `<div class="diary mt-3"><div class="text-[13px] text-ink-soft">${new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}</div><div class="mt-1 text-lg font-bold">${esc(d.title)}</div><p class="mt-2 whitespace-pre-line leading-relaxed">${esc(d.body)}</p></div>
        <div class="mt-2 flex gap-2"><button type="button" class="btn btn-sm" id="btnDiaryCopy">일기 복사</button><button type="button" class="btn btn-sm" id="btnDiarySave">텍스트로 저장</button></div>
        <details class="mt-2 text-[12.5px] text-ink-soft"><summary class="cursor-pointer">일기에 쓴 세션 기록 보기</summary><pre class="whitespace-pre-wrap">${esc(summary)}</pre></details>`;
      const textAll = d.title + '\n\n' + d.body;
      $('btnDiaryCopy').addEventListener('click', () => copyText(textAll, $('btnDiaryCopy')));
      $('btnDiarySave').addEventListener('click', () => download('감정일기-' + stamp() + '.txt', textAll, 'text/plain'));
    } else if (id === 'breath') {
      renderBreath(tool, emo);
    }
  }

  function startColorRest(col) {
    const ov = $('colorOverlay');
    ov.style.setProperty('--rest', col.hex);
    $('colorName').textContent = `${col.name} (${col.hex}) — ${col.why}`;
    ov.classList.remove('hidden');
    $('btnColorClose').focus();
    let left = 60;
    $('colorCount').textContent = left;
    logEvent('tool', '1분 컬러 휴식 시작');
    clearInterval(S.colorTimer);
    S.colorTimer = setInterval(() => { left--; $('colorCount').textContent = left; if (left <= 0) stopColorRest(true); }, 1000);
  }
  function stopColorRest(done) {
    clearInterval(S.colorTimer); S.colorTimer = null;
    $('colorOverlay').classList.add('hidden');
    if (done) logEvent('tool', '1분 컬러 휴식 완료');
  }

  function renderBreath(tool, emo) {
    const B = C.BREATH;
    $('toolOut').innerHTML = toolHead(tool, emo) + `<div class="breath mt-3"><div class="breath-circle" id="breathCircle"><span id="breathPhase">준비</span><b class="num" id="breathCount">4-7-8</b></div>
      <div><p class="text-[14px]">4초 들이쉬고, 7초 멈추고, 8초 내쉬기를 ${B.cycles}번 반복해요 (약 1분).</p><p id="breathCycle" class="num mt-1 font-semibold">0 / ${B.cycles}회</p>
      <div class="mt-2 flex gap-2"><button type="button" class="btn btn-primary" id="btnBreathStart">시작</button><button type="button" class="btn" id="btnBreathStop">멈추기</button></div>
      <p class="mt-2 text-[13px] text-ink-soft">${esc(B.note)}</p></div></div>`;
    $('btnBreathStart').addEventListener('click', startBreath);
    $('btnBreathStop').addEventListener('click', () => stopBreath(true));
  }
  function startBreath() {
    stopBreath();
    const B = C.BREATH;
    const seq = [];
    for (let c = 0; c < B.cycles; c++) B.phases.forEach((p) => seq.push(Object.assign({ cycle: c + 1 }, p)));
    let i = 0, left = 0;
    const circle = $('breathCircle');
    const next = () => {
      if (i >= seq.length) { stopBreath(); $('breathPhase').textContent = '잘했어요'; $('breathCount').textContent = '완료'; logEvent('tool', '4-7-8 호흡 완료'); return; }
      const p = seq[i++]; left = p.sec;
      circle.dataset.phase = p.key;
      circle.style.transitionDuration = p.sec + 's';
      $('breathPhase').textContent = p.label;
      $('breathCount').textContent = left;
      $('breathCycle').textContent = p.cycle + ' / ' + B.cycles + '회';
    };
    next();
    logEvent('tool', '4-7-8 호흡 시작');
    S.breath = setInterval(() => { left--; if (left <= 0) next(); else $('breathCount').textContent = left; }, 1000);
  }
  function stopBreath(byUser) {
    if (S.breath) { clearInterval(S.breath); S.breath = null; if (byUser) logEvent('tool', '4-7-8 호흡 중단'); }
    const c = $('breathCircle'); if (c) c.dataset.phase = '';
  }

  /* 세션 요약 (감정 일기·리포트용) */
  function emotionShare() {
    const cnt = {}; S.log.samples.forEach((s) => { cnt[s.emo] = (cnt[s.emo] || 0) + 1; });
    const total = S.log.samples.length || 1;
    return Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ key: k, name: E.BY_KEY[k].name, share: n / total }));
  }
  function sessionSummary() {
    const lines = [];
    const mins = Math.max(1, Math.round(nowSec() / 60));
    lines.push(`- 세션 길이: 약 ${mins}분, 표정 기록 ${S.log.samples.length}초`);
    const share = emotionShare();
    if (share.length) lines.push('- 표정 감정 비율: ' + share.slice(0, 3).map((x) => `${x.name} ${pct(x.share)}`).join(', '));
    if (S.routine.checkin) lines.push(`- 체크인: 표정 ${S.routine.checkin.face.name}(V ${fmt(S.routine.checkin.face.v)}, A ${fmt(S.routine.checkin.face.a)})${S.routine.checkin.self ? ', 스스로 고른 기분 ' + E.BY_KEY[S.routine.checkin.self].name : ''}`);
    if (S.routine.checkout) lines.push(`- 체크아웃: 표정 ${S.routine.checkout.face.name}(V ${fmt(S.routine.checkout.face.v)}, A ${fmt(S.routine.checkout.face.a)})${S.routine.checkout.self ? ', 스스로 고른 기분 ' + E.BY_KEY[S.routine.checkout.self].name : ''}`);
    const incN = S.chatUsers.filter((c) => c.inc).length;
    lines.push(`- 대화 ${S.chatUsers.length}번, 말과 표정 불일치 감지 ${incN}번`);
    if (S.chatUsers.length) lines.push('- 내가 한 말(최근 3개): ' + S.chatUsers.slice(-3).map((c) => `"${c.text}"`).join(' / '));
    const tools = [...new Set(S.toolsUsed.map((x) => C.TOOLS.find((t) => t.id === x.id).name))];
    lines.push('- 사용한 정서 전환 도구: ' + (tools.length ? tools.join(', ') : '없음'));
    return lines.join('\n');
  }
  function builtinDiary() {
    const share = emotionShare();
    const main = share[0] ? share[0].name : '평온함';
    const tools = [...new Set(S.toolsUsed.map((x) => C.TOOLS.find((t) => t.id === x.id).name))];
    const incN = S.chatUsers.filter((c) => c.inc).length;
    let body = `오늘 쉬는 시간에 스터디 하트로 내 마음을 들여다봤다. 표정에서는 ${main}이(가) 가장 많이 읽혔다.`;
    if (S.chatUsers.length) body += ` AI와 ${S.chatUsers.length}번 이야기를 나눴고${incN ? `, 말과 표정이 다르다는 걸 ${incN}번 알아챘다` : ''}.`;
    if (tools.length) body += ` ${tools.join(', ')}을(를) 해 보면서 잠깐 숨을 골랐다.`;
    if (S.routine.checkin && S.routine.checkout) {
      const dv = S.routine.checkout.face.v - S.routine.checkin.face.v;
      body += dv > 0.05 ? ' 쉬기 전보다 기분이 조금 더 가벼워졌다.' : dv < -0.05 ? ' 아직 마음이 무겁지만, 들여다본 것만으로도 의미가 있었다.' : ' 기분은 비슷했지만 차분히 정리할 수 있었다.';
    }
    body += ' 다음 공부 블록은 딱 하나만 해내는 걸 목표로 하자.';
    return { title: `${main}이(가) 머문 쉬는 시간`, body };
  }

  /* ───────────── 루틴: 체크인 / 체크아웃 / 타이머 ───────────── */
  function markRoutine(step) {
    if (step === 'chat') S.routine.chat = true;
    if (step === 'tool') S.routine.tool = true;
    renderRoutine();
  }
  function renderRoutine() {
    const done = { checkin: !!S.routine.checkin, chat: S.routine.chat, tool: S.routine.tool, checkout: !!S.routine.checkout };
    const order = ['checkin', 'chat', 'tool', 'checkout'];
    const cur = order.find((k) => !done[k]);
    document.querySelectorAll('#routineSteps li').forEach((li) => {
      li.classList.toggle('is-done', !!done[li.dataset.step]);
      li.classList.toggle('is-current', li.dataset.step === cur);
    });
  }
  function needFace() {
    const f = faceSnapshot();
    if (!f) { setFaceMsg('먼저 웹캠을 켜거나 시뮬레이션을 눌러 주세요.'); $('videoBox').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    return f;
  }
  function askSelf(kind) {
    S.pendingSelf = kind;
    const sec = $('self-title').closest('section');
    sec.classList.add('is-asking');
    $('self-title').textContent = kind === 'checkin' ? '체크인: 지금 내 기분은?' : '체크아웃: 지금 내 기분은?';
    sec.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function doCheckin() {
    const go = () => {
      const f = needFace(); if (!f) return;
      S.routine = { checkin: { at: Date.now(), t: nowSec(), face: f, self: null }, chat: false, tool: false, checkout: null };
      logEvent('checkin', `${f.name} V ${fmt(f.v)} A ${fmt(f.a)}`);
      renderRoutine(); renderReport();
      if (!S.timer.end) startTimer();
      askSelf('checkin');
    };
    if (S.source === 'webcam' && !S.baseline) { S.onCalibDone = go; startCalibration(); return; }
    go();
  }
  function doCheckout() {
    if (!S.routine.checkin) { setFaceMsg('체크인을 먼저 해 주세요.'); $('btnCheckin').focus(); return; }
    const f = needFace(); if (!f) return;
    S.routine.checkout = { at: Date.now(), t: nowSec(), face: f, self: null };
    logEvent('checkout', `${f.name} V ${fmt(f.v)} A ${fmt(f.a)}`);
    stopTimer(false);
    renderRoutine(); renderReport();
    askSelf('checkout');
    $('report').closest('section').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function startTimer() {
    stopTimer(false);
    S.timer.end = Date.now() + 5 * 60 * 1000; S.timer.done = false;
    $('btnTimer').textContent = '타이머 멈춤';
    $('breakTimer').classList.remove('is-over');
    const tick = () => {
      const left = (S.timer.end - Date.now()) / 1000;
      $('breakTimer').textContent = mmss(left);
      if (left <= 0) {
        stopTimer(true);
        $('breakTimer').textContent = '00:00';
        $('breakTimer').classList.add('is-over');
        setFaceMsg('쉬는 시간 5분이 끝났어요. 체크아웃으로 전후 변화를 확인해 볼까요?');
      }
    };
    tick();
    S.timer.id = setInterval(tick, 500);
  }
  function stopTimer(done) {
    clearInterval(S.timer.id); S.timer.id = null;
    if (!done) S.timer.end = null;
    S.timer.done = !!done;
    $('btnTimer').textContent = done ? '타이머 다시' : '타이머 시작';
  }
  function renderReport() {
    const ci = S.routine.checkin, co = S.routine.checkout;
    const box = $('report');
    $('reportTag').textContent = co ? '완료' : ci ? '체크인 완료 · 진행 중' : '체크인 전';
    if (!ci) { box.innerHTML = '<p class="text-ink-soft">루틴의 <b>체크인</b>으로 시작하고 <b>체크아웃</b>으로 마치면, 쉬는 시간 전후의 감정 변화를 비교해 드려요.</p>'; return; }
    const col = (r, title) => r ? `<div class="rep-col"><div class="mini-label">${title} <span class="num">${clock(r.at)}</span></div><div class="text-lg font-bold">${r.face.emoji} ${esc(r.face.name)}</div><div class="num text-[13px]">V ${fmt(r.face.v)}  A ${fmt(r.face.a)}</div><div class="text-[13px]">내가 고른 기분: ${r.self ? E.BY_KEY[r.self].emoji + ' ' + E.BY_KEY[r.self].name : '<span class="text-ink-soft">아직</span>'}</div></div>` : `<div class="rep-col is-empty"><div class="mini-label">${title}</div><p class="text-[13px] text-ink-soft">대화와 도구를 써 본 뒤 체크아웃을 눌러 주세요.</p></div>`;
    let html = `<div class="rep-grid">${col(ci, '체크인')}${col(co, '체크아웃')}</div>`;
    if (co) {
      const dv = co.face.v - ci.face.v, da = co.face.a - ci.face.a;
      const vTxt = dv > 0.05 ? `기분이 ${fmt(dv)} 만큼 더 긍정적으로 바뀌었어요` : dv < -0.05 ? `기분이 ${fmt(dv)} 만큼 내려갔어요. 오늘은 무리하지 말고 일찍 쉬는 것도 방법이에요` : '기분은 거의 그대로예요';
      const aTxt = da < -0.05 ? `긴장(각성)이 ${fmt(da)} 만큼 풀렸어요` : da > 0.05 ? `에너지(각성)가 ${fmt(da)} 만큼 올라갔어요` : '긴장 정도는 비슷해요';
      const tools = [...new Set(S.toolsUsed.filter((x) => x.at >= ci.at).map((x) => C.TOOLS.find((t) => t.id === x.id).name))];
      const chats = S.chatUsers.filter((c) => c.at >= ci.at);
      const incN = chats.filter((c) => c.inc).length;
      const rep = S.selfReports.filter((r) => r.at >= ci.at && r.model);
      const agree = rep.filter((r) => r.match).length;
      html += `<div class="rep-delta mt-3"><div><span class="mini-label">ΔValence</span> <b class="num ${dv >= 0 ? 'text-pen' : 'text-redpen'}">${fmt(dv)}</b></div><div><span class="mini-label">ΔArousal</span> <b class="num">${fmt(da)}</b></div></div>
        <ul class="rep-list mt-2"><li>${vTxt}.</li><li>${aTxt}.</li><li>대화 ${chats.length}번, 불일치 감지 ${incN}번</li><li>사용한 도구: ${tools.length ? esc(tools.join(', ')) : '없음'}</li><li>표정 인식과 내 기분 일치: ${rep.length ? `${agree}/${rep.length}` : '기록 없음'}</li></ul>
        <button type="button" class="btn btn-sm mt-2" id="btnReportDiary">감정 일기로 정리하기</button>`;
    }
    box.innerHTML = html;
    const b = $('btnReportDiary');
    if (b) b.addEventListener('click', () => { runTool('diary'); $('toolsPanel').scrollIntoView({ behavior: 'smooth' }); });
  }

  /* ───────────── 자기 보고 ───────────── */
  function selfReport(key) {
    const f = faceSnapshot();
    const r = { at: Date.now(), self: key, model: f ? f.key : null, conf: f ? f.confidence : null, match: f ? f.key === key : null, kind: S.pendingSelf || 'free' };
    S.selfReports.push(r);
    logEvent('self', `나: ${E.BY_KEY[key].name} / 모델: ${f ? f.name : '없음'}${f ? (r.match ? ' (일치)' : ' (불일치)') : ''}`);
    if (S.pendingSelf && S.routine[S.pendingSelf]) S.routine[S.pendingSelf].self = key;
    S.pendingSelf = null;
    const sec = $('self-title').closest('section');
    sec.classList.remove('is-asking');
    $('self-title').textContent = '지금 내 기분은?';
    renderSelf(); renderReport(); saveSoon();
  }
  function renderSelf() {
    const withModel = S.selfReports.filter((r) => r.model);
    const ok = withModel.filter((r) => r.match).length;
    $('agreeTag').textContent = `일치 ${ok}/${withModel.length}` + (withModel.length ? ` (${Math.round((ok / withModel.length) * 100)}%)` : '');
    $('selfList').innerHTML = S.selfReports.slice(-5).reverse().map((r) => {
      const me = E.BY_KEY[r.self], md = r.model ? E.BY_KEY[r.model] : null;
      const mark = r.match === null ? '<span class="text-ink-soft">표정 없음</span>' : r.match ? '<b class="text-ok">일치</b>' : '<b class="text-redpen">불일치</b>';
      const kind = r.kind === 'checkin' ? '체크인' : r.kind === 'checkout' ? '체크아웃' : '';
      return `<li><span class="num text-ink-soft">${clock(r.at)}</span>${kind ? `<span class="tag">${kind}</span>` : ''}<span>나 ${me.emoji} ${me.name}</span><span class="text-ink-soft">/</span><span>모델 ${md ? `${md.emoji} ${md.name} ${pct(r.conf)}` : '–'}</span><span class="ml-auto">${mark}</span></li>`;
    }).join('') || '<li class="text-ink-soft">아직 기록이 없어요.</li>';
  }

  /* ───────────── 음성 입력 (Web Speech API) ───────────── */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, recOn = false;
  function setMic(on, msg) {
    recOn = on;
    $('btnMic').classList.toggle('is-on', on);
    $('btnMic').setAttribute('aria-pressed', on ? 'true' : 'false');
    $('btnMic').textContent = on ? '⏺ 듣는 중' : '🎙️ 음성';
    $('micStatus').textContent = msg || '';
  }
  function startMic() {
    if (!SR) { $('micStatus').textContent = '이 브라우저는 음성 입력을 지원하지 않아요 (Chrome·Edge 권장).'; return; }
    rec = new SR();
    rec.lang = 'ko-KR'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    const base = $('chatInput').value ? $('chatInput').value + ' ' : '';
    rec.onresult = (e) => {
      let txt = '';
      for (let i = 0; i < e.results.length; i++) txt += e.results[i][0].transcript;
      $('chatInput').value = base + txt;
    };
    rec.onerror = (e) => {
      const m = e.error === 'not-allowed' ? '마이크 권한이 막혀 있어요. 주소창에서 마이크를 허용해 주세요.' : e.error === 'no-speech' ? '말소리가 들리지 않았어요. 다시 눌러 말해 주세요.' : e.error === 'network' ? '음성 인식 서버에 연결하지 못했어요.' : '음성 인식 오류: ' + e.error;
      setMic(false, m);
    };
    rec.onend = () => { if (recOn) setMic(false, $('chatInput').value ? '받아 적었어요. 확인한 뒤 보내기를 눌러 주세요.' : ''); };
    try { rec.start(); setMic(true, '🔴 듣는 중… 다 말하면 자동으로 멈추고, 다시 누르면 바로 멈춰요.'); logEvent('voice', '음성 입력 사용'); }
    catch (e) { setMic(false, '음성 입력을 시작하지 못했어요.'); }
  }
  function toggleMic() {
    if (recOn) { try { rec.stop(); } catch (e) { /* noop */ } setMic(false, '음성 입력을 멈췄어요.'); return; }
    if (!SR) { $('micStatus').textContent = '이 브라우저는 음성 입력을 지원하지 않아요 (Chrome·Edge 권장).'; return; }
    if (ls.get(LS.mic) === '1') { startMic(); return; }
    const dlg = $('micDialog');
    if (!dlg.showModal) { if (window.confirm('Chrome은 음성을 Google 서버로 보내 글자로 바꿀 수 있어요. 켤까요?')) { ls.set(LS.mic, '1'); startMic(); } return; }
    dlg.returnValue = '';
    dlg.showModal();
    dlg.addEventListener('close', function once() { dlg.removeEventListener('close', once); if (dlg.returnValue === 'yes') { ls.set(LS.mic, '1'); startMic(); } }, { once: true });
  }

  /* ───────────── CSV / 초기화 / 유틸 ───────────── */
  function stamp() { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; }
  function download(name, text, type) {
    const blob = new Blob(['﻿' + text], { type: type + ';charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function copyText(text, btn) {
    const done = () => { if (btn) { const o = btn.textContent; btn.textContent = '복사했어요'; setTimeout(() => { btn.textContent = o; }, 1500); } };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done)); else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { /* noop */ } ta.remove(); }
  function exportCSV() {
    const head = ['시각', '경과초', '종류', '입력원', '감정', '확률', 'valence', 'arousal', ...E.EMOTIONS.map((e) => 'p_' + e.short), '페르소나', '사건', '상세'];
    const rows = [];
    S.log.samples.forEach((s) => rows.push([new Date(s.at).toISOString(), s.t, 'sample', s.src, E.BY_KEY[s.emo].name, s.conf, s.v, s.a, ...s.p, E.PERSONAS[s.persona] ? E.PERSONAS[s.persona].name : '', '', '']));
    S.log.events.forEach((ev) => rows.push([new Date(ev.at).toISOString(), ev.t, 'event', '', '', '', '', '', ...E.EMOTIONS.map(() => ''), '', ev.label, ev.detail]));
    rows.sort((a, b) => a[1] - b[1]);
    const cell = (x) => { const s = String(x === null || x === undefined ? '' : x); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
    download('study-heart-log-' + stamp() + '.csv', csv, 'text/csv');
    if (!rows.length) setFaceMsg('아직 기록이 없어 머리글만 저장했어요. 웹캠이나 시뮬레이션을 켜면 1초마다 기록돼요.');
  }
  function resetSession() {
    if (!window.confirm('감정 기록, 대화, 루틴, 자기 보고를 모두 지울까요? (API 키는 그대로 남아요)')) return;
    ss.del(SS.log); ss.del(SS.base);
    S.t0 = Date.now(); S.log = { samples: [], events: [] }; S.selfReports = []; S.toolsUsed = []; S.chatUsers = [];
    S.history = []; S.lastText = null; S.lastIncong = null; S.lastPromptAt = null; S.lastCtx = null; S.baseline = null; S.trail = [];
    S.routine = { checkin: null, chat: false, tool: false, checkout: null }; S.pendingSelf = null;
    stopTimer(false); $('breakTimer').textContent = '05:00'; $('breakTimer').classList.remove('is-over');
    if (chart) { chart.data.datasets.forEach((d) => { d.data = []; }); chart.update('none'); }
    chatLog.innerHTML = ''; greet();
    $('chipCalib').textContent = S.source === 'sim' ? '기준선 불필요' : '기준선 없음';
    $('logCount').textContent = '기록 0초';
    $('incongPanel').dataset.state = 'unknown';
    $('incongState').textContent = '판단 보류'; $('incongReason').textContent = '메시지를 보내면 글의 감정과 표정의 감정을 비교해요.';
    ['incongText', 'incongWords', 'incongFace', 'incongGap'].forEach((id) => { $(id).textContent = '–'; });
    $('toolOut').innerHTML = '<p class="text-ink-soft">도구를 누르면 지금 감정에 맞춘 결과가 여기에 나와요.</p>';
    setRecommendedTool(null); renderRoutine(); renderReport(); renderSelf(); renderPrompt(true);
  }
  function greet() {
    addAI('안녕하세요, 스터디 하트예요. 공부하느라 수고 많았어요. 지금 기분을 편하게 말해 주세요. 표정과 말을 함께 보고, 지금 마음에 맞는 말투로 대답할게요.', { source: 'builtin', persona: 'comfort' });
    renderChips(C.SUGGESTIONS.start);
  }

  function restore() {
    try {
      const raw = ss.get(SS.log);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && d.t0) { S.t0 = d.t0; S.log.samples = d.samples || []; S.log.events = d.events || []; S.selfReports = d.selfReports || []; }
      }
      const b = ss.get(SS.base);
      if (b) { S.baseline = JSON.parse(b); $('chipCalib').textContent = '기준선 보정 완료 (저장됨)'; }
    } catch (e) { /* 손상된 기록은 무시 */ }
    $('logCount').textContent = '기록 ' + S.log.samples.length + '초';
  }

  /* ───────────── 이벤트 연결 ───────────── */
  function bind() {
    bindGemini();
    $('btnWebcam').addEventListener('click', startWebcam);
    $('btnSim').addEventListener('click', () => enterSim(S.simKey));
    $('btnCalib').addEventListener('click', startCalibration);
    $('presetRow').addEventListener('click', (e) => { const b = e.target.closest('.js-preset'); if (!b) return; if (S.source !== 'sim') enterSim(b.dataset.key); else setSimPreset(b.dataset.key); });
    $('selfRow').addEventListener('click', (e) => { const b = e.target.closest('.js-self'); if (b) selfReport(b.dataset.key); });
    $('sens').addEventListener('input', (e) => { S.sensitivity = +e.target.value; $('sensVal').textContent = S.sensitivity.toFixed(1); });
    $('smooth').addEventListener('input', (e) => { S.tau = +e.target.value; S.smoother.setTau(S.tau); $('smoothVal').textContent = S.tau.toFixed(2).replace(/0$/, '') + '초'; });
    $('chatForm').addEventListener('submit', (e) => { e.preventDefault(); sendMessage($('chatInput').value); });
    $('chips').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) sendMessage(b.textContent); });
    $('personaSelect').addEventListener('change', (e) => { S.personaMode = e.target.value; if (S.personaMode !== 'auto') setPersona(S.personaMode, '직접 고른 페르소나'); else setPersona(S.persona, '다음 메시지부터 정서 상태로 자동 선택'); });
    $('btnIncongTest').addEventListener('click', incongTest);
    $('btnMic').addEventListener('click', toggleMic);
    $('toolsRec').addEventListener('click', (e) => { const b = e.target.closest('.tool-btn'); if (b) runTool(b.dataset.tool); });
    $('toolsGen').addEventListener('click', (e) => { const b = e.target.closest('.tool-btn'); if (b) runTool(b.dataset.tool); });
    $('btnCheckin').addEventListener('click', doCheckin);
    $('btnCheckout').addEventListener('click', doCheckout);
    document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => $(b.dataset.goto).scrollIntoView({ behavior: 'smooth', block: 'start' })));
    $('btnTimer').addEventListener('click', () => { if (S.timer.id) stopTimer(false); else startTimer(); if (!S.timer.id) $('breakTimer').textContent = '05:00'; });
    $('btnCsv').addEventListener('click', exportCSV);
    $('btnReset').addEventListener('click', resetSession);
    $('btnClearTimeline').addEventListener('click', () => { if (chart) { chart.data.datasets.forEach((d) => { d.data = []; }); chart.update('none'); } });
    $('btnCopyPrompt').addEventListener('click', () => copyText(G.fill(G.CHAT_TEMPLATE, S.lastCtx || currentContext()), $('btnCopyPrompt')));
    $('btnColorClose').addEventListener('click', () => stopColorRest(false));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('colorOverlay').classList.contains('hidden')) stopColorRest(false); });
    window.addEventListener('beforeunload', saveLog);
  }

  async function incongTest() {
    const btn = $('btnIncongTest');
    if (S.busy) return;
    btn.disabled = true;
    enterSim('sadness');
    setFaceMsg('불일치 테스트: 가상 표정을 슬픔으로 바꾸는 중… (표정은 1.5초 평균으로 판단해요)');
    const t0 = performance.now();
    await new Promise((resolve) => {
      const check = () => {
        const f = faceSnapshot();
        if ((f && f.key === 'sadness' && f.v < -0.55) || performance.now() - t0 > 5000) resolve(); else setTimeout(check, 150);
      };
      check();
    });
    await sendMessage('나 완전 괜찮아, 아무렇지 않아');
    btn.disabled = false;
    setFaceMsg('불일치 테스트를 보냈어요. 위의 "말과 표정" 칸과 AI 답장을 확인해 보세요.');
  }

  function intro() {
    const dlg = $('introDialog');
    if (ls.get(LS.intro) === '1' || !dlg.showModal || /[?&]nointro/.test(location.search)) return;
    $('introAgree').addEventListener('change', (e) => { $('introStart').disabled = !e.target.checked; });
    dlg.addEventListener('close', () => ls.set(LS.intro, '1'));
    dlg.addEventListener('cancel', (e) => { if (!$('introAgree').checked) e.preventDefault(); });
    dlg.showModal();
  }

  /* ───────────── 시작 ───────────── */
  buildStaticUI();
  restore();
  bind();
  refreshGeminiStatus();
  setPersona('comfort', '');
  greet();
  buildChart();
  renderRoutine(); renderReport(); renderSelf(); renderPrompt(true);
  setInterval(() => renderPrompt(false), 700);
  drawRussell(1); // 빈 평면 먼저
  F.drawVirtualFace(vctx, zeroDelta(), vface.width, vface.height);
  requestAnimationFrame(loop);
  intro();

  // 테스트·디버그용 (키는 노출하지 않음)
  window.StudyHeart = { state: S, sendMessage, enterSim, setSimPreset, runTool, doCheckin, doCheckout, selfReport, exportCSV, faceSnapshot };
})();
