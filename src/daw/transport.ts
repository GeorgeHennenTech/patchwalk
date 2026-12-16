// Plays a song: every track on one audio clock. Each step is handed to the clock a little before it is due,
// so the beat never depends on how busy the page is, and the song is read afresh for every step, so an edit
// made while it plays is heard the next time that step comes round.
import { Engine } from "../synth/engine";
import { Kit } from "./kit";
import { audibleOf, stepSeconds, type Pad } from "./drums";
import { clockOf, type Clock } from "./tempo";
import { chainShape, type Device } from "./devices";
import { chainReady, devicesSettled, prepareDevices } from "./fxnodes";
import { newContext } from "../synth/quality";
import { buildDevice, type LiveDevice } from "./fxnodes";
import { faderGain, masterGain, sendGain, songEvents, type Song } from "./song";
import { automate, automateEvents, hasAutomation, movesBetween } from "./automation";
import { followStep, hasMods, modulate, modValue, type Mod } from "./modulate";
import { playSample, type SampleVoice } from "./sampler";

/** The id of the strip that holds the effects on everything. */
export const MASTER = "master";
const AHEAD = 0.12, EVERY_MS = 25;
export interface Loop { start: number; bars: number }

/** Average level, width and likeness of two sides (see `Transport.stereo`). Pure, so it can be tested. */
export function stereoOf(l: ArrayLike<number>, r: ArrayLike<number>): { average: number; width: number; alike: number } {
  let ll = 0, rr = 0, lr = 0, mid = 0, side = 0; const n = Math.min(l.length, r.length);
  for (let i = 0; i < n; i++) { const x = l[i]!, y = r[i]!; ll += x * x; rr += y * y; lr += x * y; mid += ((x + y) / 2) ** 2; side += ((x - y) / 2) ** 2; }
  const db = (v: number) => 10 * Math.log10(v / Math.max(1, n) + 1e-12);
  return { average: db((ll + rr) / 2), width: side < 1e-12 ? -120 : db(side) - db(mid), alike: ll > 1e-12 && rr > 1e-12 ? lr / Math.sqrt(ll * rr) : 1 };
}
export class Transport {
  ctx?: AudioContext;
  private kit?: Kit;
  private master?: GainNode;
  /** Per track: where its instrument plays into, its effects, and its level. Instrument -> ins -> effects -> outs -> master. */
  private ins = new Map<string, GainNode>();
  private outs = new Map<string, GainNode>();
  private chains = new Map<string, { shape: string; live: Map<string, LiveDevice>; /** what the track's input was plugged into */ first: AudioNode; /** sidechain wires: from another track's input to a device here */ sides: [AudioNode, AudioNode, number][] }>();
  private meterL?: AnalyserNode;
  private meterR?: AnalyserNode;
  private engines = new Map<string, { engine: Engine; patch: unknown }>();
  /** Per track, after its level: where it sits between left and right, and a tap for its meter. */
  private pans = new Map<string, StereoPannerNode>();
  private taps = new Map<string, AnalyserNode>();
  /** Send wires, by "track>return": a gain from the track (after its level and pan) into the return's input. */
  private sends = new Map<string, GainNode>();
  /** Per synth track: a gate between its synth and its input, shut while the track plays a sampler instead. */
  private gates = new Map<string, GainNode>();
  private timer?: number;
  /** The audio-clock time of step 0 of this run, and the next step (counting on for ever) not yet handed over. */
  private began = 0;
  private next = 0;
  private due: { step: number; at: number }[] = [];
  private shown = -1;
  /** The place in the song (in steps) that automation is read at; -1 when the song is not playing. */
  private place = -1;
  private looped?: Loop;
  /** The looped stretch. Changing it while the song plays keeps the step being played in its place in time. */
  get loop(): Loop | undefined { return this.looped; }
  set loop(next: Loop | undefined) { const was = this.clock(); this.looped = next; this.anchor(was, this.read().swing); }
  /** When each step is played, as the song, its loop and the lanes switched off now stand. */
  private clock(song = this.read()): Clock { return clockOf(song, this.looped, this.off); }
  /** The steps fall at other times now than `was` gives: shift the start of the run so that the next one due still comes when it was going to. */
  private anchor(was: Clock, swing: number): void { if (!this.playing) return; const song = this.read(); this.began += was.at(this.next, swing) - this.clock(song).at(this.next, song.swing); }
  /** The metronome: a click on every beat while the song plays. */
  click = false;
  /** `given`: a context to make the sound in instead of the speakers' own (used to work a whole song out as a file). */
  constructor(private read: () => Song, private readonly given?: BaseAudioContext) {}
  get playing(): boolean { return this.timer !== undefined; }
  private boot(): void {
    if (this.ctx) return;
    this.ctx = (this.given ?? newContext()) as AudioContext;
    this.master = this.ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(this.ctx.destination);
    const split = this.ctx.createChannelSplitter(2);
    this.meterL = this.ctx.createAnalyser(); this.meterR = this.ctx.createAnalyser();
    this.meterL.fftSize = this.meterR.fftSize = 2048;
    this.master.connect(split); split.connect(this.meterL, 0); split.connect(this.meterR, 1);
    this.kit = new Kit(this.ctx, this.master);
    void prepareDevices(this.ctx).then(() => this.sync(), () => undefined);
  }
  /** Bring the audio in line with the song: a gain per track, a synth per synth track, levels, mutes and sounds. */
  /** Automation lanes switched off for now: a control was moved by hand, and it stays where it was put until the learner asks for the automation back. */
  private off: ReadonlySet<string> = new Set();
  get autoOff(): ReadonlySet<string> { return this.off; }
  set autoOff(next: ReadonlySet<string>) { const was = this.clock(); this.off = next; this.anchor(was, this.read().swing); }
  /** While the tempo moves: the moment bar 1 would have begun had it always been what it is now, which is what a device that counts bars needs. */
  private origin(bpm: number): number { const c = this.place >= 0 ? this.clock() : undefined; return c?.moving ? Math.round((this.ctx!.currentTime - c.place(this.ctx!.currentTime - this.began) * stepSeconds(bpm)) * 1e4) / 1e4 : this.began; }
  /** Where each knob that a modulator moves is right now (0 to 1 along its travel), by `overKey`; empty while the song stands still. */
  readonly moved = new Map<string, number>();
  /** Taps before a track's effects and level, for followers: a follower that moves its own track's level must not hear the result. */
  private hears = new Map<string, AnalyserNode>();
  private follows = new Map<string, { v: number; at: number }>();
  /** What a follower gives at this moment: how loud the track it listens to is, smoothed by its rise and fall. */
  private follow(strip: string, m: Mod): number {
    const ctx = this.ctx!, key = `${strip}|${m.id}`, was = this.follows.get(key), source = m.source || strip, from = this.ins.get(source);
    if (was && was.at === ctx.currentTime) return was.v;
    let tap = this.hears.get(source); if (!tap && from) { tap = ctx.createAnalyser(); tap.fftSize = 2048; from.connect(tap); this.hears.set(source, tap); }
    let peak = 0; if (tap && from) { const x = new Float32Array(tap.fftSize); tap.getFloatTimeDomainData(x); for (const s of x) { const a = Math.abs(s); if (a > peak) peak = a; } }
    const v = followStep(was?.v ?? 0, peak, m, was ? ctx.currentTime - was.at : 0.025); this.follows.set(key, { v, at: ctx.currentTime });
    return v;
  }
  /** What a modulator gives right now, to be drawn: nothing while the song stands still. */
  modNow(strip: string, m: Mod): number | undefined { return this.place < 0 || !m.on ? undefined : m.kind === "follow" ? this.follows.get(`${strip}|${m.id}`)?.v : modValue(m, this.place); }
  /** each strip's own way to the master, after its sends are taken */
  private dry = new Map<string, GainNode>();
  sync(): void {
    if (!this.ctx) return;
    // while the song plays, automated settings are where their lanes put them at this moment
    this.moved.clear();
    const ctx = this.ctx, song: Song = this.place >= 0 ? modulate(automate(this.read(), this.place, this.autoOff), this.place, (strip, m) => this.follow(strip, m), this.moved) : this.read(), on = audibleOf(song.tracks), t = ctx.currentTime, origin = this.origin(song.bpm);
    this.master!.gain.setTargetAtTime(masterGain(song.volume), t, 0.015);
    // a soloed return is heard alone: the tracks still play and still send to it, but their own way to the master is shut
    const soloed = song.returns.some((r) => r.solo);
    // every track and every return track has the same strip: input -> effects -> level -> pan -> master
    const strips: { id: string; level: number; pan: number; devices: Device[]; heard: boolean }[] = [{ id: MASTER, level: 80, pan: 0, devices: song.masterFx ?? [], heard: true }, ...song.tracks.map((x, i) => ({ id: x.id, level: x.level, pan: x.pan, devices: x.devices, heard: on[i]! })), ...song.returns.map((x) => ({ id: x.id, level: x.level, pan: x.pan, devices: x.devices, heard: soloed ? !!x.solo : !x.mute }))];
    for (const strip of strips) if (!this.outs.has(strip.id)) { const out = ctx.createGain(), pan = ctx.createStereoPanner(), tap = ctx.createAnalyser(); out.gain.value = 0; tap.fftSize = 1024; out.connect(pan); const dry = ctx.createGain(); pan.connect(dry); dry.connect(strip.id === MASTER ? this.master! : this.ins.get(MASTER)!); this.dry.set(strip.id, dry); pan.connect(tap);   // every strip plays into the master's effects; the master's own strip (made first) plays into the master volume
      this.outs.set(strip.id, out); this.pans.set(strip.id, pan); this.taps.set(strip.id, tap); this.ins.set(strip.id, ctx.createGain()); }
    for (const strip of strips) {
      const out = this.outs.get(strip.id)!, input = this.ins.get(strip.id)!;
      out.gain.setTargetAtTime(strip.heard ? faderGain(strip.level) : 0, t, 0.015);
      this.dry.get(strip.id)?.gain.setTargetAtTime(soloed && song.tracks.some((x) => x.id === strip.id && !x.solo) ? 0 : 1, t, 0.015);
      this.pans.get(strip.id)?.pan.setTargetAtTime(strip.pan / 100, t, 0.015);
      // The effects: wired again only when a device is added, removed or moved, or told to listen to a different
      // track; a setting is changed in place. "~": some devices are still loading and are passed by until they are.
      const listens = (d: Device) => ((d.p.side ?? 0) > 0 ? song.tracks[d.p.side! - 1]?.id : undefined);
      const shape = chainShape(strip.devices) + (chainReady(ctx, strip.devices) ? "" : "~") + strip.devices.map((d) => `@${listens(d) ?? ""}`).join(""), have0 = this.chains.get(strip.id);
      if (!have0 || have0.shape !== shape) {
        if (have0) { try { input.disconnect(have0.first); } catch { /* already apart */ } for (const [from, to, at] of have0.sides) { try { from.disconnect(to, 0, at); } catch { /* already apart */ } } have0.live.forEach((l) => l.dispose()); }
        const live = new Map<string, LiveDevice>(), sides: [AudioNode, AudioNode, number][] = [];
        let from: AudioNode = input, first: AudioNode | undefined;
        for (const d of strip.devices) { const l = buildDevice(ctx, d, song.bpm, origin); if (!l) continue; from.connect(l.input); first ??= l.input; from = l.output; live.set(d.id, l);
          const heard = listens(d), source = heard ? this.ins.get(heard) : undefined;       // a sidechain: the other track's sound before its effects and level
          if (l.side && source) { const at = l.sideIn ?? 1; source.connect(l.side, 0, at); sides.push([source, l.side, at]); } }
        from.connect(out);
        this.chains.set(strip.id, { shape, live, first: first ?? out, sides });
      } else for (const d of strip.devices) have0.live.get(d.id)?.update(d, song.bpm, origin);
    }
    // Sends: some of a track, after its level and pan, into a return track's input. A wire is made the first
    // time a send is turned up and taken away when its track or its return goes.
    const wanted = new Set<string>();
    for (const track of song.tracks) for (const ret of song.returns) {
      const v = track.sends?.[ret.id] ?? 0, key = `${track.id}>${ret.id}`; let wire = this.sends.get(key);
      if (!wire && v > 0) { wire = ctx.createGain(); wire.gain.value = 0; this.pans.get(track.id)!.connect(wire); wire.connect(this.ins.get(ret.id)!); this.sends.set(key, wire); }
      if (wire) { wire.gain.setTargetAtTime(sendGain(v), t, 0.015); wanted.add(key); }
    }
    for (const [key, wire] of this.sends) if (!wanted.has(key)) { wire.disconnect(); const from = this.pans.get(key.split(">")[0]!); try { from?.disconnect(wire); } catch { /* already apart */ } this.sends.delete(key); }
    for (const track of song.tracks) {
      if (track.kind !== "synth") continue;
      const have = this.engines.get(track.id), input = this.ins.get(track.id)!;
      if (!have) { const gate = ctx.createGain(); gate.connect(input); this.gates.set(track.id, gate); const engine = new Engine(track.patch, ctx, gate); if (ctx.state === "running") void engine.start(); this.engines.set(track.id, { engine, patch: track.patch }); }
      else if (have.patch !== track.patch) { have.engine.update(track.patch); have.patch = track.patch; }
      this.gates.get(track.id)?.gain.setTargetAtTime(track.sampler ? 0 : 1, t, 0.01);    // a sampler track's synth is still there for the keys' hook, but is not heard
    }
    for (const [id, out] of this.outs) {
      if (strips.some((x) => x.id === id)) continue;
      const e = this.engines.get(id);
      if (e) { e.engine.stopScheduled(); e.engine.dispose(); this.engines.delete(id); this.gates.get(id)?.disconnect(); this.gates.delete(id); }
      out.disconnect(); this.pans.get(id)?.disconnect(); this.pans.delete(id); this.dry.get(id)?.disconnect(); this.dry.delete(id); this.taps.delete(id); this.outs.delete(id); this.ins.get(id)?.disconnect(); this.ins.delete(id); this.hears.delete(id); this.chains.get(id)?.live.forEach((l) => l.dispose()); this.chains.delete(id);
    }
  }
  /** Make sure sound can be made (call from a click or a key press). */
  ready(): void {
    this.boot();
    void this.ctx!.resume().then(() => { for (const e of this.engines.values()) void e.engine.start(); });
    this.sync();
  }
  /** The synth of a synth track, once there is one. */
  engine(trackId: string): Engine | undefined { this.boot(); this.sync(); return this.engines.get(trackId)?.engine; }
  /** Decode one of the learner's sounds. Works before anything has been played. Gives back its length in seconds. */
  load(id: string, bytes: ArrayBuffer): Promise<number> { this.boot(); return this.kit!.load(id, bytes); }
  forget(id: string): void { this.kit?.forget(id); }
  /** A stored sound's samples, one array per side, and its rate; nothing when it is not loaded. */
  sound(id: string): { channels: Float32Array[]; rate: number } | undefined { const b = this.kit?.buffer(id); return b ? { channels: Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, c) => b.getChannelData(c)), rate: b.sampleRate } : undefined; }
  peaks(id: string, n?: number): number[] { return this.kit?.peaks(id, n) ?? []; }
  seconds(id: string): number { return this.kit?.seconds(id) ?? 0; }
  /** How loud the left and right sides of everything are right now, in dB (very low when silent). */
  levels(): { left: number; right: number } {
    const read = (a?: AnalyserNode) => { if (!a) return -120; const b = new Float32Array(a.fftSize); a.getFloatTimeDomainData(b); let s = 0; for (const v of b) s += v * v; return 10 * Math.log10(s / b.length + 1e-12); };
    return { left: read(this.meterL), right: read(this.meterR) };
  }
  /**
   * The whole mix right now, for the master's readout: its average level in dB (not the peak), how wide it is
   * (the level of what differs between the two sides against what they share, in dB: very negative is mono)
   * and how alike the sides are (1 the same, 0 unrelated, -1 opposite: a mix near -1 vanishes on one speaker).
   */
  stereo(): { average: number; width: number; alike: number } {
    const a = this.meterL, b = this.meterR; if (!a || !b) return { average: -120, width: -120, alike: 1 };
    const l = new Float32Array(a.fftSize), r = new Float32Array(b.fftSize); a.getFloatTimeDomainData(l); b.getFloatTimeDomainData(r);
    return stereoOf(l, r);
  }
  /** How loud one track is right now, after its level and pan: its peak in dB (very low when silent). */
  trackLevel(trackId: string): number { const a = this.taps.get(trackId); if (!a) return -120; const b = new Float32Array(a.fftSize); a.getFloatTimeDomainData(b); let m = 0; for (const v of b) { const x = Math.abs(v); if (x > m) m = x; } return 20 * Math.log10(m + 1e-6); }
  /**
   * Work the whole song out as sound, start to finish, faster than it plays: for saving it as a file. Only on a
   * transport that was given an offline context. Every hit and note is handed over at once, then the browser
   * renders. `tail` seconds are left at the end for echoes and reverb to die away.
   */
  async render(): Promise<AudioBuffer> {
    this.boot();
    const ctx = this.ctx as unknown as OfflineAudioContext, song = this.read();
    await prepareDevices(ctx);
    this.began = 0.05; this.sync();
    await devicesSettled(ctx);   // a device whose inside is fetched (the pitch shifter) must be in place before the first sample
    const steps = song.bars * 16, modded = hasMods(song), moving = hasAutomation(song) || modded;
    const clock = clockOf(song);
    const hand = (n: number) => { for (const e of songEvents(automateEvents(song, n), n, n + 1, undefined, undefined, undefined, clock)) {
      const at = this.began + e.at;
      if (e.kind === "hit") this.kit!.hit(e.pad, at, e.strength, this.ins.get(e.track) ?? this.master!, e.track);
      else if (e.kind === "audio") this.playAudio(e, at);
      else this.playNote(song, e.track, e.note, at, e.seconds, e.velocity);
    } };
    // The browser is paused at every sixteenth. There the automated settings are moved, and the hits and notes
    // of the step after are handed over: one step ahead, as when the song plays live. (Handing the whole song
    // over at the start made every note exist from the first moment, so a song twice as long took about four
    // times as long to work out, and a 32-bar song with eight tracks did not finish in ten minutes.)
    // Whatever happens while it is paused, it must be let go, or the export would wait for ever.
    hand(0);
    for (let n = 0; n < steps; n++) { const at = this.began + clock.time(n), long = clock.len(n); void ctx.suspend(at).then(() => {
      try { if (moving) { this.place = n; this.sync(); } for (const e of this.engines.values()) e.engine.slowStep();   // knobs that an LFO or envelope moves by code (wavetable position, warp and the like)
        if (n + 1 < steps) hand(n + 1); } catch (e) { console.warn(`export: step ${n} could not be prepared`, e); } finally { void ctx.resume(); }
    }).catch(() => undefined);
      // Between two sixteenths the automated settings are moved as often as when the song plays live (about every
      // 25 ms), where a line really moves. Once a sixteenth alone made fast sweeps step in the saved file.
      if (moving && (modded || movesBetween(song, n, n + 1))) { const parts = Math.min(8, Math.ceil(long / 0.025));
        for (let k = 1; k < parts; k++) void ctx.suspend(at + (k / parts) * long).then(() => { try { this.place = n + k / parts; this.sync(); } catch (e) { console.warn(`export: automation in step ${n} could not be moved`, e); } finally { void ctx.resume(); } }).catch(() => undefined); }
    }
    const buf = await ctx.startRendering(); this.place = -1;
    return buf;
  }
  /** The sound at a device that shows it (spectrum, tuner). */
  analyser(trackId: string, deviceId: string): AnalyserNode | undefined { return this.chains.get(trackId)?.live.get(deviceId)?.analyser; }
  /** How many dB a device is turning the sound down by right now, when it is one that says. */
  reduction(trackId: string, deviceId: string): number | undefined { return this.chains.get(trackId)?.live.get(deviceId)?.reduction?.(); }
  /** Strike one pad now, for trying a sound. */
  hitPad(trackId: string, pad: Pad, strength = 0.85): void {
    this.ready();
    this.kit!.hit(pad, this.ctx!.currentTime + 0.005, strength * (pad.level / 100), this.ins.get(trackId) ?? this.master!, trackId);
  }
  /** Play one note of a synth track now, for trying a key. */
  note(trackId: string, note: number, seconds = 0.3, velocity = 100): void {
    this.ready();
    this.playNote(this.read(), trackId, note, this.ctx!.currentTime + 0.005, seconds, velocity);
  }
  /** The sound files of audio clips that are playing or about to: stopped when the song stops. */
  private audio = new Set<AudioBufferSourceNode>();
  /** Play a stretch of an audio clip's sound file. */
  private playAudio(e: { track: string; sample: string; offset: number; seconds: number; rate: number; rates?: [number, number][]; gain: number; reverse?: boolean; fade?: [number, number][] }, at: number): void {
    const ctx = this.ctx!, buffer = e.reverse ? this.kit!.reversed(e.sample) : this.kit!.buffer(e.sample), to = this.ins.get(e.track);
    if (!buffer || !to || e.offset >= buffer.duration) return;
    const src = ctx.createBufferSource(), g = ctx.createGain(), start = Math.max(at, ctx.currentTime), end = start + e.seconds, edge = Math.min(0.004, e.seconds / 4);
    src.buffer = buffer; src.playbackRate.value = e.rate; for (const [x, rate] of e.rates ?? []) src.playbackRate.setValueAtTime(rate, start + x);
    // a few milliseconds of fade at each end, so a cut in the middle of a sound does not click
    const line = e.fade ?? [[0, 1], [e.seconds, 1]] as [number, number][];
    const level = (x: number) => { const n = line.findIndex((p) => p[0] >= x); if (n <= 0) return e.gain * line[n < 0 ? line.length - 1 : 0]![1]; const [x0, v0] = line[n - 1]!, [x1, v1] = line[n]!; return e.gain * (v0 + ((v1 - v0) * (x - x0)) / Math.max(1e-9, x1 - x0)); };
    g.gain.setValueAtTime(e.offset > 0.001 ? 0 : level(0), start); g.gain.linearRampToValueAtTime(level(edge), start + edge);
    for (const [x] of line) if (x > edge && x < e.seconds - edge) g.gain.linearRampToValueAtTime(level(x), start + x);
    g.gain.linearRampToValueAtTime(level(e.seconds - edge), end - edge); g.gain.linearRampToValueAtTime(0, end);
    src.connect(g).connect(to); src.start(start, e.offset); src.stop(end + 0.01);
    this.audio.add(src); src.onended = () => { this.audio.delete(src); g.disconnect(); };
  }
  /** One note of a track at a time: through its sampler when it has one (and the file is loaded), otherwise its synth. */
  private playNote(song: Song, trackId: string, note: number, at: number, seconds: number, velocity: number): void {
    const t = song.tracks.find((x) => x.id === trackId), set = t?.kind === "synth" ? t.sampler : undefined;
    if (!set) { this.engines.get(trackId)?.engine.playAt(note, at, seconds, velocity); return; }
    const buffer = this.kit!.buffer(set.sample), to = this.ins.get(trackId);
    if (buffer && to) playSample(this.ctx!, buffer, set, note, at, velocity, to, seconds);
  }
  /** A key played by hand on a sampler track: down starts the note, up lets it go. Says whether the track has a sampler (so the synth should stay silent). */
  private keys = new Map<string, SampleVoice>();
  samplerKey(trackId: string, note: number, on: boolean, velocity = 100): boolean {
    const t = this.read().tracks.find((x) => x.id === trackId), set = t?.kind === "synth" ? t.sampler : undefined;
    if (!set) return false;
    this.ready();
    const id = `${trackId}:${note}`, ctx = this.ctx!;
    this.keys.get(id)?.release(ctx.currentTime); this.keys.delete(id);
    if (on) { const buffer = this.kit!.buffer(set.sample), to = this.ins.get(trackId); const v = buffer && to ? playSample(ctx, buffer, set, note, ctx.currentTime + 0.003, velocity, to) : undefined; if (v) this.keys.set(id, v); }
    return true;
  }
  /** Where the song was when it was last stopped, in steps: Shift+Space carries on from the start of that bar. */
  stoppedAt = 0;
  /** Play. `from`: the step of the song to start on (ignored while a loop is set: a loop starts at its own beginning). */
  start(from = 0, /** bars of clicks before the song starts (for recording) */ countIn = 0): void {
    if (this.playing) return;
    this.ready();
    const song0 = this.read(), first = this.loop ? 0 : Math.max(0, Math.min(song0.bars * 16 - 1, Math.round(from)));
    const clock0 = this.clock(song0), one0 = stepSeconds(clock0.bpm(this.loop ? this.loop.start * 16 : first)), lead = Math.max(0, Math.round(countIn)) * 16 * one0, t0 = this.ctx!.currentTime + 0.08;
    for (let k = 0; k < Math.round(countIn) * 4; k++) this.kit!.tick(t0 + k * 4 * one0, k % 4 === 0);
    this.began = t0 + lead - clock0.at(first, song0.swing); this.next = first; this.due = []; this.shown = -1; this.follows.clear();
    this.sync();                                                   // devices that follow the bar (beat repeat) are told where bar 1 now is
    const pump = () => {
      const ctx = this.ctx!, song = this.read(), clock = this.clock(song);
      if (hasAutomation(song) || hasMods(song)) { this.place = Math.max(0, this.position()); this.sync(); } else if (this.place >= 0) { this.place = -1; this.sync(); }
      while (this.began + clock.at(this.next, song.swing) < ctx.currentTime + AHEAD) {
        let step = -1; const from = (this.loop?.start ?? 0) * 16, span = (this.loop?.bars ?? song.bars) * 16, here = from + (this.next % span);
        for (const e of songEvents(automateEvents(song, here, this.off), this.next, this.next + 1, this.loop, undefined, this.next === first, clock)) {
          const at = this.began + e.at;
          if (e.kind === "hit") this.kit!.hit(e.pad, at, e.strength, this.ins.get(e.track) ?? this.master!, e.track);
          else if (e.kind === "audio") this.playAudio(e, at);
          else this.playNote(song, e.track, e.note, at, e.seconds, e.velocity);
          step = e.step;
        }
        if (this.click && this.next % 4 === 0) this.kit!.tick(this.began + clock.at(this.next, song.swing), this.next % 16 === 0);
        if (step < 0) step = here;
        this.due.push({ step, at: this.began + clock.at(this.next, song.swing) });
        this.next++;
      }
    };
    pump();
    this.timer = window.setInterval(pump, EVERY_MS);
  }
  /** Tempo, swing or the tempo's line is about to change: re-anchor so the step being played keeps its place and only the spacing after it changes. */
  retime(before: Song): void {
    if (!this.playing) return;
    this.anchor(this.clock(before), before.swing);
    this.sync();
  }
  stop(): void {
    if (this.playing) { const at = this.step(); if (at >= 0) this.stoppedAt = at; }
    if (this.timer !== undefined) window.clearInterval(this.timer);
    this.timer = undefined; this.due = []; this.shown = -1;
    for (const e of this.engines.values()) e.engine.stopScheduled();
    for (const src of this.audio) { try { src.stop(); } catch { /* not started */ } } this.audio.clear();
    if (this.place >= 0) { this.place = -1; this.sync(); }      // back to where the knobs were left
  }
  /** Where the song has got to, in steps and parts of a step (swing left out), or -1 when stopped. For writing down what is played. */
  position(): number {
    if (!this.playing || !this.ctx) return -1;
    const song = this.read(), n = this.clock(song).place(this.ctx.currentTime - this.began);
    if (n < 0) return -1;
    const first = (this.loop?.start ?? 0) * 16, span = (this.loop?.bars ?? song.bars) * 16;
    return first + (n % span);
  }
  /** The step of the song that is sounding now, or -1 when stopped. */
  step(): number {
    if (!this.playing || !this.ctx) return -1;
    while (this.due.length && this.due[0]!.at <= this.ctx.currentTime) this.shown = this.due.shift()!.step;
    return this.shown;
  }
  dispose(): void {
    this.stop();
    for (const e of this.engines.values()) e.engine.dispose();
    this.engines.clear(); this.outs.clear(); this.ins.clear(); this.chains.clear();
    void (this.ctx as { close?: () => Promise<void> } | undefined)?.close?.(); this.ctx = undefined;   // an offline context has nothing to close this.kit = undefined; this.master = undefined;
  }
}
