#!/usr/bin/env node
// Build Guitar Tuner as one self-contained page (CSS and JS inlined, nothing fetched), plus the homepage's demo page.
//   node scripts/build.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makePublic } from './snapshot.mjs';

export const BUILD = {
  src: 'src',
  out: 'dist/guitar-tuner.html',
  modules: ['notes.mjs', 'pitch.mjs', 'settings.mjs', 'ui.mjs'],
  // Only for the homepage's picture and clip: the same page fed made-up strings, since a robot browser has no guitar.
  demo: { out: 'demo/tile.html', modules: ['notes.mjs', 'pitch.mjs', 'settings.mjs', 'synth.mjs', 'demo.mjs', 'ui.mjs'] },
};

// Turns the ES modules into one classic script: drops local imports and `export` keywords, wraps it in a scope.
export function bundle(sources) {
  const body = sources
    .map((s) => s.replace(/^import\s[^;]+from\s+['"]\.\/[^'"]+['"];?\s*$/gm, '').replace(/^export\s+(?=(const|function|let|class)\b)/gm, ''))
    .join('\n');
  return `(() => {\n'use strict';\n${body}\n})();`;
}

function page(root, modules) {
  const src = (f) => readFileSync(join(root, BUILD.src, f), 'utf8');
  const script = bundle(modules.map(src));
  if (script.includes('</script')) throw new Error('script text contains </script');
  return src('page.html').replace('/*STYLE*/', () => src('style.css').trim()).replace('/*SCRIPT*/', () => script);
}

function write(root, rel, html) {
  const out = join(root, rel);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
  return out;
}

export const build = (root) => write(root, BUILD.out, page(root, BUILD.modules));
export const buildDemo = (root) => write(root, BUILD.demo.out, makePublic(page(root, BUILD.demo.modules)));

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  console.log(`built: ${build(root)}`);
  console.log(`demo: ${buildDemo(root)}`);
}
