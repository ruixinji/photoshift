/** Run with Node 20+ and Python RDKit. Optional --library FILE --expand-library 1 --report FILE --python PATH. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import { loadChemistry } from "../docs/engine/chem.js";

const require = createRequire(import.meta.url);
globalThis.initRDKitModule = require("../docs/vendor/RDKit_minimal.js");
const api = await loadChemistry();
const options = Object.fromEntries(Array.from({length:(process.argv.length-2)/2},(_,i)=>[process.argv[2*i+2],process.argv[2*i+3]]));
const helper = fileURLToPath(new URL("./chem_reference.py",import.meta.url));
function python(args, input) {
  const result = spawnSync(options["--python"] || "python", ["-X", "utf8", helper,...args], {
    encoding:"utf8", input:input ? JSON.stringify(input) : undefined, maxBuffer:32*1024*1024
  });
  if (result.status!==0) throw new Error(result.stderr || String(result.error));
  return JSON.parse(result.stdout);
}

const examples = [
 "O=C(O)c1ccccc1","c1ccccc1C(=O)O","Oc1ccccc1","CCc1ccccc1","CCO","CC=O","CC(=O)C","C#CC",
 "CC(F)(Cl)Br","Clc1ccc(Br)cc1","C[C@H](O)Cl","C1C[C@@H](F)OC1","N[C@@H](C)C(=O)O",
 "F/C=C/F","F/C=C\\F","C=C(C)Br","[13CH3]C","C([2H])([2H])[2H]","[2H][C@](F)(Cl)Br",
 "[NH3+]CC(=O)[O-]","c1cnc[nH]1","c1cc2ccccc2o1","O=C1C=CC(=O)C=C1","[CH3:2]CO",
 "C[C@]12CCCC[C@@H]1C3=C(N)N=CC=C3C2","O=C(O)[C@@H]1C[C@H](F)C1","F[C@H](Cl)[C@@H](O)Br",
 "N#Cc1nc2cc(Br)ccc2s1","C[C@H]1CC[C@@H](C)O1","[18F]c1ccccc1"
];
const library=options["--library"]?python(["library",options["--library"]]):[];
const payload={parents:[],edits:[]};
const rejected=[];
const chemistry = new Map();
for (const smiles of new Set([...examples,...library])) {
  let mol;
  try { mol = api.analyze(smiles); } catch(err) {
    if (examples.includes(smiles)) throw err;
    rejected.push({code:err.code,smiles}); continue;
  }
  chemistry.set(smiles,mol);
  payload.parents.push({input:smiles,canonical:mol.canonicalSmiles,bits:mol.fingerprint.join(""),count:mol.atomCount,formula:mol.formula});
}
const editInputs=options["--expand-library"]==="1" ? [...chemistry.keys()] : examples;
for (const smiles of editInputs) {
  const parent=chemistry.get(smiles);
  for (const site of parent.sites) for (const element of ["F","Cl","Br","I"]) {
    if (site.leaving===element) continue;
    const product=api.substitute(parent,site.key,element);
    payload.edits.push({parentCanonical:parent.canonicalSmiles,site,newElement:element,productCanonical:product.canonicalSmiles,bits:product.fingerprint.join("")});
  }
}

const benzoate = chemistry.get(examples[0]);
const transitions = Object.fromEntries(["ortho","meta","para"].map(position=>{
 const site=benzoate.sites.find(s=>s.position===position);
 return [position,api.substitute(benzoate,site.key,"Cl").canonicalSmiles];
}));
assert.deepEqual(transitions,{ortho:"O=C(O)c1ccccc1Cl",meta:"O=C(O)c1cccc(Cl)c1",para:"O=C(O)c1ccc(Cl)cc1"});
assert.deepEqual(benzoate.sites,chemistry.get(examples[1]).sites);
const phenol=chemistry.get("Oc1ccccc1");
assert.equal(api.substitute(phenol,phenol.sites.find(s=>s.position==="para").key,"Br").canonicalSmiles,"Oc1ccc(Br)cc1");
const alkyl=chemistry.get("CCc1ccccc1");
assert.equal(api.substitute(alkyl,"C0:H","F").canonicalSmiles,"FCCc1ccccc1");
assert.ok(api.substitute(alkyl,"C1:H","F").warnings.includes("UNSPECIFIED_STEREO"));
const para=api.substitute(benzoate,"C6:H","Cl");
const exchangeSite=para.sites.find(s=>s.leaving==="Cl");
assert.equal(api.substitute(para,exchangeSite.key,"Br").canonicalSmiles,"O=C(O)c1ccc(Br)cc1");
for (const [input,expected] of [["","EMPTY_SMILES"],["CC(O","INVALID_SMILES"],["CC.O","MULTI_FRAGMENT"],["[Na+]","UNSUPPORTED_STRUCTURE"],["C[CH2]","UNSUPPORTED_STRUCTURE"],["[Cl-].CC[NH3+]","MULTI_FRAGMENT"],["C".repeat(257),"STRUCTURE_TOO_LARGE"],["CC <svg>","INVALID_SMILES"]]) {
  assert.throws(()=>api.analyze(input),e=>e.code===expected);
}
assert.throws(()=>api.substitute(para,exchangeSite.key,"Cl"),e=>e.code==="UNCHANGED_SUBSTITUTION");
assert.throws(()=>api.substitute(benzoate,"C99:H","F"),e=>e.code==="UNKNOWN_SITE");
assert.throws(()=>api.substitute(benzoate,"C6:H","O"),e=>e.code==="INVALID_HALOGEN");
const svg=api.depict(benzoate,{selectedSite:"C6:H",interactive:true});
assert.equal((svg.match(/data-site-key=/g)||[]).length,5);
assert.ok(svg.includes('data-site-key="C6:H"') && svg.includes('aria-pressed="true"'));
assert.equal((api.depict(para).match(/molecule-selected-atom/g)||[]).length,2);
const reference=python([],payload);
const report={
  rdkit_js:api.version, reference, library_unique_structures:library.length,
  library_accepted:library.filter(s=>chemistry.has(s)).length, library_rejections:rejected,
  input_fixtures:examples.length, editing_test_inputs:editInputs.length, directed_site_and_element_edits:payload.edits.length,
  benzoic_acid_chlorination:transitions, phenol_para_bromination:"Oc1ccc(Br)cc1", ethylbenzene_terminal_fluorination:"FCCc1ccccc1",
  transformation_scope:"One carbon-bound ordinary hydrogen or one terminal carbon-bound F/Cl/Br/I; single connected, closed-shell main-group organics; unspecified stereocentres stay unspecified. Isotopic hydrogen atoms are not silently removed.",
  checks:"Independent canonical structures, Morgan-512 bits and formulae compared against Python RDKit; stereochemical, regioisomeric, invalid-input and SVG hit-target regression tests."
};
if (options["--report"]) writeFileSync(options["--report"],JSON.stringify(report,null,2)+"\n","utf8");
console.log(JSON.stringify({...report,reference:{...reference,mismatches:reference.mismatches.slice(0,2)},library_rejections:rejected.slice(0,4)},null,2));
assert.equal(reference.mismatch_count,0);

