import fs from "fs";
import path from "path";

const SAMPLE_RATE = 22050;

function writeWav(outPath, samples) {
  const dataSize = samples.byteLength;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);
  Buffer.from(samples.buffer).copy(buffer, 44);
  fs.writeFileSync(outPath, buffer);
  console.log(`Generated ${outPath} (${buffer.length} bytes)`);
}

// Soft-clipping loudness maximizer so RMS volume is VERY loud on phone speakers
function maximize(x, drive = 2.6) {
  return Math.tanh(x * drive) * 0.98;
}

// Bright resonant phone-speaker alarm tone (cuts right through office/pocket noise)
function synthAlarmTone(freq, dt, dur) {
  const attack = Math.min(1, dt / 0.008);
  const release = Math.min(1, (dur - dt) / 0.03);
  const env = attack * release;
  // Blend fundamental + odd/even harmonics in the 1.2-3.5 kHz speaker sweet spot
  const w =
    Math.sin(2 * Math.PI * freq * dt) * 0.58 +
    Math.sin(2 * Math.PI * freq * 1.5 * dt) * 0.22 +
    Math.sin(2 * Math.PI * freq * 2.0 * dt) * 0.28 +
    Math.sin(2 * Math.PI * freq * 3.0 * dt) * 0.12;
  return w * env;
}

// 1. ABSEN MASUK: Urgent, LOUD morning alarm (~5.0s, 3 bursts of rapid crisp high chimes)
function buildMasukWav() {
  const durSec = 5.0;
  const total = Math.floor(SAMPLE_RATE * durSec);
  const pcm = new Int16Array(total);

  const bursts = [0.0, 1.65, 3.3];
  const pattern = [
    { off: 0.0,  freq: 1396.9, dur: 0.16 }, // F6
    { off: 0.19, freq: 1760.0, dur: 0.16 }, // A6
    { off: 0.38, freq: 2093.0, dur: 0.22 }, // C7
    { off: 0.65, freq: 1396.9, dur: 0.16 }, // F6
    { off: 0.84, freq: 1760.0, dur: 0.16 }, // A6
    { off: 1.03, freq: 2093.0, dur: 0.34 }, // C7 sustained
  ];

  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    let s = 0;
    for (const b of bursts) {
      for (const n of pattern) {
        const dt = t - (b + n.off);
        if (dt >= 0 && dt < n.dur) {
          s += synthAlarmTone(n.freq, dt, n.dur);
        }
      }
    }
    pcm[i] = Math.round(maximize(s, 2.8) * 32767);
  }
  return pcm;
}

// 2. ABSEN PULANG: Loud, upbeat evening bell ring (~4.8s, 3 bright rising phrases)
function buildPulangWav() {
  const durSec = 4.8;
  const total = Math.floor(SAMPLE_RATE * durSec);
  const pcm = new Int16Array(total);

  const bursts = [0.0, 1.6, 3.2];
  const pattern = [
    { off: 0.0,  freq: 1046.5, dur: 0.18 }, // C6
    { off: 0.2,  freq: 1318.5, dur: 0.18 }, // E6
    { off: 0.4,  freq: 1568.0, dur: 0.18 }, // G6
    { off: 0.6,  freq: 2093.0, dur: 0.36 }, // C7
    { off: 1.02, freq: 1568.0, dur: 0.16 }, // G6
    { off: 1.2,  freq: 2093.0, dur: 0.28 }, // C7
  ];

  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    let s = 0;
    for (const b of bursts) {
      for (const n of pattern) {
        const dt = t - (b + n.off);
        if (dt >= 0 && dt < n.dur) {
          s += synthAlarmTone(n.freq, dt, n.dur);
        }
      }
    }
    pcm[i] = Math.round(maximize(s, 2.7) * 32767);
  }
  return pcm;
}

const outDir = path.resolve("android/app/src/main/res/raw");
fs.mkdirSync(outDir, { recursive: true });

const masukPcm = buildMasukWav();
const pulangPcm = buildPulangWav();

writeWav(path.join(outDir, "absen_masuk.wav"), masukPcm);
writeWav(path.join(outDir, "absen_pulang.wav"), pulangPcm);
// Also replace absen_alarm.wav with the loud version as default fallback
writeWav(path.join(outDir, "absen_alarm.wav"), masukPcm);
