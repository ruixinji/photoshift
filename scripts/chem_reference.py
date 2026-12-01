"""Independent Python RDKit reference for the browser graph edits and Morgan bits."""
import csv
import json
import sys
from collections import Counter

from rdkit import Chem, rdBase
from rdkit.Chem import rdFingerprintGenerator, rdMolDescriptors

Z = {"F": 9, "Cl": 17, "Br": 35, "I": 53}
generator = rdFingerprintGenerator.GetMorganGenerator(radius=2, fpSize=512, includeChirality=False)


def library_smiles(path):
    with open(path, encoding="utf-8-sig", newline="") as handle:
        return sorted({row["canonical_smiles"] for row in csv.DictReader(handle)})


def expected_product(canonical, site, element):
    mol = Chem.RWMol(Chem.MolFromSmiles(canonical))
    carbon = mol.GetAtomWithIdx(site["atomIndex"])
    assert carbon.GetAtomicNum() == 6
    if site["leaving"] == "H":
        assert carbon.GetTotalNumHs() >= 1
        if carbon.GetNumExplicitHs():
            carbon.SetNumExplicitHs(carbon.GetNumExplicitHs() - 1)
        index = mol.AddAtom(Chem.Atom(Z[element]))
        mol.AddBond(site["atomIndex"], index, Chem.BondType.SINGLE)
    else:
        old = mol.GetAtomWithIdx(site["leavingAtomIndex"])
        assert old.GetAtomicNum() == Z[site["leaving"]] and old.GetDegree() == 1
        old.SetAtomicNum(Z[element])
        old.SetIsotope(0)
    Chem.SanitizeMol(mol)
    Chem.AssignStereochemistry(mol, cleanIt=True, force=True)
    return Chem.MolToSmiles(mol, isomericSmiles=True)


def check(payload):
    mismatches = []
    checks = Counter()
    def check_value(name, key, got, expected):
        checks[name] += 1
        if got != expected:
            mismatches.append(dict(check=name, input=key, js=got, python=expected))

    for row in payload["parents"]:
        source = Chem.MolFromSmiles(row["input"])
        for a in source.GetAtoms():
            a.SetAtomMapNum(0)
        label = row["input"]
        check_value("canonical_parents", label, row["canonical"], Chem.MolToSmiles(source))
        check_value("parent_fingerprints", label, row["bits"], generator.GetFingerprint(source).ToBitString())
        check_value("heavy_atom_counts", label, row["count"], source.GetNumHeavyAtoms())
        check_value("molecular_formulae", label, row["formula"].replace("−","-"), rdMolDescriptors.CalcMolFormula(source))
    for edit in payload["edits"]:
        expected = expected_product(edit["parentCanonical"], edit["site"], edit["newElement"])
        label = " ".join([edit["parentCanonical"], edit["site"]["key"], edit["newElement"]])
        check_value("substituted_canonical_graphs", label, edit["productCanonical"], expected)
        check_value("product_fingerprints", label, edit["bits"], generator.GetFingerprint(Chem.MolFromSmiles(expected)).ToBitString())
    return {"python_rdkit": rdBase.rdkitVersion,"checks": dict(checks),"mismatch_count":len(mismatches),"mismatches":mismatches[:25]}


if __name__ == "__main__":
    if len(sys.argv)>1 and sys.argv[1]=="library":
        out=library_smiles(sys.argv[2])
    else:
        out=check(json.load(sys.stdin))
    print(json.dumps(out, ensure_ascii=True))

