/** Verify browser CatBoost and the shipped RDKit WASM against independent Python outputs.
 *  node scripts/verify_models.mjs <private_audit_directory>
 */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import Module, { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { loadPredictor, scoreEncoded } from "../docs/engine/model.js";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const audit = process.argv[2];
if (!audit) throw new Error("Pass the private build/validation directory.");
const loadJSON = async p => JSON.parse(await readFile(p, "utf8"));
const engine = path.join(project,"docs","engine");
const vendor = path.join(project,"docs","vendor");
const fixtures = await loadJSON(path.join(audit,"browser_parity_fixtures.json"));
const loadAsset = name => loadJSON(path.join(engine, name));
const assets = { fixed20: await loadAsset("fixed20.json"), structure2d: await loadAsset("structure2d.json") };
const predictor = await loadPredictor({ loadJson: loadAsset });
const runtimeFile = path.join(vendor, "RDKit_minimal.js");
const cjs = { exports: {} };
const trustedBundle = vm.runInThisContext(Module.wrap(await readFile(runtimeFile,"utf8")), {filename:runtimeFile});
trustedBundle(cjs.exports, createRequire(runtimeFile), cjs, runtimeFile, vendor);
const rdkit = await cjs.exports({wasmBinary:await readFile(path.join(vendor,"RDKit_minimal.wasm"))});
const molCache = new Map();
function molecule(s) {
  if (molCache.has(s)) return molCache.get(s);
  const mol=rdkit.get_mol(s);
  assert.ok(mol, "RDKit rejected a verified structure.");
  try {
    const data = JSON.parse(mol.get_json());
    const graph = data.molecules[0];
    const representation = graph.extensions.find(e => e.name === "rdkitRepresentation");
    const numbers = graph.atoms.map(a => a.z ?? data.defaults.atom.z);
    const halogens = new Set([9,17,35,53]);
    const hasCarbonHalogen = graph.bonds.some(b => {
      const [i,j] = b.atoms;
      return (numbers[i] === 6 && halogens.has(numbers[j])) || (numbers[j] === 6 && halogens.has(numbers[i]));
    });
    const fingerprint=Array.from(mol.get_morgan_fp(JSON.stringify({radius:2,nBits:512,useChirality:false})),Number);
    assert.equal(fingerprint.length,512);
    const result = {canonicalSmiles:mol.get_smiles(),aromatic:Boolean(representation.aromaticAtoms?.length),hasCarbonHalogen,fingerprint};
    molCache.set(s,result);
    return result;
  } finally {
    mol.delete();
  }
}
const ss={version:rdkit.version(),canonicalSpellingChecks:0,fingerprintChecks:0,encodedRecords:{},maxAbsLogError:0,
          frozenReferenceComparisons:0,newStructureExamples:0};
function close(val, expected) {
  const e=Math.abs(val-expected);
  ss.maxAbsLogError=Math.max(ss.maxAbsLogError,e);
  assert.ok(Number.isFinite(val) && e < 2e-10, "Native/JavaScript log rate discrepancy " + e);
}
for (const [s,bits] of Object.entries(fixtures.fingerprints)) {
  const result=molecule(s);
  assert.deepEqual(result.fingerprint.flatMap((b,i)=>b ? [i]:[]),bits);
  ss.fingerprintChecks++;
  const key=result.canonicalSmiles;
  assert.ok(key===s || assets.fixed20.aliases?.[key]===s, "Canonicalization mismatch for " + s);
  ss.canonicalSpellingChecks++;
}
for (const [id,d] of Object.entries(fixtures.matrixChecks)) {
  for (let i=0;i<d.y.length;i++) close(scoreEncoded(assets[id].model,d.x[i]),d.y[i]);
  ss.encodedRecords[id]=d.y.length;
}
const obs = new Map(fixtures.observations.map(row => [row.id,row]));
for (const pair of fixtures.pairs) {
  const h = obs.get(pair.obs_id_H), x = obs.get(pair.obs_id_X);
  const before=molecule(h.smiles),after=molecule(x.smiles);
  // For the equal-mass series the two compounds have different source molar concentrations.
  const ph=predictor.predictPair(before,after,h.conditions);
  const px=predictor.predictPair(before,after,x.conditions);
  assert.equal(ph.modelId,"fixed20");assert.equal(px.modelId,"fixed20");
  close(ph.parentLogK,h.fixed20);close(px.productLogK,x.fixed20);
  if (JSON.stringify(h.conditions) === JSON.stringify(x.conditions)) close(Math.log(ph.ratio),x.fixed20-h.fixed20);
  // Native 2D encodings from actual WASM are also compared in public-entry-point fallback mode below.
  ss.frozenReferenceComparisons++;
  if (pair.obs_id_X.includes("pCBA")) ss.benzoicAcidExample={before:ph.parentK,after:px.productK,ratio:ph.ratio};
}
for (const row of fixtures.freshCases) {
  const ans=predictor.predictPair(molecule(row.parent),molecule(row.product),row.conditions);
  assert.equal(ans.modelId,"structure2d");
  close(ans.parentLogK,row.parentLog);close(ans.productLogK,row.productLog);close(Math.log(ans.ratio),row.productLog-row.parentLog);
  ss.newStructureExamples++;
}
const base=fixtures.freshCases[0];
function alternateSpectrum(spectrumClass,wavelengthNm) {
  return predictor.predictPair(molecule(base.parent),molecule(base.product),
    {...base.conditions,spectrumClass,wavelengthNm});
}
assert.equal(alternateSpectrum("unknown",null).spectrumCombinationOutside,false);
assert.ok(alternateSpectrum("unknown",null).missingConditions.includes("wavelengthNm"));
assert.equal(alternateSpectrum("narrow_or_recorded_uv",365).spectrumCombinationOutside,true);
assert.equal(alternateSpectrum("user365_group",365).spectrumCombinationOutside,false);
assert.throws(()=>predictor.predictPair(molecule(base.parent),molecule(base.product),{...base.conditions,oxidantMm:1}),RangeError);
assert.throws(()=>predictor.predictPair(molecule(base.parent),molecule(base.product),{...base.conditions,concentrationUm:0}),RangeError);
await writeFile(path.join(audit,"browser_model_parity.json"),JSON.stringify(ss,null,2));
console.log(JSON.stringify(ss,null,2));

