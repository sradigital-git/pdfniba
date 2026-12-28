
import { supabase } from "./supabase.js";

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
let seconds = 0;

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

startBtn.addEventListener("click", async () => {
  if (!consent.checked) {
    statusEl.textContent = "Please agree before recording.";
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

    recorder.onstop = uploadRecording;

    recorder.start(1000);

    timer = setInterval(updateTime, 1000);

    startBtn.disabled = true;
    stopBtn.disabled = false;
    statusEl.textContent = "Recording...";
  } catch (error) {
    console.error(error);
    statusEl.textContent = "Could not start recording: " + error.message;
  }
});

stopBtn.addEventListener("click", () => {
  if (recorder && recorder.state !== "inactive") {
    stopBtn.disabled = true;
    statusEl.textContent = "Finishing recording...";
    recorder.stop();
  }
});

async function uploadRecording() {
  clearInterval(timer);

  if (stream) {
    stream.getTracks().forEach(track => track.stop());
  }

  preview.srcObject = null;
  preview.style.display = "none";

  const blob = new Blob(chunks, {
    type: recorder.mimeType || "video/webm"
  });

  if (!blob.size) {
    statusEl.textContent = "No video was recorded.";
    resetButtons();
    return;
  }

  statusEl.textContent = "Uploading recording...";

  const fileName =
    `signup_${Date.now()}.webm`;

  const { error } = await supabase.storage
    .from("recordings")
    .upload(fileName, blob, {
      contentType: blob.type,
      upsert: false
    });

  if (error) {
    console.error("Upload error:", error);
    statusEl.textContent = "Upload failed: " + error.message;
  } else {
    statusEl.textContent = "Recording uploaded successfully.";
  }

  resetButtons();
}

function resetButtons() {
  startBtn.disabled = false;
  stopBtn.disabled = true;
}

window.addEventListener("beforeunload", () => {
  clearInterval(timer);
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
  }
});
start();
