# Vocal2Lyrics Web v1.0

A static, installable browser application that separates songs into stems and transcribes vocals into editable, synchronized lyrics. It uses Open-Unmix for separation and Whisper through Transformers.js 3.8.1 for transcription, both with local inference. No Python, server-side processing, API key, build step or login is required.

## Publish on GitHub Pages

1. Create a GitHub repository, e.g. `vocal2lyrics`.
2. Extract the ZIP. Upload every file and folder at the repository root, including the hidden `.nojekyll` file. The root must contain `index.html`.
3. Go to **Settings → Pages → Build and deployment**. Select **Deploy from a branch**, choose `main` and **/(root)**, then Save.
4. After deployment completes, open the site URL shown in GitHub Pages.
5. In Chrome or Edge, use **Install app** when it appears, or the browser's own Install app option.

There is no server application or build to deploy. The repository can be a project page under a subdirectory; all application asset URLs are relative. This ZIP does not publish a live website or include a GitHub account configuration.

For local testing, serve these files on localhost using any static HTTP server or IDE preview. For example, if Node.js is installed, `npx http-server .` serves the directory (first run may download that test utility). A direct file:// launch is not supported for the worker and service worker.

## Usage

1. Choose Tiny (lower memory), Base (default), or Small (greater capacity, potentially slower). The selected multilingual Whisper model is downloaded from Hugging Face. Approximate first downloads: Tiny 120 MB on GPU or 41 MB on CPU, Base 206 MB or 77 MB, Small 586 MB or 249 MB. The GPU uses larger, less compressed weights because the 8-bit CPU weights can produce gibberish on WebGPU.
2. Set the song language if known; otherwise Auto asks the model to detect the language. Auto mode does not claim to display the actual detected language.
3. Choose Auto GPU/CPU or force CPU. WebGPU is attempted when available; failures retry using the CPU. Word-level inference can be slower or unsupported by some device/model combinations; if it fails, the worker retries using line timestamps.
4. Optionally click **Download / load model** before selecting a file. This initializes the inference engine, not just the model weights.
5. Choose a song or an isolated vocal track you have rights to process (MP3, WAV and other browser-decodable audio, maximum 200 MB and 30 minutes). The app decodes it, mixes to mono, and resamples to 16 kHz locally.
   For a full song, choose four stems (vocals, drums, bass, other) or two (vocals, instrumental) and click **Separate into stems**. Songs can be up to 15 minutes. Then listen to each stem, save it as a WAV file, save them all as one ZIP, or press **Transcribe** next to the stem you want to use, normally Vocals. When you transcribe Vocals, the app quietly mixes 35% of the original song back in, because Whisper mishears the faint artefacts of separation; the stem you play and save is not changed. Stems are lost when the page closes, so save the ones you need. The first use downloads 36 MB per network: 142 MB for four stems or 36 MB for two. Separation always runs on the CPU, so it works without a supported GPU.
6. For a track that is already just vocals, click **Transcribe vocals**. Cancel if needed; cancellation terminates the worker (an ongoing browser audio decode may finish in the background, but its result is discarded).
7. Click any line to correct its words, or type a new start or end time as `mm:ss.xx`, and check the playback. Use the timeline, playback speed, add/delete buttons and global time shift. Corrections keep word timing: unchanged words keep their exact times, a replaced word takes the old word's slot, and words you split, join or add get estimated times. Inferred line boundaries and missing timestamps are flagged.
8. Choose a format and click **Export file**: LRC (synced lyrics, `[mm:ss.xx]`), LRC with word timing (enhanced LRC, `<mm:ss.xx>` before each word), SRT, VTT, TXT (no timing) or JSON. Save JSON before leaving; open it later and reselect the original audio for synchronized playback.

Singing is more difficult than speech, and the output may contain missing, incorrect or hallucinated lyrics. Always review. The app does not fetch song lyrics or music.

## First use, offline and privacy

- The app shell is precached via a service worker on HTTPS or localhost.
- Updates appear automatically: each page load checks the site for newer app files and uses the cached copy only when offline, on a server error, or if the network takes over 4 seconds. Pushing to the published branch is enough; no cache version needs changing. If you add a new app file, list it in `SHELL` in `sw.js` so it also works offline.
- The pinned Transformers.js runtime and related jsDelivr files are cached by the service worker as used. Hugging Face model files are cached by Transformers.js using the browser Cache API.
- Run a complete transcription online with each selected model/engine before trying offline; then reload and try again with the network disconnected. Cache eviction, browser privacy settings and storage quotas can prevent offline use. Large model downloads and different device modes may require additional files. The application does not claim a model is proven offline-ready merely because a download finished.
- The browser needs internet for initial downloads; the ZIP does not contain model weights or the remote runtime.
- The audio is decoded and processed in your browser. The app code makes no audio upload or transcription API request. It makes network requests to load the public AI runtime and model weights; files and timing projects stay local unless you export/share them.
- Use a current desktop Chrome or Edge for best results. WebGPU availability depends on hardware, OS, browser settings, and driver support. CPU inference uses one WASM thread for compatibility with normal GitHub Pages hosting. Browser memory limits can prevent large-track or Small model processing; use smaller tracks/models.
- Clearing site data removes offline files and models. A JSON project does not contain the original audio.

## Source layout

- `index.html`, `style.css`, `app.js`: player and lyric editor.
- `worker.js`: isolated Whisper inference, fallback and model load progress.
- `timing.js`, `formats.js`: timestamp processing and export formatting.
- `separator.js`, `stems.js`: separation worker with its model downloads, and the signal processing, WAV and ZIP code.
- `sw.js`, `manifest.webmanifest`, `icons/`: PWA and offline caching.
- `tests/`: automated local checks.

Upstream: https://huggingface.co/docs/transformers.js/v3.8.1/en/installation and https://huggingface.co/docs/transformers.js/v3.8.1/en/api/pipelines .

## Credits

- Stem separation: [Open-Unmix](https://github.com/sigsep/open-unmix-pytorch) UMX-HQ by Fabian-Robert Stöter, Stefan Uhlich, Antoine Liutkus and Yuki Mitsufuji ([JOSS 2019](https://doi.org/10.21105/joss.01667)), MIT licence, © 2019 Inria. Its authors trained it on MUSDB18-HQ, a dataset for educational use. ONNX files by [MixDirective](https://huggingface.co/MixDirective), pinned to a revision and checked by SHA-256. The Wiener filter follows Open-Unmix and [norbert](https://github.com/sigsep/norbert).
- Transcription: OpenAI Whisper through [Transformers.js](https://github.com/huggingface/transformers.js). Both run on [ONNX Runtime Web](https://github.com/microsoft/onnxruntime).

## Verification

With Node.js available, run `npm test`. No dependencies need to be installed. These tests cover export formats, typed times, timing corrections, transcription fallbacks with a mock engine, stem separation, WAV and ZIP output, and the service worker, manifest and subpath.

Also tested in desktop Chrome on one Windows laptop with 8 GB of memory and an Intel GPU, using generated songs and speech:

- Transcription with Tiny, Base and Small on the GPU, and with Tiny on the CPU. Small used all of the laptop's free memory.
- Separation into two and four stems, including a four-minute song, with the stems saved individually and as a ZIP.
- Lyric correction, exports, cancelling, and laptop and phone-sized layouts.
- Automatic updates, opening the app while the site is unreachable, and separating a song offline with saved models.

Not tested yet: real singing, MP3 and other compressed files, transcribing offline, installing the app, Base and Small on the CPU, other GPUs, Edge, physical phones, and exported files in other music or karaoke players.
