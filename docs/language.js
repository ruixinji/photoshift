const strings = {
  zh: {
    evidenceIdle: "文献实测对照",
    evidenceIdleText: "生成预测后，可查看这对结构与输入工况的文献匹配情况。",
    evidenceChecking: "正在核对文献索引",
    evidenceCheckingText: "速率由模型给出，正在检查是否有同工况实测对照。",
    evidenceMatch: "已收录文献实测对照",
    evidenceMatchText: "两端结构、UV 体系和已记录的输入工况与文献对照一致。",
    evidenceMissingOptics: "文献索引缺少可比的{fields}。",
    evidenceObserved: "文献实测倍率 {ratio}×",
    evidenceRefit: "文献曲线拟合倍率 {ratio}×",
    evidenceExploratory: "探索预测 · 缺少同工况实测对照",
    evidenceNoneText: "本站已核对的文献中，尚未匹配到这对结构和输入工况的双端实测时间速率。",
    evidencePartialText: "已收录这对结构在相同主要工况下的测量。{fields}未匹配到可比数值，当前结果属于探索预测。",
    evidenceUnavailable: "探索预测 · 文献索引暂不可用",
    evidenceUnavailableText: "当前仍可查看模型估算，恢复连接后刷新即可重新核对文献。",
    contribute: "贡献实测数据",
    contributeIntro: "欢迎补充文献中的实测值，也欢迎分享你有权公开的原创实验数据。",
    contribute1: "给出母体和取代物的 SMILES、各自的实测速率和原单位。单个化合物的测量也可提交。",
    contribute2: "填写 UV 体系、波长、pH、底物浓度、氧化剂剂量，并附 DOI 和图表位置，或自有实验编号与测定方法。",
    contributeReview: "模板可免登录下载。通过 GitHub 提交需要登录，提交内容会公开。维护者核对后收录，原创测量会保留其来源标记。",
    contributeTemplate: "下载 CSV 模板",
    contributeSubmit: "在 GitHub 提交数据",
    skip:"跳至预测工作台", navBench:"预测工作台", modelInfo:"模型与验证", source:"源代码", sourceComplete:"下载完整源代码", title:"光解速率预测工作台",
    subtitle:"在相同 UV 工况下，比较母体与卤代物的消失速率。", examples:"载入示例", exampleBenzo:"苯甲酸 · 对位氯代", examplePhenol:"苯酚 · 对位溴代", exampleEthyl:"乙苯 · 侧链氟代", custom:"自定义结构与工况",
    design:"分子取代", parentSmiles:"母体 SMILES", applyStructure:"解析结构", parent:"母体", product:"取代后", site:"取代位点", halogen:"引入卤素",
    siteHint:"点击母体结构中的碳原子也可选择位点。", copyProduct:"复制产物 SMILES", conditions:"实验条件", process:"UV 体系", wavelength:"波长", concentration:"底物初始浓度", oxidant:"氧化剂剂量",
    lightDetails:"光源与光程", optional:"选填", irradiance:"辐照度", path:"有效光程", spectrum:"光谱类别", specNarrow:"窄谱 / 已记录", specUnknown:"未记录波长", specLegacy:"原库 365 nm 组",
    results:"预测结果", relative:"速率比 · 取代后 / 母体", loading:"正在载入化学引擎…", absolute:"预测消失速率常数", curves:"预测衰减曲线", modelCurve:"按一级动力学计算",
    time:"时间（min）", inferenceModel:"当前模型", export:"导出预测 CSV", reference:"用母体实测值校准", refLabel:"同工况母体实测 kobs",
    refHint:"用实测母体速率乘以预测倍数，估算取代后的速率。", privacy:"结构与预测均在当前浏览器中处理。", faster:"预计加快", slower:"预计减慢", same:"预测持平",
    fastText:"取代后的预测速率比母体高 {n}%。", slowText:"取代后的预测速率比母体低 {n}%。", sameText:"两种结构的预测速率相同。", wait:"待计算", neutral:"—", empty:"等待结构", editPending:"SMILES 已修改，解析后更新两种结构。", editInput:"解析新的母体结构后显示结果。", chooseSite:"请选择可取代的碳位点。", noSite:"该结构没有可用的碳氢或碳卤取代位点。", invalidConditions:"请修正标出的实验条件。", rangePH:"pH 须在 0 到 14 之间。", rangeWavelength:"请输入 100 到 400 nm 的 UV 波长。", positive:"{name}须为大于零的有限数值。", optionalPositive:"{name}留空，或填入大于零的数值。", ringCH:"芳环", chainCH:"非芳环", ortho:"邻位", meta:"间位", para:"对位", fixed20:"原 20 特征 · CatBoost", structure2d:"二维指纹 · CatBoost", outside:"{list}超出训练范围。", missing:"{list}已按训练中位数补全。", legacyOutside:"此光谱类别与波长组合超出训练覆盖。", clipped:"部分分子描述符超出训练分位区间。", stereo:"结构含未指定的立体构型。", fallback:"两种结构均用二维指纹模型估算。", copied:"已复制产物 SMILES。", copyUnavailable:"复制不可用，可从导出的 CSV 获取产物 SMILES。", anchored:"参照校准后的取代物估计", referenceNumber:"请输入大于零的母体实测速率。", close:"关闭", engineFail:"化学引擎或模型未载入，请刷新重试。", estimateFail:"这组输入无法生成预测。", unknownChart:"有效预测产生后显示曲线。", spectrumMissing:"波长按未记录处理。",
    EMPTY_SMILES:"请输入母体 SMILES。", INVALID_SMILES:"无法解析该 SMILES，请检查括号、成环编号和键。", MULTI_FRAGMENT:"请输入单一连通的有机母体；盐或混合物请先选择母体片段。", UNSUPPORTED_STRUCTURE:"当前版本不支持此元素或结构类型。", STRUCTURE_TOO_LARGE:"结构超过本版本可处理的规模。", UNKNOWN_SITE:"请选择当前结构的可用位点。", INVALID_HALOGEN:"请选择 F、Cl、Br 或 I。", UNCHANGED_SUBSTITUTION:"请选择与原位点不同的卤素。", SUBSTITUTION_FAILED:"无法确认该位点替换后的结构。", ENGINE_LOAD_FAILED:"化学引擎未载入，请刷新重试。"
  }, en: {
    evidenceIdle: "Published measurements",
    evidenceIdleText: "Run a prediction to look for a published comparison under the entered conditions.",
    evidenceChecking: "Checking published comparisons",
    evidenceCheckingText: "The values are model estimates. The literature index is loading.",
    evidenceMatch: "Published comparison indexed",
    evidenceMatchText: "Both structures, the UV process and the recorded input conditions match a published comparison.",
    evidenceMissingOptics: "The index has no comparable value for {fields}.",
    evidenceObserved: "Measured literature ratio {ratio}×",
    evidenceRefit: "Ratio fitted to published curves {ratio}×",
    evidenceExploratory: "Exploratory prediction · no matched measurements",
    evidenceNoneText: "The reviewed index contains no paired time-rate measurements matching these structures and input conditions.",
    evidencePartialText: "The pair and core conditions match a publication. A comparable value for {fields} could not be matched. This estimate is exploratory.",
    evidenceUnavailable: "Exploratory prediction · literature index unavailable",
    evidenceUnavailableText: "Model estimates are available. Reconnect and refresh to check for published measurements.",
    contribute: "Contribute measurements",
    contributeIntro: "Share published measurements or your own experimental data that you can release publicly.",
    contribute1: "Include the parent and analogue SMILES, their measured rates and original units. Measurements of a single compound are welcome too.",
    contribute2: "Record the UV process, wavelength, pH, substrate concentration and oxidant dose. Include a DOI and figure or table, or your experiment ID and measurement method.",
    contributeReview: "The CSV template is available without signing in. Submitting a public GitHub issue requires an account. Maintainers review submissions and identify original measurements separately.",
    contributeTemplate: "Download CSV template",
    contributeSubmit: "Submit on GitHub",
    skip:"Skip to predictor", navBench:"Workbench", modelInfo:"Model & validation", source:"Source", sourceComplete:"Download full source", title:"Photolysis rate workbench",
    subtitle:"Compare the disappearance rates of a parent and its halogenated analogue under matched UV conditions.", examples:"Load example", exampleBenzo:"Benzoic acid · para-Cl", examplePhenol:"Phenol · para-Br", exampleEthyl:"Ethylbenzene · side-chain F", custom:"Custom structure and conditions",
    design:"Molecular substitution", parentSmiles:"Parent SMILES", applyStructure:"Read structure", parent:"Parent", product:"Substituted", site:"Substitution site", halogen:"New halogen",
    siteHint:"You can also select a carbon in the parent diagram.", copyProduct:"Copy product SMILES", conditions:"Experimental conditions", process:"UV process", wavelength:"Wavelength", concentration:"Initial substrate", oxidant:"Oxidant dose",
    lightDetails:"Light source & optical path", optional:"Optional", irradiance:"Irradiance", path:"Optical path", spectrum:"Spectrum", specNarrow:"Narrow / recorded UV", specUnknown:"Wavelength unreported", specLegacy:"Original 365 nm group",
    results:"Prediction", relative:"Rate ratio · substituted / parent", loading:"Loading chemistry engine…", absolute:"Predicted rate constants", curves:"Predicted decay", modelCurve:"First-order kinetics",
    time:"Time (min)", inferenceModel:"Model", export:"Export predictions as CSV", reference:"Calibrate with a measured parent", refLabel:"Measured parent kobs under matched conditions",
    refHint:"Multiply the measured parent rate constant by the predicted ratio to estimate the analogue’s rate constant.", privacy:"Structures and predictions stay in this browser.", faster:"Faster", slower:"Slower", same:"No change",
    fastText:"The predicted rate is {n}% higher for the analogue.", slowText:"The predicted rate is {n}% lower for the analogue.", sameText:"The two predicted rate constants are equal.", wait:"Pending", neutral:"—", empty:"Awaiting structure", editPending:"SMILES changed. Read the structure to update the pair.", editInput:"Read the new parent structure to see a prediction.", chooseSite:"Select a substitutable carbon.", noSite:"This structure has no available C–H or C–halogen substitution site.", invalidConditions:"Check the marked experimental conditions.", rangePH:"Enter a pH between 0 and 14.", rangeWavelength:"Enter a UV wavelength from 100 to 400 nm.", positive:"{name} must be a positive finite number.", optionalPositive:"Leave {name} blank or enter a positive number.", ringCH:"aromatic", chainCH:"non-aromatic", ortho:"ortho", meta:"meta", para:"para", fixed20:"Fixed 20 · CatBoost", structure2d:"2D fingerprint · CatBoost", outside:"{list} outside the training range.", missing:"Training medians used for {list}.", legacyOutside:"This spectrum and wavelength combination is outside the training coverage.", clipped:"Some molecular descriptors are outside the training percentile interval.", stereo:"The structure includes unspecified stereochemistry.", fallback:"The 2D model estimates both rate constants.", copied:"Product SMILES copied.", copyUnavailable:"Use the exported CSV to retrieve the product SMILES.", anchored:"Reference-based estimate for the analogue", referenceNumber:"Enter a positive measured rate constant.", close:"Close", engineFail:"The chemistry engine or model failed to load. Refresh to retry.", estimateFail:"A prediction could not be calculated for these inputs.", unknownChart:"The curves appear after a valid prediction.", spectrumMissing:"Wavelength treated as unreported.",
    EMPTY_SMILES:"Enter a parent SMILES.", INVALID_SMILES:"Invalid SMILES. Check the branches, ring closures and bonds.", MULTI_FRAGMENT:"Enter a single connected organic parent. Select the parent fragment from salts or mixtures.", UNSUPPORTED_STRUCTURE:"This element or structure type is outside the supported set.", STRUCTURE_TOO_LARGE:"This structure exceeds the supported size.", UNKNOWN_SITE:"Select an available site in the current structure.", INVALID_HALOGEN:"Choose F, Cl, Br or I.", UNCHANGED_SUBSTITUTION:"Choose a halogen different from the leaving group.", SUBSTITUTION_FAILED:"The requested edit could not be validated.", ENGINE_LOAD_FAILED:"The chemistry engine failed to load. Refresh to retry."
  }
};
export function translate(language, key, replacements = {}) {
  const value = strings[language]?.[key] ?? strings.en[key] ?? key;
  return value.replace(/\{(\w+)\}/g, (match, name) => replacements[name] ?? match);
}
export const modelAbout = {
  zh: [
    ["文献对照的范围","当前索引收录三篇文献、12 组工况下的 34 个实测时间速率配对。网站先核对两端结构和主要工况，再比对可用的辐照度与光程。未收录或工况未匹配时仍提供探索预测。按光剂量归一的系数另属一种端点。"],
    ["同一工况、同一个模型","母体和取代物分别预测 ln(kobs)，换算为 min⁻¹ 后相除。比值大于 1 表示预计加快，小于 1 表示预计减慢。衰减曲线采用 C/C₀ = exp(−kobs × t)。结果是母体化合物的消失速率，不能用于推断卤离子释放或产物分布。"],
    ["模型如何选择","芳香族非卤母体发生单点 H→X，且两侧都具有唯一、完整的原 20 特征输入时，使用 3.4 的非卤训练 CatBoost。其余有效结构统一使用二维指纹 CatBoost。切换路线时，两侧都会重算，同一母体的预测值也可能改变。"],
    ["验证覆盖","直接 UV、254 nm、pH 7 的四个等摩尔对照来自三篇文献和三个骨架。原 20 模型判对四个变化方向，二维模型判对两个。其中只有一组观测到减慢。二维模型在全部 600 条固定测试上 R² 为 0.639，训练内文献来源三折折外 R² 为 0.119。"],
    ["输入与适用范围","选择代表实验物种的单组分 SMILES。每次编辑一个碳位点上的 H 或既有卤素。pH 作为实验条件输入，工具不自动枚举质子化态。库内有 463 种结构具备唯一完整的 12 项分子描述符。模型未覆盖的光化学体系、近似相等的速率和新的骨架均需实验核验。"]
  ],
  en: [
    ["Published evidence coverage","The index covers 34 measured time-rate comparisons under 12 conditions from three papers. Both structures and core conditions are checked, followed by the available irradiance and optical path. Other predictions are identified as exploratory. Fluence-normalized coefficients are a separate endpoint."],
    ["Paired rate constants","Both structures are scored under identical conditions. The ratio is the analogue’s predicted kobs divided by the parent’s. Ratios above or below one indicate faster or slower predicted disappearance. Curves use C/C₀ = exp(−kobs × t). The endpoint measures compound disappearance. Halide release and product yields require other measurements."],
    ["Model selection","A single-site H→X edit on a nonhalogenated aromatic parent uses the section 3.4 nonhalogen-trained CatBoost when both structures have unique, complete fixed-20 inputs. Other supported pairs use the 2D fingerprint CatBoost. Both structures are always rescored together. Changing the model can change the prediction for the same parent."],
    ["Validation coverage","Four equimolar direct-UV comparisons at 254 nm and pH 7 covered three studies and three parent scaffolds. The fixed-20 model matched all four directions and the 2D model matched two. Only one measured pair showed a decrease. The 2D model had R² = 0.639 on all 600 fixed test records and R² = 0.119 in three-fold out-of-fold validation grouped by source."],
    ["Input scope","Enter one connected organic structure in the protonation state of interest. Each edit replaces one carbon-bound H or halogen. pH is an experimental input and does not automatically change protonation. Complete, unambiguous molecular descriptors are available for 463 structures. New scaffolds and small predicted changes warrant experimental confirmation."]
  ]
};
