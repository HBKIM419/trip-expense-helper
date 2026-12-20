/* 출장 경비 정리기 — app logic (vanilla JS, no dependencies) */
(() => {
  'use strict';

  const STORAGE_KEY = 'trip-expense-helper-v1';
  const CURRENCIES = ['KRW', 'USD', 'CNY', 'JPY'];
  const FOREIGN = ['USD', 'CNY', 'JPY'];
  const CATEGORIES = ['교통', '숙박', '식비', '통신', '소모품', '기타'];
  const PAYMENTS = ['법인카드', '개인카드', '현금'];
  const DEFAULT_RATES = { USD: 1400, CNY: 195, JPY: 9.2 };
  const CATEGORY_COLORS = {
    '교통': '#3b82f6',
    '숙박': '#8b5cf6',
    '식비': '#f59e0b',
    '통신': '#06b6d4',
    '소모품': '#10b981',
    '기타': '#64748b',
  };
  const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const KRW_FMT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
  const DEC_FMT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });
  const RATE_FMT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 });

  // ---------- Small helpers ----------
  function pad2(n) { return String(n).padStart(2, '0'); }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function parseISODate(str) {
    if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
    const [y, m, d] = str.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  function fmtFullDate(str) {
    const dt = parseISODate(str);
    if (!dt) return str || '날짜 없음';
    return `${dt.getFullYear()}.${pad2(dt.getMonth() + 1)}.${pad2(dt.getDate())} (${WEEKDAYS[dt.getDay()]})`;
  }

  function fmtMonthDay(str) {
    const dt = parseISODate(str);
    if (!dt) return str || '날짜 없음';
    return `${dt.getMonth() + 1}월 ${dt.getDate()}일 (${WEEKDAYS[dt.getDay()]})`;
  }

  function won(n) {
    const v = Number(n);
    return KRW_FMT.format(Math.round(Number.isFinite(v) ? v : 0)) + '원';
  }

  function fmtRate(n) {
    const v = Number(n);
    return RATE_FMT.format(Number.isFinite(v) ? v : 0);
  }

  function fmtOrig(amount, cur) {
    const f = (cur === 'KRW' || cur === 'JPY') ? KRW_FMT : DEC_FMT;
    const v = Number(amount);
    return `${cur} ${f.format(Number.isFinite(v) ? v : 0)}`;
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function uid() {
    return 'r-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  // ---------- State ----------
  function defaultState() {
    return {
      trip: { name: '', start: '', end: '', place: '' },
      rates: { ...DEFAULT_RATES },
      receipts: [],
    };
  }

  function normalizeReceipt(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const amount = Number(raw.amount);
    const date = (typeof raw.date === 'string' && parseISODate(raw.date)) ? raw.date : '';
    const name = typeof raw.name === 'string' ? raw.name.slice(0, 120) : '';
    if (!name && !Number.isFinite(amount)) return null;
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
      date,
      name: name || '(이름 없음)',
      category: CATEGORIES.includes(raw.category) ? raw.category : '기타',
      payment: PAYMENTS.includes(raw.payment) ? raw.payment : '현금',
      currency: CURRENCIES.includes(raw.currency) ? raw.currency : 'KRW',
      amount: Number.isFinite(amount) && amount >= 0 ? amount : 0,
      memo: typeof raw.memo === 'string' ? raw.memo.slice(0, 200) : '',
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    };
  }

  function normalizeState(raw) {
    const base = defaultState();
    if (!raw || typeof raw !== 'object') return base;
    const t = (raw.trip && typeof raw.trip === 'object') ? raw.trip : {};
    base.trip = {
      name: typeof t.name === 'string' ? t.name.slice(0, 80) : '',
      start: (typeof t.start === 'string' && parseISODate(t.start)) ? t.start : '',
      end: (typeof t.end === 'string' && parseISODate(t.end)) ? t.end : '',
      place: typeof t.place === 'string' ? t.place.slice(0, 60) : '',
    };
    if (raw.rates && typeof raw.rates === 'object') {
      for (const c of FOREIGN) {
        const r = Number(raw.rates[c]);
        if (Number.isFinite(r) && r > 0) base.rates[c] = r;
      }
    }
    if (Array.isArray(raw.receipts)) {
      base.receipts = raw.receipts.map(normalizeReceipt).filter(Boolean);
    }
    return base;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      return normalizeState(JSON.parse(raw));
    } catch (err) {
      return defaultState();
    }
  }

  // 100% fictional sample data (generic Seoul 1-night-2-day business trip)
  function sampleState() {
    const now = Date.now();
    const rows = [
      ['2026-12-08', 'KTX 편도 (샘플)', '교통', '법인카드', 'KRW', 59800, '서울역 도착'],
      ['2026-12-08', '시내 택시 (샘플)', '교통', '개인카드', 'KRW', 14200, '미팅 장소 이동'],
      ['2026-12-08', '고객사 미팅 중식 (샘플)', '식비', '법인카드', 'KRW', 62000, '3인 식사'],
      ['2026-12-08', '비즈니스 호텔 1박 (샘플)', '숙박', '법인카드', 'KRW', 154000, '조식 포함'],
      ['2026-12-08', '편의점 생수·커피 (샘플)', '소모품', '현금', 'KRW', 8500, ''],
      ['2026-12-09', '카페 미팅 (샘플)', '식비', '개인카드', 'KRW', 16800, '고객사 담당자 2인'],
      ['2026-12-09', '1일 데이터 충전 (샘플)', '통신', '법인카드', 'KRW', 11000, ''],
      ['2026-12-09', '서류 복사·출력 (샘플)', '기타', '현금', 'KRW', 4500, '회의 자료'],
      ['2026-12-09', '단독 석식 (샘플)', '식비', '개인카드', 'KRW', 24000, ''],
      ['2026-12-09', 'KTX 복귀 편도 (샘플)', '교통', '법인카드', 'KRW', 59800, '서울역 출발'],
    ];
    return normalizeState({
      trip: {
        name: '서울 1박 2일 출장 샘플',
        start: '2026-12-08',
        end: '2026-12-09',
        place: '서울특별시',
      },
      rates: { ...DEFAULT_RATES },
      receipts: rows.map(([date, name, category, payment, currency, amount, memo], i) => ({
        id: uid(), date, name, category, payment, currency, amount, memo, createdAt: now + i,
      })),
    });
  }

  // ---------- Runtime state ----------
  let state = loadState();
  let editingId = null;
  let modalAction = null;
  let saveTimer = null;
  let toastTimer = null;

  const els = {};

  function cacheEls() {
    const ids = [
      'tripName', 'tripStart', 'tripEnd', 'tripPlace',
      'rateUSD', 'rateCNY', 'rateJPY', 'saveStatus',
      'btnSample', 'btnReset', 'btnCsv', 'btnPrint',
      'sumTotal', 'sumMeta', 'barCorp', 'barPersonal', 'totalCorp', 'totalPersonal',
      'payCorp', 'payPersonalCard', 'payCash', 'paySettle',
      'catChart', 'dateList',
      'receiptsHeading', 'receiptCount', 'receiptForm', 'formTitle', 'formError',
      'fDate', 'fName', 'fCategory', 'fPayment', 'fCurrency', 'fAmount', 'fMemo', 'rateHint',
      'btnSubmit', 'btnCancelEdit', 'receiptList', 'printSheet',
      'toast', 'modal', 'modalTitle', 'modalBody', 'modalCancel', 'modalConfirm',
    ];
    for (const id of ids) els[id] = document.getElementById(id);
  }

  // ---------- Calculations ----------
  function rateFor(currency) {
    return currency === 'KRW' ? 1 : (Number(state.rates[currency]) || 0);
  }

  function toKRW(receipt) {
    return Math.round((Number(receipt.amount) || 0) * rateFor(receipt.currency));
  }

  function sortedReceipts() {
    return [...state.receipts].sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      return a.id.localeCompare(b.id);
    });
  }

  function computeTotals() {
    const t = {
      total: 0,
      corp: 0,
      personal: 0,
      foreignCount: 0,
      byPayment: { '법인카드': 0, '개인카드': 0, '현금': 0 },
      byCategory: {},
      byDate: {},
    };
    for (const c of CATEGORIES) t.byCategory[c] = 0;
    for (const r of state.receipts) {
      const krw = toKRW(r);
      t.total += krw;
      t.byPayment[r.payment] += krw;
      t.byCategory[r.category] = (t.byCategory[r.category] || 0) + krw;
      const d = r.date || '';
      if (!t.byDate[d]) t.byDate[d] = { sum: 0, count: 0 };
      t.byDate[d].sum += krw;
      t.byDate[d].count += 1;
      if (r.currency !== 'KRW') t.foreignCount += 1;
    }
    t.corp = t.byPayment['법인카드'];
    t.personal = t.byPayment['개인카드'] + t.byPayment['현금'];
    return t;
  }

  function tripPeriodText() {
    const { start, end } = state.trip;
    if (!start && !end) return '미입력';
    if (start && end) {
      return start === end ? fmtFullDate(start) : `${fmtFullDate(start)} ~ ${fmtFullDate(end)}`;
    }
    return start ? `${fmtFullDate(start)} ~` : `~ ${fmtFullDate(end)}`;
  }

  function tripPeriodCSV() {
    const { start, end } = state.trip;
    if (!start && !end) return '';
    if (start && end) return start === end ? start : `${start} ~ ${end}`;
    return start ? `${start} ~` : `~ ${end}`;
  }

  function hasAnyData() {
    const t = state.trip;
    return state.receipts.length > 0 || !!(t.name || t.start || t.end || t.place);
  }

  // ---------- Save / status ----------
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setSaveStatus('saved');
    } catch (err) {
      setSaveStatus('error');
    }
  }

  function setSaveStatus(kind) {
    if (saveTimer) clearTimeout(saveTimer);
    if (kind === 'error') {
      els.saveStatus.textContent = '저장 실패';
      els.saveStatus.classList.remove('saved');
      els.saveStatus.classList.add('error');
      return;
    }
    els.saveStatus.classList.remove('error');
    els.saveStatus.classList.add('saved');
    els.saveStatus.textContent = '저장됨';
    saveTimer = setTimeout(() => {
      els.saveStatus.classList.remove('saved');
      els.saveStatus.textContent = '자동 저장';
    }, 1600);
  }

  // ---------- Render: trip & rates inputs ----------
  function syncTripInputs() {
    els.tripName.value = state.trip.name;
    els.tripStart.value = state.trip.start;
    els.tripEnd.value = state.trip.end;
    els.tripPlace.value = state.trip.place;
  }

  function syncRateInputs() {
    for (const c of FOREIGN) {
      els['rate' + c].value = String(state.rates[c]);
      els['rate' + c].removeAttribute('aria-invalid');
    }
  }

  // ---------- Render: dashboard ----------
  function renderDashboard() {
    const t = computeTotals();

    els.sumTotal.textContent = won(t.total);
    const meta = [`영수증 ${state.receipts.length}건`];
    if (t.foreignCount) meta.push(`외화 ${t.foreignCount}건`);
    els.sumMeta.textContent = meta.join(' · ');
    els.totalCorp.textContent = won(t.corp);
    els.totalPersonal.textContent = won(t.personal);

    const corpPct = t.total > 0 ? (t.corp / t.total) * 100 : 0;
    const personalPct = t.total > 0 ? (t.personal / t.total) * 100 : 0;
    els.barCorp.style.width = corpPct.toFixed(2) + '%';
    els.barPersonal.style.width = personalPct.toFixed(2) + '%';

    els.payCorp.textContent = won(t.byPayment['법인카드']);
    els.payPersonalCard.textContent = won(t.byPayment['개인카드']);
    els.payCash.textContent = won(t.byPayment['현금']);
    els.paySettle.textContent = won(t.personal);

    if (state.receipts.length === 0) {
      els.catChart.innerHTML = '<p class="mini-empty">영수증을 추가하면 카테고리별 합계가 표시됩니다.</p>';
      els.dateList.innerHTML = '<p class="mini-empty">영수증을 추가하면 날짜별 소계가 표시됩니다.</p>';
      return;
    }

    const catEntries = CATEGORIES
      .map((c) => ({ name: c, amount: t.byCategory[c] || 0 }))
      .sort((a, b) => b.amount - a.amount);
    const maxCat = Math.max(1, ...catEntries.map((e) => e.amount));
    els.catChart.innerHTML = catEntries.map((e) => {
      const width = e.amount > 0 ? Math.max(3, (e.amount / maxCat) * 100) : 0;
      const share = t.total > 0 ? Math.round((e.amount / t.total) * 100) : 0;
      const color = CATEGORY_COLORS[e.name];
      return `<div class="cat-row" title="${esc(e.name)} ${won(e.amount)} (${share}%)">
        <div class="cat-label"><span class="cat-dot" style="background:${color}"></span>${esc(e.name)}</div>
        <div class="cat-track"><div class="cat-fill" style="width:${width.toFixed(1)}%;background:${color}"></div></div>
        <div class="cat-val"><strong>${won(e.amount)}</strong><span>${share}%</span></div>
      </div>`;
    }).join('');

    const dateKeys = Object.keys(t.byDate).sort();
    const maxDate = Math.max(1, ...dateKeys.map((k) => t.byDate[k].sum));
    els.dateList.innerHTML = dateKeys.map((k) => {
      const { sum, count } = t.byDate[k];
      const width = sum > 0 ? Math.max(3, (sum / maxDate) * 100) : 0;
      return `<div class="date-item">
        <div class="date-top">
          <div><span class="date-name">${esc(fmtMonthDay(k))}</span><span class="date-count">${count}건</span></div>
          <strong>${won(sum)}</strong>
        </div>
        <div class="date-track"><div class="date-fill" style="width:${width.toFixed(1)}%"></div></div>
      </div>`;
    }).join('');
  }

  // ---------- Render: receipt list ----------
  function renderList() {
    const list = sortedReceipts();
    els.receiptCount.textContent = `${state.receipts.length}건`;

    if (list.length === 0) {
      els.receiptList.innerHTML = `<div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M6 3h12a1 1 0 0 1 1 1v16l-2.5-1.5L14 20l-2-1.5L10 20l-2.5-1.5L5 20V4a1 1 0 0 1 1-1Z"/>
          <path d="M8.5 8h7M8.5 11.5h7M8.5 15h4"/>
        </svg>
        <h3>아직 영수증이 없어요</h3>
        <p>위에서 첫 영수증을 추가하거나, 예시 데이터로 먼저 둘러보세요.</p>
        <button type="button" class="btn btn-secondary btn-sm" data-action="load-sample">샘플 데이터 불러오기</button>
      </div>`;
      return;
    }

    els.receiptList.innerHTML = list.map((r) => {
      const krw = toKRW(r);
      const isForeign = r.currency !== 'KRW';
      const color = CATEGORY_COLORS[r.category] || CATEGORY_COLORS['기타'];
      const metaBits = [`<span>${esc(fmtFullDate(r.date))}</span>`];
      if (r.memo) metaBits.push(`<span class="receipt-memo">${esc(r.memo)}</span>`);
      const editing = editingId === r.id ? ' is-editing' : '';
      return `<article class="receipt-item${editing}" data-id="${esc(r.id)}">
        <div class="receipt-main">
          <div class="receipt-title-line">
            <span class="cat-chip"><span class="cat-dot" style="background:${color}"></span>${esc(r.category)}</span>
            <span class="receipt-name">${esc(r.name)}</span>
          </div>
          <div class="receipt-meta">
            <span class="pay-tag">${esc(r.payment)}</span>
            ${metaBits.join('<span class="sep">·</span>')}
          </div>
        </div>
        <div class="receipt-side">
          <div class="receipt-amount">
            <div class="receipt-krw">${won(krw)}</div>
            ${isForeign ? `<div class="receipt-orig">${esc(fmtOrig(r.amount, r.currency))} × ${esc(fmtRate(rateFor(r.currency)))}원</div>` : ''}
          </div>
          <div class="receipt-actions">
            <button type="button" class="row-btn" data-action="edit" aria-label="${esc(r.name)} 수정">수정</button>
            <button type="button" class="row-btn delete" data-action="delete" aria-label="${esc(r.name)} 삭제">삭제</button>
          </div>
        </div>
      </article>`;
    }).join('');
  }

  // ---------- Render: print sheet ----------
  function renderPrint() {
    const t = computeTotals();
    const list = sortedReceipts();

    const tripName = state.trip.name.trim() || '출장명 미입력';
    const place = state.trip.place.trim() || '-';
    const rateText = FOREIGN.map((c) => `1 ${c} = ${fmtRate(state.rates[c])}원`).join(' · ');
    const now = new Date();
    const printedAt = `${now.getFullYear()}.${pad2(now.getMonth() + 1)}.${pad2(now.getDate())} ${pad2(now.getHours())}:${pad2(now.getMinutes())}`;

    const rows = list.map((r, i) => {
      const krw = toKRW(r);
      const rateCell = r.currency === 'KRW' ? '-' : fmtRate(rateFor(r.currency));
      return `<tr>
        <td class="c">${i + 1}</td>
        <td class="c">${esc(r.date || '-')}</td>
        <td>${esc(r.name)}</td>
        <td class="c">${esc(r.category)}</td>
        <td class="c">${esc(r.payment)}</td>
        <td class="c">${esc(r.currency)}</td>
        <td class="r">${esc(DEC_FMT.format(Number(r.amount) || 0))}</td>
        <td class="r">${esc(rateCell)}</td>
        <td class="r">${esc(KRW_FMT.format(krw))}</td>
        <td>${esc(r.memo || '')}</td>
      </tr>`;
    }).join('');

    const catRows = CATEGORIES
      .map((c) => ({ c, v: t.byCategory[c] || 0 }))
      .filter((x) => x.v > 0)
      .sort((a, b) => b.v - a.v)
      .map(({ c, v }) => `<tr><td>${esc(c)}</td><td class="r">${esc(KRW_FMT.format(v))}원</td><td class="r">${t.total ? Math.round((v / t.total) * 100) : 0}%</td></tr>`)
      .join('') || '<tr><td colspan="3" class="c">내역 없음</td></tr>';

    const dateRows = Object.keys(t.byDate).sort().map((k) => {
      const { sum, count } = t.byDate[k];
      return `<tr><td>${esc(fmtFullDate(k))}</td><td class="c">${count}건</td><td class="r">${esc(KRW_FMT.format(sum))}원</td></tr>`;
    }).join('') || '<tr><td colspan="3" class="c">내역 없음</td></tr>';

    const corpShare = t.total > 0 ? `총 지출의 ${Math.round((t.corp / t.total) * 100)}%` : '-';
    const personalShare = t.total > 0 ? `총 지출의 ${Math.round((t.personal / t.total) * 100)}%` : '-';

    els.printSheet.innerHTML = `
      <div class="p-head">
        <div>
          <p class="p-kicker">출장 경비 정산서</p>
          <h1>${esc(tripName)}</h1>
        </div>
        <div class="p-printed">출력일<br><strong>${esc(printedAt)}</strong></div>
      </div>
      <table class="p-info">
        <tbody>
          <tr><th>출장 기간</th><td>${esc(tripPeriodText())}</td><th>출장지</th><td>${esc(place)}</td></tr>
          <tr><th>적용 환율</th><td colspan="3">${esc(rateText)} <span class="p-note">(기준 통화 KRW)</span></td></tr>
        </tbody>
      </table>
      <div class="p-summary">
        <div class="p-box p-box-main">
          <span>총 지출 (원화 환산)</span>
          <strong>${won(t.total)}</strong>
          <small>영수증 ${list.length}건${t.foreignCount ? ` · 외화 ${t.foreignCount}건` : ''}</small>
        </div>
        <div class="p-box">
          <span>법인카드</span>
          <strong>${won(t.corp)}</strong>
          <small>${esc(corpShare)}</small>
        </div>
        <div class="p-box">
          <span>개인 정산대상 (개인카드 + 현금)</span>
          <strong>${won(t.personal)}</strong>
          <small>개인카드 ${won(t.byPayment['개인카드'])} · 현금 ${won(t.byPayment['현금'])} (${esc(personalShare)})</small>
        </div>
      </div>
      <h2>영수증 내역</h2>
      <table class="p-table">
        <thead>
          <tr>
            <th>No</th><th>날짜</th><th>항목명</th><th>카테고리</th><th>결제수단</th>
            <th>통화</th><th>금액</th><th>환율</th><th>원화 환산</th><th>메모</th>
          </tr>
        </thead>
        <tbody>${rows || '<tr><td colspan="10" class="c">영수증 내역이 없습니다.</td></tr>'}</tbody>
        <tfoot>
          <tr>
            <td colspan="8" class="r">합계</td>
            <td class="r">${esc(KRW_FMT.format(t.total))}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
      <div class="p-two">
        <div>
          <h2>카테고리별 합계</h2>
          <table class="p-table">
            <thead><tr><th>카테고리</th><th class="r">금액</th><th class="r">비중</th></tr></thead>
            <tbody>${catRows}</tbody>
          </table>
        </div>
        <div>
          <h2>날짜별 소계</h2>
          <table class="p-table">
            <thead><tr><th>날짜</th><th class="c">건수</th><th class="r">소계</th></tr></thead>
            <tbody>${dateRows}</tbody>
          </table>
        </div>
      </div>
      <div class="p-sign">
        <p>위 금액을 출장 경비로 정산합니다.</p>
        <div class="p-sign-row"><span>작성자 <em></em></span><span>확인자 <em></em></span></div>
      </div>`;
  }

  function renderAll() {
    renderDashboard();
    renderList();
    renderPrint();
  }

  // ---------- Form ----------
  function updateRateHint() {
    const cur = els.fCurrency.value;
    if (cur === 'KRW') {
      els.rateHint.textContent = '';
      els.fAmount.placeholder = '0';
    } else {
      els.rateHint.textContent = `1 ${cur} = ${fmtRate(state.rates[cur])}원`;
      els.fAmount.placeholder = cur === 'JPY' ? '0' : '0.00';
    }
  }

  function updateFormMode() {
    const editing = editingId !== null;
    els.receiptForm.classList.toggle('is-editing', editing);
    els.formTitle.textContent = editing ? '영수증 수정' : '영수증 추가';
    els.btnSubmit.textContent = editing ? '수정 저장' : '추가';
    els.btnCancelEdit.hidden = !editing;
    updateRateHint();
  }

  function clearFormError() {
    els.formError.hidden = true;
    els.formError.textContent = '';
    [els.fDate, els.fName, els.fAmount].forEach((el) => el.removeAttribute('aria-invalid'));
  }

  function setFormError(message, field) {
    els.formError.textContent = message;
    els.formError.hidden = false;
    if (field) {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    }
  }

  function resetForm(opts = {}) {
    const prev = {
      date: els.fDate.value,
      category: els.fCategory.value,
      payment: els.fPayment.value,
      currency: els.fCurrency.value,
    };
    editingId = null;
    els.fName.value = '';
    els.fAmount.value = '';
    els.fMemo.value = '';
    if (opts.fresh) {
      els.fDate.value = state.trip.start || todayISO();
      els.fCategory.value = '교통';
      els.fPayment.value = '법인카드';
      els.fCurrency.value = 'KRW';
    } else {
      els.fDate.value = prev.date && parseISODate(prev.date) ? prev.date : (state.trip.start || todayISO());
      els.fCategory.value = CATEGORIES.includes(prev.category) ? prev.category : '교통';
      els.fPayment.value = PAYMENTS.includes(prev.payment) ? prev.payment : '법인카드';
      els.fCurrency.value = CURRENCIES.includes(prev.currency) ? prev.currency : 'KRW';
    }
    updateFormMode();
    clearFormError();
  }

  function handleSubmit(e) {
    e.preventDefault();
    clearFormError();

    const date = els.fDate.value;
    const name = els.fName.value.trim();
    const category = els.fCategory.value;
    const payment = els.fPayment.value;
    const currency = els.fCurrency.value;
    const amountRaw = els.fAmount.value.trim();
    const amount = Number(amountRaw);
    const memo = els.fMemo.value.trim();

    if (!date || !parseISODate(date)) { setFormError('날짜를 입력해 주세요.', els.fDate); return; }
    if (!name) { setFormError('항목명을 입력해 주세요.', els.fName); return; }
    if (amountRaw === '' || !Number.isFinite(amount) || amount <= 0) {
      setFormError('금액은 0보다 큰 숫자로 입력해 주세요.', els.fAmount);
      return;
    }
    if (currency !== 'KRW' && !(state.rates[currency] > 0)) {
      setFormError(`${currency} 환율을 먼저 입력해 주세요.`, els['rate' + currency]);
      return;
    }
    if (!CATEGORIES.includes(category) || !PAYMENTS.includes(payment) || !CURRENCIES.includes(currency)) {
      setFormError('입력값을 다시 확인해 주세요.');
      return;
    }

    if (editingId !== null) {
      const idx = state.receipts.findIndex((r) => r.id === editingId);
      if (idx === -1) {
        setFormError('수정할 영수증을 찾을 수 없습니다.');
        resetForm({ fresh: true });
        return;
      }
      state.receipts[idx] = {
        ...state.receipts[idx], date, name, category, payment, currency, amount, memo,
      };
      save();
      resetForm();
      renderAll();
      toast('영수증을 수정했습니다.');
    } else {
      state.receipts.push({
        id: uid(), date, name, category, payment, currency, amount, memo, createdAt: Date.now(),
      });
      save();
      resetForm();
      renderAll();
      toast('영수증을 추가했습니다.');
    }
  }

  function startEdit(id) {
    const r = state.receipts.find((x) => x.id === id);
    if (!r) return;
    editingId = id;
    els.fDate.value = r.date;
    els.fName.value = r.name;
    els.fCategory.value = r.category;
    els.fPayment.value = r.payment;
    els.fCurrency.value = r.currency;
    els.fAmount.value = r.amount;
    els.fMemo.value = r.memo;
    updateFormMode();
    clearFormError();
    renderList();
    els.receiptForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    els.fName.focus({ preventScroll: true });
  }

  // ---------- Modal / toast ----------
  function openModal(opts) {
    els.modalTitle.textContent = opts.title || '확인';
    els.modalBody.textContent = opts.body || '';
    els.modalConfirm.textContent = opts.confirmText || '확인';
    els.modalCancel.textContent = opts.cancelText || '취소';
    els.modalConfirm.classList.toggle('btn-danger', !!opts.danger);
    els.modalConfirm.classList.toggle('btn-primary', !opts.danger);
    modalAction = typeof opts.onConfirm === 'function' ? opts.onConfirm : null;
    els.modal.hidden = false;
    document.body.classList.add('modal-open');
    (opts.danger ? els.modalCancel : els.modalConfirm).focus();
  }

  function closeModal() {
    els.modal.hidden = true;
    document.body.classList.remove('modal-open');
    modalAction = null;
  }

  function toast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2400);
  }

  // ---------- Actions ----------
  function requestDelete(id) {
    const r = state.receipts.find((x) => x.id === id);
    if (!r) return;
    openModal({
      title: '영수증 삭제',
      body: `"${r.name}" (${won(toKRW(r))}) 내역을 삭제할까요?\n삭제한 내역은 되돌릴 수 없어요.`,
      confirmText: '삭제',
      danger: true,
      onConfirm: () => {
        state.receipts = state.receipts.filter((x) => x.id !== id);
        if (editingId === id) resetForm({ fresh: true });
        save();
        renderAll();
        toast('영수증을 삭제했습니다.');
      },
    });
  }

  function requestReset() {
    if (!hasAnyData()) {
      if (state.rates.USD !== DEFAULT_RATES.USD || state.rates.CNY !== DEFAULT_RATES.CNY || state.rates.JPY !== DEFAULT_RATES.JPY) {
        state = defaultState();
        save();
        syncRateInputs();
        renderAll();
        updateRateHint();
        toast('환율을 기본값으로 되돌렸습니다.');
      } else {
        toast('초기화할 내용이 없습니다.');
      }
      return;
    }
    openModal({
      title: '전체 초기화',
      body: `출장 정보와 영수증 ${state.receipts.length}건이 모두 삭제되고 환율은 기본값으로 돌아갑니다.\n이 작업은 되돌릴 수 없어요.`,
      confirmText: '초기화',
      danger: true,
      onConfirm: () => {
        state = defaultState();
        save();
        resetForm({ fresh: true });
        syncTripInputs();
        syncRateInputs();
        renderAll();
        toast('모두 초기화했습니다.');
      },
    });
  }

  function requestSample() {
    const apply = () => {
      state = sampleState();
      save();
      resetForm({ fresh: true });
      syncTripInputs();
      syncRateInputs();
      renderAll();
      toast('샘플 데이터를 불러왔습니다. 자유롭게 수정해 보세요.');
    };
    if (hasAnyData()) {
      openModal({
        title: '샘플 데이터 불러오기',
        body: '현재 입력한 내용이 모두 샘플 데이터로 바뀝니다.\n계속할까요?',
        confirmText: '불러오기',
        onConfirm: apply,
      });
    } else {
      apply();
    }
  }

  // ---------- CSV ----------
  function csvCell(v) {
    const s = String(v ?? '');
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function buildCSV() {
    const { trip, rates, receipts } = state;
    const sorted = sortedReceipts();
    const ratesText = FOREIGN.map((c) => `1 ${c} = ${fmtRate(rates[c])}원`).join(' / ');
    const lines = [];
    lines.push(['출장명', trip.name || '']);
    lines.push(['기간', tripPeriodCSV()]);
    lines.push(['출장지', trip.place || '']);
    lines.push(['적용 환율', ratesText]);
    lines.push([]);
    lines.push(['No', '날짜', '항목명', '카테고리', '결제수단', '통화', '금액', '환율(원)', '원화환산액(원)', '메모']);
    sorted.forEach((r, i) => {
      const rate = r.currency === 'KRW' ? 1 : rateFor(r.currency);
      lines.push([
        i + 1, r.date, r.name, r.category, r.payment, r.currency,
        r.amount, rate, toKRW(r), r.memo,
      ]);
    });
    lines.push([]);
    const t = computeTotals();
    lines.push(['총계(원화 환산)', t.total]);
    lines.push(['법인카드', t.byPayment['법인카드']]);
    lines.push(['개인 정산대상(개인카드+현금)', t.personal]);
    lines.push(['개인카드', t.byPayment['개인카드']]);
    lines.push(['현금', t.byPayment['현금']]);
    return '\uFEFF' + lines.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  function downloadCSV() {
    if (state.receipts.length === 0) {
      toast('내보낼 영수증이 없습니다. 내역을 먼저 추가해 주세요.');
      return;
    }
    const csv = buildCSV();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const d = new Date();
    const stamp = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
    const safeName = (state.trip.name.trim() || '출장경비')
      .replace(/[\\/:*?"<>|\r\n]+/g, ' ')
      .replace(/\s+/g, '_')
      .slice(0, 40) || '출장경비';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}_${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('CSV 파일을 내려받았습니다. 엑셀에서 바로 열 수 있어요.');
  }

  // ---------- Events ----------
  function bindEvents() {
    // Trip fields
    [['tripName', 'name'], ['tripStart', 'start'], ['tripEnd', 'end'], ['tripPlace', 'place']].forEach(([id, key]) => {
      els[id].addEventListener('input', () => {
        state.trip[key] = els[id].value;
        save();
        renderPrint();
      });
    });

    // Exchange rates
    FOREIGN.forEach((c) => {
      const input = els['rate' + c];
      input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        if (Number.isFinite(v) && v > 0) {
          input.removeAttribute('aria-invalid');
          state.rates[c] = v;
          save();
          renderDashboard();
          renderList();
          renderPrint();
          updateRateHint();
        } else {
          input.setAttribute('aria-invalid', 'true');
        }
      });
      input.addEventListener('blur', () => {
        const v = parseFloat(input.value);
        if (!Number.isFinite(v) || v <= 0) {
          input.value = String(state.rates[c]);
          input.removeAttribute('aria-invalid');
        }
      });
    });

    // Receipt form
    els.receiptForm.addEventListener('submit', handleSubmit);
    els.fCurrency.addEventListener('change', updateRateHint);
    els.btnCancelEdit.addEventListener('click', () => {
      resetForm({ fresh: true });
      renderList();
    });
    [els.fDate, els.fName, els.fAmount].forEach((el) => {
      el.addEventListener('input', () => {
        el.removeAttribute('aria-invalid');
        if (!els.formError.hidden) clearFormError();
      });
    });

    // Receipt list actions (event delegation)
    els.receiptList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === 'load-sample') { requestSample(); return; }
      const item = btn.closest('[data-id]');
      if (!item) return;
      const id = item.dataset.id;
      if (action === 'edit') startEdit(id);
      else if (action === 'delete') requestDelete(id);
    });

    // Header actions
    els.btnSample.addEventListener('click', requestSample);
    els.btnReset.addEventListener('click', requestReset);
    els.btnCsv.addEventListener('click', downloadCSV);
    els.btnPrint.addEventListener('click', () => window.print());

    // Modal
    els.modalCancel.addEventListener('click', closeModal);
    els.modalConfirm.addEventListener('click', () => {
      const action = modalAction;
      closeModal();
      if (action) action();
    });
    els.modal.addEventListener('click', (e) => {
      if (e.target === els.modal) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !els.modal.hidden) closeModal();
    });

    // Print
    window.addEventListener('beforeprint', renderPrint);
  }

  function init() {
    cacheEls();
    syncTripInputs();
    syncRateInputs();
    resetForm({ fresh: true });
    renderAll();
    bindEvents();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
