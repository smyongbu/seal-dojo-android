import { PracticeRound } from "./engine.js";

const signs = {
  rat:["子","鼠"], ox:["丑","牛"], tiger:["寅","虎"], hare:["卯","兔"],
  dragon:["辰","龙"], snake:["巳","蛇"], horse:["午","马"], ram:["未","羊"],
  monkey:["申","猴"], bird:["酉","鸡"], dog:["戌","狗"], boar:["亥","猪"]
};
const combos = [
  {name:"双印衔接", signs:["snake","horse"]},
  {name:"三印连结", signs:["rat","tiger","ram"]},
  {name:"六印连结", signs:["snake","ram","monkey","boar","horse","tiger"]},
  {name:"十二印通练", signs:Object.keys(signs)}
];
const $ = id => document.getElementById(id);
const nativeModels = window.SealAndroid;
const phoneRoot = document.getElementById("phoneApp");
const androidUI = Boolean(nativeModels || phoneRoot) || new URLSearchParams(location.search).has("android-ui");
if (androidUI) {
  (phoneRoot || document.documentElement).classList.add("android-ui");
  document.querySelector(".workbench").before(document.querySelector(".tabs"), $("sequenceControl"));
  document.querySelector(".local").replaceWith(document.querySelector(".model-control"));
}
const video = $("preview");
const stage = $("stage");
const overlay = $("overlay");
const pen = overlay.getContext("2d");
const capture = document.createElement("canvas");
const capturePen = capture.getContext("2d");
let singleTarget = "tiger";
let mode = "single";
let selection = "yolov8";
try { if (localStorage.getItem("seal-model") === "yolox") selection = "yolox"; } catch {}
$("model").value = selection;
const round = new PracticeRound([singleTarget]);
let stream = null;
let cameraTicket = 0;
let revision = 0;
let pending = null;
let messageUntil = 0;
let sourcePending = false;

const sealImage = sign => "seal-illustrations/" + sign + ".png";
const title = sign => signs[sign][0] + "印";
const customStorageKey = "seal-custom-combos";
const builtinCount = combos.length;
try {
  const saved = JSON.parse(localStorage.getItem(customStorageKey));
  if (Array.isArray(saved)) {
    combos.push(...saved.filter(combo => typeof combo?.name === "string" &&
      combo.name.trim() && Array.isArray(combo.signs) && combo.signs.length >= 2 &&
      combo.signs.every(sign => Object.hasOwn(signs, sign))));
  }
} catch {}

let selectedCombo = 0;
const presetDialog = $("presetDialog");
const openPresets = $("openPresets");
const presetOptions = $("presetOptions");
openPresets.textContent = combos[selectedCombo].name;
openPresets.onclick = () => phoneRoot ? window.PhoneDialogs.open(presetDialog, phoneRoot) : presetDialog.showModal();

function chooseCombo(index) {
  if (index !== selectedCombo) {
    presetOptions.children[selectedCombo].setAttribute("aria-pressed", "false");
    selectedCombo = index;
    presetOptions.children[index].setAttribute("aria-pressed", "true");
    openPresets.textContent = combos[index].name;
    setMode("sequence");
  }
  presetDialog.close();
}

function addComboOption(combo, index) {
  const option = document.createElement("button");
  option.type = "button";
  const name = document.createElement("strong");
  name.textContent = combo.name;
  const order = document.createElement("span");
  order.textContent = combo.signs.map(sign => signs[sign][0]).join(" → ");
  option.append(name, order);
  option.setAttribute("aria-pressed", String(index === selectedCombo));
  option.onclick = () => chooseCombo(index);
  presetOptions.append(option);
}
combos.forEach(addComboOption);

const customForm = $("customCombo");
const draft = [];

function showComboEditor(editing) {
  presetOptions.hidden = $("newCombo").hidden = editing;
  customForm.hidden = !editing;
}

function updateComboOrder() {
  $("comboOrder").textContent = draft.length
    ? draft.map(sign => signs[sign][0]).join(" → ")
    : "按顺序点击手印，至少选两个";
  $("undoSign").disabled = !draft.length;
  $("saveCombo").disabled = draft.length < 2;
}

$("newCombo").onclick = () => {
  draft.length = 0;
  customForm.reset();
  $("comboName").setCustomValidity("");
  updateComboOrder();
  showComboEditor(true);
  $("comboName").focus();
};
$("cancelCombo").onclick = () => {
  showComboEditor(false);
  $("newCombo").focus();
};
presetDialog.addEventListener("close", () => showComboEditor(false));
$("undoSign").onclick = () => {
  draft.pop();
  updateComboOrder();
};
for (const [sign, [character, animal]] of Object.entries(signs)) {
  const button = document.createElement("button");
  button.type = "button";
  const picture = document.createElement("img");
  picture.src = sealImage(sign);
  picture.alt = "";
  const label = document.createElement("span");
  label.textContent = character + " · " + animal;
  button.append(picture, label);
  button.onclick = () => {
    draft.push(sign);
    updateComboOrder();
  };
  $("comboSigns").append(button);
}

$("comboName").oninput = () => $("comboName").setCustomValidity("");
customForm.onsubmit = event => {
  event.preventDefault();
  const name = $("comboName").value.trim();
  if (!name) {
    $("comboName").setCustomValidity("请输入组合名称");
    $("comboName").reportValidity();
    return;
  }
  if (draft.length < 2) return;
  const combo = { name, signs: [...draft] };
  try {
    localStorage.setItem(customStorageKey, JSON.stringify([...combos.slice(builtinCount), combo]));
  } catch {
    $("comboOrder").textContent = "浏览器无法保存组合，请检查站点存储设置。";
    return;
  }
  const index = combos.push(combo) - 1;
  addComboOption(combo, index);
  chooseCombo(index);
};
for (const [sign,[character, animal]] of Object.entries(signs)) {
  const button = document.createElement("button");
  button.className = "seal";
  button.dataset.sign = sign;
  button.setAttribute("aria-label","练习" + title(sign));
  button.innerHTML = '<img alt="" src="' + sealImage(sign) + '"><span><b>' + character + '</b><small>' + animal + '</small></span>';
  button.addEventListener("click", () => { singleTarget = sign; setMode("single"); });
  $("seals").append(button);
}

function drawTarget() {
  const sign = round.expected ?? round.targets.at(-1);
  $("targetName").textContent = title(sign);
  $("animal").textContent = signs[sign][1];
  $("targetPhoto").src = sealImage(sign);
  $("targetPhoto").alt = title(sign) + "参考手势";
  $("steps").replaceChildren();
  const preview = $("comboPreview");
  preview.replaceChildren();
  for (const [index, step] of round.targets.entries()) {
    const tag = document.createElement("span");
    tag.textContent = signs[step][0];
    tag.className = index < round.index ? "done" : index === round.index ? "next" : "";
    if (index === round.index) tag.setAttribute("aria-current","step");
    $("steps").append(tag);
    if (mode === "sequence" || mode === "random") {
      const card = document.createElement("li");
      card.className = "seal " + tag.className;
      if (index === round.index) card.setAttribute("aria-current", "step");
      const picture = document.createElement("img");
      picture.src = sealImage(step);
      picture.alt = "";
      const label = document.createElement("span");
      label.textContent = title(step);
      card.append(picture, label);
      preview.append(card);
    }
  }
  for (const button of $("seals").children) button.setAttribute("aria-pressed", String(button.dataset.sign === sign));
  $("restart").textContent = round.complete ? "再练一次" : "重新练习";
  $("holdFill").style.width = round.complete ? "100%" : "0%";
}

function feedback(text, hold = 0) {
  if ($("feedback").textContent !== text) $("feedback").textContent = text;
  messageUntil = performance.now() + hold;
}
function clearFrame() {
  pen.clearRect(0, 0, overlay.width, overlay.height);
  for (const id of ["confidence","latency","detected"]) $(id).textContent = "—";
  $("holdFill").style.width = round.complete ? "100%" : "0%";
}
function interruptPending() {
  revision++;
  pending?.abort();
  round.clearDetection();
  clearFrame();
}
function setMode(next) {
  mode = next;
  interruptPending();
  const ordered = mode === "sequence";
  const random = mode === "random";
  const free = mode === "free";
  const targets = ordered ? combos[selectedCombo].signs : random ? Object.keys(signs) : [singleTarget];
  if (random) {
    for (let i = targets.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [targets[i], targets[j]] = [targets[j], targets[i]];
    }
  }
  round.start(targets);
  $("single").setAttribute("aria-pressed", String(mode === "single"));
  $("sequence").setAttribute("aria-pressed", String(mode === "sequence"));
  const isSequence = ordered || random;
  $("practiceKind").value = mode;
  for (const selector of [".target-title", ".guide", ".hold", "#restart"]) {
    document.querySelector(selector).hidden = free;
  }
  $("sequenceControl").hidden = !ordered;
  $("steps").hidden = !isSequence;
  $("seals").hidden = isSequence;
  $("comboPreview").hidden = !isSequence;
  $("libraryTitle").textContent = isSequence ? "练习组合" : "十二基本印";
  $("bankHint").textContent = random ? "随机顺序" : ordered ? combos[selectedCombo].name : "选择手印开始单项练习";
  drawTarget();
  feedback(free ? "自由结印，识别结果显示在画面下方" : stream ? "请结" + title(round.expected) : "等待开启画面");
}
$("practiceKind").hidden = !androidUI;
$("practiceKind").onchange = event => setMode(event.target.value);
$("single").onclick = () => setMode("single");
$("sequence").onclick = () => setMode("sequence");
$("restart").onclick = () => setMode(mode);
$("model").onchange = () => {
  selection = $("model").value;
  try { localStorage.setItem("seal-model", selection); } catch {}
  interruptPending();
  if (nativeModels) {
    updateModelStatus();
    if (stream && !nativeModels.hasModel(selection)) stopCapture();
  }
  if (stream && (!androidUI || nativeModels)) {
    $("liveStatus").textContent = "正在切换模型";
    if (mode !== "free" && !round.complete) feedback("模型已切换，请结" + title(round.expected));
  }
};

function updateModelStatus(message) {
  $("modelStatus").textContent = message || (nativeModels.hasModel(selection) ? "可离线识别" : "当前模型待导入");
  $("importModel").textContent = nativeModels.hasModel(selection) ? "更换模型" : "导入模型";
}
if (nativeModels) {
  $("modelImport").hidden = false;
  $("importModel").onclick = () => {
    stopCapture();
    nativeModels.importModel(selection);
  };
  window.sealImportStatus = updateModelStatus;
  window.addEventListener("seal-pause", () => stopCapture());
  updateModelStatus();
}

function idle(error = "") {
  const shared = $("source").value === "screen";
  $("captureTitle").textContent = error ? "画面未连接" : shared ? "选择投屏窗口" : "摄像头待开启";
  $("captureHelp").textContent = error || (shared ? "在共享列表选择手机投屏窗口" : "让双手完整出现在画面中");
  $("start").textContent = error ? "重新连接" : shared ? "选择窗口" : "开启摄像头";
  $("start").disabled = false;
}

function stopCapture(message = "") {
  cameraTicket++;
  sourcePending = false;
  interruptPending();
  const oldStream = stream;
  stream = null;
  if (oldStream) for (const track of oldStream.getTracks()) track.stop();
  video.srcObject = null;
  stage.classList.remove("live","mirrored");
  $("liveTools").hidden = true;
  if (!round.complete) feedback("等待开启画面");
  idle(message);
}

const phonePractice = androidUI || /Android/i.test(navigator.userAgent) || new URLSearchParams(location.search).has("mobile");
if (phonePractice) {
  $("source").replaceChildren(new Option("前置摄像头", "user"), new Option("后置摄像头", "environment"));
  if (!androidUI) document.querySelector(".local").lastChild.textContent = "电脑端识别";
}
async function refreshDevices() {
  if (phonePractice) return;
  try {
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput" && d.deviceId);
    const previous = $("source").value;
    for (const option of [...$("source").options]) if (option.value.startsWith("device:")) option.remove();
    if (devices.length > 1) {
      devices.forEach((device, i) => $("source").add(new Option(device.label || "摄像头 " + (i+1), "device:" + device.deviceId)));
    }
    if ([...$("source").options].some(option => option.value === previous)) $("source").value = previous;
  } catch {}
}

async function startCapture() {
  if (sourcePending || stream) return;
  if (nativeModels && !nativeModels.hasModel(selection)) {
    idle("请先导入当前选择的 ONNX 模型。");
    return;
  }
  const ticket = ++cameraTicket;
  sourcePending = true;
  const source = $("source").value;
  $("start").disabled = true;
  $("start").textContent = "正在连接…";
  let acquired;
  try {
    const media = navigator.mediaDevices;
    if (!media || (source === "screen" && !media.getDisplayMedia)) throw new Error("当前浏览器不支持此画面来源，请使用桌面版 Edge 或 Chrome。");
    acquired = source === "screen"
      ? await media.getDisplayMedia({video:{displaySurface:"window", frameRate:{ideal:20}},audio:false})
      : await media.getUserMedia({audio:false,video:{width:{ideal:960},height:{ideal:720}, ...(source.startsWith("device:") ? {deviceId:{exact:source.slice(7)}} : phonePractice ? {facingMode:{ideal:source}} : {})}});
    if (ticket !== cameraTicket) { acquired.getTracks().forEach(track => track.stop()); return; }
    stream = acquired;
    video.srcObject = stream;
    await video.play();
    if (ticket !== cameraTicket) return;
    const track = stream.getVideoTracks()[0];
    track.addEventListener("ended", () => { if (ticket === cameraTicket) stopCapture("画面已断开，可以重新连接。"); });
    stage.classList.add("live");
    stage.classList.toggle("mirrored", source !== "screen" && (track.getSettings().facingMode || source) !== "environment");
    $("liveTools").hidden = false;
    $("liveStatus").textContent = "正在加载模型";
    if (mode !== "free" && !round.complete) feedback("请结" + title(round.expected));
    sourcePending = false;
    void refreshDevices();
    if (androidUI && !nativeModels) {
      $("liveStatus").textContent = "镜头预览";
      feedback("端侧识别待接入");
    } else {
      void runFrames(ticket);
    }
  } catch (error) {
    if (ticket !== cameraTicket) return;
    const explanations = {
      NotAllowedError:"未获得画面授权。允许摄像头或重新选择投屏窗口后再试。",
      NotFoundError:phonePractice ? "未找到手机摄像头，请尝试另一个镜头。" : "未找到摄像头。可以连接摄像头，或选择「共享投屏窗口」。",
      NotReadableError:"摄像头可能正被其他程序占用，请关闭占用程序后再试。"
    };
    stopCapture(explanations[error.name] || error.message || "无法读取画面，请重试。");
  }
}

function renderDetection(detection, elapsed, stamp) {
  pen.clearRect(0, 0, overlay.width, overlay.height);
  const sign = detection?.sign;
  if (detection) {
    const [x1,y1,x2,y2] = detection.box;
    pen.lineWidth = 2;
    pen.strokeStyle = "#bfe3aa";
    pen.strokeRect(x1,y1,x2-x1,y2-y1);
  }
  $("detected").textContent = sign ? title(sign) : "无";
  $("confidence").textContent = sign ? Math.round(detection.confidence * 100) + "%" : "—";
  $("latency").textContent = elapsed + " ms";
  $("liveStatus").textContent = "识别中";
  if (mode === "free" || round.complete) return;
  const event = round.observe(sign, stamp);
  if (event) {
    drawTarget();
    if (event.type === "complete") feedback(mode === "single" ? title(sign) + " · 练习完成" : round.targets.length + " 印连结完成");
    else if (event.type === "wrong") feedback("识别到" + title(sign) + "，请结" + title(round.expected), 900);
    else feedback(title(sign) + "已确认，接下来是" + title(round.expected), 750);
  } else if (performance.now() >= messageUntil) {
    feedback(sign === round.expected ? "保持手势，正在确认" : "请结" + title(round.expected));
  }
  $("holdFill").style.width = (round.complete ? 100 : sign === round.expected ? round.holdProgress * 100 : 0) + "%";
}

async function runFrames(ticket) {
  let lastFrame = -1;
  while (ticket === cameraTicket && stream) {
    const stamp = performance.now();
    if (video.readyState >= 2 && video.videoWidth && video.currentTime !== lastFrame) {
      lastFrame = video.currentTime;
      const rev = revision;
      const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
      const width = Math.max(1, Math.round(video.videoWidth * scale));
      const height = Math.max(1, Math.round(video.videoHeight * scale));
      if (capture.width !== width || capture.height !== height) {
        capture.width = overlay.width = width;
        capture.height = overlay.height = height;
      }
      capturePen.drawImage(video, 0, 0, width, height);
      if (nativeModels) {
        try {
          const jpeg = capture.toDataURL("image/jpeg", .88).split(",")[1];
          const data = JSON.parse(nativeModels.predict(selection, jpeg));
          if (data.error) throw new Error(data.error);
          renderDetection(data.detection, data.ms, stamp);
        } catch (error) {
          stopCapture(error.message);
          return;
        }
        await new Promise(resolve => setTimeout(resolve, Math.max(12, 75 - (performance.now() - stamp))));
        continue;
      }
      const blob = await new Promise(resolve => capture.toBlob(resolve, "image/jpeg", .88));
      if (ticket !== cameraTicket) return;
      if (rev !== revision) continue;
      const controller = new AbortController();
      pending = controller;
      const timeout = setTimeout(() => controller.abort(), 45000);
      try {
        const response = await fetch("/api/predict/" + selection, {method:"POST", body:blob, signal:controller.signal});
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "识别服务未响应。");
        if (ticket === cameraTicket && rev === revision) renderDetection(data.detection, data.ms, stamp);
      } catch (error) {
        if (ticket === cameraTicket && rev === revision) {
          stopCapture(error.name === "AbortError" ? "识别超时，请重新连接。" : error.message);
          return;
        }
      } finally {
        clearTimeout(timeout);
        if (pending === controller) pending = null;
      }
    }
    await new Promise(resolve => setTimeout(resolve, Math.max(12, 75 - (performance.now() - stamp))));
  }
}
$("start").onclick = startCapture;
$("stop").onclick = () => stopCapture();
$("source").onchange = () => {
  const resume = phonePractice && Boolean(stream);
  stopCapture();
  if (resume) void startCapture();
};
window.addEventListener("pagehide", () => stopCapture());
void refreshDevices();
setMode("single");
idle();
