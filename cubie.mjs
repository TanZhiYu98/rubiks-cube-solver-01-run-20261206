import { BASIC } from './baseline-cube.mjs';

const FACES = 'URFDLB';
export const faceOf = (move) => Math.floor(move / 3);
export const moveNames = [...FACES].flatMap((face) => [face, face + '2', face + "'"]);

// Cubie positions and their sticker order in the Kociemba facelet string.
const positions = (specs) => specs.map((spec) => spec.split(' ').map(
  ([face, index]) => FACES.indexOf(face) * 9 + Number(index) - 1,
));
const cornerStickers = positions([
  'U9 R1 F3', 'U7 F1 L3', 'U1 L1 B3', 'U3 B1 R3',
  'D3 F9 R7', 'D1 L9 F7', 'D7 B9 L7', 'D9 R9 B7',
]);
const edgeStickers = positions([
  'U6 R2', 'U8 F2', 'U4 L2', 'U2 B2', 'D6 R8', 'D2 F8',
  'D4 L8', 'D8 B8', 'F6 R4', 'F4 L6', 'B6 L4', 'B4 R6',
]);
const colorsAt = (facelets, stickers) => stickers.map((index) => facelets[index]).join('');
const solved = [...FACES].map((face) => face.repeat(9)).join('');
const cornerColors = cornerStickers.map((stickers) => colorsAt(solved, stickers));
const edgeColors = edgeStickers.map((stickers) => colorsAt(solved, stickers));

export function fromFacelets(facelets) {
  if (facelets.length !== 54 || [...FACES].some((face, i) => facelets[i * 9 + 4] !== face)) {
    throw new Error('Invalid cube facelets');
  }
  const cube = { cp: [], co: [], ep: [], eo: [] };
  for (const stickers of cornerStickers) {
    const colors = colorsAt(facelets, stickers);
    const orientation = [...colors].findIndex((color) => color === 'U' || color === 'D');
    const piece = cornerColors.indexOf(colors.slice(orientation) + colors.slice(0, orientation));
    if (orientation < 0 || piece < 0) throw new Error('Invalid corner');
    cube.cp.push(piece);
    cube.co.push(orientation);
  }
  for (const stickers of edgeStickers) {
    const colors = colorsAt(facelets, stickers);
    const forward = edgeColors.indexOf(colors);
    const piece = forward >= 0 ? forward : edgeColors.indexOf(colors[1] + colors[0]);
    if (piece < 0) throw new Error('Invalid edge');
    cube.ep.push(piece);
    cube.eo.push(Number(forward < 0));
  }
  return cube;
}

function multiply(cube, move) {
  return {
    cp: move.cp.map((source) => cube.cp[source]),
    co: move.cp.map((source, i) => (cube.co[source] + move.co[i]) % 3),
    ep: move.ep.map((source) => cube.ep[source]),
    eo: move.ep.map((source, i) => (cube.eo[source] + move.eo[i]) % 2),
  };
}

export const turns = BASIC.flatMap((quarter) => {
  const half = multiply(quarter, quarter);
  return [quarter, half, multiply(half, quarter)];
});

export function invert({ cp, co, ep, eo }) {
  const inverse = { cp: new Array(8), co: new Array(8), ep: new Array(12), eo: new Array(12) };
  cp.forEach((piece, i) => {
    inverse.cp[piece] = i;
    inverse.co[piece] = (3 - co[i]) % 3;
  });
  ep.forEach((piece, i) => {
    inverse.ep[piece] = i;
    inverse.eo[piece] = eo[i];
  });
  return inverse;
}

export function solves(cube, moves) {
  for (const move of moves) cube = multiply(cube, turns[move]);
  return cube.cp.every((piece, i) => piece === i && cube.co[i] === 0)
    && cube.ep.every((piece, i) => piece === i && cube.eo[i] === 0);
}

// Position and normal, using R, U and F as the positive x, y and z axes.
function stickerCoordinates(index) {
  const row = Math.floor((index % 9) / 3);
  const column = index % 3;
  const across = column - 1;
  const up = 1 - row;
  switch (Math.floor(index / 9)) {
    case 0: return [across, 1, -up, 0, 1, 0];
    case 1: return [1, up, -across, 1, 0, 0];
    case 2: return [across, up, 1, 0, 0, 1];
    case 3: return [across, -1, up, 0, -1, 0];
    case 4: return [-1, up, across, -1, 0, 0];
    default: return [-across, up, -1, 0, 0, -1];
  }
}

const rotatedFaces = 'RFULBD';
const stickerIndices = new Map(Array.from({ length: 54 }, (_, i) => [stickerCoordinates(i).join(','), i]));
const rotatedIndices = Array.from({ length: 54 }, (_, i) => {
  const [x, y, z, nx, ny, nz] = stickerCoordinates(i);
  return stickerIndices.get([y, z, x, ny, nz, nx].join(','));
});

export function rotate(facelets) {
  const result = new Array(54);
  rotatedIndices.forEach((destination, i) => {
    result[destination] = rotatedFaces[FACES.indexOf(facelets[i])];
  });
  return result.join('');
}

export function undoView(path, rotation, inverted) {
  if (inverted) path.reverse();
  return path.map((move) => {
    let face = faceOf(move);
    for (let i = 0; i < rotation; i++) face = rotatedFaces.indexOf(FACES[face]);
    const power = move % 3;
    return 3 * face + (inverted ? 2 - power : power);
  });
}
