import { faceOf, turns } from './cubie.mjs';

export const TWISTS = 2187;
export const FLIPS = 2048;
export const SLICE_PERMUTATIONS = 24;

const MOVE_COUNT = turns.length;
const allMoves = turns.map((_, move) => move);
const phaseTwoMoves = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
export const inPhaseTwo = new Uint8Array(MOVE_COUNT);
for (const move of phaseTwoMoves) inPhaseTwo[move] = 1;

// Face 6 is the root. The opposite-face rule gives commuting turns a canonical order.
export const nextOne = Array.from({ length: 7 }, (_, last) => Uint8Array.from(
  allMoves.filter((move) => faceOf(move) !== last && faceOf(move) !== last - 3 || last === 6),
));
export const nextTwo = nextOne.map((moves) => moves.filter((move) => inPhaseTwo[move]));

function packOrientation(values, base) {
  let rank = 0;
  for (let i = 0; i < values.length - 1; i++) rank = rank * base + values[i];
  return rank;
}

export const twistRank = (values) => packOrientation(values, 3);
export const flipRank = (values) => packOrientation(values, 2);

function unpackOrientation(rank, base, values) {
  let sum = 0;
  for (let i = values.length - 2; i >= 0; i--) {
    values[i] = rank % base;
    sum += values[i];
    rank = Math.floor(rank / base);
  }
  values[values.length - 1] = (base - sum % base) % base;
}

const choose = Array.from({ length: 12 }, () => new Uint16Array(5));
for (let i = 0; i < choose.length; i++) {
  choose[i][0] = 1;
  for (let k = 1; k <= 4 && k <= i; k++) choose[i][k] = choose[i - 1][k - 1] + choose[i - 1][k];
}

export function sliceRank(edges) {
  let rank = 0;
  let count = 0;
  for (let i = 0; i < 12; i++) {
    if (edges[i] >= 8) rank += choose[i][++count];
  }
  return rank;
}

function unpackSlice(rank, edges) {
  let remaining = 4;
  for (let i = 11; i >= 0; i--) {
    edges[i] = 0;
    if (remaining > 0 && rank >= choose[i][remaining]) {
      edges[i] = 8;
      rank -= choose[i][remaining--];
    }
  }
}

export function permutationRank(values, start, end) {
  let rank = 0;
  for (let i = start; i < end; i++) {
    let smaller = 0;
    for (let j = i + 1; j < end; j++) smaller += values[j] < values[i];
    rank = rank * (end - i) + smaller;
  }
  return rank;
}

function permutationDecoder(length) {
  const digits = new Uint8Array(length);
  const available = new Uint8Array(length);
  return (rank, values) => {
    for (let i = length - 1; i >= 0; i--) {
      digits[i] = rank % (length - i);
      rank = Math.floor(rank / (length - i));
      available[i] = i;
    }
    for (let i = 0; i < length; i++) {
      const index = digits[i];
      values[i] = available[index];
      available.copyWithin(index, index + 1, length - i);
    }
  };
}

function moveTable(size, length, decode, encode, project, moves = allMoves) {
  const table = new Uint16Array(size * MOVE_COUNT);
  const current = new Uint8Array(length);
  const next = new Uint8Array(length);
  for (let rank = 0; rank < size; rank++) {
    decode(rank, current);
    for (const move of moves) {
      project(current, next, turns[move]);
      table[rank * MOVE_COUNT + move] = encode(next);
    }
  }
  return table;
}

function permutationMoves(size, length, sources, moves) {
  return moveTable(size, length, permutationDecoder(length),
    (next) => permutationRank(next, 0, length),
    (current, next, turn) => {
      const permutation = sources(turn);
      for (let i = 0; i < length; i++) next[i] = current[permutation[i]];
    }, moves);
}

function pairDistances(width, first, second, start, moves = allMoves) {
  const size = first.length / MOVE_COUNT * width;
  const distances = new Uint8Array(size).fill(255);
  distances[start] = 0;
  let remaining = size - 1;
  for (let depth = 0; remaining > 0; depth++) {
    let discovered = 0;
    for (let pair = 0; pair < size; pair++) {
      if (distances[pair] !== depth) continue;
      const row = Math.floor(pair / width);
      const column = pair - row * width;
      for (const move of moves) {
        const target = first[row * MOVE_COUNT + move] * width + second[column * MOVE_COUNT + move];
        if (distances[target] === 255) {
          distances[target] = depth + 1;
          discovered++;
        }
      }
    }
    if (discovered === 0) throw new Error('Incomplete pruning table');
    remaining -= discovered;
  }
  return distances;
}

let cache;
export function searchTables() {
  if (cache) return cache;
  const twist = moveTable(TWISTS, 8, (rank, current) => unpackOrientation(rank, 3, current), twistRank,
    (current, next, { cp, co }) => {
      for (let i = 0; i < 8; i++) next[i] = (current[cp[i]] + co[i]) % 3;
    });
  const flip = moveTable(FLIPS, 12, (rank, current) => unpackOrientation(rank, 2, current), flipRank,
    (current, next, { ep, eo }) => {
      for (let i = 0; i < 12; i++) next[i] = current[ep[i]] ^ eo[i];
    });
  const slice = moveTable(495, 12, unpackSlice, sliceRank, (current, next, { ep }) => {
    for (let i = 0; i < 12; i++) next[i] = current[ep[i]];
  });
  const corners = permutationMoves(40320, 8, (turn) => turn.cp);
  const edges = permutationMoves(40320, 8, (turn) => turn.ep, phaseTwoMoves);
  const sliceEdges = moveTable(SLICE_PERMUTATIONS, 4, permutationDecoder(4),
    (next) => permutationRank(next, 0, 4), (current, next, { ep }) => {
      for (let i = 0; i < 4; i++) next[i] = current[ep[i + 8] - 8];
    }, phaseTwoMoves);

  cache = {
    twist, flip, slice, corners, edges, sliceEdges,
    sliceTwist: pairDistances(TWISTS, slice, twist, 494 * TWISTS),
    sliceFlip: pairDistances(FLIPS, slice, flip, 494 * FLIPS),
    twistFlip: pairDistances(FLIPS, twist, flip, 0),
    cornerSlice: pairDistances(SLICE_PERMUTATIONS, corners, sliceEdges, 0, phaseTwoMoves),
    edgeSlice: pairDistances(SLICE_PERMUTATIONS, edges, sliceEdges, 0, phaseTwoMoves),
  };
  return cache;
}
