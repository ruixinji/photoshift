const coreFields = ["system", "spectrumClass", "wavelengthNm", "pH", "concentrationUm", "oxidantMm"];
const opticalFields = ["irradianceMwCm2", "pathCm"];

function sameField(left, right) {
  if (typeof left !== "number" || typeof right !== "number") return left === right;
  // Allow for roundoff in published conditions converted back from log-transformed inputs.
  return Math.abs(left - right) <= 1e-8 * Math.max(1, Math.abs(left), Math.abs(right));
}

export async function loadPublishedPairs() {
  const response = await fetch(new URL("./published-pairs.json", import.meta.url));
  if (!response.ok) throw new Error("Published comparison index is unavailable");
  const index = await response.json();
  if (index.version !== 1 || !Array.isArray(index.groups) || !index.sources) throw new Error("Unexpected comparison index");
  return index;
}

export function matchEvidence(index, parentSmiles, productSmiles, conditions) {
  let partial = null;
  for (const group of index.groups) {
    if (!coreFields.every(key => sameField(group.conditions[key], conditions[key]))) continue;
    for (const [left, right, ratio] of group.pairs) {
      const forward = parentSmiles === left && productSmiles === right;
      const reverse = parentSmiles === right && productSmiles === left;
      if (!forward && !reverse) continue;
      const source = index.sources[group.source];
      const differences = opticalFields.filter(key => !sameField(group.conditions[key], conditions[key]));
      if (!differences.length) {
        return { status: "reported_match", source, observedRatio: forward ? ratio : 1 / ratio,
          unreportedOptics: opticalFields.filter(key => group.conditions[key] == null) };
      }
      partial ??= { status: "optics_unmatched", source, differences };
    }
  }
  return partial || { status: "no_indexed_match" };
}

