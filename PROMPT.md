# Vocal2Lyrics: full prompt

Part 1 is a single prompt that describes the whole app as it stands on 29 December 2026. Give it to an AI coding assistant to rebuild the app or as background before extending it. Part 2 lists the original requests from the build conversation, word for word.

Keep this file current: whenever the app changes, update Part 1 to match, change its date, and add the new request to Part 2.

The first version of the app existed before that conversation, so its original prompt isn't available. Part 1 describes that version from its code.

---

## Part 1: the prompt

Build **Vocal2Lyrics**, a static, installable web app that separates songs into stems and transcribes vocals into editable, synchronized lyrics. Everything runs locally in the browser.

### Constraints

- Plain HTML, CSS and JavaScript modules. No framework, build step, server, login or API key.
- Host on GitHub Pages from the root of `main`, as a project page under a subdirectory. Use relative URLs only and include `.nojekyll`.
- Never upload audio. The only network requests are for the app, pinned runtime files from jsDelivr, and model files from Hugging Face.
- Target current desktop Chrome and Edge. It must be usable on a laptop with 8 GB of memory and an integrated GPU, and the layout must work on a phone without sideways scrolling.
- GitHub Pages has no cross-origin isolation, so use one WASM thread.
- Write clear status messages in plain language, and label all controls for screen readers.

### Audio source

- Choose or drag and drop a song or vocal track: MP3, WAV, FLAC, M4A, OGG and other formats the browser can decode, up to 200 MB.
- Limits: 30 minutes for transcription and 15 minutes for separation.
- Ask before changing the track when lyrics already exist.

### Stem separation

- Offer four stems (vocals, drums, bass, other), selected by default, or two (vocals, instrumental), which is faster.
- Use Open-Unmix UMX-HQ (MIT licence) as ONNX files with ONNX Runtime Web 1.31.1 on the CPU, in a module worker. Repositories are `MixDirective/open-unmix-umxhq-<stem>-onnx`, file `model.onnx`, about 36 MB each. Pin each revision and check its SHA-256 before caching it with the Cache API:

| Stem | Revision | SHA-256 |
|---|---|---|
| vocals | `e06097d3193a4c3168b5ddd2a479a680b1176c16` | `f27742bb52b24cb039614dc76d0764e279df3eb2a9d6daa82c6daee3369ec747` |
| drums | `47785d6b58acbda9a4db7f37f63703ac512e45aa` | `471628e1e48138a634f962a89f622929980cf5485ed0a4e6e648e9dfcd1145d9` |
| bass | `1e980d2915fe2c822925b2608d6d8e815d8d90e2` | `8931033f04666fdcf300d610579351d74275a6c55dd4346009290c844033726f` |
| other | `5b743f7c74e1949ab43ba12077b357850bc75754` | `fe62c1d8fb8326c7e68540a675dfa186a2b131f763fb41050ea5e9a9859eb76e` |

- Signal processing: decode to 44.1 kHz stereo. STFT with 4096 points, hop 1024, periodic Hann window, centred with reflect padding. Model input is magnitude `[1, 2, 2049, frames]`; output is the stem's magnitude in the same shape.
- Refine the estimates with one pass of a stereo multichannel Wiener filter, as in Open-Unmix and norbert. With one network, the second source is the remainder of the song.
- Add whatever the filter leaves over to the last stem, so the stems always add back up to the original song.
- Keep memory low: process blocks of 512 frames with 128 frames of context on each side, write 16-bit audio as it is finished, and hold it in Blobs. Unload the speech model before separating and the separation worker afterwards.
- Show each stem with a player, **Save WAV** and **Transcribe**. Add **Save all as ZIP**, using an uncompressed ZIP written in the browser. Only one player plays at a time.
- Ask before replacing existing stems.
- When transcribing the vocal stem, mix in 35% of the original song. Whisper mishears the faint artefacts that separation leaves, and the song masks them. Never change the stem that is played or saved.
- Name lyrics after the song, not the stem.

### Transcription

- Use Whisper through Transformers.js 3.8.1 in a module worker, with models `Xenova/whisper-tiny`, `-base` (default) and `-small`. Transcribe in 30-second chunks with a 5-second stride.
- Settings: model; language (auto-detect, English, Spanish, French, German, Italian, Portuguese, Japanese, Korean, Chinese, Hindi, Dutch, Russian); engine (auto or CPU); timestamps by word or by line. Allow downloading and loading a model in advance.
- On the CPU use `q8` weights. On WebGPU use an `fp32` encoder and a `q4` decoder. Do **not** use `q8` on WebGPU: it can produce gibberish without raising an error.
- If the GPU fails, retry on the CPU. If word timing fails, retry with line timing and say so.
- In word mode, start a new line after a pause over 0.8 seconds, nine words, about six seconds, or sentence-ending punctuation. Flag missing or estimated timestamps.

### Lyric editor

- Show each line with editable start and end times, its text, a seek button and a delete button. Allow adding lines and shifting all times.
- Show times as `mm:ss.xx`. Accept `1:02.5`, `01:02,50`, `00:01:02.500` or plain seconds. Reject invalid times and any line that would end before it starts, with an explanation.
- Correcting text must keep word timing. Unchanged words keep their exact times, and a replaced word takes the old word's slot. Estimate times only for words that are split, joined or added. Also support languages written without spaces.
- Moving a line's start or end must keep its word timing too.
- Provide playback with seeking and speed control, follow the current line, and highlight the current word karaoke-style.

### Export

A format menu and an **Export file** button at the top of the editor:

| Format | Content |
|---|---|
| LRC (default) | `[ti:]` and `[length:]` tags, then `[mm:ss.xx]` lines |
| LRC with word timing | Enhanced LRC, with `<mm:ss.xx>` before each word and at the end of the line |
| SRT | Video subtitles |
| VTT | Web captions, with `&`, `<` and `>` escaped |
| TXT | Words only |
| JSON | The editable project, which can be opened again |

### Status, installing and offline use

- One status bar with the message, progress and Cancel. Keep it visible while scrolling, and make it dismissible when idle. Show the time remaining during separation. Cancelling stops the worker at once and keeps existing lyrics.
- Make it an installable PWA that works offline once the needed models have been used.
- The service worker must fetch app files from the network first, so a new deployment appears on the next page load without a version change. Use the saved copy when offline, on a server error, or after 4 seconds. Mark responses `no-cache` so the browser never mixes old scripts with a new page. Keep pinned jsDelivr files cache-first.

### Design

Dark theme with a mint accent, settings in a left column, and the stems panel above the lyric editor on the right. Use one column on small screens.

### Files

| File | Purpose |
|---|---|
| `index.html`, `style.css`, `app.js` | Interface, player and editor |
| `worker.js` | Whisper transcription and fallbacks |
| `timing.js` | Line building and timing-safe corrections |
| `formats.js` | Time parsing and export formats |
| `separator.js` | Separation worker and model downloads |
| `stems.js` | Signal processing, WAV and ZIP |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installing and offline use |
| `tests/` | Tests that run with `npm test` and no dependencies |

### Checks before calling it done

- Unit tests cover formats, time parsing, timing corrections, fallbacks with a fake engine, stems adding back up to the song, WAV and ZIP output, and the service worker.
- In a real browser: transcribe with every model on both GPU and CPU, and compare with known words and times.
- Separate a song with known stems and confirm each stem is clearer than in the mix. Repeat with a full-length song and watch memory use.
- Open the exported ZIP and captions with software other than the app.
- Test cancelling, offline use, mono files, and laptop and phone layouts.
- Credit Open-Unmix, Whisper, Transformers.js and ONNX Runtime in the README, and state what has not been tested.

### Known limits

- Tested only with generated songs that use computer speech as vocals, on one Intel GPU. Real singing and MP3 files still need testing.
- Open-Unmix lets some sound bleed between stems. A higher-quality model, SCNet, ran out of memory on the 8 GB test laptop.
- Stems and unsaved edits are lost when the page closes.
- The separation models depend on a third party's Hugging Face repositories.

---

## Part 2: the original requests

Copied exactly as typed. Notes in italics explain the short replies.

1. > create a new github repository, make it so the code on this folder can be hosted on github pages, and commit everything

2. > yes, change the caching so updates show up automatically

3. > push it

4. > test a real transcription with the Tiny model

5. > yes, fix it, test all three models, and push it

   *The fix was for gibberish transcriptions on the GPU.*

6. > make sure the output of the lyrics have timeing information is a standardized format.  Make the output editable in case a user whats to correct a word.  Also allow eport of the file

7. > yes

   *Approved committing and pushing the timing, editing and export changes.*

8. > add the ability to take a full song and seperate it into different tracks or stems.  allow the save of the tracks or stems as a zip or individually.  then also allow using one of the tracks to transcribe

9. > yes

   *Approved committing and pushing stem separation.*

10. > test four stems on the live site

11. > export the full prompt as a MD file

12. > commit and push PROMPT.md

13. > export the full prompt as a MD file

    *The file already existed and was current, so nothing changed.*

14. > update the prompt for each change going forward
