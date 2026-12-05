import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = process.cwd();
const toolRequire = createRequire(process.env.SPROUT_COVERAGE_TOOLS
  ? path.resolve(process.env.SPROUT_COVERAGE_TOOLS, 'package.json')
  : new URL('../tools/coverage-tooling/package.json', import.meta.url));
const ts = toolRequire('typescript');
const { createInstrumenter } = toolRequire('istanbul-lib-instrument');
const { createCoverageMap } = toolRequire('istanbul-lib-coverage');
assert.equal(ts.version, '5.9.3');
assert.equal(toolRequire('istanbul-lib-instrument/package.json').version, '6.0.3');
assert.equal(toolRequire('istanbul-lib-coverage/package.json').version, '3.2.2');

const coverageDir = path.join(root, 'coverage');
fs.mkdirSync(coverageDir, { recursive: true });
const scratch = fs.mkdtempSync(path.join(coverageDir, 'sprout-'));
const cwd = path.join(scratch, 'app');
const compiled = path.join(scratch, 'compiled');
const receipt = path.join(scratch, 'browser.ndjson');
const files = ['src/game.ts', 'src/main.ts', 'src/scene.ts'];
const map = createCoverageMap({});
const transpileOptions = { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
}};
const read = (file) => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
function run(args, currentDir = root, env = process.env) {
  const job = spawnSync(process.execPath, args, { cwd: currentDir, env, encoding: 'utf8', timeout: 120000 });
  if (job.error) throw job.error;
  assert.equal(job.status, 0, `${args.join(' ')} failed:\n${job.stdout}\n${job.stderr}`);
  return job.stdout;
}
for (const directory of ['src', 'tests', 'public']) {
  fs.mkdirSync(path.join(cwd, directory), { recursive: true });
}
for (const file of ['index.html', 'package.json', 'vite.config.js', 'src/style.css', 'public/favicon.svg', 'tests/game.test.js', 'tests/farm-browser.mjs']) {
  fs.copyFileSync(file, path.join(cwd, file));
}
// Resolve Vite's types against the app's installed node_modules. An existing verified
// tooling root can provide just the pinned compiler and coverage libraries.
run([toolRequire.resolve('typescript/lib/tsc'), '-p', 'tsconfig.json', '--outDir', compiled]);
assert.deepEqual(fs.readdirSync('src').filter((file) => file.endsWith('.ts') && !file.endsWith('.d.ts')).map((file) => `src/${file}`), files);
for (const sourcePath of files) {
  const js = sourcePath.replace(/\.ts$/, '.js');
  assert.equal(read(js), read(path.join(compiled, path.basename(js))), `${js} is stale`);
  const instrumenter = createInstrumenter({
    esModules: true,
    coverageGlobalScope: 'globalThis',
    coverageGlobalScopeFunc: false,
    parserPlugins: ['typescript'],
  });
  const instrumentedTypescript = instrumenter.instrumentSync(read(sourcePath), sourcePath);
  map.addFileCoverage(instrumenter.lastFileCoverage());
  fs.writeFileSync(path.join(cwd, js), ts.transpileModule(instrumentedTypescript, transpileOptions).outputText);
}

const engineReceipt = path.join(scratch, 'engine.json');
fs.writeFileSync(path.join(cwd, 'engine.mjs'), `import './tests/game.test.js';
import fs from 'node:fs';
process.on('exit', () => fs.writeFileSync(${JSON.stringify(engineReceipt)}, JSON.stringify(globalThis.__coverage__)));
`);
const engine = run(['engine.mjs'], cwd);
map.merge(JSON.parse(read(engineReceipt)));
const browser = run(['--test', '--test-timeout=50000', 'tests/farm-browser.mjs'], cwd, {
  ...process.env, SPROUT_COVERAGE_COUNTERS: receipt,
});
const coverageSnapshots = read(receipt).trim().split('\n').map(JSON.parse);
assert.ok(coverageSnapshots.length >= 8, 'Expected snapshots both before reloads and at teardown');
for (const coverage of coverageSnapshots) for (const key of Object.keys(coverage)) assert.ok(files.includes(key), key);
for (const coverage of coverageSnapshots) map.merge(coverage);

const status = {
  sourceCommit: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout?.trim() || null,
  method: 'Istanbul authored TypeScript line and branch coverage; engine and sandboxed Playwright counters merged',
  scope: files,
  engine: engine.trim().split(/\r?\n/).slice(-8),
  browser: browser.trim().split(/\r?\n/).slice(-8),
  summary: map.getCoverageSummary().data,
  files: Object.fromEntries(files.map((file) => [file, map.fileCoverageFor(file).toSummary().data])),
};
fs.writeFileSync(path.join(scratch, 'summary.json'), JSON.stringify(status, null, 2) + '\n');
console.log(JSON.stringify(status, null, 2));
