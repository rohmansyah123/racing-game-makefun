// Sound, generated live with WebAudio — no audio files, no network.
// A sawtooth engine hum follows the player's speed, a filtered noise burst
// plays when the tyres slide, and short beeps mark the countdown and the
// finish. Everything starts on the first user gesture, as browsers require.
export function createAudio() {
  let context = null;
  let engine = null;
  let engineGain = null;
  let engineFilter = null;
  let noise = null;
  let noiseGain = null;
  let muted = false;

  function ensure() {
    if (context) {
      if (context.state === 'suspended') context.resume();
      return true;
    }
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return false;
      context = new Ctor();
    } catch {
      return false;
    }
    engine = context.createOscillator();
    engine.type = 'sawtooth';
    engine.frequency.value = 60;
    engineFilter = context.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 700;
    engineGain = context.createGain();
    engineGain.gain.value = 0;
    engine.connect(engineFilter).connect(engineGain).connect(context.destination);
    engine.start();

    const length = context.sampleRate;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    noise = context.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const noiseFilter = context.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 900;
    noiseGain = context.createGain();
    noiseGain.gain.value = 0;
    noise.connect(noiseFilter).connect(noiseGain).connect(context.destination);
    noise.start();
    return true;
  }

  function beep(frequency, seconds, when = 0) {
    if (!context || muted) return;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.22, context.currentTime + when);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + when + seconds);
    osc.connect(gain).connect(context.destination);
    osc.start(context.currentTime + when);
    osc.stop(context.currentTime + when + seconds + 0.05);
  }

  return {
    /** Call from any user gesture; safe to call every frame. */
    unlock() {
      ensure();
    },
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (noiseGain) noiseGain.gain.value = 0;
      return muted;
    },
    /** Engine pitch and tyre noise follow the player's speed and slide. */
    update(speed, skidding, racing) {
      if (!context || muted) return;
      const now = context.currentTime;
      const rpm = 55 + (Math.abs(speed) / 380) * 165;
      engine.frequency.setTargetAtTime(rpm, now, 0.06);
      engineFilter.frequency.setTargetAtTime(500 + Math.abs(speed) * 2.2, now, 0.1);
      engineGain.gain.setTargetAtTime(racing ? 0.05 : 0.02, now, 0.1);
      noiseGain.gain.setTargetAtTime(skidding ? 0.12 : 0, now, 0.05);
    },
    countBeep(final) {
      beep(final ? 880 : 440, final ? 0.5 : 0.18);
    },
    finishJingle() {
      [523, 659, 784, 1047].forEach((freq, i) => beep(freq, 0.35, i * 0.14));
    },
    lapBeep() {
      beep(660, 0.12);
      beep(880, 0.18, 0.12);
    },
  };
}
