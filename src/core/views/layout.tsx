import type { Child } from 'hono/jsx';
import { Combobox, Icon } from './ui.js';

// Cloudflare caches these files for hours: a new URL per restart makes a deploy show up at once
const VERSION = Date.now().toString(36);

type NavItem = { href: string; label: string; icon: Parameters<typeof Icon>[0]['name'] };

const NAV: { label?: string; items: NavItem[] }[] = [
  {
    items: [
      { href: '/', label: 'Tổng quan', icon: 'LayoutDashboard' },
      { href: '/batches', label: 'Lô hàng', icon: 'Package' },
      { href: '/inventory', label: 'Kho & tồn', icon: 'Warehouse' },
      { href: '/orders', label: 'Đơn hàng', icon: 'ReceiptText' },
      { href: '/shipments', label: 'Vận chuyển', icon: 'Truck' },
    ],
  },
  {
    label: 'Giám sát',
    items: [
      { href: '/sensors', label: 'Cảm biến kho', icon: 'Thermometer' },
      { href: '/reviews', label: 'Đánh giá', icon: 'MessageSquareText' },
    ],
  },
  { label: 'Hệ thống', items: [{ href: '/ops', label: 'Hệ phân tán', icon: 'Network' }] },
];

const isActive = (href: string, path: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`) || (href === '/batches' && path.startsWith('/trace')));

function Sidebar(p: { path: string }) {
  return (
    <aside class="fixed inset-y-0 left-0 z-40 flex w-60 -translate-x-full flex-col bg-surface shadow-modal transition-transform duration-[350ms] ease-[cubic-bezier(0.32,0.72,0,1)] peer-checked:translate-x-0 peer-checked:duration-500 lg:sticky lg:h-dvh lg:translate-x-0 lg:shadow-none motion-reduce:transition-none">
      <div class="flex h-16 shrink-0 items-center gap-2.5 border-b border-border px-5">
        <span class="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground"><Icon name="Citrus" class="size-[18px]" /></span>
        <span class="text-base font-semibold">PeakData</span>
      </div>
      <nav class="flex flex-1 flex-col overflow-y-auto px-3 py-3" aria-label="Điều hướng chính">
        {NAV.map((g) => (
          <div class="mt-4 flex flex-col gap-1 first:mt-0">
            {g.label && <span class="flex h-8 items-center px-3 text-xs font-medium tracking-wide text-muted uppercase">{g.label}</span>}
            {g.items.map((it) => {
              const on = isActive(it.href, p.path);
              return (
                <a href={it.href} aria-current={on ? 'page' : undefined} class={`flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm transition-colors ${on ? 'bg-secondary font-medium text-foreground' : 'text-foreground/70 hover:bg-item-hover hover:text-foreground'}`}>
                  <Icon name={it.icon} />
                  {it.label}
                </a>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
}

function LotSearch() {
  return (
    <form method="get" action="/trace" role="search" class="w-full max-w-sm">
      <label for="lot-search" class="sr-only">Tra mã lô</label>
      <Combobox id="lot-search" name="code" source="/lookup/batches" placeholder="Tra mã lô" compact submitOnPick />
    </form>
  );
}

export type PageOpts = { parent?: { href: string; label: string } };

export function Layout(props: { title: string; path: string; opts?: PageOpts; children: Child }) {
  const parent = props.opts?.parent;
  return (
    <html lang="vi">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title} · PeakData</title>
        <link rel="stylesheet" href="/vendor/inter/index.css" />
        <link rel="stylesheet" href="/vendor/leaflet/leaflet.css" />
        <link rel="stylesheet" href={`/assets/app.css?v=${VERSION}`} />
        <script src="/vendor/htmx/htmx.min.js"></script>
        <script src="/vendor/htmx-sse/sse.js"></script>
        <script src="/vendor/apexcharts/apexcharts.min.js"></script>
        <script src="/vendor/leaflet/leaflet.js"></script>
        <script type="module" src={`/client/ui.js?v=${VERSION}`}></script>
      </head>
      <body hx-boost="true" class="bg-background font-sans text-sm text-foreground">
        <div class="flex min-h-dvh">
          <input id="nav-toggle" type="checkbox" class="peer sr-only" tabindex={-1} aria-hidden="true" />
          <label for="nav-toggle" class="pointer-events-none fixed inset-0 z-30 bg-black/15 opacity-0 transition-opacity duration-[350ms] ease-[cubic-bezier(0.32,0.72,0,1)] peer-checked:pointer-events-auto peer-checked:opacity-100 peer-checked:duration-500 lg:hidden" aria-hidden="true"></label>
          <Sidebar path={props.path} />
          <div class="flex min-w-0 flex-1 flex-col">
            <header class="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 border-b border-border bg-surface px-4 sm:px-6">
              <label for="nav-toggle" class="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-foreground/80 hover:bg-item-hover lg:hidden" aria-label="Mở menu"><Icon name="Menu" /></label>
              {parent ? (
                <nav aria-label="Đường dẫn" class="min-w-0 flex-1"><a href={parent.href} class="inline-flex h-8 items-center gap-1 text-sm text-muted hover:text-foreground"><Icon name="ChevronLeft" />{parent.label}</a></nav>
              ) : (
                <h1 class="min-w-0 flex-1 truncate text-base font-semibold">{props.title}</h1>
              )}
              <div class="hidden flex-1 justify-end sm:flex"><LotSearch /></div>
            </header>
            <main class="flex-1 p-4 sm:p-6">
              <div class="flex max-w-[1600px] flex-col gap-4 sm:gap-6">{props.children}</div>
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}

export const page = (title: string, path: string, body: Child, opts?: PageOpts) =>
  '<!doctype html>' + String(<Layout title={title} path={path} opts={opts}>{body}</Layout>);

export const fragment = (body: Child) => String(<>{body}</>);

export const PageHeader = (p: { title: Child; meta?: Child; actions?: Child }) => (
  <header class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
    <div class="min-w-0 flex-1">
      <h1 class="text-lg font-semibold text-balance">{p.title}</h1>
      {p.meta && <div class="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted">{p.meta}</div>}
    </div>
    {p.actions && <div class="flex shrink-0 flex-wrap gap-2">{p.actions}</div>}
  </header>
);
