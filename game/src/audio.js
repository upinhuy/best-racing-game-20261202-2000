// Every sound in the game, synthesised live with WebAudio: no audio files, nothing to
// download, nothing borrowed. The engine is two detuned sawtooth oscillators whose pitch
// follows the player's speed; the rest are short envelopes (beeps, thuds, a lap chime).
// Audio starts only after the player's first gesture, as browsers require.

export function createAudio() {
  let context = null;
  let engineOscA = null;
  let engineOscB = null;
  let engineGain = null;
  let noiseBuffer = null;
  let muted = false;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
      engineOscA = context.createOscillator();
      engineOscB = context.createOscillator();
      engineOscA.type = 'sawtooth';
      engineOscB.type = 'sawtooth';
      engineOscB.detune.value = 9;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOscA.connect(filter);
      engineOscB.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOscA.start();
      engineOscB.start();
    } catch {
      context = null;
      return false;
    }
    return true;
  }

  function unlock() {
    if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
  }

  /** The engine note follows the player's speed; silent on the title screen. */
  function engine(speedRatio, racing) {
    if (!context || muted) return;
    const target = racing ? 0.045 + speedRatio * 0.05 : 0;
    engineGain.gain.setTargetAtTime(target, context.currentTime, 0.08);
    const frequency = 55 + speedRatio * 165;
    engineOscA.frequency.setTargetAtTime(frequency, context.currentTime, 0.06);
    engineOscB.frequency.setTargetAtTime(frequency * 1.5, context.currentTime, 0.06);
  }

  function blip(frequency, seconds, type, volume, when = 0) {
    if (!context || muted) return;
    const start = context.currentTime + when;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  function noiseBurst(seconds, volume, filterFrequency) {
    if (!context || muted) return;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFrequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    source.start();
    source.stop(context.currentTime + seconds);
  }

  return {
    unlock,
    engine,
    /** The countdown ticks, then a higher GO beep. */
    countdownTick(final) {
      blip(final ? 880 : 440, final ? 0.5 : 0.16, 'square', 0.12);
    },
    /** A soft thud when the car kisses the barrier. */
    scrape() {
      noiseBurst(0.14, 0.22, 900);
    },
    /** A rising two-note chime for a completed lap. */
    lap() {
      blip(660, 0.14, 'sine', 0.14);
      blip(990, 0.3, 'sine', 0.14, 0.12);
    },
    /** A little fanfare for the finish. */
    finish() {
      [523, 659, 784, 1047].forEach((frequency, index) => blip(frequency, 0.35, 'triangle', 0.16, index * 0.13));
    },
    /** Tyre hiss while drifting; called sparingly, it is a burst, not a loop. */
    skid() {
      noiseBurst(0.2, 0.1, 2600);
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      return muted;
    },
  };
}
