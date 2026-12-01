import { expect, it } from 'bun:test';
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildSwarmEngine } from './owned-install.ts';

const crate = join(import.meta.dir, '..', 'swarm-engine');
// a test home without a rustup toolchain has a cargo that cannot run
const cargoRuns = Bun.which('cargo') !== null && Bun.spawnSync(['cargo', '--version'], { stdout: 'ignore', stderr: 'ignore' }).exitCode === 0;

it('answers false and builds nothing where the install has no engine source', () => {
  const root = mkdtempSync(join(tmpdir(), 'tw-engine-install-'));
  try { expect(buildSwarmEngine(root)).toBe(false); expect(readdirSync(root)).toEqual([]); } finally { rmSync(root, { recursive: true, force: true }); }
});

it.skipIf(!cargoRuns)('leaves only the engine binary, where the server looks for it', () => {
  const root = mkdtempSync(join(tmpdir(), 'tw-engine-install-'));
  try {
    for (const name of ['Cargo.toml', 'Cargo.lock', 'src']) cpSync(join(crate, name), join(root, 'swarm-engine', name), { recursive: true });
    expect(buildSwarmEngine(root)).toBe(true);
    expect(existsSync(join(root, 'swarm-engine', 'target', 'release', 'tw-swarm'))).toBe(true);
    expect(readdirSync(join(root, 'swarm-engine', 'target'))).toEqual(['release']);
    expect(readdirSync(join(root, 'swarm-engine', 'target', 'release'))).toEqual(['tw-swarm']);
  } finally { rmSync(root, { recursive: true, force: true }); }
}, 300_000);
