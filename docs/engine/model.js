// Evaluate native CatBoost symmetric trees exported by scripts/build_models.py.
// Both structures are scored by the same model before their rates are compared.
const SYSTEMS = new Set(["UV", "UV/H2O2", "UV/PDS"]);
const SPECTRA = new Set(["narrow_or_recorded_uv", "unknown", "user365_group"]);

function requireNumber(value, name, optional = false) {
  if (optional && value == null) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RangeError("Invalid numeric condition: " + name);
  }
  return value;
}

function rawConditions(input) {
  if (!input || !SYSTEMS.has(input.system) || !SPECTRA.has(input.spectrumClass)) {
    throw new RangeError("Unrecognized UV process or spectrum class.");
  }
  const ph = requireNumber(input.pH, "pH");
  const wavelength = requireNumber(input.wavelengthNm, "wavelengthNm", input.spectrumClass === "unknown");
  const concentration = requireNumber(input.concentrationUm, "concentrationUm");
  const dose = requireNumber(input.oxidantMm, "oxidantMm");
  const light = requireNumber(input.irradianceMwCm2, "irradianceMwCm2", true);
  const path = requireNumber(input.pathCm, "pathCm", true);
  if (ph < 0 || ph > 14 || (wavelength !== null && wavelength <= 0) || concentration <= 0 ||
      (light !== null && light <= 0) || (path !== null && path <= 0)) {
    throw new RangeError("Check pH, wavelength, concentration, irradiance and optical path.");
  }
  if (input.system === "UV" ? dose !== 0 : dose <= 0) {
    throw new RangeError("Direct UV requires zero oxidant; UV/H2O2 and UV/PDS require positive oxidant.");
  }
  return {
    optical_path_cm: path, pH: ph, ln_C0: Math.log(concentration),
    ln_irradiance: light === null ? null : Math.log(light),
    ln1p_oxidant_mM: Math.log1p(dose), wavelength_recorded_nm: wavelength,
    system: input.system, spectrum_class: input.spectrumClass,
  };
}

function encodeConditions(raw, info) {
  const values = [];
  for (const rule of info.condition_rules) {
    const value = raw[rule.feature];
    if (rule.categories) {
      for (const category of rule.categories) values.push(Number(value === category));
    } else {
      const missing = value === null;
      values.push(missing ? rule.median : value);
      if (rule.missing_indicator) values.push(Number(missing));
    }
  }
  return values.map((value, i) => (value - info.condition_means[i]) / info.condition_scales[i]);
}

function standardizedDescriptors(raw, info) {
  return raw.map((value, i) => {
    const clipped = Math.min(info.mol_upper_99pct[i], Math.max(info.mol_lower_1pct[i], value));
    return (clipped - info.mol_means[i]) / info.mol_scales[i];
  });
}

function fingerprintOf(mol) {
  const fp = mol.fingerprint;
  if (!fp || fp.length !== 512 || !Array.from(fp).every(value => value === 0 || value === 1)) {
    throw new TypeError("Expected a 512-element binary Morgan fingerprint.");
  }
  return Array.from(fp);
}

// CatBoost bins numeric input as float32. Its first tree level is the low leaf-index bit.
export function scoreEncoded(treeModel, features) {
  const values = Float32Array.from(features);
  let sum = 0;
  for (const [splits, leaves] of treeModel.trees) {
    let leaf = 0;
    for (let level = 0; level < splits.length; level++) {
      const [column, threshold] = splits[level];
      if (values[column] > Math.fround(threshold)) leaf |= (1 << level);
    }
    sum += leaves[leaf];
  }
  return treeModel.scale * sum + treeModel.bias;
}

function rangeWarnings(input, bounds) {
  return Object.keys(bounds).filter(key => input[key] != null &&
    (input[key] < bounds[key][0] - 1e-10 || input[key] > bounds[key][1] + 1e-10));
}

function spectrumCombinationOutside(input, ranges) {
  const observed = ranges[input.spectrumClass];
  if (!observed) return true;
  if (input.wavelengthNm == null) return !observed.missingObserved;
  const range = observed.range;
  return !range || input.wavelengthNm < range[0] || input.wavelengthNm > range[1];
}

function clippedDescriptors(raw, info) {
  return info.raw_features.slice(8).filter((_, i) =>
    raw[i] < info.mol_lower_1pct[i] || raw[i] > info.mol_upper_99pct[i]);
}

async function fetchAsset(name) {
  const response = await fetch(new URL(name, import.meta.url));
  if (!response.ok) throw new Error("Model loading failed: " + response.status);
  return response.json();
}

export async function loadPredictor({ loadJson = fetchAsset } = {}) {
  const [fixed, structure] = await Promise.all([loadJson("fixed20.json"), loadJson("structure2d.json")]);
  if (fixed.schema !== 1 || structure.schema !== 1 || structure.fingerprint.bits !== 512) {
    throw new Error("This predictor does not recognize the model schema.");
  }
  function lookup(molecule) {
    const s = molecule.canonicalSmiles;
    if (Object.hasOwn(fixed.catalog, s)) return fixed.catalog[s];
    // Optional aliases can be derived from the pinned RDKit.js binary if the
    // canonical spelling of an otherwise identical catalog structure changes.
    const key = fixed.aliases && Object.hasOwn(fixed.aliases, s) ? fixed.aliases[s] : null;
    return key && Object.hasOwn(fixed.catalog, key) ? fixed.catalog[key] : null;
  }
  function predictPair(parent, product, conditions) {
    if (!parent || !product || !parent.canonicalSmiles || !product.canonicalSmiles) {
      throw new TypeError("Both molecules require canonical SMILES.");
    }
    const raw = rawConditions(conditions);
    const cachedParent = lookup(parent);
    const cachedProduct = lookup(product);
    const useFixed = Boolean(parent.aromatic && product.aromatic && !parent.hasCarbonHalogen &&
      product.hasCarbonHalogen && cachedParent && cachedProduct);
    const asset = useFixed ? fixed : structure;
    const info = asset.preprocessing;
    const common = encodeConditions(raw, info);
    const before = useFixed ? standardizedDescriptors(cachedParent, info) : fingerprintOf(parent);
    const after = useFixed ? standardizedDescriptors(cachedProduct, info) : fingerprintOf(product);
    const parentLogK = scoreEncoded(asset.model, common.concat(before));
    const productLogK = scoreEncoded(asset.model, common.concat(after));
    const logRatio = productLogK - parentLogK;
    return {
      parentK: Math.exp(parentLogK), productK: Math.exp(productLogK), ratio: Math.exp(logRatio),
      parentLogK, productLogK, logRatio, modelId: useFixed ? "fixed20" : "structure2d",
      outsideConditions: rangeWarnings(conditions, asset.physicalRanges),
      spectrumCombinationOutside: spectrumCombinationOutside(conditions, asset.spectrumRanges),
      missingConditions: ["wavelengthNm", "irradianceMwCm2", "pathCm"].filter(key => conditions[key] == null),
      parentInCatalog: Boolean(cachedParent), productInCatalog: Boolean(cachedProduct),
      clippedParentDescriptors: useFixed ? clippedDescriptors(cachedParent, info) : [],
      clippedProductDescriptors: useFixed ? clippedDescriptors(cachedProduct, info) : [],
    };
  }
  return { predictPair };
}

