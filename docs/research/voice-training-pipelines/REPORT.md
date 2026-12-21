# Custom voice training: pipelines, quality, licences (questions A, B, F)

Research only, 2026-12-19. Nothing downloaded, installed, trained or run; the owner's audio was not touched.
Web pages were read through fetch agents. Markers: **VERIFIED** (page/file named) or **UNVERIFIED** (reason given).
Not legal advice. Questions C, D, E, G are another worker's; only the hardware and Chain facts that A and B depend on are noted here.

## 0. What Chain can run today

| Chain `type` | Takes a trained voice? | Source |
|---|---|---|
| `vits` (Piper and other VITS) | Yes: `model`, `tokens`, `dataDir` (espeak-ng-data), optional `lexicon`, `dictDir`, `speakers` | VERIFIED `chain-sdk/capabilities/tts/contract.ts`, `agent-docs/capabilities/tts/CONTRACT.md` ("TtsModelConfig") |
| `kokoro`, `kitten` | Not trainable in practice (fixed voice-style files) | UNVERIFIED for training; no training path found |
| `zipvoice`, `pocket` | Reference-clone only, no fine-tune | VERIFIED CONTRACT.md |
| Matcha | **Not supported by Chain**: "No Matcha (needs a separate vocoder) until an app asks." | VERIFIED CONTRACT.md "Not in scope" |

Chain rule for `vits`: the ONNX file must carry the details the engine reads from it (sample rate, speaker count, language, comment). A Piper export straight from the author may lack them; Chain rejects `INVALID_ARGUMENT`, because the engine would otherwise exit the whole process. VERIFIED (CONTRACT.md).
**Consequence: the only export target that needs no Chain change is `vits`. A Matcha export would need a new Chain `type` plus a separate vocoder file (a Chain SDK request).**
The `voice-import.md` `trained` pack ("model file(s) and `tokens.txt` in the form `desktop.tts` loads for `vits`, plus pronunciation data") already assumes `vits`. VERIFIED (docs/features/voice-import.md).

## A. Pipelines

### A1. Piper/VITS fine-tune (maps to Chain `vits`) — the only no-Chain-change route

| Item | Finding | Marker |
|---|---|---|
| Toolkit | `OHF-Voice/piper1-gpl` (maintained fork, "Looking for Maintainers" on its README). Original `rhasspy/piper` was archived 6 Oct 2025, read-only | VERIFIED github.com/OHF-Voice/piper1-gpl; github.com/rhasspy/piper/discussions/308 banner |
| Toolkit licence | piper1-gpl: GPL-3.0 (repo sidebar; COPYING not read). rhasspy/piper: MIT | VERIFIED (LICENSE.md for MIT); GPL read from sidebar only |
| Install | Linux steps: apt `build-essential cmake ninja-build`; clone; venv; `pip install -e '.[train]'`; `./build_monotonic_align.sh`. Python/torch versions and install size not stated | VERIFIED piper1-gpl docs/TRAINING.md. Sizes UNVERIFIED (not published; torch alone is large, no number found) |
| Base checkpoint | Hosted at huggingface.co/datasets/rhasspy/piper-checkpoints: card licence "mit", 127 GB in total. File names, per-checkpoint sizes: not read | VERIFIED HF dataset card; sizes UNVERIFIED |
| Quality level | "Only `medium` quality checkpoints are supported without tweaking other settings." Medium = 22,050 Hz; low = 16,000 Hz | VERIFIED docs/TRAINING.md; legacy TRAINING.md |
| Dataset | `metadata.csv`, `\|` delimited, `file.wav\|text`; audio any format librosa reads; `--model.sample_rate` usually 22050 | VERIFIED docs/TRAINING.md |
| Fine-tune command | `python3 -m piper_tts.train fit --data.voice_name … --data.csv_path … --data.audio_dir … --model.sample_rate 22050 --data.espeak_voice <voice> --data.cache_dir … --data.config_path … --data.batch_size 32 --model.warmstart_ckpt base.ckpt` | VERIFIED docs/TRAINING.md. Warm start "will speed up training a lot, even if the checkpoint is from a different language" |
| Epochs | Fine-tune from a Piper checkpoint on under about 5 h: 2,000 epochs ("the recipe behind recent voices made from 0.9-4 h of audio"). Legacy guide: +1000 epochs when fine-tuning. No stopping rule by default | VERIFIED docs/TRAINING.md "How Long To Train"; legacy TRAINING.md; issue 191 |
| Export | `python3 -m piper_tts.train.export_onnx --checkpoint x.ckpt --output-file model.onnx`; keep the `.json` written as `--data.config_path` | VERIFIED docs/TRAINING.md |
| Convert for sherpa-onnx | Run `scripts/piper/add_meta_data.py` from k2-fsa/sherpa-onnx. It writes ONNX metadata (`model_type` "vits", `comment` "piper" (required for Piper), `language`, `voice` (espeak voice), `has_espeak` 1, `n_speakers`, `sample_rate`) and writes `tokens.txt` from the JSON's `phoneme_id_map`. The `.json` is not needed afterwards | VERIFIED k2-fsa.github.io/sherpa/onnx/tts/piper.html and raw add_meta_data.py. **Caution:** the page's inline script differs from the repo script (the repo one takes `--name --kind --lang`, adds `version: 1`, needs `iso639`); use the repo file and check the keys against Chain's check |
| Pronunciation data | `espeak-ng-data/`: download `espeak-ng-data.tar.bz2` from k2-fsa/sherpa-onnx release tag `tts-models`; "shared by all Piper models" | VERIFIED piper.html |
| Final pack for Chain | `model.onnx` (with metadata) + `tokens.txt` + `espeak-ng-data/` → Chain `vits` `{model, tokens, dataDir}` | VERIFIED by combining the two docs above; **not tested end to end** (UNVERIFIED) |

Untested risk: piper1-gpl's export format versus the sherpa-onnx script written for rhasspy/piper exports. No page confirms the pair works. UNVERIFIED — this must be the first thing a pilot checks, before any long training.

### A2. Matcha-TTS (does NOT map to a Chain type today)

| Item | Finding | Marker |
|---|---|---|
| Toolkit | `shivammehta25/Matcha-TTS`, MIT, Copyright 2023 Shivam Mehta | VERIFIED repo LICENSE |
| Checkpoints | Google Drive: `matcha_ljspeech.ckpt` 208.7 MB, `matcha_vctk.ckpt` 239.1 MB (both 11 Jan 2024). No licence text on the folder | VERIFIED Drive listing; checkpoint licence UNVERIFIED (none stated) |
| Data | 22,050 Hz; config uses `english_cleaners2`; filelist format follows NVIDIA Tacotron 2 (line format not read) | VERIFIED configs/data/ljspeech.yaml; line format UNVERIFIED |
| Fine-tune from checkpoint | **No instructions found** in README or wiki | VERIFIED absent in pages read; wiki says "first train on a larger dataset and then fine-tune" |
| Export | `python3 -m matcha.onnx.export matcha.ckpt model.onnx --n-timesteps 5` (torch >= 2.1.0); optional embedded vocoder via `--vocoder-name` + `--vocoder-checkpoint-path`. Writes no metadata | VERIFIED matcha/onnx/export.py, README |
| sherpa-onnx fit | sherpa-onnx has `scripts/matcha-tts/` for adding metadata to Matcha-TTS models (example: Persian+English, keys `model_type "matcha-tts"`, `has_espeak`, `n_speakers`, `sample_rate`, `num_ode_steps`, …). BUT the pretrained-models page says "We don't support models from https://github.com/shivammehta25/Matcha-TTS" (it means icefall-trained ones are the supported ones). The two statements conflict | VERIFIED both pages; **conflict unresolved** → UNVERIFIED whether a Matcha-TTS-trained model loads |
| Runtime files | acoustic model + separate vocoder (e.g. `vocos-22khz-univ.onnx`, `hifigan_v*`) + `tokens.txt` + `espeak-ng-data` | VERIFIED sherpa matcha.html |
| Verdict | Needs a Chain `matcha` type and vocoder handling (request to chain-sdk) plus an unresolved compatibility question. Not recommended for a first experiment | judgement |

### A3. Newer / other families in sherpa-onnx

The sherpa-onnx TTS nav lists KittenTTS, PocketTTS, SupertonicTTS, ZipVoice, Piper, MMS, plus pretrained Matcha, Kokoro, vits (incl. MeloTTS-derived). VERIFIED k2-fsa.github.io/sherpa/onnx/tts/index.html. A changelog mentions Supertonic 3 and KittenTTS/Inflect exports (UNVERIFIED: third-party pub.dev changelog snippet only).
- I did **not** open the pages for Kokoro, Kitten, Pocket, Supertonic, ZipVoice: so no fine-tune path is claimed for any of them (UNVERIFIED). Chain's own doc says ZipVoice/Pocket are reference-clone engines, not trainable voices.
- VITS-derived others: `VITS-fast-fine-tuning` was used for one Chinese sherpa voice; `icefall` for aishell3 (VERIFIED sherpa vits.html summary; second-hand). No detailed recipe read. Same `vits` Chain type would apply but the recipe is untested here.
- Not researched at all: Kokoro fine-tuning, StyleTTS2, XTTS, F5-TTS, etc., because sherpa-onnx lists no loader for them in the pages read. State as: **no other trainable route to a Chain-loadable type was found**.

## B. Quality at ~20 minutes, noise and effects

| Claim | Marker |
|---|---|
| The piper1-gpl guide's smallest cited fine-tune is 0.9 h ("recent voices made from 0.9-4 h"). 20 minutes is under anything it documents. 0.9 h at 3,300 epochs "sounded about the same" as 2,000 epochs | VERIFIED docs/TRAINING.md |
| A Piper maintainer-style reply says for datasets under 100 wavs "2-3 hours could work well" (training time, community voice, not an official benchmark) | VERIFIED rhasspy/piper discussions/308 |
| Matcha-TTS author on a 20-min dataset: "I haven't tested it…depends largely on the dataset quality and the possibility of aligning it monotonically"; studio read speech works best | VERIFIED Matcha-TTS wiki |
| Overfitting/endless training: a 120-clip fine-tune ran about 12 days with no stopping criterion; commenter warns about overfitting at that many epochs. Maintainer: watch loss and listen to samples | VERIFIED piper1-gpl issue 191 |
| The `val_mos` score "barely notices a wrong phoneme, a wrong tone, a stray accent, or prosody": so pick checkpoints by listening to unseen sentences | VERIFIED docs/TRAINING.md |
| A medium-quality base cannot be cleanly fine-tuned into a different quality tier | VERIFIED rhasspy/piper issue 647 (a reply citing a tutorial) |
| What goes wrong at 20 min (noise, instability, accent drift): **no source found that tests 15-30 min**. Expected failure modes (mispronounced words, unstable prosody) are inferred from the above, not reported | UNVERIFIED |
| Does training on audio with a baked-in effect and noise learn them? **No source found** answering this for Piper/VITS/Matcha. A VITS-style model is trained to reproduce the recorded waveform, so it would plausibly learn both effect and noise, but I found no write-up that confirms or measures it | UNVERIFIED |
| Usual advice on denoising training audio first: **not found** in Piper docs (docs/TRAINING.md has no cleaning section) or Matcha wiki. The Coqui "what makes a good dataset" page could not be read (TLS failure) | UNVERIFIED |

What the evidence does support: use a Piper checkpoint as warm start; keep the base at medium quality; 22,050 Hz; choose the checkpoint by listening, not by loss.

## F. Licences

| Item | Finding | Marker |
|---|---|---|
| Piper engine (piper1-gpl) | GPL-3.0-or-later | VERIFIED docs/LICENSING.md |
| Piper voice models | "makes no license grant of its own over voice models, and adds no restriction of its own either"; rights come from training data and trainer. Whether a trained model is a derivative work: "Piper takes no position" | VERIFIED docs/LICENSING.md |
| Fine-tuned voice | Inherits the dataset terms of every voice in its chain; walk the MODEL_CARD "Training" chain back to a from-scratch voice | VERIFIED docs/LICENSING.md |
| `piper-checkpoints` / `piper-voices` HF cards | Header licence "mit" but this does not override per-voice dataset terms | VERIFIED HF pages and LICENSING.md |
| lessac base (the example in the guides) | Trained on Lessac Blizzard 2013 corpus: "research and exploration of speech technologies", no commercial use of the synthesis | VERIFIED docs/LICENSING.md. **Do not use lessac as the base for anything shared** |
| Safer bases | Trained from scratch and permissive: `en_US-ljspeech-medium` (public domain), `en_US-hifi_tts_92-medium` (CC BY 4.0, attribution needed), `en_US-kristin-medium`, `en_US-norman-medium` (public domain), `nl_BE-rdh-medium` (CC0) | VERIFIED docs/COMMERCIAL_USE.md. Checkpoint availability of each in piper-checkpoints: UNVERIFIED |
| Non-commercial / undocumented bases | ryan, hfc_male, hfc_female (CC BY-NC-SA), amy and others: avoid | VERIFIED COMMERCIAL_USE.md |
| Voices intent | "Piper is intended for personal use and text to speech research only" | VERIFIED docs/VOICES.md |
| espeak-ng (GPL-3.0) | Chain already requires `"chain": { "gpl": true }` for any `desktop.tts` (VERIFIED CONTRACT.md). Whether espeak's GPL reaches generated audio or the voice data: Piper docs are silent | UNVERIFIED |
| Matcha-TTS toolkit | MIT. Checkpoint terms: none stated | VERIFIED / UNVERIFIED |
| Game audio as training data | The owner's Ultron lines are copyrighted game audio of a performer, and "imitating a game character and its performer" is already flagged as a provenance concern by Chain (VERIFIED VOICE_CONVERSION.md). I did not research game-audio, performer-voice or publicity-rights law. **Unknown:** whether a model trained on it is a derivative work; whether sharing it with other Lazify users is infringing. **Known:** a private, personal-use voice on the owner's own machine is the lowest-risk case; sharing the weights or audio with other users is the case with real risk and has no support in any document read. Lazify's request 38 puts responsibility for whose voice may be imitated on the app owner (VERIFIED) | UNVERIFIED (legal) |

## Summary for the next step

1. Only Piper/VITS gives a model Chain can load with zero Chain changes (`vits`); Matcha would need a new Chain type.
2. 20 minutes is below every documented fine-tune (smallest 0.9 h); no source tests it. Expect an experiment, not a guaranteed result.
3. No source says whether the metallic effect and noise are learned or what cleaning to apply; the pilot must test both.
4. Verify early that a piper1-gpl export plus `add_meta_data.py` passes Chain's `vits` metadata check.
5. Use a permissively trained base (e.g. ljspeech-medium), not lessac.
6. Apple Silicon training (question C, other worker): maintainer says it works through MPS but is "much slower and less well tested than CUDA" (VERIFIED piper1-gpl issue 115); one Mac Mini M4 user hit "Too many open files" (issue 202). Chain's host: `hw.memsize` 19,327,352,832 bytes (18 GiB), Apple M3 Pro (VERIFIED local sysctl).

## Gaps (not researched or unreadable)

Coqui docs (TLS failure); piper-checkpoints file list and sizes; Piper install size; Kokoro/Kitten/Pocket/Supertonic/ZipVoice pages; Matcha filelist line format; any denoise/effect-learning evidence; game-audio law.

## Sources

- docs/features/voice-import.md, docs/chain-sdk-requests/38-*.md (local)
- chain-sdk/capabilities/tts/contract.ts; agent-docs/capabilities/tts/CONTRACT.md, research/VOICE_CLONING.md, research/VOICE_CONVERSION.md (local)
- github.com/OHF-Voice/piper1-gpl (README, docs/TRAINING.md, LICENSING.md, COMMERCIAL_USE.md, VOICES.md, issues 115, 191, 202)
- github.com/rhasspy/piper (TRAINING.md, LICENSE.md, discussions/308, issues 340, 647, 711)
- huggingface.co/datasets/rhasspy/piper-checkpoints; huggingface.co/rhasspy/piper-voices
- k2-fsa.github.io/sherpa/onnx/tts/ (index, piper.html, pretrained_models/matcha.html, vits.html); github.com/k2-fsa/sherpa-onnx scripts/piper/add_meta_data.py, scripts/matcha-tts
- github.com/shivammehta25/Matcha-TTS (README, LICENSE, wiki "Training Matcha-TTS with different dataset & languages", matcha/onnx/export.py, configs/data/ljspeech.yaml)
