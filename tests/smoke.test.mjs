// End to end: build the pages from a clean tree and check what ships.
import { test } from 'node:test';
import assert from 'node:assert';
import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { build, buildDemo } from '../scripts/build.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tree = () => {
  const root = mkdtempSync(join(tmpdir(), 'gt-'));
  cpSync(join(ROOT, 'src'), join(root, 'src'), { recursive: true });
  return root;
};

test('builds one self-contained page that parses', () => {
  const html = readFileSync(build(tree()), 'utf8');
  assert.match(html, /<title>Guitar Tuner<\/title>/);
  assert.ok(!html.includes('/*STYLE*/') && !html.includes('/*SCRIPT*/'));
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=|@import|url\(\s*['"]?https?:|\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon/i, 'nothing loaded, nothing sent');
  assert.doesNotMatch(html, /\bimport\s|\bexport\s/, 'modules were bundled');
  assert.doesNotMatch(html, /sprint-public/i);
  assert.doesNotMatch(html, /function demoSource|function pluck/, 'the made-up strings stay out of the real page');
  new vm.Script(html.match(/<script>([\s\S]*)<\/script>/)[1]);
});

test('the homepage demo page is built from this source', () => {
  assert.equal(readFileSync(join(ROOT, 'demo/tile.html'), 'utf8'), readFileSync(buildDemo(tree()), 'utf8'), 'run node scripts/build.mjs');
});
