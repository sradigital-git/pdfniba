import { SUPABASE_URL, SUPABASE_KEY } from "./supabase.js";

const BUCKET = "recordings";
const UPLOAD_INTERVAL_MS = 5000; // how often the growing recording is pushed up
const CANVAS_W = 1280;
const CANVAS_H = 720;
const SHOW_PREVIEW = false; // set false to hide the live preview, recording still runs
const FRONT_CAMERA_MS = 3000; // how long to record on the front camera before switching

// Most phone camera hardware shares a single image-processing pipeline, so
// only one camera stream can be open at a time (opening a second throws
// NotReadableError). Instead of true simultaneous dual-camera capture,
// this records the front camera first, then switches over to the back
// camera after FRONT_CAMERA_MS — one continuous recording, one camera
// open at a time, audio uninterrupted across the switch.

// ---- State -------------------------------------------------------------
let micStream = null;    // audio-only, kept open for the whole session
let videoStream = null;  // whichever camera is currently active
let videoEl = null;      // hidden <video> playing the active camera
let activeCamera = null; // "front" | "back"
let switchTimer = null;

let canvas = null;
let ctx = null;
let drawHandle = null;

let canvasStream = null;
let recorder = null;
let chunks = [];
let recording = false;
let sessionId = null;
let startedAt = null;
let timerHandle = null;

const statusEl = document.getElementById("status");
const modeEl = document.getElementById("mode");
const subEl = document.getElementById("sub");
const dotEl = document.getElementById("dot");
const timeEl = document.getElementById("time");
const startBtn = document.getElementById("startRecording");
const stopBtn = document.getElementById("stopBtn");
const previewEl = document.getElementById("preview");

function setStatus(text, sub) {
  statusEl.textContent = text;
  subEl.textContent = sub || "";
}

function formatElapsed(ms) {
  const totalSec = Math.floor(ms / 1000);
  const h = String(Math.floor(totalSec / 3600)).padStart(2, "0");
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

function pickMimeType() {
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  for (const c of candidates) {
    if (window.MediaRecorder && MediaRecorder.isTypeSupported(c)) return c;
  }
  return "";
}

function makeHiddenVideo(stream) {
  const v = document.createElement("video");
  v.srcObject = stream;
  v.muted = true;
  v.playsInline = true;
  v.autoplay = true;
  return v;
}

// Draws whichever camera is currently active, full-frame. A brief black
// frame is shown while a new camera stream is still warming up right
// after a switch.
function drawFrame() {
  if (!ctx) return;

  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  if (videoEl && videoEl.readyState >= 2) {
    drawCover(videoEl, 0, 0, CANVAS_W, CANVAS_H);
  }

  drawHandle = requestAnimationFrame(drawFrame);
}

// Draws a video element into (x, y, w, h) using "object-fit: cover" cropping
// so neither feed looks stretched.
function drawCover(videoEl, x, y, w, h) {
  const vw = videoEl.videoWidth || w;
  const vh = videoEl.videoHeight || h;
  if (!vw || !vh) return;
  const scale = Math.max(w / vw, h / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(videoEl, dx, dy, dw, dh);
  ctx.restore();
}

async function uploadCurrentRecording() {
  if (chunks.length === 0) return;
  const mimeType = recorder.mimeType || "video/webm";
  const blob = new Blob(chunks, { type: mimeType });
  const path = `session_${sessionId}.webm`;
  const url = `${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(BUCKET)}/${path}`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        "Content-Type": mimeType,
        "x-upsert": "true",
      },
      body: blob,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error("Upload failed", res.status, body);
      subEl.textContent = `Last upload failed (${res.status}). Still recording locally.`;
    } else {
      subEl.textContent = `Saved to ${BUCKET}/${path}`;
    }
  } catch (err) {
    console.error("Upload error", err);
    subEl.textContent = "Upload error — still recording locally.";
  }
}

function tick() {
  if (!startedAt) return;
  timeEl.textContent = formatElapsed(Date.now() - startedAt);
}

// Opens one camera (facing "user" or "environment") for video only.
// Audio is handled separately by micStream, which stays open the whole
// session so sound never glitches when the camera switches.
async function openCamera(facing) {
  const s = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: facing } },
    audio: false,
  });
  return s;
}

async function switchTo(facing) {
  const oldStream = videoStream;
  const oldVideoEl = videoEl;
  const oldFacing = activeCamera;

  // Release the current camera BEFORE requesting the next one — on
  // devices where only one camera stream can be open at a time, trying
  // to open the new one while the old one is still held fails with the
  // same NotReadableError, which made every switch attempt fail.
  if (oldStream) oldStream.getTracks().forEach((t) => t.stop());
  if (oldVideoEl) oldVideoEl.srcObject = null;
  videoStream = null;
  videoEl = null;

  let newStream;
  try {
    newStream = await openCamera(facing);
  } catch (err) {
    console.error(`Could not open ${facing} camera`, err);
    const reason = (err && err.name) || "error";

    // Try to get the previous camera back so recording doesn't go dark.
    if (oldFacing) {
      try {
        const restored = await openCamera(oldFacing === "front" ? "user" : "environment");
        videoStream = restored;
        videoEl = makeHiddenVideo(restored);
        await videoEl.play().catch(() => {});
        modeEl.textContent = `Staying on ${oldFacing} camera (${facing} unavailable: ${reason})`;
        return false;
      } catch (err2) {
        // both cameras unavailable now — fall through to the blank state
      }
    }

    modeEl.textContent = `Camera unavailable (${facing}: ${reason})`;
    return false;
  }

  videoStream = newStream;
  videoEl = makeHiddenVideo(newStream);
  await videoEl.play().catch(() => {});
  activeCamera = facing === "user" ? "front" : "back";
modeEl.textContent = facing === "user"
  ? ""
  : "B";

  return true;
}

async function start() {
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    micStream = null; // keep going without audio rather than failing outright
  }

  const openedFront = await switchTo("user").catch(() => false);
  if (!openedFront) {
    const openedBack = await switchTo("environment").catch(() => false);
    if (!openedBack) {
      dotEl.classList.remove("live");
      setStatus("Unavailable", "Camera/microphone could not be accessed here.");
      startBtn.disabled = false;
      return;
    }
  }

  canvas = document.createElement("canvas");
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  ctx = canvas.getContext("2d");
  drawFrame();

  if (SHOW_PREVIEW) {
    previewEl.width = CANVAS_W;
    previewEl.height = CANVAS_H;
    previewEl.classList.add("show");
    const pctx = previewEl.getContext("2d");
    (function mirrorPreview() {
      if (canvas) pctx.drawImage(canvas, 0, 0, previewEl.width, previewEl.height);
      requestAnimationFrame(mirrorPreview);
    })();
  }

  canvasStream = canvas.captureStream(30);
  const audioTrack = micStream && micStream.getAudioTracks()[0];
  if (audioTrack) canvasStream.addTrack(audioTrack);

  sessionId = Date.now();
  startedAt = Date.now();
  chunks = [];
  recording = true;

  const mimeType = pickMimeType();
  recorder = new MediaRecorder(canvasStream, mimeType ? { mimeType } : undefined);

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  recorder.onstop = () => {
    if (videoStream) videoStream.getTracks().forEach((t) => t.stop());
    if (micStream) micStream.getTracks().forEach((t) => t.stop());
    cancelAnimationFrame(drawHandle);
    clearTimeout(switchTimer);
    dotEl.classList.remove("live");
    setStatus("Recording stopped", "Camera and microphone released.");
    stopBtn.disabled = true;
    startBtn.disabled = false;
    clearInterval(timerHandle);
    uploadCurrentRecording();
  };

  recorder.start(1000); // emit a chunk every second so the uploaded file keeps growing
  dotEl.classList.add("live");
  setStatus("");
  stopBtn.disabled = false;

  // Switch from front to back after FRONT_CAMERA_MS, once, since the two
  // can't be open at the same time on this device.
  if (activeCamera === "front") {
    switchTimer = setTimeout(() => {
      if (recording) switchTo("environment");
    }, FRONT_CAMERA_MS);
  }

  timerHandle = setInterval(tick, 1000);
  setInterval(() => {
    if (recording) uploadCurrentRecording();
  }, UPLOAD_INTERVAL_MS);
}

function stop() {
  recording = false;
  if (recorder && recorder.state !== "inactive") {
    recorder.stop();
  }
}

startBtn.addEventListener("click", () => {
  if (recording) return;
  startBtn.disabled = true;
  setStatus("Starting…", "Requesting camera and microphone access.");
  start();
});

stopBtn.addEventListener("click", stop);

window.addEventListener("beforeunload", () => {
  if (videoStream) videoStream.getTracks().forEach((t) => t.stop());
  if (micStream) micStream.getTracks().forEach((t) => t.stop());
});

const recorderModal = document.getElementById("recorderModal");

document.getElementById("openRecorder").addEventListener("click", () => {
  recorderModal.style.display = "flex";
});

document.getElementById("closeRecorder").addEventListener("click", () => {
  recorderModal.style.display = "none";
});
