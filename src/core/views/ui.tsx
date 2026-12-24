import type { Child } from 'hono/jsx';
import { raw } from 'hono/html';
import * as icons from 'lucide-static';
import { REGIONS } from '@/config.js';

const TZ = 'Asia/Ho_Chi_Minh';
const nf = new Intl.NumberFormat('vi-VN');
export const fmtNum = (n: unknown, digits = 0) => (n == null || n === '' ? '—' : nf.format(Number(Number(n).toFixed(digits))));
export const fmtVnd = (n: unknown) => (n == null ? '—' : `${fmtNum(n)} đ`);
export const fmtMoneyShort = (n: number) => (n >= 1e9 ? `${fmtNum(n / 1e9, 2)} tỷ` : n >= 1e6 ? `${fmtNum(n / 1e6, 1)} tr` : fmtNum(n));
export const fmtDate = (d: unknown) => (d ? new Date(d as string).toLocaleDateString('vi-VN', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }) : '—');
export const fmtDateTime = (d: unknown) => (d ? new Date(d as string).toLocaleString('vi-VN', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
export const regionName = (id: number) => REGIONS.find((r) => r.id === Number(id))?.name ?? `Vùng ${id}`;
export const ageDays = (d: unknown) => Math.floor((Date.now() - new Date(d as string).getTime()) / 86400_000);

type IconName = keyof typeof icons;
export const Icon = (p: { name: IconName; class?: string }) =>
  raw(
    String(icons[p.name])
      .replace(/class="[^"]*"/, `class="${p.class ?? 'size-4'} shrink-0" aria-hidden="true"`)
      .replace(/\s(width|height)="24"/g, ''),
  );

export const btn = {
  primary: 'inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover',
  outline: 'inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover',
  ghost: 'inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium text-foreground/80 transition-colors hover:bg-item-hover hover:text-foreground',
  danger: 'inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-rose-500/10 px-3.5 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-500/15',
  link: 'inline-flex h-8 items-center gap-1 text-sm font-medium text-foreground/80 hover:text-foreground',
};

export const formControl = 'h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-sm text-foreground outline-none transition-[border-color,box-shadow] placeholder:text-muted focus:border-focus focus:ring-2 focus:ring-focus aria-invalid:border-red-500 aria-invalid:focus:ring-red-500/10 md:h-10';
export const formButton = `${btn.primary} h-11 w-full rounded-xl md:h-10`;

const triggerBase = 'group flex cursor-pointer items-center justify-between gap-2 border border-border-strong bg-surface text-left text-sm text-foreground outline-none transition-[border-color,box-shadow] focus-visible:border-focus aria-expanded:border-focus aria-expanded:ring-2 aria-expanded:ring-focus aria-invalid:border-red-500';
const triggerForm = `${triggerBase} h-11 w-full rounded-xl px-3 md:h-10`;
const triggerToolbar = `${triggerBase} h-9 w-fit min-w-40 rounded-lg px-3`;
const popoverBase = 'fixed z-[60] rounded-2xl border border-border bg-surface-overlay shadow-popover';
const optionClass = 'flex min-h-10 cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-pretty text-foreground data-[active]:bg-item-hover aria-selected:font-medium aria-selected:[&>svg]:visible';

export const Field = (p: { label: string; for: string; hint?: string; children: Child }) => (
  <div class="flex flex-col gap-1.5" data-field>
    <label for={p.for} class="text-sm font-medium text-foreground">{p.label}</label>
    {p.children}
    <p class="hidden text-xs text-red-600" data-error></p>
    {p.hint && <p class="text-xs text-muted" data-hint>{p.hint}</p>}
  </div>
);

export type Opt = { value: string; label: string };

export const Select = (p: { id: string; name: string; options: Opt[]; value?: string; placeholder?: string; required?: boolean; toolbar?: boolean; label?: string }) => {
  const current = p.options.find((o) => o.value === (p.value ?? ''));
  return (
    <div class={p.toolbar ? 'relative w-fit' : 'relative'} data-select>
      <input type="hidden" name={p.name} value={p.value ?? ''} data-required={p.required ? p.label ?? '1' : undefined} />
      <button type="button" id={p.id} role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls={`${p.id}-pop`} aria-label={p.toolbar ? p.label : undefined} class={p.toolbar ? triggerToolbar : triggerForm}>
        <span class={`truncate ${current ? '' : 'text-muted'}`} data-select-label data-placeholder={p.placeholder ?? 'Chọn'}>{current?.label ?? p.placeholder ?? 'Chọn'}</span>
        <Icon name="ChevronDown" class="size-4 shrink-0 text-muted transition-transform group-aria-expanded:rotate-180" />
      </button>
      <div id={`${p.id}-pop`} class={popoverBase} data-popover>
        {p.options.length > 8 && (
          <div class="relative border-b border-border p-1">
            <span class="pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted"><Icon name="Search" /></span>
            <input type="text" data-select-search autocomplete="off" aria-label="Tìm trong danh sách" placeholder="Tìm…" class="h-10 w-full rounded-xl bg-transparent pr-3 pl-9 text-sm outline-none placeholder:text-muted" />
          </div>
        )}
        <ul role="listbox" aria-labelledby={p.id} class="flex max-h-83 flex-col gap-1 overflow-y-auto p-1">
          {p.options.map((o) => (
            <li role="option" data-value={o.value} aria-selected={o.value === (p.value ?? '') ? 'true' : 'false'} class={optionClass}>
              <span class="flex-1">{o.label}</span>
              <Icon name="Check" class="invisible size-4 shrink-0" />
            </li>
          ))}
        </ul>
        <p class="hidden px-3 py-4 text-center text-sm text-muted" data-select-empty>Không có lựa chọn nào khớp</p>
      </div>
    </div>
  );
};

export const Combobox = (p: { id: string; name: string; source: string; placeholder: string; required?: boolean; label?: string; submitOnPick?: boolean; compact?: boolean; value?: string }) => (
  <div class="relative w-full" data-combobox data-submit={p.submitOnPick ? '1' : undefined}>
    {p.compact && <span class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted"><Icon name="ScanSearch" /></span>}
    <input
      id={p.id}
      name={p.name}
      type="text"
      value={p.value}
      role="combobox"
      aria-autocomplete="list"
      aria-expanded="false"
      aria-controls={`${p.id}-pop`}
      autocomplete="off"
      spellcheck={false}
      placeholder={p.placeholder}
      data-required={p.required ? p.label ?? '1' : undefined}
      class={p.compact ? 'h-9 w-full rounded-lg border border-border-strong bg-surface pr-3 pl-9 text-sm outline-none placeholder:text-muted focus:border-focus focus:ring-2 focus:ring-focus' : formControl}
      hx-get={p.source}
      hx-trigger="input changed delay:200ms, focus once"
      hx-target={`#${p.id}-pop`}
      hx-swap="innerHTML"
      hx-sync="this:replace"
    />
    <ul id={`${p.id}-pop`} role="listbox" class={`${popoverBase} max-h-83 flex flex-col gap-1 overflow-y-auto p-1`} data-popover></ul>
  </div>
);

export const ComboOption = (p: { value: string; label: Child; meta?: Child }) => (
  <li role="option" data-value={p.value} aria-selected="false" class={optionClass}>
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="truncate font-mono text-[13px]">{p.label}</span>
      {p.meta && <span class="truncate text-xs text-muted">{p.meta}</span>}
    </span>
  </li>
);

export const DatePicker = (p: { id: string; name: string; value?: string; required?: boolean; label?: string; max?: string }) => (
  <div class="relative" data-datepicker data-max={p.max}>
    <input type="hidden" name={p.name} value={p.value ?? ''} data-required={p.required ? p.label ?? '1' : undefined} />
    <button type="button" id={p.id} aria-haspopup="dialog" aria-expanded="false" aria-controls={`${p.id}-pop`} class={triggerForm}>
      <span class="text-muted tabular-nums" data-date-label>Chọn ngày</span>
      <Icon name="Calendar" class="size-4 shrink-0 text-muted" />
    </button>
    <div id={`${p.id}-pop`} role="dialog" aria-label="Chọn ngày" class={`${popoverBase} p-3`} data-popover data-calendar></div>
  </div>
);

export const NumberInput = (p: { id: string; name: string; min?: number; max?: number; step?: string; required?: boolean; label?: string; placeholder?: string; suffix?: string }) => (
  <div class="relative">
    <input
      id={p.id}
      name={p.name}
      type="text"
      inputmode={p.step === '1' ? 'numeric' : 'decimal'}
      autocomplete="off"
      placeholder={p.placeholder}
      data-number
      data-min={p.min != null ? String(p.min) : undefined}
      data-max={p.max != null ? String(p.max) : undefined}
      data-required={p.required ? p.label ?? '1' : undefined}
      class={`${formControl} tabular-nums ${p.suffix ? 'pr-12' : ''}`}
    />
    {p.suffix && <span class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">{p.suffix}</span>}
  </div>
);

export const confirmAttrs = (o: { title: string; body: string; action: string; danger?: boolean }) => ({
  'hx-confirm': o.title,
  'data-confirm-title': o.title,
  'data-confirm-body': o.body,
  'data-confirm-action': o.action,
  'data-confirm-tone': o.danger ? 'danger' : 'neutral',
});


export const Card = (p: { title?: Child; action?: Child; children: Child; class?: string; flush?: boolean; id?: string }) => (
  <section id={p.id} class={`rounded-xl border border-border bg-surface ${p.class ?? ''}`}>
    {p.title && (
      <header class={`flex min-h-12 items-center justify-between gap-3 ${p.flush ? 'border-b border-border px-4 py-3 sm:px-5' : 'px-4 pt-4 sm:px-5 sm:pt-5'}`}>
        <h2 class="text-base font-semibold text-foreground">{p.title}</h2>
        {p.action}
      </header>
    )}
    <div class={p.flush ? '' : 'p-4 sm:p-5'}>{p.children}</div>
  </section>
);

export const StatRow = (p: { items: { label: string; value: Child; hint?: Child; tone?: 'danger' | 'warning' }[] }) => (
  <section class="grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-surface lg:grid-cols-4">
    {p.items.map((s, i) => (
      <div class={`flex flex-col gap-1 p-4 sm:p-5 ${i % 2 ? 'border-l border-border' : ''} ${i >= 2 ? 'border-t border-border lg:border-t-0' : ''} ${i === 2 ? 'lg:border-l' : ''}`}>
        <span class="text-sm text-muted">{s.label}</span>
        <span class={`text-xl font-semibold tabular-nums sm:text-2xl ${s.tone === 'danger' ? 'text-rose-700' : s.tone === 'warning' ? 'text-amber-700' : 'text-foreground'}`}>{s.value}</span>
        {s.hint && <span class="text-xs text-muted">{s.hint}</span>}
      </div>
    ))}
  </section>
);

const TONE: Record<string, string> = {
  success: 'bg-emerald-50 text-emerald-700',
  warning: 'bg-amber-50 text-amber-700',
  danger: 'bg-red-50 text-red-700',
  info: 'bg-primary-light text-primary',
  neutral: 'bg-zinc-100 text-zinc-600',
};

const STATUS: Record<string, [string, keyof typeof TONE]> = {
  pending: ['Chờ xử lý', 'neutral'],
  processing: ['Đang chuẩn bị', 'info'],
  shipped: ['Đang giao', 'info'],
  delivered: ['Đã giao', 'success'],
  cancelled: ['Đã huỷ', 'danger'],
  planned: ['Lên kế hoạch', 'neutral'],
  in_transit: ['Đang chạy', 'info'],
  failed: ['Thất bại', 'danger'],
  pass: ['Đạt', 'success'],
  fail: ['Không đạt', 'danger'],
  A: ['Hạng A', 'success'],
  B: ['Hạng B', 'warning'],
  C: ['Hạng C', 'danger'],
};

export const statusLabel = (v: string) => STATUS[v]?.[0] ?? v;

export const Badge = (p: { value?: string; label?: Child; tone?: keyof typeof TONE }) => {
  const [label, tone] = p.value && STATUS[p.value] ? STATUS[p.value] : [p.value, 'neutral' as const];
  return <span class={`inline-flex h-6 shrink-0 items-center rounded-full px-2 text-xs font-medium whitespace-nowrap ${TONE[p.tone ?? tone]}`}>{p.label ?? label}</span>;
};

export const RegionTag = (p: { id: number }) => (
  <span class="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border border-border-strong px-2 text-xs font-medium text-foreground/80 whitespace-nowrap">
    <span class={`size-1.5 rounded-full ${['bg-sky-500', 'bg-amber-500', 'bg-primary'][Number(p.id) - 1] ?? 'bg-zinc-400'}`}></span>
    {regionName(p.id)}
  </span>
);

export type Col<T> = { head: string; cell: (r: T) => Child; align?: 'right'; class?: string };

export function Table<T>(p: { rows: T[]; cols: Col<T>[]; empty?: string }) {
  if (p.rows.length === 0) return <Empty>{p.empty ?? 'Chưa có dữ liệu'}</Empty>;
  return (
    <div class="overflow-x-auto lg:max-h-[calc(100dvh-14.5rem)] lg:overflow-y-auto">
      <table class="w-full text-sm">
        <thead class="sticky top-0 z-10 bg-surface">
          <tr class="border-b border-border">
            {p.cols.map((c) => <th class={`h-10 px-4 text-xs font-medium whitespace-nowrap text-muted first:pl-4 sm:first:pl-5 last:pr-4 sm:last:pr-5 ${c.align === 'right' ? 'text-right' : 'text-left'} ${c.class ?? ''}`}>{c.head}</th>)}
          </tr>
        </thead>
        <tbody class="divide-y divide-border">
          {p.rows.length === 0 ? (
            <tr><td colspan={p.cols.length} class="px-4 py-8 text-center text-sm text-muted">{p.empty ?? 'Chưa có dữ liệu'}</td></tr>
          ) : (
            p.rows.map((r) => (
              <tr class="transition-colors hover:bg-surface-hover">
                {p.cols.map((c) => <td class={`h-12 px-4 whitespace-nowrap first:pl-4 sm:first:pl-5 last:pr-4 sm:last:pr-5 ${c.align === 'right' ? 'text-right tabular-nums' : ''} ${c.class ?? ''}`}>{c.cell(r)}</td>)}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export const More = (p: { label: string; children: Child }) => (
  <details class="group">
    <summary class="flex min-h-11 cursor-pointer list-none items-center justify-center gap-1.5 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
      <span class="group-open:hidden">{p.label}</span>
      <span class="hidden group-open:inline">Thu gọn</span>
      <Icon name="ChevronDown" class="size-4 transition-transform group-open:rotate-180" />
    </summary>
    {p.children}
  </details>
);

export const Stars = (p: { value: number }) => {
  const v = Math.round(Number(p.value));
  return (
    <span class="inline-flex text-amber-500" role="img" aria-label={`${v} trên 5 sao`}>
      {[1, 2, 3, 4, 5].map((i) => <Icon name="Star" class={`size-3.5 ${i <= v ? 'fill-current' : 'text-border-strong'}`} />)}
    </span>
  );
};

export const Empty = (p: { children: Child }) => <p class="py-6 text-center text-sm text-muted">{p.children}</p>;

export const Banner = (p: { tone: 'warning' | 'danger' | 'info'; children: Child }) => (
  <div role={p.tone === 'info' ? 'status' : 'alert'} class={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${p.tone === 'danger' ? 'border-red-200 bg-red-50 text-red-700' : p.tone === 'warning' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-border bg-surface text-foreground'}`}>
    <Icon name={p.tone === 'info' ? 'Info' : 'TriangleAlert'} class="mt-0.5 size-4" />
    <div>{p.children}</div>
  </div>
);

export const ShardWarning = (p: { failed: number[] }) =>
  p.failed.length ? <Banner tone="warning">Không đọc được dữ liệu {p.failed.map(regionName).join(', ')}. Số liệu bên dưới đang thiếu phần này.</Banner> : null;

export const Segmented = (p: { items: { href: string; label: string; count?: number; active: boolean }[] }) => (
  <nav class="scrollbar-clean flex max-w-full overflow-x-auto" aria-label="Lọc">
    <div class="inline-flex h-9 shrink-0 items-center gap-0.5 rounded-lg border border-border-strong bg-surface p-0.5">
      {p.items.map((t) => (
        <a href={t.href} aria-current={t.active ? 'page' : undefined} class={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm whitespace-nowrap transition-colors ${t.active ? 'bg-tab-selected font-medium text-foreground' : 'text-muted hover:text-foreground'}`}>
          {t.label}
          {t.count != null && <span class={`text-xs tabular-nums ${t.active ? 'text-foreground' : 'text-muted'}`}>{fmtNum(t.count)}</span>}
        </a>
      ))}
    </div>
  </nav>
);

export const regionSegments = (base: string, current: number | undefined, extra = '') => [
  { href: `${base}${extra ? `?${extra}` : ''}`, label: 'Tất cả', active: !current },
  ...REGIONS.map((r) => ({ href: `${base}?region_id=${r.id}${extra ? `&${extra}` : ''}`, label: r.name.replace('Miền ', ''), active: current === r.id })),
];

export const Drawer = (p: { id: string; title: string; children: Child }) => (
  <dialog id={p.id} class="drawer bg-surface p-0 text-foreground shadow-modal" aria-labelledby={`${p.id}-title`}>
    <div class="flex h-full flex-col">
      <header class="flex h-16 shrink-0 items-center justify-between border-b border-border px-5">
        <h2 id={`${p.id}-title`} class="text-base font-semibold">{p.title}</h2>
        <form method="dialog"><button class={`${btn.ghost} w-9 px-0`} aria-label="Đóng"><Icon name="X" /></button></form>
      </header>
      <div class="flex-1 overflow-y-auto p-5">{p.children}</div>
    </div>
  </dialog>
);

export const openDrawer = (id: string) => `document.getElementById('${id}').showModal()`;

export const ProgressBar = (p: { value: number; tone?: 'warning' | 'danger'; label: string }) => (
  <div class="h-1.5 w-full overflow-hidden rounded-full bg-background" role="progressbar" aria-label={p.label} aria-valuenow={Math.round(p.value)} aria-valuemin={0} aria-valuemax={100}>
    <div class={`h-full rounded-full ${p.tone === 'danger' ? 'bg-rose-500' : p.tone === 'warning' ? 'bg-amber-500' : 'bg-primary'}`} style={`width:${Math.min(100, Math.max(0, p.value))}%`}></div>
  </div>
);

export const REGION_SHADES = ['#99d5cd', '#3fa79c', '#0f766e'];

export const Chart = (p: { id: string; options: Record<string, unknown>; height?: number }) => {
  const base = {
    chart: { fontFamily: 'Inter Variable, ui-sans-serif, system-ui', toolbar: { show: false }, animations: { enabled: false }, height: p.height ?? 280, ...(p.options.chart as object) },
    colors: ['#0f766e'],
    grid: { borderColor: '#ededf0', strokeDashArray: 0, padding: { left: 4, right: 4 } },
    dataLabels: { enabled: false },
    legend: { position: 'top', horizontalAlign: 'left', fontSize: '13px', markers: { size: 5 } },
    tooltip: { theme: 'light' },
    xaxis: { axisBorder: { show: false }, axisTicks: { show: false }, labels: { style: { colors: '#707070', fontSize: '12px' } } },
    yaxis: { labels: { style: { colors: '#707070', fontSize: '12px' } } },
  };
  const options = { ...base, ...p.options, chart: base.chart, xaxis: { ...base.xaxis, ...(p.options.xaxis as object) } };
  return (
    <>
      <div id={p.id} style={`min-height:${p.height ?? 280}px`}></div>
      <script>{raw(`new ApexCharts(document.getElementById(${JSON.stringify(p.id)}), ${JSON.stringify(options).replaceAll('<', '\\u003c')}).render();`)}</script>
    </>
  );
};

export const Dropzone = (p: { id: string; name: string; accept: string; hint: string; maxBytes: number; maxFiles: number }) => (
  <div class="flex flex-col gap-3" data-dropzone data-max-bytes={String(p.maxBytes)} data-max-files={String(p.maxFiles)} data-accept={p.accept}>
    <label for={p.id} class="flex cursor-pointer flex-col items-center rounded-xl border border-dashed border-border-strong bg-background/60 px-6 py-8 text-center transition-colors hover:bg-background data-[over]:border-foreground/40 data-[over]:bg-background" data-drop-area>
      <input id={p.id} name={p.name} type="file" accept={p.accept} multiple class="sr-only" />
      <span class="grid size-10 place-items-center rounded-full bg-surface text-foreground/70"><Icon name="ImagePlus" class="size-5" /></span>
      <p class="mt-3 text-sm font-medium text-foreground [@media(hover:none)]:hidden" data-drop-title>Kéo thả ảnh vào đây</p>
      <p class="mt-1 text-sm text-pretty text-muted">{p.hint}</p>
      <span class="mt-4 inline-flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium"><Icon name="Upload" />Chọn ảnh</span>
    </label>
    <ul class="divide-y divide-border" data-files></ul>
    <p class="hidden text-xs text-red-600" data-error></p>
  </div>
);
