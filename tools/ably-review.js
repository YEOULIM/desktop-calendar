/* 여늘 리뷰 분석 — 에이블리 리뷰 수집·집계 북마크릿 본체 */
(() => {
/* 시즌별 급감 시작·발주 마감 (리뷰 분석 툴과 시즌 캘린더 목록이 같은 코드를 씀)
   1) 달마다 하루 평균 리뷰 수(첫 리뷰일·분석일로 잘린 달은 실제 일수로 나눔)
   2) 시즌 피크: 앞뒤 4달 안에서 가장 높고, 전체 최고치의 25% 이상인 달. 두 피크 사이가 피크의 절반 아래로 안 내려가면 한 시즌으로 합침
   3) 급감 시작: 피크 다음 달부터 하루 리뷰가 피크의 thr(기본 50%) 아래로 처음 떨어진 달 (7일 미만 진행된 이번 달은 판단 보류)
   4) 발주 마감: 같은 시즌의 주간 3주 평균이 피크 주의 thr 아래로 처음 떨어진 주 − 리뷰 지연 − 리드타임
   5) 이번 시즌이 아직 안 꺾였으면 지난 시즌 날짜에 1년을 더해 예상 */
function ylrSeasons(ds, aDay0, lead, lag, thr) {
  const DAY = 864e5, out = { months: [], seasons: [], pred: null };
  if (!ds || !ds.length) return out;
  ds = ds.slice().sort();
  const first = new Date(ds[0] + 'T00:00:00');
  const aDay = new Date(aDay0); aDay.setHours(0, 0, 0, 0);
  const cnt = {}; ds.forEach(d => { const k = d.slice(0, 7); cnt[k] = (cnt[k] || 0) + 1; });
  const R = [];
  for (let t = new Date(first.getFullYear(), first.getMonth(), 1); t <= aDay; t = new Date(t.getFullYear(), t.getMonth() + 1, 1)) {
    const m = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`;
    let a = new Date(t), b = new Date(t.getFullYear(), t.getMonth() + 1, 0);
    if (first > a) a = first; if (aDay < b) b = aDay;
    const d = Math.max(0, Math.round((b - a) / DAY) + 1), n = cnt[m] || 0;
    R.push({ m, n, d, r: d ? n / d : 0 });
  }
  out.months = R;
  const fullM = R.filter(x => x.d >= 7);
  const gmax = Math.max(0, ...(fullM.length ? fullM : R).map(x => x.r));
  const pk = [];
  R.forEach((x, i) => {
    if (x.r <= 0 || x.n < 5 || x.r < gmax * 0.25) return;
    for (let j = Math.max(0, i - 4); j <= Math.min(R.length - 1, i + 4); j++) if (j !== i && (R[j].r > x.r || (R[j].r === x.r && j < i))) return;
    pk.push(i);
  });
  const pk2 = [];
  pk.forEach(i => {
    const p = pk2[pk2.length - 1];
    if (p != null) {
      const lo = Math.min(...R.slice(p, i + 1).map(x => x.r));
      if (lo >= 0.5 * Math.min(R[p].r, R[i].r)) { if (R[i].r > R[p].r) pk2[pk2.length - 1] = i; return; }
    }
    pk2.push(i);
  });
  // 주간 (전체 기간)
  const monday = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const w0 = monday(first), W = [];
  for (let t = new Date(w0); t <= aDay; t = new Date(+t + 7 * DAY)) W.push({ s: t, n: 0 });
  ds.forEach(d => { const i = Math.round((monday(d + 'T00:00:00') - w0) / (7 * DAY)); if (W[i]) W[i].n++; });
  W.forEach(w => { const lo = Math.max(+w.s, +first), hi = Math.min(+w.s + 6 * DAY, +aDay); w.r = w.n / Math.max(1, Math.round((hi - lo) / DAY) + 1) * 7; });
  W.forEach((w, i) => { const a = W.slice(Math.max(0, i - 1), i + 2); w.sm = a.reduce((x, y) => x + y.r, 0) / a.length; });
  const mStart = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1); };
  const mEnd = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0); };
  out.seasons = pk2.map((i, k) => {
    const end = k + 1 < pk2.length ? pk2[k + 1] : R.length;
    let dj = -1;
    for (let j = i + 1; j < end; j++) { if (R[j].d < 7) break; if (R[j].r < R[i].r * thr) { dj = j; break; } }
    const s = { peakM: R[i].m, peakR: R[i].r, peakN: R[i].n, dropM: dj >= 0 ? R[dj].m : '', dropR: dj >= 0 ? R[dj].r : 0 };
    s.pct = dj >= 0 ? 1 - s.dropR / s.peakR : 0;
    // 피크 주: 피크 달 앞뒤 한 달 안에서 3주 평균이 가장 높은 주
    const lo = +mStart(R[i].m) - 31 * DAY, hi = +mEnd(R[i].m) + 31 * DAY;
    const nextPeak = k + 1 < pk2.length ? +mStart(R[pk2[k + 1]].m) : Infinity;
    let pw = -1; W.forEach((w, j) => { if (+w.s >= lo && +w.s <= hi && (pw < 0 || w.sm > W[pw].sm)) pw = j; });
    if (pw >= 0) { s.peakWeek = W[pw].s; s.peakSm = W[pw].sm; }
    if (dj >= 0 && pw >= 0) {
      let dw = -1;
      for (let j = pw + 1; j < W.length && +W[j].s < nextPeak; j++) if (W[j].sm < W[pw].sm * thr) { dw = j; break; }
      const dStart = dw >= 0 ? W[dw].s : mStart(s.dropM);
      s.dropWeek = dStart;
      s.saleDrop = new Date(+dStart - lag * DAY);
      s.orderBy = new Date(+s.saleDrop - lead * DAY);
    }
    return s;
  });
  const S = out.seasons, last = S[S.length - 1];
  if (last && !last.dropM) {
    const prev = S.slice(0, -1).reverse().find(s => s.orderBy);
    if (prev) {
      const addY = (d) => { const x = new Date(d); x.setFullYear(x.getFullYear() + 1); return x; };
      const [y, mo] = prev.dropM.split('-').map(Number);
      out.pred = { from: prev, dropM: `${y + 1}-${String(mo).padStart(2, '0')}`, orderBy: addY(prev.orderBy), saleDrop: addY(prev.saleDrop) };
    }
  }
  return out;
}
window.__ylrMain = async (opts) => {
  if (window.__ylrBusy) return;
  window.__ylrBusy = true;
  try { await ylrRun(opts || {}); } finally { window.__ylrBusy = false; }
};
const ylrRun = async (OPT) => {
  const VER = '4.2';
  const H = location.hostname, P = location.pathname;
  const gm = P.match(/goods\/(\d+)/);
  const PID = window.__YLR_VIEW && window.__YLR_VIEW.autoSave ? 'ylr-bg' : window.__YLR_VIEW && window.__YLR_VIEW.xlOnly ? 'ylr-xl' : 'ylr-panel'; // xlOnly: 시즌 캘린더 수정 팝업(엑셀 행만)
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const toast = (msg, ms) => {
    let t = document.getElementById('ylr-toast');
    if (!t) { t = document.createElement('div'); t.id = 'ylr-toast'; document.body.appendChild(t); }
    t.style.cssText = 'position:fixed;left:50%;top:24px;transform:translateX(-50%);z-index:2147483647;background:#222;color:#fff;padding:14px 20px;border-radius:10px;font:600 14px/1.5 -apple-system,"Pretendard","Malgun Gothic",sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:90vw;text-align:center;white-space:pre-line';
    t.textContent = msg;
    if (ms) setTimeout(() => t.remove(), ms);
  };
  // 보기 모드: 시즌 캘린더 등에서 저장된 분석을 열 때 (window.__YLR_VIEW = {id, G, at, rows, mount})
  const VIEW = window.__YLR_VIEW || null; window.__YLR_VIEW = null;
  if (!VIEW && (!gm || !/a-bly\.com$/.test(H))) { toast('에이블리 상품 페이지에서 눌러주세요.', 3000); return; }
  const ID = VIEW ? String(VIEW.id) : gm[1];
  const isReviews = !VIEW && /\/reviews/.test(P);
  const onM = !VIEW && H === 'm.a-bly.com';
  const onGoods = !VIEW && !isReviews && !onM; // mobile.a-bly.com 상품 상세

  /* ---------- 저장소 ---------- */
  const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } };
  const readCarry = () => { try { if (window.name.startsWith('YLR:')) return JSON.parse(window.name.slice(4)); } catch (e) {} return null; };
  const carry = readCarry();
  if (carry && carry.gs && !LS('ylr_gs_url')) LS('ylr_gs_url', carry.gs);
  const gsUrl = () => LS('ylr_gs_url') || '';
  const pack = (r) => [r.sno, r.created_at, r.goods_option || [], r.eval, r.size_rate, r.color_rate, r.height, r.weight, r.imgN ?? (r.images || []).length, r.contents || ''];
  const unpack = (a) => ({ sno: a[0], created_at: a[1], goods_option: a[2], eval: a[3], size_rate: a[4], color_rate: a[5], height: a[6], weight: a[7], imgN: a[8], contents: a[9] });
  const unpackS = (a, i) => ({ sno: i + 1, created_at: a[0] + 'T00:00:00', goods_option: a[1] || [], eval: a[2], size_rate: a[3], color_rate: a[4], height: a[5] || null, weight: a[6] || null, imgN: 0, contents: '', kp: a[7] || [], kn: a[8] || [] });
  const setCarry = (obj) => { try { window.name = 'YLR:' + JSON.stringify({ ...obj, gs: gsUrl() }); } catch (e) {} };
  const CV = 3; // 캐시 형식 버전 (올리면 예전 캐시는 무시)
  const saveCache = (G, R, at) => {
    const obj = { v: CV, id: ID, G, at: at || Date.now(), data: R.map(pack) };
    setCarry(obj);
    const s = JSON.stringify(obj);
    const keys = () => { const k = []; try { for (let i = 0; i < localStorage.length; i++) { const n = localStorage.key(i); if (n && n.startsWith('ylr_cache_')) k.push(n); } } catch (e) {} return k; };
    const prune = (keep) => {
      const ks = keys().filter(k => k !== 'ylr_cache_' + ID).map(k => { let at = 0; try { at = JSON.parse(LS(k)).at || 0; } catch (e) {} return [k, at]; }).sort((a, b) => a[1] - b[1]);
      while (ks.length > keep) LS(ks.shift()[0], null);
    };
    prune(7);
    for (let i = 0; i < 4; i++) { try { localStorage.setItem('ylr_cache_' + ID, s); return; } catch (e) { prune(Math.max(0, 5 - i * 2)); } }
  };
  const loadCache = () => {
    if (carry && carry.id === ID && Array.isArray(carry.data) && (carry.v || 0) >= CV) return carry;
    try { const o = JSON.parse(LS('ylr_cache_' + ID) || 'null'); if (o && Array.isArray(o.data) && (o.v || 0) >= CV) return o; } catch (e) {}
    return null;
  };

  /* ---------- 상품 페이지에서 상품 정보 읽기 ---------- */
  const scrapeGoods = () => {
    const txt = document.body.innerText;
    const urls = [...document.querySelectorAll('meta[property="og:url"]')].map(m => m.content || '');
    const fresh = !urls.length || urls.every(u => u.includes('/goods/' + ID));
    const metas = (p) => fresh ? [...document.querySelectorAll(`meta[property="${p}"]`)].map(m => m.content || '') : [];
    const titles = metas('og:title').map(s => s.replace(/\s*-\s*에이블리.*$/, '').trim());
    const name = titles[0] || '';
    const full = titles[titles.length - 1] || '';
    let market = '';
    if (name && full.endsWith(name) && full.length > name.length) market = full.slice(0, full.length - name.length).trim();
    const desc = metas('og:description').pop() || '';
    let cats = [];
    if (name && desc.includes(name)) cats = desc.slice(desc.indexOf(name) + name.length).split(',').map(s => s.trim()).filter(Boolean);
    const img = metas('og:image').filter(u => !/\.gif/i.test(u)).pop() || metas('og:image').pop() || '';
    let price = '';
    const ni = name ? txt.indexOf(name) : -1;
    if (ni >= 0) {
      let seg = txt.slice(ni + name.length, ni + name.length + 260);
      const cut = seg.search(/최대 [\d,]+원 받기|공유하기|나의 예상 구매가/);
      if (cut > 0) seg = seg.slice(0, cut);
      const nums = [...seg.matchAll(/([\d,]{4,})원/g)].map(m => +m[1].replace(/,/g, '')).filter(n => n >= 1000);
      if (nums.length) price = Math.min(...nums);
    }
    const num = (re) => { const m = txt.match(re); return m ? +m[1].replace(/,/g, '') : ''; };
    const buying = num(/([\d,]+)명이 이 상품을 구매하는 중/);
    const reviewCount = num(/리뷰\s*([\d,]+)\s*\n[^\n]*만족/) || num(/\n리뷰\s*([\d,]+)\s*\n/);
    const sat = num(/(\d+)%가 만족/);
    const after = (label) => {
      const m = txt.match(new RegExp('\\n' + label + '\\s*\\n([^\\n]+)'));
      const v = m ? m[1].trim() : '';
      return /참조|상세|별도표기|거래처|문의/.test(v) ? '' : v;
    };
    const origin = after('제조국');
    const material = after('소재 or 재질') || after('소재');
    let size = '';
    const a = txt.indexOf('AI 실측 사이즈');
    if (a >= 0) {
      const b = txt.indexOf('스캔 과정에서', a);
      const lines = txt.slice(a, b > 0 ? b : a + 800).split('\n').map(s => s.trim()).filter(Boolean);
      const si = lines.indexOf('사이즈');
      if (si >= 0) {
        const L = lines.slice(si + 1);
        const isNum = (s) => /^[\d.]+$/.test(s);
        const fn = L.findIndex(isNum);
        if (fn > 1) {
          const cols = L.slice(0, fn - 1);
          const short = (c) => c === '소매길이' ? '소매' : c === '소매단면' ? '소매단면' : c.replace(/단면$/, '');
          const rows = [];
          let i = fn - 1;
          while (i < L.length && !isNum(L[i])) {
            const label = L[i];
            const vals = L.slice(i + 1, i + 1 + cols.length);
            if (vals.length < cols.length || !vals.every(isNum)) break;
            rows.push({ label, vals });
            i += 1 + cols.length;
          }
          size = rows.map(r => (rows.length > 1 || !/^free$/i.test(r.label) ? r.label + ' ' : '') + cols.map((c, k) => short(c) + r.vals[k]).join(' ')).join('\n');
        }
      }
    }
    // 상품명이 바뀐 상품은 위 방식이 안 맞음 → 사진 아래 쇼핑몰 이름(제목 앞부분과 같은 짧은 글자)을 찾음
    if (!market && full) {
      const ft = full + ' ';
      let best = '';
      document.querySelectorAll('div,span,a,p').forEach(e => { if (e.children.length > 2) return; const t = (e.innerText || '').replace(/\s*[>›]\s*$/, '').trim(); if (t && t.length > best.length && t.length < 30 && !t.includes('\n') && ft.startsWith(t + ' ')) best = t; });
      market = best;
    }
    if (!market) { const a = [...document.querySelectorAll('a[href*="/market"]')].map(x => x.textContent.trim()).find(t => t && t.length < 30); if (a) market = a.replace(/\s*>$/, ''); }
    const g = { id: ID, name, market, cats, img, price, buying, reviewCount, sat, origin, material, size, at: Date.now() };
    Object.keys(g).forEach(k => { if (g[k] === '' || (Array.isArray(g[k]) && !g[k].length)) delete g[k]; });
    return g;
  };
  const goReviews = (G, msg) => {
    const auto = document.documentElement.dataset.ylrUs === '1';
    setCarry({ id: ID, G, auto });
    if (auto) msg = '리뷰를 모으러 잠깐 이동해요.\n다 모으면 이 상품 페이지로 자동으로 돌아와요.';
    toast(msg, 4000);
    setTimeout(() => { document.getElementById('ylr-toast')?.remove(); location.href = `https://m.a-bly.com/goods/${ID}/reviews`; }, 1500);
  };

  // 시즌 캘린더에서 링크로 시작한 분석 (같은 탭 안에서만 유지)
  const goRec = (() => { if (VIEW) return null; try { const g = JSON.parse(sessionStorage.getItem('ylr_go') || 'null'); return g && String(g.id) === ID && Date.now() - g.t < 20 * 60e3 ? g : null; } catch (e) { return null; } })();
  let G, R0;
  if (VIEW) { G = { ...(VIEW.G || {}), id: ID }; R0 = (VIEW.rows || []).map(unpackS); }
  else if (!onM || !isReviews) {
    if (onGoods) {
      let fresh = {};
      try { fresh = scrapeGoods(); } catch (e) {}
      const c = loadCache();
      // 페이지가 덜 떠서 비어 있는 값은 저장된 값을 지우지 않게
      const nz = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length)));
      fresh = nz(fresh);
      const tot = fresh.reviewCount || (c && c.G && c.G.reviewCount) || 0;
      if (c && !(goRec && (Date.now() - (c.at || 0) > 6 * 3600e3 || (tot && c.data.length < tot)))) { G = { ...(c.G || {}), ...fresh, id: ID }; R0 = c.data.map(unpack); }
      else if (goRec) { goReviews({ ...((c && c.G) || {}), id: ID, ...fresh }, '시즌 캘린더에서 분석을 시작했어요.'); return; }
      else { goReviews({ id: ID, ...fresh }, '처음 분석하는 상품이에요.\n리뷰 수집 페이지로 이동하면 「리뷰 분석」 버튼을 한 번 더 눌러주세요.'); return; }
    } else {
      const c = loadCache();
      if (c) { G = { ...(c.G || {}), id: ID }; R0 = c.data.map(unpack); }
      else { goReviews((carry && carry.id === ID && carry.G) || { id: ID }, '리뷰 분석 페이지로 이동해요.\n열리면 「리뷰 분석」 버튼을 한 번 더 눌러주세요.'); return; }
    }
  }

  /* ---------- 리뷰 수집 (m.a-bly.com 리뷰 페이지) ---------- */
  const S = window.__ylr = window.__ylr || { data: new Map(), hooked: false };
  /* 리뷰 수집
     - 이미 모은 리뷰(seed)는 버리지 않고 합침 → 다시 모아도 개수가 줄지 않음
     - 최신순 첫 페이지에서 이미 아는 리뷰가 나오면(=새 리뷰는 다 받음), 다음 페이지 요청을
       '이미 모은 가장 오래된 리뷰 다음'으로 바꿔서 이어 받음 → 처음부터 다시 내려가지 않음
     - 에이블리 응답이 느리거나 오류면 더 기다림 */
  const collect = async (G, seed) => {
    const RE = new RegExp('/goods/' + ID + '/reviews/\\?');
    S.id = ID;
    if (S.forId !== ID) { S.data = new Map(); S.forId = ID; S.sorted = false; }
    (seed || []).forEach(r => { if (!S.data.has(r.sno)) S.data.set(r.sno, { ...r, goods_sno: r.goods_sno || +ID, _seed: true }); });
    const seeds = [...S.data.values()].filter(r => r._seed);
    const oldest = seeds.length ? seeds.reduce((a, r) => (r.created_at < a.created_at ? r : a)) : null;
    S.seedN = seeds.length; S.jumpTo = null; S.jumped = false; S.err = 0; S.done = false;
    S.oldestSno = oldest ? oldest.sno : null;
    if (S.hookV !== 2) {
      S.hookV = 2; S.hooked = true;
      const take = (u, j) => {
        try {
          const ord = new URL(u, location.href).searchParams.get('order');
          if (ord !== 'LATEST' || !j || !Array.isArray(j.reviews)) return;
          let known = false;
          j.reviews.forEach(r => { const o = S.data.get(r.sno); if (o && o._seed) known = true; S.data.set(r.sno, r); });
          if (!j.reviews.length) S.done = true; // 마지막 페이지
          // 새 리뷰를 다 받고 이미 아는 구간에 들어옴 → 이어받기 지점으로 건너뛰기
          if (known && S.oldestSno && !S.jumped) { S.jumped = true; S.jumpTo = S.oldestSno; }
        } catch (e) {}
      };
      const fix = (u) => {
        if (S.jumpTo && RE.test(u) && /[?&]last_sno=/.test(u)) { const v = S.jumpTo; S.jumpTo = null; return u.replace(/([?&]last_sno=)[^&]*/, '$1' + v); }
        return u;
      };
      const of = window.fetch;
      window.fetch = async function (...a) {
        try {
          const u0 = (a[0] && a[0].url) || String(a[0]);
          if (RE.test(u0)) {
            const u1 = fix(u0);
            if (u1 !== u0) a[0] = typeof a[0] === 'string' || a[0] instanceof URL ? u1 : new Request(u1, a[0]);
            const r = await of.apply(this, a);
            if (!r.ok) S.err++;
            r.clone().json().then(j => take(u1, j)).catch(() => {});
            return r;
          }
        } catch (e) {}
        return of.apply(this, a);
      };
      const XO = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (m, u) {
        const args = [...arguments];
        if (RE.test(String(u))) {
          const u1 = fix(String(u)); args[1] = u1;
          this.addEventListener('load', () => { if (this.status >= 400) S.err++; try { take(u1, JSON.parse(this.responseText)); } catch (e) {} });
        }
        return XO.apply(this, args);
      };
    }
    const SORTS = ['추천순', '좋아요순', '최신순'];
    const visLeaves = (t) => [...document.querySelectorAll('body *')].filter(el => !el.closest('#' + PID) && el.children.length === 0 && el.textContent.trim() === t && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
    const curSort = () => { for (const el of document.querySelectorAll('body *')) { if (!el.closest('#' + PID) && el.children.length === 0 && SORTS.includes(el.textContent.trim()) && el.getClientRects().length) return el; } return null; };
    const pick = async (label) => {
      const c = curSort(); if (!c) return false;
      c.click(); await sleep(500);
      const opts = visLeaves(label).filter(el => el !== c);
      const o = opts[opts.length - 1];
      if (!o) { document.body.click(); return false; }
      o.click(); await sleep(900); return true;
    };
    const fresh = () => [...S.data.values()].filter(r => !r._seed).length;
    const fmt = (n) => (+n || 0).toLocaleString('ko-KR');
    if (!S.sorted) {
      // 최신순으로 처음부터 받기 시작 (새 리뷰 확인 → 이어받기 지점으로 건너뜀)
      toast('리뷰를 최신순으로 불러오는 중이에요…');
      window.scrollTo(0, 0); await sleep(300);
      const before = fresh();
      const c0 = curSort();
      if (c0 && c0.textContent.trim() === '최신순') await pick('추천순');
      if (!(await pick('최신순'))) { await sleep(800); await pick('최신순'); }
      for (let i = 0; i < 15 && fresh() === before; i++) await sleep(300);
      if (fresh() === before && !S.data.size) { toast('최신순 리뷰를 불러오지 못했어요. 정렬을 「최신순」으로 직접 바꾼 뒤 다시 눌러주세요.', 6000); return null; }
      S.sorted = true;
    }
    let last = S.data.size, stall = 0;
    for (let i = 0; i < 3000; i++) {
      if (stall && stall % 3 === 0) { window.scrollBy(0, -900); await sleep(300); }
      window.scrollTo(0, document.documentElement.scrollHeight);
      await sleep(S.err ? 1500 : 700);
      const n = S.data.size;
      toast(`리뷰 불러오는 중… ${fmt(n)}${G.reviewCount ? ' / ' + fmt(G.reviewCount) : ''}개${S.jumped ? '\n(이미 모은 리뷰 다음부터 이어받는 중)' : ''}${stall > 6 ? '\n(에이블리 응답 기다리는 중)' : ''}`);
      if (G.reviewCount && n >= G.reviewCount) break;
      if (S.done && stall > 3) break;
      const limit = G.reviewCount && n < G.reviewCount ? 70 : 14; // 총 개수보다 적으면 1분 가까이 기다림
      if (n === last) { if (++stall > limit) break; } else { stall = 0; last = n; }
    }
    document.getElementById('ylr-toast')?.remove();
    window.scrollTo(0, 0);
    return [...S.data.values()].filter(r => String(r.goods_sno) === ID);
  };

  let cachedAt = null;
  if (G && G.gname) G.name = G.gname;
  if (onM && isReviews) {
    const c = loadCache();
    G = { ...((c && c.G) || {}), ...((carry && carry.id === ID && carry.G) || {}), id: ID };
    { const m = document.body.innerText.match(/리뷰\s*([\d,]+)\s*개/); if (m) G.reviewCount = +m[1].replace(/,/g, ''); }
    const fresh = c && Date.now() - (c.at || 0) < 6 * 3600e3 && (!G.reviewCount || c.data.length >= G.reviewCount);
    if (fresh) { R0 = c.data.map(unpack); cachedAt = c.at; setCarry({ ...c, G: { ...c.G, ...G } }); }
    else {
      const got = await collect(G, c ? c.data.map(unpack) : []);
      if (!got) return;
      R0 = got;
      { const g1 = R0.find(r => r.goods_name); if (g1) G.gname = g1.goods_name; }
      saveCache(G, R0);
    }
    if (G.gname) G.name = G.gname;
    // 자동 모드(확장): 다 모았으면 상품 페이지로 자동 복귀 → 거기서 패널이 자동으로 뜸
    if (OPT.auto) {
      toast('리뷰를 다 모았어요.\n상품 페이지로 돌아가요.', 3000);
      setTimeout(() => {
        const back = `https://mobile.a-bly.com/goods/${ID}`;
        location.replace(back); // 수집 페이지는 방문 기록에서 빼서, 뒤로가기가 꼬이지 않게
      }, 1000);
    }
  } else if (VIEW) {
    cachedAt = VIEW.at || null;
    if (G.gname) G.name = G.gname;
  } else {
    const c = loadCache(); cachedAt = c && c.at;
    saveCache(G, R0, cachedAt); // 상품 페이지 쪽에도 보관 (분석 시각은 그대로)
  }

  if (G.market && G.name && G.name.startsWith(G.market + ' ')) G.name = G.name.slice(G.market.length + 1);

  /* ---------- 분석 ---------- */
  const EVAL = { 0: '만족해요', 1: '아쉬워요' };
  const SIZE = { 1: '작아요', 2: '잘 맞아요', 3: '커요' };
  const COLOR = { 1: '어두워요', 2: '화면과 같아요', 3: '밝아요' };
  const POS = [
    ['색감 예쁨', /(색감|색상|색깔|컬러|색이|색도)[^.!?\n]{0,12}(예쁘|예뻐|이쁘|이뻐|예뿌|이뿌|좋|찰떡|맘에)/],
    ['재질 부드러움·좋음', /(부드럽|부드러|보들|촉감|재질[^.!?\n]{0,8}(좋|굿|짱|만족)|퀄리티[^.!?\n]{0,6}(좋|굿))/],
    ['핏 예쁨', /(핏|fit)[^.!?\n]{0,8}(예쁘|예뻐|이쁘|이뻐|좋|짱|여리)/i],
    ['가성비', /(가성비|가격[^.!?\n]{0,8}(좋|착|저렴|대비))/],
    ['두께 적당', /(두께|두께감)[^.!?\n]{0,8}(적당|딱|좋)|봄에[^.!?\n]{0,8}딱|간절기[^.!?\n]{0,6}(딱|좋)/],
    ['코디 쉬움·데일리', /(데일리|휘뚜루|막 ?입|코디[^.!?\n]{0,8}(쉽|좋|편))/],
    ['키작녀도 잘 맞음', /(키작|작은 ?키|기장[^.!?\n]{0,6}딱|팔[^.!?\n]{0,6}(길이|기장)?[^.!?\n]{0,4}딱)/],
    ['배송 빠름', /배송[^.!?\n]{0,8}(빠르|빨라|빨리|빠름)/],
    ['안 비침', /안 ?비(쳐|치|침)|비침 ?(없|X)/],
  ];
  const NEG = [
    ['배송 느림', /(배송[^.!?\n]{0,10}(느리|느려|늦|오래|한참)|해외배송인줄)/],
    ['보풀', /보풀/],
    ['털빠짐·먼지', /(털 ?빠|털날|먼지)/],
    ['냄새', /냄새/],
    ['작음·크롭·낌', /(작아|작고|작네|작은 편|크롭|짧아|짧고|끼어|끼고|낑)/],
    ['큼·넉넉', /(커요|크고|너무 커|많이 커|커서|헐렁|오버핏이 심)/],
    ['색 어두움·탁함', /(어둡|어두운|어두워|탁해|탁한)/],
    ['색이 화면과 다름·밝음', /(너무 밝|생각보다 밝|화면[^.!?\n]{0,6}(다르|달라)|사진[^.!?\n]{0,6}(다르|달라)|색이 (다르|달라)|쨍하지 않|아님)/],
    ['얇음·비침', /(얇아|얇고|얇은|비쳐|비침|비춰)/],
    ['두꺼움·더움', /(두꺼|두툼|더워|더울|덥)/],
    ['불량·마감', /(단추[^.!?\n]{0,8}(떨어|빠져|없)|실밥|구멍|불량|하자|오염|올이 나|올 나|마감[^.!?\n]{0,6}(별로|안좋|아쉽))/],
    ['늘어남·줄어듦', /(늘어나|늘어져|줄어들|줄어듬|수축)/],
    ['까슬·따가움', /(까슬|따가|간지러|가려)/],
  ];
  const negated = (t, idx, len) => /^[^.!?\n]{0,12}(없|않|안 ?(나|생|일어|피|빠|보|비|느껴|들)|전혀|X|x|❌)/.test(t.slice(idx + len, idx + len + 18)) || /(안|전혀|없이)\s?$/.test(t.slice(Math.max(0, idx - 3), idx));
  const hits = (r, list) => {
    const t = (r.contents || '').replace(/\s+/g, ' ');
    const out = [];
    for (const [k, re] of list) { const m = t.match(re); if (m && !negated(t, m.index, m[0].length)) out.push(k); }
    return out;
  };
  let R = [], levels = 1, months = [], optLevel = 0;
  const prepare = (list) => {
    R = list.slice().sort((a, b) => a.created_at < b.created_at ? 1 : -1);
    R.forEach(r => { r._pos = r.kp ? r.kp.map(i => (POS[i] || [''])[0]).filter(Boolean) : hits(r, POS); r._neg = r.kn ? r.kn.map(i => (NEG[i] || [''])[0]).filter(Boolean) : hits(r, NEG); r._m = r.created_at.slice(0, 7); r._d = r.created_at.slice(0, 10); r._flat = (r.contents || '').replace(/\s+/g, '').toLowerCase(); });
    levels = Math.max(1, ...R.map(r => (r.goods_option || []).length));
    months = [...new Set(R.map(r => r._m))].sort();
  };
  prepare(R0);
  /* 추가 구성 (예: 니트 + 나시 추가 구매)
     - 2단계 이후 옵션 중 '나시선택안함 X' 같은 '선택 안 함' 값이 있는 단계를 추가 구성으로 봄
     - 추가 구성 이름은 '화이트(나시)'의 괄호 안 / '나시선택안함'의 앞부분에서 가장 많이 나온 말
     - 본품 컬러는 '핑크(니트)' → '핑크'처럼 끝 괄호를 떼고, '[배송지연]' 같은 대괄호 메모도 뗌 */
  const NONE_RE = /(선택\s*안\s*함|미\s*선택|추가\s*안\s*함|구매\s*안\s*함|^\s*x\s*$|없음\s*x)/i;
  let ADD = null;
  for (let lv = 1; lv < levels && !ADD; lv++) {
    const vals = R.map(r => ((r.goods_option || [])[lv] || '').trim()).filter(Boolean);
    const none = vals.filter(v => NONE_RE.test(v));
    if (!none.length || none.length === vals.length) continue;
    const nm = {};
    vals.forEach(v => { if (NONE_RE.test(v)) { const m = v.match(/^(.+?)\s*(선택|추가|구매|미선택)/); if (m) nm[m[1].trim()] = (nm[m[1].trim()] || 0) + 1; } else { const m = v.match(/\(([^)]+)\)\s*$/); if (m) nm[m[1].trim()] = (nm[m[1].trim()] || 0) + 1; } });
    const top = Object.entries(nm).sort((a, b) => b[1] - a[1])[0];
    if (top) ADD = { lv, name: top[0] };
  }
  const addVal = (r) => ADD ? ((r.goods_option || [])[ADD.lv] || '').trim() : '';
  const addOffered = (r) => { const v = addVal(r); return !!v && (NONE_RE.test(v) || v.includes(ADD.name)); };
  const isAdd = (r) => { const v = addVal(r); return !!v && !NONE_RE.test(v) && v.includes(ADD.name); };
  const addOpt = (r) => addVal(r).replace(/\s*\([^)]*\)\s*$/, '').trim() || addVal(r);
  const clean0 = (v) => { v = v.replace(/\[[^\]]*\]/g, '').trim(); if (ADD) v = v.replace(/\s*\([^)]*\)\s*$/, '').trim(); return v; };
  const optOf = (r) => { const v = ((r.goods_option || [])[optLevel] || '').trim(); return (optLevel === 0 ? clean0(v) : v) || '(없음)'; };

  /* ---------- 패널 ---------- */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => (+n || 0).toLocaleString('ko-KR');
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const today = new Date(); const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const catMap = (cats, name) => {
    const s = (cats || []).join(' ') + ' ' + (name || '');
    if (/원피스/.test(s)) return '원피스';
    if (/스커트|치마/.test(s)) return '스커트';
    if (/아우터|가디건|자켓|재킷|코트|점퍼|패딩|베스트|조끼|집업/.test(s)) return '아우터';
    if (/바지|팬츠|슬랙스|데님|청바지|레깅스|조거/.test(s)) return '팬츠';
    if (/상의|니트|티셔츠|블라우스|셔츠|맨투맨|후드|나시|탑/.test(s)) return '상의';
    if (/가방|모자|벨트|액세서리|양말|주얼리|소품/.test(s)) return '패션소품';
    return '';
  };
  const qRegex = (q) => { const cs = [...q.replace(/\s+/g, '')]; if (!cs.length) return null; return new RegExp(cs.map(c => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'), 'gi'); };
  const hl = (text, re) => {
    if (!re) return esc(text);
    let out = '', last = 0; re.lastIndex = 0; let m;
    while ((m = re.exec(text))) { if (!m[0]) { re.lastIndex++; continue; } out += esc(text.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>'; last = m.index + m[0].length; }
    return out + esc(text.slice(last));
  };

  document.getElementById(PID)?.remove();
  const box = document.createElement('div');
  box.id = PID;
  box.dataset.id = ID;
  box.dataset.at = String(cachedAt || Date.now());
  if (VIEW && VIEW.mount) { box.className = 'inl' + (VIEW.xlOnly ? ' xlonly' : ''); VIEW.mount.appendChild(box); } else document.body.appendChild(box);
  const st = document.createElement('style');
  st.textContent = `#${PID}{position:fixed;top:0;right:0;width:min(700px,100vw);height:100vh;overflow:auto;z-index:2147483646;background:#fbfaf8;color:#222;font:15px/1.6 -apple-system,"Pretendard","Malgun Gothic",sans-serif;box-shadow:-8px 0 30px rgba(0,0,0,.18);border-left:1px solid #e5e1da;text-align:left}
#${PID} *{box-sizing:border-box;font-family:inherit}
#${PID}.xlonly{border:0}
#${PID}.xlonly .hd,#${PID}.xlonly section:not(.xlsec){display:none}
#${PID}.xlonly section.xlsec{border:0;padding:4px 2px}
#${PID}.inl{position:static;width:100%;height:auto;overflow:visible;z-index:auto;box-shadow:none;border:1px solid #e5e1da;border-radius:12px;color:#222}
#${PID}.inl .hd{border-radius:12px 12px 0 0}
#${PID} .hd{position:sticky;top:0;background:#fbfaf8;border-bottom:1px solid #e5e1da;padding:12px 18px;display:flex;align-items:center;gap:10px;z-index:2}
#${PID} .hd b{font-size:18px;flex:1}
#${PID} .x{border:0;background:#eee;border-radius:8px;width:36px;height:36px;cursor:pointer;font-size:18px}
#${PID} section{padding:14px 18px;border-bottom:1px solid #ece8e1}
#${PID} h4{margin:0 0 10px;font-size:15px;color:#7a6f62;letter-spacing:.02em}
#${PID} .kp{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
#${PID} .kp div{background:#fff;border:1px solid #ece8e1;border-radius:10px;padding:8px 10px}
#${PID} .kp span{display:block;color:#8a8178;font-size:13px}
#${PID} .kp em{font-style:normal;font-size:21px;font-weight:700}
#${PID} .kp em .sub{font-size:13px;font-weight:600;color:#8a8178;margin-left:5px}
#${PID} .kp em .dn{color:#b0412e}
#${PID} .kp .order{grid-column:1/-1;background:#fbeee9;border-color:#e9b9ab;display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
#${PID} .kp .order span{display:inline;color:#8a3b25;font-weight:700}
#${PID} .kp .order em{color:#b0412e}
#${PID} .kp .order small{color:#8a6a5e;font-size:13px}
#${PID} .cw{position:relative}
#${PID} .tip{display:none;position:absolute;top:-6px;transform:translateY(-100%);background:#222;color:#fff;border-radius:9px;padding:8px 11px;font-size:13px;line-height:1.5;white-space:nowrap;pointer-events:none;z-index:3;box-shadow:0 6px 18px rgba(0,0,0,.2)}
#${PID} .tip .h{font-weight:700;margin-bottom:2px}
#${PID} .tip .g{color:#bbb}
#${PID} .tip b.t1{background:#5d6b38;color:#fff;border-radius:4px;padding:0 5px;font-weight:600}
#${PID} .tip b.t2{background:#c07a1c;color:#fff;border-radius:4px;padding:0 5px;font-weight:600}
#${PID} .tip b.t3{background:#b0412e;color:#fff;border-radius:4px;padding:0 5px;font-weight:600}
#${PID} .lg{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:8px;font-size:13px;color:#6f675e}
#${PID} .lg i{display:inline-block;width:14px;height:10px;border-radius:2px;margin-right:5px;vertical-align:middle}
#${PID} tr.rt2 td{font-size:12px;color:#6f675e;background:#fcfbf8;overflow:visible;text-overflow:clip;padding:3px 1px;letter-spacing:-.3px}
#${PID} tr.rt2 td:first-child{font-size:13px;padding:3px}
#${PID} tr.rt2 td.down{color:#b0412e;font-weight:700}
#${PID} tr.rt2 td.up{color:#3d7a3d}
#${PID} select,#${PID} input[type=text],#${PID} input[type=search],#${PID} input[type=number],#${PID} textarea{border:1px solid #d9d3ca;border-radius:7px;padding:5px 7px;background:#fff;font-size:14px;color:#222}
#${PID} .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
#${PID} table{border-collapse:collapse;width:100%;font-size:15px;background:#fff;table-layout:fixed}
#${PID} table.fit{width:auto}
#${PID} table.fit th:not(:first-child):not(.sum):not(.pct){width:62px}
#${PID} .yr{font-weight:700;font-size:15px;margin:14px 0 6px}
#${PID} .yr:first-of-type{margin-top:0}
#${PID} .yr small{font-weight:400;color:#8a8178;font-size:13px;margin-left:6px}
#${PID} th,#${PID} td{border:1px solid #ece8e1;padding:3px 3px;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#${PID} th:first-child,#${PID} td:first-child{text-align:left;width:104px}
#${PID} td:first-child{white-space:normal;overflow-wrap:anywhere;word-break:keep-all;line-height:1.3;text-overflow:clip}
#${PID} th.sum,#${PID} td.sum{width:50px;font-weight:700}
#${PID} td.sum{background:#faf7f2}
#${PID} td:first-child{font-weight:700}
#${PID} td.pct{font-size:13px;text-overflow:clip;padding:3px 2px}
#${PID} th.pct,#${PID} td.pct{width:46px;color:#6f675e;border-right:2px solid #d9d3ca}
#${PID} th{background:#f3efe9;font-weight:600;font-size:13px;padding:4px 2px;text-overflow:clip}
#${PID} tr.tt td{font-weight:700;background:#faf7f2}
#${PID} .bar{display:flex;align-items:center;gap:8px;margin:3px 0}
#${PID} .bar span{width:110px;flex:none;overflow-wrap:anywhere;word-break:keep-all;line-height:1.3}
#${PID} .add{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}
#${PID} .add div{background:#fff;border:1px solid #ece8e1;border-radius:10px;padding:8px 10px}
#${PID} .add div span{display:block;font-size:13px;color:#6f675e}
#${PID} .add div em{font-style:normal;font-weight:700;font-size:20px}
#${PID} .add div small{font-size:13px;color:#6f675e;margin-left:4px}
#${PID} .add div.on{background:#f1f4e9;border-color:#c9d2ad}
#${PID} .bar i{display:block;height:14px;background:#7d8b5a;border-radius:3px}
#${PID} .bar b{font-weight:600;font-size:14px;color:#555}
#${PID} .rt{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
#${PID} b,#${PID} strong{font-weight:700}
#${PID} .rt div b{display:inline-block;font-weight:700;color:#222;margin-bottom:2px}
#${PID} .rt div{background:#fff;border:1px solid #ece8e1;border-radius:10px;padding:8px 10px;font-size:14px}
#${PID} .chips{display:flex;flex-wrap:wrap;gap:6px}
#${PID} .chip{border:1px solid #d9d3ca;background:#fff;border-radius:999px;padding:3px 10px;cursor:pointer;font-size:14px}
#${PID} .chip.on{background:#222;color:#fff;border-color:#222}
#${PID} .chip.neg{border-color:#e3b5a8}
#${PID} .rv{background:#fff;border:1px solid #ece8e1;border-radius:9px;padding:7px 10px;margin:5px 0;font-size:14px;cursor:pointer}
#${PID} .rv:hover{border-color:#c9c1b4}
#${PID} .rv .m{color:#6f675e;font-size:13px;display:flex;gap:6px;align-items:center}
#${PID} .rv .m b{margin-left:auto;font-weight:400;color:#aaa}
#${PID} .rv .pv{color:#555;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
#${PID} .rv .full{display:none;margin-top:6px;white-space:pre-wrap;color:#222}
#${PID} .rv.open .full{display:block}#${PID} .rv.open .pv{display:none}#${PID} .rv.open .m b{transform:rotate(180deg)}
#${PID} .rv .tg{display:inline-block;background:#f6e3dd;color:#8a3b25;border-radius:4px;padding:0 5px;font-size:12px}
#${PID} mark{background:#ffe27a;color:inherit;padding:0 1px;border-radius:2px}
#${PID} .q{flex:1 1 200px;font-size:15px!important;padding:8px 10px!important}
#${PID} .fg{display:grid;grid-template-columns:140px 1fr;gap:5px 8px;align-items:start}
#${PID} .fg label{font-size:14px;color:#5f574e;padding-top:5px}
#${PID} .fg textarea{width:100%;min-height:30px;resize:vertical}
#${PID} .fg input[type=text],#${PID} .fg select{width:100%}
#${PID} select,#${PID} input[type=number]{width:auto}
#${PID} .row select{max-width:100%}
#${PID} .fg .auto{font-size:13px;color:#9a9188;padding-top:6px}
#${PID} .btn{border:0;border-radius:9px;padding:8px 13px;cursor:pointer;font-weight:700;font-size:15px}
#${PID} .p{background:#222;color:#fff}
#${PID} .s{background:#ece8e1;color:#222}
#${PID} .g{background:#1e7d45;color:#fff}
#${PID} .warn{margin-top:10px;background:#fbeae6;border:1px solid #e9b9ab;color:#7a2c1b;border-radius:10px;padding:10px 12px;font-size:14px;font-weight:600}
#${PID} .info{margin-top:8px;font-size:13px;color:#8a8178;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#${PID} .info .btn{padding:4px 10px;font-size:13px}
#${PID} .note{font-size:13px;color:#8a8178;margin-top:6px}
#${PID} .ok{font-weight:700;font-size:14px}
#${PID} details.set{margin-top:10px;font-size:14px}
#${PID} details.set summary{cursor:pointer;color:#7a6f62}
#${PID} details.set input{width:100%;margin:6px 0}`;
  box.appendChild(st);

  const hd = document.createElement('div'); hd.className = 'hd';
  hd.innerHTML = `<b>여늘 리뷰 분석 <small style="font-weight:400;color:#999">v${VER}</small></b><button class="x" title="닫기">✕</button>`;
  hd.querySelector('.x').onclick = () => { window.__ylrClosed = ID + ':' + box.dataset.at; box.remove(); };
  box.appendChild(hd);

  const state = { from: months[0], to: months[months.length - 1], color: '', mode: 'all', kw: '', q: '', rvOpen: false, shown: 60, open: new Set() };
  const inRange = (r) => r._m >= state.from && r._m <= state.to;
  let STATS = null;

  const refresh = async () => {
    if (onM && isReviews) {
      box.style.display = 'none';
      const got = await collect(G, R);
      box.style.display = '';
      if (!got) return;
      prepare(got); saveCache(G, R); cachedAt = null; box.dataset.at = String(Date.now());
      state.from = months[0]; state.to = months[months.length - 1];
      render(); fillRow(true);
    } else {
      LS('ylr_cache_' + ID, null);
      goReviews(G, '리뷰를 새로 불러오러 리뷰 페이지로 이동해요.\n열리면 「리뷰 분석」 버튼을 한 번 더 눌러주세요.');
    }
  };

  const body = document.createElement('div');
  box.appendChild(body);

  const render = () => {
    const RR = R.filter(inRange);
    const ms = months.filter(m => m >= state.from && m <= state.to);
    const by = {};
    RR.forEach(r => { const c = optOf(r); by[c] = by[c] || { t: 0 }; by[c][r._m] = (by[c][r._m] || 0) + 1; by[c].t++; });
    const colors = Object.keys(by).sort((a, b) => by[b].t - by[a].t);
    const maxT = Math.max(1, ...colors.map(c => by[c].t));
    const cnt = (f) => { const o = {}; RR.forEach(r => { const k = f(r); o[k] = (o[k] || 0) + 1; }); return o; };
    const ev = cnt(r => r.eval), sz = cnt(r => r.size_rate), cl = cnt(r => r.color_rate);
    const posC = {}, negC = {};
    RR.forEach(r => { r._pos.forEach(k => posC[k] = (posC[k] || 0) + 1); r._neg.forEach(k => negC[k] = (negC[k] || 0) + 1); });
    const posL = Object.entries(posC).sort((a, b) => b[1] - a[1]);
    const negL = Object.entries(negC).sort((a, b) => b[1] - a[1]);
    const allSat = pct(R.filter(r => r.eval === 0).length, R.length);
    // 예상 판매량·하루 평균: 구매중×0.6 ÷ (분석일 − 첫 리뷰일)
    const est = G.buying ? Math.round(G.buying * 0.6) : 0;
    const aDay = new Date(cachedAt || Date.now()); aDay.setHours(0, 0, 0, 0);
    const first = R.length ? new Date(R[R.length - 1]._d + 'T00:00:00') : null;
    const days = first ? Math.max(1, Math.round((aDay - first) / 864e5)) : 0;
    const perDay = est && days ? est / days : 0;
    // 피크·로우시즌: 선택 기간 월별 리뷰 수 기준 (진행 중인 이번 달은 로우시즌에서 제외)
    const curM = `${aDay.getFullYear()}-${String(aDay.getMonth() + 1).padStart(2, '0')}`;
    const mc = ms.map(m => [m, RR.filter(r => r._m === m).length]);
    const peak = mc.reduce((a, b) => b[1] > a[1] ? b : a, ['', -1]);
    // 급감 시점: 달마다 '하루 평균 리뷰 수'(첫 리뷰일·분석일로 잘린 달은 실제 일수로 나눔)를 구하고
    // 전월 대비 가장 크게 떨어진 달을 찾음 (전월 리뷰 10개 미만, 7일 미만 진행된 달은 제외)
    const mDays = (m) => {
      const [y, mo] = m.split('-').map(Number);
      let a = new Date(y, mo - 1, 1), b = new Date(y, mo, 0);
      if (first && first > a) a = first;
      if (aDay < b) b = aDay;
      return Math.max(0, Math.round((b - a) / 864e5) + 1);
    };
    const rate = {}; mc.forEach(([m, n]) => { const d = mDays(m); rate[m] = { n, d, r: d ? n / d : 0 }; });
    const chg = {};
    ms.forEach((m, i) => { if (!i) return; const p = rate[ms[i - 1]], c = rate[m]; if (p.r > 0 && p.n >= 10 && c.d >= 7) chg[m] = (c.r - p.r) / p.r; });
    const ym = (m) => m ? m.slice(2).replace('-', '.') : '-';

    /* 주간 추이 + 발주 마감
       - 주(월~일)마다 리뷰 수를 세고, 첫 주·이번 주처럼 덜 찬 주는 7일 기준으로 환산
       - 앞뒤 1주씩 묶은 3주 이동평균으로 피크 주를 찾음
       - 피크 뒤 이동평균이 피크의 절반 아래로 처음 떨어진 주 = 리뷰 하락 주
       - 판매 하락 추정일 = 리뷰 하락 주 시작일 − 리뷰 지연(일)
       - 발주 마감 = 판매 하락 추정일 − 리드타임(일) */
    const lead = Math.max(0, +(LS('ylr_lead') || 14)), lag = Math.max(0, +(LS('ylr_lag') || 10));
    const DAY = 864e5;
    const monday = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
    const W = [];
    if (RR.length) {
      const w0 = monday(RR[RR.length - 1]._d + 'T00:00:00');
      const [ty, tm] = state.to.split('-').map(Number);
      const endD = new Date(Math.min(+aDay, +new Date(ty, tm, 0)));
      for (let t = new Date(w0); t <= endD; t = new Date(+t + 7 * DAY)) W.push({ s: t, n: 0 });
      RR.forEach(r => { const i = Math.round((monday(r._d + 'T00:00:00') - w0) / (7 * DAY)); if (W[i]) W[i].n++; });
      W.forEach(w => {
        const lo = Math.max(+w.s, first ? +first : +w.s), hi = Math.min(+w.s + 6 * DAY, +endD);
        w.d = Math.max(1, Math.round((hi - lo) / DAY) + 1);
        w.r = w.n / w.d * 7;
      });
      W.forEach((w, i) => { const a = W.slice(Math.max(0, i - 1), i + 2); w.sm = a.reduce((x, y) => x + y.r, 0) / a.length; });
    }
    // 시즌별 급감 시작·발주 마감 (전체 리뷰 기준, 선택 기간과 상관없이)
    const thr = Math.min(0.9, Math.max(0.1, (+(LS('ylr_thr') || 50)) / 100));
    const SZ = ylrSeasons(R.map(r => r._d), cachedAt || Date.now(), lead, lag, thr);
    const SS = SZ.seasons, LAST = SS[SS.length - 1] || null, PRED = SZ.pred;
    const USE = LAST && LAST.orderBy ? LAST : null;
    const dropMs = new Set(SS.filter(s => s.dropM).map(s => s.dropM));
    const wIdx = (d) => d ? W.findIndex(w => +w.s === +d) : -1;
    const pwSet = new Set(SS.map(s => wIdx(s.peakWeek)).filter(i => i >= 0));
    const pw = LAST ? wIdx(LAST.peakWeek) : -1;
    const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
    const ymd2 = (d) => d ? `${d.getFullYear() % 100}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}` : '-';
    const sLabel = (s) => `${ym(s.peakM)} 피크 시즌`;
    const saleDrop = USE ? USE.saleDrop : null, orderBy = USE ? USE.orderBy : null;
    let CH = null;
    const chart = (() => {
      if (!W.length) return '<div class="note">선택 기간에 리뷰가 없어요.</div>';
      const VW = 640, VH = 190, L = 30, Rt = 6, T = 14, B = 24, n = W.length;
      const max = Math.max(1, ...W.map(w => Math.max(w.r, w.sm)));
      const nice = Math.ceil(max * 1.25 / 5) * 5; // 위쪽에 막대 숫자·표시 글씨 자리
      const bw = (VW - L - Rt) / n;
      const x = (i) => L + i * bw, y = (v) => T + (VH - T - B) * (1 - v / nice);
      const xd = (d) => L + ((+d - +W[0].s) / (7 * DAY)) * bw;
      let g = '';
      [0, nice / 2, nice].forEach(v => { g += `<line x1="${L}" x2="${VW - Rt}" y1="${y(v)}" y2="${y(v)}" stroke="#ece8e1"/><text x="${L - 5}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#9a9188">${Math.round(v)}</text>`; });
      W.forEach((w, i) => {
        const partial = w.d < 7;
        const bwd = Math.max(1, Math.min(bw - 2, 26)); // 주가 적어도 막대가 너무 넓지 않게
        g += `<rect data-b="${i}" x="${x(i) + (bw - bwd) / 2}" y="${y(w.r)}" width="${bwd}" height="${Math.max(0, VH - B - y(w.r))}" rx="2" fill="${pwSet.has(i) ? '#5d6b38' : '#b9c39a'}" ${partial ? 'fill-opacity=".45"' : ''}/>`;
      });
      g += `<polyline fill="none" stroke="#2f3a1a" stroke-width="2" points="${W.map((w, i) => `${x(i) + bw / 2},${y(w.sm)}`).join(' ')}"/>`;
      // 막대 위 숫자(그 주 리뷰 수). 주가 많으면 리뷰가 많은 주 → 리뷰가 없는 주 순서로, 글씨가 겹치지 않는 것만
      {
        const idx = W.map((w, i) => i);
        let pick;
        if (bw >= 16) pick = idx;
        else {
          const top = idx.filter(i => W[i].n > 0).sort((a, b) => W[b].n - W[a].n).slice(0, Math.max(4, Math.min(10, Math.round(n / 5))));
          const zero = idx.filter(i => W[i].n === 0);
          pick = [...top, ...zero];
        }
        const used = [];
        pick.forEach(i => {
          const cx = x(i) + bw / 2, lab = String(W[i].n), wdt = lab.length * 6 + 4;
          if (used.some(u => Math.abs(u - cx) < (wdt + 6) / 2 + 3)) return;
          used.push(cx);
          const yy = W[i].n ? y(W[i].r) - 3 : VH - B - 3;
          g += `<text x="${cx}" y="${Math.max(T + 8, yy)}" font-size="10" font-weight="700" text-anchor="middle" fill="${W[i].n ? (pwSet.has(i) ? '#3d4a1f' : '#5d6b38') : '#b0412e'}" paint-order="stroke" stroke="#fff" stroke-width="3" pointer-events="none">${lab}</text>`;
        });
      }
      // 월이 바뀌는 주마다 표시하되, 앞 글씨와 너무 가까우면 건너뜀. 연도는 처음과 1월에만
      let lastM = -1, lastX = -999, lastY = -1;
      W.forEach((w, i) => {
        const m = w.s.getMonth(), yy = w.s.getFullYear();
        if (m === lastM) return;
        lastM = m;
        const xx = x(i) + 1;
        const withYear = lastY !== yy;
        const label = withYear ? `${String(yy).slice(2)}.${m + 1}월` : `${m + 1}월`;
        const need = withYear ? 44 : 30;
        if (xx - lastX < need) return;
        if (xx > VW - Rt - 22) return;
        lastX = xx; lastY = yy;
        g += `<line x1="${xx - 1}" x2="${xx - 1}" y1="${VH - B}" y2="${VH - B + 4}" stroke="#c9c1b4"/><text x="${xx}" y="${VH - 7}" font-size="11" fill="${withYear ? '#3d362e' : '#7a6f62'}" font-weight="${withYear ? 700 : 400}">${label}</text>`;
      });
      // 발주 마감 글씨는 선 왼쪽, 판매 하락 글씨는 선 오른쪽 + 한 줄 아래 (겹치지 않게)
      const mark = (d, color, label, dash, side, row) => {
        if (!d) return; const xx = xd(d); if (xx < L - 1 || xx > VW - Rt + 1) return;
        let anchor = side, tx = side === 'end' ? xx - 4 : xx + 4;
        if (side === 'end' && xx < L + 60) { anchor = 'start'; tx = xx + 4; }
        if (side === 'start' && xx > VW - 70) { anchor = 'end'; tx = xx - 4; }
        g += `<line x1="${xx}" x2="${xx}" y1="${T - 4}" y2="${VH - B}" stroke="${color}" stroke-width="2" ${dash ? 'stroke-dasharray="4 3"' : ''}/><text x="${tx}" y="${T + 6 + row * 14}" font-size="11" font-weight="700" fill="${color}" text-anchor="${anchor}" paint-order="stroke" stroke="#fff" stroke-width="3">${label}</text>`;
      };
      SS.forEach(s => { mark(s.orderBy, '#b0412e', '발주 마감', false, 'end', 0); mark(s.saleDrop, '#c07a1c', '판매 하락', true, 'start', 1); });
      if (PRED) { mark(PRED.orderBy, '#b0412e', '발주 마감(예상)', true, 'end', 0); }
      W.forEach((w, i) => { g += `<rect data-i="${i}" x="${x(i)}" y="${T - 4}" width="${bw}" height="${VH - B - T + 4}" fill="transparent" style="cursor:pointer"/>`; });
      CH = { VW, L, bw };
      return `<div class="cw"><svg viewBox="0 0 ${VW} ${VH}" width="100%" style="display:block;background:#fff;border:1px solid #ece8e1;border-radius:10px">${g}</svg><div class="tip"></div></div>`;
    })();
    STATS = { RR, colors, by, posL, negL, sz, cl, ev };
    const mOpts = months.map(m => `<option value="${m}">${m}</option>`).join('');
    const age = cachedAt ? Math.round((Date.now() - cachedAt) / 60000) : null;
    const ageTxt = age === null ? '방금 불러옴' : age < 60 ? `${age}분 전에 불러온 결과` : age < 1440 ? `${Math.round(age / 60)}시간 전에 불러온 결과` : `${Math.round(age / 1440)}일 전에 불러온 결과`;

    body.innerHTML = `
<section>
  <div style="font-weight:700;margin-bottom:6px">${esc(G.market ? G.market + ' · ' : '')}${esc(G.name || '')}</div>
  <div class="kp">
    <div><span>불러온 리뷰</span><em>${fmt(R.length)}</em></div>
    <div><span>선택 기간</span><em>${fmt(RR.length)}</em></div>
    <div><span>만족도</span><em>${G.sat || allSat}%</em></div>
    <div><span>구매중</span><em>${G.buying ? fmt(G.buying) : '-'}</em></div>
    <div title="구매중 × 0.6"><span>예상 판매량</span><em>${est ? fmt(est) : '-'}</em></div>
    <div title="${first ? `예상 판매량 ÷ ${days}일 (${R[R.length - 1]._d} 첫 리뷰 ~ 분석일)` : ''}"><span>하루 평균</span><em>${perDay ? perDay.toLocaleString('ko-KR', { maximumFractionDigits: 1 }) : '-'}</em></div>
    <div title="${peak[0] ? `리뷰 ${peak[1]}개` : ''}"><span>피크시즌</span><em>${ym(peak[0])}${peak[0] ? `<small class="sub">${fmt(peak[1])}개</small>` : ''}</em></div>
    <div title="${USE ? `${sLabel(USE)}: 하루 ${USE.peakR.toFixed(1)}개 → ${ym(USE.dropM)} 하루 ${USE.dropR.toFixed(1)}개 (피크의 ${Math.round(thr * 100)}% 아래로 처음 떨어진 달). 리뷰는 구매 1~2주 뒤에 달려서 실제 판매 감소는 조금 더 일찍 시작돼요.` : PRED ? `이번 시즌은 아직 꺾이지 않았어요. 지난 시즌(${sLabel(PRED.from)})은 ${ym(PRED.from.dropM)}에 급감 → 같은 흐름이면 ${ym(PRED.dropM)}` : '시즌 피크 뒤 뚜렷하게 떨어진 달이 아직 없어요'}"><span>급감 시작</span><em>${USE ? `${ym(USE.dropM)}<small class="sub dn">▼${Math.round(USE.pct * 100)}%</small>` : PRED ? `${ym(PRED.dropM)}<small class="sub">예상 · 지난 ${ym(PRED.from.dropM)}</small>` : '-'}</em></div>
    <div class="order"><span>발주 마감</span><em>${USE ? ymd2(USE.orderBy) : PRED ? `${ymd2(PRED.orderBy)} <small style="font-size:13px">예상</small>` : '-'}</em><small>${USE ? `${sLabel(USE)} · 피크 ${md(USE.peakWeek)} 주 → 리뷰 절반 ${md(USE.dropWeek)} 주 − 리뷰 지연 ${lag}일 − 리드타임 ${lead}일` : PRED ? `이번 시즌 진행 중 · 지난 시즌 발주 마감 ${ymd2(PRED.from.orderBy)}에 1년을 더한 날짜` : '시즌 피크 뒤 하락이 아직 안 보여요'}</small></div>
  </div>
  ${!VIEW && G.reviewCount && R.length < G.reviewCount ? `<div class="warn">리뷰 ${fmt(G.reviewCount)}개 중 ${fmt(R.length)}개만 불러왔어요. 오래된 달이 빠져 있을 수 있어요. <button class="btn p" data-a="more" style="margin-top:8px;display:block">이어서 불러오기</button></div>` : ''}
  ${VIEW && G.reviewCount && R.length !== G.reviewCount ? `<div class="warn">에이블리 리뷰 ${fmt(G.reviewCount)}개 중 ${fmt(R.length)}개만 불러온 분석이에요. ${VIEW.onReanalyze ? '<button class="btn p" data-a="rean" style="margin-top:8px;display:block">다시 분석하기</button>' : ''}</div>` : ''}
  ${VIEW ? `<div class="info"><span>${cachedAt ? new Date(cachedAt).toLocaleDateString('ko-KR') + ' 분석 기준' : ''}</span><a class="btn s" href="https://mobile.a-bly.com/goods/${ID}" target="_blank" rel="noopener" style="text-decoration:none">에이블리에서 열기</a></div>` : `<div class="info"><span>${ageTxt}</span><button class="btn s" data-a="refresh">새로 불러오기</button>${onM ? `<a class="btn p" href="https://mobile.a-bly.com/goods/${ID}" style="text-decoration:none">상품 페이지로 돌아가기</a><span>돌아가서 북마크를 한 번 누르면 이 결과가 바로 떠요</span>` : ''}</div>`}
  ${!VIEW && !G.price && !G.buying ? '<div class="note">상품 상세 페이지에서 버튼을 누르고 오면 판매가·구매중·소재·실측도 자동으로 채워져요.</div>' : ''}
</section>
<section>
  <h4>기간 · 옵션 기준</h4>
  <div class="row">
    <select data-k="from">${mOpts}</select> ~ <select data-k="to">${mOpts}</select>
    <button class="chip" data-q="all">전체 기간</button>
    ${levels > 1 ? `<select data-k="lv">${Array.from({ length: levels }, (_, i) => `<option value="${i}" ${i === optLevel ? 'selected' : ''}>옵션 ${i + 1}단계</option>`).join('')}</select>` : ''}
  </div>
</section>
<section>
  <h4>주간 리뷰 추이 · 발주 마감</h4>
  <div class="row" style="margin-bottom:8px">
    <label>리드타임 <input type="number" data-n="lead" value="${lead}" min="0" style="width:62px"> 일</label>
    <label style="margin-left:8px">리뷰 지연 <input type="number" data-n="lag" value="${lag}" min="0" style="width:62px"> 일</label>
    <label style="margin-left:8px" title="시즌 피크의 몇 % 아래로 떨어지면 급감으로 볼지">급감 기준 피크의 <input type="number" data-n="thr" value="${Math.round(thr * 100)}" min="10" max="90" step="5" style="width:62px"> %</label>
  </div>
  ${chart}
  <div class="lg"><span><i style="background:#b9c39a"></i>주간 리뷰</span><span><i style="background:#5d6b38"></i>피크 주</span><span><i style="background:#2f3a1a;height:2px"></i>3주 이동평균</span><span><i style="background:#c07a1c;height:2px"></i>판매 하락 추정</span><span><i style="background:#b0412e;height:2px"></i>발주 마감</span></div>
  <div class="note">리드타임 = 발주해서 판매를 시작하기까지 걸리는 기간 · 리뷰 지연 = 구매부터 리뷰가 달리기까지 걸리는 기간. 시즌마다 따로 계산해요: 시즌 피크 주의 3주 평균이 급감 기준(피크의 ${Math.round(thr * 100)}%) 아래로 처음 떨어진 주에서 리뷰 지연과 리드타임을 뺀 날이 발주 마감이에요. 이번 시즌이 아직 안 꺾였으면 지난 시즌 날짜에 1년을 더해 「예상」으로 보여 줘요.</div>
</section>
<section>
  <h4>${ADD && optLevel === 0 ? '본품 ' : ''}컬러별 리뷰 수 (${esc(state.from)} ~ ${esc(state.to)})</h4>
  ${colors.map(c => `<div class="bar"><span title="${esc(c)}">${esc(c)}</span><i style="width:${Math.max(2, by[c].t / maxT * 380)}px"></i><b>${by[c].t} (${pct(by[c].t, RR.length)}%)</b></div>`).join('')}
</section>
<section>
  <h4>월별 × 컬러</h4>
  ${[...new Set(ms.map(m => m.slice(0, 4)))].map(yy => {
    const ym2 = ms.filter(m => m.startsWith(yy));
    const yTot = RR.filter(r => r._m.startsWith(yy)).length;
    const cy = colors.map(c => [c, ym2.reduce((a, m) => a + (by[c][m] || 0), 0)]).filter(([, n]) => n > 0);
    return `<div class="yr">${yy}년 <small>리뷰 ${fmt(yTot)}개</small></div>
  <table${ym2.length <= 6 ? ' class="fit"' : ''}><tr><th>컬러</th><th class="sum">합계</th><th class="pct">비율</th>${ym2.map(m => `<th>${+m.slice(5)}월</th>`).join('')}</tr>
  ${cy.map(([c, n]) => `<tr><td title="${esc(c)}">${esc(c)}</td><td class="sum">${n}</td><td class="pct">${pct(n, yTot)}%</td>${ym2.map(m => `<td>${by[c][m] || ''}</td>`).join('')}</tr>`).join('')}
  <tr class="tt"><td>합계</td><td class="sum">${yTot}</td><td class="pct">100%</td>${ym2.map(m => `<td>${RR.filter(r => r._m === m).length}</td>`).join('')}</tr>
  <tr class="rt2"><td title="한 달 중 실제로 판매된 일수로 나눈 하루 평균 리뷰 수">하루 리뷰</td><td class="sum"></td><td class="pct"></td>${ym2.map(m => `<td>${rate[m].r ? rate[m].r.toFixed(1) : ''}</td>`).join('')}</tr>
  <tr class="rt2"><td title="하루 리뷰 수 기준 전월 대비">전월 대비</td><td class="sum"></td><td class="pct"></td>${ym2.map(m => chg[m] === undefined ? '<td></td>' : `<td class="${dropMs.has(m) ? 'down' : chg[m] > 0 ? 'up' : ''}">${chg[m] > 0 ? '+' : ''}${Math.round(chg[m] * 100)}%</td>`).join('')}</tr></table>`;
  }).join('')}
  <div class="note">하루 리뷰 = 그 달 리뷰 수 ÷ 실제 판매 일수(첫 달은 첫 리뷰일부터, 이번 달은 오늘까지). 빨간 칸은 시즌 피크의 절반 아래로 처음 떨어진 달(급감 시작)이에요.</div>
</section>
${ADD ? (() => {
    const off = RR.filter(addOffered), A = off.filter(isAdd), nA = A.length, nO = off.length, nM = nO - nA;
    const ac = {}; A.forEach(r => { const k = addOpt(r); ac[k] = (ac[k] || 0) + 1; });
    const acL = Object.entries(ac).sort((a, b) => b[1] - a[1]);
    const am = ms.filter(m => off.some(r => r._m === m));
    const nm = esc(ADD.name);
    return `<section>
  <h4>추가 구성 · ${nm}</h4>
  <div class="add">
    <div><span>본품만 구매</span><em>${pct(nM, nO)}%</em><small>${fmt(nM)}개</small></div>
    <div class="on"><span>${nm}까지 함께 구매</span><em>${pct(nA, nO)}%</em><small>${fmt(nA)}개</small></div>
  </div>
  ${acL.length ? `<h4 style="font-size:14px">${nm} 옵션별</h4>${acL.map(([c, n]) => `<div class="bar"><span>${esc(c)}</span><i style="width:${Math.max(2, n / acL[0][1] * 300)}px"></i><b>${n} (${pct(n, nA)}%)</b></div>`).join('')}` : ''}
  ${am.length ? `<table style="margin-top:10px"${am.length <= 6 ? ' class="fit"' : ''}><tr><th>월</th>${am.map(m => `<th>${m.slice(2).replace('-', '.')}</th>`).join('')}</tr>
  <tr><td>본품만</td>${am.map(m => `<td>${off.filter(r => r._m === m && !isAdd(r)).length}</td>`).join('')}</tr>
  <tr><td>${nm} 함께</td>${am.map(m => `<td>${A.filter(r => r._m === m).length}</td>`).join('')}</tr>
  <tr class="tt"><td>함께 구매율</td>${am.map(m => { const o = off.filter(r => r._m === m).length; return `<td>${pct(A.filter(r => r._m === m).length, o)}%</td>`; }).join('')}</tr></table>` : ''}
  <div class="note">${nm} 선택지가 있던 리뷰 ${fmt(nO)}개 기준이에요${RR.length > nO ? ` (선택지가 없던 옛 옵션 리뷰 ${fmt(RR.length - nO)}개는 비율에서 빼고, 본품 컬러 수에는 넣었어요)` : ''}.</div>
</section>`;
  })() : ''}
<section>
  <h4>평가 (선택 기간)</h4>
  <div class="rt">
    <div><b>만족도</b><br>${[0, 1].map(k => `${EVAL[k]} ${ev[k] || 0} (${pct(ev[k] || 0, RR.length)}%)`).join('<br>')}</div>
    <div><b>사이즈</b><br>${[1, 2, 3].map(k => `${SIZE[k]} ${sz[k] || 0}`).join('<br>')}</div>
    <div><b>색상</b><br>${[1, 2, 3].map(k => `${COLOR[k]} ${cl[k] || 0}`).join('<br>')}</div>
  </div>
  <h4 style="margin-top:12px">좋은 점 키워드 <small style="font-weight:400">(누르면 해당 리뷰 본문)</small></h4>
  <div class="chips">${posL.map(([k, n]) => `<span class="chip ${state.kw === k ? 'on' : ''}" data-kw="${esc(k)}">${esc(k)} ${n}</span>`).join('') || '<span class="note">없음</span>'}</div>
  <h4 style="margin-top:12px">아쉬운 점 키워드</h4>
  <div class="chips">${negL.map(([k, n]) => `<span class="chip neg ${state.kw === k ? 'on' : ''}" data-kw="${esc(k)}">${esc(k)} ${n}</span>`).join('') || '<span class="note">없음</span>'}</div>
  <div class="note">키워드는 리뷰 본문에서 자동으로 찾은 참고용 집계예요.</div>
</section>
<section id="ylr-rv">
  <div class="row"><h4 style="margin:0;flex:1">리뷰 본문</h4><button class="btn ${state.rvOpen ? 's' : 'p'}" data-a="rv">${state.rvOpen ? '접기' : `${VIEW ? '리뷰 목록 보기' : '리뷰 본문 보기'} (${fmt(RR.length)}개)`}</button></div>
  ${state.rvOpen ? `${VIEW ? '<div class="note">저장한 기록에는 리뷰 본문이 없어서 날짜·옵션·평가·키워드만 보여요.</div>' : ''}<div class="row" style="margin-top:10px">
    ${VIEW ? '' : `<input type="search" class="q" data-k="q" placeholder="본문 검색 (예: 털빠짐 — 띄어쓰기 상관없이)" value="${esc(state.q)}">`}
    <select data-k="color"><option value="">전체 컬러</option>${colors.map(c => `<option ${state.color === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <select data-k="mode"><option value="all">전체 리뷰</option><option value="neg" ${state.mode === 'neg' ? 'selected' : ''}>아쉬운 리뷰만</option></select>
    ${state.kw ? `<span class="chip on" data-kw="${esc(state.kw)}">${esc(state.kw)} ✕</span>` : ''}
  </div><div class="note" data-cnt></div><div data-list></div>` : ''}
</section>`;
    body.appendChild(xl);

    const $ = (s) => body.querySelector(s);
    $('[data-k=from]').value = state.from;
    $('[data-k=to]').value = state.to;
    // 그래프 말풍선
    const cw = body.querySelector('.cw');
    if (cw && CH) {
      const tip = cw.querySelector('.tip'), svg = cw.querySelector('svg');
      const seasonAt = (d) => SS.filter(s => s.peakWeek && +s.peakWeek <= +d).pop();
      const inWeek = (d, w) => d && +d >= +w.s && +d < +w.s + 7 * DAY;
      const show = (i) => {
        const w = W[i]; if (!w) return;
        const end = new Date(+w.s + 6 * DAY);
        const tags = [];
        const se = seasonAt(w.s), peakSm = se ? se.peakSm : 0;
        if (pwSet.has(i)) tags.push('<b class="t1">시즌 피크 주</b>');
        SS.forEach(s => {
          if (inWeek(s.saleDrop, w)) tags.push('<b class="t2">판매 하락 추정</b>');
          if (inWeek(s.orderBy, w)) tags.push('<b class="t3">발주 마감</b>');
          if (s.dropWeek && +s.dropWeek === +w.s) tags.push(`<b class="t2">피크의 ${Math.round(thr * 100)}% 아래로 감소</b>`);
        });
        if (PRED && inWeek(PRED.orderBy, w)) tags.push('<b class="t3">발주 마감(예상)</b>');
        tip.innerHTML = `<div class="h">${md(w.s)} ~ ${md(end)}</div>
          <div>리뷰 <b>${w.n}</b>개${w.d < 7 ? ` <span class="g">(${w.d}일치 · 7일 환산 ${w.r.toFixed(1)}개)</span>` : ''}</div>
          <div>3주 평균 ${w.sm.toFixed(1)}개${peakSm ? ` <span class="g">· 피크 대비 ${Math.round(w.sm / peakSm * 100)}%</span>` : ''}</div>
          ${tags.length ? `<div style="margin-top:4px">${tags.join(' ')}</div>` : ''}`;
        const k = svg.clientWidth / CH.VW;
        const cx = (CH.L + (i + 0.5) * CH.bw) * k;
        tip.style.display = 'block';
        const tw = tip.offsetWidth;
        tip.style.left = Math.min(Math.max(0, cx - tw / 2), svg.clientWidth - tw) + 'px';
        svg.querySelectorAll('[data-b]').forEach(r => r.setAttribute('stroke', r.dataset.b == i ? '#222' : 'none'));
      };
      cw.querySelectorAll('[data-i]').forEach(r => { r.onmouseenter = () => show(+r.dataset.i); r.onclick = () => show(+r.dataset.i); });
      svg.onmouseleave = () => { tip.style.display = 'none'; svg.querySelectorAll('[data-b]').forEach(r => r.setAttribute('stroke', 'none')); };
    }
    body.querySelectorAll('input[data-n]').forEach(inp => inp.onchange = () => { LS('ylr_' + inp.dataset.n, String(inp.dataset.n === 'thr' ? Math.min(90, Math.max(10, +inp.value || 50)) : Math.max(0, +inp.value || 0))); render(); });
    body.querySelectorAll('select[data-k]').forEach(s => s.onchange = () => {
      const k = s.dataset.k;
      if (k === 'lv') { optLevel = +s.value; state.color = ''; }
      else state[k] = s.value;
      if (state.from > state.to) [state.from, state.to] = [state.to, state.from];
      if (k === 'color' || k === 'mode') { state.shown = 60; renderList(); return; }
      render(); fillRow(false);
    });
    $('[data-q=all]').onclick = () => { state.from = months[0]; state.to = months[months.length - 1]; render(); fillRow(false); };
    body.querySelectorAll('[data-kw]').forEach(c => c.onclick = () => {
      state.kw = state.kw === c.dataset.kw ? '' : c.dataset.kw; state.rvOpen = true; state.shown = 60;
      render(); if (state.kw) $('#ylr-rv')?.scrollIntoView({ block: 'start' });
    });
    $('[data-a=rv]').onclick = () => { state.rvOpen = !state.rvOpen; state.shown = 60; render(); if (state.rvOpen) $('#ylr-rv')?.scrollIntoView({ block: 'start' }); };
    const rf = $('[data-a=refresh]'); if (rf) rf.onclick = refresh;
    const rn = $('[data-a=rean]'); if (rn) rn.onclick = () => { rn.disabled = true; rn.textContent = '에이블리 탭에서 다시 분석하는 중…'; VIEW.onReanalyze(); };
    const more = $('[data-a=more]'); if (more) more.onclick = refresh;
    const q = $('[data-k=q]');
    if (q) { let tm; q.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { state.q = q.value; state.shown = 60; renderList(); }, 180); }; }
    if (state.rvOpen) renderList();
  };

  const renderList = () => {
    const list = body.querySelector('[data-list]'); if (!list) return;
    let L = STATS.RR;
    if (state.color) L = L.filter(r => optOf(r) === state.color);
    if (state.mode === 'neg') L = L.filter(r => r.eval === 1 || r.size_rate !== 2 || r.color_rate !== 2 || r._neg.length);
    if (state.kw) L = L.filter(r => r._pos.includes(state.kw) || r._neg.includes(state.kw));
    const qq = state.q.replace(/\s+/g, '').toLowerCase();
    if (qq) L = L.filter(r => r._flat.includes(qq));
    const re = qq ? qRegex(state.q) : null;
    body.querySelector('[data-cnt]').textContent = `${fmt(L.length)}개${qq ? ` · "${state.q.trim()}" 포함` : ''} · 줄을 누르면 본문이 펼쳐져요`;
    list.innerHTML = L.slice(0, state.shown).map(r => {
      const t = r.contents || '(내용 없음)';
      const pv = (re ? (() => { re.lastIndex = 0; const m = re.exec(t); if (!m) return esc(t.slice(0, 60)); const s = Math.max(0, m.index - 20); return (s ? '…' : '') + hl(t.slice(s, s + 70), qRegex(state.q)); })() : esc(t.slice(0, 60)));
      return `<div class="rv ${state.open.has(r.sno) ? 'open' : ''}" data-sno="${r.sno}"><div class="m"><span>${r._d}</span><span>${esc((r.goods_option || []).join(' / '))}</span><span>${EVAL[r.eval] || ''}</span>${r.size_rate !== 2 ? `<span>${SIZE[r.size_rate] || ''}</span>` : ''}${r.color_rate !== 2 ? `<span>${COLOR[r.color_rate] || ''}</span>` : ''}${r.height ? `<span>${r.height}cm${r.weight ? ' ' + r.weight + 'kg' : ''}</span>` : ''}${r._neg.map(k => `<span class="tg">${esc(k)}</span>`).join('')}<b>▾</b></div><div class="pv">${pv}</div><div class="full">${hl(t, re ? qRegex(state.q) : null)}</div></div>`;
    }).join('') + (L.length > state.shown ? `<button class="btn s" data-a="shown" style="width:100%;margin-top:6px">더 보기 (${fmt(L.length - state.shown)}개 남음)</button>` : '');
    list.querySelectorAll('.rv').forEach(el => el.onclick = () => { const s = +el.dataset.sno; el.classList.toggle('open'); if (el.classList.contains('open')) state.open.add(s); else state.open.delete(s); });
    const mb = list.querySelector('[data-a=shown]'); if (mb) mb.onclick = () => { state.shown += 100; renderList(); };
  };

  /* ---------- 엑셀 행 + 구글시트 ---------- */
  const COLS = [
    ['A', '카테고리'], ['B', '사진'], ['C', '경쟁사'], ['D', '유형'], ['E', '랭킹'], ['F', '타겟 경쟁사 URL'], ['G', '타겟 경쟁사 판매가'],
    ['H', '최저가 경쟁사 URL'], ['I', '최저가'], ['J', '업로드일'], ['K', '누적 판매'], ['L', '일평균 판매'], ['M', '샘플 입고일'],
    ['N', '입고일 기준 누적'], ['O', '입고일 기준 일평균'], ['P', '리뷰 수'], ['Q', '평점'], ['R', '원산지'], ['S', '소재'],
    ['T', 'USP (왜 샀을까?)'], ['U', '불만·단점'], ['V', '옵션 분석'], ['W', '사이즈'], ['X', '여늘 적용'], ['Y', '연결 샘플코드'],
    ['Z', '연결 상품코드'], ['AA', '조사일'],
  ];
  const AUTO = { L: 1, M: 1, O: 1 };
  const formulas = (r) => ({
    L: `=IF(OR(K${r}="",AA${r}="",J${r}=""),"",K${r}/MAX(1,AA${r}-J${r}))`,
    M: `=IF(Y${r}="","",IFERROR(1/(1/MIN(IF(ISNUMBER(SEARCH(샘플!$C$2:$C$299,Y${r}))*(샘플!$C$2:$C$299<>"")*ISNUMBER(샘플!$AQ$2:$AQ$299),샘플!$AQ$2:$AQ$299))),""))`,
    O: `=IF(OR(N${r}="",M${r}="",J${r}=""),"",N${r}/MAX(1,M${r}-J${r}))`,
  });
  const xl = document.createElement('section');
  xl.className = 'xlsec';
  xl.innerHTML = `<h4>저장하기</h4>
  <div class="row" style="margin-bottom:10px"><button class="btn g" data-a="gs">구글 시트에 저장</button><span class="ok" data-gsmsg></span></div>
  <details class="set" data-gsset><summary>구글 시트 연결 설정</summary>
    <div class="note">「에이블리 경쟁사 분석」 시트의 Apps Script 웹앱 주소를 한 번만 넣어 두면 돼요.</div>
    <input type="text" data-f="gs" placeholder="https://script.google.com/macros/s/…/exec"><button class="btn s" data-a="gssave">주소 저장</button>
  </details>
  <h4 style="margin-top:16px">엑셀 「경쟁사분석」 시트 행</h4>
  <div class="row" style="margin-bottom:8px">
    <span>붙여넣을 행 번호</span><input type="number" data-f="row" style="width:70px" min="2">
  </div>
  <div class="fg"></div>
  <div class="row" style="margin-top:10px"><button class="btn p" data-a="copy">행 복사하기</button><button class="btn s" data-a="csv">리뷰 CSV 받기</button><span class="ok" data-cpmsg style="color:#3d7a3d"></span></div>
  <div class="note">엑셀 「경쟁사분석」 시트의 A열, 위에 적은 행 번호 칸을 클릭하고 Ctrl+V 하세요. L·M·O열 계산식은 그 행 번호에 맞춰 함께 들어가요.</div>`;
  if (VIEW) {
    xl.querySelector('[data-gsset]').remove(); xl.querySelector('h4').remove();
    const gr = xl.querySelector('[data-a=gs]').parentElement; gr.remove();
    xl.querySelector('.fg').insertAdjacentElement('afterend', Object.assign(document.createElement('div'), { className: 'row', style: 'margin-top:10px', innerHTML: '<button class="btn g" data-a="vsave">수정 내용 저장</button><span class="ok" data-vmsg></span>' }));
    xl.querySelector('.fg').insertAdjacentHTML('beforebegin', '<div class="note" style="margin-bottom:8px">칸을 고치고 「수정 내용 저장」을 누르면 상품 목록(경쟁사·카테고리·리뷰 수·예상 판매량)과 구글 시트에 반영돼요.</div>');
  }
  const fg = xl.querySelector('.fg');
  COLS.forEach(([c, label]) => {
    const multi = ['T', 'U', 'V', 'W'].includes(c);
    fg.insertAdjacentHTML('beforeend', `<label>${c} ${esc(label)}</label>${AUTO[c] ? '<div class="auto">계산식 자동</div>' : c === 'B' ? '<div><input type="text" data-c="B" placeholder="직접 입력 (비워 두면 빈칸)"><div class="auto" data-img></div></div>' : c === 'A' ? `<select data-c="A"><option></option>${['아우터', '상의', '팬츠', '스커트', '원피스', '패션소품'].map(o => `<option>${o}</option>`).join('')}</select>` : c === 'D' ? `<select data-c="D"><option></option>${['셀럽', '셀럽(파트너스)', '쇼핑몰', '쇼핑몰(파트너스)'].map(o => `<option>${o}</option>`).join('')}</select>` : multi ? `<textarea data-c="${c}" rows="3"></textarea>` : `<input type="text" data-c="${c}">`}`);
  });
  /* 엑셀 T·U열용 풀어 쓴 문장 (화면의 키워드 칩은 그대로)
     리뷰 본문이 있으면(에이블리에서 분석할 때) 그 키워드가 나온 리뷰에서 '세탁'·'입다 보니' 같은 상황을 찾아 앞에 붙임 */
  const POS_DESC = { '색감 예쁨': '색감이 예쁨', '재질 부드러움·좋음': '재질이 부드럽고 좋음', '핏 예쁨': '핏이 예쁨', '가성비': '가격 대비 만족스러움', '두께 적당': '두께가 적당해서 입기 좋음', '코디 쉬움·데일리': '코디하기 쉬워서 데일리로 입기 좋음', '키작녀도 잘 맞음': '키 작은 사람도 기장이 잘 맞음', '배송 빠름': '배송이 빠름', '안 비침': '비치지 않음' };
  const NEG_DESC = { '배송 느림': '배송이 오래 걸림', '보풀': '보풀이 생김', '털빠짐·먼지': '털이 빠지고 먼지가 잘 붙음', '냄새': '받았을 때 냄새가 남', '작음·크롭·낌': '생각보다 작고 짧아서 끼는 느낌', '큼·넉넉': '생각보다 크고 넉넉함', '색 어두움·탁함': '색이 화면보다 어둡고 탁함', '색이 화면과 다름·밝음': '색이 화면과 다르거나 더 밝음', '얇음·비침': '생각보다 얇아서 비침', '두꺼움·더움': '두꺼워서 입으면 더움', '불량·마감': '단추·실밥·구멍 같은 마감 불량', '늘어남·줄어듦': '늘어나거나 줄어듦', '까슬·따가움': '피부에 닿으면 까슬거리고 따가움' };
  const descPos = (k) => POS_DESC[k] || k;
  const descNeg = (k, rows) => {
    let d = NEG_DESC[k] || k;
    const tx = rows.filter(r => r._neg.includes(k) && r.contents).map(r => r.contents.replace(/\s+/g, ' '));
    if (!tx.length) return d;
    const share = (re) => tx.filter(t => re.test(t)).length;
    const need = Math.max(1, Math.ceil(tx.length * 0.3));
    if (k === '늘어남·줄어듦') { const a = share(/늘어/), b = share(/줄어|수축/); d = a && b ? '늘어나거나 줄어듦' : b ? '줄어듦' : '늘어남'; }
    const wash = share(/(세탁|빨래|빨았|빨고|빨면|빨아|물빨|손빨|드라이|건조기)/) >= need;
    const wear = share(/(입다 ?보니|입을수록|몇 ?번 ?입|한 ?번 ?입|하루 ?입|입고 ?나니|입었더니|착용 ?후)/) >= need;
    if (k === '냄새' && wash) return '세탁해도 냄새가 남';
    if (['늘어남·줄어듦', '보풀', '털빠짐·먼지', '불량·마감'].includes(k)) {
      if (wash) d = '세탁하니까 ' + d; else if (wear) d = '입다 보니 ' + d;
    }
    return d;
  };
  const F = (c) => xl.querySelector(`[data-c="${c}"]`);
  const DEF = {};
  const val = (c) => { const el = F(c); return el ? el.value.trim() : ''; };
  const fillRow = (all) => {
    if (!STATS) return;
    const { colors, by, RR, posL, negL, sz, cl } = STATS;
    const set = (c, v) => { DEF[c] = String(v ?? ''); const el = F(c); if (el) el.value = v ?? ''; };
    if (all) {
      set('A', catMap(G.cats, G.name));
      set('C', G.market || '');
      set('F', `https://mobile.a-bly.com/goods/${ID}`);
      set('G', G.price || '');
      set('J', R.length ? R[R.length - 1]._d : '');
      set('K', G.buying ? `=${G.buying}*0.6` : '');
      set('P', G.reviewCount || R.length);
      set('Q', G.sat ? G.sat + '%' : (R.length ? pct(R.filter(r => r.eval === 0).length, R.length) + '%' : ''));
      set('R', G.origin || '');
      set('S', G.material || '');
      set('W', G.size || '');
      set('AA', ymd);
      xl.querySelector('[data-img]').innerHTML = G.img ? `<img src="${esc(G.img)}" style="height:48px;border-radius:4px;vertical-align:middle"> 참고용 대표 이미지` : '';
    }
    set('T', posL.slice(0, 3).map(([k, n]) => `- ${descPos(k)} (${n})`).join('\n'));
    const neg = negL.filter(([, n]) => n >= 2).slice(0, 4).map(([k, n]) => `- ${descNeg(k, RR)} (${n})`);
    const extra = [];
    if ((sz[1] || 0) + (sz[3] || 0) >= Math.max(3, RR.length * 0.05)) extra.push(`- 사이즈가 작다는 리뷰 ${sz[1] || 0}개, 크다는 리뷰 ${sz[3] || 0}개`);
    if ((cl[1] || 0) + (cl[3] || 0) >= Math.max(3, RR.length * 0.05)) extra.push(`- 색이 화면보다 어둡다는 리뷰 ${cl[1] || 0}개, 밝다는 리뷰 ${cl[3] || 0}개`);
    set('U', [...neg, ...extra].join('\n') || '없음');
    set('V', colors.length ? `주문 많음: ${colors[0]}\n` + colors.map(c => `${c}${by[c].t}`).join('\n') : '');
    // 직접 고쳐서 저장한 칸은 그 값으로
    Object.entries(G.xl || {}).forEach(([c, v]) => { const el = F(c); if (el) el.value = v; });
  };
  // 자동으로 채운 값과 다른 칸 = 직접 고친 칸
  const curXl = () => { const o = { ...(G.xl || {}) }; COLS.forEach(([c]) => { if (AUTO[c]) return; const el = F(c); if (!el) return; const v = el.value.trim(); if (v !== String(DEF[c] ?? '').trim()) o[c] = v; else delete o[c]; }); return o; };

  const rowIn = xl.querySelector('[data-f=row]');
  rowIn.value = +(LS('ylr_next_row') || 21);
  const tsvCell = (v) => { v = String(v ?? ''); return /[\t\n"]/.test(v) && !/^=/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v.replace(/[\t\n]/g, ' '); };
  const buildRow = () => {
    const r = +rowIn.value || 2;
    const fx = formulas(r);
    return COLS.map(([c]) => {
      if (fx[c]) return fx[c];
      let v = val(c);
      if (c === 'G' || c === 'P') v = v.replace(/[,원\s]/g, '');
      return v;
    }).map(tsvCell).join('\t');
  };
  const copy = async (text) => {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove();
    if (ok) return true;
    try { await Promise.race([navigator.clipboard.writeText(text), new Promise((_, r) => setTimeout(() => r(0), 2000))]); return true; } catch (e) { return false; }
  };
  xl.querySelector('[data-a=copy]').onclick = async () => {
    const ok = await copy(buildRow());
    const msg = xl.querySelector('[data-cpmsg]');
    if (ok) { msg.textContent = `복사했어요 → A${rowIn.value} 칸에 Ctrl+V`; LS('ylr_next_row', String((+rowIn.value || 20) + 1)); }
    else msg.textContent = '복사에 실패했어요. 다시 눌러주세요.';
  };
  xl.querySelector('[data-a=csv]').onclick = () => {
    const head = ['작성일', '옵션', '만족도', '사이즈', '색상', '키', '몸무게', '사진 수', '좋은 점', '아쉬운 점', '본문'];
    const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const lines = [head.map(q).join(',')].concat(R.map(r => [r._d, (r.goods_option || []).join(' / '), EVAL[r.eval], SIZE[r.size_rate], COLOR[r.color_rate], r.height || '', r.weight || '', r.imgN ?? (r.images || []).length, r._pos.join(', '), r._neg.join(', '), r.contents || ''].map(q).join(',')));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    const safe = (G.market || 'ably').replace(/[^\p{L}\p{N} _.-]/gu, '');
    a.href = URL.createObjectURL(blob); a.download = `리뷰_${safe}_${ID}_${ymd.replace(/-/g, '').slice(2)}.csv`; a.click();
  };

  /* 구글 시트 저장: 본문 제외, 요약 1행 + 컬러×월 리뷰 수 */
  const gsIn = xl.querySelector('[data-f=gs]');
  if (gsIn) gsIn.value = gsUrl();
  if (VIEW) xl.querySelector('[data-a=vsave]').onclick = async () => {
    const m = xl.querySelector('[data-vmsg]');
    const p = sheetPayload();
    if (p.summary['경쟁사']) G.market = p.summary['경쟁사'];
    m.style.color = '#6f675e'; m.textContent = '저장하는 중…';
    try { const r = VIEW.onSave ? await VIEW.onSave(p) : ''; m.style.color = '#1e7d45'; m.textContent = r || '저장했어요.'; }
    catch (e) { m.style.color = '#b0412e'; m.textContent = (e && e.message) || '저장하지 못했어요.'; }
  };
  if (!VIEW) xl.querySelector('[data-a=gssave]').onclick = () => {
    const u = gsIn.value.trim();
    const m = xl.querySelector('[data-gsmsg]');
    if (u && !/^https:\/\/script\.google(usercontent)?\.com\//.test(u)) { m.style.color = '#b0412e'; m.textContent = 'Apps Script 웹앱 주소(https://script.google.com/…/exec)를 넣어 주세요.'; return; }
    LS('ylr_gs_url', u || null); setCarry({ ...(readCarry() || {}), id: ID });
    m.style.color = '#1e7d45'; m.textContent = u ? '연결 주소를 저장했어요.' : '연결 주소를 지웠어요.';
    xl.querySelector('[data-gsset]').open = false;
  };
  const sheetPayload = () => {
    const { RR, colors, by, posL, negL, sz, cl } = STATS;
    G.xl = curXl(); if (!Object.keys(G.xl).length) delete G.xl;
    const aD = VIEW && cachedAt ? new Date(cachedAt) : null;
    const day = aD ? `${aD.getFullYear()}-${String(aD.getMonth() + 1).padStart(2, '0')}-${String(aD.getDate()).padStart(2, '0')}` : ymd;
    const allBy = {};
    R.forEach(r => { const c = optOf(r); allBy[c] = allBy[c] || {}; allBy[c][r._m] = (allBy[c][r._m] || 0) + 1; });
    const summary = {
      '조사일': day, '상품번호': ID, '경쟁사': val('C') || G.market || '', '상품명': G.name || '', 'URL': `https://mobile.a-bly.com/goods/${ID}`,
      '카테고리': val('A'), '유형': val('D'), '판매가': G.price || '', '구매중': G.buying || '', '추정 누적판매': G.buying ? Math.round(G.buying * 0.6) : '',
      '전체 리뷰 수': G.reviewCount || R.length, '불러온 리뷰 수': R.length, '만족도': G.sat ? G.sat / 100 : (R.length ? R.filter(r => r.eval === 0).length / R.length : ''),
      '첫 리뷰일': R.length ? R[R.length - 1]._d : '', '분석 기간': `${state.from} ~ ${state.to}`, '기간 리뷰 수': RR.length,
      '주문 많은 컬러': colors[0] || '', '컬러별 리뷰 수': colors.map(c => `${c} ${by[c].t}`).join(', '),
      '사이즈 평가': `작아요 ${sz[1] || 0} / 잘 맞아요 ${sz[2] || 0} / 커요 ${sz[3] || 0}`,
      '색상 평가': `어두워요 ${cl[1] || 0} / 같아요 ${cl[2] || 0} / 밝아요 ${cl[3] || 0}`,
      '좋은 점': posL.slice(0, 5).map(([k, n]) => `${k} ${n}`).join(', '), '아쉬운 점': negL.slice(0, 6).map(([k, n]) => `${k} ${n}`).join(', '),
      '실측 사이즈': G.size || '', '원산지': G.origin || '', '소재': G.material || '', '대표 이미지': G.img || '',
    };
    const colorRows = [];
    Object.keys(allBy).forEach(c => Object.keys(allBy[c]).sort().forEach(m => colorRows.push([day, ID, val('C') || G.market || '', G.name || '', c, m, allBy[c][m]])));
    // 나중에 같은 패널로 다시 보기 위한 압축 데이터 (본문·작성자 없음)
    const idxOf = (list, k) => list.findIndex(p => p[0] === k);
    const { at: _a, ...g } = G;
    const data = { id: ID, G: g, at: cachedAt || Date.now(), rows: R.map(r => [r._d, r.goods_option || [], r.eval, r.size_rate, r.color_rate, r.height || 0, r.weight || 0, r._pos.map(k => idxOf(POS, k)).filter(i => i >= 0), r._neg.map(k => idxOf(NEG, k)).filter(i => i >= 0)]) };
    return { v: 2, summary, colorRows, data };
  };
  // 본인 구글 로그인 상태의 작은 창으로 보내서 저장 (웹앱 접근 권한 '나만'에서도 동작)
  if (!VIEW) xl.querySelector('[data-a=gs]').onclick = () => {
    const m = xl.querySelector('[data-gsmsg]');
    const u = gsUrl();
    if (!u) { xl.querySelector('[data-gsset]').open = true; m.style.color = '#b0412e'; m.textContent = '먼저 아래에 구글 시트 연결 주소를 넣어 주세요.'; return; }
    const w = window.open('', 'ylr_gs', 'width=480,height=380');
    if (!w) { m.style.color = '#b0412e'; m.textContent = '팝업이 막혔어요. 주소창 오른쪽에서 이 사이트 팝업을 허용한 뒤 다시 눌러 주세요.'; return; }
    try { w.document.title = '저장 중…'; w.document.body.innerHTML = '<p style="font:15px sans-serif;padding:28px;text-align:center">구글 시트에 저장하는 중…</p>'; } catch (e) {}
    const f = document.createElement('form');
    f.method = 'POST'; f.action = u; f.target = 'ylr_gs'; f.acceptCharset = 'UTF-8'; f.style.display = 'none';
    const i = document.createElement('input'); i.type = 'hidden'; i.name = 'payload'; i.value = JSON.stringify(sheetPayload());
    f.appendChild(i); document.body.appendChild(f); f.submit(); f.remove();
    m.style.color = '#1e7d45'; m.textContent = '작은 창에 저장 결과가 떠요.';
  };

  render();
  fillRow(true);
  // 시즌 캘린더 목록에서 바로 고친 값: 화면 없이 같은 형식으로 구글 시트에 저장
  if (VIEW && VIEW.autoSave) { const b = xl.querySelector('[data-a=vsave]'); if (b) b.click(); }

  /* 시즌 캘린더에서 시작한 분석: 다 모은 결과를 구글 시트에 자동 저장 → 시즌 캘린더에 알림 → 탭 닫기 */
  if (goRec && onGoods && cachedAt && Date.now() - cachedAt < 6 * 3600e3) {
    try { sessionStorage.removeItem('ylr_go'); } catch (e) {}
    const tell = (ok) => { try { window.opener && window.opener.postMessage({ type: 'ylr-analyzed', id: ID, ok }, '*'); } catch (e) {} };
    const u = gsUrl();
    if (!u) { tell(false); toast('구글 시트 연결 주소가 없어서 저장하지 못했어요.\n시즌 캘린더 설정에 주소를 넣고 다시 눌러 주세요.', 15000); }
    else {
      toast('리뷰 분석 완료. 구글 시트에 저장하는 중…', 30000);
      const fr = document.createElement('iframe');
      fr.name = 'ylr_gs_if'; fr.title = '구글 시트 저장'; fr.style.cssText = 'position:absolute;width:1px;height:1px;border:0;opacity:0;left:-9999px';
      document.body.appendChild(fr);
      await sleep(150);
      let fired = false;
      const fin = (ok) => {
        if (fired) return; fired = true; clearTimeout(tm); tell(ok);
        if (!ok) { toast('구글 시트 저장 응답이 없어요.\n오른쪽 패널 아래 「구글 시트에 저장」을 직접 눌러 주세요.', 20000); return; }
        toast('구글 시트에 저장했어요.\n시즌 캘린더로 돌아가요.', 4000);
        setTimeout(() => { try { window.close(); } catch (e) {} setTimeout(() => toast('저장했어요. 이 탭은 닫아도 돼요.\n시즌 캘린더에 자동으로 추가돼요.', 60000), 600); }, 1500);
      };
      const tm = setTimeout(() => fin(false), 30000);
      fr.onload = () => setTimeout(() => fin(true), 800);
      const f = document.createElement('form');
      f.method = 'POST'; f.action = u; f.target = 'ylr_gs_if'; f.acceptCharset = 'UTF-8'; f.style.display = 'none';
      const i = document.createElement('input'); i.type = 'hidden'; i.name = 'payload'; i.value = JSON.stringify(sheetPayload());
      f.appendChild(i); document.body.appendChild(f); f.submit(); f.remove();
    }
  }
};

/* 패널 유지 감시
   - 다른 상품으로 이동하면 이전 상품 패널을 닫음
   - 패널이 없는데 이 상품의 분석 결과가 있으면 자동으로 띄움 (뒤로가기·새로고침 후에도)
   - 자동 실행 확장(Tampermonkey)이 있으면 상품 페이지에 「리뷰 분석」 버튼을 띄움 */
const ylrCached = (id) => {
  let c = null; try { if (window.name.startsWith('YLR:')) c = JSON.parse(window.name.slice(4)); } catch (e) {}
  if (c && c.id === id && Array.isArray(c.data) && (c.v || 0) >= 3) return c;
  try { const o = JSON.parse(localStorage.getItem('ylr_cache_' + id) || 'null'); if (o && Array.isArray(o.data) && (o.v || 0) >= 3) return o; } catch (e) {}
  return null;
};
// 가운데 상품 화면(앱 영역)의 오른쪽 끝 위치
const ylrAppRight = () => {
  let el = document.elementFromPoint(innerWidth / 2, 80);
  if (!el || el.closest('#ylr-panel,#ylr-fab')) return null;
  while (el.parentElement && el.parentElement !== document.body && el.parentElement.getBoundingClientRect().width < innerWidth * 0.9) el = el.parentElement;
  const r = el.getBoundingClientRect();
  return r.width > 200 && r.width < innerWidth * 0.9 ? r.right : null;
};
const ylrPlaceFab = (b) => {
  const right = ylrAppRight();
  const w = b.offsetWidth || 130;
  if (right && right + 12 + w < innerWidth - 8) { b.style.left = (right + 12) + 'px'; b.style.right = 'auto'; }
  else { b.style.left = 'auto'; b.style.right = '12px'; } // 창이 좁으면 화면 오른쪽 끝
  b.style.top = '72px'; b.style.bottom = 'auto';
};
const ylrFab = (show) => {
  let b = document.getElementById('ylr-fab');
  if (!show) { b && b.remove(); return; }
  if (!b) {
    b = document.createElement('button');
    b.id = 'ylr-fab'; b.type = 'button'; b.textContent = '📊 리뷰 분석';
    b.style.cssText = 'position:fixed;top:72px;z-index:2147483645;background:#222;color:#fff;border:0;border-radius:10px;padding:11px 16px;font:700 15px -apple-system,"Pretendard","Malgun Gothic",sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.25);cursor:pointer;white-space:nowrap';
    b.onclick = () => { b.remove(); window.__ylrMain(); };
    document.body.appendChild(b);
  }
  ylrPlaceFab(b);
};
if (!window.__ylrWatch) {
  window.__ylrWatch = true;
  const check = () => {
    if (window.__ylrBusy) return;
    if (/ylrgo=1/.test(location.hash) && !window.__ylrGoStarted) return; // 시즌 캘린더에서 연 탭: 상품 정보가 다 뜬 뒤 시작
    const p = document.getElementById('ylr-panel');
    if (p && p.classList.contains('inl')) return;
    const id = (location.pathname.match(/goods\/(\d+)/) || [])[1];
    const onM = location.hostname === 'm.a-bly.com';
    const us = document.documentElement.dataset.ylrUs === '1';
    const c = id ? ylrCached(id) : null;
    if (p && id !== p.dataset.id) p.remove();
    const p2 = document.getElementById('ylr-panel');
    if (!p2) {
      // 리뷰 수집 페이지(m.a-bly.com)에서는 직접 누르거나 자동 수집 표시가 있을 때만 실행
      if (id && c && !onM && window.__ylrClosed !== id + ':' + c.at) { ylrFab(false); window.__ylrMain(); return; }
      ylrFab(us && !!id);
      return;
    }
    ylrFab(false);
    if (c && +c.at > +(p2.dataset.at || 0)) { p2.remove(); window.__ylrMain(); }
  };
  window.__ylrCheck = check;
  window.addEventListener('pageshow', () => { const t = document.getElementById('ylr-toast'); if (t && /이동해요|이동하면/.test(t.textContent)) t.remove(); check(); });
  window.addEventListener('popstate', () => setTimeout(check, 300));
  window.addEventListener('resize', () => { const b = document.getElementById('ylr-fab'); if (b) ylrPlaceFab(b); });
  setInterval(check, 1000);
}

/* 시작
   - 북마크로 누름: 바로 실행
   - 자동 실행 확장이 페이지를 열 때 불러옴(data-ylr-auto): 저장된 결과가 있을 때만 패널, 리뷰 수집 페이지는 자동 수집 표시가 있을 때만 수집 */
if (document.documentElement.dataset.ylrAuto === '1') {
  delete document.documentElement.dataset.ylrAuto;
  const id = (location.pathname.match(/goods\/(\d+)/) || [])[1];
  const goM = location.hostname === 'mobile.a-bly.com' && location.hash.match(/ylrgo=1(?:&gs=([^&]+))?/);
  if (id && goM) {
    // 시즌 캘린더에서 연 탭: 연결 주소를 받아 두고, 상품 정보가 뜨면 분석 시작
    let gs = ''; try { gs = decodeURIComponent(goM[1] || ''); } catch (e) {}
    try { if (/^https:\/\/script\.google(usercontent)?\.com\//.test(gs)) localStorage.setItem('ylr_gs_url', gs); } catch (e) {}
    try { sessionStorage.setItem('ylr_go', JSON.stringify({ id, t: Date.now() })); } catch (e) {}
    const t0 = Date.now();
    const wait = () => { const ok = /구매하는 중|리뷰\s*[\d,]+/.test(document.body.innerText); if ((ok && Date.now() - t0 > 1200) || Date.now() - t0 > 8000) { window.__ylrGoStarted = true; window.__ylrMain(); } else setTimeout(wait, 400); };
    wait();
  } else if (id) {
    if (location.hostname === 'm.a-bly.com') {
      let c = null; try { if (window.name.startsWith('YLR:')) c = JSON.parse(window.name.slice(4)); } catch (e) {}
      if (c && c.id === id && c.auto && /\/reviews/.test(location.pathname)) setTimeout(() => window.__ylrMain({ auto: true }), 1200);
      else window.__ylrCheck && window.__ylrCheck();
    } else window.__ylrCheck && window.__ylrCheck();
  }
} else window.__ylrMain();
})();
