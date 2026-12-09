import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { config } from '../src/config.ts';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = resolve(ROOT, config.storageDir, 'img');
const API = 'https://commons.wikimedia.org/w/api.php';
const UA = 'PeakData-coursework/1.0 (educational project)';
const PER_LABEL = { fresh: 4, rotten: 3 } as const;

type Label = keyof typeof PER_LABEL;
type Fruit = { en: string; slug: string; words: string[]; fresh: string[]; rotten: string[] };

export const FRUITS: Fruit[] = [
  { en: 'Mango', slug: 'mango', words: ['mango'], fresh: ['mango fruit', 'ripe mangoes'], rotten: ['rotten mango', 'mango anthracnose'] },
  { en: 'Durian', slug: 'durian', words: ['durian'], fresh: ['durian fruit', 'durian'], rotten: ['rotten durian', 'durian fruit rot'] },
  { en: 'Dragon fruit', slug: 'dragon-fruit', words: ['dragon', 'pitaya', 'pitahaya', 'hylocereus'], fresh: ['dragon fruit', 'pitaya fruit'], rotten: ['rotten dragon fruit', 'pitaya rot'] },
  { en: 'Banana', slug: 'banana', words: ['banana'], fresh: ['banana fruit', 'bananas bunch'], rotten: ['rotten banana', 'overripe banana'] },
  { en: 'Lychee', slug: 'lychee', words: ['lychee', 'litchi'], fresh: ['lychee fruit', 'litchi chinensis fruit'], rotten: ['rotten lychee', 'litchi rot'] },
  { en: 'Pomelo', slug: 'pomelo', words: ['pomelo', 'pummelo', 'citrus maxima', 'grapefruit'], fresh: ['pomelo fruit', 'citrus maxima fruit'], rotten: ['rotten pomelo', 'rotten grapefruit'] },
  { en: 'Strawberry', slug: 'strawberry', words: ['strawberr'], fresh: ['strawberry fruit', 'strawberries'], rotten: ['rotten strawberry', 'mouldy strawberries', 'botrytis strawberry'] },
  { en: 'Orange', slug: 'orange', words: ['orange'], fresh: ['orange fruit citrus', 'oranges fruit'], rotten: ['rotten orange', 'mouldy orange', 'penicillium orange'] },
];

const SPOIL = ['rotten', 'rot', 'mould', 'mold', 'moldy', 'mouldy', 'decay', 'spoil', 'overripe', 'botrytis', 'penicillium', 'anthracnose'];
const OPEN_LICENSE = /^(cc|public domain|pd)/i;

export type ImageEntry = { fruit_en: string; label: Label; file: string; source: string; author: string; license: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: URL | string) {
  for (let attempt = 1; ; attempt++) {
    await sleep(1500);
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.status !== 429 && res.status < 500) return res;
    if (attempt === 6) return res;
    await sleep(Number(res.headers.get('retry-after') ?? 0) * 1000 || attempt * 5000);
  }
}

const strip = (html: string) => html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

async function search(query: string) {
  const url = new URL(API);
  Object.entries({
    action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrlimit: '30',
    gsrsearch: `${query} filetype:bitmap`, prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: '800',
  }).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await get(url);
  if (!res.ok) throw new Error(`commons search ${res.status}`);
  const body = (await res.json()) as { query?: { pages?: Record<string, any> } };
  return Object.values(body.query?.pages ?? {}).sort((a, b) => a.index - b.index);
}

async function collect(fruit: Fruit, label: Label, taken: Set<string>) {
  const picked: { title: string; thumb: string; source: string; author: string; license: string }[] = [];
  for (const query of fruit[label]) {
    for (const page of await search(query)) {
      if (picked.length >= PER_LABEL[label]) return picked;
      const info = page.imageinfo?.[0];
      const title = String(page.title ?? '').toLowerCase();
      const meta = info?.extmetadata ?? {};
      const license = strip(meta.LicenseShortName?.value ?? '');
      if (!info?.thumburl || !/image\/(jpeg|png)/.test(info.mime) || taken.has(page.title)) continue;
      if (!fruit.words.some((w) => title.includes(w))) continue;
      const spoiled = SPOIL.some((w) => title.includes(w));
      if ((label === 'rotten') !== spoiled) continue;
      if (!OPEN_LICENSE.test(license)) continue;
      taken.add(page.title);
      picked.push({ title: page.title, thumb: info.thumburl, source: info.descriptionurl, author: strip(meta.Artist?.value ?? 'Unknown').slice(0, 120), license });
    }
  }
  return picked;
}

async function download(url: string, target: string) {
  const res = await get(url);
  if (!res.ok) throw new Error(`download ${res.status} ${url}`);
  writeFileSync(target, Buffer.from(await res.arrayBuffer()));
}

const manifestPath = join(OUT, 'manifest.json');
export const readManifest = (): ImageEntry[] => (existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : []);

if (import.meta.main) {
  const manifest: ImageEntry[] = [];
  const taken = new Set<string>();
  for (const fruit of FRUITS) {
    mkdirSync(join(OUT, fruit.slug), { recursive: true });
    for (const label of Object.keys(PER_LABEL) as Label[]) {
      const picked = await collect(fruit, label, taken);
      for (const [i, p] of picked.entries()) {
        const ext = p.thumb.toLowerCase().includes('.png') ? 'png' : 'jpg';
        const rel = `img/${fruit.slug}/${label}-${i + 1}.${ext}`;
        await download(p.thumb, resolve(ROOT, config.storageDir, rel));
        manifest.push({ fruit_en: fruit.en, label, file: rel, source: p.source, author: p.author, license: p.license });
      }
      console.log(`${fruit.en.padEnd(13)} ${label.padEnd(6)} ${picked.length}/${PER_LABEL[label]}`);
    }
  }
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`saved ${manifest.length} images to ${OUT}`);
}
