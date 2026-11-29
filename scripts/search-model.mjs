// The sentence-embedding model behind "Smart search" (meaning-based search over the public library).
// Shared by scripts/fetch-search-model.mjs (downloads it at build time) and scripts/build-embeddings.mjs
// (embeds the library with it). The browser loads the very same files from this site — never from Hugging Face.
//
// intfloat/multilingual-e5-small (MIT licence), ONNX export by Xenova, 8-bit quantised: 384-dimensional vectors,
// ~100 languages including English and Urdu. Pinned to one revision and checked by SHA-256 so a build can't
// silently pick up different weights than the committed index was made with.

export const MODEL = {
  id: 'Xenova/multilingual-e5-small',
  base: 'intfloat/multilingual-e5-small',
  licence: 'MIT',
  revision: '761b726dd34fb83930e26aab4e9ac3899aa1fa78',
  dtype: 'q8',
  dims: 384,
  pooling: 'mean',
  normalize: true,
  // e5 models are trained with these prefixes on the two sides of a search
  queryPrefix: 'query: ',
  passagePrefix: 'passage: ',
  files: [
    { path: 'config.json', size: 658, gitSha1: '4104f38273cc595fd9500fd243124e9f6cf383dc' },
    { path: 'tokenizer_config.json', size: 443, gitSha1: '059214673d9d6d2ee319411e2ffec8c024b816d5' },
    { path: 'special_tokens_map.json', size: 167, gitSha1: 'e0b1d18ecd0ae4ff1d47bd297d910c0cf83e504b' },
    { path: 'tokenizer.json', size: 17082730, sha256: '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39' },
    { path: 'onnx/model_quantized.onnx', size: 118308185, sha256: 'f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193' },
  ],
};

/** Files bigger than this are served in numbered parts (`<file>.000`, `.001`, …) the worker joins back together. */
export const PART_BYTES = 40 * 1024 * 1024;

/** Where the build keeps the downloaded model (gitignored, cached between CI runs). */
export const CACHE_DIR = '.cache/search-model';
/** Where the site serves the model and the ONNX runtime from (gitignored, filled before each build). */
export const PUBLIC_MODEL_DIR = 'public/search/model';
export const PUBLIC_RUNTIME_DIR = 'public/search/runtime';
