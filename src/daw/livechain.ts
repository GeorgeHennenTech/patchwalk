// A chain of Studio devices running live on one audio context, outside the Studio: sound goes into `input`,
// through each device in turn, and out to the destination. Used by "Try it here", where the practice synth
// plays through the effects a step is about. The Studio's own tracks are wired by `transport.ts`.
import { chainShape, type Device } from "./devices";
import { buildDevice, chainReady, prepareDevices, type LiveDevice } from "./fxnodes";

export class LiveChain {
  readonly input: GainNode;
  /** Everything the chain puts out, just before the destination (a test can listen here). */
  readonly output: GainNode;
  private live = new Map<string, LiveDevice>();
  private shape = "?";
  private devices: Device[] = [];
  private gone = false;
  constructor(private ctx: AudioContext, out: AudioNode = ctx.destination, private bpm = 120) {
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.output.connect(out);
    this.input.connect(this.output);
    // the sample-by-sample devices (compressor, limiter and others) load a moment after the page: wire again then
    void prepareDevices(ctx).then(() => { if (!this.gone) this.set(this.devices); }, () => undefined);
  }
  /** Play through these devices from now on. The chain is rebuilt only when a device comes, goes or moves. */
  set(devices: Device[]): void {
    this.devices = devices;
    const shape = chainShape(devices) + (chainReady(this.ctx, devices) ? "" : "~");
    if (shape !== this.shape) {
      this.input.disconnect();
      for (const l of this.live.values()) l.dispose();
      this.live.clear();
      let from: AudioNode = this.input;
      for (const d of devices) { const l = buildDevice(this.ctx, d, this.bpm, 0); if (!l) continue; from.connect(l.input); from = l.output; this.live.set(d.id, l); }
      from.connect(this.output);
      this.shape = shape;
    }
    for (const d of devices) this.live.get(d.id)?.update(d, this.bpm, 0);
  }
  reduction(id: string): number | undefined { return this.live.get(id)?.reduction?.(); }
  analyser(id: string): AnalyserNode | undefined { return this.live.get(id)?.analyser; }
  dispose(): void { this.gone = true; this.input.disconnect(); this.output.disconnect(); for (const l of this.live.values()) l.dispose(); this.live.clear(); }
}
