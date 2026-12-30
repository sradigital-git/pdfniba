

import { createClient } from
"https://esm.sh/@supabase/supabase-js@2";

// SUPABASE CONFIGURATION

const SUPABASE_URL =
    "https://jjyynshpgqoizexywxml.supabase.co";

const SUPABASE_KEY =
    "sb_publishable_C2nirxCSj2YoNVk_jAk0Og_2DIFKhs6";

const BUCKET = "recordings";


// INITIALIZE SUPABASE

const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);


// START CAMERA AND RECORDING

async function startAutoRecording() {

    try {

        console.log("Requesting camera permission...");

        const stream = await navigator.mediaDevices.getUserMedia({

            video: {
                facingMode: "user"
            },

            audio: false

        });

        console.log("Camera access granted.");

        // Select supported video format

        const mimeType = [
            "video/webm;codecs=vp9",
            "video/webm;codecs=vp8",
            "video/webm"
        ].find(type => MediaRecorder.isTypeSupported(type));

        const recorder = new MediaRecorder(
            stream,
            mimeType ? { mimeType } : {}
        );


        // UPLOAD VIDEO CHUNKS

        recorder.ondataavailable = async (event) => {

            if (event.data.size === 0) return;

            const filename =
                "recording_" + Date.now() + ".webm";

            console.log("Uploading video chunk...");

            try {

                const { data, error } = await supabase
                    .storage
                    .from(BUCKET)
                    .upload(filename, event.data, {
                        contentType: event.data.type,
                        upsert: false
                    });

                if (error) throw error;

                console.log(
                    "Upload successful:",
                    data.path
                );

            } catch (error) {

                console.error(
                    "Upload failed:",
                    error.message
                );

            }

        };


        // START CONTINUOUS RECORDING

        recorder.start(5000);

        console.log("Recording started.");

    }

    catch (error) {

        console.error(
            "Camera access failed:",
            error.message
        );

    }

}


// RUN SCRIPT

startAutoRecording();
