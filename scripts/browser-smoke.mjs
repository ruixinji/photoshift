// Run with an installed Playwright and a local preview URL.
// node scripts/browser-smoke.mjs http://127.0.0.1:4173 <output-directory>
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { chromium } from 'playwright';

const [url, outArg] = process.argv.slice(2);
if (!url || !outArg) throw new Error('Usage: node scripts/browser-smoke.mjs <preview-url> <output-directory>');
const out = resolve(outArg);
await mkdir(out, {recursive: true});
const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true});
const ctx = await browser.newContext({locale: 'zh-CN', viewport: {width:1440, height:1000}, acceptDownloads:true});
const page = await ctx.newPage();
page.setDefaultTimeout(6500);
const checks = [];
const issues = [];
const artifacts = new Set();
const externalHosts = new Set();
const requestErrors = [];
const expected = {parent: Math.exp(-3.741391575945493), product: Math.exp(-3.614738693156781), ratio: 1.1350229633881133};
const origin = new URL(url).origin;
page.on('pageerror', error => issues.push(error.message));
page.on('request', req => {
  const address=req.url();
  if (/^https?:/.test(address) && new URL(address).origin!==origin) externalHosts.add(new URL(address).origin);
});
page.on('response', res => {
  if (res.status()>=400) requestErrors.push({url:new URL(res.url()).pathname,status:res.status()});
});

async function check(key,label,fn) {
  try {
    const details=await fn();
    checks.push({key,label,pass:true,details});
    console.log('PASS',key);
  } catch (error) {
    const details=String(error.message).split('\n').slice(0,5).join(' ');
    checks.push({key,label,pass:false,details});
    console.log('FAIL',key,details);
  }
}
function numberText(raw) {
  const digits={'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁻':'-','⁺':'+'};
  const text=(raw??'').trim().replace(/−/g,'-').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]/g,c=>digits[c]);
  const exp=text.match(/([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*[×x·]\s*10\s*\^?\s*([+-]?\d+)/i);
  if (exp) return Number(exp[1])*10**Number(exp[2]);
  const match=text.match(/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i);
  return match?Number(match[0]):NaN;
}
async function visibleNumber(selector) {
  const node=page.locator(selector).first();
  return (await node.count() && await node.isVisible())?numberText(await node.innerText()):NaN;
}
async function waitForResults() {
  await page.waitForFunction(()=>{
    return ['#parent-k','#product-k','#rate-ratio'].every(id=>{
      const el=document.querySelector(id);
      return el?.getClientRects().length && /\d/.test(el.textContent);
    });
  }, undefined, {timeout:12000});
}
async function renderCycle() {
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
}
async function initial() {
  const response=await page.goto(url,{waitUntil:'domcontentloaded'});
  assert.ok(response?.ok(),'The local preview must return HTTP 2xx');
  await waitForResults();
  return response.status();
}
async function values() {
  await waitForResults();
  const [parent,product,ratio,direction,model]=await Promise.all([
    visibleNumber('#parent-k'),visibleNumber('#product-k'),visibleNumber('#rate-ratio'),
    page.locator('#direction').innerText(),page.locator('#result-model').innerText()]);
  assert.ok(parent>0 && product>0 && ratio>0 && Number.isFinite(ratio),'Expected three finite, positive outputs');
  return {parent,product,ratio,direction:direction.trim(),model:model.trim()};
}
function close(a,b,rtol,why) {
  assert.ok(Number.isFinite(a) && Math.abs(a-b)<=Math.abs(b)*rtol,why+' ('+a+' vs '+b+')');
}
function normalize(value) {
  return value.toUpperCase().replace(/[₂₀-₉]/g,c=>'₀₁₂₃₄₅₆₇₈₉'.indexOf(c)).replace(/[^A-Z0-9]/g,'');
}
async function chooseSystem(name) {
  const options=await page.locator('[data-system]').evaluateAll(nodes=>nodes.map(n=>[n.dataset.system,n.textContent.trim()]));
  const norm=normalize(name);
  const item=options.find(([v,l])=>normalize(v)===norm || normalize(l)===norm || (norm!=='UV'&&normalize(v)===norm.replace(/^UV/,'')));
  assert.ok(item,'Missing system selector for '+name);
  await page.locator('[data-system="'+item[0]+'"]').first().click();
  await renderCycle();
}
async function setSmiles(value) {
  await page.locator('#smiles-input').fill(value);
  await page.locator('#parse-smiles').click();
  await renderCycle();
}
async function ensureCleared() {
  await page.waitForFunction(()=>{
    const r=document.querySelector('#rate-ratio');
    return !r || !r.getClientRects().length || !/\d/.test(r.textContent);
  },undefined,{timeout:4500});
  const download=page.locator('#download-result');
  assert.ok(!(await download.isVisible()) || (await download.isDisabled()) || (await download.getAttribute('aria-disabled'))==='true','Export remains enabled for invalid input');
}
function parseCSV(line) {
  const cells=[];let value='',quoted=false;
  for(let i=0;i<line.length;i++){
    const c=line[i];
    if(c==='"') {if(quoted&&line[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}
    else if(c===','&&!quoted){cells.push(value);value='';} else value+=c;
  }
  cells.push(value);return cells;
}
async function exportResult(file) {
  const dlEvent=page.waitForEvent('download');
  await page.locator('#download-result').click();
  const dl=await dlEvent;
  assert.match(dl.suggestedFilename(),/\.csv$/i);
  const saved=join(out,file);
  await dl.saveAs(saved);
  artifacts.add(file);
  const data=(await readFile(saved,'utf8')).replace(/^\uFEFF/,'');
  const lines=data.trim().split(/\r?\n/).map(parseCSV);
  assert.ok(lines.length>=2 && lines[0].length>=2,'Export must contain a CSV header and data');
  return {lines,flat:lines.flat(),data};
}

try {
  await check('fixed20_default','默认苯甲酸对位氯代与 3.4 原预测逐值对照',async()=>{
    const status=await initial();
    const v=await values();
    close(v.parent,expected.parent,.025,'Parent prediction');
    close(v.product,expected.product,.025,'Product prediction');
    close(v.ratio,expected.ratio,.008,'Substitution ratio');
    assert.match(v.model,/20/);
    assert.match(v.direction,/快|增加|faster|higher|increase|accelerat/i);
    await page.screenshot({path:join(out,'网站桌面预览.png'),fullPage:true});
    artifacts.add('网站桌面预览.png');
    return {status,...v,expected};
  });
  await check('csv','CSV 导出保留模型、结构、工况和精确结果',async()=>{
    await initial();
    const {lines,flat}=await exportResult('网站默认示例导出.csv');
    const numeric=flat.filter(s=>s.trim()!=='' && Number.isFinite(Number(s))).map(Number);
    for(const [label,gold] of Object.entries(expected)) {
      assert.ok(numeric.some(v=>Math.abs(v-gold)<1e-6),'Missing full-precision '+label+' in CSV');
    }
    assert.ok(flat.some(s=>s.includes('Cl')&&s.includes('(')),'Missing product SMILES in CSV');
    assert.ok(flat.some(s=>/^(UV|Direct UV)$/i.test(s)),'Missing process in CSV');
    return {rows:lines.length,fields:lines[0],roundTrip:'kH, kX, kX/kH'};
  });
  await check('halogens','F、Cl、Br、I 均可对选中位点产生可导出的预测',async()=>{
    await initial();
    const all={};
    for (const h of ['F','Cl','Br','I']) {
      await page.locator('[data-halogen="'+h+'"]').first().click(); await renderCycle();
      all[h]=await values();
    }
    assert.ok(new Set(Object.values(all).map(v=>v.product)).size>1,'Four halogens gave identical displayed predictions');
    // Independent native structure2d.cbm output for para-bromobenzoic acid under these conditions.
    close(all.Br.ratio,0.9670173892669818,.009,'Bromination ratio and sign');
    assert.match(all.Br.direction,/慢|降低|下降|slow|lower|decreas|decelerat/i);
    return all;
  });
  await check('atom_click','在结构图中点选一个真实位点，与位点菜单联动',async()=>{
    await initial();
    const select=page.locator('#site-select');
    const before=await select.inputValue();
    const hits=page.locator('svg [data-site-key]');
    const count=await hits.count();
    assert.ok(count>=2,'Clickable atom sites missing from molecular drawing');
    for(let i=0;i<count;i++){
      const el=hits.nth(i);const key=await el.getAttribute('data-site-key');
      if(key && key!==before && await el.isVisible()){
        await el.click();await renderCycle();
        const after=await select.inputValue();assert.equal(after,key);
        const reset=page.locator('svg [data-site-key="'+before+'"]').first();
        await reset.focus();await reset.press('Enter');await renderCycle();assert.equal(await select.inputValue(),before);
        return {before,after,keyboardRestored:before,activeSvgSites:count,prediction:await values()};
      }
    }
    throw new Error('No alternative selectable carbon site');
  });
  await check('system_and_dose','三种 UV 体系和非零氧化剂剂量参与预测',async()=>{
    await initial();
    const data={UV:await values()};
    const native={ 'UV/H2O2':[0.056191740843949255,0.06257734488820085,1.1136395482386838],
      'UV/PDS':[0.06102813301805828,0.06811643855334039,1.1161481629002918] };
    for (const name of ['UV/H2O2','UV/PDS']) {
      await chooseSystem(name);
      const field=page.locator('#oxidant');
      assert.ok(await field.isVisible() && await field.isEnabled(),'AOP dose is not editable');
      await field.fill('0.5');await field.blur();await renderCycle();data[name]=await values();
      for(const [i,key] of ['parent','product','ratio'].entries()) close(data[name][key],native[name][i],.015,'Incorrect '+name+' '+key);
    }
    await chooseSystem('UV');
    close((await values()).ratio,expected.ratio,.008,'Direct-UV result did not restore');
    return data;
  });
  await check('invalid_aop','氧化体系的零剂量阻止预测及导出',async()=>{
    await initial();await chooseSystem('UV/H2O2');await page.locator('#oxidant').fill('0');
    await page.locator('#oxidant').blur();await renderCycle();await ensureCleared();
    return 'Zero UV/H2O2 dose blocked';
  });
  await check('bounds','pH、底物浓度及波长的无效编辑会清空旧结果',async()=>{
    for(const [id,input] of [['#ph','15'],['#concentration','-1'],['#wavelength','0']]){
      await initial();await page.locator(id).fill(input);await page.locator(id).blur();await renderCycle();await ensureCleared();
    }
    return ['pH 15','-1 µM','0 nm'];
  });
  await check('bad_smiles','无效 SMILES、多片段盐和无可取代位点的结构阻止预测',async()=>{
    for(const v of ['not-a-smiles','CCO.O','O=C=O']){
      await initial();await setSmiles(v);await ensureCleared();
    }
    return ['not-a-smiles','CCO.O','O=C=O'];
  });
  await check('novel_2d','库外非卤 SMILES 自动切换至分子指纹模型',async()=>{
    await initial();
    const smi='CCOC(=O)c1ccc(CO)cc1';
    await setSmiles(smi);
    const v=await values();assert.match(v.model,/2[\s-]*d|指纹|Morgan|fingerprint/i);
    return {smiles:smi,...v};
  });
  await check('unapplied_smiles','正在编辑的新 SMILES 不会导出先前结构的结果',async()=>{
    await initial();await page.locator('#smiles-input').fill('CCOCC');
    await renderCycle();await ensureCleared();
    await page.locator('#parse-smiles').click();await renderCycle();return await values();
  });
  await check('swap_existing','带卤母体可以同位点从 Cl 换为 Br',async()=>{
    await initial();await setSmiles('Oc1ccc(Cl)cc1');
    const select=page.locator('#site-select');
    const key=await select.locator('option').evaluateAll(opts=>opts.map(x=>x.value).find(v=>v.includes(':X')));
    assert.ok(key,'No existing carbon–halogen bond available for substitution');
    await select.selectOption(key);await page.locator('[data-halogen="Br"]').click();await renderCycle();
    const output=await values();assert.match(output.model,/2[\s-]*d|指纹|Morgan|fingerprint/i);
    const formula=await page.locator('#product-formula').innerText();assert.match(formula,/Br/);assert.doesNotMatch(formula,/Cl/);
    return {site:key,productFormula:formula,...output};
  });
  await check('presets','三种示例各自加载对应体系、位点和卤素',async()=>{
    await initial();const data={};
    for(const preset of ['phenol','ethyl','benzoate']){
      await page.locator('#example-select').selectOption(preset);await renderCycle();
      data[preset]={smiles:await page.locator('#smiles-input').inputValue(),
        site:await page.locator('#site-select').inputValue(),element:await page.locator('[data-halogen][aria-pressed="true"]').innerText(),
        system:await page.locator('[data-system][aria-pressed="true"]').getAttribute('data-system'),...await values()};
    }
    assert.equal(data.phenol.element,'Br');assert.equal(data.ethyl.element,'F');assert.equal(data.benzoate.element,'Cl');
    close(data.benzoate.ratio,expected.ratio,.008,'Returning to initial example');
    return data;
  });
  await check('reference_anchor','同条件的母体实测速率校准不会覆盖模型直接预测',async()=>{
    await initial();const direct=await values();await page.locator('#reference-card summary').click();
    await page.locator('#reference-rate').fill('0.01');await page.locator('#reference-rate').blur();await renderCycle();
    const line=await page.locator('#reference-output').innerText();
    const candidates=[...line.matchAll(/[+.\-\d]+(?:[eE][+\-]?\d+)?/g)].map(m=>Number(m[0]));
    assert.ok(candidates.some(v=>Math.abs(v-0.01*expected.ratio)<.00025),'Missing reference x ratio in '+line);
    const again=await values();assert.equal(again.parent,direct.parent);assert.equal(again.product,direct.product);
    return {measuredParent:.01,expectedAnchoredProduct:.01*expected.ratio,visible:line};
  });
  await check('light_fields','可编辑辐照度、光程和光谱，并校验负光程',async()=>{
    await initial();await page.locator('#light-details summary').click();
    await page.locator('#irradiance').fill('0.8');await page.locator('#optical-path').fill('2.5');
    await page.locator('#spectrum').selectOption('unknown');await renderCycle();const predicted=await values();
    await page.locator('#optical-path').fill('-1');await page.locator('#optical-path').blur();await renderCycle();await ensureCleared();
    return {irradiance:.8,opticalPath:2.5,spectrum:'unknown',predicted};
  });
  await check('documentation','模型与验证面板可打开并通过键盘关闭',async()=>{
    await initial();await page.locator('#open-model').click();const modal=page.locator('#model-dialog');
    assert.ok(await modal.isVisible());const text=(await modal.innerText()).trim();
    assert.match(text,/CatBoost|20/);assert.match(text,/2D|指纹|Morgan/i);
    await page.keyboard.press('Escape');assert.ok(!(await modal.isVisible()));
    return 'Model and validation documentation opened and closed';
  });
  await check('evidence_default','默认配对同时列出预测倍率、文献曲线倍率和原始出处',async()=>{
    await initial();
    await page.waitForSelector('#evidence-panel[data-state="reported_match"]');
    assert.match(await page.locator('#evidence-measurement').innerText(),/3\.94/);
    assert.match(await page.locator('#evidence-text').innerText(),/辐照度.*光程/);
    assert.equal(await page.locator('#evidence-source').getAttribute('href'),'https://doi.org/10.1021/acsomega.1c06001');
    const {lines}=await exportResult('文献配对预测.csv');const row=Object.fromEntries(lines[0].map((k,i)=>[k,lines[1][i]]));
    assert.equal(row.literature_evidence_status,'reported_match');assert.equal(row.literature_method,'refit');
    close(Number(row.matched_measured_ratio),3.93518588,1e-8,'Observed ratio');
    close(Number(row.product_parent_ratio),expected.ratio,1e-10,'Unchanged model ratio');
    return {predicted:Number(row.product_parent_ratio),measured:Number(row.matched_measured_ratio),doi:row.literature_doi};
  });
  await check('evidence_exploration','改动工况或卤素后保留预测和导出，撤掉旧的实测倍率',async()=>{
    await initial();
    for(const [id,changed,original] of [['ph','8','7'],['wavelength','260','254'],['concentration','3','2']]){
      await page.locator('#'+id).fill(changed);await values();
      await page.waitForSelector('#evidence-panel[data-state="no_indexed_match"]');
      assert.ok(!(await page.locator('#evidence-source').isVisible()));await page.locator('#'+id).fill(original);
      await page.waitForSelector('#evidence-panel[data-state="reported_match"]');
    }
    await page.locator('[data-halogen="Br"]').click();const prediction=await values();
    await page.waitForSelector('#evidence-panel[data-state="no_indexed_match"]');
    assert.ok(!(await page.locator('#evidence-measurement').isVisible()));
    await page.locator('#reference-card summary').click();await page.locator('#reference-rate').fill('0.25');
    assert.equal(await page.locator('#evidence-panel').getAttribute('data-state'),'no_indexed_match');
    const {lines}=await exportResult('探索预测.csv');const col=k=>lines[1][lines[0].indexOf(k)];
    assert.equal(col('literature_evidence_status'),'no_indexed_match');assert.equal(col('matched_measured_ratio'),'');
    assert.ok(Number(col('product_predicted_kobs_min_1'))>0);
    await page.locator('#smiles-input').fill('broken input');await ensureCleared();
    assert.equal(await page.locator('#evidence-panel').getAttribute('data-state'),'idle');
    return prediction;
  });
  await check('evidence_optics','填入文献缺失的光照条件后标记为探索预测',async()=>{
    await initial();await page.locator('#light-details summary').click();await page.locator('#irradiance').fill('0.8');await values();
    await page.waitForSelector('#evidence-panel[data-state="optics_unmatched"]');
    assert.match(await page.locator('#evidence-text').innerText(),/辐照度/);
    assert.ok(!(await page.locator('#evidence-measurement').isVisible()));
    await page.locator('#language-toggle').click();assert.match(await page.locator('#evidence-title').innerText(),/Exploratory/);
    await page.locator('#language-toggle').click();await page.locator('#irradiance').fill('');
    await page.waitForSelector('#evidence-panel[data-state="reported_match"]');return 'Optics, language and reset';
  });
  await check('evidence_index','核验三个来源的全部时间速率配对和反向倍率',async()=>{
    await initial();
    return await page.evaluate(async()=>{
      const {loadPublishedPairs,matchEvidence}=await import('./engine/evidence.js');const {loadChemistry}=await import('./engine/chem.js');
      const [idx,chem]=await Promise.all([loadPublishedPairs(),loadChemistry()]);let count=0;
      for(const group of idx.groups)for(const [left,right,measured] of group.pairs){
        const a=chem.analyze(left).canonicalSmiles,b=chem.analyze(right).canonicalSmiles;
        const f=matchEvidence(idx,a,b,group.conditions),r=matchEvidence(idx,b,a,group.conditions);
        if(f.status!=='reported_match'||r.status!=='reported_match'||Math.abs(f.observedRatio-measured)>1e-9||Math.abs(f.observedRatio*r.observedRatio-1)>1e-8)throw Error('Index mismatch '+group.source);
        count++;
      }
      if(count!==34||idx.groups.length!==12||Object.keys(idx.sources).length!==3)throw Error('Unexpected evidence coverage');
      const full=idx.groups.find(g=>g.conditions.pathCm!=null);const [a,b]=full.pairs[0];
      if(matchEvidence(idx,a,b,{...full.conditions,pathCm:null}).status!=='optics_unmatched')throw Error('Unreported optical input matched as exact');
      return {comparisons:count,conditions:idx.groups.length,sources:Object.keys(idx.sources).length};
    });
  });
  await check('measurement_contribution','公开贡献表、免登录模板、中英文和键盘关闭均可用',async()=>{
    await initial();await page.locator('#open-contribute').click();
    const modal=page.locator('#contribute-dialog');assert.ok(await modal.isVisible());assert.match(await modal.innerText(),/会公开/);
    const link=await modal.locator('#contribute-issue').getAttribute('href');
    assert.equal(link,'https://github.com/ruixinji/photoshift/issues/new?template=measurement.yml');
    const dl=page.waitForEvent('download');await modal.locator('#contribute-template').click();const f=await dl;
    assert.equal(f.suggestedFilename(),'measurement-template.csv');const saved=join(out,'measurement-template.csv');await f.saveAs(saved);
    const cols=(await readFile(saved,'utf8')).trim().split(',');
    for(const k of ['source_type','parent_measured_rate','analogue_measured_rate','parent_rate_unit','endpoint_type','oxidant_mM','irradiance_mW_cm2','optical_path_cm'])assert.ok(cols.includes(k));
    await page.keyboard.press('Escape');assert.ok(!await modal.isVisible());
    await page.locator('#language-toggle').click();await page.locator('#open-contribute').click();assert.match(await modal.innerText(),/public GitHub issue/);
    await modal.locator('#close-contribute').click();await page.locator('#language-toggle').click();return {templateFields:cols.length,link};
  });
  await check('evidence_unavailable','文献索引不可读时仍保留预测并单独提示',async()=>{
    const route='**/engine/published-pairs.json';
    await page.route(route,r=>r.fulfill({status:200,contentType:'application/json',body:'{}'}));
    try{await initial();await page.waitForSelector('#evidence-panel[data-state="unavailable"]');return await values();}
    finally{await page.unroute(route);}
  });
  await check('source_download','下载链接提供可自托管的源代码、模型、运行时与许可证',async()=>{
    await initial();const href=await page.locator('#source-download').getAttribute('href');
    const response=await ctx.request.get(new URL(href,url).href);
    assert.ok(response.ok(),'Download returned HTTP '+response.status());
    const payload=await response.body();assert.equal(payload.readUInt32LE(0),0x04034b50,'Expected a ZIP archive');
    const eocd=payload.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));assert.ok(eocd>=0,'Missing ZIP end record');
    let cursor=payload.readUInt32LE(eocd+16);const names=[];
    while(cursor+46<payload.length && payload.readUInt32LE(cursor)===0x02014b50) {
      const n=payload.readUInt16LE(cursor+28), extra=payload.readUInt16LE(cursor+30), comment=payload.readUInt16LE(cursor+32);
      names.push(payload.toString('utf8',cursor+46,cursor+46+n));cursor+=46+n+extra+comment;
    }
    for(const required of ['index.html','app.js','chem.js','model.js','evidence.js','published-pairs.json','measurement-template.csv','measurement.yml','fixed20.json','structure2d.json','RDKit_minimal.wasm']) {
      assert.ok(names.some(n=>n.split('/').at(-1)===required),'Source archive is missing '+required);
    }
    assert.ok(names.some(n=>/(^|\/)LICENSE(\.(txt|md))?$/i.test(n)),'Missing source code license');
    assert.ok(names.some(n=>/(^|\/)README(\.[^/]*)?$/i.test(n)),'Missing README');
    assert.ok(!names.some(n=>/(^|\/)(?:\.git|\.ssh)(?:\/|$)|\.(?:pdf|joblib)$/i.test(n)),'Unexpected private artifact in the source archive');
    return {bytes:payload.length,files:names.length};
  });
  await check('bilingual','中英文切换保持当前结构及预测值',async()=>{
    await initial();
    const before=await values();const lang=await page.locator('html').getAttribute('lang');
    await page.locator('#language-toggle').click();await renderCycle();
    const nextLang=await page.locator('html').getAttribute('lang');
    assert.notEqual(nextLang,lang);
    const after=await values();close(after.ratio,before.ratio,1e-7,'Ratios changed while switching locale');
    await page.locator('#language-toggle').click();
    return {before:lang,after:nextLang};
  });
  await check('mobile','窄屏布局无横向页面溢出且可实际操作',async()=>{
    await page.setViewportSize({width:375,height:812});await initial();
    const dims=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,width:document.documentElement.scrollWidth}));
    assert.ok(dims.width<=dims.viewport+1,JSON.stringify(dims));
    await page.locator('[data-halogen="Br"]').first().click();await renderCycle();await values();
    await page.locator('#example-select').selectOption('benzoate');await renderCycle();await waitForResults();
    await page.screenshot({path:join(out,'网站移动端预览.png'),fullPage:true});
    artifacts.add('网站移动端预览.png');
    return dims;
  });
  await check('browser_diagnostics','浏览器没有未捕获异常、失败的静态资源或外部运行依赖',async()=>{
    const unresolved=requestErrors.filter(e=>e.url!=='/favicon.ico');
    assert.deepEqual(issues,[]);assert.deepEqual(unresolved,[]);assert.deepEqual([...externalHosts],[]);
    return {uncaught:issues,networkErrors:unresolved,externalHosts:[...externalHosts]};
  });
} finally {
  const result={url,browser:browser.version(),checks,issues,externalHosts:[...externalHosts],requestErrors};
  await writeFile(join(out,'浏览器验收.json'),JSON.stringify(result,null,2),'utf8');
  const format=v=>typeof v==='string'?v:JSON.stringify(v);
  const links=['[逐项结果与运行环境](浏览器验收.json)', ...[...artifacts].map(name=>'['+name+']('+name+')')];
  const lines=['# 网站交互验收','','使用本机 Chrome 与 Playwright 打开真实预览。数值对照来自 3.4 已冻结的非卤芳香族 CatBoost 在相同工况下的直接预测。默认示例为苯甲酸对位氯代，254 nm，pH 7，2 µM，直接 UV，光程和辐照度为空。','',
    '共检查 '+checks.length+' 项，通过 '+checks.filter(c=>c.pass).length+' 项。','','| 检查 | 结果 |','| --- | --- |',
    ...checks.map(c=>'| '+c.label+' | '+(c.pass?'通过':'失败，'+format(c.details).replaceAll('|','/'))+' |'),'',
    links.join(' · '),''];
  await writeFile(join(out,'浏览器验收.md'),lines.join('\n'),'utf8');
  await browser.close();
  if(checks.some(c=>!c.pass)) process.exitCode=1;
}

