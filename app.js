// MOTIF 두 화면(index.html, pose-test.html)이 함께 쓰는 도구.
const MM = (() => {
  const $ = id => document.getElementById(id);
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* 저장소를 못 쓰면 이번 화면에서만 유지 */ } },
  };

  function userKind() { return store.get('mmUserKind') === 'new' ? 'new' : 'example'; }
  function setUserKind(kind) { store.set('mmUserKind', kind); overviewRequest = null; }
  function userId() {
    if (userKind() === 'example') return '1';
    let id = store.get('mmNewUser');
    if (!id) { id = String(1000 + Math.floor(Math.random() * 900000)); store.set('mmNewUser', id); }
    return id;
  }

  const BASE = window.MM_API_BASE || '';

  async function api(method, url, body) {
    const res = await fetch(BASE + url, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-User-Id': userId() },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok) { const err = new Error(data.message || data.code); err.code = data.code; throw err; }
    return data.data;
  }

  let overviewRequest = null;
  const cacheKey = () => 'mmOverview:' + userId();
  function cachedOverview() { try { return JSON.parse(store.get(cacheKey())); } catch (e) { return null; } }
  function keepOverview(data) { store.set(cacheKey(), JSON.stringify(data)); overviewRequest = Promise.resolve(data); return data; }
  function overview(fresh) {
    if (fresh || !overviewRequest) overviewRequest = api('GET', '/api/overview').then(keepOverview);
    return overviewRequest;
  }

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function finding(color, title, state, lines, bullets, why) {
    const row = el('div', null, 'finding');
    const body = el('div');
    body.append(el('strong', title));
    if (state) body.append(el('div', state, 'state'));
    (lines || []).filter(Boolean).forEach(text => body.append(el('p', text)));
    if (bullets && bullets.length) { const ul = el('ul'); bullets.forEach(b => ul.append(el('li', b))); body.append(ul); }
    if (why) body.append(el('p', why, 'why'));
    row.append(el('span', null, 'plate ' + color), body);
    return row;
  }

  const SVG = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, text) {
    const node = document.createElementNS(SVG, tag);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    if (text != null) node.textContent = text;
    return node;
  }

  const sat = depth => Math.round((1 - depth) * 100);

  // Obsidian + Electric Lime palette
  const LIME = '#C6FF00', RED = '#F43F5E', TRACK = 'rgba(255,255,255,0.10)', SUB = '#8E95A5', INK = '#F8FAFC', DOT = '#090A0D';

  function smooth(pts) {
    const n = pts.length;
    if (n < 3) return 'M' + pts.map(p => p[0] + ',' + p[1]).join(' L');
    const slope = [], tangent = [];
    for (let i = 0; i < n - 1; i++) slope[i] = (pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]);
    tangent[0] = slope[0]; tangent[n - 1] = slope[n - 2];
    for (let i = 1; i < n - 1; i++) tangent[i] = slope[i - 1] * slope[i] <= 0 ? 0 : 2 * slope[i - 1] * slope[i] / (slope[i - 1] + slope[i]);
    let d = 'M' + pts[0][0] + ',' + pts[0][1];
    for (let i = 0; i < n - 1; i++) {
      const third = (pts[i + 1][0] - pts[i][0]) / 3;
      d += ' C' + (pts[i][0] + third) + ',' + (pts[i][1] + tangent[i] * third) + ' ' + (pts[i + 1][0] - third) + ',' + (pts[i + 1][1] - tangent[i + 1] * third)
        + ' ' + pts[i + 1][0] + ',' + pts[i + 1][1];
    }
    return d;
  }

  let chartSeq = 0;
  function topOf(reps) { return Math.max(30, ...reps.map(r => sat(r.depth))) * 1.25; }
  function repChart(reps, fadeFrom, opts = {}) {
    const compact = !!opts.compact;
    const width = compact ? 140 : 320, plot = compact ? 56 : 112, head = compact ? 6 : 26, foot = compact ? 4 : 24;
    const padX = compact ? 4 : 18, height = head + plot + foot, floor = head + plot;
    const n = reps.length, top = opts.top || topOf(reps);
    const x = i => n === 1 ? width / 2 : padX + i * (width - padX * 2) / (n - 1);
    const y = value => floor - Math.min(1, value / top) * plot;
    const values = reps.map(r => sat(r.depth));
    const pts = values.map((v, i) => [+x(i).toFixed(1), +y(v).toFixed(1)]);
    const chart = svg('svg', { viewBox: '0 0 ' + width + ' ' + height, class: 'repchart', role: 'img' });
    chart.setAttribute('aria-label', '반복별 앉은 깊이' + (fadeFrom ? ', ' + fadeFrom + '회째부터 덜 앉음' : ''));
    if (!n) return chart;

    const split = fadeFrom && fadeFrom <= n ? (fadeFrom > 1 ? (x(fadeFrom - 2) + x(fadeFrom - 1)) / 2 : 0) : width;
    const id = 'mmclip' + (++chartSeq);
    const defs = svg('defs', {});
    const keep = svg('clipPath', { id: id + 'a' }); keep.append(svg('rect', { x: 0, y: 0, width: split, height }));
    const fade = svg('clipPath', { id: id + 'b' }); fade.append(svg('rect', { x: split, y: 0, width: width - split, height }));
    defs.append(keep, fade);
    [[LIME, 'c'], [RED, 'd']].forEach(([color, key]) => {
      const wash = svg('linearGradient', { id: id + key, x1: 0, y1: 0, x2: 0, y2: 1 });
      wash.append(svg('stop', { offset: '0', 'stop-color': color, 'stop-opacity': .26 }), svg('stop', { offset: '1', 'stop-color': color, 'stop-opacity': .0 }));
      defs.append(wash);
    });
    chart.append(defs);

    chart.append(svg('line', { x1: padX - 6, y1: floor, x2: width - padX + 6, y2: floor, stroke: TRACK, 'stroke-width': 1 }));
    if (n >= 2) {
      const line = smooth(pts);
      const area = line + ' L' + pts[n - 1][0] + ',' + floor + ' L' + pts[0][0] + ',' + floor + ' Z';
      [[LIME, id + 'a', id + 'c'], [RED, id + 'b', id + 'd']].forEach(([color, clip, wash]) => {
        chart.append(svg('path', { d: area, fill: 'url(#' + wash + ')', 'clip-path': 'url(#' + clip + ')' }));
        chart.append(svg('path', { d: line, fill: 'none', stroke: color, 'stroke-width': compact ? 1.8 : 2.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
          'clip-path': 'url(#' + clip + ')' }));
      });
      const baseVal = Math.round((values[0] + values[1]) / 2);
      const base = y(baseVal);
      chart.append(svg('line', { x1: padX - 6, y1: base, x2: width - padX + 6, y2: base, stroke: 'rgba(255,255,255,0.20)', 'stroke-width': 1, 'stroke-dasharray': '3 4' }));
      if (!compact) {
        chart.append(svg('text', { x: width - padX + 4, y: base + 15, 'text-anchor': 'end', 'font-size': 10, 'font-weight': 600, fill: SUB }, '기준 ' + baseVal + '%'));
      }
    }
    if (compact) return chart;

    const faded = i => fadeFrom && i + 1 >= fadeFrom;
    const marked = i => n <= 16 || i === 0 || i === n - 1 || i + 1 === fadeFrom;
    pts.forEach((p, i) => {
      if (marked(i)) chart.append(svg('circle', { cx: p[0], cy: p[1], r: 3.8, fill: DOT, stroke: faded(i) ? RED : LIME, 'stroke-width': 2.2 }));
    });
    const labelIdx = n <= 6 ? pts.map((_, i) => i) : [...new Set([0, fadeFrom ? fadeFrom - 1 : -1, n - 1])].filter(i => i >= 0 && i < n);
    labelIdx.forEach(i => {
      chart.append(svg('text', { x: pts[i][0], y: pts[i][1] - 11, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700,
        fill: faded(i) ? RED : INK }, values[i] + '%'));
    });
    const every = n <= 12 ? 1 : n <= 30 ? 5 : 10;
    reps.forEach((_, i) => {
      if (i === 0 || i === n - 1 || (i + 1) % every === 0) {
        if (every > 1 && i === n - 1 && n % every !== 0 && n % every < every / 2) return;
        chart.append(svg('text', { x: pts[i][0], y: height - 5, 'text-anchor': 'middle', 'font-size': 11,
          fill: faded(i) ? RED : SUB }, (i + 1) + '회'));
      }
    });
    return chart;
  }

  function ring(kept, total) {
    const r = 22, c = 2 * Math.PI * r, share = total ? kept / total : 0;
    const node = svg('svg', { viewBox: '0 0 54 54', class: 'ring', role: 'img' });
    node.setAttribute('aria-label', total + '회 중 ' + kept + '회가 처음 깊이를 지킴');
    node.append(svg('circle', { cx: 27, cy: 27, r, fill: 'none', stroke: TRACK, 'stroke-width': 4.8 }));
    node.append(svg('circle', { cx: 27, cy: 27, r, fill: 'none', stroke: LIME, 'stroke-width': 4.8, 'stroke-linecap': 'round',
      'stroke-dasharray': (c * share) + ' ' + c, transform: 'rotate(-90 27 27)' }));
    node.append(svg('text', { x: 27, y: 31.5, 'text-anchor': 'middle', 'font-size': 13.5, 'font-weight': 800, fill: INK }, kept + '/' + total));
    return node;
  }

  function when(iso) {
    const d = new Date(iso);
    const day = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + day + '요일 ' + (d.getHours() < 12 ? '오전 ' : '오후 ') + (d.getHours() % 12 || 12) + '시';
  }

  function warmMeasure() {
    const later = window.requestIdleCallback || (fn => setTimeout(fn, 1500));
    later(() => ['https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs',
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm/vision_wasm_internal.wasm',
      'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task']
      .forEach(href => { const link = document.createElement('link'); link.rel = 'prefetch'; link.href = href; link.crossOrigin = 'anonymous'; document.head.append(link); }));
  }

  return { $, userKind, setUserKind, userId, api, overview, cachedOverview, keepOverview, el, finding, repChart, topOf, ring, sat, when, warmMeasure };
})();
