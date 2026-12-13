/* ==========================================================================
 * 스터디 하트 — 내장 콘텐츠 (content.js)
 *  - Gemini 키가 없거나 호출이 실패할 때 쓰는 내장 응답
 *  - 정서 전환 도구 7종의 추천 데이터와 기본 문구
 *  모든 문구는 이 프로젝트를 위해 새로 쓴 것이며, 음악은 저작권이 끝난 클래식 곡만 예로 든다.
 * ========================================================================== */
(function (root) {
  'use strict';
  const SH = (root.SH = root.SH || {});

  /* ── 내장 응답 (페르소나 × 상황) ───────────────────────────── */
  const REPLIES = {
    incongruent: {
      masking: [
        '괜찮다고 말해 줘서 고마워요. 그런데 표정은 조금 지쳐 보여서 마음이 쓰이네요. 혹시 오늘 공부하면서 제일 버거웠던 순간이 있었어요?',
        '괜찮다는 말, 진심일 수도 있어요. 다만 얼굴에는 피로가 살짝 보여서요. 지금 마음을 1부터 10까지로 말하면 몇 정도예요?',
        '괜찮다고 버티는 것도 힘이 드는 일이에요. 여기서는 안 괜찮아도 돼요. 오늘 가장 신경 쓰이는 게 뭐예요?',
      ],
      joking: [
        '웃으면서 말했지만 꽤 속상했을 것 같아요. 웃어넘기는 것도 좋지만, 정말 괜찮은지 한 번만 같이 확인해 볼까요?',
        '밝게 넘기는 힘이 대단해요. 그래도 방금 그 말은 가볍지만은 않게 들렸어요. 지금 제일 걸리는 과목이 뭐예요?',
      ],
    },
    comfort: {
      sadness: [
        '많이 지친 하루였나 봐요. 시험 기간엔 마음이 쉽게 가라앉기도 해요. 지금 5분은 잘하려고 애쓰는 시간이 아니라 숨 고르는 시간으로 써요.',
        '그 마음 충분히 이해돼요. 혼자 늦게까지 버티는 거, 생각보다 훨씬 힘든 일이에요. 오늘 여기까지 온 것만으로도 잘하고 있어요.',
      ],
      anxiety: [
        '걱정이 많이 쌓였네요. 불안하다는 건 그만큼 잘하고 싶다는 뜻이기도 해요. 지금 제일 마음에 걸리는 걸 하나만 말해 줄래요?',
      ],
      anger: [
        '답답하고 화가 나는 게 당연한 상황 같아요. 그 감정을 탓할 필요는 없어요. 잠깐 내려놓고 물 한 잔 마셔 볼까요?',
      ],
      default: [
        '이야기해 줘서 고마워요. 지금 느끼는 마음 그대로 괜찮아요. 조금 더 들려줄래요?',
        '쉬는 시간에 마음을 들여다보는 것 자체가 좋은 습관이에요. 지금 기분을 한 단어로 표현하면 뭐예요?',
      ],
    },
    coach: {
      anger: [
        '답답한 마음이 크게 올라온 것 같아요. 지금 할 일을 딱 하나만 골라 볼까요? 가장 작은 단위로 쪼개면 다시 손이 움직이기 쉬워요.',
        '화가 날 땐 몸부터 진정시키는 게 순서예요. 4초 들이쉬고, 7초 멈추고, 8초 내쉬는 호흡을 한 번만 같이 해 봐요.',
      ],
      anxiety: [
        '시험이 다가오면 불안이 커지는 건 자연스러워요. 걱정을 종이에 하나씩 적고, 지금 할 수 있는 것에만 동그라미를 쳐 볼까요?',
        '긴장될 땐 숨이 얕아지기 쉬워요. 아래 4-7-8 호흡을 한 번 하고, 다음 25분에 끝낼 분량을 하나만 정해 봐요.',
      ],
      default: [
        '좋아요, 차근차근 가 봐요. 지금 가장 먼저 끝내야 하는 일은 뭐예요? 그걸 10분짜리 조각으로 나눠 볼게요.',
      ],
    },
    energize: {
      joy: [
        '좋은 기운이 느껴져요! 이 흐름 그대로 다음 25분 공부를 시작해 보면 어때요? 오늘 이미 해낸 것 하나만 말해 줘요.',
        '기분 좋은 상태, 아주 좋아요. 이 에너지를 가장 어려운 문제 하나에 써 보면 생각보다 잘 풀릴 거예요.',
      ],
      calm: [
        '차분하게 잘 쉬고 있네요. 다음 공부를 위해 물 한 잔 마시고 기지개 한 번 켜 볼까요?',
        '마음이 안정적이에요. 이럴 때 계획을 세우면 잘 지켜져요. 다음 공부 블록에서 끝낼 것 하나만 정해 봐요.',
      ],
      surprise: [
        '뭔가 예상 못 한 일이 있었나 봐요! 무슨 일인지 들려줄래요? 좋은 일이면 같이 기뻐하고, 아니면 같이 정리해 봐요.',
      ],
      default: [
        '잘하고 있어요. 쉬는 시간이 끝나면 딱 하나만 해내는 걸 목표로 해 봐요. 무엇부터 할까요?',
      ],
    },
    noText: [
      '이야기 들려줘서 고마워요. 지금 기분이 어떤지 조금 더 말해 줄래요? 예를 들면 "지쳤어", "불안해", "괜찮아"처럼요.',
    ],
    crisis: [
      '그런 마음까지 들 정도로 많이 힘들었군요. 말해 줘서 정말 고마워요. 이건 혼자 견디지 않아도 되는 일이에요. 지금 자살예방상담전화 109(24시간)에 전화하면 바로 이야기를 들어 줄 사람이 있어요. 가까운 사람에게 지금 연락해 보는 것도 좋아요.',
    ],
  };

  const SUGGESTIONS = {
    comfort: ['사실 좀 지쳤어', '오늘 공부가 잘 안 됐어', '그냥 들어줘서 고마워'],
    coach: ['뭐부터 해야 할지 모르겠어', '시간이 너무 없어', '호흡 같이 해 줘'],
    energize: ['오늘 목표 하나 정해 줘', '집중 잘 되는 팁 알려줘', '나 좀 칭찬해 줘'],
    incongruent: ['사실 안 괜찮아', '조금 피곤한 것 같아', '진짜 괜찮아, 걱정 마'],
    start: ['나 완전 괜찮아, 아무렇지 않아', '내일 시험이라 너무 불안해', '오늘 진짜 뿌듯해!'],
  };

  /* 감정별로 먼저 권하는 도구 */
  const TOOL_FOR = { joy: 'music', surprise: 'color', anger: 'breath', anxiety: 'breath', sadness: 'phrase', calm: 'music' };

  /* ── 도구 1: ISO 플레이리스트 (동질성 원리: 지금 기분과 비슷한 곡 → 점점 목표 기분으로) ── */
  const yt = (q) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
  const PIECES = {
    moonlight1: { title: '베토벤 「월광 소나타」 1악장', mood: '느리고 낮은' },
    gymnopedie: { title: '사티 「짐노페디 1번」', mood: '느리고 담담한' },
    spring: { title: '비발디 「사계」 중 「봄」 1악장', mood: '밝고 가벼운' },
    winter: { title: '비발디 「사계」 중 「겨울」 1악장', mood: '빠르고 긴장된' },
    canon: { title: '파헬벨 「캐논」', mood: '일정하고 안정된' },
    air: { title: '바흐 「G선상의 아리아」', mood: '느리고 부드러운' },
    beethoven5: { title: '베토벤 교향곡 5번 1악장', mood: '강렬하고 힘찬' },
    clair: { title: '드뷔시 「달빛」', mood: '고요하고 맑은' },
    eine: { title: '모차르트 「아이네 클라이네 나흐트무지크」 1악장', mood: '경쾌하고 또렷한' },
    goldberg: { title: '바흐 「골드베르크 변주곡」 아리아', mood: '잔잔하고 집중되는' },
    tell: { title: '로시니 「윌리엄 텔 서곡」 피날레', mood: '빠르고 신나는' },
    nocturne: { title: '쇼팽 「녹턴 Op.9 No.2」', mood: '느리고 따뜻한' },
  };
  const ISO = {
    sadness: { goal: '가라앉은 마음 → 담담함 → 가벼운 기운', path: ['moonlight1', 'gymnopedie', 'spring'] },
    anxiety: { goal: '긴장 → 안정 → 편안함', path: ['winter', 'canon', 'air'] },
    anger: { goal: '격한 감정 → 일정한 리듬 → 고요함', path: ['beethoven5', 'canon', 'clair'] },
    joy: { goal: '좋은 기분 → 밝은 흐름 → 집중 모드', path: ['eine', 'spring', 'goldberg'] },
    calm: { goal: '평온 → 안정 → 공부할 기운', path: ['clair', 'canon', 'eine'] },
    surprise: { goal: '들뜬 마음 → 안정 → 차분함', path: ['tell', 'canon', 'air'] },
  };
  function isoPlaylist(emotionKey) {
    const plan = ISO[emotionKey] || ISO.calm;
    return {
      goal: plan.goal,
      steps: plan.path.map((id, i) => {
        const p = PIECES[id];
        return { step: i + 1, title: p.title, mood: p.mood, url: yt(p.title.replace(/[「」]/g, ' ')) };
      }),
      lofi: yt('공부할 때 듣는 lofi 음악'),
    };
  }

  /* ── 도구 2: 기분 전환 푸드 (가벼운 제안, 의학적 효과를 주장하지 않음) ── */
  const FOOD = {
    sadness: [
      { name: '따뜻한 코코아 한 잔', why: '손과 몸을 데워 주는 따뜻한 음료로 잠깐 쉬어 가요' },
      { name: '바나나 한 개', why: '손에 들고 바로 먹을 수 있는 간단한 간식이에요' },
      { name: '좋아하는 간식 한 조각', why: '작은 보상은 다음 공부 블록을 시작할 이유가 돼요' },
    ],
    anxiety: [
      { name: '따뜻한 보리차나 캐모마일 차', why: '카페인 없이 따뜻하게 마시며 숨을 고를 수 있어요' },
      { name: '견과류 한 줌', why: '천천히 씹는 동안 주의가 걱정에서 잠시 벗어나요' },
      { name: '물 한 컵 천천히', why: '긴장하면 물 마시는 걸 잊기 쉬워요' },
    ],
    anger: [
      { name: '시원한 물 한 컵', why: '천천히 마시는 동안 열이 오른 감정을 식혀요' },
      { name: '아삭한 사과 몇 조각', why: '씹는 소리와 식감이 기분 전환을 도와요' },
      { name: '민트 차', why: '향이 상쾌해서 머리를 환기하기 좋아요' },
    ],
    joy: [
      { name: '과일 요거트', why: '가볍게 먹고 좋은 흐름을 이어가요' },
      { name: '물 한 컵', why: '집중이 잘될 때일수록 물을 챙겨요' },
    ],
    calm: [
      { name: '따뜻한 보리차', why: '지금의 차분함을 그대로 유지해요' },
      { name: '방울토마토 몇 개', why: '부담 없는 간식으로 다음 공부를 준비해요' },
    ],
    surprise: [
      { name: '따뜻한 물 한 잔', why: '들뜬 마음을 가라앉히고 정리할 시간을 줘요' },
      { name: '다크초콜릿 한 조각', why: '작은 간식으로 잠깐 쉬어 가요' },
    ],
  };
  const FOOD_NOTE = '밤 10시 이후에는 커피·에너지 음료 같은 카페인을 줄이는 게 잠에 도움이 돼요. 알레르기가 있는 음식은 빼고 골라 주세요.';

  /* ── 도구 3: 컬러 테라피 (기분 전환용 제안 — 효과에는 개인차가 커요) ── */
  const COLORS = {
    sadness: { name: '웜 앰버', hex: '#F6B94A', why: '따뜻한 색으로 가라앉은 마음에 온기를 더해요' },
    anxiety: { name: '세이지 그린', hex: '#8DBF9C', why: '부드러운 초록으로 긴장을 풀어요' },
    anger: { name: '소프트 블루', hex: '#7FA7E8', why: '차분한 파랑으로 열을 식혀요' },
    joy: { name: '선샤인 옐로', hex: '#FFD95A', why: '밝은 기분을 그대로 이어가요' },
    calm: { name: '민트', hex: '#7FD3BE', why: '맑은 색으로 평온함을 유지해요' },
    surprise: { name: '라벤더', hex: '#B9A3E6', why: '들뜬 마음을 부드럽게 가라앉혀요' },
  };

  /* ── 도구 4: 공감·재평가 문구 (마음 처방전) ── */
  const PHRASES = {
    sadness: [
      { empathy: '오늘 많이 버거웠죠. 그런 날도 있어요.', reframe: '지친 건 그만큼 오래 애썼다는 증거예요.', action: '5분 동안 눈을 감고 어깨에 힘을 빼 보세요.' },
      { empathy: '혼자 늦게까지 버티는 거, 정말 쉽지 않아요.', reframe: '오늘 다 못 해도 내일의 나에게 넘길 수 있어요.', action: '오늘 한 것 세 가지를 적어 보세요.' },
    ],
    anxiety: [
      { empathy: '시험 생각에 마음이 계속 바쁘죠.', reframe: '불안은 내가 이 시험을 소중하게 여긴다는 신호예요.', action: '걱정 하나를 적고, 지금 할 수 있는 일 하나만 고르세요.' },
      { empathy: '머릿속이 복잡할 때는 다 중요해 보여요.', reframe: '모든 걸 오늘 끝낼 필요는 없어요. 순서만 정하면 돼요.', action: '할 일을 10분 단위로 쪼개 보세요.' },
    ],
    anger: [
      { empathy: '답답하고 화가 나는 거 당연해요.', reframe: '이 감정은 내가 잘하고 싶다는 마음에서 왔어요.', action: '4-7-8 호흡을 한 번 하고 다시 시작해요.' },
    ],
    joy: [
      { empathy: '기분 좋은 순간이네요!', reframe: '이 느낌을 기억해 두면 힘들 때 꺼내 쓸 수 있어요.', action: '오늘 잘된 점을 한 줄로 남겨 두세요.' },
    ],
    calm: [
      { empathy: '마음이 차분하게 정리돼 있어요.', reframe: '이 상태가 공부하기 가장 좋은 출발점이에요.', action: '다음 25분 목표를 하나만 정해 보세요.' },
    ],
    surprise: [
      { empathy: '예상 못 한 일에 마음이 출렁였군요.', reframe: '놀란 마음도 시간이 지나면 가라앉아요.', action: '무슨 일이 있었는지 한 줄로 적어 보세요.' },
    ],
  };

  /* ── 도구 5: 즉석 시 (내장 시 — 이 프로젝트를 위해 새로 씀) ── */
  const POEMS = {
    sadness: [{ title: '새벽 두 시의 형광펜', lines: ['노란 줄 긋다 멈춘 자리', '내 마음도 거기 잠깐 쉬어 간다', '다 못 외운 페이지 위로', '그래도 오늘은 여기까지 왔다'] }],
    anxiety: [{ title: '시험 전날', lines: ['시계 초침이 자꾸 빨라 보여도', '내 숨은 내 속도로 쉬면 된다', '한 장씩 넘기면 된다고', '책상 위 스탠드가 말해 준다'] }],
    anger: [{ title: '지우개', lines: ['틀린 답을 박박 지우다', '종이에 구멍이 날 뻔했다', '숨 한 번 고르고 나니', '다시 쓸 자리가 보인다'] }],
    joy: [{ title: '풀린 문제', lines: ['막혀 있던 문제 하나가', '딸깍, 하고 열리는 소리', '오늘 밤의 나는', '어제보다 한 칸 더 왔다'] }],
    calm: [{ title: '쉬는 시간 5분', lines: ['창밖은 조용하고', '차는 아직 따뜻하다', '서두르지 않아도', '다음 장은 기다려 준다'] }],
    surprise: [{ title: '갑자기', lines: ['예고 없이 문이 열리듯', '마음이 한 번 크게 뛰었다', '놀란 숨을 천천히 내려놓고', '다시 내 자리로 돌아온다'] }],
  };

  /* ── 도구 7: 4-7-8 호흡 ── */
  const BREATH = {
    name: '4-7-8 호흡',
    cycles: 3,
    phases: [
      { key: 'in', label: '코로 들이쉬기', sec: 4 },
      { key: 'hold', label: '숨 멈추기', sec: 7 },
      { key: 'out', label: '입으로 천천히 내쉬기', sec: 8 },
    ],
    note: '어지럽거나 불편하면 바로 멈추고 편하게 숨 쉬세요.',
  };

  const TOOLS = [
    { id: 'music', group: '추천', name: 'ISO 플레이리스트', desc: '지금 기분에서 목표 기분으로 3곡', icon: '🎧' },
    { id: 'food', group: '추천', name: '기분 전환 푸드', desc: '쉬는 시간에 먹기 좋은 간식', icon: '🍵' },
    { id: 'color', group: '추천', name: '컬러 테라피', desc: '1분 동안 색으로 쉬기', icon: '🎨' },
    { id: 'phrase', group: '생성', name: '공감·재평가 문구', desc: '마음 처방전 한 장', icon: '💊' },
    { id: 'poem', group: '생성', name: '즉석 시', desc: '지금 감정으로 짧은 시', icon: '✍️' },
    { id: 'diary', group: '생성', name: '감정 일기', desc: '이번 세션을 일기로 정리', icon: '📔' },
    { id: 'breath', group: '생성', name: '4-7-8 호흡 가이드', desc: '약 1분, 3번 반복', icon: '🌬️' },
  ];

  const CRISIS = {
    title: '혼자 견디지 않아도 돼요',
    body: '많이 힘든 마음이 느껴져요. 지금 바로 이야기를 들어 줄 곳이 있어요.',
    lines: [
      { label: '자살예방상담전화', value: '109', note: '24시간, 전화' },
      { label: 'SNS 상담 마들랜', value: '마음을 들어주는 랜선친구', note: '24시간, 글로 상담' },
    ],
    footer: '가까운 가족이나 친구에게 지금 연락하는 것도 좋아요. 위급하면 112나 119에 연락하세요.',
  };

  function pick(arr, avoid) {
    if (!arr || !arr.length) return '';
    if (arr.length === 1) return arr[0];
    let x;
    do { x = arr[Math.floor(Math.random() * arr.length)]; } while (x === avoid);
    return x;
  }

  /* 내장 응답 고르기 */
  let lastReply = '';
  function builtinReply({ persona, emotionKey, incong, text, crisis }) {
    let reply, suggestions, tool;
    if (crisis) {
      reply = REPLIES.crisis[0];
      suggestions = ['조금 더 이야기할래', '109에 대해 알려줘', '호흡 같이 해 줘'];
      tool = 'breath';
    } else if (incong && incong.isIncongruent) {
      reply = pick(REPLIES.incongruent[incong.type] || REPLIES.incongruent.masking, lastReply);
      suggestions = SUGGESTIONS.incongruent.slice();
      tool = 'phrase';
    } else if (text && (!text.hits || !text.hits.length)) {
      reply = pick(REPLIES.noText, lastReply);
      suggestions = SUGGESTIONS[persona] ? SUGGESTIONS[persona].slice() : SUGGESTIONS.start.slice();
      tool = TOOL_FOR[emotionKey] || 'none';
    } else {
      const bank = REPLIES[persona] || REPLIES.comfort;
      const key = (text && text.category && bank[text.category]) ? text.category : emotionKey;
      reply = pick(bank[key] || bank.default, lastReply);
      suggestions = SUGGESTIONS[persona] ? SUGGESTIONS[persona].slice() : [];
      tool = TOOL_FOR[(text && text.category) || emotionKey] || 'none';
    }
    lastReply = reply;
    return { reply, suggestions, tool };
  }

  SH.content = {
    REPLIES, SUGGESTIONS, TOOL_FOR, PIECES, ISO, FOOD, FOOD_NOTE, COLORS, PHRASES, POEMS, BREATH, TOOLS, CRISIS,
    isoPlaylist, builtinReply, pick,
  };
})(typeof window !== 'undefined' ? window : globalThis);
