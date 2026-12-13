/* ==========================================================================
 * 스터디 하트 — 얼굴 인식 (face.js)
 *  - MediaPipe Face Landmarker (478 랜드마크 = 얼굴 468 + 홍채 10, Blendshape 52종)
 *  - 웹캠 영상은 브라우저 안에서만 처리하고 서버로 보내지 않는다 (On-Device)
 *  - 카메라가 없을 때를 위한 가상 얼굴(시뮬레이션) 그리기
 * ========================================================================== */
(function (root) {
  'use strict';
  const SH = (root.SH = root.SH || {});

  const MP_VERSION = '1.3.0';
  const MP_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + MP_VERSION;
  const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

  let vision = null;       // 모듈
  let landmarker = null;   // FaceLandmarker
  let delegateUsed = null;
  let stream = null;
  let lastVideoTime = -1;

  async function loadModel(onStatus = () => {}) {
    if (landmarker) return landmarker;
    onStatus('얼굴 인식 모델을 불러오는 중… (처음 한 번은 몇 초 걸려요)');
    vision = await import(/* webpackIgnore: true */ MP_BASE + '/vision_bundle.mjs');
    const fileset = await vision.FilesetResolver.forVisionTasks(MP_BASE + '/wasm');
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: false,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      landmarker = await vision.FaceLandmarker.createFromOptions(fileset, opts('GPU'));
      delegateUsed = 'GPU';
    } catch (e) {
      landmarker = await vision.FaceLandmarker.createFromOptions(fileset, opts('CPU'));
      delegateUsed = 'CPU';
    }
    onStatus('모델 준비 완료 (' + delegateUsed + ')');
    return landmarker;
  }

  async function startCamera(videoEl) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('이 브라우저는 카메라를 지원하지 않아요. Chrome이나 Edge 최신 버전에서 열어 주세요.');
    }
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false });
    videoEl.srcObject = stream;
    await new Promise((resolve) => {
      if (videoEl.readyState >= 2) return resolve();
      videoEl.onloadeddata = () => resolve();
    });
    await videoEl.play().catch(() => {});
    lastVideoTime = -1;
    return stream;
  }

  function stopCamera(videoEl) {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    if (videoEl) videoEl.srcObject = null;
  }

  /* 새 프레임일 때만 추론. 결과: {landmarks, bsMap} | null(얼굴 없음) | undefined(새 프레임 아님) */
  function detect(videoEl, nowMs) {
    if (!landmarker || !videoEl || videoEl.readyState < 2) return undefined;
    if (videoEl.currentTime === lastVideoTime) return undefined;
    lastVideoTime = videoEl.currentTime;
    const r = landmarker.detectForVideo(videoEl, nowMs);
    if (!r || !r.faceLandmarks || !r.faceLandmarks.length) return null;
    const bs = r.faceBlendshapes && r.faceBlendshapes[0] ? r.faceBlendshapes[0].categories : [];
    return { landmarks: r.faceLandmarks[0], bsMap: SH.emotion.toMap(bs) };
  }

  /* 랜드마크 그리기: 얇은 그물(테셀레이션) + 눈·입·윤곽 강조 */
  function drawLandmarks(ctx, lm, w, h, accent = '#2F5BD3') {
    if (!vision || !lm) return;
    const FL = vision.FaceLandmarker;
    const line = (conns, style, width) => {
      ctx.strokeStyle = style; ctx.lineWidth = width; ctx.beginPath();
      for (const c of conns) {
        const a = lm[c.start], b = lm[c.end];
        if (!a || !b) continue;
        ctx.moveTo(a.x * w, a.y * h); ctx.lineTo(b.x * w, b.y * h);
      }
      ctx.stroke();
    };
    line(FL.FACE_LANDMARKS_TESSELATION, 'rgba(255,255,255,0.28)', 0.6);
    line(FL.FACE_LANDMARKS_FACE_OVAL, accent, 1.6);
    line(FL.FACE_LANDMARKS_LEFT_EYE, '#FFE766', 1.4);
    line(FL.FACE_LANDMARKS_RIGHT_EYE, '#FFE766', 1.4);
    line(FL.FACE_LANDMARKS_LEFT_EYEBROW, '#FFE766', 1.4);
    line(FL.FACE_LANDMARKS_RIGHT_EYEBROW, '#FFE766', 1.4);
    line(FL.FACE_LANDMARKS_LIPS, '#FF8FA3', 1.6);
    if (FL.FACE_LANDMARKS_LEFT_IRIS) line(FL.FACE_LANDMARKS_LEFT_IRIS, '#7DD3FC', 1.2);
    if (FL.FACE_LANDMARKS_RIGHT_IRIS) line(FL.FACE_LANDMARKS_RIGHT_IRIS, '#7DD3FC', 1.2);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < lm.length; i += 3) { ctx.fillRect(lm[i].x * w - 0.6, lm[i].y * h - 0.6, 1.2, 1.2); }
  }

  /* 시뮬레이션용 가상 얼굴: Blendshape 변화량(Δ)으로 눈썹·눈·입 모양을 그린다 */
  function drawVirtualFace(ctx, d, w, h, color = '#2F5BD3') {
    ctx.clearRect(0, 0, w, h);
    // 모눈 배경
    ctx.fillStyle = '#F4F7FC'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#E2E9F5'; ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 20) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 20) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke(); }

    const cx = w / 2, cy = h * 0.43, rx = Math.min(w, h) * 0.26, ry = rx * 1.22;
    ctx.lineCap = 'round';
    // 얼굴
    ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = '#1E2A4A'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // 볼 (미소)
    const blush = Math.min(1, (d.smile || 0) * 0.9 + (d.cheekSquint || 0) * 0.6);
    if (blush > 0.05) {
      ctx.fillStyle = `rgba(255,143,163,${0.45 * blush})`;
      ctx.beginPath(); ctx.ellipse(cx - rx * 0.55, cy + ry * 0.2, rx * 0.17, rx * 0.1, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + rx * 0.55, cy + ry * 0.2, rx * 0.17, rx * 0.1, 0, 0, Math.PI * 2); ctx.fill();
    }
    // 눈
    const eyeY = cy - ry * 0.12, eyeDX = rx * 0.42;
    const open = Math.max(0.15, 0.55 + (d.eyeWide || 0) * 0.9 - (d.eyeSquint || 0) * 0.5 - (d.cheekSquint || 0) * 0.35);
    ctx.fillStyle = '#1E2A4A';
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(cx + s * eyeDX, eyeY, rx * 0.11, rx * 0.13 * open, 0, 0, Math.PI * 2); ctx.fill();
    }
    // 눈썹: 안쪽 올림(슬픔·불안), 내림(분노), 바깥 올림(놀람)
    const browY = eyeY - rx * 0.32 - (d.browOuterUp || 0) * rx * 0.18;
    ctx.strokeStyle = '#1E2A4A'; ctx.lineWidth = 3;
    for (const s of [-1, 1]) {
      const inner = cx + s * rx * 0.18, outer = cx + s * rx * 0.62;
      const innerY = browY - (d.browInnerUp || 0) * rx * 0.22 + (d.browDown || 0) * rx * 0.2;
      const outerY = browY - (d.browOuterUp || 0) * rx * 0.1 - (d.browDown || 0) * rx * 0.05;
      ctx.beginPath(); ctx.moveTo(inner, innerY); ctx.lineTo(outer, outerY); ctx.stroke();
    }
    // 입: 미소(위로 휨) / 입꼬리 내림(아래로 휨) / 벌림(놀람)
    const mouthY = cy + ry * 0.42, mw = rx * (0.42 + (d.mouthStretch || 0) * 0.25 + (d.smile || 0) * 0.12);
    const curve = ((d.smile || 0) * 1.0 - (d.frown || 0) * 1.1) * rx * 0.32;
    const openJaw = (d.jawOpen || 0) * rx * 0.45;
    ctx.strokeStyle = '#1E2A4A'; ctx.lineWidth = 3; ctx.fillStyle = '#FF8FA3';
    ctx.beginPath();
    ctx.moveTo(cx - mw, mouthY);
    ctx.quadraticCurveTo(cx, mouthY + curve + (d.mouthPress || 0) * -rx * 0.05, cx + mw, mouthY);
    if (openJaw > 2) {
      ctx.quadraticCurveTo(cx, mouthY + curve + openJaw * 1.6, cx - mw, mouthY);
      ctx.fill();
    }
    ctx.stroke();
  }

  SH.face = {
    MP_VERSION, MP_BASE, MODEL_URL, loadModel, startCamera, stopCamera, detect, drawLandmarks, drawVirtualFace,
    isReady: () => !!landmarker, delegate: () => delegateUsed, hasStream: () => !!stream,
  };
})(typeof window !== 'undefined' ? window : globalThis);
