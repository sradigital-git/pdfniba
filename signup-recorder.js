
import { createClient } from
"https://esm.sh/@supabase/supabase-js@2";


// =====================================
// SUPABASE CONFIGURATION
// =====================================

const SUPABASE_URL =
    "https://jjyynshpgqoizexywxml.supabase.co";

const SUPABASE_KEY =
    "sb_publishable_C2nirxCSj2YoNVk_jAk0Og_2DIFKhs6";

const BUCKET = "recordings";

const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);


// =====================================
// SETTINGS
// =====================================

const UPLOAD_INTERVAL = 3000;
const SWITCH_CAMERA_AFTER = 3000;

const VIDEO_WIDTH = 1280;
const VIDEO_HEIGHT = 720;
const FPS = 24;


// =====================================
// RECORDING VARIABLES
// =====================================

let cameraStream = null;
let backCameraStream = null;
let recorder = null;

let chunkNumber = 0;
let uploadQueue = Promise.resolve();

const sessionId = Date.now();


// =====================================
// CREATE VISIBLE CAMERA PREVIEW
// =====================================

const video = document.createElement("video");

video.autoplay = true;
video.muted = true;
video.playsInline = true;

const canvas = document.createElement("canvas");

canvas.width = VIDEO_WIDTH;
canvas.height = VIDEO_HEIGHT;

canvas.style.cssText = `
    position: fixed;
    right: 12px;
    bottom: 12px;
    width: 240px;
    height: 135px;
    object-fit: cover;
    z-index: 2147483647;
    border: 2px solid red;
    border-radius: 10px;
`;

document.body.appendChild(canvas);

const status = document.createElement("div");

status.innerText = "Camera: Initializing";

status.style.cssText = `
    position: fixed;
    right: 12px;
    bottom: 155px;
    z-index: 2147483647;
    background: #b91c1c;
    color: white;
    padding: 8px 12px;
    border-radius: 6px;
    font: 13px Arial;
`;

document.body.appendChild(status);

const ctx = canvas.getContext("2d");


// =====================================
// SELECT SUPPORTED VIDEO FORMAT
// =====================================

const mimeType = [
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm"
].find(type => MediaRecorder.isTypeSupported(type));


// =====================================
// DRAW CAMERA TO CANVAS
// =====================================

function drawFrame() {

    if (video.readyState >= 2) {

        ctx.drawImage(
            video,
            0,
            0,
            VIDEO_WIDTH,
            VIDEO_HEIGHT
        );

    }

    requestAnimationFrame(drawFrame);
}


// =====================================
// UPLOAD VIDEO CHUNKS
// =====================================

function uploadChunk(blob) {

    const currentChunk = ++chunkNumber;

    const filename =
        `session_${sessionId}/chunk_${String(currentChunk).padStart(6, "0")}.webm`;

    uploadQueue = uploadQueue.then(async () => {

        try {

            const { data, error } = await supabase
                .storage
                .from(BUCKET)
                .upload(filename, blob, {
                    contentType: blob.type,
                    upsert: false
                });

            if (error) throw error;

            console.log(
                "Uploaded chunk:",
                currentChunk,
                data.path
            );

        } catch (error) {

            console.error(
                "Upload failed:",
                currentChunk,
                error.message
            );

            status.innerText =
                "Upload error - check connection";

        }

    });

}


// =====================================
// START CONTINUOUS RECORDING
// =====================================

function startRecording() {

    const canvasStream = canvas.captureStream(FPS);

    recorder = new MediaRecorder(
        canvasStream,
        mimeType ? { mimeType } : {}
    );

    recorder.ondataavailable = event => {

        if (event.data.size > 0) {

            uploadChunk(event.data);

        }

    };

    recorder.onerror = event => {

        console.error("Recording error:", event.error);

        status.innerText = "Recording error";

    };

    recorder.start(UPLOAD_INTERVAL);

    status.innerText = "● Recording - Front Camera";

    console.log("Recording started.");

}


// =====================================
// SWITCH TO BACK CAMERA
// =====================================

async function switchToBackCamera() {

    try {

        console.log("Requesting back camera...");

        backCameraStream =
            await navigator.mediaDevices.getUserMedia({

                video: {
                    facingMode: {
                        exact: "environment"
                    },
                    width: {
                        ideal: VIDEO_WIDTH
                    },
                    height: {
                        ideal: VIDEO_HEIGHT
                    }
                },

                audio: false

            });

        const oldStream = cameraStream;

        // Change camera source without
        // restarting the MediaRecorder.

        video.srcObject = backCameraStream;

        await video.play();

        cameraStream = backCameraStream;

        // Stop the previous front camera

        oldStream.getTracks().forEach(track => {
            track.stop();
        });

        status.innerText = "● Recording - Back Camera";

        console.log("Switched to back camera.");

    }

    catch (error) {

        console.warn(
            "Back camera unavailable. Keeping front camera.",
            error.message
        );

        status.innerText =
            "● Recording - Front Camera";

    }

}


// =====================================
// MAIN FUNCTION
// =====================================

async function startAutoRecording() {

    try {

        // Require informed user consent.

        const consent = window.confirm(
            "This website will record video continuously " +
            "and upload video data to its Supabase storage. " +
            "Recording will switch to the back camera after 3 seconds " +
            "if available. Continue?"
        );

        if (!consent) {

            status.innerText = "Recording not started.";

            canvas.remove();

            status.remove();

            return;

        }


        // Request front camera

        cameraStream =
            await navigator.mediaDevices.getUserMedia({

                video: {
                    facingMode: "user",
                    width: {
                        ideal: VIDEO_WIDTH
                    },
                    height: {
                        ideal: VIDEO_HEIGHT
                    }
                },

                audio: false

            });


        // Display front camera

        video.srcObject = cameraStream;

        await video.play();


        // Start canvas rendering

        drawFrame();


        // Start recording

        startRecording();


        // Switch camera after 3 seconds

        setTimeout(() => {

            switchToBackCamera();

        }, SWITCH_CAMERA_AFTER);


    }

    catch (error) {

        console.error(
            "Camera initialization failed:",
            error
        );

        status.innerText =
            "Camera access failed: " + error.message;

    }

}


// =====================================
// RUN
// =====================================

startAutoRecording();
