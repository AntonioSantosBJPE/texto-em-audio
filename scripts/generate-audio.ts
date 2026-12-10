import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { waveformPeaks } from '../src/domain/audio';

// Áudios fictícios do seed: um bloco de tom por frase, separados por silêncio, com durações conhecidas.
// Os tempos do manifest vêm desta tabela (não de medição), e o teste os confere com o ffprobe.
// Nada de voz nem de áudio de terceiros (direitos autorais).
type Track = { id: string; blocksMs: number[]; gapMs: number; toneHz: number };

export const TRACKS: Track[] = [
  { id: 'exemplo-1', blocksMs: [1200, 1800, 1500, 2000], gapMs: 600, toneHz: 440 },
  { id: 'exemplo-2', blocksMs: [1000, 1400, 1100, 1700, 1300], gapMs: 500, toneHz: 523 },
  { id: 'exemplo-3', blocksMs: [2200, 1600, 1900], gapMs: 800, toneHz: 349 },
];

const SAMPLE_RATE = 44_100;
const FORMATS = [
  { ext: 'mp3', codec: ['-c:a', 'libmp3lame', '-b:a', '32k'] },
  { ext: 'm4a', codec: ['-c:a', 'aac', '-b:a', '32k'] },
] as const;

export type Manifest = {
  tracks: {
    id: string;
    files: string[];
    durationMs: number;
    blocks: { index: number; startMs: number; endMs: number }[];
    // Onda do áudio (1.000 inteiros de 0 a 100), calculada da linha do tempo conhecida: sem decodificar o arquivo,
    // que dependeria da versão do encoder. O seed grava estes pontos junto do áudio.
    peaks: number[];
  }[];
};

// Tom em cada bloco e silêncio entre eles, amostra a amostra (a 44,1 kHz), como o ffmpeg monta o arquivo.
function trackPeaks(track: Track, durationMs: number, blocks: { startMs: number; endMs: number }[]): number[] {
  const samples = new Float32Array(Math.round((durationMs * SAMPLE_RATE) / 1000));
  blocks.forEach((block, index) => {
    const hz = track.toneHz + index * 40;
    const from = Math.round((block.startMs * SAMPLE_RATE) / 1000);
    const to = Math.min(samples.length, Math.round((block.endMs * SAMPLE_RATE) / 1000));
    for (let i = from; i < to; i++) samples[i] = Math.sin((2 * Math.PI * hz * (i - from)) / SAMPLE_RATE);
  });
  return waveformPeaks([samples]);
}

export function buildManifest(): Manifest {
  return {
    tracks: TRACKS.map((track) => {
      let cursor = 0;
      const blocks = track.blocksMs.map((length, index) => {
        const block = { index, startMs: cursor, endMs: cursor + length };
        cursor += length + track.gapMs;
        return block;
      });
      const durationMs = cursor - track.gapMs;
      return {
        id: track.id,
        files: FORMATS.map((format) => `${track.id}.${format.ext}`),
        durationMs,
        blocks,
        peaks: trackPeaks(track, durationMs, blocks),
      };
    }),
  };
}

function ffmpegArgs(track: Track, codec: readonly string[], output: string): string[] {
  const inputs: string[] = [];
  const labels: string[] = [];
  track.blocksMs.forEach((length, index) => {
    if (index > 0) {
      inputs.push('-f', 'lavfi', '-i', `anullsrc=r=${SAMPLE_RATE}:cl=mono:d=${track.gapMs / 1000}`);
      labels.push(`[${inputs.filter((arg) => arg === '-i').length - 1}:a]`);
    }
    inputs.push('-f', 'lavfi', '-i', `sine=f=${track.toneHz + index * 40}:r=${SAMPLE_RATE}:d=${length / 1000}`);
    labels.push(`[${inputs.filter((arg) => arg === '-i').length - 1}:a]`);
  });
  return [
    '-y',
    '-loglevel',
    'error',
    ...inputs,
    '-filter_complex',
    `${labels.join('')}concat=n=${labels.length}:v=0:a=1,volume=0.4[out]`,
    '-map',
    '[out]',
    '-ac',
    '1',
    ...codec,
    output,
  ];
}

export function generateAudio(outDir: string): Manifest {
  mkdirSync(outDir, { recursive: true });
  for (const track of TRACKS) {
    for (const format of FORMATS) {
      const result = spawnSync('ffmpeg', ffmpegArgs(track, format.codec, join(outDir, `${track.id}.${format.ext}`)), {
        encoding: 'utf8',
      });
      if (result.error)
        throw new Error('ffmpeg não encontrado: instale o ffmpeg para gerar os áudios.', { cause: result.error });
      if (result.status !== 0) throw new Error(`ffmpeg falhou em ${track.id}.${format.ext}:\n${result.stderr}`);
    }
  }
  const manifest = buildManifest();
  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

if (import.meta.main) {
  const outDir = process.argv[2] ?? 'seed/audio';
  const manifest = generateAudio(outDir);
  process.stdout.write(`${manifest.tracks.length * FORMATS.length} arquivos gerados em ${outDir}\n`);
}
