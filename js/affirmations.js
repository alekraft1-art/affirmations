// `chunks` joined with spaces form the full phrase.
export const AFFIRMATIONS = [
  { id: 'rest', game: 'ember', chunks: ['I deserve rest', 'and care', 'without guilt'] },
  { id: 'tomorrow', game: 'sunrise', chunks: ['I look forward', 'to tomorrow', 'and the opportunities', 'that await me'] },
  { id: 'yesterday', game: 'sunrise', variant: 'stars', chunks: ['I am', 'not bound', 'by yesterday'] },
  { id: 'mistakes', game: 'kintsugi', chunks: ['Mistakes and setbacks', 'help me', 'learn and grow'] },
  { id: 'stretches', game: 'neon', chunks: ["I've gotten through", 'hard stretches before,', 'and I can handle', 'this one too'] },
  { id: 'bitterness', game: 'radio', chunks: ["It's hard enough", 'without', 'the bitterness'] },
  { id: 'worthy', game: 'neon', chunks: ['I', 'am', 'worthy', 'of', 'love'] },
  { id: 'proud', game: 'neon', chunks: ['I', 'am', 'proud', 'of myself'] },
  { id: 'love', game: 'fog', variant: 'mirror', chunks: ['I love', 'who I am'] },
  { id: 'enough', game: 'neon', chunks: ['I', 'am', 'enough'] },
  { id: 'letgo', game: 'release', chunks: ['I let go', 'of what', 'I cannot control'] },
  { id: 'resting', game: 'ember', chunks: ['Sometimes', 'the work', 'is resting'] },
  { id: 'beautiful', game: 'fog', variant: 'window', chunks: ['I have', 'a beautiful', 'life'] },
];

export const textOf = (affirmation) => affirmation.chunks.join(' ');

export const COLORS = {
  neon: '#FF3EA5',
  fog: '#A9C7E8',
  ember: '#FFA43A',
  sunrise: '#FFC857',
  kintsugi: '#D4AF37',
  release: '#B9A6FF',
  radio: '#3FD1C2',
};
