import { FilesetResolver, FaceLandmarker } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm";

const video = document.querySelector("#cameraVideo");
const canvas = document.querySelector("#avatarCanvas");
const ctx = canvas.getContext("2d");
const $ = (selector) => document.querySelector(selector);
const startButton = $("#startButton");
const stopButton = $("#stopButton");
const stageHint = $("#stageHint");
const statusText = $("#statusText");
const statusDot = $("#statusDot");
const trackingState = $("#trackingState");
const sensitivityInput = $("#sensitivity");
const sensitivityValue = $("#sensitivityValue");
const autoBlinkInput = $("#autoBlink");
const showGridInput = $("#showGrid");

const ui = { face: $("#faceValue"), yaw: $("#yawValue"), pitch: $("#pitchValue"), blink: $("#blinkValue"), mouth: $("#mouthValue") };
let stream = null;
let landmarker = null;
let animationId = 0;
let lastVideoTime = -1;
let sensitivity = 1;
let target = { x: 0, y: 0, yaw: 0, pitch: 0, blink: 0, mouth: 0 };
let current = { ...target };
let autoBlink = 0;
let nextBlinkAt = performance.now() + 2400;

function setStatus(active, message) {
  statusText.textContent = message;
  statusDot.classList.toggle("active", active);
  trackingState.textContent = active ? "トラッキング中" : "待機中";
}

function drawGrid() {
  if (!showGridInput.checked) return;
  ctx.save();
  ctx.strokeStyle = "rgba(180,180,220,.055)";
  ctx.lineWidth = 1;
  for (let p = 0; p <= 800; p += 40) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 800); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(800, p); ctx.stroke();
  }
  ctx.restore();
}

// 自作2Dアバター描画。後続フェーズで画像パーツ＋メッシュ変形に置き換える。
function drawAvatar() {
  ctx.clearRect(0, 0, 800, 800);
  const bg = ctx.createRadialGradient(400, 330, 60, 400, 390, 470);
  bg.addColorStop(0, "#30334a"); bg.addColorStop(1, "#171925");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 800, 800); drawGrid();

  const x = current.x * 85, y = current.y * 65, yaw = current.yaw;
  const faceScaleX = 1 - Math.min(.22, Math.abs(yaw) * .17);
  const blink = Math.max(current.blink, autoBlink);
  const mouth = current.mouth;

  ctx.save(); ctx.translate(400 + x, 365 + y);
  ctx.fillStyle = "#34304f"; ctx.beginPath(); ctx.ellipse(0, 15, 220, 270, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#514778";
  for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(side * 174, 170, 53, 220, side * -.12, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = "#8b7bd5"; ctx.beginPath(); ctx.moveTo(-145, 620); ctx.quadraticCurveTo(-130, 490, -70, 465); ctx.lineTo(70, 465); ctx.quadraticCurveTo(130, 490, 145, 620); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#f1c9bd"; ctx.beginPath(); ctx.moveTo(-45, 475); ctx.lineTo(0, 540); ctx.lineTo(45, 475); ctx.fill();

  ctx.translate(yaw * 28, 0); ctx.scale(faceScaleX, 1);
  ctx.fillStyle = "#f5d8cc"; ctx.beginPath(); ctx.ellipse(0, 5, 150, 190, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#edc2b7";
  ctx.beginPath(); ctx.ellipse(-151, 25, 25, 43, -.1, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(151, 25, 25, 43, .1, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = "#514778"; ctx.beginPath(); ctx.moveTo(-150, -65); ctx.quadraticCurveTo(-125, -225, 15, -190); ctx.quadraticCurveTo(130, -220, 153, -65); ctx.lineTo(100, -20); ctx.quadraticCurveTo(55, -110, 10, -65); ctx.quadraticCurveTo(-55, -125, -95, -20); ctx.lineTo(-150, -65); ctx.fill();

  const eyeY = 5 + current.pitch * 8;
  for (const side of [-1, 1]) {
    const eyeX = side * 61 + yaw * 15, eyeOpen = Math.max(.08, 1 - blink);
    ctx.fillStyle = "#fffaf5"; ctx.beginPath(); ctx.ellipse(eyeX, eyeY, 27, 20 * eyeOpen, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.ellipse(eyeX, eyeY, 25, Math.max(2, 18 * eyeOpen), 0, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = "#7664b9"; ctx.beginPath(); ctx.ellipse(eyeX + yaw * 7, eyeY + 3, 13, 17, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#24233a"; ctx.beginPath(); ctx.arc(eyeX + yaw * 7, eyeY + 4, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "white"; ctx.beginPath(); ctx.arc(eyeX + yaw * 7 - 4, eyeY - 3, 4, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.strokeStyle = "#493b60"; ctx.lineWidth = 6; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(eyeX - 24, eyeY - 5); ctx.quadraticCurveTo(eyeX, eyeY - 27, eyeX + 24, eyeY - 5); ctx.stroke();
  }
  ctx.strokeStyle = "#d49d96"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 38); ctx.lineTo(-3, 48); ctx.stroke();
  ctx.fillStyle = "#a84f68"; ctx.beginPath(); ctx.ellipse(0, 79, 12 + mouth * 13, 3 + mouth * 20, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.font = "14px sans-serif"; ctx.fillText("MINAVTUBER · CUSTOM 2D ENGINE", 24, 776);
}

async function initializeTracker() {
  const vision = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
  return FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
      delegate: "CPU"
    },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: true
  });
}

function updateTracking(result) {
  const points = result.faceLandmarks?.[0];
  if (!points) {
    target = { x: 0, y: 0, yaw: 0, pitch: 0, blink: 0, mouth: 0 };
    Object.values(ui).forEach((node, i) => node.textContent = i === 0 ? "未検出" : (i < 3 ? "0.00" : "---"));
    return;
  }
  const left = points[234], right = points[454], forehead = points[10], chin = points[152], center = points[1];
  const yaw = (center.x - (left.x + right.x) / 2) * 7;
  const pitch = ((forehead.y + chin.y) / 2 - center.y) * 5;
  const shapes = result.faceBlendshapes?.[0]?.categories ?? [];
  const score = name => shapes.find(item => item.categoryName === name)?.score ?? 0;
  const blink = (score("eyeBlinkLeft") + score("eyeBlinkRight")) / 2;
  const mouth = score("jawOpen");
  target = {
    x: (center.x - .5) * -2 * sensitivity,
    y: (center.y - .48) * 2 * sensitivity,
    yaw: Math.max(-1, Math.min(1, yaw * sensitivity)),
    pitch: Math.max(-1, Math.min(1, pitch * sensitivity)),
    blink, mouth
  };
  ui.face.textContent = "検出中"; ui.yaw.textContent = target.yaw.toFixed(2); ui.pitch.textContent = target.pitch.toFixed(2);
  ui.blink.textContent = blink > .5 ? "閉じている" : "開いている"; ui.mouth.textContent = mouth.toFixed(2);
}

function renderLoop(now) {
  if (video.readyState >= 2 && landmarker && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    updateTracking(landmarker.detectForVideo(video, now));
  }
  for (const key of Object.keys(current)) current[key] += (target[key] - current[key]) * .18;
  if (autoBlinkInput.checked) {
    if (now >= nextBlinkAt) {
      autoBlink = Math.min(1, autoBlink + .25);
      if (autoBlink >= 1) nextBlinkAt = now + 100;
      if (now > nextBlinkAt + 100) { autoBlink = Math.max(0, autoBlink - .2); if (autoBlink === 0) nextBlinkAt = now + 2200 + Math.random() * 2600; }
    } else autoBlink = Math.max(0, autoBlink - .2);
  } else autoBlink = 0;
  drawAvatar();
  animationId = requestAnimationFrame(renderLoop);
}

async function start() {
  startButton.disabled = true; startButton.textContent = "準備中...";
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("カメラを利用できません。localhostまたはHTTPSで開いてください。");
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    video.srcObject = stream; await video.play(); stageHint.hidden = true;
    setStatus(false, "顔認識モデルを読み込み中");
    landmarker = await initializeTracker();
    setStatus(true, "カメラ接続中"); stopButton.disabled = false;
    animationId = requestAnimationFrame(renderLoop);
  } catch (error) {
    console.error(error); setStatus(false, "接続できません");
    stageHint.hidden = false; stageHint.textContent = error.message || "カメラの起動に失敗しました";
    if (stream) stream.getTracks().forEach(track => track.stop()); stream = null;
    startButton.disabled = false; startButton.textContent = "▶ 再試行";
  }
}

function stop() {
  cancelAnimationFrame(animationId);
  if (stream) stream.getTracks().forEach(track => track.stop());
  stream = null; video.srcObject = null;
  if (landmarker) { landmarker.close(); landmarker = null; }
  target = { x: 0, y: 0, yaw: 0, pitch: 0, blink: 0, mouth: 0 }; current = { ...target };
  stageHint.hidden = false; stageHint.textContent = "「トラッキング開始」を押してカメラを接続";
  startButton.disabled = false; startButton.textContent = "▶ トラッキング開始"; stopButton.disabled = true;
  setStatus(false, "カメラ未接続"); ui.face.textContent = "未検出";
}

startButton.addEventListener("click", start);
stopButton.addEventListener("click", stop);
sensitivityInput.addEventListener("input", () => { sensitivity = Number(sensitivityInput.value); sensitivityValue.value = sensitivity.toFixed(1); });
window.addEventListener("beforeunload", stop);
drawAvatar();