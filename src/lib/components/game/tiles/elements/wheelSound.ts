let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

/** Prepares the sound. Call from a click when possible: browsers keep audio blocked until one. */
export function unlockWheelSound() {
	if (typeof AudioContext === 'undefined') return;
	try {
		context ??= new AudioContext();
		if (context.state !== 'running') void context.resume().catch(() => {});
	} catch {
		// The wheel works without sound.
	}
}

function getNoise(audio: AudioContext): AudioBuffer {
	if (!noise) {
		noise = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.03), audio.sampleRate);
		const samples = noise.getChannelData(0);
		for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
	}
	return noise;
}

function createFadeOut(audio: AudioContext, volume: number, seconds: number): GainNode {
	const gain = audio.createGain();
	gain.gain.setValueAtTime(volume, audio.currentTime);
	gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + seconds);
	gain.connect(audio.destination);
	return gain;
}

/** Plays one clack of the pointer hitting a peg: a sharp noise click over a short wooden knock. */
export function playWheelTick() {
	// Sounds started while suspended would all play at once when the audio resumes.
	if (context?.state !== 'running') return;
	const now = context.currentTime;

	const click = context.createBufferSource();
	click.buffer = getNoise(context);
	const filter = context.createBiquadFilter();
	filter.type = 'bandpass';
	filter.frequency.value = 2600;
	click.connect(filter).connect(createFadeOut(context, 0.7, 0.03));
	click.start(now);

	const knock = context.createOscillator();
	knock.type = 'triangle';
	knock.frequency.setValueAtTime(1000, now);
	knock.frequency.exponentialRampToValueAtTime(380, now + 0.05);
	knock.connect(createFadeOut(context, 0.35, 0.06));
	knock.start(now);
	knock.stop(now + 0.06);
}
