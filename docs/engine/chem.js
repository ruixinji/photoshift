const libraryURL = new URL("../vendor/RDKit_minimal.js", import.meta.url);
const elements = ("* H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og").split(" ");
const halogens = new Set(["F", "Cl", "Br", "I"]);
const supportedAtomicNumbers = new Set([1, 5, 6, 7, 8, 9, 14, 15, 16, 17, 33, 34, 35, 53]);
const state = new WeakMap();
let libraryPromise;

function failure(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function rdkitLibrary() {
  if (typeof globalThis.initRDKitModule === "function") return Promise.resolve(globalThis.initRDKitModule);
  if (!globalThis.document) throw failure("ENGINE_LOAD_FAILED", "The RDKit library could not be loaded.");
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = libraryURL.href;
    script.onload = () => typeof globalThis.initRDKitModule === "function"
      ? resolve(globalThis.initRDKitModule)
      : reject(failure("ENGINE_LOAD_FAILED", "The RDKit initializer was not found."));
    script.onerror = () => { script.remove(); reject(failure("ENGINE_LOAD_FAILED", "The RDKit library could not be loaded.")); };
    document.head.appendChild(script);
  });
}

function withMol(rdkit, text, callback, errorCode = "INVALID_SMILES") {
  let mol;
  try {
    try { mol = rdkit.get_mol(text); } catch { throw failure(errorCode, "RDKit could not read this structure."); }
    if (!mol || !mol.is_valid()) throw failure(errorCode, "RDKit could not read this structure.");
    return callback(mol);
  } finally {
    mol?.delete();
  }
}

// Token positions come from RDKit-generated isomeric SMILES, never unsanitized user input.
function atomTokens(smiles) {
  return Array.from(smiles.matchAll(/\[[^\]]+\]|Cl|Br|[BCNOPSFIbcnops*]/g),
    token => ({ text: token[0], start: token.index, end: token.index + token[0].length }));
}

function graphOf(mol) {
  const doc = JSON.parse(mol.get_json());
  const raw = doc.molecules[0];
  const atoms = raw.atoms.map(atom => ({ ...doc.defaults.atom, ...atom }));
  const bonds = raw.bonds.map(bond => ({ ...doc.defaults.bond, ...bond }));
  const repr = raw.extensions.find(x => x.name === "rdkitRepresentation");
  const aromatic = new Set(repr?.aromaticAtoms ?? []);
  const neighbors = atoms.map(() => []);
  for (const bond of bonds) {
    const [a, b] = bond.atoms;
    neighbors[a].push({ index: b, order: bond.bo });
    neighbors[b].push({ index: a, order: bond.bo });
  }
  return { atoms, bonds, neighbors, aromatic, rings: repr?.atomRings ?? [] };
}

function hillFormula(graph) {
  const counts = new Map();
  let charge = 0;
  function add(key, n) { counts.set(key, (counts.get(key) ?? 0) + n); }
  for (const atom of graph.atoms) {
    add(elements[atom.z], 1);
    if (atom.impHs) add("H", atom.impHs);
    charge += atom.chg;
  }
  const words = ["C", "H", ...[...counts.keys()].filter(k => k !== "C" && k !== "H").sort()];
  return words.filter(k => counts.has(k)).map(k => k + (counts.get(k) === 1 ? "" : counts.get(k))).join("") +
    (charge ? (Math.abs(charge) > 1 ? Math.abs(charge) : "") + (charge > 0 ? "+" : "−") : "");
}

// Positional labels have meaning only for a singly substituted, isolated benzene ring.
function benzenePositions(graph) {
  const labels = new Map();
  for (const ring of graph.rings) {
    if (ring.length !== 6 || !ring.every(i => graph.atoms[i].z === 6 && graph.aromatic.has(i))) continue;
    const members = new Set(ring);
    if (graph.rings.some(other => other !== ring && other.some(i => members.has(i)))) continue;
    const anchors = ring.filter(i => graph.neighbors[i].some(n => !members.has(n.index) && graph.atoms[n.index].z !== 1));
    if (anchors.length !== 1) continue;
    const at = ring.indexOf(anchors[0]);
    ring.forEach((i, j) => {
      const diff = Math.abs(j - at);
      labels.set(i, [null, "ortho", "meta", "para"][Math.min(diff, 6 - diff)]);
    });
  }
  return labels;
}

function eligibleSites(graph) {
  const positions = benzenePositions(graph);
  const sites = [];
  for (const [atomIndex, atom] of graph.atoms.entries()) {
    if (atom.z !== 6) continue;
    const shared = { atomIndex, aromatic: graph.aromatic.has(atomIndex), position: positions.get(atomIndex) ?? null };
    if (atom.impHs > 0) sites.push({ ...shared, key: `C${atomIndex}:H`, leaving: "H" });
    for (const neighbor of graph.neighbors[atomIndex]) {
      const outgoing = graph.atoms[neighbor.index];
      const symbol = elements[outgoing.z];
      if (halogens.has(symbol) && outgoing.chg === 0 && neighbor.order === 1 && graph.neighbors[neighbor.index].length === 1) {
        sites.push({ ...shared, key: `C${atomIndex}:X${neighbor.index}`, leaving: symbol, leavingAtomIndex: neighbor.index });
      }
    }
  }
  return sites;
}

function readMolecule(rdkit, orderedSmiles, editedAtomIndices = [], template = null) {
  return withMol(rdkit, orderedSmiles, mol => {
    const graph = graphOf(mol);
    if (graph.atoms.length > 256) throw failure("STRUCTURE_TOO_LARGE", "The structure exceeds 256 atoms.");
    if (!graph.atoms.some(a => a.z === 6) || graph.atoms.some(a => !supportedAtomicNumbers.has(a.z) || a.nRad)) {
      throw failure("UNSUPPORTED_STRUCTURE", "Use one closed-shell organic molecule with supported main-group elements.");
    }
    if (graph.bonds.some(b => ![1, 2, 3].includes(b.bo))) throw failure("UNSUPPORTED_STRUCTURE", "Unsupported bond type.");
    const tokens = atomTokens(orderedSmiles);
    if (tokens.length !== graph.atoms.length) throw failure("UNSUPPORTED_STRUCTURE", "Could not map the atoms without ambiguity.");
    const bits = mol.get_morgan_fp(JSON.stringify({ nBits: 512, radius: 2, useChirality: false }));
    if (bits.length !== 512 || /[^01]/.test(bits)) throw failure("ENGINE_LOAD_FAILED", "Could not compute the molecular fingerprint.");
    const stereo = JSON.parse(mol.get_stereo_tags());
    const sites = eligibleSites(graph);
    const molecule = {
      canonicalSmiles: mol.get_smiles(),
      formula: hillFormula(graph),
      atomCount: graph.atoms.filter(a => a.z > 1).length,
      aromatic: graph.aromatic.size > 0,
      hasCarbonHalogen: sites.some(s => s.leaving !== "H"),
      fingerprint: Array.from(bits, Number),
      sites,
      editedAtomIndices,
      warnings: stereo.CIP_atoms.some(pair => pair[1] === "(?)") ? ["UNSPECIFIED_STEREO"] : []
    };
    state.set(molecule, { orderedSmiles, graph, tokens, stereo, template });
    return molecule;
  });
}

function normalizeInput(value) {
  if (typeof value !== "string" || !value.trim()) throw failure("EMPTY_SMILES", "Enter a parent SMILES.");
  const smiles = value.trim();
  if (smiles.length > 2400) throw failure("STRUCTURE_TOO_LARGE", "The SMILES exceeds 2,400 characters.");
  if (/[\s|*>]/.test(smiles)) throw failure("INVALID_SMILES", "Enter a single molecular SMILES without annotations.");
  if (smiles.includes(".")) throw failure("MULTI_FRAGMENT", "Enter the connected organic parent without counterions or solvent.");
  // Atom-map numbers identify inputs to reactions and are not part of molecular identity.
  return smiles.replace(/:\d+(?=\])/g, "");
}

function replaceHydrogen(data, site, element) {
  const token = data.tokens[site.atomIndex];
  const smiles = data.orderedSmiles;
  const rest = smiles.slice(token.end);
  const closures = /^(?:(?:[-=#:$/\\])?(?:%\(\d+\)|%\d{2}|\d))*/.exec(rest)[0];
  const ringCount = (closures.match(/%\(\d+\)|%\d{2}|\d/g) ?? []).length;
  let center = token.text;
  if (center.startsWith("[")) {
    center = center.replace(/H(\d*)/, (_, digits) => {
      const n = (digits ? Number(digits) : 1) - 1;
      return n === 0 ? "" : n === 1 ? "H" : `H${n}`;
    });
  }
  if (center.includes("@")) {
    if (!/^\[\d*C@@?(?:[+\-\]:]|$)/.test(center)) throw failure("UNSUPPORTED_STRUCTURE", "Unsupported stereochemical center.");
    // Tetrahedral SMILES lists a virtual H last, except at the first atom, where it is first.
    // Inserting the new bond after ring labels preserves that virtual ligand's spatial position.
    const moved = site.atomIndex === 0 ? ringCount : data.graph.neighbors[site.atomIndex].length - 1 - ringCount;
    if (moved % 2 === 1) center = center.replace(/@@?/, mark => mark === "@" ? "@@" : "@");
  }
  return smiles.slice(0, token.start) + center + closures + "(" + element + ")" + rest.slice(closures.length);
}

function substitute(rdkit, molecule, siteKey, element) {
  const data = state.get(molecule);
  const key = typeof siteKey === "object" && siteKey ? siteKey.key : siteKey;
  const site = data && molecule.sites.find(s => s.key === key);
  if (!site) throw failure("UNKNOWN_SITE", "Choose a valid substitution site.");
  if (!halogens.has(element)) throw failure("INVALID_HALOGEN", "Choose F, Cl, Br or I.");
  if (site.leaving === element) throw failure("UNCHANGED_SUBSTITUTION", "Choose a different halogen.");
  let ordered, changed;
  if (site.leaving === "H") {
    ordered = replaceHydrogen(data, site, element);
    changed = site.atomIndex + 1;
  } else {
    const token = data.tokens[site.leavingAtomIndex];
    ordered = data.orderedSmiles.slice(0, token.start) + element + data.orderedSmiles.slice(token.end);
    changed = site.leavingAtomIndex;
  }
  let product;
  try { product = readMolecule(rdkit, ordered, [site.atomIndex, changed], data.orderedSmiles); }
  catch (err) { throw failure("SUBSTITUTION_FAILED", err.message || "This substitution could not be validated."); }
  const result = state.get(product);
  if (product.canonicalSmiles === molecule.canonicalSmiles || result.graph.atoms[changed]?.z !== elements.indexOf(element) ||
      result.graph.atoms.length !== data.graph.atoms.length + (site.leaving === "H" ? 1 : 0)) {
    throw failure("SUBSTITUTION_FAILED", "The substituted graph did not match the requested edit.");
  }
  // A terminal =CH2 can acquire an unspecified alkene geometry upon substitution.
  if (site.leaving === "H" && data.graph.atoms[site.atomIndex].impHs === 2 &&
      data.graph.neighbors[site.atomIndex].some(n => n.order === 2 && data.graph.atoms[n.index].z === 6 &&
        (data.graph.neighbors[n.index].length > 1 && data.graph.atoms[n.index].impHs < 2))) {
    if (!product.warnings.includes("UNSPECIFIED_STEREO")) product.warnings.push("UNSPECIFIED_STEREO");
  }
  return product;
}

function svgAttribute(tag, name) {
  return new RegExp("\\b" + name + "=['\"]([^'\"]+)['\"]").exec(tag)?.[1];
}

function draw(rdkit, molecule, options = {}) {
  const data = state.get(molecule);
  if (!data) throw failure("UNSUPPORTED_STRUCTURE", "The structure is not available.");
  const width = Math.max(80, Math.min(1600, Number(options.width) || 420));
  const height = Math.max(65, Math.min(1200, Number(options.height) || 245));
  const selectedKey = typeof options.selectedSite === "object" ? options.selectedSite?.key : options.selectedSite;
  const selected = molecule.sites.find(s => s.key === selectedKey);
  const interactive = Boolean(options.interactive);
  const marked = new Set(molecule.editedAtomIndices);
  if (selected) marked.add(selected.atomIndex);
  const hotSites = new Map();
  if (interactive) for (const site of molecule.sites) {
    if (!hotSites.has(site.atomIndex) || site.key === selectedKey) hotSites.set(site.atomIndex, site);
  }
  const atoms = Array.from(new Set([...hotSites.keys(), ...marked]));
  return withMol(rdkit, data.orderedSmiles, mol => {
    mol.set_new_coords(false);
    if (data.template) withMol(rdkit, data.template, parent => {
      parent.set_new_coords(false);
      try { mol.generate_aligned_coords(parent, JSON.stringify({ useCoordGen: false, acceptFailure: true })); }
      catch { /* Structures undergoing an element swap may lack a full alignment. */ }
    });
    let svg = mol.get_svg_with_highlights(JSON.stringify({
      width, height, atoms, bonds: [], clearBackground: false, atomHighlightsAreCircles: true,
      highlightAtomRadii: Object.fromEntries(atoms.map(i => [i, .27])),
      padding: .1, bondLineWidth: 2.1, maxFontSize: 23, fixedBondLength: 38
    }));
    const hitAreas = [];
    svg = svg.slice(svg.indexOf("<svg")).replace(/<ellipse\b[^>]*\/>/g, tag => {
      const idx = Number(/^atom-(\d+)$/.exec(svgAttribute(tag, "class") ?? "")?.[1]);
      if (!atoms.includes(idx)) return tag;
      const cx = Number(svgAttribute(tag, "cx")), cy = Number(svgAttribute(tag, "cy"));
      const r = Math.max(6, Math.min(16, Number(svgAttribute(tag, "rx"))));
      if (![cx, cy, r].every(Number.isFinite)) return "";
      const hot = hotSites.get(idx);
      if (hot) {
        const active = hot.key === selectedKey;
        hitAreas.push(`<circle class="molecule-site-hit" cx="${cx}" cy="${cy}" r="${Math.max(11, r+3)}" role="button" tabindex="0" aria-label="C${idx+1} (${hot.leaving})" aria-pressed="${active}" data-site-key="${hot.key}" data-atom-index="${idx}" fill="transparent" stroke="none" style="cursor:pointer"><title>C${idx+1} (${hot.leaving})</title></circle>`);
      }
      if (!marked.has(idx)) return "";
      const isElement = molecule.editedAtomIndices[1] === idx;
      const fill = isElement ? "#f8d6be" : "#c6e8e3";
      const edge = isElement ? "#bf7659" : "#479286";
      return `<circle class="molecule-selected-atom" cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${edge}" stroke-width="1" />`;
    });
    return svg.replace("</svg>", hitAreas.join("") + "</svg>");
  });
}

function buildAPI(rdkit) {
  return Object.freeze({
    version: rdkit.version(),
    analyze(value) {
      const input = normalizeInput(value);
      const canonical = withMol(rdkit, input, mol => mol.get_smiles());
      if (canonical.includes(".")) throw failure("MULTI_FRAGMENT", "Enter a connected organic structure.");
      return readMolecule(rdkit, canonical);
    },
    substitute: (molecule, siteKey, element) => substitute(rdkit, molecule, siteKey, element),
    depict: (molecule, options) => draw(rdkit, molecule, options)
  });
}

export function loadChemistry() {
  if (!libraryPromise) libraryPromise = Promise.resolve().then(rdkitLibrary).then(init => {
    if (!globalThis.document) return init();
    return init({ locateFile: name => new URL(name, libraryURL).href });
  }).then(buildAPI).catch(err => {
    libraryPromise = undefined;
    throw failure("ENGINE_LOAD_FAILED", err?.message || "RDKit could not be initialized.");
  });
  return libraryPromise;
}

