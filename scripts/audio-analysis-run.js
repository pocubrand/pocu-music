'use strict';

const fs = require('node:fs');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { analyzePcm } = require('./audio-analysis');

const LIBRARY = path.resolve(__dirname, '../audio/library.json');
const FFMPEG = process.env.FFMPEG_PATH || (process.platform === 'win32' ? 'C:\\Program Files\\FFmpeg\\ffmpeg.exe' : 'ffmpeg');
const SAMPLE_SECONDS = Math.max(8, Math.min(30, Number(process.env.POCU_AUDIO_SAMPLE_SECONDS) || 20));
const SAMPLE_RATE = 11025;
const LIMIT = Math.max(1, Number(process.env.POCU_AUDIO_LIMIT) || Infinity);
const OFFSET = Math.max(0, Number(process.env.POCU_AUDIO_OFFSET) || 0);
const CONCURRENCY = Math.max(1, Math.min(3, Number(process.env.POCU_AUDIO_CONCURRENCY) || 2));
const APPLY = process.argv.includes('--apply');
const REFRESH = process.argv.includes('--refresh');
const ANALYSIS_VERSION = 7;

function decode(url) {
  return new Promise(resolve => {
    const args = [
      '-hide_banner', '-nostdin', '-loglevel', 'error',
      '-t', String(SAMPLE_SECONDS), '-i', url,
      '-vn', '-ac', '1', '-ar', String(SAMPLE_RATE),
      '-f', 'f32le', 'pipe:1'
    ];
    const child = spawn(FFMPEG, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = [];
    let stderr = '';
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish({ error: 'decode timeout' });
    }, 35000);
    child.stdout.on('data', chunk => chunks.push(chunk));
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', error => finish({ error: error.message }));
    child.on('close', code => {
      if (code !== 0) return finish({ error: stderr.trim() || 'ffmpeg exit ' + code });
      const buffer = Buffer.concat(chunks);
      const alignedLength = buffer.length - (buffer.length % 4);
      if (alignedLength < SAMPLE_RATE * 3 * 4) return finish({ error: 'decoded audio is too short' });
      const copy = Buffer.from(buffer.subarray(0, alignedLength));
      const samples = new Float32Array(copy.buffer, copy.byteOffset, copy.byteLength / 4);
      finish({ samples: new Float32Array(samples) });
    });
  });
}

async function main() {
  const library = JSON.parse(fs.readFileSync(LIBRARY, 'utf8'));
  const targets = library.filter(track => track.preview && (
    REFRESH || track.audioAnalysisVersion !== ANALYSIS_VERSION || track.energy == null
  )).slice(OFFSET, OFFSET + LIMIT);
  let cursor = 0, completed = 0, failed = 0;
  async function worker() {
    while (cursor < targets.length) {
      const track = targets[cursor++];
      const decoded = await decode(track.preview);
      if (!decoded.samples) {
        failed++;
        console.log('SKIP', track.id, decoded.error);
        continue;
      }
      const result = analyzePcm(decoded.samples, SAMPLE_RATE);
      if (!result.features) {
        failed++;
        console.log('SKIP', track.id, result.error);
        continue;
      }
      if (result.features.bpm == null) delete track.bpm;
      if (result.features.key == null) { delete track.key; delete track.mode; }
      if (result.features.danceability == null) delete track.danceability;
      if (result.features.tempoStability == null) delete track.tempoStability;
      Object.assign(track, result.features, {
        audioAnalysisSeconds: Math.min(SAMPLE_SECONDS, result.diagnostics.durationSeconds),
        audioAnalysisVersion: ANALYSIS_VERSION
      });
      completed++;
      console.log('OK', track.id, track.artist, track.title, JSON.stringify({
        bpm: track.bpm ?? null,
        energy: track.energy,
        danceability: track.danceability ?? null,
        key: track.key ? track.key + ' ' + track.mode : null,
        confidence: track.audioFeatureConfidence,
        diagnostics: result.diagnostics
      }));
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker));
  console.log('SUMMARY', JSON.stringify({
    requested: targets.length, completed, failed, sampleSeconds: SAMPLE_SECONDS,
    concurrency: CONCURRENCY, version: ANALYSIS_VERSION, apply: APPLY
  }));
  if (APPLY && completed) fs.writeFileSync(LIBRARY, JSON.stringify(library, null, 2) + '\n', 'utf8');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
