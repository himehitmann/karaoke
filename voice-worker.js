"use strict";

// Each output grain reads the source at the desired pitch. Waveform matching
// aligns its overlap with the previous grain while the output clock stays fixed.
class VoiceRenderer {
  constructor({rate, length, channels, settings}) {
    this.rate = rate;
    this.length = length;
    this.channels = channels;
    this.center = channels === 2 && settings.focus === "center";
    this.ratio = 2 ** (-settings.depth / 12);
    this.hop = Math.round(rate * .03);
    this.search = Math.round(rate * .0105);
    this.stride = Math.max(1, Math.round(rate / 6000));
    this.cursor = 0;
    this.window = Float32Array.from({length:this.hop}, (_, i) => .5 - .5 * Math.cos(Math.PI * i / this.hop));
    const voices = this.center ? 1 : channels;
    this.tails = Array.from({length:voices}, () => new Float32Array(this.hop));
    this.grains = Array.from({length:voices}, () => new Float32Array(this.hop));
    this.filters = Array.from({length:voices}, () => ({bass:0, body:0, sibilantDry:0, sibilantWet:0}));
    this.probes = [];
    for (let k = this.stride; k < this.hop - this.stride; k += 2 * this.stride) {
      this.probes.push([k, Math.round(k * this.ratio)])
    }
    const warmth = settings.warmth / 100;
    this.lowGain = 10 ** (2.1 * warmth / 20) - 1;
    this.highGain = 10 ** (-1.6 * warmth / 20) - 1;
    this.bassAlpha = 1 - Math.exp(-2 * Math.PI * 200 / rate);
    this.bodyAlpha = 1 - Math.exp(-2 * Math.PI * 3700 / rate);
    this.airAlpha = 1 - Math.exp(-2 * Math.PI * 5100 / rate)
  }

  nextBlock() {
    // Three extra hops cover both the waveform search and the interpolator.
    const count = Math.min(this.length - this.cursor, 64 * this.hop);
    const start = Math.max(0, this.cursor - 2 * this.hop);
    return {start, count, size:this.cursor - start + count + 3 * this.hop}
  }

  match(signal, expected) {
    const first = Math.max(0, expected - this.search);
    const last = Math.min(signal.length - 2 * this.hop - 2, expected + this.search);
    const tail = this.tails[0], probes = this.probes;
    let energy = 0;
    for (const [k] of probes) energy += tail[k] * tail[k];
    if (energy < probes.length * 1e-8 || last < first) return expected;
    let best = expected, bestScore = -Infinity;
    const consider = offset => {
      let dot = 0, power = 0;
      for (let i = 0; i < probes.length; i++) {
        const probe = probes[i], sample = signal[offset + probe[1]];
        dot += tail[probe[0]] * sample;
        power += sample * sample
      }
      const score = dot / Math.sqrt(energy * power + 1e-16) - .025 * Math.abs(offset - expected) / this.search;
      if (score > bestScore) { bestScore = score; best = offset }
    };
    consider(expected);
    for (let offset = first; offset <= last; offset += this.stride) consider(offset);
    const coarse = best;
    for (let offset = Math.max(first, coarse - this.stride); offset <= Math.min(last, coarse + this.stride); offset++) consider(offset);
    return best
  }

  tone(wet, dry, state) {
    // Preserve part of the unshifted consonant attack; warmth shapes the body
    // of the voice independently of pitch.
    if (this.ratio !== 1) {
      state.sibilantWet += this.airAlpha * (wet - state.sibilantWet);
      state.sibilantDry += this.airAlpha * (dry - state.sibilantDry);
      wet += .7 * ((dry - state.sibilantDry) - (wet - state.sibilantWet))
    }
    state.bass += this.bassAlpha * (wet - state.bass);
    state.body += this.bodyAlpha * (wet - state.body);
    return wet + state.bass * this.lowGain + (wet - state.body) * this.highGain
  }

  render(channels) {
    const {start, count} = this.nextBlock();
    let signals = channels;
    if (this.center) {
      const mid = new Float32Array(channels[0].length);
      for (let i = 0; i < mid.length; i++) mid[i] = .5 * (channels[0][i] + channels[1][i]);
      signals = [mid]
    }
    const pcm = new Float32Array(count * this.channels);
    for (let written = 0; written < count; written += this.hop) {
      const frame = this.cursor + written, local = frame - start;
      const take = Math.min(this.hop, count - written);
      const expected = local + Math.round((1 - this.ratio) * this.hop);
      const source = this.ratio === 1 || frame === 0 ? local : this.match(signals[0], expected);
      for (let c = 0; c < signals.length; c++) {
        const signal = signals[c], grain = this.grains[c], tail = this.tails[c];
        for (let k = 0; k < take; k++) {
          const dry = signal[local + k];
          let wet = dry;
          if (this.ratio !== 1) {
            const pos = source + k * this.ratio, index = Math.floor(pos);
            const sample = signal[index] + (pos - index) * (signal[index + 1] - signal[index]);
            wet = frame ? tail[k] + this.window[k] * (sample - tail[k]) : sample;
            const next = pos + this.hop * this.ratio, j = Math.floor(next);
            tail[k] = signal[j] + (next - j) * (signal[j + 1] - signal[j])
          }
          grain[k] = this.tone(wet, dry, this.filters[c])
        }
      }
      for (let k = 0; k < take; k++) {
        const side = this.center ? .5 * (channels[0][local + k] - channels[1][local + k]) : 0;
        const left = this.grains[0][k] + side;
        const right = this.center ? this.grains[0][k] - side : (this.grains[1] || this.grains[0])[k];
        const index=this.channels*(written+k);
        pcm[index]=left;
        if (this.channels===2) pcm[index+1]=right
      }
    }
    this.cursor += count;
    return pcm.buffer
  }
}

let renderer;
self.onmessage = ({data}) => {
  try {
    if (data.type === "init") {
      renderer = new VoiceRenderer(data);
    } else {
      const pcm = renderer.render(data.channels);
      self.postMessage({type:"pcm", pcm, position:renderer.cursor}, [pcm])
    }
    if (renderer.cursor < renderer.length) {
      self.postMessage({type:"read", ...renderer.nextBlock()})
    } else {
      self.postMessage({type:"done"})
    }
  } catch (error) {
    self.postMessage({type:"error", message:error.message})
  }
};
