import { loadChemistry } from "./engine/chem.js";
import { loadPredictor } from "./engine/model.js";
import { loadPublishedPairs, matchEvidence } from "./engine/evidence.js";
import { translate, modelAbout } from "./language.js";
import { icon } from "./icons.js";

const $ = id => document.getElementById(id);
const examples = {
  benzoate: { smiles:"O=C(O)c1ccccc1", position:"para", element:"Cl", system:"UV", c0:2, dose:0 },
  phenol: { smiles:"Oc1ccccc1", position:"para", element:"Br", system:"UV/PDS", c0:10, dose:0.5 },
  ethyl: { smiles:"CCc1ccccc1", atomIndex:0, element:"F", system:"UV/H2O2", c0:10, dose:0.5 }
};
let language="zh";
try { const saved=localStorage.getItem("photoshift.language"); if(saved==="en")language=saved; } catch { /* Storage is optional. */ }
const t=(key,values)=>translate(language,key,values);
const state={ chem:null, predictor:null, parent:null, product:null, site:"", element:"Cl", system:"UV", conditions:null, result:null,
  literature:null, literatureState:"loading", evidence:null,
  message:"loading", dirty:false, loading:true, example:"benzoate", doseCache:{"UV/H2O2":"0.5","UV/PDS":"0.5"}, reportedWavelength:"254" };
const fieldNames={pH:"pH",wavelengthNm:"wavelength",concentrationUm:"concentration",oxidantMm:"oxidant",irradianceMwCm2:"irradiance",pathCm:"path"};
const rateText=value=>value<1e-4||value>=1e4?value.toExponential(4):String(Number(value.toPrecision(5)));
function ratioText(value){
  if(value>=1000||value<0.001)return value.toExponential(3);
  if(value>0&&Math.abs(value-1)<0.01&&value!==1)return Number(value.toPrecision(5)).toString();
  return value>=10?Number(value.toPrecision(3)).toString():value.toFixed(value<0.1?3:2);
}
const percentText=value=>value===0?"0":value<.1?Number(value.toPrecision(2)).toString():Number(value.toFixed(1)).toString();
const formulaText=s=>String(s??"").replace(/\d/g,n=>"₀₁₂₃₄₅₆₇₈₉"[Number(n)]);
function text(id,value){ $(id).textContent=value; }
function numericText(id,value,formatter){
  text(id,value==null?"—":formatter(value));
  if(value==null){delete $(id).dataset.value; delete $(id).dataset.raw;}
  else {$(id).dataset.value=String(value);$(id).dataset.raw=String(value);}
}
function message(id,key,pending=false){
  const el=$(id);el.hidden=!key;el.classList.toggle("pending",pending);el.textContent=key?t(key):"";
}
function toast(key){
  const el=$("toast");el.textContent=t(key);el.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>{el.hidden=true;},2200);
}
function markCustom(){
  state.example="custom";$("example-select").value="custom";
}
function updateLanguage(){
  document.documentElement.lang=language==="zh"?"zh-CN":"en";
  document.title="PhotoShift · "+t("title");
  document.querySelectorAll("[data-i18n]").forEach(el=>{el.textContent=t(el.dataset.i18n);});
  text("language-name",language==="zh"?"EN":"中文");
  $("language-toggle").setAttribute("aria-label",language==="zh"?"Switch to English":"切换至中文");
  $("close-model").setAttribute("aria-label",t("close"));
  $("close-contribute").setAttribute("aria-label",t("close"));
  $("parent-structure").setAttribute("aria-label",t("parent"));
  $("product-structure").setAttribute("aria-label",t("product"));
  $("decay-chart").setAttribute("aria-label",t("curves"));
  const about=$("model-copy");about.replaceChildren();
  for(const [h,body] of modelAbout[language]){
    const heading=document.createElement("h3");heading.textContent=h;
    const p=document.createElement("p");p.textContent=body;
    about.append(heading,p);
  }
  $("example-select").value=state.example;
  updateSystemControls();renderSites();renderStructures();refresh();
}
function pickSite(preset){
  const sites=state.parent?.sites??[];
  if(preset){
    const match=sites.find(s=>s.leaving==="H"&&(preset.position?s.position===preset.position:s.atomIndex===preset.atomIndex));
    if(match)return match.key;
  }
  return (sites.find(s=>s.leaving==="H"&&s.aromatic)??sites.find(s=>s.leaving==="H")??sites[0])?.key??"";
}
function siteName(site){
  const group=site.position?t(site.position):t(site.aromatic?"ringCH":"chainCH");
  return "C"+(site.atomIndex+1)+" · "+group+" · C–"+site.leaving;
}
function renderSites(){
  const select=$("site-select");select.replaceChildren();
  for(const site of state.parent?.sites??[]){
    const o=document.createElement("option");o.value=site.key;o.textContent=siteName(site);select.append(o);
  }
  select.value=state.site;select.disabled=!state.parent||!state.site||state.dirty;
  const leaving=state.parent?.sites.find(s=>s.key===state.site)?.leaving;
  document.querySelectorAll("[data-halogen]").forEach(btn=>{
    btn.disabled=!state.site||state.dirty||btn.dataset.halogen===leaving;
    btn.setAttribute("aria-pressed",String(btn.dataset.halogen===state.element));
  });
}
function renderStructures(){
  const sides=[["parent",state.parent,true],["product",state.product,false]];
  for(const [name,mol,interactive] of sides){
    const box=$(name+"-structure");text(name+"-formula",mol?formulaText(mol.formula):"");
    if(!mol||!state.chem){box.textContent=state.loading?t("loading"):t("empty");continue;}
    const svg=state.chem.depict(mol,{selectedSite:interactive?state.site:null,interactive,width:350,height:175});
    // RDKit generates each path from validated molecular graphs; no input SMILES is inserted as HTML.
    box.innerHTML=svg;
  }
  $("copy-product").disabled=!state.product||state.dirty;
}
function rebuildProduct(restoreFocus=false){
  state.product=null;
  if(state.parent&&state.site){
    const selected=state.parent.sites.find(site=>site.key===state.site);
    if(selected?.leaving===state.element)state.element=["Cl","Br","F","I"].find(el=>el!==selected.leaving);
    try{state.product=state.chem.substitute(state.parent,state.site,state.element);state.message="";}
    catch(error){state.message=error.code||"SUBSTITUTION_FAILED";}
  }else if(state.parent){state.message="noSite";}
  renderSites();renderStructures();refresh();
  if(restoreFocus){
    for(const button of $("parent-structure").querySelectorAll("[data-site-key]")){
      if(button.dataset.siteKey===state.site){button.focus({preventScroll:true});break;}
    }
  }
}
function parseParent(preset=null){
  if(state.loading)return;
  state.dirty=false;state.parent=null;state.product=null;state.site="";state.message="";
  try{
    state.parent=state.chem.analyze($("smiles-input").value);
    state.site=pickSite(preset);
    $("smiles-input").removeAttribute("aria-invalid");
  }catch(error){
    state.message=error.code||"INVALID_SMILES";$("smiles-input").setAttribute("aria-invalid","true");
  }
  rebuildProduct();
}
function updateSystemControls(){
  document.querySelectorAll("[data-system]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.system===state.system)));
  const isUV=state.system==="UV";
  $("dose-field").hidden=isUV;$("oxidant").disabled=isUV;
  const chemLabel=state.system==="UV/H2O2"?"H₂O₂":"PDS";
  text("dose-label",isUV?t("oxidant"):chemLabel+(language==="zh"?" 剂量":" dose"));
}
function setSystem(system,fromExample=false){
  if(state.system!=="UV")state.doseCache[state.system]=$("oxidant").value;
  state.system=system;
  $("oxidant").value=system==="UV"?"0":state.doseCache[system];
  updateSystemControls();
  if(!fromExample){markCustom();refresh();}
}
function applyExample(key){
  const ex=examples[key];if(!ex)return;
  state.example=key;state.element=ex.element;
  $("example-select").value=key;$("smiles-input").value=ex.smiles;
  $("ph").value="7";$("wavelength").value="254";$("wavelength").disabled=false;state.reportedWavelength="254";
  $("concentration").value=String(ex.c0);$("irradiance").value="";$("optical-path").value="";$("spectrum").value="narrow_or_recorded_uv";
  $("reference-rate").value="";$("reference-rate").removeAttribute("aria-invalid");
  setSystem(ex.system,true);$("oxidant").value=String(ex.dose);
  if(ex.system!=="UV")state.doseCache[ex.system]=String(ex.dose);
  if(!state.loading)parseParent(ex);
}
function readConditions(){
  const map=[["ph","pH"],["wavelength","wavelengthNm"],["concentration","concentrationUm"],["oxidant","oxidantMm"],["irradiance","irradianceMwCm2"],["optical-path","pathCm"]];
  const c={system:state.system,spectrumClass:$("spectrum").value};const errors=[];
  for(const [id,key] of map){
    const field=$(id);field.removeAttribute("aria-invalid");
    if(key==="oxidantMm"&&state.system==="UV"){c[key]=0;continue;}
    if(key==="wavelengthNm"&&c.spectrumClass==="unknown"){c[key]=null;continue;}
    const optional=["irradianceMwCm2","pathCm"].includes(key),val=field.value.trim();
    if(optional&&!val&&!field.validity.badInput){c[key]=null;continue;}
    const v=field.valueAsNumber;
    let error=null;
    if(key==="pH"){if(!Number.isFinite(v)||v<0||v>14)error=t("rangePH");}
    else if(key==="wavelengthNm"){if(!Number.isFinite(v)||v<100||v>400)error=t("rangeWavelength");}
    else if(!Number.isFinite(v)||v<=0){error=t(optional?"optionalPositive":"positive",{name:t(fieldNames[key])});}
    if(error){errors.push(error);field.setAttribute("aria-invalid","true");}else c[key]=v;
  }
  $("conditions-message").hidden=errors.length===0;text("conditions-message",errors.join(" "));
  return errors.length?null:c;
}
function chart(parentK,productK){
  const box=$("decay-chart");
  if(parentK==null||productK==null){box.replaceChildren();return;}
  const width=Math.max(220,Math.min(580,Math.round(box.getBoundingClientRect().width||360)));
  const height=112,left=28,right=8,top=7,bottom=19;
  const iw=width-left-right,ih=height-top-bottom;
  const target=2.5*Math.log(2)/Math.max(parentK,productK);
  const step=10**Math.floor(Math.log10(target));
  const tickEnd=([1,2,2.5,4,5,8,10].find(v=>v>=target/step)??10)*step;
  const sx=time=>left+iw*time/tickEnd,sy=v=>top+ih*(1-v);
  const number=v=>v>=1e4||v>0&&v<.001?v.toExponential(0):String(Number(v.toPrecision(3)));
  const parts=['<svg role="presentation" viewBox="0 0 '+width+' '+height+'" xmlns="http://www.w3.org/2000/svg">'];
  for(const frac of [0,.5,1]){
    const y=sy(frac);
    parts.push('<path d="M'+left+' '+y+' H'+(width-right)+'" stroke="#dde5eb" stroke-width=".8" stroke-dasharray="'+(frac===0?"0":"3 4")+'"/>',
      '<text x="'+(left-5)+'" y="'+(y+3)+'" text-anchor="end" fill="#617687" font-family="sans-serif" font-size="10">'+frac.toFixed(1)+'</text>');
  }
  for(const frac of [0,.25,.5,.75,1]){
    const x=sx(frac*tickEnd);parts.push('<text x="'+x+'" y="'+(height-3)+'" text-anchor="'+(frac===1?"end":frac===0?"start":"middle")+'" fill="#617687" font-family="sans-serif" font-size="10">'+number(frac*tickEnd)+'</text>');
  }
  for(const [rate,color,dash] of [[parentK,"#4a89af",""],[productK,"#c57762",' stroke-dasharray="5 3"']]){
    const path=Array.from({length:76},(_,i)=>{const time=tickEnd*i/75;return (i?"L":"M")+sx(time).toFixed(2)+" "+sy(Math.exp(-rate*time)).toFixed(2);}).join(" ");
    parts.push('<path fill="none" stroke="'+color+'" stroke-width="2.1" stroke-linecap="round"'+dash+' d="'+path+'"/>');
  }
  box.innerHTML=parts.join("")+"</svg>";
}
function addNote(textContent,warn=false){
  const line=document.createElement("div");line.textContent=textContent;if(warn)line.className="warn";$("result-notes").append(line);
}
function renderNotes(r){
  const box=$("result-notes");box.replaceChildren();box.hidden=!r;
  if(!r)return;
  if(r.modelId==="structure2d")addNote(t("fallback"));
  if(r.outsideConditions?.length)addNote(t("outside",{list:r.outsideConditions.map(key=>key==="pH"?"pH":t(fieldNames[key])).join(language==="zh"?"、":", ")}),true);
  if(r.spectrumCombinationOutside)addNote(t("legacyOutside"),true);
  if(r.missingConditions?.length)addNote(t("missing",{list:r.missingConditions.map(key=>t(fieldNames[key])).join(language==="zh"?"、":", ")}));
  if(r.clippedParentDescriptors?.length||r.clippedProductDescriptors?.length)addNote(t("clipped"),true);
  if([...(state.parent?.warnings??[]),...(state.product?.warnings??[])].includes("UNSPECIFIED_STEREO"))addNote(t("stereo"),true);
  box.hidden=!box.childNodes.length;
}
function measured(){
  const field=$("reference-rate");
  if(!field.value.trim()&&!field.validity.badInput)return null;
  const n=field.valueAsNumber;return Number.isFinite(n)&&n>0?n:NaN;
}
function renderEvidence(result, conditions){
  let entry = {status:"idle"};
  if(result){
    entry = state.literature
      ? matchEvidence(state.literature, state.parent.canonicalSmiles, state.product.canonicalSmiles, conditions)
      : {status:state.literatureState};
  }
  state.evidence = entry;
  const keys = {
    idle:["evidenceIdle","evidenceIdleText"], loading:["evidenceChecking","evidenceCheckingText"],
    unavailable:["evidenceUnavailable","evidenceUnavailableText"],
    no_indexed_match:["evidenceExploratory","evidenceNoneText"], optics_unmatched:["evidenceExploratory","evidencePartialText"],
    reported_match:["evidenceMatch","evidenceMatchText"]
  };
  const [heading,copy] = keys[entry.status];
  const list = fields => fields.map(key=>t(fieldNames[key])).join(language==="zh"?"、":" and ");
  let detail = t(copy,{fields:list(entry.differences || [])});
  if(entry.unreportedOptics?.length){
    detail += (language==="zh"?"":" ")+t("evidenceMissingOptics",{fields:list(entry.unreportedOptics)});
  }
  $("evidence-panel").dataset.state=entry.status;
  text("evidence-title",t(heading));text("evidence-text",detail);
  const measuredText=$("evidence-measurement");
  measuredText.hidden=entry.observedRatio==null;
  measuredText.textContent=measuredText.hidden?"":t(entry.source.method==="refit"?"evidenceRefit":"evidenceObserved",{ratio:ratioText(entry.observedRatio)});
  const citation=$("evidence-source");
  citation.hidden=!entry.source;
  if(entry.source){
    citation.href="https://doi.org/"+entry.source.doi;
    citation.textContent=entry.source.label+" · "+entry.source.locator;
  }else{
    citation.removeAttribute("href");citation.textContent="";
  }
}
function renderReference(){
  const n=measured(),el=$("reference-output");el.textContent="";el.classList.remove("error");$("reference-rate").removeAttribute("aria-invalid");
  if(n===null)return;
  if(!Number.isFinite(n)){
    el.textContent=t("referenceNumber");el.classList.add("error");$("reference-rate").setAttribute("aria-invalid","true");return;
  }
  const k=n*(state.result?.ratio??NaN);
  if(Number.isFinite(k))el.textContent=t("anchored")+" · "+rateText(k)+" min⁻¹";
}
function refresh(){
  const c=readConditions();state.conditions=c;state.result=null;
  if(state.parent&&state.product&&!state.dirty&&state.predictor&&c){
    try{
      const r=state.predictor.predictPair(state.parent,state.product,c);
      if(![r.parentK,r.productK,r.ratio].every(x=>Number.isFinite(x)&&x>0))throw new RangeError();
      state.result=r;
    }catch{state.message="estimateFail";}
  }
  const r=state.result;
  const structureError=state.dirty?"editPending":state.message==="loading"?"":state.message;
  message("structure-message",structureError,state.dirty);
  numericText("parent-k",r?.parentK,rateText);numericText("product-k",r?.productK,rateText);numericText("rate-ratio",r?.ratio,ratioText);
  const trend=r?(r.logRatio>0?"faster":r.logRatio<0?"slower":"same"):"waiting";
  const direction=$("direction");direction.className="direction "+trend;
  direction.innerHTML=r?icon(trend):"";
  direction.append(document.createTextNode(r?t(trend):t("wait")));
  direction.dataset.direction=trend;
  text("result-model",r?t(r.modelId):"—");$("result-model").dataset.modelId=r?.modelId??"";
  let narrative=state.loading?"loading":state.dirty?"editInput":!c?"invalidConditions":state.message||"chooseSite";
  if(r){narrative=trend==="faster"?"fastText":trend==="slower"?"slowText":"sameText";}
  text("ratio-narrative",t(narrative,{n:r?percentText(Math.abs(r.ratio-1)*100):""}));
  chart(r?.parentK,r?.productK);renderNotes(r);renderReference();
  renderEvidence(r,c);
  $("download-result").disabled=!r;
}
function csvText(value){
  const s=String(value??"");return '"'+s.replace(/"/g,'""')+'"';
}
function downloadCSV(){
  if(!state.result||!state.conditions)return;
  const r=state.result,c=state.conditions,site=state.parent.sites.find(x=>x.key===state.site),ref=measured();
  const modelName=r.modelId==="fixed20"?"nonhalogen_aromatic_CatBoost_fixed20":"CatBoost_2D_Morgan512";
  const row={version:"1.1.0",model_id:r.modelId,model:modelName,parent_smiles:state.parent.canonicalSmiles,product_smiles:state.product.canonicalSmiles,
    site_atom_index_0based:site.atomIndex,leaving:site.leaving,substituent:state.element,system:c.system,pH:c.pH,wavelength_nm:c.wavelengthNm,
    substrate_uM:c.concentrationUm,oxidant_mM:c.oxidantMm,irradiance_mW_cm2:c.irradianceMwCm2,optical_path_cm:c.pathCm,spectrum_class:c.spectrumClass,
    parent_predicted_kobs_min_1:r.parentK,product_predicted_kobs_min_1:r.productK,product_parent_ratio:r.ratio,log_ratio:r.logRatio,
    predicted_direction:r.logRatio>0?"faster":r.logRatio<0?"slower":"same",measured_parent_kobs_min_1:Number.isFinite(ref)?ref:"",
    anchored_product_kobs_min_1:Number.isFinite(ref)&&Number.isFinite(ref*r.ratio)?ref*r.ratio:"",
    imputed_conditions:r.missingConditions.join("|"),conditions_outside_range:r.outsideConditions.join("|"),
    literature_evidence_status:state.evidence.status,literature_doi:state.evidence.source?.doi??"",
    literature_locator:state.evidence.source?.locator??"",matched_measured_ratio:state.evidence.observedRatio??"",
    literature_method:state.evidence.source?.method??"",optics_not_matched:(state.evidence.differences||[]).join("|"),
    optics_unreported_by_index:(state.evidence.unreportedOptics||[]).join("|"),
    outside_spectrum_coverage:r.spectrumCombinationOutside,clipped_parent_descriptors:r.clippedParentDescriptors.join("|"),
    clipped_product_descriptors:r.clippedProductDescriptors.join("|"),structure_warnings:[...new Set([...(state.parent.warnings??[]),...(state.product.warnings??[])])].join("|")};
  const blob=new Blob(["\ufeff",Object.keys(row).map(csvText).join(","),"\r\n",Object.values(row).map(csvText).join(","),"\r\n"],{type:"text/csv;charset=utf-8;"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="photoshift-prediction.csv";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);
}
function chooseGraphSite(event,keyboard=false){
  const target=event.target.closest?.("[data-site-key]");if(!target||state.dirty)return;
  if(keyboard)event.preventDefault();
  state.site=target.dataset.siteKey;markCustom();rebuildProduct(keyboard);
}
document.querySelectorAll("[data-icon]").forEach(el=>{el.innerHTML=icon(el.dataset.icon);});
$("language-toggle").addEventListener("click",()=>{language=language==="zh"?"en":"zh";try{localStorage.setItem("photoshift.language",language);}catch{}updateLanguage();});
$("open-model").addEventListener("click",()=>{$("model-dialog").showModal();});
$("close-model").addEventListener("click",()=>{$("model-dialog").close();});
$("model-dialog").addEventListener("click",e=>{if(e.target===$("model-dialog"))$("model-dialog").close();});
$("open-contribute").addEventListener("click",()=>{$("contribute-dialog").showModal();});
$("close-contribute").addEventListener("click",()=>{$("contribute-dialog").close();});
$("contribute-dialog").addEventListener("click",e=>{if(e.target===$("contribute-dialog"))$("contribute-dialog").close();});
$("example-select").addEventListener("change",e=>applyExample(e.target.value));
$("structure-form").addEventListener("submit",event=>{event.preventDefault();markCustom();parseParent();});
$("smiles-input").addEventListener("input",()=>{
  state.dirty=true;state.parent=null;state.product=null;state.site="";state.message="";$("smiles-input").removeAttribute("aria-invalid");
  markCustom();renderSites();renderStructures();refresh();
});
$("site-select").addEventListener("change",event=>{state.site=event.target.value;markCustom();rebuildProduct();});
$("parent-structure").addEventListener("click",e=>chooseGraphSite(e));
$("parent-structure").addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" ")chooseGraphSite(e,true);});
document.querySelectorAll("[data-halogen]").forEach(btn=>btn.addEventListener("click",()=>{if(btn.disabled)return;state.element=btn.dataset.halogen;markCustom();rebuildProduct();}));
document.querySelectorAll("[data-system]").forEach(btn=>btn.addEventListener("click",()=>setSystem(btn.dataset.system)));
for(const id of ["ph","wavelength","concentration","oxidant","irradiance","optical-path"]){
  $(id).addEventListener("input",()=>{if(id==="wavelength"&&!$("wavelength").disabled)state.reportedWavelength=$(id).value;markCustom();refresh();});
}
$("spectrum").addEventListener("change",()=>{
  const select=$("spectrum").value,field=$("wavelength");
  if(select==="unknown"){if(!field.disabled)state.reportedWavelength=field.value;field.value="";field.disabled=true;}
  else {field.disabled=false;field.value=select==="user365_group"?"365":state.reportedWavelength||"254";}
  markCustom();refresh();
});
$("reference-rate").addEventListener("input",renderReference);
$("download-result").addEventListener("click",downloadCSV);
$("copy-product").addEventListener("click",async()=>{
  if(!state.product||state.dirty)return;
  try{await navigator.clipboard.writeText(state.product.canonicalSmiles);toast("copied");}catch{toast("copyUnavailable");}
});
if(window.ResizeObserver){new ResizeObserver(()=>{if(state.result)chart(state.result.parentK,state.result.productK);}).observe($("decay-chart"));}
updateLanguage();$("parse-smiles").disabled=true;
loadPublishedPairs().then(index=>{
  state.literature=index;state.literatureState="ready";renderEvidence(state.result,state.conditions);
}).catch(()=>{
  state.literatureState="unavailable";renderEvidence(state.result,state.conditions);
});
try{
  const [chem,predictor]=await Promise.all([loadChemistry(),loadPredictor()]);
  state.chem=chem;state.predictor=predictor;state.loading=false;$("parse-smiles").disabled=false;
  if(state.dirty){state.message="";refresh();}else if(examples[state.example])applyExample(state.example);else parseParent();
}catch{state.loading=false;state.message="engineFail";refresh();}

