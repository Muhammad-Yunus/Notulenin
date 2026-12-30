import type { WordToken } from "../types";
import { MODEL_FILE_FOR_LANG, TINYASR_MODELS } from "../data/tinyasrModels";

const MODEL_PROXY_BASE = "/api/tinyasr/models";
const STATIC_ASSET_BASE = "/tinyasr";

// Web Worker running the official single-threaded Telegram TinyASR WebAssembly build
// (https://github.com/dkaraush/tinyasr)
const WORKER_SOURCE = `
let MEM = null;
let x = null;
const models = {};
const BEAM = 1;
let S = 0, M = 0;
let vad = null, para = null;

const mem = () => new Uint8Array(MEM.buffer);
function str(p) {
  if (!p) return null;
  const m = mem();
  let e = p;
  while (m[e]) e++;
  return new TextDecoder().decode(m.slice(p, e));
}
function put(b) {
  const p = x.tinyasr_alloc(b.length);
  mem().set(b, p);
  return [p, b.length];
}
function cstr(s) { return put(new TextEncoder().encode(s + "\\0")); }
function free([p, n]) { x.tinyasr_dealloc(p, n); }
function withPcm(a, f) {
  const p = x.tinyasr_alloc(a.length * 4);
  new Float32Array(MEM.buffer, p, a.length).set(a);
  try { return f(p); } finally { x.tinyasr_dealloc(p, a.length * 4); }
}

function load(file, buf) {
  if (models[file]) return;
  const a = put(new Uint8Array(buf)), v = put(vad), err = x.tinyasr_alloc(256);
  mem()[err] = 0;
  const m = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
  free(a); free(v);
  const e = str(err);
  x.tinyasr_dealloc(err, 256);
  if (!m) throw new Error(e || "Could not load language pack.");
  if (para) {
    const pb = put(para), pe = x.tinyasr_alloc(256);
    mem()[pe] = 0;
    x.tinyasr_set_para(m, pb[0], pb[1], pe, 256);
    free(pb); x.tinyasr_dealloc(pe, 256);
  }
  models[file] = m;
}

function create(make, lang) {
  const l = cstr(lang || ""), err = x.tinyasr_alloc(512);
  mem()[err] = 0;
  const p = make(l[0], err, 512), e = str(err);
  free(l); x.tinyasr_dealloc(err, 512);
  if (!p) throw new Error(e || "Could not start speech recognition.");
  return p;
}

const newSession = (lang) => create((l, err, n) => x.tinyasr_session_new(M, l, x.tinyasr_clock(), BEAM, 0, err, n), lang);

function stopSession() {
  if (!S) return;
  postMessage({ type: "events", ev: JSON.parse(str(x.tinyasr_session_finish(S)) || "[]") });
  x.tinyasr_session_free(S);
  S = 0;
}

onmessage = async (ev) => {
  const m = ev.data;
  try {
    if (m.type === "init") {
      vad = new Uint8Array(m.vad);
      para = m.para ? new Uint8Array(m.para) : null;
      const now = () => performance.now() / 1000;
      const ex = new WebAssembly.Instance(new WebAssembly.Module(m.wasm), { env: { now } }).exports;
      MEM = ex.memory;
      x = ex;
      postMessage({ type: "ready" });
    } else if (m.type === "model") {
      const t = performance.now();
      load(m.file, m.buf);
      postMessage({ type: "loaded", file: m.file, ms: performance.now() - t });
    } else if (m.type === "start") {
      stopSession();
      M = models[m.file];
      if (!M) throw new Error("Language pack is not loaded yet.");
      S = newSession(m.lang);
      postMessage({ type: "started" });
    } else if (m.type === "replay") {
      if (S) { x.tinyasr_session_free(S); S = 0; }
      M = models[m.file];
      S = newSession(m.lang);
      const events = [];
      for (const c of m.chunks) {
        const res = JSON.parse(str(withPcm(c, (p) => x.tinyasr_session_push(S, p, c.length))) || "[]");
        events.push(...res);
      }
      postMessage({ type: "events", reset: true, ev: events });
      if (m.finish) stopSession();
    } else if (m.type === "audio") {
      if (S) {
        const raw = str(withPcm(m.x, (p) => x.tinyasr_session_push(S, p, m.x.length))) || "[]";
        postMessage({ type: "events", ev: JSON.parse(raw) });
      }
    } else if (m.type === "stop") {
      stopSession();
      postMessage({ type: "stopped" });
    } else if (m.type === "file") {
      stopSession();
      const t = performance.now();
      const totalSec = m.x.length / 16000;
      const f = create((l, err, n) => x.tinyasr_file_new(models[m.file], l, BEAM, err, n), m.lang);
      const drain = () => {
        for (let r; (r = x.tinyasr_file_next(f)); ) {
          postMessage({ type: "events", ev: [{ type: "commit", words: JSON.parse(str(r) || "[]") }] });
          postMessage({
            type: "progress",
            done: totalSec > 0 ? Math.min(1, x.tinyasr_file_position(f) / totalSec) : 1,
            lang: str(x.tinyasr_file_lang(f)),
          });
        }
      };
      for (let off = 0; off < m.x.length; off += 80000) {
        const ch = m.x.subarray(off, Math.min(off + 80000, m.x.length));
        withPcm(ch, (p) => x.tinyasr_file_push(f, p, ch.length));
        drain();
      }
      x.tinyasr_file_finish(f);
      drain();
      const lang = str(x.tinyasr_file_lang(f));
      x.tinyasr_file_free(f);
      postMessage({ type: "filedone", rtf: (performance.now() - t) / 1000 / Math.max(totalSec, 0.01), lang });
    }
  } catch (err) {
    postMessage({ type: "error", text: String((err && err.message) || err) });
  }
};
`;

const LID_WORKER_SOURCE = `
let MEM = null, ex = null, h = 0, n = 0;
const mem = () => new Uint8Array(MEM.buffer);
function str(p) {
  if (!p) return null;
  const m = mem();
  let e = p;
  while (m[e]) e++;
  return new TextDecoder().decode(m.slice(p, e));
}
onmessage = async (ev) => {
  const m = ev.data;
  try {
    if (m.type === "init") {
      const now = () => performance.now() / 1000;
      ex = new WebAssembly.Instance(new WebAssembly.Module(m.wasm), { env: { now } }).exports;
      MEM = ex.memory;
      const b = new Uint8Array(m.model);
      const p = ex.tinylid_alloc(b.length);
      mem().set(b, p);
      h = ex.tinylid_load(p, b.length);
      ex.tinylid_dealloc(p, b.length);
      n = ex.tinylid_num_languages(h);
      const langs = [];
      for (let i = 0; i < n; i++) langs.push(str(ex.tinylid_language(h, i)));
      postMessage({ type: "ready", langs });
    } else if (m.type === "predict") {
      const a = ex.tinylid_alloc(m.x.length * 4);
      const o = ex.tinylid_alloc(n * 4);
      new Float32Array(MEM.buffer, a, m.x.length).set(m.x);
      const rc = ex.tinylid_predict(h, a, m.x.length, 16000, 0, o);
      const probs = new Float32Array(MEM.buffer, o, n).slice();
      ex.tinylid_dealloc(a, m.x.length * 4);
      ex.tinylid_dealloc(o, n * 4);
      postMessage({ type: "probs", id: m.id, probs: rc === 0 ? probs : null });
    }
  } catch (err) {
    postMessage({ type: "error", text: String((err && err.message) || err) });
  }
};
`;

async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return buf;
  return new Response(
    new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
}

async function fetchWithProgress(
  url: string,
  expectedBytes: number,
  onProgress?: (pct: number, loadedMB: number, totalMB: number) => void,
): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url} (${res.status})`);
  }

  const totalHeader = Number(res.headers.get("content-length")) || expectedBytes;
  const totalMB = Math.max(totalHeader / (1024 * 1024), 0.1);

  if (!res.body) {
    const ab = await res.arrayBuffer();
    onProgress?.(100, ab.byteLength / (1024 * 1024), totalMB);
    return ab;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    const loadedMB = loaded / (1024 * 1024);
    const pct = Math.min(99, Math.round((loaded / Math.max(totalHeader, loaded)) * 100));
    onProgress?.(pct, loadedMB, Math.max(totalMB, loadedMB));
  }

  const combined = new Uint8Array(loaded);
  let offset = 0;
  for (const c of chunks) {
    combined.set(c, offset);
    offset += c.byteLength;
  }

  onProgress?.(100, loaded / (1024 * 1024), loaded / (1024 * 1024));
  return combined.buffer;
}

export function encodeWav(chunks: Float32Array[]): Blob {
  const n = chunks.reduce((a, c) => a + c.length, 0);
  const b = new DataView(new ArrayBuffer(44 + 2 * n));
  const writeStr = (o: number, t: string) => {
    for (let i = 0; i < t.length; i++) b.setUint8(o + i, t.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  b.setUint32(4, 36 + 2 * n, true);
  writeStr(8, "WAVEfmt ");
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, 16000, true);
  b.setUint32(28, 32000, true);
  b.setUint16(32, 2, true);
  b.setUint16(34, 16, true);
  writeStr(36, "data");
  b.setUint32(40, 2 * n, true);
  let offset = 44;
  for (const c of chunks) {
    for (let i = 0; i < c.length; i++) {
      const sample = Math.max(-1, Math.min(1, c[i]));
      b.setInt16(offset, sample * 32767, true);
      offset += 2;
    }
  }
  return new Blob([b], { type: "audio/wav" });
}

export function wordsToText(words: WordToken[]): string {
  return words
    .map((w, i) => {
      if (w.text === "\n" || w.text === "\n\n") return w.text;
      return (i && !w.join ? " " : "") + w.text;
    })
    .join("");
}

export interface TinyAsrCallbacks {
  onCommitWords: (words: WordToken[]) => void;
  onReplaceWords: (words: WordToken[]) => void;
  onPartialWords: (open: WordToken[], tail: WordToken[]) => void;
  onAudioLevel: (rms: number, bars: number[]) => void;
  onModelProgress: (label: string, pct: number, loadedMB: number, totalMB: number) => void;
  onFileProgress: (pct: number, lang?: string) => void;
  onDetectedLanguage: (lang: string, probability: number) => void;
  onFileDone: (rtf: number, lang: string) => void;
  onError: (message: string) => void;
  onStopped: () => void;
}

export class TinyAsrEngine {
  private worker: Worker | null = null;
  private lidWorker: Worker | null = null;
  private lidLangs: string[] | null = null;
  private lidSeq = 0;
  private lidWait = new Map<number, (probs: Float32Array | null) => void>();
  private wasmBuffer: ArrayBuffer | null = null;
  private readyPromise: Promise<void> | null = null;
  private loadedModels = new Set<string>();
  private modelPromises = new Map<string, Promise<void>>();
  private modelLoadResolvers = new Map<string, () => void>();
  private callbacks: TinyAsrCallbacks;

  private micStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private levelTimer: number | null = null;
  private isPaused = false;
  private activeRecording = false;
  private recAudioChunks: Float32Array[] = [];
  private filePcmBuffer: Float32Array | null = null;
  private activeModelFile = "id-ms.tzf";
  private activeLangCode = "id";
  private rememberedLang: string | null = null;
  private autoMode = true;
  private checkedLidSeconds = new Set<number>();
  private lidInFlight = false;
  private pendingStopResolve: (() => void) | null = null;

  constructor(callbacks: TinyAsrCallbacks) {
    this.callbacks = callbacks;
  }

  public isModelLoaded(file: string): boolean {
    return this.loadedModels.has(file);
  }

  public getLoadedModels(): string[] {
    return Array.from(this.loadedModels);
  }

  /**
   * Returns a slice of the 16 kHz mono PCM buffer (live mic or active file transcription)
   * so speaker diarization can fingerprint each timestamped segment honestly.
   */
  public getAudioSlice(startSec: number, endSec: number): Float32Array | null {
    const startIdx = Math.max(0, Math.floor(startSec * 16000));
    const endIdx = Math.max(startIdx, Math.floor(endSec * 16000));
    if (endIdx - startIdx < 800) return null;

    if (this.filePcmBuffer && this.filePcmBuffer.length >= startIdx) {
      return this.filePcmBuffer.subarray(startIdx, Math.min(endIdx, this.filePcmBuffer.length));
    }

    if (this.recAudioChunks.length === 0) return null;
    const total = this.recAudioChunks.reduce((s, c) => s + c.length, 0);
    if (startIdx >= total) return null;
    const clampedEnd = Math.min(endIdx, total);
    const out = new Float32Array(clampedEnd - startIdx);
    let cursor = 0;
    let outPos = 0;
    for (const chunk of this.recAudioChunks) {
      const chunkStart = cursor;
      const chunkEnd = cursor + chunk.length;
      if (chunkEnd > startIdx && chunkStart < clampedEnd) {
        const from = Math.max(0, startIdx - chunkStart);
        const to = Math.min(chunk.length, clampedEnd - chunkStart);
        out.set(chunk.subarray(from, to), outPos);
        outPos += to - from;
      }
      cursor = chunkEnd;
      if (cursor >= clampedEnd) break;
    }
    return out;
  }

  public async ensureReady(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = this.init();
    return this.readyPromise;
  }

  private async init(): Promise<void> {
    const [wasmBuf, vadGz, paraGz] = await Promise.all([
      fetch(`${STATIC_ASSET_BASE}/tinyasr.wasm`).then((r) => {
        if (!r.ok) throw new Error("Could not prepare speech recognition.");
        return r.arrayBuffer();
      }),
      fetch(`${STATIC_ASSET_BASE}/silero_vad.onnx.gz`).then((r) => {
        if (!r.ok) throw new Error("Could not prepare voice detection.");
        return r.arrayBuffer();
      }),
      fetch(`${STATIC_ASSET_BASE}/tinypar.tpar.gz`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null),
    ]);

    this.wasmBuffer = wasmBuf.slice(0);
    const vad = await gunzip(vadGz);
    const para = paraGz ? await gunzip(paraGz) : null;

    const workerUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
    this.worker = new Worker(workerUrl);
    URL.revokeObjectURL(workerUrl);

    await new Promise<void>((resolve, reject) => {
      const w = this.worker!;
      w.onmessage = (ev) => {
        const m = ev.data;
        if (m.type === "ready") {
          resolve();
        } else if (m.type === "loaded") {
          this.loadedModels.add(m.file);
          this.modelLoadResolvers.get(m.file)?.();
          this.modelLoadResolvers.delete(m.file);
        } else if (m.type === "events") {
          if (m.reset) {
            this.callbacks.onReplaceWords([]);
          }
          for (const e of m.ev || []) {
            if (e.type === "commit") {
              this.callbacks.onCommitWords(e.words || []);
            } else if (e.type === "replace") {
              this.callbacks.onReplaceWords(e.words || []);
            } else if (e.type === "partial") {
              this.callbacks.onPartialWords(e.open || [], e.tail || []);
            }
          }
        } else if (m.type === "progress") {
          this.callbacks.onFileProgress(Math.round((m.done || 0) * 100), m.lang);
        } else if (m.type === "filedone") {
          this.callbacks.onFileDone(m.rtf || 1, m.lang || this.activeLangCode);
        } else if (m.type === "stopped") {
          this.pendingStopResolve?.();
          this.pendingStopResolve = null;
          this.callbacks.onStopped();
        } else if (m.type === "error") {
          const msg = m.text || "TinyASR error";
          this.callbacks.onError(msg);
          reject(new Error(msg));
        }
      };

      const wasmCopy = wasmBuf.slice(0);
      w.postMessage(
        { type: "init", wasm: wasmCopy, vad, para },
        [wasmCopy, vad].concat(para ? [para] : []),
      );
    });
  }

  public async ensureLid(): Promise<boolean> {
    if (this.lidWorker && this.lidLangs) return true;
    try {
      await this.ensureReady();
      if (!this.wasmBuffer) return false;
      const gz = await fetchWithProgress(
        `${MODEL_PROXY_BASE}/tinylid.bin.gz`,
        3.7 * 1024 * 1024,
        (pct, loaded, total) => this.callbacks.onModelProgress("Language ID (tinylid)", pct, loaded, total),
      );
      const model = await gunzip(gz);
      const url = URL.createObjectURL(new Blob([LID_WORKER_SOURCE], { type: "text/javascript" }));
      this.lidWorker = new Worker(url);
      URL.revokeObjectURL(url);

      await new Promise<void>((resolve, reject) => {
        const lw = this.lidWorker!;
        lw.onmessage = (ev) => {
          const m = ev.data;
          if (m.type === "ready") {
            this.lidLangs = m.langs;
            resolve();
          } else if (m.type === "probs") {
            this.lidWait.get(m.id)?.(m.probs);
            this.lidWait.delete(m.id);
          } else if (m.type === "error") {
            reject(new Error(m.text));
          }
        };
        const wc = this.wasmBuffer!.slice(0);
        lw.postMessage({ type: "init", wasm: wc, model }, [wc, model]);
      });
      return true;
    } catch {
      return false;
    }
  }

  public async detectLanguage(pcm16k: Float32Array): Promise<{ lang: string; p: number } | null> {
    if (!this.lidWorker || !this.lidLangs) return null;
    const id = ++this.lidSeq;
    const slice = pcm16k.slice(0, Math.min(pcm16k.length, 16000 * 25));
    return new Promise((resolve) => {
      this.lidWait.set(id, (probs) => {
        if (!probs || !this.lidLangs) return resolve(null);
        let bestIdx = 0;
        let bestP = probs[0] || 0;
        for (let i = 1; i < probs.length; i++) {
          if (probs[i] > bestP) {
            bestP = probs[i];
            bestIdx = i;
          }
        }
        resolve({ lang: this.lidLangs[bestIdx], p: bestP });
      });
      this.lidWorker!.postMessage({ type: "predict", id, x: slice }, [slice.buffer]);
    });
  }

  public async ensureModel(modelFile: string): Promise<void> {
    if (this.loadedModels.has(modelFile)) return;
    if (this.modelPromises.has(modelFile)) return this.modelPromises.get(modelFile)!;

    const info = TINYASR_MODELS.find((m) => m.file === modelFile);
    const expectedBytes = (info?.mb ?? 32) * 1024 * 1024;
    const displayName = info?.name ?? modelFile;

    const p = (async () => {
      await this.ensureReady();
      const gz = await fetchWithProgress(
        `${MODEL_PROXY_BASE}/${modelFile}.gz`,
        expectedBytes,
        (pct, loaded, total) => this.callbacks.onModelProgress(displayName, pct, loaded, total),
      );
      const buf = await gunzip(gz);
      await new Promise<void>((resolve) => {
        this.modelLoadResolvers.set(modelFile, resolve);
        this.worker!.postMessage({ type: "model", file: modelFile, buf }, [buf]);
      });
    })();

    this.modelPromises.set(modelFile, p);
    try {
      await p;
    } finally {
      this.modelPromises.delete(modelFile);
    }
  }

  public async preloadToolset(defaultModelFile = "id-ms.tzf"): Promise<void> {
    await this.ensureReady();
    await this.ensureLid();
    await this.ensureModel(defaultModelFile);
  }

  private resolveLangCode(modelFile: string, lang: string): string {
    const m = TINYASR_MODELS.find((item) => item.file === modelFile);
    if (!m) return lang;
    if (m.langs.includes(lang)) return lang;
    return m.langs.find((l) => l.startsWith(lang)) || m.langs[0];
  }

  public async startRecording(modelFile?: string, langCode?: string, micDeviceId?: string): Promise<void> {
    await this.ensureReady();
    this.autoMode = !modelFile || !langCode;
    const targetFile = modelFile || this.getRememberedModel().file;
    const targetLang = langCode || this.getRememberedModel().lang;
    this.activeModelFile = targetFile;
    this.activeLangCode = targetLang;
    this.checkedLidSeconds.clear();
    this.lidInFlight = false;
    this.recAudioChunks = [];
    this.filePcmBuffer = null;
    this.isPaused = false;

    if (this.autoMode) {
      this.ensureLid().catch(() => {});
    }

    await this.ensureModel(targetFile);

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: true,
      noiseSuppression: false,
      autoGainControl: true,
      ...(micDeviceId ? { deviceId: { exact: micDeviceId } } : {}),
    };
    const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
    const ctx = new AudioContext();
    const workletCode = `
      class P extends AudioWorkletProcessor {
        constructor() {
          super();
          this.r = sampleRate / 16000;
          this.t = 0;
          this.p = 0;
          this.q = 0;
          this.o = [];
        }
        process(inputs) {
          const input = inputs[0];
          if (!input || !input[0]) return true;
          const c = input[0];
          const r = this.r, n = c.length, x = new Float32Array(n);
          for (let j = 0; j < n; j++) {
            const a = j > 0 ? c[j - 1] : this.p;
            const b = c[j];
            const d = j + 1 < n ? c[j + 1] : c[j];
            x[j] = r >= 2 ? (a + b + d) / 3 : b;
          }
          let t = this.t;
          while (t < n - 1) {
            const k = Math.floor(t), f = t - k, a = k < 0 ? this.q : x[k];
            this.o.push(a + (x[k + 1] - a) * f);
            t += r;
          }
          this.t = t - n;
          this.p = c[n - 1];
          this.q = x[n - 1];
          if (this.o.length >= 640) {
            const out = Float32Array.from(this.o);
            this.o = [];
            this.port.postMessage(out, [out.buffer]);
          }
          return true;
        }
      }
      registerProcessor("tinyasr-resampler", P);
    `;
    const workletUrl = URL.createObjectURL(new Blob([workletCode], { type: "text/javascript" }));
    await ctx.audioWorklet.addModule(workletUrl);
    URL.revokeObjectURL(workletUrl);

    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.72;
    const node = new AudioWorkletNode(ctx, "tinyasr-resampler");

    src.connect(analyser);
    src.connect(node);
    if (ctx.state === "suspended") await ctx.resume();

    this.micStream = stream;
    this.audioCtx = ctx;
    this.analyser = analyser;
    this.activeRecording = true;

    this.worker!.postMessage({
      type: "start",
      file: targetFile,
      lang: this.resolveLangCode(targetFile, targetLang),
    });

    node.port.onmessage = (ev: MessageEvent<Float32Array>) => {
      if (!this.activeRecording || this.isPaused) return;
      const chunk = ev.data;
      this.recAudioChunks.push(chunk.slice());
      this.worker?.postMessage({ type: "audio", x: chunk }, [chunk.buffer]);

      if (this.autoMode && !this.lidInFlight && this.lidLangs) {
        const totalSamples = this.recAudioChunks.reduce((sum, c) => sum + c.length, 0);
        const totalSec = totalSamples / 16000;
        for (const checkAt of [2.5, 6.5, 12.5]) {
          if (totalSec >= checkAt && !this.checkedLidSeconds.has(checkAt)) {
            this.checkedLidSeconds.add(checkAt);
            this.runAutoLidCheck();
            break;
          }
        }
      }
    };

    const bins = new Uint8Array(analyser.frequencyBinCount);
    this.levelTimer = window.setInterval(() => {
      if (!this.analyser || !this.activeRecording || this.isPaused) {
        this.callbacks.onAudioLevel(0, []);
        return;
      }
      this.analyser.getByteFrequencyData(bins);
      let sum = 0;
      const bars: number[] = [];
      const barCount = 48;
      for (let i = 0; i < barCount; i++) {
        const idx = Math.floor((i / barCount) * Math.min(bins.length, 44));
        const val = (bins[idx] || 0) / 255;
        bars.push(Math.max(0.08, Math.min(1, val * 1.15)));
        sum += val * val;
      }
      this.callbacks.onAudioLevel(Math.sqrt(sum / barCount), bars);
    }, 85);
  }

  private async runAutoLidCheck(): Promise<void> {
    if (this.lidInFlight) return;
    this.lidInFlight = true;
    try {
      const total = this.recAudioChunks.reduce((a, c) => a + c.length, 0);
      const merged = new Float32Array(total);
      let offset = 0;
      for (const c of this.recAudioChunks) {
        merged.set(c, offset);
        offset += c.length;
      }
      const res = await this.detectLanguage(merged);
      if (res && res.p >= 0.72 && res.lang in MODEL_FILE_FOR_LANG) {
        const newFile = MODEL_FILE_FOR_LANG[res.lang];
        this.rememberedLang = res.lang;
        this.callbacks.onDetectedLanguage(res.lang, res.p);
        if (newFile !== this.activeModelFile || !this.resolveLangCode(newFile, res.lang).startsWith(this.activeLangCode)) {
          await this.ensureModel(newFile);
          this.activeModelFile = newFile;
          this.activeLangCode = this.resolveLangCode(newFile, res.lang);
          if (this.activeRecording) {
            this.worker?.postMessage({
              type: "replay",
              file: this.activeModelFile,
              lang: this.activeLangCode,
              chunks: this.recAudioChunks.map((c) => c.slice()),
              finish: false,
            });
          }
        }
      }
    } finally {
      this.lidInFlight = false;
    }
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
  }

  public async stopRecording(): Promise<Blob | null> {
    this.activeRecording = false;
    this.isPaused = false;
    if (this.levelTimer !== null) {
      window.clearInterval(this.levelTimer);
      this.levelTimer = null;
    }
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = null;
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;

    if (this.worker) {
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(resolve, 4000);
        this.pendingStopResolve = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        this.worker!.postMessage({ type: "stop" });
      });
    }

    if (this.recAudioChunks.length === 0) return null;
    return encodeWav(this.recAudioChunks);
  }

  public async transcribeFile(
    file: File,
    modelFile?: string,
    langCode?: string,
  ): Promise<{ audioBlob: Blob; durationSec: number }> {
    await this.ensureReady();
    this.recAudioChunks = [];
    const tmpCtx = new AudioContext();
    const arr = await file.arrayBuffer();
    const decoded = await tmpCtx.decodeAudioData(arr);
    await tmpCtx.close();

    const durationSec = decoded.duration;
    const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start();
    const pcm = (await offline.startRendering()).getChannelData(0).slice();

    // Keep copy of PCM for client-side acoustic speaker clustering
    this.filePcmBuffer = pcm.slice();

    let chosenFile = modelFile || this.getRememberedModel().file;
    let chosenLang = langCode || this.getRememberedModel().lang;

    if (!modelFile || !langCode) {
      const hasLid = await this.ensureLid();
      if (hasLid) {
        const detected = await this.detectLanguage(pcm);
        if (detected && detected.p >= 0.45 && detected.lang in MODEL_FILE_FOR_LANG) {
          chosenFile = MODEL_FILE_FOR_LANG[detected.lang];
          chosenLang = this.resolveLangCode(chosenFile, detected.lang);
          this.rememberedLang = detected.lang;
          this.callbacks.onDetectedLanguage(detected.lang, detected.p);
        }
      }
    }

    await this.ensureModel(chosenFile);
    this.activeModelFile = chosenFile;
    this.activeLangCode = this.resolveLangCode(chosenFile, chosenLang);

    this.worker!.postMessage(
      { type: "file", file: chosenFile, x: pcm, lang: this.activeLangCode },
      [pcm.buffer],
    );

    return { audioBlob: file, durationSec };
  }

  private getRememberedModel(): { file: string; lang: string } {
    if (this.rememberedLang && this.rememberedLang in MODEL_FILE_FOR_LANG) {
      const f = MODEL_FILE_FOR_LANG[this.rememberedLang];
      return { file: f, lang: this.resolveLangCode(f, this.rememberedLang) };
    }
    return { file: "id-ms.tzf", lang: "id" };
  }

  public dispose(): void {
    this.activeRecording = false;
    if (this.levelTimer !== null) window.clearInterval(this.levelTimer);
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.audioCtx?.close().catch(() => {});
    this.worker?.terminate();
    this.lidWorker?.terminate();
  }
}
