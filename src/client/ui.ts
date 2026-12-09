type HtmxEvent = CustomEvent<{ elt: HTMLElement; xhr: XMLHttpRequest; successful: boolean; issueRequest: (skip?: boolean) => void; requestConfig?: { elt: HTMLElement } }>;

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];

const ICON = {
  check: '<svg class="size-5 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
  error: '<svg class="size-5 shrink-0 text-red-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>',
  x: '<svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  left: '<svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
  right: '<svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
  down: '<svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  trash: '<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
  help: '<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01"/></svg>',
};

const raise = (el: HTMLElement) => {
  if (!el.isConnected) document.body.appendChild(el);
  if (el.matches(':popover-open')) el.hidePopover();
  el.showPopover();
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

let openPop: { trigger: HTMLElement; pop: HTMLElement; onClose?: () => void } | null = null;

function place(trigger: HTMLElement, pop: HTMLElement) {
  const host = trigger.closest('dialog[open]') as HTMLElement | null;
  const offset = host ? host.getBoundingClientRect() : { left: 0, top: 0 };
  const r = trigger.getBoundingClientRect();
  pop.style.minWidth = `${Math.max(r.width, 224)}px`;
  pop.style.left = '0px';
  pop.style.top = '0px';
  const h = pop.offsetHeight;
  const w = pop.offsetWidth;
  const below = window.innerHeight - r.bottom - 8;
  const flip = below < h + 8 && r.top > h + 8;
  pop.toggleAttribute('data-flip', flip);
  const top = flip ? r.top - h - 8 : r.bottom + 8;
  const left = Math.min(r.left, window.innerWidth - w - 8);
  pop.style.left = `${Math.max(8, left) - offset.left}px`;
  pop.style.top = `${top - offset.top}px`;
}

function open(trigger: HTMLElement, pop: HTMLElement, onClose?: () => void) {
  if (openPop && openPop.pop !== pop) close();
  pop.setAttribute('data-open', '');
  trigger.setAttribute('aria-expanded', 'true');
  place(trigger, pop);
  openPop = { trigger, pop, onClose };
}

function close(returnFocus = false) {
  if (!openPop) return;
  const { trigger, pop, onClose } = openPop;
  pop.removeAttribute('data-open');
  trigger.setAttribute('aria-expanded', 'false');
  $$('[data-active]', pop).forEach((el) => el.removeAttribute('data-active'));
  openPop = null;
  onClose?.();
  if (returnFocus) trigger.focus();
}

document.addEventListener('pointerdown', (e) => {
  if (openPop && !openPop.pop.contains(e.target as Node) && !openPop.trigger.contains(e.target as Node)) close();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openPop) {
    e.preventDefault();
    e.stopPropagation();
    close(true);
  }
}, true);
window.addEventListener('resize', () => openPop && place(openPop.trigger, openPop.pop));
document.addEventListener('scroll', (e) => {
  if (openPop && !openPop.pop.contains(e.target as Node)) place(openPop.trigger, openPop.pop);
}, true);

const visibleOptions = (pop: HTMLElement) => $$('[role=option]', pop).filter((o) => !o.hidden);

function moveActive(pop: HTMLElement, dir: 1 | -1) {
  const opts = visibleOptions(pop);
  if (!opts.length) return;
  const i = opts.findIndex((o) => o.hasAttribute('data-active'));
  opts.forEach((o) => o.removeAttribute('data-active'));
  const next = opts[(i + dir + opts.length) % opts.length];
  next.setAttribute('data-active', '');
  next.scrollIntoView({ block: 'nearest' });
}

function setFieldValue(hidden: HTMLInputElement, value: string) {
  hidden.value = value;
  clearError(hidden);
  hidden.dispatchEvent(new Event('change', { bubbles: true }));
}

function initSelect(root: HTMLElement) {
  const hidden = $<HTMLInputElement>('input[type=hidden]', root)!;
  const trigger = $<HTMLButtonElement>('[role=combobox]', root)!;
  const pop = $<HTMLElement>('[data-popover]', root)!;
  const label = $<HTMLElement>('[data-select-label]', root)!;
  const search = $<HTMLInputElement>('[data-select-search]', root);
  const empty = $<HTMLElement>('[data-select-empty]', root)!;

  const choose = (opt: HTMLElement) => {
    $$('[role=option]', pop).forEach((o) => o.setAttribute('aria-selected', String(o === opt)));
    label.textContent = opt.textContent?.trim() ?? '';
    label.classList.remove('text-muted');
    setFieldValue(hidden, opt.dataset.value ?? '');
    close(true);
  };
  const show = () => {
    if (search) {
      search.value = '';
      filter();
    }
    open(trigger, pop);
    const sel = $<HTMLElement>('[aria-selected=true]', pop) ?? visibleOptions(pop)[0];
    sel?.setAttribute('data-active', '');
    sel?.scrollIntoView({ block: 'nearest' });
    (search ?? trigger).focus();
  };
  const filter = () => {
    const q = (search?.value ?? '').trim().toLocaleLowerCase('vi');
    let n = 0;
    $$('[role=option]', pop).forEach((o) => {
      const hit = !q || (o.textContent ?? '').toLocaleLowerCase('vi').includes(q);
      o.hidden = !hit;
      if (hit) n++;
    });
    empty.classList.toggle('hidden', n > 0);
    $$('[data-active]', pop).forEach((o) => o.removeAttribute('data-active'));
    visibleOptions(pop)[0]?.setAttribute('data-active', '');
  };
  const keys = (e: KeyboardEvent) => {
    if (!pop.hasAttribute('data-open')) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      moveActive(pop, e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const a = $<HTMLElement>('[data-active]', pop);
      if (a) choose(a);
    } else if (e.key === 'Tab') close();
  };
  trigger.addEventListener('click', () => (pop.hasAttribute('data-open') ? close() : show()));
  trigger.addEventListener('keydown', keys);
  search?.addEventListener('keydown', keys);
  search?.addEventListener('input', filter);
  pop.addEventListener('click', (e) => {
    const opt = (e.target as HTMLElement).closest<HTMLElement>('[role=option]');
    if (opt) choose(opt);
  });
  pop.addEventListener('pointermove', (e) => {
    const opt = (e.target as HTMLElement).closest<HTMLElement>('[role=option]');
    if (!opt || opt.hasAttribute('data-active')) return;
    $$('[data-active]', pop).forEach((o) => o.removeAttribute('data-active'));
    opt.setAttribute('data-active', '');
  });
}

function initCombobox(root: HTMLElement) {
  const input = $<HTMLInputElement>('input[role=combobox]', root)!;
  const pop = $<HTMLElement>('[data-popover]', root)!;
  const pick = (opt: HTMLElement) => {
    input.value = opt.dataset.value ?? '';
    clearError(input);
    close();
    if (root.dataset.submit) input.form?.requestSubmit();
  };
  pop.addEventListener('htmx:afterSwap', () => {
    if (document.activeElement !== input) return;
    if (pop.children.length) {
      open(input, pop);
      pop.firstElementChild?.setAttribute('data-active', '');
    } else close();
  });
  input.addEventListener('keydown', (e) => {
    if (!pop.hasAttribute('data-open')) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      moveActive(pop, e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter') {
      const a = $<HTMLElement>('[data-active][data-value]', pop);
      if (a) {
        e.preventDefault();
        pick(a);
      }
    } else if (e.key === 'Tab') close();
  });
  input.addEventListener('focus', () => {
    if (pop.children.length && input.value) open(input, pop);
  });
  pop.addEventListener('pointerdown', (e) => e.preventDefault());
  pop.addEventListener('click', (e) => {
    const opt = (e.target as HTMLElement).closest<HTMLElement>('[data-value]');
    if (opt) pick(opt);
  });
}

const MONTHS = Array.from({ length: 12 }, (_, i) => `Tháng ${i + 1}`);
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const vn = (s: string) => {
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
};

function initDatePicker(root: HTMLElement) {
  const hidden = $<HTMLInputElement>('input[type=hidden]', root)!;
  const trigger = $<HTMLButtonElement>('button', root)!;
  const pop = $<HTMLElement>('[data-calendar]', root)!;
  const label = $<HTMLElement>('[data-date-label]', root)!;
  const today = new Date();
  const max = root.dataset.max === 'today' ? iso(today) : root.dataset.max;
  let view: 'day' | 'month' | 'year' = 'day';
  let cursor = new Date(hidden.value || iso(today));
  cursor.setDate(1);

  const cell = (text: string, attrs: string, cls: string) => `<button type="button" ${attrs} class="relative flex h-10 cursor-pointer items-center justify-center rounded-xl text-sm tabular-nums transition-colors ${cls}">${text}</button>`;
  const header = (title: string) =>
    `<div class="mb-2 flex items-center justify-between gap-2">
      <button type="button" data-cal="up" class="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-sm font-medium hover:bg-item-hover">${title}${ICON.down}</button>
      <div class="flex gap-1">
        <button type="button" data-cal="prev" aria-label="Trước" class="grid size-8 cursor-pointer place-items-center rounded-lg text-foreground/80 hover:bg-item-hover">${ICON.left}</button>
        <button type="button" data-cal="next" aria-label="Sau" class="grid size-8 cursor-pointer place-items-center rounded-lg text-foreground/80 hover:bg-item-hover">${ICON.right}</button>
      </div>
    </div>`;

  const dayGrid = () => {
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    const start = new Date(y, m, 1 - ((new Date(y, m, 1).getDay() + 6) % 7));
    const days = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
    const head = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => `<span class="grid h-8 place-items-center text-xs text-muted">${d}</span>`).join('');
    const cells = days
      .map((d) => {
        const v = iso(d);
        const selected = v === hidden.value;
        const isToday = v === iso(today);
        const disabled = !!max && v > max;
        const cls = disabled
          ? 'cursor-not-allowed text-muted opacity-50'
          : selected
            ? 'bg-primary font-medium text-primary-foreground'
            : `${d.getMonth() === m ? 'text-foreground' : 'text-muted'} hover:bg-background ${isToday ? 'font-semibold' : ''}`;
        const dot = isToday ? `<span class="absolute bottom-1.5 size-1 rounded-full ${selected ? 'bg-primary-foreground' : 'bg-primary'}"></span>` : '';
        return cell(`${d.getDate()}${dot}`, `data-day="${v}" ${disabled ? 'disabled aria-disabled="true"' : ''} aria-label="${vn(v)}" ${selected ? 'aria-pressed="true"' : ''}`, cls);
      })
      .join('');
    return `<div class="grid grid-cols-7 gap-y-1">${head}${cells}</div>`;
  };

  const render = () => {
    const y = cursor.getFullYear();
    const grid = dayGrid();
    let overlay = '';
    if (view === 'month') {
      overlay = `<div class="absolute inset-0 grid grid-cols-3 content-start gap-2 bg-surface-overlay pt-1">${MONTHS.map((t, i) =>
        cell(t.replace('Tháng ', 'Th '), `data-month="${i}"`, i === cursor.getMonth() ? 'bg-primary font-medium text-primary-foreground' : 'hover:bg-background')).join('')}</div>`;
    } else if (view === 'year') {
      const from = y - (y % 12);
      overlay = `<div class="absolute inset-0 grid grid-cols-3 content-start gap-2 bg-surface-overlay pt-1">${Array.from({ length: 12 }, (_, i) => from + i).map((yy) =>
        cell(String(yy), `data-year="${yy}"`, yy === y ? 'bg-primary font-medium text-primary-foreground' : `hover:bg-background ${yy === today.getFullYear() ? 'font-semibold' : ''}`)).join('')}</div>`;
    }
    const title = view === 'day' ? `${MONTHS[cursor.getMonth()]}, ${y}` : view === 'month' ? String(y) : `${y - (y % 12)} – ${y - (y % 12) + 11}`;
    pop.innerHTML = `${header(title)}<div class="relative w-[17.5rem]"><div class="${view === 'day' ? '' : 'invisible'}" ${view === 'day' ? '' : 'aria-hidden="true"'}>${grid}</div>${overlay}</div>`;
  };

  const show = () => {
    view = 'day';
    cursor = new Date(hidden.value || iso(today));
    cursor.setDate(1);
    render();
    open(trigger, pop);
  };

  trigger.addEventListener('click', () => (pop.hasAttribute('data-open') ? close() : show()));
  pop.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t || t.hasAttribute('disabled')) return;
    const step = view === 'day' ? 1 : view === 'month' ? 12 : 144;
    if (t.dataset.cal === 'prev') cursor = new Date(cursor.getFullYear(), cursor.getMonth() - step, 1);
    else if (t.dataset.cal === 'next') cursor = new Date(cursor.getFullYear(), cursor.getMonth() + step, 1);
    else if (t.dataset.cal === 'up') view = view === 'day' ? 'month' : 'year';
    else if (t.dataset.month) {
      cursor = new Date(cursor.getFullYear(), Number(t.dataset.month), 1);
      view = 'day';
    } else if (t.dataset.year) {
      cursor = new Date(Number(t.dataset.year), cursor.getMonth(), 1);
      view = 'month';
    } else if (t.dataset.day) {
      label.textContent = vn(t.dataset.day);
      label.classList.remove('text-muted');
      setFieldValue(hidden, t.dataset.day);
      close(true);
      return;
    }
    render();
    place(trigger, pop);
  });
}

function fieldOf(el: Element) {
  return el.closest<HTMLElement>('[data-field]');
}

function showError(el: HTMLElement, msg: string) {
  const f = fieldOf(el);
  const target = el.matches('input[type=hidden]') ? (el.parentElement?.querySelector<HTMLElement>('[role=combobox], button') ?? el) : el;
  target.setAttribute('aria-invalid', 'true');
  const p = f?.querySelector<HTMLElement>('[data-error]');
  if (p) {
    p.textContent = msg;
    p.classList.remove('hidden');
  }
}

function clearError(el: HTMLElement) {
  const f = fieldOf(el);
  f?.querySelectorAll('[aria-invalid]').forEach((n) => n.removeAttribute('aria-invalid'));
  const p = f?.querySelector<HTMLElement>('[data-error]');
  p?.classList.add('hidden');
}

function validate(form: HTMLFormElement) {
  let first: HTMLElement | null = null;
  for (const el of $$<HTMLInputElement>('input[data-required], input[data-number]', form)) {
    const v = el.value.trim();
    const name = el.dataset.required && el.dataset.required !== '1' ? el.dataset.required : 'trường này';
    let msg = '';
    if (el.dataset.required && !v) msg = el.type === 'hidden' ? `Chưa chọn ${name.toLocaleLowerCase('vi')}` : `Chưa nhập ${name.toLocaleLowerCase('vi')}`;
    else if (el.hasAttribute('data-number') && v) {
      const n = Number(v.replace(/\./g, '').replace(',', '.'));
      if (!Number.isFinite(n)) msg = 'Cần nhập một con số';
      else if (el.dataset.min && n < Number(el.dataset.min)) msg = `Phải lớn hơn hoặc bằng ${el.dataset.min}`;
      else if (el.dataset.max && n > Number(el.dataset.max)) msg = `Không được lớn hơn ${el.dataset.max}`;
      else el.value = String(n);
    }
    if (msg) {
      showError(el, msg);
      first ??= el.type === 'hidden' ? (el.parentElement?.querySelector<HTMLElement>('button, [role=combobox]') ?? null) : el;
    } else clearError(el);
  }
  for (const dz of $$('[data-dropzone]', form)) {
    if ((dropzones.get(dz)?.() ?? 0) > 0) continue;
    const p = $<HTMLElement>('[data-error]', dz);
    if (p) {
      p.textContent = 'Chưa chọn ảnh nào';
      p.classList.remove('hidden');
    }
    first ??= $<HTMLElement>('input[type=file]', dz);
  }
  first?.focus();
  return !first;
}

document.addEventListener('input', (e) => {
  const el = e.target as HTMLElement;
  if (el.matches('input[aria-invalid]')) clearError(el);
});

document.addEventListener('submit', (e) => {
  const form = e.target as HTMLFormElement;
  if (form.method !== 'dialog' && !validate(form)) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
}, true);

const toastHost = () => {
  let host = document.getElementById('toasts');
  if (!host) {
    host = document.createElement('section');
    host.id = 'toasts';
    host.setAttribute('aria-live', 'polite');
    host.setAttribute('popover', 'manual');
    host.className = 'pointer-events-none fixed inset-x-0 top-4 bottom-auto m-0 flex w-auto flex-col items-center gap-2 overflow-visible border-0 bg-transparent px-4 py-0 sm:top-auto sm:right-6 sm:bottom-6 sm:left-auto sm:items-end sm:px-0';
    document.body.appendChild(host);
  }
  raise(host);
  return host;
};

export function toast(o: { tone: 'success' | 'error'; title: string; detail?: string }) {
  const host = toastHost();
  while (host.children.length >= 3) host.firstElementChild?.remove();
  host.style.inset = '';
  const el = document.createElement('div');
  el.setAttribute('role', o.tone === 'error' ? 'alert' : 'status');
  el.setAttribute('data-toast', '');
  el.className = 'pointer-events-auto flex w-auto max-w-md min-w-72 items-center gap-3 rounded-2xl border border-border bg-surface-overlay py-3 pr-3 pl-4 shadow-popover';
  el.innerHTML = `${o.tone === 'error' ? ICON.error : ICON.check}
    <div class="min-w-0 flex-1"><p class="text-sm font-medium text-pretty">${esc(o.title)}</p>${o.detail ? `<p class="text-sm text-pretty text-muted">${esc(o.detail)}</p>` : ''}</div>
    ${o.tone === 'error' ? `<button type="button" data-dismiss aria-label="Đóng" class="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-muted hover:bg-item-hover hover:text-foreground">${ICON.x}</button>` : ''}`;
  host.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.setAttribute('data-shown', '')));
  const remove = () => {
    el.removeAttribute('data-shown');
    setTimeout(() => el.remove(), 220);
  };
  el.querySelector('[data-dismiss]')?.addEventListener('click', remove);
  if (o.tone === 'success') setTimeout(remove, 4000);
}

function errorText(xhr: XMLHttpRequest) {
  try {
    const body = JSON.parse(xhr.responseText);
    const m = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    if (typeof m === 'string' && m && xhr.status < 500) return m;
  } catch {}
  return xhr.status >= 500 ? 'Máy chủ gặp lỗi. Dữ liệu chưa được lưu.' : 'Yêu cầu không hợp lệ.';
}

let pendingSuccess: string | null = null;
document.addEventListener('htmx:beforeRequest', (e) => {
  const elt = (e as HtmxEvent).detail.elt;
  pendingSuccess = elt.closest('form')?.getAttribute('data-success') ?? null;
});
document.addEventListener('htmx:responseError', (e) => {
  const { xhr } = (e as HtmxEvent).detail;
  pendingSuccess = null;
  const verb = ((e as CustomEvent).detail as { requestConfig?: { verb?: string } }).requestConfig?.verb ?? 'get';
  toast({ tone: 'error', title: verb === 'get' ? 'Không tải được' : 'Chưa lưu được', detail: errorText(xhr) });
});
document.addEventListener('htmx:sendError', () => {
  pendingSuccess = null;
  toast({ tone: 'error', title: 'Mất kết nối tới máy chủ', detail: 'Kiểm tra mạng rồi thử lại.' });
});
document.addEventListener('htmx:afterSettle', () => {
  if (pendingSuccess) toast({ tone: 'success', title: pendingSuccess });
  pendingSuccess = null;
});

let confirmDialog: HTMLDialogElement | null = null;
function askConfirm(o: { title: string; body: string; action: string; danger: boolean }): Promise<boolean> {
  confirmDialog?.remove();
  const d = document.createElement('dialog');
  d.setAttribute('role', 'alertdialog');
  d.setAttribute('aria-labelledby', 'confirm-title');
  d.setAttribute('aria-describedby', 'confirm-desc');
  d.className = 'modal m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-surface p-6 text-foreground shadow-modal';
  d.innerHTML = `<div class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4">
      <div class="flex size-10 shrink-0 items-center justify-center rounded-full ${o.danger ? 'bg-rose-500/10 text-rose-700' : 'bg-background text-foreground'}">${o.danger ? ICON.trash : ICON.help}</div>
      <h2 id="confirm-title" class="text-lg font-semibold">${esc(o.title)}</h2>
      <div class="col-span-2 mt-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:mt-0.5"><p id="confirm-desc" class="text-sm/6 text-muted">${esc(o.body)}</p></div>
    </div>
    <div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button type="button" data-no class="inline-flex h-9 cursor-pointer items-center justify-center rounded-lg bg-secondary px-3.5 text-sm font-medium hover:bg-secondary-hover">Quay lại</button>
      <button type="button" data-yes class="inline-flex h-9 cursor-pointer items-center justify-center rounded-lg px-3.5 text-sm font-medium ${o.danger ? 'bg-rose-500/10 text-rose-700 hover:bg-rose-500/15' : 'bg-primary text-primary-foreground hover:bg-primary-hover'}">${esc(o.action)}</button>
    </div>`;
  document.body.appendChild(d);
  confirmDialog = d;
  return new Promise((resolve) => {
    const done = (v: boolean) => {
      d.close();
      setTimeout(() => d.remove(), 150);
      resolve(v);
    };
    d.querySelector('[data-no]')!.addEventListener('click', () => done(false));
    d.querySelector('[data-yes]')!.addEventListener('click', () => done(true));
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      done(false);
    });
    d.showModal();
    d.querySelector<HTMLElement>('[data-no]')!.focus();
  });
}

document.addEventListener('htmx:confirm', (e) => {
  const ev = e as HtmxEvent;
  const elt = ev.detail.elt;
  const src = elt.closest<HTMLElement>('[data-confirm-title]');
  if (!src) return;
  ev.preventDefault();
  askConfirm({
    title: src.dataset.confirmTitle ?? '',
    body: src.dataset.confirmBody ?? '',
    action: src.dataset.confirmAction ?? 'Xác nhận',
    danger: src.dataset.confirmTone === 'danger',
  }).then((ok) => ok && ev.detail.issueRequest(true));
});

const tip = document.createElement('div');
tip.setAttribute('role', 'tooltip');
tip.setAttribute('popover', 'manual');
tip.className = 'pointer-events-none fixed m-0 max-w-72 rounded-lg border-0 bg-foreground px-2.5 py-1.5 text-xs text-surface shadow-popover';
const showTip = (el: HTMLElement) => {
  if (el.scrollWidth <= el.clientWidth && !el.hasAttribute('data-tip-always')) return;
  tip.textContent = el.dataset.tip ?? '';
  raise(tip);
  tip.removeAttribute('data-shown');
  const r = el.getBoundingClientRect();
  const w = tip.offsetWidth;
  tip.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - w - 8))}px`;
  tip.style.top = `${r.top - tip.offsetHeight - 6 < 8 ? r.bottom + 6 : r.top - tip.offsetHeight - 6}px`;
};
let tipTimer = 0;
const hideTip = () => {
  clearTimeout(tipTimer);
  tip.removeAttribute('data-shown');
};
const queueTip = (el: HTMLElement) => {
  clearTimeout(tipTimer);
  if (el.scrollWidth <= el.clientWidth && !el.hasAttribute('data-tip-always')) return;
  tipTimer = window.setTimeout(() => {
    showTip(el);
    requestAnimationFrame(() => tip.setAttribute('data-shown', ''));
  }, 400);
};
document.addEventListener('pointerover', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]');
  if (el) queueTip(el);
  else hideTip();
});
document.addEventListener('focusin', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]');
  if (el) queueTip(el);
});
document.addEventListener('focusout', hideTip);
document.addEventListener('scroll', hideTip, true);

window.alert = (msg?: unknown) => toast({ tone: 'error', title: String(msg ?? '') });

const FILE_ICON = '<svg class="size-5 shrink-0 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><circle cx="10" cy="12" r="2"/><path d="m20 17-1.296-1.296a2.41 2.41 0 0 0-3.408 0L9 22"/></svg>';
const mb = (n: number) => `${(n / 1024 / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`;
const dropzones = new WeakMap<HTMLElement, () => number>();

function initDropzone(root: HTMLElement) {
  const input = $<HTMLInputElement>('input[type=file]', root)!;
  const area = $<HTMLElement>('[data-drop-area]', root)!;
  const title = $<HTMLElement>('[data-drop-title]', root);
  const list = $<HTMLElement>('[data-files]', root)!;
  const error = $<HTMLElement>('[data-error]', root)!;
  const maxBytes = Number(root.dataset.maxBytes);
  const maxFiles = Number(root.dataset.maxFiles);
  const accept = (root.dataset.accept ?? '').split(',').map((t) => t.trim());
  let entries: { file: File; reason: string | null }[] = [];

  const sync = () => {
    const dt = new DataTransfer();
    entries.filter((e) => !e.reason).forEach((e) => dt.items.add(e.file));
    input.files = dt.files;
  };
  const render = () => {
    list.innerHTML = entries
      .map((e, i) => {
        const cut = e.file.name.length > 34 ? [e.file.name.slice(0, -12), e.file.name.slice(-12)] : [e.file.name, ''];
        return `<li class="flex items-center gap-3 py-3" data-row>
          ${FILE_ICON}
          <div class="min-w-0 flex-1">
            <p class="flex min-w-0 text-sm font-medium"><span class="truncate">${esc(cut[0])}</span><span class="shrink-0">${esc(cut[1])}</span></p>
            <div class="mt-1 flex min-h-5 items-center text-xs ${e.reason ? 'text-red-600' : 'text-muted'}" data-status>${esc(e.reason ?? `Sẵn sàng tải lên · ${mb(e.file.size)}`)}</div>
          </div>
          <div class="flex w-8 shrink-0 justify-end"><button type="button" data-remove="${i}" aria-label="Bỏ tệp ${esc(e.file.name)}" class="grid size-8 cursor-pointer place-items-center rounded-lg text-muted hover:bg-item-hover hover:text-foreground">${ICON.x}</button></div>
        </li>`;
      })
      .join('');
    error.classList.add('hidden');
  };
  const add = (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      if (entries.some((e) => e.file.name === file.name && e.file.size === file.size)) continue;
      const okCount = entries.filter((e) => !e.reason).length;
      const reason = !accept.includes(file.type)
        ? 'Chỉ nhận ảnh JPG, PNG hoặc WebP'
        : file.size > maxBytes
          ? `Quá ${mb(maxBytes)} (tệp nặng ${mb(file.size)})`
          : okCount >= maxFiles
            ? `Mỗi lần tải tối đa ${maxFiles} ảnh`
            : null;
      entries.push({ file, reason });
    }
    sync();
    render();
  };
  dropzones.set(root, () => entries.filter((e) => !e.reason).length);

  input.addEventListener('change', () => {
    const picked = Array.from(input.files ?? []);
    const known = new Set(entries.filter((e) => !e.reason).map((e) => e.file));
    if (picked.every((f) => known.has(f))) return;
    add(picked.filter((f) => !known.has(f)));
  });
  list.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-remove]');
    if (!btn) return;
    entries = entries.filter((_, i) => i !== Number(btn.dataset.remove));
    sync();
    render();
  });
  const over = (on: boolean) => {
    area.toggleAttribute('data-over', on);
    if (title) title.textContent = on ? 'Thả ảnh để tải lên' : 'Kéo thả ảnh vào đây';
  };
  area.addEventListener('dragover', (e) => {
    e.preventDefault();
    over(true);
  });
  area.addEventListener('dragleave', (e) => {
    if (!area.contains(e.relatedTarget as Node)) over(false);
  });
  area.addEventListener('drop', (e) => {
    e.preventDefault();
    over(false);
    if (e.dataTransfer?.files.length) add(e.dataTransfer.files);
  });
  root.closest('form')?.addEventListener('htmx:xhr:progress', (e) => {
    const { loaded, total } = (e as CustomEvent<{ loaded: number; total: number }>).detail;
    const pct = total ? Math.round((100 * loaded) / total) : 0;
    $$('[data-row]', list).forEach((row, i) => {
      if (entries[i]?.reason) return;
      const status = $<HTMLElement>('[data-status]', row)!;
      status.innerHTML = `<div role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Đang tải ảnh" class="h-1 w-full rounded-full bg-foreground/5"><div class="h-1 rounded-full bg-primary" style="width:${pct}%"></div></div>`;
    });
  });
}

function init(root: ParentNode) {
  $$('[data-select]:not([data-ready])', root).forEach((el) => (el.setAttribute('data-ready', ''), initSelect(el)));
  $$('[data-combobox]:not([data-ready])', root).forEach((el) => (el.setAttribute('data-ready', ''), initCombobox(el)));
  $$('[data-datepicker]:not([data-ready])', root).forEach((el) => (el.setAttribute('data-ready', ''), initDatePicker(el)));
  $$('[data-dropzone]:not([data-ready])', root).forEach((el) => (el.setAttribute('data-ready', ''), initDropzone(el)));
  $$<HTMLFormElement>('form:not([novalidate])', root).forEach((f) => f.setAttribute('novalidate', ''));
}

document.addEventListener('htmx:load', (e) => init((e.target as HTMLElement) ?? document));
document.addEventListener('htmx:beforeSwap', () => close());
init(document);
