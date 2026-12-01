# PhotoShift

[Open the prediction workbench](https://ruixinji.github.io/photoshift/)

PhotoShift compares the predicted disappearance rate of an organic compound with that of a site-specific halogen analogue in water. The workbench is available in Chinese and English. Molecule editing, predictions and CSV export run in the browser. A session works offline after the local assets have loaded.

## Run the workbench

Clone this repository or unzip the source download. Open a terminal in the directory containing `serve.py`. Run the following with Python 3.8 or newer.

```sh
python serve.py
```

Open [the local workbench](http://127.0.0.1:8000/). Use `python serve.py --port 8001` to select another port. The launcher builds the downloadable source archive and serves only the `docs/` directory on the loopback interface. Browser modules and WebAssembly require an HTTP origin.

For shared hosting, run `python scripts/package_source.py` and upload the contents of `docs/` to a static HTTPS host. Serve JavaScript as JavaScript and `.wasm` as `application/wasm`. Relative asset paths support hosting under a project subdirectory. The runtime requires no accounts, tokens, GPU, training data or application server.

## Compare two molecules

1. Paste the SMILES of one connected organic parent, including its intended charge and stereochemistry. Read the structure.
2. Click a highlighted carbon in the diagram or choose it from the site menu. Where a carbon has more than one leaving group, use the menu to specify which bond to edit. Select F, Cl, Br or I. The two drawings show the parent and the resulting analogue.
3. Select direct UV, UV/H₂O₂ or UV/PDS. Enter the initial concentration in µM, pH, the wavelength in nm when reported and the oxidant dose in mM for an oxidation process. Enter irradiance in mW/cm² and optical path length in cm when available.
4. Read both predicted `kobs` values in min⁻¹ and their ratio. A ratio above one indicates faster predicted disappearance of the substituted compound. A ratio below one indicates slower predicted disappearance. The curves show `C(t)/C(0) = exp(−kobs × t)`; time is in minutes. The CSV preserves the physical inputs, both structures, model identity and full-precision predictions.
5. Optionally enter the measured parent rate under those conditions. The separate reference-based result multiplies this measurement by the predicted ratio.

In the default direct-UV example, para chlorination of benzoic acid at 254 nm, pH 7 and 2 µM gives 0.0237211 and 0.0269240 min⁻¹, respectively. The ratio is 1.1350. The literature pair yielded an observed ratio of about 3.94.

## Models and validation

### Published comparisons and data contributions

The result panel checks both canonical structures against reviewed pairs from the same source at the same UV process, spectrum class, wavelength, pH, substrate concentration and oxidant dose. The index also compares irradiance and optical path when available. The first release of this index contains 34 time-rate comparisons from three papers. A result without a matching comparison keeps its predicted rates and is marked exploratory. A positive match links to the paper and labels the observed ratio separately from the predicted ratio. The index distinguishes values reported directly and ratios obtained by refitting published curves. Its coverage does not represent an exhaustive literature search.

Use **Contribute measurements** in the result panel to download a [blank CSV](docs/measurement-template.csv) or open the [public measurement form](https://github.com/ruixinji/photoshift/issues/new?template=measurement.yml). The workbench sends no molecule, rate or experimental setting to GitHub. A contributor explicitly submits and consents to a public issue. Published measurements and original experiments for public release can both be proposed. Maintainers check provenance, units, matched conditions and endpoints before adding evidence. Submissions do not change the deployed models.

Two exported CatBoost models predict the natural logarithm of the parent-compound disappearance rate. The chosen model scores both endpoints under the same conditions. The numerical input combines six physical fields with process and spectrum categories. Missing optical inputs follow that model's training-time preprocessing. Entering a pH does not set molecular protonation.

| Model | When used | Evaluation |
| --- | --- | --- |
| Section 3.4 fixed-20 CatBoost | A nonhalogenated aromatic parent undergoes an H→X edit and both structures are in the complete 12-descriptor catalog (463 structures) | Trained on 946 nonhalogenated aromatic records. Source-grouped out-of-fold R² was −0.090. Fixed-test R² on 213 halogenated aromatic records was 0.362. |
| 2D CatBoost | All other supported pairs | Eight condition fields plus a 512-bit radius-2 Morgan fingerprint. Trained on 2,141 records, with challenge sources and parent families reserved. Training, pooled source-grouped out-of-fold and fixed-test R² were 0.824, 0.119 and 0.639. The fixed test contained 600 records. |

Four equimolar direct-UV comparisons from three studies were held out by study and parent family. The fixed-20 and 2D models matched the observed direction in four and two comparisons, respectively. Only one comparison was a single aromatic-site substitution. The other three involved multiple sites. Nine additional conditions involved one tetracycline/chlortetracycline pair at matched mass concentrations. This evidence supports experimental prioritization. It gives limited information about a new site's direction, especially for small predicted changes, new sources and advanced oxidation processes.

The editor works on a single carbon-bound ordinary H or existing terminal carbon-bound F, Cl, Br or I. Position labels refer to the displayed atom map. The 2D fingerprint does not include chirality bits. Distinct stereoisomers can therefore share predictions on that route. The endpoint is disappearance of the chemical under irradiation. Establishing halide release, products or reaction mechanisms requires separate measurements.

## Reproducing checks

The packaged weights, preprocessing, RDKit runtime and font suffice for inference. The numerical model files are in `docs/engine/`. The chemistry, model and UI implementations are in `docs/engine/chem.js`, `docs/engine/model.js` and `docs/app.js`.

- With Node.js 22.7+ and a Python environment containing RDKit, run `node scripts/check-chemistry.mjs --python python` to check the included molecular fixtures against an independent Python implementation.
- With Node.js, the Playwright library and Google Chrome, run `node scripts/browser-smoke.mjs http://127.0.0.1:8000/ ../photoshift-browser-checks` against a running local instance.
- To reproduce training from the underlying research archive, supply the corrected 3,000-row table and the frozen section 3.4 checkpoint and accompanying metadata. `python scripts/build_models.py --help` describes the required inputs. The build uses CatBoost, NumPy, pandas, scikit-learn, joblib and RDKit. It writes row-level information only to the separately supplied audit directory. Then run `node scripts/verify_models.mjs PATH_TO_AUDIT_DIRECTORY` for numerical parity. The open-source download distributes inference assets and audit code. The underlying experimental table and third-party publications are held in the research archive.

## License and third-party notices

The original application, supporting scripts and exported numerical prediction assets are available under the [MIT license](LICENSE).

The bundled RDKit JavaScript/WebAssembly build is version 2026.03.6. It uses the BSD 3-Clause license. The source and integrity records accompany the binary. [RDKit license](docs/vendor/RDKit-LICENSE.txt) · [RDKit source record](docs/vendor/RDKit-SOURCE.txt)

DM Sans is distributed under the SIL Open Font License 1.1. [Font license](docs/vendor/DM-Sans-LICENSE.txt) · [DM Sans project](https://github.com/googlefonts/dm-fonts)

