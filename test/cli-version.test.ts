// =====================================================================
// cli-version · `svginfo -v / --version` 一行诊断指纹(261224)
//
// 钉住 issue 3 的第 4 项: 版本 · 包根真身路径(root=, realpath) · 生效运行时(runtime=) ·
//   仓外解析状态(resolve=ok|fail) —— 一次确认 `svginfo` 是否最新 / 指向哪份包 /
//   仓外裸包名解析是否可用, 省掉 which / readlink / 翻 dist/cli.js 的多步往返。
// 断言只认动态真值(package.json / realpath / process.versions), 不写死本机路径与版本号。
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = realpathSync(join(import.meta.dir, '..'));
const CLI_SRC = join(ROOT, 'scripts', 'cli.ts');
const CLI_BIN = join(ROOT, 'dist', 'scripts', 'cli.js');
const BUILT = existsSync(join(ROOT, 'dist', 'src', 'index.js'));
const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string };
const BUN_VER = (process.versions as unknown as Record<string, string | undefined>).bun ?? '';

const NODE_PROBE = spawnSync('node', ['--version'], { encoding: 'utf8' });
const NODE_OK = NODE_PROBE.status === 0;
const NODE_VER = NODE_OK ? NODE_PROBE.stdout.trim().replace(/^v/, '') : '';
const [NODE_MAJ, NODE_MIN] = NODE_VER.split('.').map(Number);
const NODE_HOOKS_OK = NODE_OK && (NODE_MAJ > 20 || (NODE_MAJ === 20 && NODE_MIN >= 6));

/** 源码态(`bun run scripts/cli.ts`) */
const runSrc = (args: string[]) =>
  spawnSync(process.execPath, ['run', CLI_SRC, ...args], { cwd: ROOT, encoding: 'utf8' });

describe('svginfo --version · 一行诊断指纹', () => {
  it('-v / --version 单行输出, 四字段齐全(版本 · 包根 · 运行时 · 仓外解析)', () => {
    const r = runSrc(['--version']);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stderr).toBe('');
    const lines = r.stdout.trimEnd().split('\n');
    expect(lines).toHaveLength(1);
    const line = lines[0];
    expect(line).toContain(PKG.version);
    expect(line).toContain(`root=${ROOT}`);              // 动态 realpath, 不写死本机路径
    expect(line).toMatch(/runtime=(bun \d+\.\d+\.\d+|node v\d+\.\d+\.\d+ \([^)]*\))/);
    expect(line).toMatch(/resolve=(ok|fail)\([^)]*\)/);
    expect(line.split(' · '), '四段以 ` · ` 分隔, 方便按字段 grep').toHaveLength(4);
    if (BUN_VER) expect(line).toContain(`runtime=bun ${BUN_VER}`);
  });

  it('-v 与 --version 输出一致, 不掺别的行', () => {
    const a = runSrc(['-v']);
    const b = runSrc(['--version']);
    expect(a.status).toBe(0);
    expect(a.stdout).toBe(b.stdout);
  });

  it.skipIf(!BUILT)('构建后: 仓外解析状态 ok(映射产物在位), 机制随宿主标明', () => {
    const r = runSrc(['--version']);
    expect(r.status, r.stderr).toBe(0);
    if (BUN_VER) expect(r.stdout).toContain('resolve=ok(bun NODE_PATH 镜像)');
  });

  it.skipIf(!BUILT || !NODE_OK)('产物态用 node 跑: 包根 realpath 同源, runtime 报 node 版本 + 剥离档', () => {
    const r = spawnSync('node', [CLI_BIN, '--version'], { cwd: ROOT, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    const lines = r.stdout.trimEnd().split('\n');
    expect(lines).toHaveLength(1);
    const line = lines[0];
    expect(line).toContain(PKG.version);
    expect(line).toContain(`root=${ROOT}`);
    expect(line).toContain(`runtime=node v${NODE_VER} (`);
    expect(line).toMatch(/strip-types (默认|已带 --experimental-strip-types|需 --experimental-strip-types|不可用)/);
    if (NODE_HOOKS_OK) expect(line).toContain('resolve=ok(node resolve 钩子)');
  });

  it.skipIf(!BUILT || !NODE_OK)('经 symlink 入口在仓外跑(全局 link / npm 安装形态): root 仍报包根真身 realpath', () => {
    const dir = mkdtempSync(join(tmpdir(), 'svginfo-version-link-'));
    try {
      const link = join(dir, 'svginfo.js');
      symlinkSync(CLI_BIN, link);
      const r = spawnSync('node', [link, '--version'], { cwd: dir, encoding: 'utf8' });
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).toContain(`root=${ROOT}`);      // 不是 symlink 所在目录, 也不是字面路径
      expect(r.stdout).toContain(`runtime=node v${NODE_VER} (`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('--help 说明 --version 四字段的含义', () => {
    const r = runSrc(['--help']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('--version 一行诊断指纹');
    expect(r.stdout).toContain('包根真身路径(root=)');
    expect(r.stdout).toContain('仓外解析状态(resolve=ok|fail)');
  });
});
