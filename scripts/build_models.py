"""Build portable browser predictors from the frozen input table and the numerical H-to-X checkpoint.

Usage: python scripts/build_models.py --input INPUT.csv --prior PRIOR_DIR --audit-dir PRIVATE_OUTPUT
The input CSV contains the eight already-transformed conditions, y=ln(k_obs/min^-1),
canonical_smiles, record_id, split, cv_validation_fold, source_doi and source_group.
PRIOR_DIR contains the trusted H_only.joblib, H_only_preprocessing.json, H_only_search.json,
graph_registry.csv, primary_observations.csv and paired_predictions.csv of the 3.4 comparison.
Load checkpoints only from a trusted source. Raw rows and labelled predictions go to --audit-dir.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import platform
import tempfile
import warnings
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
import rdkit
from rdkit import Chem
from rdkit.Chem import rdFingerprintGenerator
from catboost import CatBoostRegressor, __version__ as catboost_version
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

PROJECT = Path(__file__).resolve().parents[1]
CONDITION_FIELDS = ["optical_path_cm","pH","ln_C0","ln_irradiance","ln1p_oxidant_mM","wavelength_recorded_nm","system","spectrum_class"]
CATEGORICAL = {"system","spectrum_class"}
FP = rdFingerprintGenerator.GetMorganGenerator(radius=2,fpSize=512,includeChirality=False)
PARAMS = dict(iterations=300, depth=6, learning_rate=0.07, l2_leaf_reg=5, loss_function="RMSE",
              bootstrap_type="Bernoulli",subsample=0.9,random_seed=20261123,
              verbose=False,thread_count=3,allow_writing_files=False)

def get_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))

def write_json(path, obj, pretty=False):
    path=Path(path)
    path.write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False,
                               indent=2 if pretty else None,separators=None if pretty else (",",":")),encoding="utf-8")

def load_table(path):
    return pd.read_csv(path,encoding="utf-8-sig",float_precision="round_trip")

def write_table(frame,path):
    frame.to_csv(path,index=False,encoding="utf-8-sig")

def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def fp_for(smiles):
    mol=Chem.MolFromSmiles(smiles)
    if mol is None:raise ValueError(f"Invalid training SMILES: {smiles}")
    return FP.GetFingerprintAsNumPy(mol).astype(np.uint8)

def condition_info(fit):
    rules=[]
    for key in CONDITION_FIELDS:
        if key in CATEGORICAL:
            rules.append(dict(feature=key,categories=sorted(fit[key].dropna().astype(str).unique())))
        else:
            a=fit[key].to_numpy(float);valid=np.isfinite(a)
            rules.append(dict(feature=key,median=float(np.median(a[valid])) if valid.any() else 0.0,
                              missing_indicator=bool(valid.any() and (~valid).any())))
    info=dict(condition_rules=rules)
    c=unscaled_conditions(fit,info)
    scale=c.std(axis=0);scale[scale<1e-12]=1.
    info.update(condition_means=c.mean(axis=0).tolist(),condition_scales=scale.tolist())
    return info

def unscaled_conditions(data, info):
    cols=[]
    for rule in info["condition_rules"]:
        field=data[rule["feature"]]
        if "categories" in rule:
            cols.extend(field.eq(value).to_numpy(float) for value in rule["categories"])
        else:
            v=field.to_numpy(float);good=np.isfinite(v)
            cols.append(np.where(good,v,rule["median"]))
            if rule["missing_indicator"]:cols.append((~good).astype(float))
    return np.column_stack(cols)

def condition_matrix(data, info):
    return (unscaled_conditions(data,info)-info["condition_means"])/info["condition_scales"]

def matrix(data,info,fps,col="canonical_smiles"):
    return np.column_stack([condition_matrix(data,info),np.stack([fps[s] for s in data[col]])])

def fixed_matrix(data,info):
    x=data[info["raw_features"][8:]].to_numpy(float)
    x=np.where(np.isfinite(x),x,info["mol_median"])
    x=np.clip(x,info["mol_lower_1pct"],info["mol_upper_99pct"])
    return np.column_stack([condition_matrix(data,info),(x-info["mol_means"])/info["mol_scales"]])

def convert_model(model):
    with tempfile.TemporaryDirectory() as temp:
        path=Path(temp)/"catboost.json"
        model.save_model(str(path),format="json")
        raw=get_json(path)
    features={f["feature_index"]:f["flat_feature_index"] for f in raw["features_info"]["float_features"]}
    trees=[]
    for tree in raw["oblivious_trees"]:
        splits=[]
        for s in tree["splits"] or []:
            if s["split_type"]!="FloatFeature":raise ValueError(s)
            splits.append([features[s["float_feature_index"]],s["border"]])
        leaves=tree["leaf_values"]
        if len(leaves)!=(1<<len(splits)):raise ValueError("Expected a scalar symmetric tree")
        trees.append([splits,leaves])
    scale,bias=raw["scale_and_bias"]
    if not isinstance(bias,list) or len(bias)!=1:raise ValueError("Expected one output")
    return dict(scale=scale,bias=bias[0],trees=trees)

def metrics(y,p):
    return dict(n=len(y),R2=float(r2_score(y,p)),MAE=float(mean_absolute_error(y,p)),
                RMSE=float(mean_squared_error(y,p)**.5))

def raw_ranges(fit):
    names=dict(optical_path_cm="pathCm",pH="pH",ln_C0="concentrationUm",
               ln_irradiance="irradianceMwCm2",ln1p_oxidant_mM="oxidantMm",wavelength_recorded_nm="wavelengthNm")
    output={}
    for k,v in names.items():
        x=fit[k].dropna().to_numpy(float)
        if k in {"ln_C0","ln_irradiance"}:x=np.exp(x)
        if k=="ln1p_oxidant_mM":x=np.expm1(x)
        if len(x):output[v]=[float(x.min()),float(x.max())]
    return output

def spectrum_ranges(fit):
    result={}
    for name,rows in fit.groupby("spectrum_class"):
        wavelengths=rows.wavelength_recorded_nm.dropna()
        result[name]={"range":[float(wavelengths.min()),float(wavelengths.max())] if len(wavelengths) else None,
                      "missingObserved":bool(rows.wavelength_recorded_nm.isna().any())}
    return result

def physical(row):
    def optional(x):return float(x) if pd.notna(x) else None
    return dict(pH=optional(row.pH),wavelengthNm=optional(row.wavelength_recorded_nm),
                concentrationUm=optional(np.exp(row.ln_C0)),oxidantMm=optional(np.expm1(row.ln1p_oxidant_mM)),
                irradianceMwCm2=optional(np.exp(row.ln_irradiance)),pathCm=optional(row.optical_path_cm),
                system=row.system,spectrumClass=row.spectrum_class)

def fresh_cases(model,info,catalog):
    # Deterministic out-of-catalog pairs exercise arbitrary structures with all three processes.
    cases = [
        ("O=C(O)c1ccc(CCOCCO)cc1","O=C(O)c1ccc(CCOCCO)cc1Br","UV",7.,254.,10.,0.,None,None,"narrow_or_recorded_uv"),
        ("CCCOCCCOCCO","CCCOCCCOCC(O)Cl","UV/H2O2",4.,365.,5.,0.7,2.,3.,"user365_group"),
        ("CCC(=O)Nc1ccc(OC(C)C)cc1","CCC(=O)Nc1cc(I)c(OC(C)C)cc1","UV/PDS",9.,None,2.,1.2,0.5,None,"unknown"),
    ]
    fixtures=[]
    for h,x,system,ph,wl,c0,dose,light,path,spectrum in cases:
        h,x=[Chem.MolToSmiles(Chem.MolFromSmiles(s),isomericSmiles=True) for s in [h,x]]
        assert h not in catalog or x not in catalog
        conditions=dict(system=system,pH=ph,wavelengthNm=wl,concentrationUm=c0,oxidantMm=dose,
                        irradianceMwCm2=light,pathCm=path,spectrumClass=spectrum)
        q=pd.DataFrame([dict(canonical_smiles=s,system=system,spectrum_class=spectrum,pH=ph,
                             wavelength_recorded_nm=wl,ln_C0=np.log(c0),ln1p_oxidant_mM=np.log1p(dose),
                             ln_irradiance=np.log(light) if light else np.nan,optical_path_cm=path) for s in [h,x]])
        expected=model.predict(matrix(q,info,{s:fp_for(s) for s in [h,x]}))
        fixtures.append(dict(parent=h,product=x,conditions=conditions,parentLog=float(expected[0]),productLog=float(expected[1])))
    return fixtures

def structure_catalog(data, fields):
    catalog={};conflicts=[];missing=[]
    for s,g in data.groupby("canonical_smiles",sort=True):
        rows=g[fields].drop_duplicates().to_numpy(float)
        if not np.isfinite(rows).all():
            missing.append(s); continue
        if not np.allclose(rows,rows[0],atol=1.e-8,rtol=0):
            conflicts.append(s); continue
        catalog[s]=rows[0].tolist()
    return catalog,conflicts,missing

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input",type=Path,required=True)
    parser.add_argument("--prior",type=Path,required=True)
    parser.add_argument("--audit-dir",type=Path,required=True)
    parser.add_argument("--assets",type=Path,default=PROJECT/"docs"/"engine")
    args=parser.parse_args()
    out=args.assets.resolve();audit=args.audit_dir.resolve();prior=args.prior.resolve()
    if audit==PROJECT.resolve() or PROJECT.resolve() in audit.parents:raise ValueError("Choose an audit directory outside the web project.")
    out.mkdir(exist_ok=True,parents=True);audit.mkdir(exist_ok=True,parents=True)
    d=load_table(args.input)
    assert len(d)==3000 and d.record_id.is_unique and (d.split=="train").sum()==2400 and (d.split=="test").sum()==600
    cfg=get_json(prior/"H_only_search.json"); fixed_info=get_json(prior/"H_only_preprocessing.json")
    fixed_model=joblib.load(prior/"H_only.joblib")
    assert fixed_info["raw_features"][:8]==CONDITION_FIELDS
    mol_fields=fixed_info["raw_features"][8:]
    catalog,conflicts,missing=structure_catalog(d,mol_fields)
    graph=load_table(prior/"graph_registry.csv")
    d=d.merge(graph[["canonical_smiles","parent_smiles","graph_status"]],on="canonical_smiles",validate="many_to_one")
    assert d["graph_status"].eq("ok").all()
    d["reserved_family"]=d.parent_smiles.isin(cfg["reserved_families"])
    dois=set(v.lower() for v in cfg["reserved_dois"])
    d["reserved_source"]=d.source_doi.fillna("").str.strip().str.lower().isin(dois)|d.source_group.str.lower().isin({"doi:"+s for s in dois})
    d["in_training"]=d.split.eq("train") & ~(d.reserved_source|d.reserved_family)
    fit=d[d.in_training].copy();test=d[d.split.eq("test")].copy()
    assert set(fit.source_group).isdisjoint(d.loc[d.reserved_source,"source_group"])
    assert set(fit.parent_smiles).isdisjoint(cfg["reserved_families"])
    assert set(fit.condition_group).isdisjoint(test.condition_group)
    fps={s:fp_for(s) for s in d.canonical_smiles.unique()}
    per_record=[];fold_n=[];warnings_seen=[]
    def fit_predict(a,parts,fold):
        info=condition_info(a)
        model=CatBoostRegressor(**PARAMS)
        with warnings.catch_warnings(record=True) as seen:
            warnings.simplefilter("always")
            model.fit(matrix(a,info,fps),a.y.to_numpy())
            warnings_seen.extend(str(w.message) for w in seen)
        for stage,part in parts:
            pred=model.predict(matrix(part,info,fps))
            base=part[["record_id","canonical_smiles","source_group","system","halogen","split","cv_validation_fold","y",
                       "reserved_family","reserved_source"]].copy()
            base["stage"]=stage;base["prediction"]=pred
            per_record.append(base)
        return model,info
    for fold in [0,1,2]:
        tr=fit[fit.cv_validation_fold!=fold];va=fit[fit.cv_validation_fold==fold]
        assert len(va)>0 and not set(tr.source_group).intersection(va.source_group)
        fold_n.append([len(tr),len(va)])
        fit_predict(tr,[("source_cv",va)],fold)
        print(f"source fold {fold} completed: {len(tr)} / {len(va)}",flush=True)
    model,info=fit_predict(fit,[("train_fit",fit),("fixed_test",test)],-1)
    model.save_model(str(audit/"structure2d.cbm"))
    records=pd.concat(per_record,ignore_index=True)
    assert not records.duplicated(["stage","record_id"]).any()
    stage_metrics=[]
    for stage,g in records.groupby("stage"):
        subsets={"all":g}
        if stage=="fixed_test":
            subsets["clean_test"]=g[~(g.reserved_family|g.reserved_source)]
            subsets["halogenated_aromatic"]=g[g.canonical_smiles.map(lambda s:any(a.GetIsAromatic() for a in Chem.MolFromSmiles(s).GetAtoms())) & g.halogen.eq(1)]
        for name,sub in subsets.items():stage_metrics.append(dict(stage=stage,subset=name,**metrics(sub.y,sub.prediction)))
    write_table(records,audit/"2d_record_predictions.csv")
    write_table(d[["record_id","source_group","canonical_smiles","parent_smiles","split","cv_validation_fold","reserved_source","reserved_family","in_training"]],audit/"2d_membership.csv")
    write_table(pd.DataFrame(stage_metrics),audit/"2d_stage_metrics.csv")
    fixed_mem=load_table(prior/"H_only_membership.csv")
    fixed_train=d[d.record_id.isin(set(fixed_mem.loc[fixed_mem.in_fit,"record_id"]))]
    assert len(fixed_train)==cfg["n_train"]==946
    fixed_asset=dict(schema=1,preprocessing=fixed_info,physicalRanges=raw_ranges(fixed_train),spectrumRanges=spectrum_ranges(fixed_train),
                     model=convert_model(fixed_model),catalog=catalog)
    structure_asset=dict(schema=1,preprocessing=info,physicalRanges=raw_ranges(fit),spectrumRanges=spectrum_ranges(fit),
                         model=convert_model(model),fingerprint={"bits":512,"radius":2,"chirality":False,"countSimulation":False})
    write_json(out/"fixed20.json",fixed_asset);write_json(out/"structure2d.json",structure_asset)
    o=load_table(prior/"primary_observations.csv")
    assert set(fit.source_doi.dropna().str.lower()).isdisjoint(o.doi.str.lower()) and set(o.smiles).isdisjoint(fit.canonical_smiles)
    for s in o.smiles.unique():fps.setdefault(s,fp_for(s))
    o["structure2d_pred_log"]=model.predict(matrix(o,info,fps,"smiles"))
    o["fixed20_pred_log"]=fixed_model.predict(fixed_matrix(o,fixed_info))
    p=load_table(prior/"paired_predictions.csv")
    lookup=o.set_index("obs_id",verify_integrity=True)
    for k in ("structure2d","fixed20"):
        h=lookup.loc[p.obs_id_H,k+"_pred_log"].to_numpy();x=lookup.loc[p.obs_id_X,k+"_pred_log"].to_numpy()
        p[k+"_ratio"]=np.exp(x-h)
        p[k+"_direction"]=(np.sign(x-h)==np.sign(p.observed_ln_ratio))
        p[k+"_abs_error"]=abs((x-h)-p.observed_ln_ratio)
    np.testing.assert_allclose(p.fixed20_ratio,p.H_only_ratio,rtol=2e-12)
    write_table(p,audit/"source_held_out_pair_predictions.csv")
    write_table(o[["obs_id","study","name","smiles","condition","system","k_min_1","structure2d_pred_log","fixed20_pred_log"]],
                audit/"pair_observation_predictions.csv")
    fixtures=[]
    for _,r in o.iterrows():
        s=r.smiles;mol=Chem.MolFromSmiles(s)
        # Verified observations have complete source-specific descriptors matching the master for all nine structures.
        np.testing.assert_allclose(np.array(catalog[s]),r[mol_fields].to_numpy(float),rtol=0,atol=1e-8)
        fixtures.append(dict(id=r.obs_id,smiles=s,conditions=physical(r),bits=np.flatnonzero(fps[s]).tolist(),
                             fixed20=float(r.fixed20_pred_log),structure2d=float(r.structure2d_pred_log)))
    matrix_checks={}
    for name,rows,mat,est in [("structure2d",test,matrix(test,info,fps),model),("fixed20",test,fixed_matrix(test,fixed_info),fixed_model)]:
        expected=est.predict(mat)
        matrix_checks[name]=dict(x=mat.astype(np.float32).tolist(),y=expected.tolist())
    write_json(audit/"browser_parity_fixtures.json",dict(observations=fixtures,matrixChecks=matrix_checks,
        pairs=p[["obs_id_H","obs_id_X"]].to_dict("records"),freshCases=fresh_cases(model,info,catalog),
        lookupKeys=list(catalog),fingerprints={s:np.flatnonzero(fps[s]).tolist() for s in d.canonical_smiles.unique()}))
    summary=dict(source_input_sha256=sha(args.input),H_only_checkpoint_sha256=sha(prior/"H_only.joblib"),
                 fit_rows=len(fit),training_sources=int(fit.source_group.nunique()),training_structures=int(fit.canonical_smiles.nunique()),
                 training_by_class=fit.halogen.value_counts().to_dict(),holdout_rows=len(test),three_folds=fold_n,
                 frozen_parameters=PARAMS,reserved_families=cfg["reserved_families"],reserved_dois=sorted(dois),warnings=warnings_seen,
                 descriptors_total=d.canonical_smiles.nunique(),catalog_n=len(catalog),incomplete=missing,conflicts=conflicts,
                 versions=dict(python=platform.python_version(),catboost=catboost_version,rdkit=rdkit.__version__),
                 file_hashes={p.name:sha(p) for p in [out/"fixed20.json",out/"structure2d.json"]},metrics=stage_metrics)
    write_json(audit/"model_build.json",summary,pretty=True)
    print(pd.DataFrame(stage_metrics).to_string(index=False),flush=True)
    print("Catalog",len(catalog),"of",d.canonical_smiles.nunique(),"training rows",len(fit),flush=True)

if __name__=="__main__":
    main()

