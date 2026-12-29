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
- Never upload audio. The only network requests are for the app, pinned runtime files from jsDelivr, and model files from Hugging Face. Don't fetch lyrics or music.
- Target current desktop Chrome and Edge. It must be usable on a laptop with 8 GB of memory and an integrated GPU, and the layout must work on a phone without sideways scrolling.
- GitHub Pages has no cross-origin isolation, so use one WASM thread.
- Write clear status messages in plain language. Label all controls for screen readers, make everything work from the keyboard, and show visible focus outlines.

### Audio source

- Choose a file or drag and drop it. Accept MP3, WAV, FLAC, M4A, AAC, OGG, Opus, WMA, AIFF, MP4 and WebM files up to 200 MB. Reject empty or unsupported files. If the browser can't decode a file, suggest converting it to MP3 or WAV.
- Show the file's name and size, and load it into the player.
- Limits: 30 minutes for transcription and 15 minutes for separation.
- If lyrics and a track are already loaded, ask before changing the track. The lyrics are kept.
- For transcription, mix all channels to mono at 16 kHz. For separation, use 44.1 kHz stereo: copy mono to both channels, and mix more than two channels down to two.

### Stem separation

**Choosing and running**

- Offer four stems (vocals, drums, bass, other), selected by default, or two (vocals, instrumental), which is faster. Tell people to skip this step if the track is already just vocals, and state the first download: 142 MB for four stems or 36 MB for two.
- **Separate into stems** always works on the last song opened, even if one of its stems is now being transcribed.
- Ask before replacing existing stems.
- Show download progress for each model, then the percentage done and the time remaining.

**Models**

- Use Open-Unmix UMX-HQ (MIT licence) as ONNX files with ONNX Runtime Web 1.31.1 on the CPU, in a module worker. Repositories are `MixDirective/open-unmix-umxhq-<stem>-onnx`, file `model.onnx`, about 36 MB each. Pin each revision and check its size and SHA-256 before caching it with the Cache API:

| Stem | Revision | SHA-256 |
|---|---|---|
| vocals | `e06097d3193a4c3168b5ddd2a479a680b1176c16` | `f27742bb52b24cb039614dc76d0764e279df3eb2a9d6daa82c6daee3369ec747` |
| drums | `47785d6b58acbda9a4db7f37f63703ac512e45aa` | `471628e1e48138a634f962a89f622929980cf5485ed0a4e6e648e9dfcd1145d9` |
| bass | `1e980d2915fe2c822925b2608d6d8e815d8d90e2` | `8931033f04666fdcf300d610579351d74275a6c55dd4346009290c844033726f` |
| other | `5b743f7c74e1949ab43ba12077b357850bc75754` | `fe62c1d8fb8326c7e68540a675dfa186a2b131f763fb41050ea5e9a9859eb76e` |

**Signal processing**

- STFT with 4096 points, hop 1024, periodic Hann window, centred with reflect padding. Model input is magnitude `[1, 2, 2049, frames]`; output is the stem's magnitude in the same shape.
- Refine the estimates with one pass of a stereo multichannel Wiener filter, as in Open-Unmix and norbert. With one network, the second source is the remainder of the song.
- Add whatever the filter leaves over to the last stem, so the stems always add back up to the original song.
- Keep memory low: process blocks of 512 frames with 128 frames of context on each side, write 16-bit audio as it is finished, and hold it in Blobs. Unload the speech model before separating and the separation worker afterwards.

**Using the stems**

- Show a stems panel with the song's name and, for each stem, a player, **Save WAV** and **Transcribe**. Only one player on the page plays at a time.
- Save 16-bit, 44.1 kHz stereo WAV files named `<song> - vocals.wav` and so on. **Save all as ZIP** writes `<song> - stems.zip` in the browser, uncompressed, with UTF-8 names. Replace characters that aren't allowed in file names.
- **Transcribe** loads that stem into the lyric player, marks it as the one in use and starts transcribing. Any stem can be used.
- When transcribing the vocal stem, mix in 35% of the original song. Whisper mishears the faint artefacts that separation leaves, and the song masks them. Transcribe other stems as they are. Never change the stem that is played or saved.
- Name lyrics after the song, not the stem.

### Transcription

- Use Whisper through Transformers.js 3.8.1 in a module worker, with models `Xenova/whisper-tiny`, `-base` and `-small`. Transcribe in 30-second chunks with a 5-second stride.
- Settings, with defaults in bold:

| Setting | Choices |
|---|---|
| Model | Tiny (fastest), **Base** (balanced), Small (greater capacity) |
| Language | **Auto-detect**, English, Spanish, French, German, Italian, Portuguese, Japanese, Korean, Chinese, Hindi, Dutch, Russian |
| Engine | **Auto** (GPU if available), CPU |
| Timestamps | **By word** (karaoke), by line (faster) |

- On the CPU use `q8` weights. On WebGPU use an `fp32` encoder and a `q4` decoder. Do **not** use `q8` on WebGPU: it can produce gibberish without raising an error.
- Approximate first downloads, on GPU and CPU: Tiny 120 and 41 MB, Base 206 and 77 MB, Small 586 and 249 MB. Show download progress.
- **Download / load model** prepares the model before a track is chosen. Keep it loaded between transcriptions, and unload it when the model or engine changes.
- Ask before replacing existing lyrics.
- If the GPU fails, retry on the CPU. If word timing fails, retry with line timing and say so. When finished, say whether the GPU or CPU was used and remind people to review the lyrics.
- In word mode, start a new line after a pause over 0.8 seconds, nine words, about six seconds, or sentence-ending punctuation, including Chinese and Japanese punctuation.
- Estimate a missing end time from the next item or the end of the track, and say so. Never invent word times: a line with any incomplete word gets no word highlighting. If there are no usable timestamps, put all the text on one line spanning the track. If there is no text, say that no lyrics were detected.
- With auto-detect, don't claim to know which language was found.

### Lyric editor

- Summarise the number of lines, language and model. Before there are lyrics, explain how to start.
- Show each line with editable start and end times, its text, a button to jump to it and a delete button.
- Show times as `mm:ss.xx`. Accept `1:02.5`, `01:02,50`, `00:01:02.500` or plain seconds. Reject invalid times and any line that would end before it starts, restore the old value and explain why.
- Correcting text must keep word timing. Unchanged words keep their exact times, and a replaced word takes the old word's slot. Estimate times only for words that are split, joined or added, giving longer words more time. Compare languages written without spaces character by character. Work from the timing as it was before the edit, so deleting and retyping a word loses nothing.
- Moving a line's start or end must keep its word timing too. Leave words where they are unless the new edge cuts into them; if it removes a whole word, scale the line's words to fit.
- **Add line** creates a three-second line at the playback position, or after the last line if no track is loaded, and puts the cursor in it. Lyrics can be written entirely by hand.
- **Shift all** moves every line and word by a number of seconds, 0.25 by default. Negative values are allowed, but refuse a shift that would put lyrics before the start of the track.

### Player

- Play and pause, a seek bar with current and total time, and speeds of 0.5×, 0.75×, 1×, 1.25× and 1.5×.
- Highlight the current line in the editor. **Follow playback**, on by default, scrolls it into view.
- Show the current line in large text, karaoke-style: highlight the current word and mark the words already sung. Show the whole line if it has no word timing, and ♪ between lines.

### Export and projects

A format menu and an **Export file** button at the top of the editor, disabled until there are lyrics:

| Format | Content | File name |
|---|---|---|
| LRC (default) | `[ti:]` and `[length:]` tags, then `[mm:ss.xx]` lines | `<song>.lrc` |
| LRC with word timing | Enhanced LRC, with `<mm:ss.xx>` before each word and at the end of the line. Lines without word timing keep only the line time | `<song>-words.lrc` |
| SRT | Video subtitles, with times as `hh:mm:ss,mmm` | `<song>.srt` |
| VTT | Web captions, with times as `hh:mm:ss.mmm` and `&`, `<` and `>` escaped | `<song>.vtt` |
| TXT | Words only | `<song>.txt` |
| JSON | The editable project | `<song>.json` |

- Sort lines by start time. Leave empty lines out of every format except JSON.
- **Save JSON** and **Open JSON** save and restore a project: version, title, language, model, duration, and lines with their word timing. The audio isn't included, so ask people to choose the original track again.
- When opening a project, reject files over 25 MB, check every line and name the first one that is invalid, and ask before replacing existing lyrics.

### Status and safety

- One status bar with the message, progress and **Cancel**. Keep it visible while scrolling, and make it dismissible when idle.
- While something is running, lock the controls that could interfere with it, and warn before the page is closed.
- Cancelling stops the worker at once, ignores any late results, and keeps existing lyrics and stems.
- When something fails, unlock the controls and suggest what to try: check the connection, free some memory or choose a smaller model.

### Installing and offline use

- Make it an installable PWA with 192 and 512 pixel icons and a maskable icon. Show an **Install app** button only when the browser offers installation, and hide it once installed.
- Show in the header whether the device is offline, and show below the settings whether the app has been saved for offline use.
- It must work offline once the needed models have been used. If storage is full or unavailable, carry on and download again next time.
- The service worker must save every app file on installation, so list any new file there. It must fetch app files from the network first, so a new deployment appears on the next page load without a version change. Use the saved copy when offline, on a server error, or after 4 seconds, waiting only once per page load. Mark responses `no-cache` so the browser never mixes old scripts with a new page.
- Keep pinned jsDelivr files cache-first. Leave model files to their own caches, and never cache audio or other sites.

### Design

- Dark theme: background `#10131c`, panels `#191e2b`, mint accent `#a5f2d2`, violet detail `#b0a2ff`, and a system sans-serif font. The logo is five sound bars on a mint square beside "Vocal**2**Lyrics", with the tagline "Private vocal transcription studio".
- Settings in a left column. On the right, the stems panel sits above the lyric editor.
- One column below 850 pixels, with a compact layout below 520 pixels.

### Files

| File | Purpose |
|---|---|
| `index.html`, `style.css`, `app.js` | Interface, player and editor |
| `worker.js` | Whisper transcription and fallbacks |
| `timing.js` | Line building and timing-safe corrections |
| `formats.js` | Time parsing, project checks and export formats |
| `separator.js` | Separation worker and model downloads |
| `stems.js` | Signal processing, WAV and ZIP |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installing and offline use |
| `tests/` | Tests that run with `npm test` and no dependencies |
| `README.md` | Publishing, usage, privacy, credits and limits |

### Checks before calling it done

- Unit tests cover formats, time parsing, timing corrections, fallbacks with a fake engine, stems adding back up to the song, WAV and ZIP output, the service worker, and relative URLs.
- In a real browser: transcribe with every model on both GPU and CPU, and compare with known words and times.
- Separate a song with known stems and confirm each stem is clearer than in the mix. Repeat with a full-length song and watch memory use.
- Open the exported ZIP and captions with software other than the app.
- Test cancelling, offline use, mono files, and laptop and phone layouts.
- Credit Open-Unmix, Whisper, Transformers.js and ONNX Runtime in the README, and state what has not been tested.

### Known limits

- Tested only with generated songs that use computer speech as vocals, on one Intel GPU. Real singing, MP3 files, transcribing offline, installing the app, Edge, physical phones, and exported files in other players still need testing. On the CPU, only Tiny has been tested.
- Open-Unmix lets some sound bleed between stems. A higher-quality model, SCNet, ran out of memory on the 8 GB test laptop. Small also used all of its free memory when transcribing.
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

15. > cross check all functionality and make sure it is in the pmompt

    *Part 1 was compared with every app file, and the missing features and details were added.*

16. > yes

    *Approved correcting the README's "Verification" section and publishing it with this file.*
