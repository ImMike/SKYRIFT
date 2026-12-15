// SKYRIFT — all sound is synthesized locally. The audio clock owns the beat;
// the render loop only needs to keep a short window of notes queued.
const clamp = v => Math.max(0, Math.min(1, Number(v) || 0));
const hz = midi => 440 * 2 ** ((midi - 69) / 12);

// Tonic, BPM, eight-bar changes. The second pass varies the upper voices.
const scores = [
  [38, 88,  'iiaabbrv'],
  [40, 112, 'iarbirab'],
  [37, 118, 'aibrambb'],
  [41, 104, 'imaairbv'],
  [38, 124, 'ibmariav'],
  [42, 128, 'amibarmv'],
  [36, 136, 'iiabmiav'],
];
// Bass and close-voiced strings, in semitones relative to the tonic.
const harmony = {
  i: [ 0, 12, 15, 19, 26], // minor add9
  a: [-4, 12, 15, 19, 20], // VI maj7
  b: [-2, 14, 17, 22, 24], // VII add9
  r: [ 3, 10, 15, 19, 26], // relative major
  m: [ 5, 12, 17, 20, 27], // iv7
  v: [-5, 14, 17, 19, 23], // dominant seventh
};
const motifs = [
  [1, 3, 2, 4, 3, 2, 3, 2],
  [2, 1, 3, 2, 4, 3, 1, 3],
  [3, 2, 1, 3, 2, 4, 3, 4],
];
const cooldown = {
  hover: .07, shot: .045, hit: .055, crit: .08, kill: .07, enemy: .11,
  boom: .1, lightning: .12, missile: .085, hurt: .16, turret: .07, bounce: .065,
};
const important = new Set(['start', 'hurt', 'level', 'chest', 'gate', 'win', 'loss']);

export class Sound {
  constructor() {
    this.musicLevel = .65;
    this.fxLevel = .8;
    this.stage = -1;
    this.musicVoices = new Set();
    this.fxVoices = new Set();
    this.last = Object.create(null);
  }

  unlock() {
    try {
      if (!this.ctx) {
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio) return;
        this.ctx = new Audio();
        this._setup();
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    } catch {
      // Web Audio may be unavailable or disabled by an embedding page.
      this.ctx?.close?.().catch(() => {});
      this.ctx = null;
    }
  }

  _setup() {
    const c = this.ctx;
    const master = c.createDynamicsCompressor();
    master.threshold.value = -12;
    master.knee.value = 10;
    master.ratio.value = 6;
    master.attack.value = .003;
    master.release.value = .17;
    master.connect(c.destination);
    const bus = (target, volume) => {
      const node = c.createGain();
      node.gain.value = volume;
      node.connect(target);
      return node;
    };
    this.music = bus(master, this.musicLevel);
    this.fx = bus(master, this.fxLevel);
    this.portal = bus(this.fx, 0);
    this.proximity = 0;
    this.strings = bus(this.music, 1);

    // Dark, staggered stereo repeats leave the drums, bass and game cues dry.
    for (const side of [-1, 1]) {
      const delay = c.createDelay();
      delay.delayTime.value = side < 0 ? .337 : .461;
      const filter = c.createBiquadFilter();
      filter.frequency.value = 2350;
      this.strings.connect(delay);
      delay.connect(filter);
      filter.connect(bus(delay, .31));
      const out = bus(this.music, .19);
      this._pan(filter, out, side * .8);
    }

    // One shared random field; different start offsets decorrelate transients.
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const partials = new Float32Array([0, 1, .35, .72, .16, .45, .1, .28, .09, .2, .04, .14, .03, .1]);
    this.drive = c.createPeriodicWave(new Float32Array(partials.length), partials);
    // Fold the root and fifth into one oscillator per side (harmonics 2:3).
    const power = new Float32Array(partials.length * 3);
    for (let i = 1; i < partials.length; i++) {
      power[2 * i] += partials[i];
      power[3 * i] += partials[i] * .68;
    }
    this.power = c.createPeriodicWave(new Float32Array(power.length), power);
  }

  _pan(node, target, pan) {
    if (pan && this.ctx.createStereoPanner) {
      const stereo = this.ctx.createStereoPanner();
      stereo.pan.value = pan;
      node.connect(stereo);
      stereo.connect(target);
    } else node.connect(target);
  }

  levels(music, sfx) {
    this.musicLevel = clamp(music);
    this.fxLevel = clamp(sfx);
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.music.gain.setTargetAtTime(this.musicLevel, now, .015);
    this.fx.gain.setTargetAtTime(this.fxLevel, now, .015);
  }

  // For noise, from/to sweep a bandpass instead of oscillator pitch.
  _voice(bus, time, wave, from, to, length, volume, opts = {}) {
    const fx = bus === this.fx;
    const pool = fx ? this.fxVoices : this.musicVoices;
    // Count queued sources too. Leave room for UI/reward cues during combat.
    if (volume < .0001 || pool.size >= (fx ? (opts.priority ? 36 : 24) : 56)) return;
    const c = this.ctx;
    const end = time + length;
    const noise = wave === 'noise';
    const src = noise ? c.createBufferSource() : c.createOscillator();
    let signal = src;
    if (noise) {
      src.buffer = this.noise;
      src.loop = true;
    } else if (wave === 'drive' || wave === 'power') src.setPeriodicWave(this[wave]);
    else src.type = wave;
    if (noise || opts.cut) {
      signal = c.createBiquadFilter();
      signal.type = noise ? 'bandpass' : 'lowpass';
      signal.Q.value = .75;
      if (!noise) signal.frequency.value = opts.cut;
      src.connect(signal);
    }
    const pitch = noise ? signal.frequency : src.frequency;
    pitch.setValueAtTime(from, time);
    if (to !== from) pitch.exponentialRampToValueAtTime(to, time + (opts.glide || length * .68));
    const env = c.createGain();
    const gain = env.gain;
    gain.value = 0;
    gain.setValueAtTime(0, time);
    gain.linearRampToValueAtTime(volume, time + (opts.attack || .003));
    if (opts.hold) gain.linearRampToValueAtTime(volume * .75, time + opts.hold);
    gain.exponentialRampToValueAtTime(volume * .002, end);
    signal.connect(env);
    this._pan(env, bus, opts.pan);
    const voice = { src, gain };
    pool.add(voice);
    src.onended = () => pool.delete(voice);
    if (noise) src.start(time, Math.random() * 2);
    else src.start(time);
    src.stop(end);
  }

  tick(intensity, stage, gate) {
    if (this.ctx?.state !== 'running') return;
    const now = this.ctx.currentTime;
    stage = Math.max(0, Math.min(6, stage | 0));
    const [key, bpm] = scores[stage];
    const stepTime = 15 / bpm;
    const energy = stage ? clamp(intensity) : 0;
    if (stage !== this.stage) {
      // Release the previous key, including notes queued just ahead of now.
      for (const { src, gain } of this.musicVoices) {
        const value = gain.value;
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(value, now);
        gain.linearRampToValueAtTime(0, now + .14);
        src.stop(now + .15);
      }
      this.stage = stage;
      this.step = 0;
      this.next = now + (this.musicVoices.size ? .31 : .018);
      this.nextHum = now;
      this.energy = energy;
      this.updated = now;
    }
    this.energy += (energy - this.energy) * (1 - Math.exp((this.updated - now) * 3));
    this.updated = now;
    const proximity = stage ? clamp(gate) : 0;
    if (Math.abs(proximity - this.proximity) > .005 || (!proximity && this.proximity)) {
      this.portal.gain.setTargetAtTime(proximity ** 1.4, now, .065);
      this.proximity = proximity;
    }
    // Start on approach, independent of the score's beat and volume.
    if (this.fxLevel && this.proximity && this.nextHum < now + .135) {
      const t = Math.max(now, this.nextHum);
      const f = hz(key + 12);
      const swell = { attack: stepTime, hold: stepTime * 8 };
      for (const pitch of [f, f + 2.4, f * 1.5]) {
        this._voice(this.portal, t, 'sine', pitch, pitch, stepTime * 11, .064, swell);
      }
      this.nextHum = t + stepTime * 8;
    }
    // A suspended tab must never drain a backlog of missed drum hits.
    if (this.next < now) this.next = now + .005;
    while (this.next < now + .135) {
      if (this.musicLevel) this._score(this.next, this.step, key, stepTime);
      this.step++;
      this.next += stepTime;
    }
  }

  _score(t, step, key, d) {
    const s = step % 16, bar = Math.floor(step / 16);
    const stage = this.stage, e = this.energy;
    const chord = harmony[scores[stage][2][bar % 8]];
    const bass = hz(key + chord[0]);
    const voice = (wave, f, beats, vol, opts = {}) =>
      this._voice(this.strings, t, wave, f, f, d * beats, vol, opts);
    const drum = (wave, from, to, length, vol, opts) =>
      this._voice(this.music, t, wave, from, to, length, vol, opts);

    if (s === 0) {
      // Detuned, alternating stereo strings overlap the next chord slightly.
      for (let i = 1; i <= 4; i++) {
        const side = i % 2 ? -1 : 1;
        const f = hz(key + chord[i]);
        const pad = { attack: d * 2.5, hold: d * 13, pan: side * .58, cut: 820 + e * 680 };
        voice('sawtooth', f * .997, 21, .046, pad);
        voice('triangle', f * 1.003, 21, .04, { ...pad, pan: -pad.pan });
      }
      if (bar % 4 === 0) drum('noise', 5200, 900, d * 14, .058, { attack: .035, pan: -.42 });
    }
    // A rotating bell figure fills the spaces around the melody.
    if (s % 2 === 0 && (s % 4 === 2 || e > .32 || bar % 4 === 3)) {
      const motif = motifs[(stage + Math.floor(bar / 4)) % motifs.length];
      const f = hz(key + chord[motif[s / 2]] + 12);
      voice('triangle', f, 4, .077, { pan: s % 4 ? .47 : -.47 });
      voice('sine', f * 2.003, 1.35, .018);
    }
    // Call and response, with a longer rest at the end of every fourth bar.
    const answer = bar % 2;
    const phrase = answer ? [3, 2, 1] : [2, 3, 4];
    const note = (answer ? [0, 6, 10] : [0, 7, 12]).indexOf(s);
    if (note >= 0 && !(bar % 4 === 3 && note > 0) && (bar % 8 < 6 || e > .5)) {
      const octave = Math.floor(bar / 8) % 2 && note === 2 ? 24 : 12;
      const f = hz(key + chord[phrase[note]] + octave);
      const len = d * (note ? 4 : 7);
      this._voice(this.strings, t, 'drive', f * .965, f, len, .09 + e * .04,
        { attack: .052, glide: .085, hold: len * .5, cut: 1450 + e * 2150, pan: -.12 });
      voice('sine', f * 1.004, len / d, .044, { attack: .065, hold: len * .45, pan: .16 });
    }

    const kick = s === 0 || s === 8 || (stage && (s === 10 || (e > .52 && (s === 3 || s === 14))));
    if (kick || (stage && s % 4 === 2)) {
      const f = s === 14 || s === 6 ? bass * 2 : bass;
      const length = d * (stage ? 3.5 : 9);
      drum('sawtooth', f, f, length, .14, { cut: 235 + 280 * e, hold: length * .47 });
      drum('sine', f, f, length, .11, { hold: length * .45 });
    }
    if (!stage) return;
    if (kick) {
      drum('sine', 148, 47, .39, .41, { glide: .065 });
      drum('noise', 3600, 450, .049, .13);
    }
    if (s === 4 || s === 12 || (bar % 4 === 3 && e > .45 && s >= 14)) {
      drum('triangle', 215, 154, .19, .16);
      drum('noise', 3300, 1250, .29, .25 + e * .08, { pan: .12 });
    }
    if (s % 2 === 0 || (e > .68 && s > 8)) {
      drum('noise', 9300, 6700, s === 14 ? .24 : .074, s % 4 === 2 ? .084 : .049, { pan: -.34 });
    }
    // Double-tracked power fifths: open downbeats and short, muted upstrokes.
    if (e > .18 && (kick || (e > .62 && [2, 6, 7, 13].includes(s)))) {
      const open = s % 8 === 0;
      const len = open ? 5 : 1.7;
      for (const side of [-1, 1]) {
        const f = bass * (1 + side * .004);
        const pick = { pan: side * .74, cut: open ? 2900 : 1180, hold: len * d * .48 };
        voice('power', f, len, (e - .18) * .21, pick);
      }
    }
  }

  play(name) {
    if (this.ctx?.state !== 'running' || !this.fxLevel) return;
    const now = this.ctx.currentTime;
    if (now - this.last[name] < (cooldown[name] || .035)) return;
    this.last[name] = now;
    const priority = important.has(name);
    const pitch = .95 + Math.random() * .1;
    const sound = (wave, from, to, length, vol, delay = 0, opts = {}) =>
      this._voice(this.fx, now + delay, wave, from, to, length, vol, { priority, ...opts });
    const air = (from, to, length, vol, delay, opts) => sound('noise', from, to, length, vol, delay, opts);
    const thump = (f, length, vol, delay = 0) =>
      sound('sine', f * pitch, f * .26, length, vol, delay, { glide: length * .24 });
    const chime = (notes, spacing, length = .55, vol = .14) => {
      const key = scores[this.stage]?.[0] ?? 38;
      notes.forEach((n, i) => {
        const f = hz(key + n);
        sound('triangle', f, f, length, vol, i * spacing, { attack: .008, pan: i % 2 ? .27 : -.27 });
        sound('sine', f * 2.01, f * 2, length * .46, vol * .36, i * spacing);
      });
    };
    switch (name) {
      case 'hover': sound('sine', 690, 910, .078, .068); break;
      case 'click': sound('triangle', 820, 485, .12, .14); air(4200, 1400, .05, .11); break;
      case 'start': chime([12, 19, 26, 27, 31], .082, .92); air(330, 4200, .72, .11, 0, { attack: .27 }); break;
      case 'shot': sound('triangle', 810 * pitch, 115, .125, .21); air(5100, 900, .115, .23); break;
      case 'pierce': sound('sawtooth', 1590 * pitch, 94, .32, .16, 0, { cut: 3100 }); air(6500, 900, .22, .26); thump(295, .21, .25); break;
      case 'roll': air(2400, 240, .42, .25, 0, { attack: .056, pan: -.27 }); thump(210, .28, .16, .08); break;
      case 'barrage':
        for (let i = 0; i < 4; i++) {
          sound('drive', 570 + i * 97, 110, .17, .18, i * .065, { pan: i % 2 ? .33 : -.33 });
          air(3700, 740, .13, .23, i * .065);
        }
        break;
      case 'bow': sound('triangle', 580 * pitch, 172, .34, .21, 0, { glide: .048 }); air(1300, 6200, .17, .2); break;
      case 'bounce': sound('sine', 520 * pitch, 1270, .15, .16); sound('triangle', 1310, 840, .14, .081, .044); break;
      case 'blink': air(620, 7800, .21, .24, 0, { pan: -.48 }); sound('sine', 410, 2350, .23, .16); air(7200, 620, .27, .2, .105, { pan: .48 }); break;
      case 'rain':
        for (let i = 0; i < 6; i++) {
          const pan = Math.random() * 1.5 - .75;
          sound('triangle', 1750 + i * 180, 190, .32, .085, i * .073, { pan });
          air(5100, 850, .23, .13, i * .073 + .06, { pan });
        }
        break;
      case 'charge': sound('drive', 98, 790, .86, .14, 0, { attack: .56, cut: 2000 }); air(230, 4500, .78, .14, 0, { attack: .52 }); break;
      case 'grenade': thump(340, .29, .28); air(870, 3400, .27, .19); sound('triangle', 960, 620, .14, .12, .055); break;
      case 'mine': thump(420, .15, .22); chime([24, 31], .13, .19, .11); break;
      case 'shield': sound('sine', 110, 620, .49, .17); chime([12, 19, 24], .045, .8, .1); break;
      case 'turret': sound('drive', 670 * pitch, 134, .104, .14); air(2400, 760, .082, .18); break;
      case 'deploy': thump(240, .37, .3); air(2800, 600, .26, .24); sound('triangle', 240, 540, .24, .15, .11); break;
      case 'jump': air(540, 2350, .25, .15); sound('sine', 190 * pitch, 360, .19, .12); break;
      case 'pad': sound('triangle', 110, 910, .49, .19); air(210, 5900, .56, .22, 0, { attack: .095 }); break;
      case 'hit': air(3100 * pitch, 760, .078, .21); thump(465, .089, .14); break;
      case 'crit': air(5900, 940, .135, .26); sound('triangle', 1780, 730, .21, .16); thump(450, .13, .2); break;
      case 'hurt': sound('drive', 188, 54, .34, .31, 0, { cut: 1450 }); air(1200, 260, .38, .29); break;
      case 'kill': thump(330, .165, .2); sound('sine', 460 * pitch, 840, .19, .105, .025); break;
      case 'boom': thump(182, .8, .43); air(3900, 170, .7, .38); air(630, 120, .98, .4, .042); break;
      case 'lightning':
        for (let i = 0; i < 4; i++) {
          air(7200, 700, .15, .29, i * .047, { pan: i % 2 ? .42 : -.42 });
          sound('sawtooth', 1460 / (1 + i), 70, .106, .115, i * .047);
        }
        thump(215, .35, .24, .11);
        break;
      case 'missile': air(660, 3500, .55, .28, 0, { attack: .045 }); sound('triangle', 180, 870, .42, .16); break;
      case 'chest': thump(310, .19, .18); chime([19, 24, 27, 34], .073, .68); break;
      case 'error': sound('triangle', 210, 170, .15, .15); sound('triangle', 170, 119, .19, .14, .105); break;
      case 'gate': thump(164, 1.4, .35); chime([0, 12, 19, 24, 31], .113, 1.54); air(200, 5200, 1.45, .23, 0, { attack: .68 }); break;
      case 'slam': air(2300, 215, .36, .41); thump(245, .52, .43); sound('drive', 125, 44, .48, .17, .027); break;
      case 'enemy': sound('drive', 335 * pitch, 72, .23, .14, 0, { cut: 1200 }); air(830, 280, .18, .12); break;
      case 'level': chime([24, 27, 31, 36], .088, .89, .18); break;
      case 'steal': chime([31, 27, 24, 19], .064, .38); air(4800, 540, .37, .16); break;
      case 'win': chime([12, 19, 24, 27, 31, 36, 38, 43], .143, 1.65, .18); air(480, 5100, 1.84, .15, 0, { attack: .84 }); break;
      case 'loss': chime([24, 19, 15, 12, 0], .23, 1.82, .18); sound('drive', 127, 42, 1.94, .14, 0, { cut: 470 }); break;
    }
  }
}
