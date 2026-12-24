// =====================================================================
// resolve-node · node 宿主的包名解析钩子(260927)
//
// 两个入口, 同一份映射:
//   ① 子进程: `node --experimental-strip-types --import <本文件 URL> <用户场景.ts>`
//      (cli.ts 的 `spawnTs` / `spawnTsStreaming` 给 node 档加上)
//   ② 进程内: CLI 本身跑在 node ≥22.18(`svginfo inspect`)时, cli.ts `await import` 本文件,
//      再 `import` 用户场景 —— 同一进程里也得认 `@watert/svg-infovis` 及其导出子路径。
//
// 机制: node 的 ESM **不认 NODE_PATH**, 所以 bun 那套镜像目录在 node 侧用不上;
//   · node ≥22.15: `module.registerHooks` 同步注册 resolve 钩子(无 loader 线程/竞态)。
//   · node 22.6–22.14: 退回 `module.register(<本文件>?loader=1)`, 同一文件在 loader 线程里
//     导出 `resolve`(参数带 `?loader=1` 时不重复注册, 见文件尾部)。
// =====================================================================

import * as nodeModule from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildResolveMap, findPackageRoot } from './resolve-map.js';

type NextResolve = (specifier: string, context: unknown) => unknown;
type HooksApi = {
  registerHooks?: (hooks: { resolve: (specifier: string, context: unknown, nextResolve: NextResolve) => unknown }) => void;
  register?: (specifier: string | URL, parentURL?: string | URL, options?: unknown) => unknown;
};

const HERE = import.meta.url;
const AS_LOADER = new URL(HERE).searchParams.has('loader');
const MAP = buildResolveMap(findPackageRoot(dirname(fileURLToPath(HERE))));

function syncResolve(specifier: string, context: unknown, nextResolve: NextResolve): unknown {
  const target = MAP.get(specifier);
  if (target) return { url: pathToFileURL(target).href, shortCircuit: true };
  return nextResolve(specifier, context);
}

const api = nodeModule as unknown as HooksApi;
if (!AS_LOADER) {
  if (typeof api.registerHooks === 'function') {
    api.registerHooks({ resolve: syncResolve });
  } else if (typeof api.register === 'function') {
    api.register(new URL(`${HERE}?loader=1`));
  }
}

/** loader 线程的 resolve 钩子(签名与 `module.register` 的 ESM loader 一致) */
export async function resolve(specifier: string, context: unknown, nextResolve: NextResolve): Promise<unknown> {
  return syncResolve(specifier, context, nextResolve);
}
