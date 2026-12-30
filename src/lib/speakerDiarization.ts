import type { TranscriptSegment, WordToken } from "../types";

export interface VoiceFingerprint {
  vector: number[]; // L2-normalized acoustic signature (F0, ZCR, 8-band spectral energy)
  f0Hz: number;
  rms: number;
}

// Center frequencies covering fundamental pitch & formant bands (150 Hz -> 3600 Hz)
const BAND_FREQS = [150, 260, 420, 680, 1050, 1600, 2400, 3500];

function goertzelPower(samples: Float32Array, freq: number, sampleRate: number): number {
  const n = samples.length;
  const k = Math.round((n * freq) / sampleRate);
  const w = (2 * Math.PI * k) / n;
  const cosine = Math.cos(w);
  const coeff = 2 * cosine;
  let q0 = 0;
  let q1 = 0;
  let q2 = 0;
  for (let i = 0; i < n; i++) {
    q0 = coeff * q1 - q2 + samples[i];
    q2 = q1;
    q1 = q0;
  }
  const power = q1 * q1 + q2 * q2 - q1 * q2 * coeff;
  return Math.max(power / Math.max(n, 1), 1e-9);
}

function estimatePitchHz(samples: Float32Array, sampleRate: number): number {
  const minLag = Math.floor(sampleRate / 340); // ~340 Hz max
  const maxLag = Math.floor(sampleRate / 75);  // ~75 Hz min
  const frameLen = Math.min(samples.length, 1024);
  if (frameLen <= maxLag + 8) return 0;

  let bestLag = 0;
  let bestCorr = 0;
  let energy = 0;
  for (let i = 0; i < frameLen; i++) energy += samples[i] * samples[i];
  if (energy < 1e-4) return 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    const limit = frameLen - lag;
    for (let i = 0; i < limit; i++) {
      sum += samples[i] * samples[i + lag];
    }
    const norm = sum / energy;
    if (norm > bestCorr) {
      bestCorr = norm;
      bestLag = lag;
    }
  }
  if (bestCorr < 0.25 || bestLag === 0) return 0;
  return sampleRate / bestLag;
}

/**
 * Lightweight client-side acoustic voice fingerprinting (real DSP on 16kHz PCM).
 * Telegram TinyASR does not ship native neural speaker diarization, so we extract
 * pitch (F0), zero-crossing rate, and 8-band spectral energy to group voices into
 * honest "Unknown 1", "Unknown 2" clusters that users can edit or auto-name via intro.
 */
export function extractVoiceFingerprint(
  pcm: Float32Array,
  sampleRate = 16000,
): VoiceFingerprint | null {
  if (pcm.length < 1600) return null; // need >= 0.1s of audio

  let energySum = 0;
  let zcr = 0;
  for (let i = 0; i < pcm.length; i++) {
    energySum += pcm[i] * pcm[i];
    if (i > 0 && ((pcm[i] >= 0 && pcm[i - 1] < 0) || (pcm[i] < 0 && pcm[i - 1] >= 0))) {
      zcr++;
    }
  }
  const rms = Math.sqrt(energySum / pcm.length);
  if (rms < 0.008) return null; // silence

  const zcrRate = zcr / pcm.length;

  // Analyze up to 6 voiced frames spread across the segment
  const windowSize = 512;
  const maxFrames = 6;
  const bandSums = new Array(BAND_FREQS.length).fill(0);
  const f0Values: number[] = [];

  const step = Math.max(windowSize, Math.floor((pcm.length - windowSize) / Math.max(1, maxFrames)));
  let framesUsed = 0;

  for (let offset = 0; offset + windowSize <= pcm.length && framesUsed < maxFrames; offset += step) {
    const slice = pcm.subarray(offset, offset + windowSize);
    let fEnergy = 0;
    for (let i = 0; i < slice.length; i++) fEnergy += slice[i] * slice[i];
    if (Math.sqrt(fEnergy / slice.length) < rms * 0.45) continue;

    for (let b = 0; b < BAND_FREQS.length; b++) {
      bandSums[b] += Math.log10(goertzelPower(slice, BAND_FREQS[b], sampleRate));
    }
    const f0 = estimatePitchHz(pcm.subarray(offset, Math.min(pcm.length, offset + 1024)), sampleRate);
    if (f0 > 75 && f0 < 340) f0Values.push(f0);
    framesUsed++;
  }

  if (framesUsed === 0) return null;

  const avgBands = bandSums.map((v) => v / framesUsed);
  const meanBand = avgBands.reduce((a, b) => a + b, 0) / avgBands.length;
  const centeredBands = avgBands.map((v) => v - meanBand);

  const avgF0 = f0Values.length > 0 ? f0Values.reduce((a, b) => a + b, 0) / f0Values.length : 165;
  // Normalize F0 and ZCR into comparable feature weights
  const rawVec = [
    (avgF0 - 165) / 55,
    (zcrRate - 0.08) * 14,
    ...centeredBands,
  ];

  const norm = Math.sqrt(rawVec.reduce((s, v) => s + v * v, 0)) || 1;
  return {
    vector: rawVec.map((v) => v / norm),
    f0Hz: avgF0,
    rms,
  };
}

function cosineSim(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
  }
  return dot;
}

interface ClusterState {
  label: string;
  centroid: number[];
  f0Hz: number;
  count: number;
}

export class SpeakerClusterTracker {
  private clusters: ClusterState[] = [];
  private maxClusters = 6;

  public reset(): void {
    this.clusters = [];
  }

  public assignSpeaker(fp: VoiceFingerprint | null): string {
    if (this.clusters.length === 0) {
      if (fp) {
        this.clusters.push({
          label: "Unknown 1",
          centroid: [...fp.vector],
          f0Hz: fp.f0Hz,
          count: 1,
        });
      }
      return "Unknown 1";
    }

    if (!fp) {
      return this.clusters[this.clusters.length - 1].label;
    }

    let bestIdx = 0;
    let bestScore = -1;
    for (let i = 0; i < this.clusters.length; i++) {
      const c = this.clusters[i];
      const sim = cosineSim(fp.vector, c.centroid);
      const pitchDiff = Math.abs(fp.f0Hz - c.f0Hz);
      // Small pitch penalty if voiced fundamentals are very far apart
      const score = sim - Math.min(0.35, pitchDiff > 55 ? (pitchDiff - 55) / 220 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestScore >= 0.80 || this.clusters.length >= this.maxClusters) {
      const target = this.clusters[bestIdx];
      const n = target.count + 1;
      const merged = target.centroid.map((v, i) => (v * target.count + fp.vector[i]) / n);
      const norm = Math.sqrt(merged.reduce((s, v) => s + v * v, 0)) || 1;
      target.centroid = merged.map((v) => v / norm);
      target.f0Hz = (target.f0Hz * target.count + fp.f0Hz) / n;
      target.count = n;
      return target.label;
    }

    const nextNum = this.clusters.length + 1;
    const label = `Unknown ${nextNum}`;
    this.clusters.push({
      label,
      centroid: [...fp.vector],
      f0Hz: fp.f0Hz,
      count: 1,
    });
    return label;
  }

  public renameLabel(oldLabel: string, newLabel: string): void {
    const clean = newLabel.trim();
    if (!clean) return;
    for (const c of this.clusters) {
      if (c.label === oldLabel) {
        c.label = clean;
      }
    }
  }

  public getLabels(): string[] {
    return this.clusters.length > 0 ? this.clusters.map((c) => c.label) : ["Unknown 1"];
  }
}

const STOP_NAMES = new Set([
  "yang", "mau", "ingin", "tidak", "bukan", "seorang", "dari", "juga", "akan", "bisa",
  "sudah", "belum", "lagi", "masih", "sedang", "here", "ready", "going", "happy", "glad",
  "very", "just", "also", "still", "actually", "sorry", "calling", "speaking", "talking",
  "working", "looking", "the", "a", "an", "to", "in", "on", "at", "for", "and", "but",
]);

/**
 * Detects explicit self-introductions in Indonesian or English speech.
 * Example: "Hai, perkenalkan nama saya Yunus" -> "Yunus"
 */
export function detectSelfIntroduction(text: string): string | null {
  const patterns = [
    /\b(?:perkenalkan|kenalkan)\s+(?:nama\s+)?(?:saya|aku)\s+([A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+)?)/i,
    /\bnama\s+(?:saya|aku|gue|gw)\s+(?:adalah\s+)?([A-Za-z][a-zA-Z'-]+(?:\s+[A-Za-z][a-zA-Z'-]+)?)/i,
    /\bpanggil\s+(?:saya|aku)\s+([A-Za-z][a-zA-Z'-]+)/i,
    /\bmy\s+name\s+is\s+([A-Za-z][a-zA-Z'-]+(?:\s+[A-Za-z][a-zA-Z'-]+)?)/i,
    /\b(?:hi|hello|hey)[,!\s]+(?:i'm|i\s+am|this\s+is)\s+([A-Za-z][a-zA-Z'-]+(?:\s+[A-Za-z][a-zA-Z'-]+)?)/i,
  ];

  for (const re of patterns) {
    const match = text.match(re);
    if (!match?.[1]) continue;
    const rawParts = match[1].trim().split(/\s+/);
    const cleanedParts: string[] = [];
    for (const part of rawParts) {
      const lower = part.toLowerCase();
      if (STOP_NAMES.has(lower) || lower.length < 2) break;
      cleanedParts.push(part.charAt(0).toUpperCase() + part.slice(1).toLowerCase());
      if (cleanedParts.length >= 2) break;
    }
    if (cleanedParts.length > 0) {
      return cleanedParts.join(" ");
    }
  }
  return null;
}

function wordsSliceToText(words: WordToken[]): string {
  return words
    .map((w, i) => {
      if (w.text === "\n" || w.text === "\n\n") return w.text;
      return (i && !w.join ? " " : "") + w.text;
    })
    .join("")
    .trim();
}

/**
 * Splits word tokens returned by TinyASR into concise, timestamped speaker segments
 * whenever there is a pause >= pauseThresholdSec or a sentence break past maxWords/maxSec.
 */
export function segmentWordsByPause(
  words: WordToken[],
  options: {
    pauseThresholdSec?: number;
    maxSegmentSec?: number;
    maxWordsPerSegment?: number;
    getPcmSlice?: (startSec: number, endSec: number) => Float32Array | null;
    tracker: SpeakerClusterTracker;
    existingRenameMap?: Map<string, string>;
  },
): { segments: TranscriptSegment[]; newlyDetected: { originalLabel: string; realName: string }[] } {
  const pauseThreshold = options.pauseThresholdSec ?? 1.4;
  const maxSegSec = options.maxSegmentSec ?? 14;
  const maxWords = options.maxWordsPerSegment ?? 28;
  const filtered = words.filter((w) => w.text && w.text.trim() !== "");

  if (filtered.length === 0) return { segments: [], newlyDetected: [] };

  const groups: WordToken[][] = [];
  let current: WordToken[] = [];

  for (let i = 0; i < filtered.length; i++) {
    const w = filtered[i];
    const prev = current[current.length - 1];

    if (prev) {
      const gap = (w.start ?? 0) - (prev.start ?? 0);
      const segDuration = (w.start ?? 0) - (current[0].start ?? 0);
      const endsSentence = /[.!?。？！]$/.test(prev.text);

      const shouldCut =
        gap >= pauseThreshold ||
        (endsSentence && (segDuration >= maxSegSec * 0.65 || current.length >= Math.floor(maxWords * 0.65))) ||
        segDuration >= maxSegSec ||
        current.length >= maxWords;

      if (shouldCut) {
        groups.push(current);
        current = [];
      }
    }
    current.push(w);
  }
  if (current.length > 0) groups.push(current);

  const newlyDetected: { originalLabel: string; realName: string }[] = [];
  const renameMap = options.existingRenameMap ?? new Map<string, string>();
  const segments: TranscriptSegment[] = [];

  for (let gi = 0; gi < groups.length; gi++) {
    const group = groups[gi];
    const nextGroup = groups[gi + 1];
    const startSec = Math.max(0, group[0].start ?? 0);
    const lastWordStart = group[group.length - 1].start ?? startSec;
    const rawEnd = nextGroup
      ? Math.min(lastWordStart + 0.9, Math.max(lastWordStart + 0.35, (nextGroup[0].start ?? lastWordStart) - 0.08))
      : lastWordStart + 0.7;
    const endSec = Math.max(startSec + 0.5, rawEnd);

    const text = wordsSliceToText(group);
    if (!text) continue;

    const pcmSlice = options.getPcmSlice ? options.getPcmSlice(startSec, endSec) : null;
    const fp = pcmSlice ? extractVoiceFingerprint(pcmSlice, 16000) : null;
    let speaker = options.tracker.assignSpeaker(fp);

    if (renameMap.has(speaker)) {
      speaker = renameMap.get(speaker)!;
    }

    // Check for explicit self-introduction (e.g. "Hai, perkenalkan nama saya Yunus")
    if (speaker.startsWith("Unknown ")) {
      const introName = detectSelfIntroduction(text);
      if (introName) {
        const oldLabel = speaker;
        options.tracker.renameLabel(oldLabel, introName);
        renameMap.set(oldLabel, introName);
        speaker = introName;
        newlyDetected.push({ originalLabel: oldLabel, realName: introName });
        // Retroactively rename earlier segments with the same unknown cluster
        for (const prevSeg of segments) {
          if (prevSeg.speaker === oldLabel) prevSeg.speaker = introName;
        }
      }
    }

    segments.push({
      id: `seg-${gi}-${Math.round(startSec * 100)}`,
      speaker,
      text,
      startSec: Number(startSec.toFixed(2)),
      endSec: Number(endSec.toFixed(2)),
      words: group,
    });
  }

  return { segments, newlyDetected };
}
