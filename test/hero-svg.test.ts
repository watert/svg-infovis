// =====================================================================
// hero-svg · README 首图的**字节守卫**(260926 建, 261224 主图改走 examples/gallery/readme-hero.ts)
//
// 为什么值得进 test: README 首图 `assets/hero.svg` 的唯一静默失效方式是内核改了字节而它没重出。
// 字节确定性在这里当守卫用: 文件与生成器的当前导出逐字节一致, 对不上当场红。
//
// 重生命令(hero 过时时跑这一行; 图走 stdout、诊断只走 stderr —— **别 `2>&1`**):
//
//   bun run examples/gallery/readme-hero.ts > assets/hero.svg
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const HERO = join(ROOT, 'assets', 'hero.svg');
const ENTRY = 'examples/gallery/readme-hero.ts';

describe('assets/hero.svg · README 首图的字节守卫', () => {
  it('与 readme-hero 生成器的当前导出逐字节一致(过时了按文件头那一行重出)', () => {
    // 走**文档里那条命令本身**(不是 in-process 复算): 守住的是"照文档跑一遍就能重出这张图"
    const r = spawnSync('bun', ['run', ENTRY], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'buffer' });
    expect(r.status, `bun run ${ENTRY} 退出码 ${r.status}\n${r.stderr.toString('utf8')}`).toBe(0);
    const fresh = r.stdout.toString('utf8');
    expect(fresh.startsWith('<?xml'), 'stdout 不是一张 SVG —— 检查有没有把 stderr 也收进来').toBe(true);
    expect(fresh).toBe(readFileSync(HERO, 'utf8'));
  });

  it('README 首图引的就是它 —— 别让文档指回已退役的 examples/images/', () => {
    const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
    expect(readme).toContain('(assets/hero.svg)');
    expect(readme).not.toContain('examples/images');
  });
});
