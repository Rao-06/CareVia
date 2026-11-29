/**
 * Loads the app's TypeScript source files in plain Node for logic tests,
 * without a bundler or a test framework. Each file is transpiled with the
 * project's own TypeScript compiler and run as CommonJS.
 *
 * Two styles:
 * - loadWithDeps(file, deps): every import must be listed in `deps` (fully isolated unit tests).
 * - createLoader({ stubs }): resolves '@/…' and relative imports automatically;
 *   packages must be listed in `stubs` (device-only modules such as expo-secure-store).
 *
 * Tests run from the mobile/ folder: `npm test`.
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const ts = require(path.join(root, 'node_modules', 'typescript'));

const compilerOptions = { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX };

function run(file, req, m = { exports: {} }) {
  const source = fs.readFileSync(path.resolve(root, file), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions, fileName: file }).outputText;
  new Function('require', 'module', 'exports', 'process', js)(req, m, m.exports, process);
  return m.exports;
}

function loadWithDeps(file, deps) {
  return run(file, (id) => {
    if (!(id in deps)) throw new Error(`missing dep ${id} (imported by ${file})`);
    return deps[id];
  });
}

function createLoader({ stubs = {} } = {}) {
  const cache = new Map();

  function resolve(spec, fromDir = root) {
    const base = spec.startsWith('@/') ? path.join(root, 'src', spec.slice(2)) : path.resolve(fromDir, spec);
    for (const candidate of [base, base + '.ts', base + '.tsx', path.join(base, 'index.ts')]) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
    throw new Error(`cannot resolve ${spec} from ${fromDir}`);
  }

  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const m = { exports: {} };
    cache.set(file, m);
    run(
      file,
      (spec) => {
        if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolve(spec, path.dirname(file)));
        if (spec in stubs) return stubs[spec];
        throw new Error(`unexpected package import ${spec} in ${path.relative(root, file)} — add a stub`);
      },
      m,
    );
    return m.exports;
  }

  return { load, resolve, mod: (spec) => load(resolve(spec)) };
}

/** Makes the development-preview services answer instantly instead of after a simulated delay. */
function instantTimers() {
  const original = global.setTimeout;
  global.setTimeout = (fn) => original(fn, 0);
}

module.exports = { root, ts, loadWithDeps, createLoader, instantTimers };
