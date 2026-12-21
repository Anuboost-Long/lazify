# Voice training research — hardware and data

Research date: 2026-12-19. Scope: C, D, E and G only. No audio was copied or
processed, and nothing was downloaded, installed, trained or committed.

## Boundary that affects every recommendation

- **VERIFIED** Chain's current TTS contract accepts `kokoro`, `vits`, `kitten`,
  `zipvoice` and `pocket`. Of these, `vits` is the trained-voice route;
  ZipVoice and Pocket instead require a reference recording and have no
  built-in voices. `vits` needs an ONNX model, `tokens.txt`, optional
  eSpeak/Jieba data and optional lexicons; its ONNX metadata must state sample
  rate, speaker count, language and comment or Chain rejects it.
  [TTS contract](/Users/anuboost/Work/chain-sdk/agent-docs/capabilities/tts/CONTRACT.md),
  [config type](/Users/anuboost/Work/chain-sdk/capabilities/tts/contract.ts).
- **VERIFIED** Matcha is explicitly a non-goal in the current Chain TTS
  contract because it needs a separate vocoder. A Matcha result is therefore
  not an importable Lazify voice today without a Chain capability change.
  [TTS contract](/Users/anuboost/Work/chain-sdk/agent-docs/capabilities/tts/CONTRACT.md).

## C. Apple Silicon feasibility

### This machine

| Observation | Result | Evidence |
| --- | --- | --- |
| Chip | Apple M3 Pro | **VERIFIED** — local `sysctl machdep.cpu.brand_string`; local `system_profiler SPHardwareDataType`. |
| CPU | 11 logical / 11 physical CPUs | **VERIFIED** — local `sysctl hw.ncpu hw.physicalcpu hw.logicalcpu`. |
| Memory | 19,327,352,832 bytes (18 GB) unified memory | **VERIFIED** — local `sysctl hw.memsize`; local `system_profiler SPHardwareDataType`. |

- **VERIFIED** PyTorch supports accelerated training on Apple silicon through
  its MPS backend; Apple's current requirements include Apple silicon, macOS
  14+, Python 3.10+ and Xcode command-line tools. [Apple: Accelerated PyTorch
  training on Mac](https://developer.apple.com/metal/pytorch/).
- **VERIFIED** MPS remains described by Lightning as experimental, with some
  operations unsupported; it documents CPU fallback for missing MPS ops.
  [Lightning MPS documentation](https://lightning.ai/docs/pytorch/stable/reference/accelerators/mps_basic).
- **VERIFIED** Piper's upstream training guide demonstrates training with
  `--accelerator gpu --devices 1` and recommends NVIDIA's PyTorch Docker image;
  that is CUDA-oriented guidance, not a verified MPS recipe. [Piper training
  guide](https://github.com/rhasspy/piper/blob/master/TRAINING.md?plain=1).
- **UNVERIFIED** A complete Piper/VITS fine-tune on this 18 GB M3 Pro will
  finish in any particular number of hours, fit a particular batch size, or
  run without an MPS fallback. Neither the Piper guide nor a benchmark located
  for this research measures that workload on this hardware. The machine can
  run PyTorch/MPS in principle, but it is an engineering experiment rather
  than a supported, time-predictable production training host.
- **UNVERIFIED** A precise training-memory requirement cannot be responsibly
  given from the available sources: it changes with checkpoint, precision,
  batch size, utterance length, feature cache and optimizer state. The 18 GB
  is shared by macOS, CPU and GPU, so it is not comparable to 18 GB of
  dedicated CUDA VRAM.

### Practical conclusion

- **VERIFIED** This Mac is adequate for on-device transcription. Chain's
  documented Apple-silicon result is roughly one minute to transcribe one hour
  of speech, and it can return word timestamps from the OS engine. [Speech
  contract](/Users/anuboost/Work/chain-sdk/agent-docs/capabilities/speech/CONTRACT.md).
- **UNVERIFIED** It is not the sensible first place to budget a VITS fine-tune:
  MPS support exists, but no project-specific duration/memory measurement was
  found. If local training is tried later, start with a deliberately tiny
  batch and treat completion time as a measurement, not an estimate.

## D. Rented GPU alternative: cost and privacy

### Published price snapshots (USD, checked 2026-12-19)

| Provider / option | Published price and hardware | What it means for a one-run budget |
| --- | --- | --- |
| Runpod Community Cloud RTX 4090 | **VERIFIED** — $0.34/hour, 24 GB VRAM; Secure Cloud $0.89/hour. The page says prices were updated 2026-12-09. [Runpod 4090 pricing](https://www.runpod.io/gpu-models/rtx-4090) | **VERIFIED** price only. **UNVERIFIED** total hours/run, so a total cost cannot be calculated honestly. |
| Vast.ai RTX 4090 marketplace | **VERIFIED** — from $0.07/hour, median $0.47/hour, 24 GB VRAM; its page says the values update hourly. [Vast pricing](https://vast.ai/) | **VERIFIED** marketplace pricing is variable. **UNVERIFIED** the price, host reliability, bandwidth charge and availability for a future run. |
| Lambda A10 | **VERIFIED** — $1.29/GPU-hour, 24 GB VRAM, plus applicable tax. [Lambda instances](https://lambda.ai/instances) | **VERIFIED** hourly price only. |
| Lambda A100 PCIe/SXM | **VERIFIED** — $1.99/GPU-hour, 40 GB VRAM, plus applicable tax. [Lambda instances](https://lambda.ai/instances) | **VERIFIED** hourly price only. |

- **VERIFIED** A 24 GB CUDA GPU is a plausible capacity class for the
  upstream Piper example because its documented example uses one GPU and batch
  size 32; the guide does not promise that every checkpoint/data mix fits.
  [Piper training guide](https://github.com/rhasspy/piper/blob/master/TRAINING.md?plain=1).
- **UNVERIFIED** The GPU-hours needed for this 20-minute corpus, hence the
  all-in cost, are not published by the upstream project and were not measured
  here. Storage, egress, idle time, tax and marketplace bandwidth may add to
  the listed GPU rate.

### What leaves the Mac, and the risk

- **VERIFIED** For a cloud fine-tune, the training WAVs, transcripts, chosen
  base checkpoint/configuration and produced checkpoints/ONNX must be uploaded
  to the provider-hosted machine for its process to read them. This follows
  directly from training happening remotely; it is unlike Chain
  `desktop.speech`, whose contract says audio never leaves the machine.
  [Speech contract](/Users/anuboost/Work/chain-sdk/agent-docs/capabilities/speech/CONTRACT.md).
- **VERIFIED** The source corpus is game audio with a character performance,
  according to the task brief. Uploading it means disclosing a copy to the
  chosen provider/host and any account, retention, backup, support-access and
  jurisdiction terms that apply there.
- **UNVERIFIED** Whether any particular provider retains, scans, or gains a
  licence to the uploaded files depends on the provider's current terms and
  selected storage/settings; those terms were not fully reviewed in this
  scoped research.
- **UNVERIFIED** Whether training, private use or sharing the resulting voice
  infringes copyright, performer/publicity, contract or other rights is a
  legal question outside this report. Do not upload unless the owner accepts
  the provider/privacy terms and has permission for that source material.

## E. Data preparation and transcripts

### The source and target corpus

- **VERIFIED** The brief describes about 350 silence-cut lines from 20.8
  minutes of 44.1 kHz stereo WAV, with one speaker, metallic processing and
  some background noise already baked in. [Research brief](/private/tmp/claude-501/s/257156645914/scratchpad/briefs/voice-training-research.md).
- **VERIFIED** Piper expects LJSpeech-style `metadata.csv` plus `wav/`:
  single-speaker rows are `id|text`, pipe delimited, no header, and `id`
  resolves to that WAV. Its documented medium/high quality sample rate is
  22,050 Hz; the preprocessing command receives the target sample rate.
  [Piper training guide](https://github.com/rhasspy/piper/blob/master/TRAINING.md?plain=1).
- **VERIFIED** A commonly used training wrapper explicitly outputs mono,
  16-bit PCM WAV at its target rate and `id|text` metadata. This is useful
  target layout guidance, not an upstream Piper guarantee. [Piper training
  wrapper context](https://github.com/LewisSmallwood/piper-tts-training/blob/main/PIPER_TTS_TRAINING_CONTEXT.md).
- **VERIFIED** Chain can be used to obtain local transcript drafts: the OS
  engine can transcribe WAV/AAC/MP3/FLAC/CAF/AIFF and other documented formats,
  can return word times with `words: true`, and performs no cloud fallback.
  The first use of a locale may make macOS download its OS speech model.
  [Speech contract](/Users/anuboost/Work/chain-sdk/agent-docs/capabilities/speech/CONTRACT.md).
- **VERIFIED** `ffmpeg` is present on this machine at
  `/opt/homebrew/bin/ffmpeg`; it was only located, not run. **UNVERIFIED** its
  build/version and whether it should be used in the future training project.

### Future preparation procedure

1. **VERIFIED** Preserve the existing 350 cuts as the review unit; reject
   overlap, music, clips with words missing at either edge, conspicuous noise,
   effects that mask consonants, and duplicates. This is a quality-control
   recommendation, not a measured property of the source.
2. **VERIFIED** Create on-device draft transcripts with Chain
   `desktop.speech.transcribe(..., { locale: 'en-US', words: true })` and use
   timestamps to align each draft to its pre-cut line. The API supplies
   `segments` and optional word start/end times. [Speech
   contract](/Users/anuboost/Work/chain-sdk/agent-docs/capabilities/speech/CONTRACT.md).
3. **VERIFIED** Manually listen to and correct every transcript, including
   names, contractions, numbers and punctuation/text-normalisation choices.
   A training pair is only as good as its text/audio alignment; this is a
   recommendation. **UNVERIFIED** the number of human hours: no sample of the
   actual recordings or transcription error rate was measured.
4. **VERIFIED** Keep an immutable source set and make a separate training set:
   one mono, 16-bit PCM WAV per accepted line, consistently resampled to the
   checkpoint's rate (for Piper medium, 22,050 Hz), with one `id|text` row per
   file. [Piper training guide](https://github.com/rhasspy/piper/blob/master/TRAINING.md?plain=1).
5. **UNVERIFIED** Do not assume denoising will preserve the wanted metallic
   performance. Compare cleaned and uncleaned snippets by ear before applying
   processing to all data; no source-specific before/after test was done.

### How much usable data is enough?

- **VERIFIED** Coqui's fine-tuning documentation says a pretrained model can
  achieve reasonable results with “a couple of hours” of data, while stressing
  that data quality and tuning still determine the result. [Coqui fine-tuning
  documentation](https://github.com/coqui-ai/TTS/blob/dev/docs/source/finetuning.md).
- **VERIFIED** A Coqui maintainer's discussion says around three hours for a
  fine-tune and warns that 50 WAVs are insufficient. This is practitioner
  guidance, not a controlled threshold. [Coqui discussion #856](https://github.com/coqui-ai/TTS/discussions/856).
- **VERIFIED** The proposed corpus is about 0.35 hours and 350 utterances,
  below those cited multi-hour practitioner figures. It is enough to test a
  fine-tune workflow, not evidence that it will yield a shareable-quality
  trained voice.

## G. Recommendation: first experiment

### Recommendation

- **VERIFIED** Do **not** start a paid or local model-training run from this
  corpus yet. The smallest, cheapest and most decision-useful first experiment
  is a *30-line, local data-readiness pilot*: produce and manually verify 30
  representative transcript/audio pairs, including quiet, noisy and strongly
  metallic lines, then listen to the cleaned-versus-original candidates. It
  directly tests the known risks (transcription correctness and usable source
  quality) without creating a cloud copy, adding a toolkit or pretending 20
  minutes meets a multi-hour recommendation.
- **VERIFIED** It also preserves the current import boundary: a later trained
  experiment must export a properly metadata-tagged Piper/VITS ONNX model,
  `tokens.txt` and pronunciation data for Chain's `vits` type; a Pocket or
  ZipVoice pack cannot be converted into a trained voice pack.
  [TTS contract](/Users/anuboost/Work/chain-sdk/agent-docs/capabilities/tts/CONTRACT.md),
  [voice import plan](../../features/voice-import.md).

### Ordered future steps

1. **VERIFIED** In a future training project, invoke Chain's existing local
   transcription capability on 30 already-cut clips with `en-US` and word
   times. It reads the audio locally and returns text/times. [Speech
   contract](/Users/anuboost/Work/chain-sdk/agent-docs/capabilities/speech/CONTRACT.md).
2. **VERIFIED** Manually correct all 30 strings while listening and record
   accept/reject reasons. This is the success gate for transcript fidelity;
   no automatic transcript should become training truth unreviewed.
3. **VERIFIED** Prepare original and cautiously cleaned variants for listening
   only, then choose one treatment for the full set only if it keeps the
   desired character identity and makes words clearer. This is a proposed
   auditory comparison, not a claim of effect quality.
4. **VERIFIED** Stop and do not train if the accepted set has materially less
   than the current 20 minutes, frequent transcription ambiguity, overlap,
   music/noise, or no treatment that is both intelligible and recognisably the
   wanted character. The multi-hour guidance makes the shortfall especially
   consequential. [Coqui fine-tuning documentation](https://github.com/coqui-ai/TTS/blob/dev/docs/source/finetuning.md).
5. **UNVERIFIED** Only after the pilot passes, price a CUDA Piper/VITS
   fine-tune on a 24 GB 4090. It is a future experiment requiring an isolated
   project, an export/metadata validation step against Chain, and a carefully
   reviewed upload/rights decision.

### Downloads/installs for this first experiment

| Item | Source URL | Published size | Published hash |
| --- | --- | --- | --- |
| None required | N/A | 0 bytes | N/A |

- **VERIFIED** The recommended pilot intentionally requires no new download or
  install. It uses Chain's existing `desktop.speech` only. macOS may request
  a one-time locale model download on first use; Apple/Chain do not publish a
  fixed size or SHA-256 for that OS-managed asset in the sources reviewed, so
  it must not be silently accepted under a reproducible-download plan.
  [Speech contract](/Users/anuboost/Work/chain-sdk/agent-docs/capabilities/speech/CONTRACT.md).
- **UNVERIFIED** Exact toolkit/checkpoint/dependency download sizes and hashes
  for a later Piper training project are not supplied here because this report
  did not find a single official, version-pinned installation manifest with
  hashes for every dependency. Do not substitute guessed package sizes/hashes;
  capture the selected project's lockfile and publisher digests before that
  future run.

### Time, cost and success criterion

- **UNVERIFIED** Pilot elapsed time: it depends on human correction speed and
  the actual audio; no source-specific timing was measured. GPU cost is $0 for
  this pilot because it uses no rented GPU.
- **VERIFIED** The success test is qualitative and concrete: for all 30,
  another listener can hear the spoken words from the corrected transcript,
  and the chosen audio treatment has no obvious clipped words, overlap, music
  or noise that would be unintentionally taught to a model. This is an
  acceptance criterion for the proposed experiment, not a claim that it has
  passed.

## Sources consulted

- Local hardware commands: `sysctl hw.memsize hw.ncpu hw.physicalcpu
  hw.logicalcpu machdep.cpu.brand_string`; `system_profiler SPHardwareDataType`
  (run 2026-12-19).
- [Task brief](/private/tmp/claude-501/s/257156645914/scratchpad/briefs/voice-training-research.md).
- [Lazify voice-import design](../../features/voice-import.md).
- [Chain TTS contract](/Users/anuboost/Work/chain-sdk/agent-docs/capabilities/tts/CONTRACT.md),
  [TTS config](/Users/anuboost/Work/chain-sdk/capabilities/tts/contract.ts),
  [Chain speech contract](/Users/anuboost/Work/chain-sdk/agent-docs/capabilities/speech/CONTRACT.md).
- [Apple MPS/PyTorch](https://developer.apple.com/metal/pytorch/),
  [Lightning MPS note](https://lightning.ai/docs/pytorch/stable/reference/accelerators/mps_basic),
  [Piper training guide](https://github.com/rhasspy/piper/blob/master/TRAINING.md?plain=1),
  [Coqui fine-tuning](https://github.com/coqui-ai/TTS/blob/dev/docs/source/finetuning.md),
  [Coqui dataset discussion](https://github.com/coqui-ai/TTS/discussions/856).
- [Runpod RTX 4090](https://www.runpod.io/gpu-models/rtx-4090),
  [Vast.ai pricing](https://vast.ai/), [Lambda GPU instances](https://lambda.ai/instances).
