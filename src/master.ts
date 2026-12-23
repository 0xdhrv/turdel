// The last thing the radio's music goes through, as a record does before it is
// pressed: Strudel sends the plain sum of all channels to the speakers. That
// sum is quiet, heavy in the bass and dull next to finished music. This makes
// it clearer, holds it together and brings it to the loudness people know from
// streaming, without ever clipping.

/** Bass that small speakers cannot play is heard through its overtones. This much of them is mixed in. */
const OVERTONES = 0.35;
/** What the levelling below leaves to be made up, in decibels. */
const DRIVE = 0;
/** How much of the middle is spread to the sides. */
const WIDTH = 0.3;
/** The loudest a sample can get. What is left keeps a lossy codec or a converter from going over. */
const CEILING = 0.89;

const CURVE = 4097;
function curve(shape: (x: number) => number): Float32Array {
  return Float32Array.from({ length: CURVE }, (_, index) => shape((index / (CURVE - 1)) * 2 - 1));
}

/** Straight up to `knee`, then bending towards 1 and never past it. */
export function softClip(x: number, knee = 0.6): number {
  const size = Math.abs(x);
  return size <= knee ? x : Math.sign(x) * (knee + (1 - knee) * Math.tanh((size - knee) / (1 - knee)));
}

const gainOf = (decibels: number): number => 10 ** (decibels / 20);

/** The line in a pattern's comments that asks for it. Without the line a pattern sounds as it does on strudel.cc. */
export const MASTERED = "// @mastered by turdel. Without this line it is the plain mix.";
export const wantsMaster = (code: string): boolean => /^\s*\/\/ *@mastered\b/m.test(code);

/** Builds the chain between two nodes. */
export function master(context: any, input: any, output: any): void {
  const filter = (type: string, frequency: number, gain = 0, Q = 0.7) => {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.gain.value = gain;
    node.Q.value = Q;
    return node;
  };
  const gain = (value: number) => {
    const node = context.createGain();
    node.gain.value = value;
    return node;
  };
  const shaper = (shape: (x: number) => number, oversample = "none") => {
    const node = context.createWaveShaper();
    node.curve = curve(shape);
    node.oversample = oversample;
    return node;
  };
  const compressor = (threshold: number, ratio: number, knee: number, attack: number, release: number) => {
    const node = context.createDynamicsCompressor();
    Object.entries({ threshold, ratio, knee, attack, release }).forEach(([key, value]) => (node[key].value = value));
    return node;
  };
  const chain = (...nodes: any[]) => nodes.reduce((from, to) => (from.connect(to), to));

  // Less mud, more of what makes words, picks and brushes clear.
  const clear = chain(input, filter("highpass", 28), filter("lowshelf", 110, -1.5), filter("peaking", 240, -2, 0.8), filter("peaking", 2600, 4.5, 0.5), filter("highshelf", 7500, 4.5));
  const sum = gain(1);
  clear.connect(sum);
  chain(clear, filter("lowpass", 130), gain(3), shaper((x) => Math.tanh(2 * x + 0.3) - Math.tanh(0.3)), filter("highpass", 130), filter("lowpass", 900), gain(OVERTONES / 3), sum);

  // What is in the middle comes back a moment later, up in one ear and down in
  // the other. That is heard as width, and is gone without a trace in mono.
  const middle = context.createGain();
  middle.channelCount = 1;
  middle.channelCountMode = "explicit";
  const later = context.createDelay(0.05);
  later.delayTime.value = 0.013;
  const sides = context.createChannelMerger(2);
  const spread = chain(sum, middle, filter("highpass", 350), filter("lowpass", 9000), later);
  spread.connect(gain(WIDTH)).connect(sides, 0, 0);
  spread.connect(gain(-WIDTH)).connect(sides, 0, 1);
  const wide = gain(1);
  sum.connect(wide);
  sides.connect(wide);

  // The first compressor lets the band breathe as one; the second only catches what sticks out.
  chain(wide, compressor(-20, 2, 12, 0.02, 0.18), gain(gainOf(DRIVE)), compressor(-5, 12, 4, 0.002, 0.08), gain(CEILING), shaper((x) => CEILING * softClip(x / CEILING)), output);
}

/**
 * Puts the chain between Strudel's mix and the speakers, next to a way around
 * it. The function it returns goes from one to the other in so many seconds.
 */
export function insertMaster(context: any, mix: any, output: any): (on: boolean, seconds?: number) => void {
  const plain = context.createGain();
  const send = context.createGain();
  const finished = context.createGain();
  finished.gain.value = 0;
  mix.connect(plain).connect(output);
  mix.connect(send);
  const channels = output.channelCount;
  if (channels > 2) {
    // A sound card with many outputs: the first two are the speakers, the others are left alone.
    const split = context.createChannelSplitter(channels);
    const pair = context.createChannelMerger(2);
    const back = context.createChannelSplitter(2);
    const all = context.createChannelMerger(channels);
    const stereo = context.createGain();
    send.connect(split);
    for (const side of [0, 1]) {
      split.connect(pair, side, side);
      back.connect(all, side, side);
    }
    for (let channel = 2; channel < channels; channel++) split.connect(all, channel, channel);
    master(context, pair, stereo);
    stereo.connect(back);
    all.connect(finished);
  } else {
    master(context, send, finished);
  }
  finished.connect(output);
  let now = false;
  return (on, seconds = 0) => {
    if (on === now) return;
    now = on;
    const at = context.currentTime;
    for (const [node, level] of [[plain, on ? 0 : 1], [finished, on ? 1 : 0]]) {
      node.gain.cancelScheduledValues(at);
      node.gain.setValueAtTime(node.gain.value, at);
      if (seconds) node.gain.linearRampToValueAtTime(level, at + seconds);
      else node.gain.setValueAtTime(level, at);
    }
  };
}
