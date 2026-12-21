const SECONDS_PER_CHARACTER = 0.07;

// Kokoro makes audio only about 1.6 times faster than it plays, so a short first sentence ends
// before a long next one exists. Holding the first one back keeps the reply in one piece.
export function startDelay(textLength: number, firstChunkSeconds: number, secondsToFirstChunk: number) {
	if (firstChunkSeconds <= 0) return 0;
	const unspoken = Math.max(0, textLength * SECONDS_PER_CHARACTER - firstChunkSeconds);
	const stillToGenerate = unspoken * (secondsToFirstChunk / firstChunkSeconds);
	return Math.min(unspoken, Math.max(0, stillToGenerate - firstChunkSeconds));
}

export interface EqBand {
	type: "lowshelf" | "highshelf" | "peaking";
	hz: number;
	db: number;
	q?: number;
}

export interface VoiceEffect {
	eq?: EqBand[];
	ring?: { delayMs: number; mix: number };
	drive?: number;
	levelDb?: number;
}

const DRIVE_CURVE_SIZE = 1024;

function driveCurve(drive: number) {
	const curve = new Float32Array(DRIVE_CURVE_SIZE);
	const gain = 1 + drive * 6;
	for (let i = 0; i < DRIVE_CURVE_SIZE; i++)
		curve[i] = Math.tanh(gain * ((i / (DRIVE_CURVE_SIZE - 1)) * 2 - 1)) / Math.tanh(gain);
	return curve;
}

// A feedforward comb (the signal plus delayed copies) rings at multiples of 1/delay: the metallic
// colour. A feedback comb would need a delay line under 128 frames, which Web Audio rounds up.
export function effectChain(context: BaseAudioContext, effect: VoiceEffect, output: AudioNode) {
	const input = context.createGain();
	let tail: AudioNode = input;
	for (const { type, hz, db, q } of effect.eq ?? []) {
		const filter = context.createBiquadFilter();
		filter.type = type;
		filter.frequency.value = hz;
		filter.gain.value = db;
		if (q) filter.Q.value = q;
		tail.connect(filter);
		tail = filter;
	}
	if (effect.ring) {
		const sum = context.createGain();
		const { delayMs, mix } = effect.ring;
		tail.connect(sum);
		for (const [taps, gain] of [
			[1, mix],
			[2, mix * mix],
		] as const) {
			const delay = context.createDelay(0.1);
			delay.delayTime.value = (delayMs * taps) / 1000;
			const copy = context.createGain();
			copy.gain.value = gain;
			tail.connect(delay).connect(copy).connect(sum);
		}
		const normalize = context.createGain();
		normalize.gain.value = 1 / (1 + mix + mix * mix);
		sum.connect(normalize);
		tail = normalize;
	}
	if (effect.drive) {
		const shaper = context.createWaveShaper();
		shaper.curve = driveCurve(effect.drive);
		shaper.oversample = "2x";
		tail.connect(shaper);
		tail = shaper;
	}
	const level = context.createGain();
	level.gain.value = 10 ** ((effect.levelDb ?? 0) / 20);
	const limiter = context.createDynamicsCompressor();
	limiter.threshold.value = -6;
	limiter.knee.value = 6;
	limiter.ratio.value = 8;
	limiter.attack.value = 0.003;
	limiter.release.value = 0.1;
	tail.connect(level).connect(limiter).connect(output);
	return input;
}

const EFFECT_TAIL_MS = 100;

export function createVoiceOutput(sampleRate: number, effect?: VoiceEffect, volume = 1) {
	const context = new AudioContext();
	const master = context.createGain();
	master.gain.value = volume;
	master.connect(context.destination);
	const sink = effect ? effectChain(context, effect, master) : master;
	let nextStart = 0;
	let lastSource: AudioBufferSourceNode | null = null;

	return {
		play(chunk: Int16Array, delaySeconds = 0) {
			const buffer = context.createBuffer(1, chunk.length, sampleRate);
			buffer.copyToChannel(
				Float32Array.from(chunk, (sample) => sample / 32768),
				0,
			);
			const source = context.createBufferSource();
			source.buffer = buffer;
			source.connect(sink);
			nextStart = Math.max(context.currentTime + 0.02 + delaySeconds, nextStart);
			source.start(nextStart);
			nextStart += buffer.duration;
			lastSource = source;
		},
		finished: () =>
			new Promise<void>((resolve) => {
				if (!lastSource) return resolve();
				lastSource.onended = () => (effect ? setTimeout(resolve, EFFECT_TAIL_MS) : resolve());
			}),
		close() {
			void context.close().catch(() => undefined);
		},
	};
}
