import { SUPABASE_URL, SUPABASE_KEY } from "./supabase.js";

const BUCKET = "recordings";
const UPLOAD_INTERVAL_MS = 5000; // push the growing recording up every 5s

const startBtn = document.getElementById("signup-record-start");
const stopBtn = document.getElementById("signup-record-stop");
const consent = document.getElementById("signup-recording-consent");
const statusEl = document.getElementById("signup-recording-status");
const timeEl = document.getElementById("signup-recording-time");
const preview = document.getElementById("signup-camera-preview");

let stream = null;
let recorder = null;
let chunks = [];
let timer = null;
let uploadTimer = null;
let seconds = 0;
let sessionId = null;
let recording = false;

function updateTime() {
  seconds++;
  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const secs = String(seconds % 60).padStart(2, "0");
  timeEl.textContent = `${minutes}:${secs}`;
}

function getMimeType() {
  const types = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm"
  ];

  return types.find(type =>
    MediaRecorder.isTypeSupported(type)
  ) || "";
}

async function uploadRecording() {
  if (!chunks.length) return;

  const mimeType = recorder.mimeType || "video/webm";
  const blob = new Blob(chunks, { type: mimeType });
  if (!blob.size) return;

  const fileName = `signup_${sessionId}.webm`;
  const url = `${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(BUCKET)}/${fileName}`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        "Content-Type": mimeType,
        "x-upsert": "true"
      },
      body: blob
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error("Upload failed", res.status, body);
      statusEl.textContent = recording
        ? `Recording… last upload failed (${res.status}), still recording.`
        : "Upload failed: " + res.status;
    } else {
      statusEl.textContent = recording
        ? "Recording… uploaded so far."
        : "Recording uploaded successfully.";
    }
  } catch (error) {
    console.error("Upload error:", error);
    statusEl.textContent = recording
      ? "Recording… upload error, still recording locally."
      : "Upload failed: " + error.message;
  }
}

function resetButtons() {
  startBtn.disabled = false;
  stopBtn.disabled = true;
}

function stopTracksAndTimers() {
  clearInterval(timer);
  clearInterval(uploadTimer);
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
  }
  preview.srcObject = null;
  preview.style.display = "none";
}

// --- THE BUG: this whole block is a bare function, not a click handler. ---
// There is no `startBtn.addEventListener("click", ...)` wrapping it, so
// nothing is waiting for the user to press "Start Recording". It runs
// top-to-bottom as soon as the script itself is loaded.
async function start() {
  if (!consent.checked) {
    // in the auto-start version this check barely matters: the camera
    // prompt still fires before the student has had a chance to tick
    // the box, so this message flashes and then recording starts anyway
    // the next time start() is called (e.g. on a retry).
    statusEl.textContent = "Please agree to camera and microphone recording first.";
    return;
  }

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Camera access requires HTTPS or localhost.");
    }

    stream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true
    });

    preview.srcObject = stream;
    preview.style.display = "block";

    chunks = [];
    seconds = 0;
    sessionId = Date.now();
    timeEl.textContent = "00:00";

    const mimeType = getMimeType();

    recorder = new MediaRecorder(
      stream,
      mimeType ? { mimeType } : undefined
    );

    recorder.ondataavailable = event => {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    recorder.onstop = () => {
      recording = false;
      stopTracksAndTimers();
      statusEl.textContent = "Uploading final recording...";
      uploadRecording().finally(resetButtons);
    };

    recorder.start(1000);

    recording = true;
    timer = setInterval(updateTime, 1000);
    uploadTimer = setInterval(() => {
      if (recording) uploadRecording();
    }, UPLOAD_INTERVAL_MS);

    startBtn.disabled = true;
    stopBtn.disabled = false;
    statusEl.textContent = "Recording...";
  } catch (error) {
    console.error(error);
    statusEl.textContent = "Could not start recording: " + error.message;
  }
}

stopBtn.addEventListener("click", () => {
  if (recorder && recorder.state !== "inactive") {
    stopBtn.disabled = true;
    statusEl.textContent = "Finishing recording...";
    recorder.stop();
  }
});

window.addEventListener("beforeunload", () => {
  clearInterval(timer);
  clearInterval(uploadTimer);
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
  }
});

// THE BUG, in one line: calling start() directly means recording begins
// the instant this module is imported (i.e. the instant index.html loads),
// not when the person clicks "Start Recording".
start();
