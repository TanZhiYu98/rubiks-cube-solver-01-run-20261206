import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube as BaselineCube } from './baseline-cube.mjs';
import { solve as solveBaseline } from './baseline.mjs';
import { fromFacelets, moveNames, solves } from './cubie.mjs';
import { solveCube } from './solver.mjs';

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const TOTAL_NODES = 20_000_000;

function verifiedMoves(cube, search) {
  try {
    const moves = search();
    assert(moves !== null && solves(cube, moves), 'Solution replay did not solve the cube');
    return moves;
  } catch {
    return null;
  }
}

const ids = readdirSync(inputDir).sort();
let spent = 0;
for (const [index, id] of ids.entries()) {
  try {
    const facelets = readFileSync(join(inputDir, id, 'cube.txt'), 'utf8').trim();
    const cube = fromFacelets(facelets);
    const share = Math.floor((TOTAL_NODES - spent) / (ids.length - index));
    const moves = verifiedMoves(cube, () => {
      const result = solveCube(facelets, cube, share);
      spent += result.nodes;
      return result.moves;
    }) ?? verifiedMoves(cube, () => solveCube(facelets, cube, Infinity, true).moves)
      ?? verifiedMoves(cube, () => solveBaseline(BaselineCube.fromFacelets(facelets), {
        maxLength: 22,
        first: true,
      }).moves);

    assert(moves !== null, 'All solver paths failed replay');
    const directory = join(outputDir, id);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 'solution.txt'), moves.map((move) => moveNames[move]).join(' ') + '\n');
  } catch (error) {
    process.stderr.write(`${id}: ${error.message}\n`);
  }
}
