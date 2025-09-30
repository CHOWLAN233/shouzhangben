(function () {
  const STORAGE_KEY = 'shouzhangben:data:v1';
  const THEME_KEY = 'shouzhangben:theme';
  const IMM_KEY = 'shouzhangben:immersive';

  /**
   * 数据结构：
   * {
   *   items: Array<{
   *     id: string,
   *     type: 'journal' | 'memo',
   *     title: string,
   *     content: string,
   *     date?: string, // YYYY-MM-DD，仅日志
   *     done?: boolean, // 仅备忘
   *     pinned?: boolean, // 仅备忘
   *     createdAt: number,
   *     updatedAt: number
   *   }>
   * }
   */

  const state = {
    items: [],
    pages: [], // 画布页：[{id, items:[CanvasItem], createdAt, updatedAt}]
    currentSpreadIndex: 0 // 双页展开的起始索引（0表示第1-2页）
  };

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (Array.isArray(data.items)) {
        state.items = data.items;
      }
      if (Array.isArray(data.pages)) {
        state.pages = data.pages;
      }
    } catch (e) {
      console.error('读取本地数据失败', e);
    }
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ items: state.items, pages: state.pages }));
  }

  function uid() {
    return 'id_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function byNewest(a, b) { return b.createdAt - a.createdAt; }
  function byOldest(a, b) { return a.createdAt - b.createdAt; }
  function byTitle(a, b) { return a.title.localeCompare(b.title, 'zh-CN'); }

  // DOM refs
  const $ = (sel) => document.querySelector(sel);
  const listEl = $('#list');
  const tmpl = $('#item-template');
  const nbLeft = document.getElementById('nb-left');
  const nbRight = document.getElementById('nb-right');
  const nbIndicator = document.getElementById('nb-page-indicator');
  const nbToolbar = document.getElementById('nb-item-toolbar');
  const stickerDialog = document.getElementById('sticker-dialog');
  const stickerGrid = document.getElementById('sticker-grid');

  // Tabs
  const tabButtons = document.querySelectorAll('.tab');
  tabButtons.forEach(btn => btn.addEventListener('click', () => {
    tabButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.tab-content').forEach(p => p.classList.remove('active'));
    document.getElementById(btn.dataset.tab + '-form').classList.add('active');
  }));

  // 画布页模型
  function ensurePages() {
    if (state.pages.length === 0) {
      const now = Date.now();
      state.pages.push({ id: uid(), items: [], createdAt: now, updatedAt: now });
      state.pages.push({ id: uid(), items: [], createdAt: now, updatedAt: now });
      save();
    }
  }

  function getSpreadPages() {
    const a = state.pages[state.currentSpreadIndex] || null;
    const b = state.pages[state.currentSpreadIndex + 1] || null;
    return [a, b];
  }

  function updateIndicator() {
    const total = state.pages.length || 1;
    const leftPageNo = state.currentSpreadIndex + 1;
    const rightPageNo = Math.min(state.currentSpreadIndex + 2, total);
    nbIndicator.textContent = `第 ${leftPageNo} / ${total} 页${rightPageNo>leftPageNo?`（右：第 ${rightPageNo} 页）`:''}`;
    syncSidebarControls();
  }

  function addPage() {
    const now = Date.now();
    state.pages.push({ id: uid(), items: [], createdAt: now, updatedAt: now });
    save();
    renderNotebook();
  }

  function gotoPrev() {
    state.currentSpreadIndex = Math.max(0, state.currentSpreadIndex - 2);
    renderNotebook();
  }
  function gotoNext() {
    state.currentSpreadIndex = Math.min(Math.max(0, state.pages.length - 2), state.currentSpreadIndex + 2);
    renderNotebook();
  }

  function createCanvasItem(kind, extra) {
    const now = Date.now();
    return Object.assign({
      id: uid(),
      kind, // 'text' | 'sticker' | 'image'
      x: 40, y: 40, width: 160, height: 80,
      rotation: 0,
      text: kind==='text' ? '新文字' : '',
      color: '#333333',
      fontSize: 16,
      emoji: kind==='sticker' ? '✨' : '',
      src: kind==='image' ? '' : '',
      tape: null, // 胶带样式 {color, angle}
      createdAt: now, updatedAt: now
    }, extra||{});
  }

  function addItemTo(page, item) {
    page.items.push(item);
    page.updatedAt = Date.now();
    save();
    renderNotebook();
  }

  function renderPage(container, page) {
    // 保留画布，仅移除元素
    container.dataset.pageId = page ? page.id : '';
    container.querySelectorAll('.nb-item').forEach(n => n.remove());
    if (!page) return;
    // 背景
    applyPageBackground(container, page);

    for (const it of page.items) {
      const el = document.createElement('div');
      el.className = `nb-item ${it.kind}`;
      el.style.left = it.x + 'px';
      el.style.top = it.y + 'px';
      el.style.width = it.width + 'px';
      if (it.kind !== 'image') el.style.height = it.height + 'px';
      el.style.transform = `rotate(${it.rotation}deg)`;
      el.dataset.id = it.id;
      if (it.kind === 'text') {
        el.contentEditable = 'true';
        el.style.color = it.color;
        el.style.fontSize = it.fontSize + 'px';
        el.textContent = it.text || '新文字';
        el.addEventListener('input', () => {
          it.text = el.textContent || '';
          it.updatedAt = Date.now();
          save();
        });
      } else if (it.kind === 'sticker') {
        el.textContent = it.emoji || '✨';
      } else if (it.kind === 'image') {
        const img = document.createElement('img');
        img.src = it.src;
        img.alt = 'image';
        img.style.width = '100%';
        img.style.height = 'auto';
        el.appendChild(img);
      }

      // 胶带效果
      if (it.tape) {
        el.style.boxShadow = `0 10px 14px rgba(0,0,0,0.12)`;
        const tape = document.createElement('div');
        tape.style.position = 'absolute';
        tape.style.left = '50%';
        tape.style.top = '-10px';
        tape.style.width = '80px';
        tape.style.height = '20px';
        tape.style.background = it.tape.color || 'rgba(255,255,200,0.8)';
        tape.style.transform = `translate(-50%, 0) rotate(${it.tape.angle||-8}deg)`;
        tape.style.boxShadow = '0 2px 6px rgba(0,0,0,0.2)';
        tape.style.borderRadius = '2px';
        tape.style.pointerEvents = 'none';
        el.appendChild(tape);
      }

      // 选择与拖拽
      makeDraggable(el, it, page);
      el.addEventListener('pointerdown', (ev) => selectItem(el, it));

      container.appendChild(el);
    }
  }

  let selected = { el: null, item: null, page: null };
  function selectItem(el, item) {
    document.querySelectorAll('.nb-item.selected').forEach(n => n.classList.remove('selected'));
    el.classList.add('selected');
    selected = { el, item, page: getSpreadPages().find(p => p && p.items.some(x => x.id === item.id)) || null };
    updateToolbar();
  }

  function updateToolbar() {
    if (!selected.item) { nbToolbar.hidden = true; return; }
    nbToolbar.hidden = false;
    nbToolbar.classList.toggle('text-selected', selected.item.kind === 'text');
    // 同步数值
    nbToolbar.querySelector('[data-action="scale"]').value = String(Math.max(selected.item.width, selected.item.height));
    nbToolbar.querySelector('[data-action="rotate"]').value = String(selected.item.rotation);
    const color = nbToolbar.querySelector('[data-action="color"]');
    const fontSize = nbToolbar.querySelector('[data-action="fontSize"]');
    if (selected.item.kind === 'text') {
      color.value = selected.item.color || '#333333';
      fontSize.value = String(selected.item.fontSize || 16);
    }
    placeToolbarAroundSelected();
  }

  function placeToolbarAroundSelected() {
    if (!selected.el) return;
    const rect = selected.el.getBoundingClientRect();
    const tb = nbToolbar;
    const margin = 8;
    let top = rect.top - tb.offsetHeight - margin;
    let left = rect.left + (rect.width - tb.offsetWidth) / 2;
    // 若顶部空间不足则放到底部
    if (top < 8) top = rect.bottom + margin;
    // 调整左右越界
    left = Math.max(8, Math.min(left, window.innerWidth - tb.offsetWidth - 8));
    tb.style.top = `${Math.round(top)}px`;
    tb.style.left = `${Math.round(left)}px`;
  }

  nbToolbar.addEventListener('input', (e) => {
    if (!selected.item) return;
    const t = e.target;
    const act = t.getAttribute('data-action');
    if (act === 'scale') {
      const s = Number(t.value);
      if (selected.item.kind === 'image' || selected.item.kind === 'sticker') {
        selected.item.width = s; // 保持正方
        selected.item.height = s;
      } else {
        selected.item.width = s;
        selected.item.height = Math.max(32, Math.round(s * 0.6));
      }
    } else if (act === 'rotate') {
      selected.item.rotation = Number(t.value);
    } else if (act === 'color') {
      selected.item.color = t.value;
    } else if (act === 'fontSize') {
      selected.item.fontSize = Number(t.value);
    }
    selected.item.updatedAt = Date.now();
    save();
    renderNotebook();
    // 恢复选中状态
    if (selected.item) {
      const ref = document.querySelector(`.nb-item[data-id="${selected.item.id}"]`);
      if (ref) ref.classList.add('selected');
    }
  });

  nbToolbar.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const act = btn.getAttribute('data-action');
    if (act === 'delete' && selected.page && selected.item) {
      const idx = selected.page.items.findIndex(x => x.id === selected.item.id);
      if (idx >= 0) {
        selected.page.items.splice(idx, 1);
        selected.page.updatedAt = Date.now();
        selected = { el: null, item: null, page: null };
        save();
        renderNotebook();
      }
    }
  });

  function makeDraggable(el, item, page) {
    let sx=0, sy=0, ox=0, oy=0; let dragging = false;
    el.addEventListener('pointerdown', (ev) => {
      dragging = true; el.setPointerCapture(ev.pointerId);
      sx = ev.clientX; sy = ev.clientY; ox = item.x; oy = item.y;
    });
    el.addEventListener('pointermove', (ev) => {
      if (!dragging) return;
      const dx = ev.clientX - sx; const dy = ev.clientY - sy;
      item.x = Math.max(0, Math.min((el.parentElement.clientWidth - item.width), ox + dx));
      item.y = Math.max(0, Math.min((el.parentElement.clientHeight - (item.kind==='image'?el.clientHeight:item.height)), oy + dy));
      el.style.left = item.x + 'px';
      el.style.top = item.y + 'px';
      if (selected.el === el) placeToolbarAroundSelected();
    });
    el.addEventListener('pointerup', () => {
      if (!dragging) return; dragging = false;
      item.updatedAt = Date.now(); save();
      if (selected.el === el) placeToolbarAroundSelected();
    });
  }

  function renderNotebook() {
    ensurePages();
    const [left, right] = getSpreadPages();
    renderPage(nbLeft, left);
    renderPage(nbRight, right || { id: 'empty', items: [] });
    updateIndicator();
    updateToolbar();
    layoutDrawingCanvas(nbLeft);
    layoutDrawingCanvas(nbRight);
    redrawCanvas(nbLeft);
    redrawCanvas(nbRight);
  }

  // 窗口尺寸变化时自适应画布
  window.addEventListener('resize', () => {
    layoutDrawingCanvas(nbLeft);
    layoutDrawingCanvas(nbRight);
    redrawCanvas(nbLeft);
    redrawCanvas(nbRight);
    if (selected.item) placeToolbarAroundSelected();
  });

  // 滚动时跟随
  document.addEventListener('scroll', () => { if (selected.item) placeToolbarAroundSelected(); }, true);

  // 工具栏按钮
  document.getElementById('nb-add-page').addEventListener('click', addPage);
  document.getElementById('nb-prev').addEventListener('click', gotoPrev);
  document.getElementById('nb-next').addEventListener('click', gotoNext);
  document.getElementById('nb-add-text').addEventListener('click', () => {
    const [left] = getSpreadPages(); if (!left) return;
    addItemTo(left, createCanvasItem('text'));
    setSidebarActive(document.getElementById('nb-add-text'));
  });
  document.getElementById('nb-add-sticker').addEventListener('click', () => {
    const [left] = getSpreadPages(); if (!left) return;
    const emoji = prompt('输入贴纸（表情或符号）', '✨');
    addItemTo(left, createCanvasItem('sticker', { emoji: emoji || '✨', width: 80, height: 80 }));
    setSidebarActive(document.getElementById('nb-add-sticker'));
  });
  document.getElementById('nb-add-image').addEventListener('click', () => {
    document.getElementById('nb-image-input').click();
    setSidebarActive(document.getElementById('nb-add-image'));
  });
  document.getElementById('nb-image-input').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    const [left] = getSpreadPages(); if (!left) return;
    const url = await fileToDataUrl(file);
    addItemTo(left, createCanvasItem('image', { src: url, width: 180, height: 180 }));
    e.target.value = '';
  });

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
  }

  // 贴纸库
  const STICKERS = '😀😃😄😁😆😅😂🙂🙃😉😊😍😘😗😎🤩🥳🤔🤗🤤🤠🤡👻🎃🐶🐱🐭🐹🐰🐻🐼🐨🐯🦊🐸🐵🦄🐮🐷🐤🐧🐦🐣🌸🌼🌻🌹🌷🍀🍁🍂🍃🍎🍓🍒🍑🍍🥝🍉🍰🍩🍪🍫🍬🍭🍔🍟🍕🌮🍜🍣🍙🍱☕️🍵🧃🥤🎈🎉🎀⭐️🌟✨💫🔥💡🎵🎶🎧🎮📚✏️📌📎📷🖼️🕰️📅'.split('');
  function buildStickerGrid() {
    stickerGrid.innerHTML = '';
    for (const s of STICKERS) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = s;
      b.addEventListener('click', () => { const [left] = getSpreadPages(); if (!left) return; addItemTo(left, createCanvasItem('sticker', { emoji: s, width: 80, height: 80 })); });
      stickerGrid.appendChild(b);
    }
  }
  document.getElementById('nb-open-stickers').addEventListener('click', () => { if (typeof stickerDialog.showModal === 'function') { buildStickerGrid(); stickerDialog.showModal(); } setSidebarActive(document.getElementById('nb-open-stickers')); });
  document.getElementById('sticker-close').addEventListener('click', () => stickerDialog.close());

  // 背景模板
  const bgSelect = document.getElementById('nb-bg-select');
  const bgImgBtn = document.getElementById('nb-bg-image-btn');
  const bgImgInput = document.getElementById('nb-bg-image');
  function applyPageBackground(container, page) {
    const type = page.bgType || 'lined';
    const img = page.bgImage || '';
    const patterns = {
      lined: `linear-gradient(transparent 31px, rgba(127,127,127,0.15) 31px, rgba(127,127,127,0.15) 32px, transparent 32px) 0 0/100% 32px, var(--bg)`,
      grid: `linear-gradient(var(--border) 1px, transparent 1px) 0 0/24px 24px, linear-gradient(90deg, var(--border) 1px, transparent 1px) 0 0/24px 24px, var(--bg)`,
      dots: `radial-gradient(circle at 8px 8px, rgba(127,127,127,0.35) 2px, transparent 3px) 0 0/24px 24px, var(--bg)`,
      blank: `var(--bg)`
    };
    if (type === 'image' && img) {
      container.style.background = `url(${img}) center/cover no-repeat, var(--bg)`;
    } else {
      container.style.background = patterns[type] || patterns.lined;
    }
  }
  bgSelect.addEventListener('change', () => {
    const [left] = getSpreadPages(); if (!left) return;
    left.bgType = bgSelect.value; left.updatedAt = Date.now(); save(); renderNotebook();
  });
  bgImgBtn.addEventListener('click', () => { bgImgInput.click(); setSidebarActive(bgImgBtn); });
  bgImgInput.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    const [left] = getSpreadPages(); if (!left) return;
    const url = await fileToDataUrl(file);
    left.bgType = 'image'; left.bgImage = url; left.updatedAt = Date.now(); save(); renderNotebook(); e.target.value='';
  });

  function syncSidebarControls() {
    const [left] = getSpreadPages(); if (!left) return;
    if (left.bgType) bgSelect.value = left.bgType; else bgSelect.value = 'lined';
  }

  // 胶带装饰
  document.getElementById('nb-add-tape').addEventListener('click', () => {
    if (!selected.item) { alert('请先选择一个元素'); return; }
    selected.item.tape = { color: 'rgba(255,255,200,0.85)', angle: -8 };
    selected.item.updatedAt = Date.now(); save(); renderNotebook();
    setSidebarActive(document.getElementById('nb-add-tape'));
  });

  // 月历模板
  document.getElementById('nb-add-calendar').addEventListener('click', () => {
    const [left] = getSpreadPages(); if (!left) return;
    const now = new Date();
    const year = Number(prompt('年份', String(now.getFullYear())) || now.getFullYear());
    const month = Number(prompt('月份(1-12)', String(now.getMonth()+1)) || now.getMonth()+1);
    const svg = generateMonthCalendarSvg(year, month);
    addItemTo(left, createCanvasItem('image', { src: 'data:image/svg+xml;utf8,' + encodeURIComponent(svg), width: 260, height: 260 }));
    setSidebarActive(document.getElementById('nb-add-calendar'));
  });
  function generateMonthCalendarSvg(year, month) {
    const first = new Date(year, month-1, 1);
    const startWeek = (first.getDay()+6)%7; // 周一开始
    const days = new Date(year, month, 0).getDate();
    const cell = 34, pad = 8; const cols = 7; const rows = 7; const w = cols*cell + pad*2; const h = rows*cell + pad*2;
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`;
    svg += `<rect x="0" y="0" width="${w}" height="${h}" rx="12" fill="white" stroke="#ddd"/>`;
    const week = ['一','二','三','四','五','六','日'];
    week.forEach((d,i)=>{ svg += `<text x="${pad + i*cell + cell/2}" y="${pad + 20}" font-size="14" text-anchor="middle" fill="#333">${d}</text>`; });
    let day=1; for (let r=1;r<rows;r++){ for (let c=0;c<cols;c++){ const index=(r-1)*cols+c; const x=pad+c*cell; const y=pad+r*cell; svg+=`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="white" stroke="#eee"/>`; if (r===1 && c<startWeek) continue; if (day<=days){ svg+=`<text x="${x+cell-6}" y="${y+18}" font-size="12" text-anchor="end" fill="#555">${day}</text>`; day++; } } }
    svg += `<text x="${w/2}" y="${h-8}" font-size="14" text-anchor="middle" fill="#777">${year} 年 ${month} 月</text>`;
    svg += `</svg>`; return svg;
  }

  // 画笔绘制
  const brushToggle = document.getElementById('nb-brush-toggle');
  const brushColor = document.getElementById('nb-brush-color');
  const brushSize = document.getElementById('nb-brush-size');
  const eraserToggle = document.getElementById('nb-eraser-toggle');
  const eraserSize = document.getElementById('nb-eraser-size');
  const brushClear = document.getElementById('nb-brush-clear');
  // 改为每个画布内部独立的绘制状态，避免模式冲突
  function layoutDrawingCanvas(pageEl) {
    const canvas = pageEl.querySelector('.nb-draw'); if (!canvas) return;
    const rect = pageEl.getBoundingClientRect();
    canvas.width = Math.floor(rect.width);
    canvas.height = Math.floor(rect.height);
  }
  function getPageByEl(pageEl) {
    const id = pageEl.dataset.pageId;
    return state.pages.find(p => p.id === id);
  }
  function redrawCanvas(pageEl) {
    const canvas = pageEl.querySelector('.nb-draw'); if (!canvas) return;
    const ctx = canvas.getContext('2d'); ctx.clearRect(0,0,canvas.width, canvas.height);
    const page = getPageByEl(pageEl); if (!page || !Array.isArray(page.strokes)) return;
    for (const s of page.strokes) {
      ctx.globalCompositeOperation = (s.mode === 'erase') ? 'destination-out' : 'source-over';
      ctx.strokeStyle = s.color || '#000'; ctx.lineWidth = s.size || 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i=0;i<s.points.length;i++) {
        const pt = s.points[i];
        if (i===0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function setupDrawing(pageEl) {
    const canvas = pageEl.querySelector('.nb-draw'); if (!canvas) return;
    const ctx = canvas.getContext('2d');
    function pt(ev){ const r = canvas.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }
    let isDrawing = false; let current = null;
    canvas.addEventListener('pointerdown', (ev) => {
      if (drawMode === 'off' || !pageEl.classList.contains('drawing')) return;
      const p = pt(ev);
      const size = (drawMode === 'eraser') ? Number(eraserSize.value) : Number(brushSize.value);
      current = { mode: drawMode === 'eraser' ? 'erase' : 'draw', color: brushColor.value, size, points: [p] };
      ctx.globalCompositeOperation = (drawMode === 'eraser') ? 'destination-out' : 'source-over';
      ctx.strokeStyle = current.color; ctx.lineWidth = current.size; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
      canvas.setPointerCapture(ev.pointerId);
      isDrawing = true;
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (!isDrawing || !current) return; const p = pt(ev); current.points.push(p); ctx.lineTo(p.x, p.y); ctx.stroke();
    });
    function endStroke(){ if (!isDrawing) return; isDrawing=false; const page=getPageByEl(pageEl); if (!page) return; page.strokes = page.strokes||[]; if (current && current.points.length>1){ page.strokes.push(current); page.updatedAt=Date.now(); save(); } current=null; ctx.globalCompositeOperation='source-over'; }
    canvas.addEventListener('pointerup', endStroke);
    canvas.addEventListener('pointercancel', endStroke);
    canvas.addEventListener('pointerleave', endStroke);
  }
  setupDrawing(nbLeft); setupDrawing(nbRight);
  // 统一模式：off | brush | eraser
  let drawMode = 'off';
  function setSidebarActive(targetBtn){
    document.querySelectorAll('.nb-sidebar button').forEach(b => b.classList.remove('active'));
    if (targetBtn) targetBtn.classList.add('active');
  }
  function applyDrawMode(mode){
    drawMode = mode;
    const drawingOn = mode !== 'off';
    [nbLeft, nbRight].forEach(p => p.classList.toggle('drawing', drawingOn));
    if (mode === 'brush') setSidebarActive(brushToggle);
    else if (mode === 'eraser') setSidebarActive(eraserToggle);
    else setSidebarActive(null);
  }
  brushToggle.addEventListener('click', () => {
    // 画笔：off -> brush；brush -> off；eraser -> brush
    applyDrawMode(drawMode === 'brush' ? 'off' : 'brush');
  });
  eraserToggle.addEventListener('click', () => {
    // 橡皮：off/brush -> eraser；eraser -> off
    applyDrawMode(drawMode === 'eraser' ? 'off' : 'eraser');
  });
  brushClear.addEventListener('click', () => {
    const [left] = getSpreadPages(); if (!left) return; if (!confirm('清除此页所有涂鸦？')) return; left.strokes = []; left.updatedAt=Date.now(); save(); renderNotebook();
  });

  // Theme
  const toggleThemeBtn = $('#toggle-theme');
  const toggleImmBtn = document.getElementById('toggle-immersive');
  const exitImmBtn = document.getElementById('exit-immersive');
  function applyTheme(theme) {
    if (theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
  }
  const savedTheme = localStorage.getItem(THEME_KEY) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(savedTheme);
  toggleThemeBtn.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    localStorage.setItem(THEME_KEY, next);
  });

  // 沉浸模式
  function applyImmersive(on) {
    document.body.classList.toggle('immersive', !!on);
    setTimeout(() => { // 触发布局更新
      window.dispatchEvent(new Event('resize'));
    }, 50);
    if (exitImmBtn) exitImmBtn.hidden = !on;
  }
  const savedImm = localStorage.getItem(IMM_KEY) === '1';
  applyImmersive(savedImm);
  if (toggleImmBtn) {
    toggleImmBtn.addEventListener('click', () => {
      const next = !document.body.classList.contains('immersive');
      applyImmersive(next);
      localStorage.setItem(IMM_KEY, next ? '1' : '0');
    });
  }
  if (exitImmBtn) {
    exitImmBtn.addEventListener('click', () => {
      applyImmersive(false);
      localStorage.setItem(IMM_KEY, '0');
    });
  }

  // Forms
  $('#journal-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const date = /** @type {HTMLInputElement} */(document.getElementById('journal-date')).value || new Date().toISOString().slice(0,10);
    const title = /** @type {HTMLInputElement} */(document.getElementById('journal-title')).value.trim();
    const content = /** @type {HTMLTextAreaElement} */(document.getElementById('journal-content')).value.trim();
    if (!title || !content) return;
    const now = Date.now();
    state.items.push({ id: uid(), type: 'journal', title, content, date, createdAt: now, updatedAt: now });
    save();
    (e.target).reset();
    render();
  });

  $('#memo-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = /** @type {HTMLInputElement} */(document.getElementById('memo-title')).value.trim();
    const content = /** @type {HTMLTextAreaElement} */(document.getElementById('memo-content')).value.trim();
    const pinned = /** @type {HTMLInputElement} */(document.getElementById('memo-pinned')).checked;
    const done = /** @type {HTMLInputElement} */(document.getElementById('memo-done')).checked;
    if (!title || !content) return;
    const now = Date.now();
    state.items.push({ id: uid(), type: 'memo', title, content, pinned, done, createdAt: now, updatedAt: now });
    save();
    (e.target).reset();
    render();
  });

  // Search & sort
  const searchInput = $('#search-input');
  const typeFilter = $('#type-filter');
  const sortSelect = $('#sort-select');
  ;[searchInput, typeFilter, sortSelect].forEach(el => el.addEventListener('input', render));

  function matchFilter(item) {
    const q = searchInput.value.trim().toLowerCase();
    const type = typeFilter.value;
    if (type !== 'all' && item.type !== type) return false;
    if (!q) return true;
    return (item.title.toLowerCase().includes(q) || item.content.toLowerCase().includes(q));
  }

  function sortItems(items) {
    const s = sortSelect.value;
    if (s === 'newest') return items.sort(byNewest);
    if (s === 'oldest') return items.sort(byOldest);
    if (s === 'title') return items.sort(byTitle);
    return items;
  }

  function render() {
    const items = sortItems(state.items.filter(matchFilter).slice());
    // 置顶优先
    items.sort((a, b) => (b.pinned?1:0) - (a.pinned?1:0));
    listEl.innerHTML = '';
    for (const it of items) {
      const node = tmpl.content.firstElementChild.cloneNode(true);
      node.dataset.id = it.id;
      const badge = node.querySelector('.badge.type');
      const timeEl = node.querySelector('.date');
      const titleEl = node.querySelector('.title');
      const contentEl = node.querySelector('.content');
      const toggleBtn = node.querySelector('.btn-toggle');
      const pinBtn = node.querySelector('.btn-pin');
      const editBtn = node.querySelector('.btn-edit');
      const delBtn = node.querySelector('.btn-delete');

      badge.textContent = it.type === 'journal' ? '日志' : '备忘';
      timeEl.textContent = it.type === 'journal' ? (it.date || '') : new Date(it.createdAt).toLocaleString();
      titleEl.textContent = it.title;
      contentEl.textContent = it.content;

      if (it.type === 'memo') {
        node.classList.toggle('done', !!it.done);
        node.classList.toggle('pinned', !!it.pinned);
      }
      if (it.type === 'journal') {
        toggleBtn.style.display = 'none';
        pinBtn.style.display = 'none';
      }

      toggleBtn.addEventListener('click', () => {
        if (it.type !== 'memo') return;
        it.done = !it.done;
        it.updatedAt = Date.now();
        save();
        render();
      });
      pinBtn.addEventListener('click', () => {
        if (it.type !== 'memo') return;
        it.pinned = !it.pinned;
        it.updatedAt = Date.now();
        save();
        render();
      });
      editBtn.addEventListener('click', () => {
        const title = prompt('编辑标题', it.title);
        if (title == null) return;
        const content = prompt('编辑内容', it.content);
        if (content == null) return;
        if (it.type === 'journal') {
          const date = prompt('编辑日期(YYYY-MM-DD)', it.date || '');
          if (date == null) return;
          it.date = date.trim();
        }
        it.title = title.trim();
        it.content = content.trim();
        it.updatedAt = Date.now();
        save();
        render();
      });
      delBtn.addEventListener('click', () => {
        if (!confirm('确定删除该条记录吗？')) return;
        const idx = state.items.findIndex(x => x.id === it.id);
        if (idx >= 0) {
          state.items.splice(idx, 1);
          save();
          render();
        }
      });

      listEl.appendChild(node);
    }
  }

  // 导出/导入
  $('#export-btn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ items: state.items }, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'shouzhangben-data.json';
    a.click();
    URL.revokeObjectURL(url);
  });

  $('#import-input').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (Array.isArray(data.items)) {
        state.items = data.items.map(x => ({ ...x }));
        save();
        render();
        alert('导入成功');
      } else {
        alert('文件格式不正确');
      }
    } catch (err) {
      alert('导入失败：' + err.message);
    } finally {
      e.target.value = '';
    }
  });

  // PWA
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(console.warn);
    });
  }

  // 初始化
  load();
  render();
})();


