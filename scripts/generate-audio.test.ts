import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildManifest, generateAudio, type Manifest } from './generate-audio';

const TOLERANCE_MS = 50;

function probeMs(file: string): number {
  const result = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
    encoding: 'utf8',
  });
  if (result.status !== 0) throw new Error(`ffprobe falhou em ${file}: ${result.stderr || result.error}`);
  return Math.round(Number(result.stdout.trim()) * 1000);
}

function expectMatchesProbe(dir: string, manifest: Manifest) {
  for (const track of manifest.tracks) {
    for (const file of track.files) {
      expect(Math.abs(probeMs(join(dir, file)) - track.durationMs), `${file} difere do manifest`).toBeLessThanOrEqual(
        TOLERANCE_MS,
      );
    }
  }
}

describe('áudios fictícios do seed', () => {
  let tmp: string;
  beforeAll(() => {
    // Sem ffprobe o teste falha alto: pular em silêncio esconderia um manifest errado.
    if (spawnSync('ffprobe', ['-version']).status !== 0) {
      throw new Error('ffprobe não encontrado: instale o ffmpeg (ffmpeg e ffprobe) para rodar este teste.');
    }
    tmp = mkdtempSync(join(tmpdir(), 'audio-'));
  });
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  it('o manifest versionado bate com a duração real dos arquivos versionados', () => {
    const manifest: Manifest = JSON.parse(readFileSync('seed/audio/manifest.json', 'utf8'));
    expect(manifest.tracks.length).toBeGreaterThan(0);
    expectMatchesProbe('seed/audio', manifest);
  });

  it('o gerador reproduz o manifest versionado e arquivos com a duração dele', () => {
    const generated = generateAudio(tmp);
    expect(generated).toEqual(JSON.parse(readFileSync('seed/audio/manifest.json', 'utf8')));
    expectMatchesProbe(tmp, generated);
    // O ffmpeg roda de verdade: com a máquina ocupada passa dos 5 s padrão.
  }, 30_000);

  it('cada bloco cabe na faixa e os blocos não se sobrepõem', () => {
    for (const track of buildManifest().tracks) {
      let previousEnd = -1;
      for (const block of track.blocks) {
        expect(block.startMs).toBeGreaterThan(previousEnd);
        expect(block.endMs).toBeGreaterThan(block.startMs);
        previousEnd = block.endMs;
      }
      expect(previousEnd).toBeLessThanOrEqual(track.durationMs);
    }
  });
});
