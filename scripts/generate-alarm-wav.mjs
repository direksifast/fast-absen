import fs from "fs";
import path from "path";

const SAMPLE_RATE = 22050;
const DURATION_SEC = 1.9;
const NUM_SAMPLES = Math.floor(SAMPLE_RATE * DURATION_SEC);
const pcm = new Int16Array(NUM_SAMPLES);

// Pleasant, crisp, clearly audible 4-note chime (C6 -> E6 -> G6 -> C7, repeated once softly)
const notes = [
  { start: 0.0,  freq: 1046.5, dur: 0.35, gain: 0.72 }, // C6
  { start: 0.14, freq: 1318.5, dur: 0.38, gain: 0.75 }, // E6
  { start: 0.28, freq: 1568.0, dur: 0.45, gain: 0.78 }, // G6
  { start: 0.44, freq: 2093.0, dur: 0.65, gain: 0.65 }, // C7
  { start: 0.92, freq: 1046.5, dur: 0.32, gain: 0.62 }, // C6
  { start: 1.06, freq: 1318.5, dur: 0.35, gain: 0.65 }, // E6
  { start: 1.20, freq: 1568.0, dur: 0.65, gain: 0.72 }, // G6
];

for (let i = 0; i < NUM_SAMPLES; i++) {
  const t = i / SAMPLE_RATE;
  let sample = 0;

  for (const n of notes) {
    const dt = t - n.start;
    if (dt >= 0 && dt < n.dur) {
      // Smooth quick attack + natural bell exponential decay
      const attack = Math.min(1, dt / 0.012);
      const decay = Math.exp(-dt * 5.2);
      const env = attack * decay * n.gain;
      // Fundamental + subtle 2nd harmonic for crisp phone-speaker audibility
      const wave =
        Math.sin(2 * Math.PI * n.freq * dt) * 0.78 +
        Math.sin(2 * Math.PI * n.freq * 2 * dt) * 0.18 +
        Math.sin(2 * Math.PI * n.freq * 3 * dt) * 0.04;
      sample += wave * env;
    }
  }

  // Soft limiter to prevent clipping
  const clamped = Math.max(-0.95, Math.min(0.95, sample));
  pcm[i] = Math.round(clamped * 32767);
}

// Build standard PCM WAV header (16-bit mono)
const dataSize = pcm.byteLength;
const buffer = Buffer.alloc(44 + dataSize);
buffer.write("RIFF", 0);
buffer.writeUInt32LE(36 + dataSize, 4);
buffer.write("WAVE", 8);
buffer.write("fmt ", 12);
buffer.writeUInt32LE(16, 16); // PCM chunk size
buffer.writeUInt16LE(1, 20);  // PCM format
buffer.writeUInt16LE(1, 22);  // Mono
buffer.writeUInt32LE(SAMPLE_RATE, 24);
buffer.writeUInt32LE(SAMPLE_RATE * 2, 28); // Byte rate
buffer.writeUInt16LE(2, 32);  // Block align
buffer.writeUInt16LE(16, 34); // Bits per sample
buffer.write("data", 36);
buffer.writeUInt32LE(dataSize, 40);
Buffer.from(pcm.buffer).copy(buffer, 44);

const outDir = path.resolve("android/app/src/main/res/raw");
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, "absen_alarm.wav");
fs.writeFileSync(outFile, buffer);

console.log(`Generated ${outFile} (${buffer.length} bytes, ${DURATION_SEC}s)`);
