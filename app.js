'use strict';
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mem = {};
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); if (v != null) return JSON.parse(v); } catch { } return k in mem ? mem[k] : d; },
    set(k, v) { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
    del(k) { delete mem[k]; try { localStorage.removeItem(k); } catch { } }
  };
  const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; };
  let toastT;
  const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2200); };

  const TABS = [
    ['topics', 'Темы', '', '<path d="M4 5h16M4 12h16M4 19h10"/>'],
    ['anatomy', 'Анатомия', 't-a', '<path d="M12 3c-3 0-5 2-5 5 0 2 1 3 1 5s-2 3-2 6h12c0-3-2-4-2-6s1-3 1-5c0-3-2-5-5-5z"/>'],
    ['histology', 'Гистология', 't-h', '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>'],
    ['specimens', 'Практикум', 't-h', '<path d="M5 20h14M8 20V9l4-5 4 5v11M10 13h4"/>']
  ];
  const PRAK = [['specimens', 'Препараты'], ['electrons', 'Электронограммы'], ['drawings', 'Рисунки'], ['practical', 'Практический перечень']];
  const prakNav = cur => `<nav class="subnav" aria-label="Практикум">${PRAK.map(([h, t]) => `<a href="#${h}" ${h === cur ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
  let D, THEORY = {}, TESTS = {}, known = LS.get('syn2-known', {}), done = LS.get('syn2-done', {});
  const items = {};      // id -> item
  const unitOf = {};     // id -> unit
  const blockOf = {};    // unit id -> block
  const units = [];      // flat list
  const ui = { sec: 0, q: '', exam: false, blk: 'all', hideKnown: false, thAll: false };
  const filters = (chips, search) => `<div class="filters">${search || ''}${chips ? `<div class="chiprow">${chips}</div>` : ''}</div>`;

  /* ---------- text helpers ---------- */
  const caps = s => s === s.toUpperCase() && /[А-ЯЁA-Z]/.test(s);
  const sentCase = s => { s = s.trim().replace(/[.:]+$/, ''); return caps(s) ? s.charAt(0) + s.slice(1).toLowerCase() : s; };
  const SENT = /(?<=[A-Za-zА-Яа-яЁё0-9)»]{2}[.;])\s+(?=[А-ЯЁA-Z«(0-9])/;
  function splitTop(s) {
    const out = []; let depth = 0, cur = '';
    for (const ch of s) {
      if ('(«['.includes(ch)) depth++; if (')»]'.includes(ch)) depth = Math.max(0, depth - 1);
      if ((ch === ',' || ch === ';') && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  function sentenceHtml(s) {
    s = s.trim();
    const m = s.match(/^([^:]{2,80}):\s*(.+)$/);
    if (m) {
      const list = splitTop(m[2].replace(/\.$/, ''));
      return `<div class="pt"><b>${esc(sentCase(m[1]))}</b><div class="chips">${list.map(x => `<span class="chip">${esc(x)}</span>`).join('')}</div></div>`;
    }
    return `<div class="pt">${esc(s.replace(/\.$/, ''))}</div>`;
  }
  function parts(text) {
    const sents = text.trim().split(SENT).map(s => s.trim()).filter(Boolean);
    let head = '', rest = [];
    if (caps(sents[0].replace(/[:.]$/, '').split(':')[0]) && sents[0].includes(':') === false) {
      const hp = []; let i = 0;
      while (i < sents.length && caps(sents[i].replace(/[.]+$/, '')) && !sents[i].includes(':')) hp.push(sentCase(sents[i++]));
      head = hp.join(' · '); rest = sents.slice(i);
    } else {
      const first = sents[0], idx = first.indexOf(':');
      if (idx > 0 && idx < 90) { head = sentCase(first.slice(0, idx)); rest = [first.slice(idx + 1).trim(), ...sents.slice(1)]; }
      else { head = sentCase(first); rest = sents.slice(1); }
    }
    const body = rest.filter(Boolean).map((s, i) => {
      if (i === 0 && !/:/.test(s) && splitTop(s).length >= 3 && s.length < 260) {
        return `<div class="pt"><div class="chips">${splitTop(s.replace(/\.$/, '')).map(x => `<span class="chip">${esc(x)}</span>`).join('')}</div></div>`;
      }
      return sentenceHtml(s);
    }).join('');
    return { head, body };
  }

  /* ---------- data ---------- */
  function index() {
    D.anatomy.forEach(sec => sec.items.forEach(q => { q.kind = 'q'; q.sec = sec; items[q.id] = q; }));
    D.histology.forEach(h => { h.kind = 'h'; items[h.id] = h; });
    D.specimens.forEach(s => { s.kind = 's'; items[s.id] = s; });
    D.drawings.forEach(d => { d.kind = 'd'; items[d.id] = d; });
    D.electrons.forEach(e => { e.kind = 'e'; e.id = 'e' + e.number; items[e.id] = e; });
    D.practical.forEach(p => p.items.forEach(x => { x.kind = 'p'; x.sec = p; items[x.id] = x; }));
    Object.entries(TESTS).forEach(([qid, arr]) => arr.forEach((x, i) => { items[qid + '#' + i] = { ...x, kind: 't', id: qid + '#' + i, qid, n: i + 1 }; }));
    D.blocks.forEach(b => b.units.forEach(u => {
      units.push(u); blockOf[u.id] = b; u.block = b;
      [...u.anat, ...u.hist, ...u.draw, ...u.spec, ...u.em.map(n => 'e' + n), ...u.prac].forEach(id => { unitOf[id] = u; });
    }));
  }
  const uTitle = id => unitOf[id]?.title || '';
  const testsOf = id => id === 'pr-all' ? Object.keys(TESTS).filter(k => k.startsWith('pr-')).flatMap(k => testsOf(k)) : (TESTS[id] || []).map((_, i) => items[id + '#' + i]);
  const qName = id => { if (id === 'pr-all') return 'Препараты к занятиям'; if (id.startsWith('pr-')) { const p = prakOf(+id.slice(3)); return p ? `Препарат ${p.n}. ${p.title}` : ''; } const q = items[id]; return q ? parts(q.text).head : ''; };
  const userImg = key => LS.get('syn2-img-' + key, null);
  const imgOf = it => it.kind === 's' ? (userImg('s' + it.n) || (it.photos || [])[0]) : it.kind === 'e' ? (userImg('e' + it.number) || it.photo) : it.kind === 'd' ? userImg('d' + it.n) : null;
  const qImg = (src, alt) => src ? `<div class="q-img"><img src="${esc(src)}" alt="${esc(alt || '')}"></div>` : '';
  const unitLink = id => unitOf[id] ? `<a href="#u-${unitOf[id].id}">${esc(unitOf[id].title)}</a>` : '';

  /* ---------- small components ---------- */
  const knowBtn = id => `<button class="know" data-act="know" data-id="${id}" aria-pressed="${!!known[id]}">Знаю</button>`;
  function slot() { return ''; }
  function slotOld(key, label, opts = {}) {
    const img = LS.get('syn2-img-' + key, null), note = LS.get('syn2-note-' + key, '');
    return `<div class="slot" data-slot="${esc(key)}" data-label="${esc(label)}" data-notes="${opts.notes ? 1 : 0}">
      <div class="lbl"><span>${esc(label)}</span><span><label class="up">＋ ${img ? 'Заменить' : 'Добавить'} картинку<input type="file" accept="image/*" data-act="img"></label>${img ? ' <button class="del" data-act="delimg">Убрать</button>' : ''}</span></div>
      ${img ? `<img src="${img}" alt="${esc(label)}">` : opts.src ? `<img src="${esc(opts.src)}" alt="${esc(label)}" loading="lazy" onerror="this.remove()">` : ''}
      ${opts.notes ? `<textarea data-note="${esc(key)}" placeholder="${esc(opts.ph || 'Здесь будет ваша теория и конспект')}" aria-label="${esc(label)}">${esc(note)}</textarea>` : ''}
    </div>`;
  }
  const thHtml = v => typeof v === 'string' ? v : (v && v.html) || '';
  const thSrc = v => esc((v && typeof v === 'object' && v.src) || 'по методичке LechTeam');
  const theoryBlock = (id, open) => THEORY[id] ? `<details class="theory" ${open ? 'open' : ''}><summary><span class="th-ic" aria-hidden="true">📖</span><span class="th-t">Теория<small>${thSrc(THEORY[id])}</small></span><span class="th-arr" aria-hidden="true"></span></summary><div class="th">${thHtml(THEORY[id])}</div><button class="btn th-close" data-act="thclose">Свернуть теорию ↑</button></details>` : '';
  const qCard = (q, o = {}) => {
    const p = parts(q.text), cls = q.kind === 'h' ? 'h' : 'a';
    const label = (q.kind === 'h' ? `Тема ${q.n}` : `Вопрос ${q.n} · ${esc(q.sec.title)}`) + (THEORY[q.id] ? ' · <span class="badge">есть теория</span>' : '');
    const nt = (TESTS[q.id] || []).length, ni = (TESTS[q.id] || []).filter(x => x.img).length;
    const testBtn = nt ? `<button class="btn qtest" data-act="qtest" data-id="${q.id}">✓ Тест по вопросу <small>${nt} ${nt % 10 === 1 && nt % 100 !== 11 ? 'вопрос' : nt % 10 >= 2 && nt % 10 <= 4 && (nt % 100 < 10 || nt % 100 >= 20) ? 'вопроса' : 'вопросов'}${ni ? `, ${ni} с картинками` : ''}</small></button>` : '';
    return `<article class="card q ${cls}"><div class="meta"><span>${label}</span>${knowBtn(q.id)}</div>
      <h3 class="q-head">${esc(p.head)}</h3>${p.body}${o.link && unitOf[q.id] ? `<div class="sub" style="margin-top:8px">Тема: ${unitLink(q.id)}</div>` : ''}${testBtn}${theoryBlock(q.id, o.open)}</article>`;
  };
  const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c;
  const qRow = (q, o = {}) => {
    const nt = (TESTS[q.id] || []).length;
    const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
    return `<a class="qrow ${q.kind === 'h' ? 'h' : 'a'} ${known[q.id] ? 'known' : ''}" href="#q/${q.id}"><span class="qn">${q.n}</span><span class="qt">${o.sec ? `<small>${esc(q.sec.title)}</small>` : ''}${esc(parts(q.text).head)}
      <span class="qb">${THEORY[q.id] ? `<i class="b-th">${ic('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>')}Теория</i>` : '<i class="b-no">Только план ответа</i>'}${nt ? `<i class="b-t">${ic('<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>')}Тест · ${nt}</i>` : ''}${known[q.id] ? '<i class="b-k">✓ Знаю</i>' : ''}</span></span></a>`;
  };
  const listOf = q => q.kind === 'h' ? D.histology : q.sec.items;
  function viewQuestion(q) {
    const p = parts(q.text), list = listOf(q), i = list.indexOf(q), prev = list[i - 1], next = list[i + 1];
    const nt = (TESTS[q.id] || []).length, ni = (TESTS[q.id] || []).filter(x => x.img).length;
    const th = THEORY[q.id];
    const crumb = q.kind === 'h' ? `<a href="#histology">Гистология</a>` : `<a href="#anatomy" data-act="gosec" data-v="${D.anatomy.indexOf(q.sec)}">Анатомия · ${esc(q.sec.title)}</a>`;
    const nav = `<div class="qnav">${prev ? `<a class="btn" href="#q/${prev.id}" rel="prev">← <span>Вопрос ${prev.n}</span></a>` : '<span></span>'}${next ? `<a class="btn" href="#q/${next.id}" rel="next"><span>Вопрос ${next.n}</span> →</a>` : '<span></span>'}</div>`;
    return `<article class="reader ${q.kind === 'h' ? 'h' : 'a'}">
      <div class="crumbs">${crumb}${unitOf[q.id] ? ` <span>·</span> Тема: ${unitLink(q.id)}` : ''}</div>
      <h1 class="r-title"><span class="r-n">${q.kind === 'h' ? 'Тема' : 'Вопрос'} ${q.n}</span>${esc(p.head)}</h1>
      <div class="r-actions">
        ${nt ? `<button class="btn primary" data-act="qtest" data-id="${q.id}">✓ Тест <small>${nt} ${plural(nt, 'вопрос', 'вопроса', 'вопросов')}${ni ? `, ${ni} с картинками` : ''}</small></button>` : ''}
        <button class="btn" data-act="print">⎙ Распечатать / PDF</button>
        <button class="btn know-btn" data-act="know" data-id="${q.id}" aria-pressed="${!!known[q.id]}">${known[q.id] ? '✓ Знаю' : 'Отметить «знаю»'}</button>
      </div>
      <section class="r-exam"><div class="r-exam-h">Экзаменационный вопрос ${q.kind === 'h' ? 'по гистологии' : 'по анатомии'} № ${q.n} — формулировка из списка кафедры</div><p>${esc(q.text)}</p></section>
      ${p.body ? `<section class="r-plan"><h2>План ответа</h2>${p.body}</section>` : ''}
      ${th ? `<div class="r-body"><aside class="toc" id="toc" hidden><details open><summary>Содержание</summary><ol></ol></details></aside>
        <section class="r-theory"><div class="r-src">Теория · ${thSrc(th)}</div><div class="th">${thHtml(th)}</div></section></div>`
        : `<p class="r-empty">Теории к этому вопросу пока нет.</p>`}
      ${nav}
    </article>`;
  }
  function viewExtra(u) {
    const th = THEORY['unit:' + u.id];
    return `<article class="reader a"><div class="crumbs"><a href="#u-${u.id}">Тема: ${esc(u.title)}</a></div>
      <h1 class="r-title"><span class="r-n">Дополнительно</span>${esc(u.title)}</h1>
      <div class="r-actions"><button class="btn" data-act="print">⎙ Распечатать / PDF</button></div>
      <div class="r-body"><aside class="toc" id="toc" hidden><details open><summary>Содержание</summary><ol></ol></details></aside>
      <section class="r-theory"><div class="r-src">${thSrc(th)}</div><div class="th">${thHtml(th)}</div></section></div></article>`;
  }
  // printable collections
  function printDoc(title, qs, extra) {
    const body = qs.map(q => { const p = parts(q.text); return `<section class="pq"><h2>${q.kind === 'h' ? 'Тема' : 'Вопрос'} ${q.n}. ${esc(p.head)}</h2>${p.body ? `<div class="r-plan">${p.body}</div>` : ''}${THEORY[q.id] ? `<div class="th">${thHtml(THEORY[q.id])}</div>` : ''}</section>`; }).join('');
    return `<article class="reader printdoc"><div class="noprint print-bar"><a class="btn" href="javascript:history.back()">← Назад</a><button class="btn primary" data-act="print">⎙ Печать / сохранить PDF</button>
      <span class="sub">В окне печати выберите «Сохранить как PDF», чтобы получить файл.</span></div>
      <h1 class="r-title">${esc(title)}</h1>${body}${extra || ''}</article>`.replace(/ loading="lazy"/g, '');
  }
  const sheetOf = (k, n) => D.sheets && D.sheets[k] && D.sheets[k][String(n)];
  const sheetHtml = grids => grids.map(g => `<div class="sheet" style="grid-template-columns:${g.cols.map(w => w + 'fr').join(' ')}">${g.cells.map(c => `<div class="sh-c${c.img ? ' sh-i' : ''}${c.leg ? ' sh-leg' : ''}" style="grid-column:${c.c[0]}/${c.c[1]};grid-row:${c.r[0]}/${c.r[1]}${c.bg ? ';background:' + c.bg : ''}">${c.img ? `<img src="${c.img}" width="${c.wh[0]}" height="${c.wh[1]}" loading="lazy" alt="">` : c.html}</div>`).join('')}</div>`).join('');
  const sheetImg = grids => { for (const g of grids) for (const c of g.cells) if (c.img) return c.img; return null; };
  const prakOf = n => (D.prak || []).find(p => p.n === n);
  const legList = leg => leg && leg.length ? `<ol class="mlegend">${leg.map(([k, v]) => `<li><b>${esc(k)}</b><span>${esc(v)}</span></li>`).join('')}</ol>` : '';
  const prakBody = p => {
    const lastImg = p.blocks.map(b => b[0]).lastIndexOf('img');
    return p.blocks.map((b, i) => b[0] === 'p' ? `<p>${esc(b[1]).replace(/\((\d+(?:\.\d+)*(?:,\s*\d+(?:\.\d+)*)*)\)/g, '(<b class="numref">$1</b>)')}</p>`
      : `<figure class="fig photo"><img src="${b[1]}" alt="${esc(b[2])}" loading="lazy"><figcaption>${esc(b[2])}</figcaption>${i === lastImg && p.legend.length ? `<div class="fig-leg"><div class="fl-h">Обозначения на фото</div>${legList(p.legend)}</div>` : ''}</figure>`).join('');
  };
  function viewPrak(p, exam) {
    const nt = (TESTS['pr-' + p.n] || []).length;
    return `<article class="reader h"><div class="crumbs"><a href="#specimens">Практикум · Препараты</a></div>
      <h1 class="r-title"><span class="r-n">Препарат ${p.n}${p.dem ? ' (демонстрационный)' : ''}${exam ? ` · экзаменационный № ${exam.n}, атлас стр. ${esc(exam.atlas)}` : ''}</span>${esc(p.title)}</h1>
      <div class="r-actions">${nt ? `<button class="btn primary" data-act="qtest" data-id="pr-${p.n}">✓ Тест <small>${nt} ${plural(nt, 'вопрос', 'вопроса', 'вопросов')}</small></button>` : ''}${exam && (D.tap || []).some(t => t.id === exam.id) ? `<a class="btn" href="#tap/${exam.id}">🎯 Тыкалка</a>` : ''}<button class="btn" data-act="print">⎙ Распечатать / PDF</button>${exam ? knowBtn(exam.id) : ''}</div>
      ${p.var ? `<div class="var-badge">Вариатив · зачёт</div>` : ''}
      <div class="r-body solo"><section class="r-theory"><div class="stain"><b>Окраска:</b> ${esc(p.stain || '—')}</div><div class="th">${prakBody(p)}</div>
      ${p.legend.length ? `<h4 class="lg-h">Обозначения</h4>${legList(p.legend)}` : ''}<p class="srcnote">Источник: методические указания кафедры гистологии (ПИМУ)</p></section></div>
      ${sheetOf('p', p.n) ? `<h2 class="extra-h">Дополнительно: как в конспекте</h2><div class="sheets">${sheetHtml(sheetOf('p', p.n))}</div>` : ''}
      ${(p.extra || []).length ? `<h2 class="extra-h">Дополнительные картинки из конспекта</h2><div class="th extra-imgs">${p.extra.map(x => `<figure class="fig photo"><img src="${x[0]}" alt="" loading="lazy"><figcaption>${esc(x[1])}</figcaption></figure>`).join('')}</div>` : ''}
      ${exam ? slot('s' + exam.n, 'Своё фото') : ''}</article>`;
  }
  function viewSpec(sp) {
    if (sp.prak && prakOf(sp.prak)) return viewPrak(prakOf(sp.prak), sp);
    const sim = sp.prakSimilar && prakOf(sp.prakSimilar);
    return `<article class="reader h"><div class="crumbs"><a href="#specimens">Практикум · Препараты</a></div>
      <h1 class="r-title"><span class="r-n">Экзаменационный препарат № ${sp.n} · атлас стр. ${esc(sp.atlas)}</span>${esc(sp.title)}</h1>
      <div class="r-actions">${knowBtn(sp.id)}</div>
      ${(sp.photos || []).length ? `<div class="ref">${sp.photos.map(f => `<img src="${f}" alt="${esc(sp.title)}">`).join('')}</div>` : ''}
      ${sim ? `<p class="r-empty">Описание с номерами есть у похожего препарата: <a href="#pr/${sim.n}">Препарат ${sim.n}. ${esc(sim.title)}</a></p>` : '<p class="r-empty">Описания с номерами к этому препарату пока нет — пришлите методичку или скриншоты.</p>'}
      ${slot('s' + sp.n, 'Фото препарата')}</article>`;
  }
  function viewDraw(d) {
    const fig = r => `<figure><img src="${r.src}" alt="${esc(r.cap)}"><figcaption>${esc(r.cap)}</figcaption></figure>`;
    const ex = THEORY['draw:' + d.id];
    return `<article class="reader a"><div class="crumbs"><a href="#drawings">Практикум · Обязательные рисунки</a></div>
      <h1 class="r-title"><span class="r-n">Обязательный рисунок № ${d.n}</span>${esc(d.title)}</h1>
      <div class="r-actions"><button class="btn" data-act="print">⎙ Распечатать / PDF</button>${knowBtn(d.id)}</div>
      ${(d.ref || []).length ? `<div class="dref big">${d.ref.map(fig).join('')}</div>` : ''}
      ${ex ? `<div class="th">${thHtml(ex)}</div>` : '<p class="r-empty">Разбор этого рисунка пока не добавлен.</p>'}
      ${(d.refExtra || []).length ? `<details class="more"><summary><span class="t">Дополнительные схемы</span><span class="cnt">${d.refExtra.length}</span></summary><div class="dref big">${d.refExtra.map(fig).join('')}</div></details>` : ''}
      ${slot('d' + d.n, 'Обязательный рисунок')}</article>`;
  }
  function viewEm(e) {
    const sh = sheetOf('e', e.number);
    return `<article class="reader h"><div class="crumbs"><a href="#electrons">Практикум · Электронограммы</a></div>
      <h1 class="r-title"><span class="r-n">Электронограмма № ${e.number}</span>${esc(e.title)}</h1>
      <div class="r-actions">${(D.tap || []).some(t => t.id === e.id) ? `<a class="btn primary" href="#tap/${e.id}">🎯 Тыкалка</a>` : ''}<button class="btn" data-act="print">⎙ Распечатать / PDF</button>${knowBtn(e.id)}</div>
      ${sh ? `<div class="sheets">${sheetHtml(sh)}</div>` : `${e.photo ? `<div class="ref"><img src="${e.photo}" alt=""></div>` : ''}${e.leg ? `<h4 class="lg-h">Обозначения</h4>${legList(e.leg)}` : ''}${e.how ? `<p class="how">${esc(e.how)}</p>` : ''}${e.legend ? `<img class="leg" src="${e.legend}" alt="">` : ''}`}
      ${e.source ? `<p class="srcnote">Источник: ${esc(e.source)}</p>` : ''}</article>`;
  }
  const tapBanner = () => (D.tap || []).length ? `<a class="tapban" href="#tap"><b>🎯 Тыкалка по номерам</b><span>Нажимайте на нужную цифру на фото препарата или электронограммы · ${D.tap.length} снимков, ${D.tap.reduce((a, t) => a + new Set(t.pts.map(p => p.k)).size, 0)} обозначений</span></a>` : '';
  const TAP = { set: null, q: [], i: 0, ok: 0, done: false, learn: false, ans: null };
  function tapStart(id) {
    const sets = id ? D.tap.filter(t => t.id === id || t.id.startsWith(id + '_')) : D.tap;
    const q = [];
    sets.forEach(t => { const seen = new Set(); t.pts.forEach(p => { if (!seen.has(p.name)) { seen.add(p.name); q.push({ t, k: p.k, name: p.name }); } }); });
    Object.assign(TAP, { set: id || 'all', q: shuffle(q), i: 0, ok: 0, done: false, ans: null, wrong: [] });
  }
  function viewTap(id) {
    if (TAP.set !== (id || 'all')) tapStart(id);
    const sets = `<div class="chiprow tapsets"><a class="fchip" href="#tap" aria-pressed="${!id}">Все снимки</a>${D.tap.filter(t => !t.id.includes('_')).map(t => `<a class="fchip" href="#tap/${t.id}" aria-pressed="${id === t.id}">${esc(t.id.startsWith('s') ? 'Препарат ' + t.id.slice(1) : 'ЭМ ' + t.id.slice(1))}</a>`).join('')}</div>`;
    const top = `<div class="crumbs"><a href="#specimens">Практикум</a></div><h1 class="r-title"><span class="r-n">Практикум</span>Тыкалка по номерам</h1>
      <p class="sub">Найдите на фото цифру, которой обозначена структура, и нажмите на неё. В режиме «Изучение» нажмите на любую цифру — покажется, что это.</p>
      ${sets}<div class="tapmodes"><button class="fchip" data-act="tapmode" data-v="0" aria-pressed="${!TAP.learn}">Тест</button><button class="fchip" data-act="tapmode" data-v="1" aria-pressed="${TAP.learn}">Изучение</button></div>`;
    if (TAP.learn) {
      const group = D.tap.filter(x => x.id === id || (id && x.id.startsWith(id + '_'))); const t = D.tap.find(x => x.id === TAP.learnId) && group.some(x => x.id === TAP.learnId) ? D.tap.find(x => x.id === TAP.learnId) : (group[0] || D.tap[0]);
      return `<article class="reader tap">${top}<div class="tapq">${group.length > 1 ? `<div class="chiprow">${group.map((g, i) => `<button class="fchip" data-act="tapphoto" data-v="${g.id}" aria-pressed="${g.id === t.id}">Фото ${i + 1}</button>`).join('')}</div>` : ''}<div class="tap-title"><a href="${t.link}">${esc(t.title)}</a></div>
        <div class="tapbox" data-set="${t.id}"><img src="${t.img}" alt="">${t.pts.map(p => `<i class="hot learn" style="left:${p.x * 100}%;top:${p.y * 100}%"></i>`).join('')}<div class="tapmark" hidden></div></div>
        <div class="tapinfo" id="tapinfo">Нажмите на цифру на фото.</div>${legList(Object.entries(Object.fromEntries(t.pts.map(p => [p.k, p.name]))).sort((a, b) => a[0].localeCompare(b[0], 'ru', { numeric: true })))}</div></article>`;
    }
    if (TAP.i >= TAP.q.length) {
      return `<article class="reader tap">${top}<div class="tapq"><div class="result-big">${TAP.ok} из ${TAP.q.length}</div>
        ${TAP.wrong.length ? `<p class="sub">Ошибки:</p><ul>${TAP.wrong.map(w => `<li>${esc(w.name)} — цифра <b>${esc(w.k)}</b> (${esc(w.t.title)})</li>`).join('')}</ul>` : '<p>Без ошибок!</p>'}
        <button class="btn primary" data-act="tapagain">Ещё раз</button></div></article>`;
    }
    const c = TAP.q[TAP.i];
    return `<article class="reader tap">${top}<div class="tapq"><div class="tap-prog">${TAP.i + 1} из ${TAP.q.length} · верно ${TAP.ok}</div>
      <div class="tap-ask">Найдите: <b>${esc(c.name)}</b></div><div class="tap-title">${esc(c.t.title)}</div>
      <div class="tapbox" data-set="${c.t.id}"><img src="${c.t.img}" alt=""><div class="tapmark" hidden></div></div>
      <div class="tapinfo" id="tapinfo">${TAP.ans ? TAP.ans : 'Нажмите на цифру на фото.'}</div>
      ${TAP.ans ? `<button class="btn primary" data-act="tapnext">Дальше →</button>` : `<button class="btn" data-act="tapskip">Не знаю — показать</button>`}</div></article>`;
  }
  function tapHit(box, ev) {
    const r = box.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
    const t = D.tap.find(s => s.id === box.dataset.set), ar = r.height / r.width;
    let best = null, bd = 1e9;
    t.pts.forEach(p => { const d = Math.hypot(p.x - x, (p.y - y) * ar); if (d < bd) { bd = d; best = p; } });
    return { t, x, y, p: bd < 0.07 ? best : null };
  }
  function tapShow(box, pts, cls) {
    box.querySelectorAll('.hot.mark').forEach(n => n.remove());
    pts.forEach(([p, c]) => { const i = document.createElement('i'); i.className = 'hot mark ' + c; i.style.left = p.x * 100 + '%'; i.style.top = p.y * 100 + '%'; box.appendChild(i); });
  }
  const prakRow = p => `<a class="qrow h" href="#pr/${p.n}"><span class="qn">${p.n}</span><span class="qt">${esc(p.title)}<span class="qb"><i class="b-th">Окраска: ${esc(p.stain)}</i>${p.legend.length ? `<i class="b-th">${p.legend.length} обозначений</i>` : ''}${(TESTS['pr-' + p.n] || []).length ? `<i class="b-t">Тест · ${TESTS['pr-' + p.n].length}</i>` : ''}${p.dem ? '<i class="b-no">демонстрационный</i>' : ''}</span></span></a>`;
  const specCard = (s, o = {}) => `<article class="card"><div class="row2"><div class="num h">${s.n}</div><div style="min-width:0;flex:1"><a class="big" href="#s/${s.id}">${esc(s.title)}</a>${s.prak && (prakOf(s.prak) || {}).var ? ' <span class="var-chip">вариатив · зачёт</span>' : ''}
      <div class="sub">Атлас, стр. ${esc(s.atlas)}${s.prak ? ' · <a class="okt" href="#s/${s.id}">описание с номерами →</a>' : ''}</div>${o.link ? `<div class="sub">Тема: ${unitLink(s.id)}</div>` : ''}</div>${knowBtn(s.id)}</div>${(s.photos || []).length ? `<div class="ref">${s.photos.map(f => `<img src="${f}" alt="${esc(s.title)}" loading="lazy">`).join('')}</div>` : ''}${slot('s' + s.n, (s.photos || []).length ? 'Своё фото' : 'Фото препарата')}</article>`;
  const emCard = (e, o = {}) => `<article class="card"><div class="row2"><div class="num h">${e.number}</div><div style="min-width:0;flex:1">
      <a class="big" href="#em/${e.number}">${esc(e.title)}</a>${sheetOf('e', e.number) ? `<div class="sub"><a class="okt" href="#em/${e.number}">разбор как в методичке →</a></div>` : ''}
      ${e.faculty ? `<div style="margin-top:4px"><span class="badge mute">${esc(e.faculty)}</span></div>` : ''}
      ${o.link ? `<div class="sub">Тема: ${unitLink(e.id)}</div>` : ''}</div>${knowBtn(e.id)}</div>
      ${!e.photo && sheetOf('e', e.number) ? `<div class="ref"><img src="${sheetImg(sheetOf('e', e.number))}" alt="${esc(e.title)}" loading="lazy"></div>` : ''}${e.photo ? `<div class="ref"><img src="${e.photo}" alt="${esc(e.title)}" loading="lazy"></div>${e.leg ? `<details class="src" open><summary>Обозначения</summary>${legList(e.leg)}</details>` : ''}${e.how ? `<details class="src"><summary>Как найти на снимке</summary><p class="how">${esc(e.how)}</p></details>` : ''}${e.legend ? `<details class="src"><summary>Оригинальная подпись</summary><img class="leg" src="${e.legend}" alt="Расшифровка" loading="lazy"></details>` : ''}` : ''}
      ${e.source ? `<details class="src"><summary>Источник</summary>${esc(e.source)}</details>` : ''}</article>`;
  const drawCard = (d, o = {}) => `<article class="card"><div class="row2"><div class="num a">${d.n}</div><div style="min-width:0;flex:1"><a class="big" href="#dr/${d.n}">${esc(d.title)}</a>${THEORY['draw:' + d.id] ? `<div class="sub"><a class="okt" href="#dr/${d.n}">разбор: как нарисовать и объяснить →</a></div>` : ''}
      ${o.link ? `<div class="sub">Тема: ${unitLink(d.id)}</div>` : ''}</div>${knowBtn(d.id)}</div>${(d.ref || []).length ? `<div class="dref">${d.ref.map(r => `<figure><img src="${r.src}" alt="${esc(r.cap)}" loading="lazy"><figcaption>${esc(r.cap)}</figcaption></figure>`).join('')}</div>` : ''}${(d.refExtra || []).length ? `<details class="src"><summary>Ещё схемы (${d.refExtra.length})</summary><div class="dref">${d.refExtra.map(r => `<figure><img src="${r.src}" alt="${esc(r.cap)}" loading="lazy"><figcaption>${esc(r.cap)}</figcaption></figure>`).join('')}</div></details>` : ''}${slot('d' + d.n, 'Обязательный рисунок')}</article>`;
  const pChips = (ids) => ids.map(id => `<button class="pchip" data-act="know" data-id="${id}" aria-pressed="${!!known[id]}">${esc(items[id].text)}</button>`).join('');
  function pGroups(ids, openAll) {
    const by = {}; ids.forEach(id => (by[items[id].sec.section] ??= []).push(id));
    return Object.entries(by).map(([name, arr]) => {
      const k = arr.filter(i => known[i]).length;
      return `<details class="pgroup" ${openAll || arr.length <= 40 ? 'open' : ''}><summary><span>${esc(name)}</span><small>${k} / ${arr.length}</small></summary><div class="chips">${pChips(arr)}</div></details>`;
    }).join('');
  }

  /* ---------- views ---------- */
  const doneCount = b => b.units.filter(u => done[u.id]).length;
  function tree(cur) {
    return `<nav class="tree" aria-label="Темы">${D.blocks.map(b => `<details class="tb" ${b === blockOf[cur] || !cur ? 'open' : ''}><summary>${esc(b.title)}<span class="cnt">${doneCount(b)}/${b.units.length}</span></summary>
      ${b.units.map(u => `<a class="ul ${done[u.id] ? 'done' : ''}" href="#u-${u.id}" ${u.id === cur ? 'aria-current="page"' : ''}><span class="dot">${done[u.id] ? '✓' : ''}</span><span>${esc(u.title)}</span></a>`).join('')}</details>`).join('')}</nav>`;
  }
  const progBox = (ids, label) => {
    const n = ids.length, k = ids.filter(id => known[id]).length, pct = n ? Math.round(k / n * 100) : 0;
    return `<div class="qprog"><div class="qprog-t"><span>${label || 'Изучено вопросов'}: <b>${k}</b> из ${n}</span><span class="qprog-left">${n - k ? `осталось ${n - k}` : 'всё изучено ✓'}</span></div><div class="progress"><i style="width:${pct}%"></i></div></div>`;
  };
  const shortQ = q => { const h = parts(q.text).head; return h.length > 90 ? h.slice(0, 88).replace(/\s+\S*$/, '') + '…' : h; };
  function viewTopics() {
    const all = [...D.anatomy.flatMap(s => s.items), ...D.histology].map(q => q.id);
    return `<div class="page-head"><div><h1>Параллельные темы</h1><p>Всё по одной теме в одном месте: слева анатомия, справа гистология. Под каждой темой — её экзаменационные вопросы. Отмечайте «знаю» на странице вопроса, и прогресс посчитается сам.</p></div>
      <div style="min-width:260px">${progBox(all, 'Всего изучено вопросов')}</div></div>
      ${D.blocks.map(b => { const ids = [...new Set(b.units.flatMap(u => [...u.anat, ...u.hist]))];
        return `<section class="home-block"><div class="hb-head"><h2>${esc(b.title)}</h2>${progBox(ids)}</div><div class="home-grid">${b.units.map(u => { const qs = [...u.anat, ...u.hist].map(id => items[id]).filter(Boolean), kk = qs.filter(q => known[q.id]).length;
          return `<a class="home-unit ${done[u.id] || (qs.length && kk === qs.length) ? 'done' : ''}" href="#u-${u.id}"><b>${done[u.id] ? '✓ ' : ''}${esc(u.title)}</b>
        ${qs.length ? `<ol class="hu-qs">${qs.map(q => `<li class="${q.kind}${known[q.id] ? ' ok' : ''}"><i>${q.kind === 'h' ? 'Г' : 'А'}${q.n}</i>${esc(shortQ(q))}</li>`).join('')}</ol><span class="hu-k">Изучено ${kk} из ${qs.length}</span>` : ''}
        <span>${[u.spec.length && `препаратов: ${u.spec.length}`, u.em.length && `ЭМ: ${u.em.length}`, u.draw.length && `рисунков: ${u.draw.length}`, u.prac.length && `структур: ${u.prac.length}`].filter(Boolean).join(' · ')}</span></a>`; }).join('')}</div></section>`; }).join('')}`;
  }
  function viewUnit(u) {
    const b = blockOf[u.id], i = units.indexOf(u), prev = units[i - 1], next = units[i + 1];
    const qs = u.anat.map(id => items[id]), hs = u.hist.map(id => items[id]);
    const none = t => `<div class="empty">${t}</div>`;
    return `<div class="topics in-unit">${tree(u.id)}<div>
      <a class="btn back" href="#topics">← Все темы</a>
      <header class="unit-head"><div><div class="crumb">${esc(b.title)}</div><h1>${esc(u.title)}</h1></div>
        <div class="unit-actions"><a class="btn" href="#print/u/${u.id}">⎙ Тема в PDF</a><button class="btn" data-act="done" data-id="${u.id}" aria-pressed="${!!done[u.id]}">${done[u.id] ? '✓ Тема изучена' : 'Отметить изученной'}</button>
        <button class="btn primary" data-act="unitquiz" data-id="${u.id}">Проверить себя по теме</button></div></header>
      <div class="cols">
        <section class="col a"><div class="col-title">Анатомия</div>
          <div class="sec-title">Экзаменационные вопросы <small>${qs.length}</small></div>
          ${qs.length ? `<div class="qlist">${qs.map(q => qRow(q)).join('')}</div>` : none('По этой теме вопросов анатомии нет.')}
          ${THEORY['unit:' + u.id] ? `<a class="extra-link" href="#x/${u.id}"><b>📖 Дополнительный материал по теме</b><span>${thSrc(THEORY['unit:' + u.id])}</span></a>` : ''}

          <div class="sec-title">Обязательные рисунки <small>${u.draw.length}</small></div>
          ${u.draw.length ? u.draw.map(id => drawCard(items[id])).join('') : none('Для этой темы обязательных рисунков нет.')}
          <div class="sec-title">Практический перечень <small>${u.prac.length}</small></div>
          ${u.prac.length ? pGroups(u.prac) : none('Для этой темы в практическом перечне ничего нет.')}
        </section>
        <section class="col h"><div class="col-title">Гистология</div>
          <div class="sec-title">Экзаменационные вопросы <small>${hs.length}</small></div>
          ${hs.length ? `<div class="qlist">${hs.map(q => qRow(q)).join('')}</div>` : none('Отдельного вопроса по гистологии в этой теме нет.')}

          <div class="sec-title">Гистологические препараты <small>${u.spec.length}</small></div>
          ${u.spec.length ? u.spec.map(id => specCard(items[id])).join('') : none('Препаратов по этой теме нет.')}
          <div class="sec-title">Электронограммы <small>${u.em.length}</small></div>
          ${u.em.length ? u.em.map(n => emCard(items['e' + n])).join('') : none('Электронограмм по этой теме нет.')}
        </section></div>
      <div class="q-actions" style="margin-top:24px;justify-content:space-between">
        ${prev ? `<a class="btn" href="#u-${prev.id}">← ${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a class="btn" href="#u-${next.id}">${esc(next.title)} →</a>` : ''}</div>
    </div></div>`;
  }
  const head = (t, p, quizBtn) => `<div class="page-head"><div><h1>${t}</h1><p>${p}</p></div>${quizBtn ? `<button class="btn ${quizBtn[1]}" data-act="tabquiz" data-id="${quizBtn[0]}">Пройти тест</button>` : ''}</div>`;
  const searchBox = ph => `<input class="search" type="search" id="q" placeholder="${ph}" value="${esc(ui.q)}" aria-label="Поиск">`;
  const match = (s) => !ui.q || s.toLowerCase().includes(ui.q.toLowerCase());

  function viewAnatomy() {
    const secs = D.anatomy;
    if (ui.sec < 0 || ui.sec >= secs.length) ui.sec = 0;
    const sec = secs[ui.sec];
    const list = ui.q ? secs.flatMap(s => s.items).filter(q => match(q.text)) : sec.items;
    const nth = sec.items.filter(q => THEORY[q.id]).length;
    const side = `<nav class="secnav" aria-label="Разделы анатомии">${secs.map((s, i) => `<button data-act="sec" data-v="${i}" aria-current="${i === ui.sec && !ui.q}"><span>${esc(s.title)}</span><small>${s.items.filter(q => known[q.id]).length}/${s.items.length}</small></button>`).join('')}</nav>`;
    const pick = `<label class="secpick"><span class="sr">Раздел</span><select id="secsel">${secs.map((s, i) => `<option value="${i}" ${i === ui.sec ? 'selected' : ''}>${esc(s.title)} (${s.items.length})</option>`).join('')}</select></label>`;
    return `<div class="listpage"><div class="listmain">
      <div class="lp-head"><div><div class="kicker a">Анатомия · экзаменационные вопросы</div><h1>${ui.q ? 'Поиск по всем вопросам' : esc(sec.title)}</h1>
        ${ui.q ? '' : `<p class="sub">${sec.items.length} ${plural(sec.items.length, 'вопрос', 'вопроса', 'вопросов')}${nth ? ` · теория есть к ${nth}` : ''}</p>${progBox(sec.items.map(q => q.id))}`}</div>
        <div class="lp-actions"><button class="btn primary" data-act="tabquiz" data-id="anatomy">Пройти тест</button>${ui.q ? '' : `<a class="btn" href="#print/a/${ui.sec}">Скачать PDF</a>`}</div></div>
      <div class="qlist" id="list">${list.map(q => qRow(q, { sec: !!ui.q })).join('') || '<div class="empty">Ничего не найдено.</div>'}</div>
    </div><aside class="side"><div class="searchwrap">${searchBox('Найти...')}</div>${pick}<div class="side-title">Разделы</div>${side}</aside></div>`;
  }
  function viewHistology() {
    const list = D.histology.filter(h => match(h.text));
    return `<div class="listpage"><div class="listmain">
      <div class="lp-head"><div><div class="kicker h">Гистология · экзаменационные вопросы</div><h1>Вопросы по гистологии</h1><p class="sub">${D.histology.length} тем</p>${progBox(D.histology.map(q => q.id))}</div>
        <div class="lp-actions"><button class="btn primary" data-act="tabquiz" data-id="histology">Пройти тест</button><a class="btn" href="#print/h">Скачать PDF</a></div></div>
      <div class="qlist" id="list">${list.map(h => qRow(h)).join('') || '<div class="empty">Ничего не найдено.</div>'}</div></div>
      <aside class="side"><div class="searchwrap">${searchBox('Найти...')}</div></aside></div>`;
  }
  const blockChips = () => `<button class="fchip" data-act="blk" data-v="all" aria-pressed="${ui.blk === 'all'}">Все системы</button>` +
    D.blocks.map(b => `<button class="fchip" data-act="blk" data-v="${b.id}" aria-pressed="${ui.blk === b.id}">${esc(b.short)}</button>`).join('');
  const inBlk = id => ui.blk === 'all' || unitOf[id]?.block.id === ui.blk;
  function viewSpecimens() {
    const list = D.specimens.filter(s => inBlk(s.id) && match(s.n + ' ' + s.title + ' ' + s.atlas));
    return prakNav('specimens') + head('Экзаменационные препараты', `${D.specimens.length} препаратов по списку кафедры: номер, название и номер препарата в атласе.`, ['specimens', 'h']) + tapBanner() +
      filters(blockChips(), searchBox('Название или номер')) + `<div class="grid" id="list">${list.map(s => specCard(s, { link: 1 })).join('') || '<div class="empty">Ничего не найдено.</div>'}</div>`;
  }
  function viewElectrons() {
    const list = D.electrons.filter(e => (!ui.exam || e.exam) && inBlk(e.id) && match(e.number + ' ' + e.title));
    return prakNav('electrons') + head('Электронограммы', `${D.electrons.length} экзаменационных электронограмм.`, ['electrons', 'h']) +
      tapBanner() + filters(`${blockChips()}`, searchBox('Название или номер')) + `<div class="grid" id="list">${list.map(e => emCard(e, { link: 1 })).join('') || '<div class="empty">Ничего не найдено.</div>'}</div>`;
  }
  function viewDrawings() {
    const list = D.drawings.filter(d => match(d.title + ' ' + d.section));
    const by = {}; list.forEach(d => (by[d.section] ??= []).push(d));
    return prakNav('drawings') + head('Обязательные рисунки', `${D.drawings.length} схем, которые нужно уметь нарисовать. Под каждой есть место для вашего рисунка.`, ['drawings', 'a']) +
      filters('', searchBox('Поиск по рисункам')) + `${Object.entries(by).map(([s, arr]) => `<h2 class="group-title">${esc(s)}</h2><div class="grid">${arr.map(d => drawCard(d, { link: 1 })).join('')}</div>`).join('') || '<div class="empty">Ничего не найдено.</div>'}`;
  }
  function viewPractical() {
    const all = D.practical.flatMap(p => p.items).filter(x => match(x.text) && !(ui.hideKnown && known[x.id]));
    const by = {}; all.forEach(x => (by[x.sec.section] ??= []).push(x.id));
    const total = D.practical.reduce((a, p) => a + p.items.length, 0), k = Object.keys(known).filter(i => items[i]?.kind === 'p').length;
    return prakNav('practical') + head('Практический перечень', `${total} структур, которые нужно уметь найти и показать. Нажмите на структуру, когда уверенно её показываете. Выучено: ${k}.`, ['practical', 'a']) +
      filters(`<button class="fchip" data-act="hidek" aria-pressed="${ui.hideKnown}">Скрыть выученные</button>`, searchBox('Поиск структуры')) + `
      <div class="col a" style="gap:12px">${Object.entries(by).map(([name, ids]) => { const kk = ids.filter(i => known[i]).length; return `<details class="pgroup" ${ui.q ? 'open' : ''}><summary><span>${esc(name)}</span><small>${kk} / ${ids.length}</small></summary><div class="chips">${pChips(ids)}</div></details>`; }).join('') || '<div class="empty">Ничего не найдено.</div>'}</div>`;
  }

  const setStickyTop = () => { const h = $('#top')?.getBoundingClientRect().height || 0; document.documentElement.style.setProperty('--sticky-top', Math.round(h) + 'px'); };
  window.addEventListener('resize', setStickyTop);

  /* ---------- router ---------- */
  function route() {
    const h = location.hash.slice(1) || 'topics';
    const app = $('#app');
    let html, tab = h;
    if (h.startsWith('q/')) {
      const q = items[h.slice(2)];
      if (q && (q.kind === 'q' || q.kind === 'h')) { html = viewQuestion(q); tab = q.kind === 'h' ? 'histology' : 'anatomy'; if (q.kind === 'q') ui.sec = D.anatomy.indexOf(q.sec); }
      else { html = viewTopics(); tab = 'topics'; }
    } else if (h === 'tap' || h.startsWith('tap/')) {
      html = viewTap(h.slice(4) || null); tab = 'specimens';
    } else if (h.startsWith('pr/')) {
      const p = prakOf(+h.slice(3)); const ex = p && D.specimens.find(s => s.prak === p.n);
      if (p) { html = viewPrak(p, ex); tab = 'specimens'; } else { html = viewSpecimens(); tab = 'specimens'; }
    } else if (h.startsWith('dr/')) {
      const d = D.drawings.find(x => x.n === +h.slice(3));
      if (d) html = viewDraw(d); else html = viewDrawings();
      tab = 'drawings';
    } else if (h.startsWith('em/')) {
      const e = items['e' + h.slice(3)];
      if (e && e.kind === 'e') html = viewEm(e); else html = viewElectrons();
      tab = 'electrons';
    } else if (h.startsWith('s/')) {
      const sp = items[h.slice(2)];
      if (sp && sp.kind === 's') { html = viewSpec(sp); tab = 'specimens'; } else { html = viewSpecimens(); tab = 'specimens'; }
    } else if (h.startsWith('x/')) {
      const u = units.find(x => x.id === h.slice(2));
      if (u && THEORY['unit:' + u.id]) { html = viewExtra(u); tab = 'topics'; } else { html = viewTopics(); tab = 'topics'; }
    } else if (h.startsWith('print/')) {
      const [, kind, arg] = h.split('/');
      if (kind === 'a' && D.anatomy[+arg]) { const s = D.anatomy[+arg]; html = printDoc('Анатомия · ' + s.title, s.items); tab = 'anatomy'; }
      else if (kind === 'h') { html = printDoc('Гистология · экзаменационные вопросы', D.histology); tab = 'histology'; }
      else if (kind === 'u' && units.find(x => x.id === arg)) { const u = units.find(x => x.id === arg); const ex = THEORY['unit:' + u.id]; html = printDoc('Тема: ' + u.title, [...u.anat, ...u.hist].map(i => items[i]), ex ? `<section class="pq"><h2>Дополнительно</h2><div class="th">${thHtml(ex)}</div></section>` : ''); tab = 'topics'; }
      else { html = viewTopics(); tab = 'topics'; }
    } else if (h.startsWith('u-')) {
      const u = units.find(x => 'u-' + x.id === h);
      if (u) { html = viewUnit(u); tab = 'topics'; } else { html = viewTopics(); tab = 'topics'; }
    } else if (h === 'topics') html = viewTopics();
    else if (h === 'anatomy') html = viewAnatomy();
    else if (h === 'histology') html = viewHistology();
    else if (h === 'specimens') html = viewSpecimens();
    else if (h === 'electrons') html = viewElectrons();
    else if (h === 'drawings') html = viewDrawings();
    else if (h === 'practical') html = viewPractical();
    else { html = viewTopics(); tab = 'topics'; }
    app.innerHTML = html;
    const tabKey = PRAK.some(x => x[0] === tab) ? 'specimens' : tab;
    $('#tabs').innerHTML = TABS.map(t => `<a class="tab ${t[2]}" href="#${t[0]}" ${t[0] === tabKey ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${t[3]}</svg><span>${t[1]}</span></a>`).join('');
    document.body.dataset.page = h.split('/')[0].replace(/^u-.*/, 'unit');
    buildToc();
    setStickyTop();
    const cur = $('.tab[aria-current]'); cur?.scrollIntoView({ block: 'nearest', inline: 'center' });
    if (!route.keep) window.scrollTo(0, 0);
    route.keep = false;
    const si = $('#q'); if (si && route.focusQ) { si.focus(); si.setSelectionRange(si.value.length, si.value.length); route.focusQ = false; }
  }
  function buildToc() {
    const toc = $('#toc'); if (!toc) return;
    let hs = $$('.r-theory .th h4, .r-theory .th h5:not(.part)').filter(h => !h.closest('details.more'));
    if (hs.length < 2) return;
    if (hs.length > 40 || hs.filter(h => h.tagName === 'H4').length >= 3) hs = hs.filter(h => h.tagName === 'H4');
    hs = hs.filter(h => { const t = h.textContent.trim(); return t.length > 3 && !/:$/.test(t); });
    const nice = t => { t = t.replace(/\s*\[.*?\]\s*$/, '').trim(); return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t; };
    $('ol', toc).innerHTML = hs.map((h, i) => { h.id = 'h' + i; return `<li class="${h.tagName === 'H5' ? 'sub' : ''}"><a href="#" data-act="toc" data-v="h${i}">${esc(nice(h.textContent))}</a></li>`; }).join('');
    toc.hidden = false;
    if (matchMedia('(max-width: 1000px)').matches) $('details', toc).open = false;
  }
  const rerender = () => { route.keep = true; const y = window.scrollY; route(); window.scrollTo(0, y); };

  /* ---------- quiz ---------- */
  const QS = { spec: null, mode: 'cards', count: 10, scope: 'all', run: null };
  const quizEl = () => $('#quiz');
  const wrongKey = id => 'syn2-wrong-' + id;
  const kindLabel = { q: 'Вопрос по анатомии', h: 'Вопрос по гистологии', s: 'Гистологический препарат', e: 'Электронограмма', d: 'Обязательный рисунок', p: 'Практический перечень' };
  function frontOf(it) {
    if (it.kind === 't') return { big: it.q, img: it.img, lab: 'Тест · ' + qName(it.qid), hint: 'Вспомните ответ' };
    if (it.kind === 'q' || it.kind === 'h') return { big: parts(it.text).head, lab: kindLabel[it.kind] + (it.kind === 'q' ? ' · ' + it.sec.title : ''), hint: 'Вспомните план ответа' };
    if (it.kind === 's') return imgOf(it) ? { big: 'Какой препарат на фото?', img: imgOf(it), name: it.title, lab: kindLabel.s, hint: 'Назовите препарат и вспомните, что на нём видно' } : { big: it.title, lab: kindLabel.s, hint: 'Вспомните номер страницы атласа и тему' };
    if (it.kind === 'e') return { big: `Электронограмма № ${it.number}`, img: imgOf(it), lab: kindLabel.e, hint: 'Что на ней изображено?' };
    if (it.kind === 'd') return { big: it.title, lab: kindLabel.d, hint: 'Нарисуйте по памяти и сверьтесь' };
    return { big: it.text, lab: kindLabel.p + ' · ' + it.sec.section, hint: 'Покажите на препарате или в атласе' };
  }
  function backOf(it) {
    const t = unitOf[it.id] ? `<div class="sub" style="margin-top:10px">Тема: ${esc(unitOf[it.id].title)}</div>` : '';
    if (it.kind === 't') return `<div class="q-big">${esc(it.o[0])}</div>${it.e ? `<div class="sub">${esc(it.e)}</div>` : ''}`;
    if (it.kind === 'q' || it.kind === 'h') { const p = parts(it.text); return `<div>${p.body || '<div class="sub">Только название темы.</div>'}</div>${t}${theoryBlock(it.id, true)}`; }
    if (it.kind === 's') return imgOf(it) ? `<div class="q-big">${esc(it.title)}</div><div class="sub">Атлас, стр. ${esc(it.atlas)}</div>${t}` : `<div class="q-big">Атлас, стр. ${esc(it.atlas)}</div>${t}`;
    if (it.kind === 'e') return `<div class="q-big">${esc(it.title)}</div>${it.exam ? '<span class="badge">экзаменационная</span>' : ''}${t}`;
    if (it.kind === 'd') return `<div class="sub">${esc(it.section)}</div>${qImg(imgOf(it), it.title)}${t}`;
    return `<div class="sub">${esc(it.sec.section)}</div>${t}`;
  }
  function mcqOf(it, pool) {
    if (it.kind === 't') return { q: it.q, lab: 'Тест · ' + qName(it.qid), img: it.img, e: it.e, opts: shuffle(it.o.map((t, j) => ({ t, ok: j === 0 }))) };
    const mk = (correct, wrongs, q, lab) => { const w = shuffle([...new Set(wrongs)].filter(x => x && x !== correct)).slice(0, 3); if (w.length < 2) return null; return { q, lab, opts: shuffle([{ t: correct, ok: true }, ...w.map(t => ({ t, ok: false }))]) }; };
    if (it.kind === 's' && imgOf(it)) { const same = D.specimens.filter(s => s !== it && unitOf[s.id]?.block === unitOf[it.id]?.block).map(s => s.title); const r = mk(it.title, [...shuffle(same).slice(0, 3), ...shuffle(D.specimens.map(s => s.title)).slice(0, 4)], 'Какой препарат на фото?', kindLabel.s); if (r) r.img = imgOf(it); return r; }
    if (it.kind === 's') return mk('Стр. ' + it.atlas, D.specimens.map(s => 'Стр. ' + s.atlas), `Препарат «${it.title}». На какой странице атласа?`, kindLabel.s);
    if (it.kind === 'e') { const r = mk(it.title, D.electrons.map(e => e.title), imgOf(it) ? 'Что показано на электронограмме?' : `Что показано на электронограмме № ${it.number}?`, kindLabel.e); if (r) r.img = imgOf(it); return r; }
    const u = unitOf[it.id]; if (!u) return null;
    const near = u.block.units.map(x => x.title), far = units.map(x => x.title);
    const f = frontOf(it);
    return mk(u.title, [...shuffle(near).slice(0, 3), ...shuffle(far).slice(0, 4)], `К какой теме относится: «${f.big}»?`, f.lab);
  }
  function quizSetup() {
    const s = QS.spec, wrong = LS.get(wrongKey(s.id), {}), nw = Object.keys(wrong).filter(i => items[i]).length;
    const unknown = s.items.filter(i => !known[i.id]).length;
    const seg = (name, arr) => `<div class="seg">${arr.map(([v, l, dis]) => `<button class="fchip" data-q="${name}" data-v="${v}" aria-pressed="${String(QS[name]) === String(v)}" ${dis ? 'disabled' : ''}>${l}</button>`).join('')}</div>`;
    const hasMcq = s.items.some(i => mcqOf(i));
    const nTests = s.items.reduce((a, i) => a + (i.kind === 't' ? 1 : (TESTS[i.id] || []).length), 0);
    quizEl().innerHTML = `<div class="q-wrap setup"><div class="q-top"><h2>Тест: ${esc(s.title)}</h2><button class="btn sm" data-q="close">Закрыть</button></div>
      <div class="q-card"><h3 style="margin-top:0">Что проверяем</h3>${seg('scope', [['all', `Всё (${s.items.length})`], ['unknown', `Не отмеченные «знаю» (${unknown})`], ['wrong', `Мои ошибки (${nw})`, !nw], ...(s.groups || []).map(g => [g.key, g.label])])}
      <h3>Формат</h3>${seg('mode', [...(nTests ? [['theory', `Тесты по теории (${nTests})`]] : []), ['cards', 'Карточки: вспомнить и сверить'], ['mcq', 'Выбор ответа', !hasMcq]])}
      <h3>Сколько вопросов</h3>${seg('count', [[10, '10'], [20, '20'], [50, '50'], [9999, 'Все']])}
      <div class="q-actions"><button class="btn primary" data-q="start">Начать</button></div></div></div>`;
  }
  function pool() {
    const s = QS.spec; let p = s.items;
    if (QS.scope === 'unknown') p = p.filter(i => !known[i.id]);
    else if (QS.scope !== 'all' && QS.scope !== 'wrong') p = p.filter(i => s.groupOf && s.groupOf(i) === QS.scope);
    if (QS.mode === 'theory') p = p.flatMap(i => i.kind === 't' ? [i] : testsOf(i.id));
    if (QS.scope === 'wrong') { const w = LS.get(wrongKey(s.id), {}); p = (QS.mode === 'theory' ? p : s.items).filter(i => w[i.id]); }
    return p;
  }
  function quizStart(list) {
    list = list || shuffle(pool()).slice(0, Number(QS.count));
    if (!list.length) { toast('В этом выборе нет вопросов'); return; }
    QS.run = { list, i: 0, ok: 0, bad: [], revealed: false, answered: false, cur: null };
    quizNext();
  }
  function quizNext() {
    const r = QS.run;
    if (r.i >= r.list.length) return quizResult();
    const it = r.list[r.i]; r.revealed = false; r.answered = false;
    r.cur = QS.mode !== 'cards' ? mcqOf(it) : null;
    const pct = Math.round(r.i / r.list.length * 100);
    const top = `<div class="q-top"><h2>${esc(QS.spec.title)} · ${r.i + 1} из ${r.list.length}</h2><button class="btn sm" data-q="close">Закрыть</button></div><div class="progress" style="margin-bottom:14px"><i style="width:${pct}%"></i></div>`;
    if (r.cur) {
      quizEl().innerHTML = `<div class="q-wrap">${top}<div class="q-card"><div class="q-lab">${esc(r.cur.lab)}</div><div class="q-big">${esc(r.cur.q)}</div>${qImg(r.cur.img, '')}
        <div class="opts">${r.cur.opts.map((o, k) => `<button class="opt" data-q="opt" data-v="${k}"><span class="sub">${k + 1}.</span> ${esc(o.t)}</button>`).join('')}</div><div id="fb"></div></div></div>`;
    } else {
      const f = frontOf(it);
      quizEl().innerHTML = `<div class="q-wrap">${top}<div class="q-card"><div class="q-lab">${esc(f.lab)}</div><div class="q-big">${esc(f.big)}</div>${qImg(f.img, '')}<div class="sub">${esc(f.hint)}</div>
        <div id="back" hidden class="q-back">${backOf(it)}</div>
        <div class="q-actions" id="acts"><button class="btn primary" data-q="reveal">Показать ответ</button></div></div></div>`;
    }
    quizEl().scrollTop = 0;
  }
  function record(it, ok) {
    const r = QS.run, w = LS.get(wrongKey(QS.spec.id), {});
    if (ok) { r.ok++; delete w[it.id]; } else { r.bad.push(it); w[it.id] = 1; }
    LS.set(wrongKey(QS.spec.id), w);
    if (ok && QS.mode === 'cards') { known[it.id] = true; LS.set('syn2-known', known); }
  }
  function quizResult() {
    const r = QS.run, n = r.list.length, pct = Math.round(r.ok / n * 100);
    quizEl().innerHTML = `<div class="q-wrap"><div class="q-top"><h2>Результат · ${esc(QS.spec.title)}</h2><button class="btn sm" data-q="close">Закрыть</button></div>
      <div class="q-card"><div class="result-big">${r.ok} из ${n}</div><p class="sub">${pct}% верно${QS.mode === 'cards' ? '. Отмеченные «знаю» сохранены.' : '.'}</p>
      ${r.bad.length ? `<h3 style="margin-top:16px">Над чем поработать</h3><ol class="wrong-list">${r.bad.map(i => `<li>${esc(frontOf(i).name || frontOf(i).big)}${unitOf[i.id] ? ` <span class="sub">— ${esc(unitOf[i.id].title)}</span>` : ''}</li>`).join('')}</ol>` : '<p><b>Ошибок нет.</b></p>'}
      <div class="q-actions">${r.bad.length ? '<button class="btn primary" data-q="retry">Повторить ошибки</button>' : ''}<button class="btn" data-q="again">Ещё раз</button><button class="btn" data-q="setup">Настройки</button><button class="btn" data-q="close">Закрыть</button></div></div></div>`;
  }
  function openQuiz(spec) {
    QS.spec = spec; QS.mode = spec.items.some(i => TESTS[i.id]) ? 'theory' : 'cards'; QS.scope = 'all'; QS.count = Math.min(10, 9999);
    quizEl().hidden = false; document.body.style.overflow = 'hidden'; quizSetup();
  }
  const closeQuiz = () => { quizEl().hidden = true; document.body.style.overflow = ''; rerender(); };
  function tabSpec(id) {
    const mk = (title, arr, groups, groupOf) => ({ id, title, items: arr, groups, groupOf });
    if (id === 'anatomy') return mk('Вопросы по анатомии', D.anatomy.flatMap(s => s.items), D.anatomy.map(s => ({ key: 's' + s.id, label: s.title })), i => 's' + i.sec.id);
    if (id === 'histology') return mk('Вопросы по гистологии', D.histology);
    if (id === 'specimens') return mk('Гистологические препараты', D.specimens, [{ key: 'photo', label: 'Только с фото' }, ...D.blocks.map(b => ({ key: b.id, label: b.short }))], i => QS.scope === 'photo' ? (imgOf(i) ? 'photo' : null) : unitOf[i.id]?.block.id);
    if (id === 'electrons') return mk('Электронограммы', D.electrons, [{ key: 'exam', label: 'Только экзаменационные' }, ...D.blocks.map(b => ({ key: b.id, label: b.short }))], i => null);
    if (id === 'drawings') return mk('Обязательные рисунки', D.drawings, [...new Set(D.drawings.map(d => d.section))].map(s => ({ key: s, label: s })), i => i.section);
    return mk('Практический перечень', D.practical.flatMap(p => p.items), D.practical.map(p => ({ key: p.id, label: p.section })), i => i.sec.id);
  }

  /* ---------- events ---------- */
  document.addEventListener('click', e => {
    const im = e.target.closest('.th img, .slot img, .q-img img, .ref img, .dref img, img.leg, .sheet img, .extra-imgs img');
    if (im) { const lb = $('#lb'); lb.innerHTML = `<img src="${im.src}" alt="">`; lb.hidden = false; return; }
    if (e.target.closest('#lb')) { $('#lb').hidden = true; return; }
    const q = e.target.closest('[data-q]');
    if (q) {
      const a = q.dataset.q, v = q.dataset.v;
      if (a === 'close') return closeQuiz();
      if (a === 'scope' || a === 'mode' || a === 'count') { QS[a] = a === 'count' ? Number(v) : v; return quizSetup(); }
      if (a === 'start') return quizStart();
      if (a === 'again') return quizStart();
      if (a === 'setup') return quizSetup();
      if (a === 'retry') return quizStart(shuffle(QS.run.bad));
      if (a === 'reveal') { $('#back').hidden = false; $('#acts').innerHTML = '<button class="btn" data-q="no">Не знаю</button><button class="btn primary" data-q="yes">Знаю</button>'; return; }
      if (a === 'yes' || a === 'no') { record(QS.run.list[QS.run.i], a === 'yes'); QS.run.i++; return quizNext(); }
      if (a === 'opt') {
        const r = QS.run; if (r.answered) return; r.answered = true;
        const k = Number(v), ok = r.cur.opts[k].ok;
        $$('.opt').forEach((b, i) => { b.disabled = true; if (r.cur.opts[i].ok) b.classList.add('ok'); else if (i === k) b.classList.add('bad'); });
        record(r.list[r.i], ok);
        $('#fb').innerHTML = `${r.cur.e ? `<div class="q-expl">${ok ? '✓ Верно. ' : '✗ Неверно. '}${esc(r.cur.e)}</div>` : `<div class="q-expl">${ok ? '✓ Верно.' : '✗ Неверно. Правильный ответ выделен зелёным.'}</div>`}<div class="q-actions"><button class="btn primary" data-q="nextq">${r.i + 1 >= r.list.length ? 'Показать результат' : 'Дальше'}</button></div>`;
        return;
      }
      if (a === 'nextq') { QS.run.i++; return quizNext(); }
    }
    const tb = e.target.closest('.tapbox');
    if (tb) {
      const h = tapHit(tb, e), info = $('#tapinfo');
      if (TAP.learn) { if (h.p) { tapShow(tb, h.t.pts.filter(q => q.k === h.p.k).map(q => [q, 'ok'])); info.innerHTML = `<b>${esc(h.p.k)}</b> — ${esc(h.p.name)}`; } else info.textContent = 'Нажмите точнее на цифру.'; return; }
      if (TAP.ans) return;
      const c = TAP.q[TAP.i]; const right = h.t.pts.filter(q => q.k === c.k || q.name === c.name);
      if (!h.p) { info.textContent = 'Нажмите точнее на цифру.'; return; }
      if (h.p.k === c.k || h.p.name === c.name) { TAP.ok++; TAP.ans = `✓ Верно: <b>${esc(c.k)}</b> — ${esc(c.name)}`; tapShow(tb, right.map(q => [q, 'ok'])); }
      else { TAP.wrong.push(c); TAP.ans = `✗ Это <b>${esc(h.p.k)}</b> — ${esc(h.p.name)}. Правильно: <b>${esc(c.k)}</b>`; tapShow(tb, [...right.map(q => [q, 'ok']), [h.p, 'bad']]); }
      info.innerHTML = TAP.ans; const sk = $('[data-act="tapskip"]'); if (sk) { sk.outerHTML = `<button class="btn primary" data-act="tapnext">Дальше →</button>`; }
      return;
    }
    const t = e.target.closest('[data-act]');
    if (t && t.dataset.act === 'tapnext') { TAP.i++; TAP.ans = null; return route(); }
    if (t && t.dataset.act === 'tapskip') { const c = TAP.q[TAP.i]; TAP.wrong.push(c); TAP.ans = `Правильно: <b>${esc(c.k)}</b> — ${esc(c.name)}`; route(); const tb2 = $('.tapbox'); tapShow(tb2, c.t.pts.filter(q => q.k === c.k).map(q => [q, 'ok'])); return; }
    if (t && t.dataset.act === 'tapphoto') { TAP.learnId = t.dataset.v; return route(); }
    if (t && t.dataset.act === 'tapagain') { TAP.set = null; return route(); }
    if (t && t.dataset.act === 'tapmode') { TAP.learn = t.dataset.v === '1'; return route(); }
    if (!t) {
      // tap anywhere on a question card (not on links, buttons, fields or the theory text) opens/closes its theory
      const card = e.target.closest('.card.q');
      if (card && !e.target.closest('a, button, input, textarea, label, summary, .th') && !getSelection().toString()) {
        const d = $('details.theory', card); if (d) d.open = !d.open;
      }
      return;
    }
    const act = t.dataset.act, id = t.dataset.id;
    if (act === 'thclose') { t.closest('details.theory').open = false; return; }
    if (act === 'print') { e.preventDefault(); $$('img[loading="lazy"]').forEach(i => i.loading = 'eager'); setTimeout(() => window.print(), 300); return; }
    if (act === 'toc') { e.preventDefault(); const el = document.getElementById(t.dataset.v); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); if (matchMedia('(max-width: 1000px)').matches) t.closest('details').open = false; } return; }
    if (act === 'gosec') { ui.sec = Number(t.dataset.v); return; }
    if (act === 'qtest') {
      QS.spec = { id: 'test-' + id, title: 'Тест · ' + qName(id), items: testsOf(id), groups: [], groupOf: null };
      QS.mode = 'theory'; QS.scope = 'all'; QS.count = 9999;
      quizEl().hidden = false; document.body.style.overflow = 'hidden'; return quizStart();
    }
    if (act === 'thall') { ui.thAll = !ui.thAll; return rerender(); }
    if (act === 'know' && t.classList.contains('know-btn')) { known[id] = !known[id]; if (!known[id]) delete known[id]; LS.set('syn2-known', known); t.setAttribute('aria-pressed', !!known[id]); t.textContent = known[id] ? '✓ Знаю' : 'Отметить «знаю»'; return; }
    if (act === 'know') { known[id] = !known[id]; if (!known[id]) delete known[id]; LS.set('syn2-known', known); t.setAttribute('aria-pressed', !!known[id]); const g = t.closest('.pgroup'); if (g) { const ch = $$('.pchip', g); $('small', g).textContent = `${ch.filter(c => known[c.dataset.id]).length} / ${ch.length}`; } return; }
    if (act === 'done') { done[id] = !done[id]; if (!done[id]) delete done[id]; LS.set('syn2-done', done); return rerender(); }
    if (act === 'sec') { ui.sec = Number(t.dataset.v); ui.q = ''; ui.thAll = false; route(); return; }
    if (act === 'blk') { ui.blk = t.dataset.v; return rerender(); }
    if (act === 'exam') { ui.exam = !ui.exam; return rerender(); }
    if (act === 'hidek') { ui.hideKnown = !ui.hideKnown; return rerender(); }
    if (act === 'tabquiz') { const s = tabSpec(id); if (id === 'electrons') s.groupOf = i => (QS.scope === 'exam' ? (i.exam ? 'exam' : null) : unitOf[i.id]?.block.id); return openQuiz(s); }
    if (act === 'unitquiz') {
      const u = units.find(x => x.id === id);
      const arr = [...u.anat, ...u.hist, ...u.draw, ...u.spec, ...u.em.map(n => 'e' + n), ...u.prac].map(i => items[i]);
      return openQuiz({ id: 'unit-' + id, title: u.title, items: arr, groups: [], groupOf: null });
    }
    if (act === 'delimg') { const s = t.closest('.slot'); LS.del('syn2-img-' + s.dataset.slot); return replaceSlot(s); }
  });
  function replaceSlot(s) {
    const tmp = document.createElement('div');
    tmp.innerHTML = slot(s.dataset.slot, s.dataset.label, { notes: s.dataset.notes === '1' });
    s.replaceWith(tmp.firstElementChild);
  }
  document.addEventListener('change', e => {
    if (e.target.id === 'secsel') { ui.sec = Number(e.target.value); ui.q = ''; route(); return; }
    const f = e.target.closest('input[data-act="img"]'); if (!f || !f.files[0]) return;
    const s = f.closest('.slot'), reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1100 / img.width, 1100 / img.height), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        if (LS.set('syn2-img-' + s.dataset.slot, c.toDataURL('image/jpeg', .8)) && localStorage.getItem('syn2-img-' + s.dataset.slot)) toast('Картинка добавлена'); else toast('Картинка сохранена только до закрытия страницы: в браузере нет места');
        replaceSlot(s);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(f.files[0]);
  });
  let noteT;
  document.addEventListener('input', e => {
    const n = e.target.closest('textarea[data-note]');
    if (n) { clearTimeout(noteT); noteT = setTimeout(() => LS.set('syn2-note-' + n.dataset.note, n.value), 400); return; }
    if (e.target.id === 'q') { ui.q = e.target.value; clearTimeout(route.st); route.st = setTimeout(() => { route.focusQ = true; rerender(); }, 200); }
  });
  document.addEventListener('keydown', e => {
    if (quizEl().hidden) {
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowLeft') $('a[rel="prev"]')?.click(); else if (e.key === 'ArrowRight') $('a[rel="next"]')?.click();
      return;
    }
    if (e.key === 'Escape') return closeQuiz();
    const r = QS.run; if (!r || r.i >= r.list.length) return;
    if (r.cur) { const k = Number(e.key); if (k >= 1 && k <= r.cur.opts.length && !r.answered) $$('.opt')[k - 1]?.click(); else if ((e.key === 'Enter' || e.key === ' ') && r.answered) { e.preventDefault(); $('[data-q="nextq"]')?.click(); } }
    else if (e.key === ' ' || e.key === 'Enter') { const b = $('[data-q="reveal"]'); if (b) { e.preventDefault(); b.click(); } }
    else if (e.key === '1') $('[data-q="no"]')?.click(); else if (e.key === '2') $('[data-q="yes"]')?.click();
  });
  // after collapsing a long theory, bring its question back into view
  document.addEventListener('toggle', e => {
    const d = e.target; if (!d.matches || !d.matches('details.theory') || d.open) return;
    const c = d.closest('.card, .q-card') || d; if (c.getBoundingClientRect().top < 0) c.scrollIntoView({ block: 'start' });
  }, true);
  window.addEventListener('hashchange', () => { quizEl().hidden = true; document.body.style.overflow = ''; route(); });

  Promise.all([fetch('data.json?v=1797591082').then(r => r.json()), fetch('theory.json?v=1797591082').then(r => r.json()).catch(() => ({})), fetch('tests.json?v=1797591082').then(r => r.json()).catch(() => ({}))]).then(([d, t, ts]) => { D = d; THEORY = t; TESTS = ts; index(); route(); })
    .catch(() => { $('#app').innerHTML = '<div class="card">Не удалось загрузить данные. Обновите страницу.</div>'; });
})();
