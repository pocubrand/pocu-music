const fs = require('node:fs');
const { spawn } = require('node:child_process');
const path = require('node:path');

const LIBRARY = path.resolve(__dirname, '../audio/library.json');
const FFMPEG = process.env.FFMPEG_PATH || (process.platform === 'win32' ? 'C:\\Program Files\\FFmpeg\\ffmpeg.exe' : 'ffmpeg');
const SAMPLE_SECONDS = Math.max(5, Math.min(30, Number(process.env.POCU_AUDIO_SAMPLE_SECONDS) || 12));
const LIMIT = Math.max(1, Number(process.env.POCU_AUDIO_LIMIT) || Infinity);
const CONCURRENCY = Math.max(1, Math.min(4, Number(process.env.POCU_AUDIO_CONCURRENCY) || 3));
const APPLY = process.argv.includes('--apply');
const REFRESH = process.argv.includes('--refresh');
const FIELDS = ['centroid', 'spread', 'flatness', 'entropy', 'flux', 'rolloff'];
const FIELD_MAP = {
  centroid: 'spectralCentroid',
  spread: 'spectralSpread',
  flatness: 'spectralFlatness',
  entropy: 'spectralEntropy',
  flux: 'spectralFlux',
  rolloff: 'spectralRolloff'
};

function analyze(url) {
  return new Promise(resolve => {
    const args = [
      '-hide_banner', '-nostdin', '-loglevel', 'info',
      '-t', String(SAMPLE_SECONDS), '-i', url,
      '-vn', '-af', 'aspectralstats=measure=all:win_size=2048,ametadata=print:file=-',
      '-f', 'null', process.platform === 'win32' ? 'NUL' : '/dev/null'
    ];
    const child = spawn(FFMPEG, args, { windowsHide: true });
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
      finish({ error: 'timeout' });
    }, 25000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => { stderr += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', error => finish({ error: error.message }));
    child.on('close', code => {
      if (code !== 0) return finish({ error: 'ffmpeg exit ' + code });
      const result = {};
      for (const field of FIELDS) {
        const expression = new RegExp('lavfi\\.aspectralstats\\.\\d+\\.' + field + '=([-+0-9.eE]+)', 'g');
        const values = [...stderr.matchAll(expression)].map(match => Number(match[1])).filter(Number.isFinite);
        if (values.length) result[FIELD_MAP[field]] = values.reduce((sum, value) => sum + value, 0) / values.length;
      }
      finish(Object.keys(result).length ? { features: result } : { error: 'no spectral metadata' });
    });
  });
}

async function main() {
  const library = JSON.parse(fs.readFileSync(LIBRARY, 'utf8'));
  const targets = library.filter(track => track.preview && (REFRESH || !track.spectralCentroid)).slice(0, LIMIT);
  let cursor = 0, completed = 0, failed = 0;
  async function worker() {
    while (cursor < targets.length) {
      const track = targets[cursor++];
      const result = await analyze(track.preview);
      if (result.features) {
        Object.assign(track, result.features, { audioAnalysisSeconds: SAMPLE_SECONDS });
        completed++;
        console.log('OK', track.id, JSON.stringify(result.features));
      } else {
        failed++;
        console.log('SKIP', track.id, result.error);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker));
  console.log('SUMMARY', JSON.stringify({ requested: targets.length, completed, failed, sampleSeconds: SAMPLE_SECONDS, apply: APPLY }));
  if (APPLY && completed) fs.writeFileSync(LIBRARY, JSON.stringify(library, null, 2) + '\n', 'utf8');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
