import { faceOf, fromFacelets, invert, rotate, turns, undoView } from './cubie.mjs';
import {
  FLIPS, TWISTS, SLICE_PERMUTATIONS, flipRank, inPhaseTwo, nextOne, nextTwo,
  permutationRank, searchTables, sliceRank, twistRank,
} from './tables.mjs';

function cubeViews(facelets, base) {
  const views = [];
  let cube = base;
  for (let rotation = 0; rotation < 3; rotation++) {
    if (rotation > 0) {
      facelets = rotate(facelets);
      cube = fromFacelets(facelets);
    }
    for (const [inverted, state] of [[false, cube], [true, invert(cube)]]) {
      views.push({
        rotation,
        inverted,
        twist: twistRank(state.co),
        flip: flipRank(state.eo),
        slice: sliceRank(state.ep),
        corners: permutationRank(state.cp, 0, 8),
        edges: Uint8Array.from(state.ep),
      });
    }
  }
  return views;
}

export function solveCube(facelets, base, budget, first = false) {
  const views = cubeViews(facelets, base);
  const {
    twist, flip, slice, corners, edges, sliceEdges,
    sliceTwist, sliceFlip, twistFlip, cornerSlice, edgeSlice,
  } = searchTables();
  const path = new Uint8Array(99);
  let bestLength = path.length;
  let bestPath = null;
  let bestView;
  let activeView;
  let nodes = 0;
  let stopped = false;

  function phaseTwoDistance(cp, ep, sp) {
    return Math.max(
      cornerSlice[cp * SLICE_PERMUTATIONS + sp],
      edgeSlice[ep * SLICE_PERMUTATIONS + sp],
    );
  }

  function searchPhaseTwo(cp, ep, sp, depth, remaining, lastFace) {
    nodes++;
    if (remaining === 0) return cp === 0 && ep === 0 && sp === 0;
    const allowed = nextTwo[lastFace];
    for (let i = 0; i < allowed.length; i++) {
      const move = allowed[i];
      const nextCorners = corners[cp * 18 + move];
      const nextEdges = edges[ep * 18 + move];
      const nextSliceEdges = sliceEdges[sp * 18 + move];
      if (phaseTwoDistance(nextCorners, nextEdges, nextSliceEdges) >= remaining) continue;
      path[depth] = move;
      if (searchPhaseTwo(nextCorners, nextEdges, nextSliceEdges, depth + 1, remaining - 1, faceOf(move))) {
        return true;
      }
    }
    return false;
  }

  const edgeReplay = new Uint8Array(12);
  const nextReplay = new Uint8Array(12);
  function finishFromSubgroup(cp, depth) {
    // Phase one carries the corner rank along its path. Replay edges only at the subgroup.
    edgeReplay.set(activeView.edges);
    for (let i = 0; i < depth; i++) {
      const permutation = turns[path[i]].ep;
      for (let j = 0; j < 12; j++) nextReplay[j] = edgeReplay[permutation[j]];
      edgeReplay.set(nextReplay);
    }
    const ep = permutationRank(edgeReplay, 0, 8);
    const sp = permutationRank(edgeReplay, 8, 12);
    const lastFace = depth === 0 ? 6 : faceOf(path[depth - 1]);
    for (let length = phaseTwoDistance(cp, ep, sp); depth + length < bestLength; length++) {
      if (searchPhaseTwo(cp, ep, sp, depth, length, lastFace)) {
        bestLength = depth + length;
        bestPath = Array.from(path.subarray(0, bestLength));
        bestView = activeView;
        stopped = first;
        return;
      }
    }
  }

  function searchPhaseOne(tw, fl, sl, cp, depth, remaining, lastFace) {
    // A subgroup leaf may finish its phase-two search before the next budget check.
    if (nodes > budget) {
      stopped = true;
      return;
    }
    nodes++;
    if (remaining === 0) {
      if (depth === 0 || !inPhaseTwo[path[depth - 1]]) finishFromSubgroup(cp, depth);
      return;
    }
    const allowed = nextOne[lastFace];
    for (let i = 0; i < allowed.length; i++) {
      const move = allowed[i];
      const nextTwist = twist[tw * 18 + move];
      const nextSlice = slice[sl * 18 + move];
      const st = sliceTwist[nextSlice * TWISTS + nextTwist];
      if (st >= remaining) continue;
      const nextFlip = flip[fl * 18 + move];
      const sf = sliceFlip[nextSlice * FLIPS + nextFlip];
      if (sf >= remaining) continue;
      const tf = twistFlip[nextTwist * FLIPS + nextFlip];
      if (tf >= remaining) continue;
      if (remaining > 1 && remaining < 6 && (st | sf | tf) === 0) continue;
      path[depth] = move;
      const nextCorners = corners[cp * 18 + move];
      searchPhaseOne(nextTwist, nextFlip, nextSlice, nextCorners, depth + 1, remaining - 1, faceOf(move));
      if (stopped) return;
    }
  }

  for (let length = 0; length < bestLength && !stopped; length++) {
    for (const view of views) {
      activeView = view;
      const lowerBound = Math.max(
        sliceTwist[view.slice * TWISTS + view.twist],
        sliceFlip[view.slice * FLIPS + view.flip],
        twistFlip[view.twist * FLIPS + view.flip],
      );
      if (lowerBound <= length) searchPhaseOne(view.twist, view.flip, view.slice, view.corners, 0, length, 6);
      if (stopped) break;
    }
  }

  return {
    moves: bestPath && undoView(bestPath, bestView.rotation, bestView.inverted),
    nodes,
    optimal: bestPath !== null && !stopped,
  };
}
