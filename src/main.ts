import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { AppModule } from './app.module.js';
import { config } from './config.js';
import { STORAGE_ROOT } from './core/storage/storage.service.js';

const require = createRequire(import.meta.url);
const pkgDir = (name: string) => dirname(require.resolve(`${name}/package.json`));

const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.enableShutdownHooks();
app.useStaticAssets(resolve('public'), { prefix: '/assets' });
app.useStaticAssets(resolve('dist/client'), { prefix: '/client' });
app.useStaticAssets(STORAGE_ROOT, { prefix: '/files' });
app.useStaticAssets(join(pkgDir('htmx.org'), 'dist'), { prefix: '/vendor/htmx' });
app.useStaticAssets(pkgDir('htmx-ext-sse'), { prefix: '/vendor/htmx-sse' });
app.useStaticAssets(join(pkgDir('apexcharts'), 'dist'), { prefix: '/vendor/apexcharts' });
app.useStaticAssets(join(pkgDir('leaflet'), 'dist'), { prefix: '/vendor/leaflet' });
app.useStaticAssets(pkgDir('@fontsource-variable/inter'), { prefix: '/vendor/inter' });
await app.listen(config.port, '127.0.0.1');
console.log(`PeakData on http://127.0.0.1:${config.port}`);
