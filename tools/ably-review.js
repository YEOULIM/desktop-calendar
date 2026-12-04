(async () => {
  const VER = '1.1';
  const H = location.hostname, P = location.pathname;
  const gm = P.match(/goods\/(\d+)/);
  const PID = 'ylr-panel';
  const toast = (msg, ms) => {
    let t = document.getElementById('ylr-toast');
    if (!t) { t = document.createElement('div'); t.id = 'ylr-toast'; document.body.appendChild(t); }
    t.style.cssText = 'position:fixed;left:50%;top:24px;transform:translateX(-50%);z-index:2147483647;background:#222;color:#fff;padding:14px 20px;border-radius:10px;font:600 14px/1.5 -apple-system,"Pretendard","Malgun Gothic",sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:90vw;text-align:center;white-space:pre-line';
    t.textContent = msg;
    if (ms) setTimeout(() => t.remove(), ms);
  };
  if (!gm || !/a-bly\.com$/.test(H)) { toast('에이블리 상품 페이지에서 눌러주세요.', 3000); return; }
  const ID = gm[1];
  const isReviews = /\/reviews/.test(P);

  /* ---------- 1단계: 상품 페이지에서 상품 정보 읽기 ---------- */
  const scrapeGoods = () => {
    const txt = document.body.innerText;
    const metas = (p) => [...document.querySelectorAll(`meta[property="${p}"]`)].map(m => m.content || '');
    const titles = metas('og:title').map(s => s.replace(/\s*-\s*에이블리.*$/, '').trim());
    const name = titles[0] || '';
    const full = titles[titles.length - 1] || '';
    let market = '';
    if (name && full.endsWith(name) && full.length > name.length) market = full.slice(0, full.length - name.length).trim();
    const desc = metas('og:description').pop() || '';
    let cats = [];
    if (name && desc.includes(name)) cats = desc.slice(desc.indexOf(name) + name.length).split(',').map(s => s.trim()).filter(Boolean);
    const img = metas('og:image').filter(u => !/\.gif/i.test(u)).pop() || metas('og:image').pop() || '';
    // 가격: 상품명 다음 구간에서 가장 낮은 금액(쿠폰적용가/할인가)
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
    const reviewCount = num(/리뷰\s*([\d,]+)/);
    const sat = num(/(\d+)%가 만족/);
    const after = (label) => {
      const m = txt.match(new RegExp('\\n' + label + '\\s*\\n([^\\n]+)'));
      const v = m ? m[1].trim() : '';
      return /참조|상세|별도표기|거래처|문의/.test(v) ? '' : v;
    };
    const origin = after('제조국');
    const material = after('소재 or 재질') || after('소재');
    // AI 실측 사이즈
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
          while (i < L.length && !isNum(L[i]) && i + cols.length < L.length + 1) {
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
    return { id: ID, name, market, cats, img, price, buying, reviewCount, sat, origin, material, size, at: Date.now() };
  };

  if (H !== 'm.a-bly.com' || !isReviews) {
    let g = null;
    if (!isReviews && H !== 'm.a-bly.com') { try { g = scrapeGoods(); } catch (e) { g = null; } }
    if (g) window.name = 'YLR:' + JSON.stringify(g);
    toast(g ? '상품 정보를 읽었어요.\n리뷰 페이지로 이동하면 「리뷰 분석」 버튼을 한 번 더 눌러주세요.'
            : '리뷰 분석 페이지로 이동해요.\n열리면 「리뷰 분석」 버튼을 한 번 더 눌러주세요.');
    setTimeout(() => { location.href = `https://m.a-bly.com/goods/${ID}/reviews`; }, 1600);
    return;
  }

  /* ---------- 2단계: 리뷰 페이지(m.a-bly.com)에서 수집 ---------- */
  let G = null;
  try { if (window.name.startsWith('YLR:')) { const o = JSON.parse(window.name.slice(4)); if (o.id === ID) G = o; } } catch (e) {}
  G = G || { id: ID };
  { const m = document.body.innerText.match(/리뷰\s*([\d,]+)\s*개/); if (m) G.reviewCount = +m[1].replace(/,/g, ''); }

  document.getElementById(PID)?.remove();
  const S = window.__ylr = window.__ylr || { data: new Map(), hooked: false };
  const RE = new RegExp('/goods/' + ID + '/reviews/\\?');
  const take = (u, j) => {
    try {
      const ord = new URL(u, location.href).searchParams.get('order');
      if (ord === 'LATEST' && j && Array.isArray(j.reviews)) j.reviews.forEach(r => S.data.set(r.sno, r));
    } catch (e) {}
  };
  if (!S.hooked) {
    S.hooked = true;
    const of = window.fetch;
    window.fetch = async function (...a) {
      const r = await of.apply(this, a);
      try { const u = (a[0] && a[0].url) || String(a[0]); if (RE.test(u)) r.clone().json().then(j => take(u, j)).catch(() => {}); } catch (e) {}
      return r;
    };
    const XO = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (m, u) {
      if (RE.test(String(u))) this.addEventListener('load', () => { try { take(String(u), JSON.parse(this.responseText)); } catch (e) {} });
      return XO.apply(this, arguments);
    };
  }

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const SORTS = ['추천순', '좋아요순', '최신순'];
  const visLeaves = (t) => [...document.querySelectorAll('body *')].filter(el => el.children.length === 0 && el.textContent.trim() === t && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
  const curSort = () => { for (const el of document.querySelectorAll('body *')) { if (el.children.length === 0 && SORTS.includes(el.textContent.trim()) && el.getClientRects().length) return el; } return null; };
  const pick = async (label) => {
    const c = curSort(); if (!c) return false;
    c.click(); await sleep(500);
    const opts = visLeaves(label).filter(el => el !== c);
    const o = opts[opts.length - 1] || (c.textContent.trim() === label ? null : null);
    if (!o) { document.body.click(); return false; }
    o.click(); await sleep(900); return true;
  };

  toast('리뷰를 최신순으로 불러오는 중이에요…');
  window.scrollTo(0, 0);
  await sleep(300);
  const c0 = curSort();
  if (c0 && c0.textContent.trim() === '최신순') { await pick('추천순'); }
  let ok = await pick('최신순');
  if (!ok) { await sleep(800); ok = await pick('최신순'); }
  for (let i = 0; i < 10 && !S.data.size; i++) await sleep(300);
  if (!S.data.size) { toast('최신순 리뷰를 불러오지 못했어요. 정렬을 「최신순」으로 직접 바꾼 뒤 다시 눌러주세요.', 6000); return; }

  const load = async () => {
    let last = S.data.size, stall = 0;
    for (let i = 0; i < 1500; i++) {
      // 멈춘 것 같으면 살짝 올렸다 내려서 다음 페이지 로딩을 다시 깨움
      if (stall && stall % 3 === 0) { window.scrollBy(0, -900); await sleep(300); }
      window.scrollTo(0, document.documentElement.scrollHeight);
      await sleep(700);
      const n = S.data.size;
      toast(`리뷰 불러오는 중… ${n}${G.reviewCount ? ' / ' + G.reviewCount : ''}개${stall > 4 ? '\n(에이블리 응답 기다리는 중)' : ''}`);
      if (G.reviewCount && n >= G.reviewCount) break;
      const limit = G.reviewCount && n < G.reviewCount ? 45 : 14; // 총 개수보다 적으면 30초 이상 기다림
      if (n === last) { if (++stall > limit) break; } else { stall = 0; last = n; }
    }
    document.getElementById('ylr-toast')?.remove();
    window.scrollTo(0, 0);
  };
  await load();

  let R = [];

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
  let levels = 1, months = [];
  const prepare = () => {
    R = [...S.data.values()].filter(r => String(r.goods_sno) === ID).sort((a, b) => a.created_at < b.created_at ? 1 : -1);
    if (!G.name && R[0]) G.name = R[0].goods_name;
    R.forEach(r => { if (!r._m) { r._pos = hits(r, POS); r._neg = hits(r, NEG); r._m = r.created_at.slice(0, 7); r._d = r.created_at.slice(0, 10); } });
    levels = Math.max(1, ...R.map(r => (r.goods_option || []).length));
    months = [...new Set(R.map(r => r._m))].sort();
  };
  prepare();
  let optLevel = 0;
  const optOf = (r) => ((r.goods_option || [])[optLevel] || '(없음)').trim();

  /* ---------- 패널 ---------- */
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => (+n || 0).toLocaleString('ko-KR');
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const today = new Date(); const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };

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

  const box = document.createElement('div');
  box.id = PID;
  document.body.appendChild(box);
  const st = document.createElement('style');
  st.textContent = `#${PID}{position:fixed;top:0;right:0;width:min(560px,100vw);height:100vh;overflow:auto;z-index:2147483646;background:#fbfaf8;color:#222;font:13px/1.55 -apple-system,"Pretendard","Malgun Gothic",sans-serif;box-shadow:-8px 0 30px rgba(0,0,0,.18);border-left:1px solid #e5e1da}
#${PID} *{box-sizing:border-box;font-family:inherit}
#${PID} .hd{position:sticky;top:0;background:#fbfaf8;border-bottom:1px solid #e5e1da;padding:14px 18px;display:flex;align-items:center;gap:10px;z-index:2}
#${PID} .hd b{font-size:15px;flex:1}
#${PID} .x{border:0;background:#eee;border-radius:8px;width:30px;height:30px;cursor:pointer;font-size:16px}
#${PID} section{padding:14px 18px;border-bottom:1px solid #ece8e1}
#${PID} h4{margin:0 0 10px;font-size:13px;color:#7a6f62;letter-spacing:.02em}
#${PID} .kp{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
#${PID} .kp div{background:#fff;border:1px solid #ece8e1;border-radius:10px;padding:8px 10px}
#${PID} .kp span{display:block;color:#8a8178;font-size:11px}
#${PID} .kp em{font-style:normal;font-size:17px;font-weight:700}
#${PID} select,#${PID} input[type=text],#${PID} input[type=number],#${PID} textarea{border:1px solid #d9d3ca;border-radius:7px;padding:5px 7px;background:#fff;font-size:12px;color:#222}
#${PID} .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
#${PID} table{border-collapse:collapse;width:100%;font-size:12px;background:#fff}
#${PID} th,#${PID} td{border:1px solid #ece8e1;padding:4px 6px;text-align:right;white-space:nowrap}
#${PID} th:first-child,#${PID} td:first-child{text-align:left}
#${PID} th{background:#f3efe9;font-weight:600}
#${PID} tr.tt td{font-weight:700;background:#faf7f2}
#${PID} .tw{overflow:auto;max-height:360px}
#${PID} .bar{display:flex;align-items:center;gap:8px;margin:3px 0}
#${PID} .bar span{width:72px;flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#${PID} .bar i{display:block;height:14px;background:#7d8b5a;border-radius:3px}
#${PID} .bar b{font-weight:600;font-size:12px;color:#555}
#${PID} .rt{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
#${PID} .rt div{background:#fff;border:1px solid #ece8e1;border-radius:10px;padding:8px 10px;font-size:12px}
#${PID} .chips{display:flex;flex-wrap:wrap;gap:6px}
#${PID} .chip{border:1px solid #d9d3ca;background:#fff;border-radius:999px;padding:3px 10px;cursor:pointer;font-size:12px}
#${PID} .chip.on{background:#222;color:#fff;border-color:#222}
#${PID} .chip.neg{border-color:#e3b5a8}
#${PID} .rv{background:#fff;border:1px solid #ece8e1;border-radius:10px;padding:8px 10px;margin:6px 0;font-size:12px}
#${PID} .rv .m{color:#8a8178;font-size:11px;margin-bottom:2px}
#${PID} .rv .tg{display:inline-block;background:#f6e3dd;color:#8a3b25;border-radius:4px;padding:0 5px;margin-right:3px;font-size:11px}
#${PID} .fg{display:grid;grid-template-columns:118px 1fr;gap:5px 8px;align-items:start}
#${PID} .fg label{font-size:12px;color:#5f574e;padding-top:5px}
#${PID} .fg label small{color:#aaa}
#${PID} .fg textarea{width:100%;min-height:30px;resize:vertical}
#${PID} .fg input[type=text]{width:100%}
#${PID} .fg .auto{font-size:11px;color:#9a9188;padding-top:6px}
#${PID} .btn{border:0;border-radius:9px;padding:9px 14px;cursor:pointer;font-weight:700;font-size:13px}
#${PID} .p{background:#222;color:#fff}
#${PID} .s{background:#ece8e1;color:#222}
#${PID} .warn{margin-top:10px;background:#fbeae6;border:1px solid #e9b9ab;color:#7a2c1b;border-radius:10px;padding:10px 12px;font-size:12px;font-weight:600}
#${PID} .warn .btn{margin-top:8px;display:block;padding:7px 12px;font-size:12px}
#${PID} .note{font-size:11px;color:#8a8178;margin-top:6px}
#${PID} .ok{color:#3d7a3d;font-weight:700;font-size:12px;margin-left:6px}`;
  box.appendChild(st);

  const state = { from: months[0], to: months[months.length - 1], color: '', mode: 'all', kw: '' };

  const inRange = (r) => r._m >= state.from && r._m <= state.to;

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

    let list = RR;
    if (state.color) list = list.filter(r => optOf(r) === state.color);
    if (state.mode === 'neg') list = list.filter(r => r.eval === 1 || r.size_rate !== 2 || r.color_rate !== 2 || r._neg.length);
    if (state.kw) list = list.filter(r => r._pos.includes(state.kw) || r._neg.includes(state.kw));

    const mOpts = months.map(m => `<option ${''}value="${m}">${m}</option>`).join('');
    box.querySelector('.body')?.remove();
    const b = document.createElement('div'); b.className = 'body';
    b.innerHTML = `
<section>
  <div style="font-weight:700;margin-bottom:6px">${esc(G.market ? G.market + ' · ' : '')}${esc(G.name || '')}</div>
  <div class="kp">
    <div><span>수집한 리뷰</span><em>${fmt(R.length)}</em></div>
    <div><span>선택 기간</span><em>${fmt(RR.length)}</em></div>
    <div><span>만족도</span><em>${G.sat || allSat}%</em></div>
    <div><span>구매중</span><em>${G.buying ? fmt(G.buying) : '-'}</em></div>
  </div>
  ${G.reviewCount && R.length < G.reviewCount ? `<div class="warn">리뷰 ${fmt(G.reviewCount)}개 중 ${fmt(R.length)}개만 불러왔어요. 오래된 달이 빠져 있을 수 있어요. <button class="btn p" data-a="more">이어서 불러오기</button></div>` : ''}
  ${G.price === undefined ? '<div class="note">상품 상세 페이지에서 버튼을 누르고 오면 판매가·구매중·소재·실측도 자동으로 채워져요.</div>' : ''}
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
  <h4>컬러별 리뷰 수 (${esc(state.from)} ~ ${esc(state.to)})</h4>
  ${colors.map(c => `<div class="bar"><span title="${esc(c)}">${esc(c)}</span><i style="width:${Math.max(2, by[c].t / maxT * 330)}px"></i><b>${by[c].t} (${pct(by[c].t, RR.length)}%)</b></div>`).join('')}
</section>
<section>
  <h4>월별 × 컬러</h4>
  <div class="tw"><table><tr><th>컬러</th>${ms.map(m => `<th>${m.slice(2).replace('-', '.')}</th>`).join('')}<th>합계</th></tr>
  ${colors.map(c => `<tr><td>${esc(c)}</td>${ms.map(m => `<td>${by[c][m] || ''}</td>`).join('')}<td><b>${by[c].t}</b></td></tr>`).join('')}
  <tr class="tt"><td>합계</td>${ms.map(m => `<td>${RR.filter(r => r._m === m).length}</td>`).join('')}<td>${RR.length}</td></tr></table></div>
</section>
<section>
  <h4>평가 (선택 기간)</h4>
  <div class="rt">
    <div><b>만족도</b><br>${[0, 1].map(k => `${EVAL[k]} ${ev[k] || 0} (${pct(ev[k] || 0, RR.length)}%)`).join('<br>')}</div>
    <div><b>사이즈</b><br>${[1, 2, 3].map(k => `${SIZE[k]} ${sz[k] || 0}`).join('<br>')}</div>
    <div><b>색상</b><br>${[1, 2, 3].map(k => `${COLOR[k]} ${cl[k] || 0}`).join('<br>')}</div>
  </div>
  <h4 style="margin-top:12px">좋은 점 키워드 <small style="font-weight:400">(누르면 해당 리뷰만)</small></h4>
  <div class="chips">${posL.map(([k, n]) => `<span class="chip ${state.kw === k ? 'on' : ''}" data-kw="${esc(k)}">${esc(k)} ${n}</span>`).join('') || '<span class="note">없음</span>'}</div>
  <h4 style="margin-top:12px">아쉬운 점 키워드</h4>
  <div class="chips">${negL.map(([k, n]) => `<span class="chip neg ${state.kw === k ? 'on' : ''}" data-kw="${esc(k)}">${esc(k)} ${n}</span>`).join('') || '<span class="note">없음</span>'}</div>
  <div class="note">키워드는 리뷰 본문에서 자동으로 찾은 참고용 집계예요.</div>
</section>
<section>
  <h4>리뷰 보기 (${list.length}개${list.length > 150 ? ', 최근 150개 표시' : ''})</h4>
  <div class="row" style="margin-bottom:6px">
    <select data-k="color"><option value="">전체 컬러</option>${colors.map(c => `<option ${state.color === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <select data-k="mode"><option value="all">전체 리뷰</option><option value="neg" ${state.mode === 'neg' ? 'selected' : ''}>아쉬운 리뷰만</option></select>
    ${state.kw ? `<span class="chip on" data-kw="${esc(state.kw)}">${esc(state.kw)} ✕</span>` : ''}
  </div>
  ${list.slice(0, 150).map(r => `<div class="rv"><div class="m">${r._d} · ${esc((r.goods_option || []).join(' / '))} · ${EVAL[r.eval] || ''} · ${SIZE[r.size_rate] || ''} · ${COLOR[r.color_rate] || ''}${r.height ? ' · ' + r.height + 'cm' : ''}${r.weight ? ' ' + r.weight + 'kg' : ''}</div>${r._neg.map(k => `<span class="tg">${esc(k)}</span>`).join('')}${esc(r.contents || '(내용 없음)')}</div>`).join('')}
</section>`;
    box.appendChild(b);
    b.querySelector('[data-k=from]').value = state.from;
    b.querySelector('[data-k=to]').value = state.to;
    b.querySelectorAll('select[data-k]').forEach(s => s.onchange = () => {
      const k = s.dataset.k;
      if (k === 'lv') { optLevel = +s.value; state.color = ''; }
      else state[k] = s.value;
      if (state.from > state.to) [state.from, state.to] = [state.to, state.from];
      render(); fillRow(false);
    });
    const more = b.querySelector('[data-a=more]');
    if (more) more.onclick = async () => {
      box.style.display = 'none';
      await load(); prepare();
      state.from = months[0]; state.to = months[months.length - 1];
      box.style.display = ''; render(); fillRow(true);
    };
    b.querySelector('[data-q=all]').onclick = () => { state.from = months[0]; state.to = months[months.length - 1]; render(); fillRow(false); };
    b.querySelectorAll('[data-kw]').forEach(c => c.onclick = () => { state.kw = state.kw === c.dataset.kw ? '' : c.dataset.kw; render(); });
    box.appendChild(xl); // 엑셀 섹션은 항상 맨 아래
    b.__stats = { colors, by, RR, posL, negL, sz, cl };
    box.__b = b;
  };

  /* ---------- 경쟁사분석 시트 행 ---------- */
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
  xl.innerHTML = `<h4>엑셀 「경쟁사분석」 시트에 저장</h4>
  <div class="row" style="margin-bottom:8px">
    <span>붙여넣을 행 번호</span><input type="number" data-f="row" style="width:70px" min="2">
    <label style="font-size:12px"><input type="checkbox" data-f="img" checked> 사진은 =IMAGE() 수식으로</label>
  </div>
  <div class="fg"></div>
  <div class="row" style="margin-top:10px"><button class="btn p" data-a="copy">행 복사하기</button><button class="btn s" data-a="csv">리뷰 CSV 받기</button><span class="ok"></span></div>
  <div class="note">엑셀에서 「경쟁사분석」 시트의 A열, 위에 적은 행 번호 칸을 클릭하고 Ctrl+V 하세요. L·M·O열 계산식은 그 행 번호에 맞춰 함께 들어가요. 비어 있는 칸은 직접 채우면 돼요.</div>`;
  const fg = xl.querySelector('.fg');
  COLS.forEach(([c, label]) => {
    const multi = 'TUVW'.includes(c) && c.length === 1;
    fg.insertAdjacentHTML('beforeend', `<label>${c} ${esc(label)}</label>${AUTO[c] ? '<div class="auto">계산식 자동</div>' : c === 'B' ? '<div class="auto" data-img></div>' : c === 'A' ? `<select data-c="A"><option></option>${['아우터', '상의', '팬츠', '스커트', '원피스', '패션소품'].map(o => `<option>${o}</option>`).join('')}</select>` : c === 'D' ? `<select data-c="D"><option></option>${['셀럽', '셀럽(파트너스)', '쇼핑몰', '쇼핑몰(파트너스)'].map(o => `<option>${o}</option>`).join('')}</select>` : multi ? `<textarea data-c="${c}" rows="3"></textarea>` : `<input type="text" data-c="${c}">`}`);
  });
  const F = (c) => xl.querySelector(`[data-c="${c}"]`);
  const fillRow = (all) => {
    const b = box.__b; if (!b) return;
    const { colors, by, RR, posL, negL, sz, cl } = b.__stats;
    const set = (c, v) => { const el = F(c); if (el) el.value = v ?? ''; };
    if (all) {
      set('A', catMap(G.cats, G.name));
      set('C', G.market || '');
      set('F', `https://mobile.a-bly.com/goods/${ID}`);
      set('G', G.price || '');
      const first = R.length ? R[R.length - 1]._d : '';
      set('J', first);
      set('K', G.buying ? `=${G.buying}*0.6` : '');
      set('P', G.reviewCount || R.length);
      set('Q', G.sat ? G.sat + '%' : (R.length ? pct(R.filter(r => r.eval === 0).length, R.length) + '%' : ''));
      set('R', G.origin || '');
      set('S', G.material || '');
      set('W', G.size || '');
      set('AA', ymd);
      xl.querySelector('[data-img]').innerHTML = G.img ? `<img src="${esc(G.img)}" style="height:48px;border-radius:4px;vertical-align:middle"> 대표 이미지` : '<span>이미지 정보 없음 (직접 넣기)</span>';
    }
    const top = posL.slice(0, 3).map(([k]) => '- ' + k);
    set('T', top.join('\n'));
    const neg = negL.filter(([, n]) => n >= 2).slice(0, 4).map(([k, n]) => `- ${k} (${n})`);
    const extra = [];
    if ((sz[1] || 0) + (sz[3] || 0) >= Math.max(3, RR.length * 0.05)) extra.push(`- 사이즈: 작아요 ${sz[1] || 0} / 커요 ${sz[3] || 0}`);
    if ((cl[1] || 0) + (cl[3] || 0) >= Math.max(3, RR.length * 0.05)) extra.push(`- 색상: 어두워요 ${cl[1] || 0} / 밝아요 ${cl[3] || 0}`);
    set('U', [...neg, ...extra].join('\n') || '없음');
    set('V', colors.length ? `주문 많음: ${colors[0]}\n` + colors.map(c => `${c}${by[c].t}`).join('\n') : '');
  };

  const rowIn = xl.querySelector('[data-f=row]');
  rowIn.value = +(LS('ylr_next_row') || 21);
  const tsvCell = (v) => { v = String(v ?? ''); return /[\t\n"]/.test(v) && !/^=/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v.replace(/[\t\n]/g, ' '); };
  const buildRow = () => {
    const r = +rowIn.value || 2;
    const fx = formulas(r);
    const useImg = xl.querySelector('[data-f=img]').checked;
    return COLS.map(([c]) => {
      if (fx[c]) return fx[c];
      if (c === 'B') return useImg && G.img ? `=IMAGE("${G.img}")` : '';
      const el = F(c); let v = el ? el.value.trim() : '';
      if (c === 'G' || c === 'P') v = v.replace(/[,원\s]/g, '');
      return v;
    }).map(tsvCell).join('\t');
  };
  const copy = async (text) => {
    // 클릭 직후 바로 복사(가장 확실한 방법) → 안 되면 Clipboard API
    const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove();
    if (ok) return true;
    try { await Promise.race([navigator.clipboard.writeText(text), new Promise((_, r) => setTimeout(() => r(0), 2000))]); return true; } catch (e) { return false; }
  };
  xl.querySelector('[data-a=copy]').onclick = async () => {
    const ok = await copy(buildRow());
    const msg = xl.querySelector('.ok');
    if (ok) { msg.textContent = `복사했어요 → A${rowIn.value} 칸에 Ctrl+V`; LS('ylr_next_row', String((+rowIn.value || 20) + 1)); }
    else msg.textContent = '복사에 실패했어요. 다시 눌러주세요.';
  };
  xl.querySelector('[data-a=csv]').onclick = () => {
    const head = ['작성일', '옵션', '만족도', '사이즈', '색상', '키', '몸무게', '사진 수', '좋은 점', '아쉬운 점', '본문'];
    const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const lines = [head.map(q).join(',')].concat(R.map(r => [r._d, (r.goods_option || []).join(' / '), EVAL[r.eval], SIZE[r.size_rate], COLOR[r.color_rate], r.height || '', r.weight || '', (r.images || []).length, r._pos.join(', '), r._neg.join(', '), r.contents || ''].map(q).join(',')));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    const safe = (G.market || 'ably').replace(/[^\p{L}\p{N} _.-]/gu, '');
    a.href = URL.createObjectURL(blob); a.download = `리뷰_${safe}_${ID}_${ymd.replace(/-/g, '').slice(2)}.csv`; a.click();
  };

  const hd = document.createElement('div'); hd.className = 'hd';
  hd.innerHTML = `<b>여늘 리뷰 분석 <small style="font-weight:400;color:#999">v${VER}</small></b><button class="x" title="닫기">✕</button>`;
  hd.querySelector('.x').onclick = () => box.remove();
  box.appendChild(hd);
  render();
  fillRow(true);
})();
