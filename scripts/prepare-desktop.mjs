/**
 * Prepara o pacote desktop: copia API (build + node_modules) e web (build)
 * para packages/desktop/runtime.
 *
 * better-sqlite3 usa prebuild-install (binário pronto). Para o Electron,
 * precisamos do binário da ABI dele; se prebuild_install falhar (sem VS),
 * tentamos baixar o prebuild da versão Electron via `prebuild-install --runtime electron`.
 *
 * Uso: node scripts/prepare-desktop.mjs
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const apiDir = resolve(root, 'packages/api');
const webDir = resolve(root, 'packages/web');
const desktopDir = resolve(root, 'packages/desktop');
const runtimeDir = resolve(desktopDir, 'runtime');

function requireBuild(path, label) {
  if (!existsSync(path)) {
    console.error(`Build ausente: ${label} (${path}). Rode o build antes.`);
    process.exit(1);
  }
}

console.log('› validando builds…');
requireBuild(resolve(apiDir, 'dist/server.js'), 'API');
requireBuild(resolve(webDir, 'dist/index.html'), 'Web');

console.log('› limpando runtime anterior…');
rmSync(runtimeDir, { recursive: true, force: true });
mkdirSync(runtimeDir, { recursive: true });

console.log('› copiando API…');
cpSync(resolve(apiDir, 'dist'), resolve(runtimeDir, 'api/dist'), { recursive: true });
cpSync(resolve(apiDir, 'drizzle'), resolve(runtimeDir, 'api/drizzle'), { recursive: true });

const apiPkg = JSON.parse(readFileSync(resolve(apiDir, 'package.json'), 'utf8'));
writeFileSync(
  resolve(runtimeDir, 'api/package.json'),
  JSON.stringify({ name: 'comanda-api-runtime', private: true, type: 'module', dependencies: apiPkg.dependencies }, null, 2),
);

console.log('› copiando web…');
cpSync(resolve(webDir, 'dist'), resolve(runtimeDir, 'web'), { recursive: true });

console.log('› instalando dependências de runtime da API…');
execFileSync('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], {
  cwd: resolve(runtimeDir, 'api'),
  stdio: 'inherit',
  shell: true,
});

console.log('› baixando binário do better-sqlite3 para o Electron…');
const electronVersion = JSON.parse(readFileSync(resolve(desktopDir, 'node_modules/electron/package.json'), 'utf8')).version;
try {
  execFileSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['--yes', 'prebuild-install', '--runtime', 'electron', '--target', electronVersion, '--arch', 'x64', '--verbose'],
    { cwd: resolve(runtimeDir, 'api/node_modules/better-sqlite3'), stdio: 'inherit', shell: true },
  );
} catch {
  console.warn('⚠ prebuild do better-sqlite3 para Electron não disponível; o app precisa de Visual Studio Build Tools para compilar.');
  process.exitCode = 1;
}

console.log('✔ runtime pronto em packages/desktop/runtime');
