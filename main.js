import soundUrl from './huss.MP3?url';
import { createPoseDetector, observeHand } from './pose.js';
import { createChallenge } from './challenge.js';
import { createComboPicker } from './combo.js';

const video = document.querySelector('#webcam');
const skeleton = document.querySelector('#hand-skeleton');
const skeletonContext = skeleton.getContext('2d');
const stage = document.querySelector('.camera');
const cameraState = document.querySelector('#camera-state');
const cameraButton = document.querySelector('#camera-toggle');
const countDisplay = document.querySelector('#count');
const effects = document.querySelector('#effects');
const effectTemplate = document.querySelector('#huss-effect');
const cameraMessage = document.querySelector('#camera-message');
const audioMessage = document.querySelector('#audio-message');
const tracking = document.querySelector('#tracking');
const trackingStatus = document.querySelector('#tracking-status');
const poseProgress = document.querySelector('#pose-progress');
const trackingHint = document.querySelector('#tracking-hint');
const freePlayScore = document.querySelector('#free-play-score');
const challengeHud = document.querySelector('#challenge-hud');
const challengeTime = document.querySelector('#challenge-time');
const challengeScore = document.querySelector('#challenge-score');
const challengeHint = document.querySelector('#challenge-hint');
const challengeResult = document.querySelector('#challenge-result');
const countdownDisplay = document.querySelector('#round-countdown');
const comboEffects = document.querySelector('#combo-effects');
const comboTemplate = document.querySelector('#combo-effect');
const challenge = createChallenge();
const comboPicker = createComboPicker();

let session;
let count = 0;
let nextHand = null;
let audioContext;
let soundBuffer;
let effectTimeout;
let comboTimeout;
let countdownInterval;
let renderedPhase = 'idle';
let goUntil = 0;

function showMessage(element, message = '') {
  element.textContent = message;
  element.hidden = !message;
}

async function prepareAudio() {
  audioContext ??= new AudioContext();
  await audioContext.resume();
  if (soundBuffer) return;
  const response = await fetch(soundUrl);
  if (!response.ok) throw new Error('Sound file unavailable');
  soundBuffer = await audioContext.decodeAudioData(await response.arrayBuffer());
}

function clearEffect() {
  clearTimeout(effectTimeout);
  effects.replaceChildren();
}

function updateCount() {
  countDisplay.value = String(count).padStart(2, '0');
}

function renderChallenge(now = performance.now()) {
  const { phase, score, secondsLeft } = challenge.snapshot(now);
  const running = phase === 'running';
  const countingDown = phase === 'countdown';
  const idle = phase === 'idle';
  if (running && renderedPhase === 'countdown') {
    session.detector = createPoseDetector(nextHand);
    goUntil = now + 480;
  }
  renderedPhase = phase;
  if (running || countingDown) {
    countdownInterval ??= setInterval(() => renderChallenge(), 80);
  } else {
    clearInterval(countdownInterval);
    countdownInterval = undefined;
    goUntil = 0;
  }

  const countdownText = countingDown ? String(secondsLeft) : running && now < goUntil ? 'GO!' : '';
  if (countdownDisplay.textContent !== countdownText) {
    countdownDisplay.replaceChildren();
    if (countdownText) {
      const numeral = document.createElement('span');
      numeral.textContent = countdownText;
      if (countdownText === 'GO!') numeral.className = 'countdown-go';
      countdownDisplay.append(numeral);
    }
  }

  freePlayScore.hidden = running;
  challengeHud.hidden = idle || countingDown;
  challengeHint.hidden = !session?.landmarker || running || countingDown;
  const startHint = idle ? 'raise both hands to start.'
    : 'Lower one hand, then show all 10 fingers to play again.';
  if (!challengeHint.hidden && challengeHint.textContent.trim() !== startHint) challengeHint.textContent = startHint;

  const timeLabel = `${secondsLeft}s`;
  if (challengeTime.textContent !== timeLabel) {
    challengeTime.textContent = timeLabel;
    challengeTime.dateTime = `PT${secondsLeft}S`;
  }
  const scoreLabel = String(score).padStart(2, '0');
  if (challengeScore.value !== scoreLabel) challengeScore.value = scoreLabel;
  const status = phase === 'complete' ? 'Round complete' : 'Round ended early';
  const result = running || idle || countingDown ? '' : `${status} · ${score} ${score === 1 ? 'huss' : 'husses'}`;
  if (challengeResult.textContent !== result) showMessage(challengeResult, result);
}

function clearCombo() {
  clearTimeout(comboTimeout);
  comboEffects.replaceChildren();
}

function showCombo(score, handBurst) {
  clearCombo();
  const combo = comboTemplate.content.cloneNode(true);
  const spot = combo.firstElementChild;
  const { theme, icon, text } = comboPicker.reaction();
  spot.dataset.reaction = theme;
  combo.querySelector('.combo-icon').textContent = icon;
  combo.querySelector('.combo-reaction').textContent = text;
  combo.querySelector('.combo-title').textContent = `${score} HUSS COMBO`;
  const obstacles = [handBurst, countDisplay.closest('.counter'), cameraState]
    .map(element => element.getBoundingClientRect());
  comboEffects.append(combo);
  spot.dataset.spot = comboPicker.spot(candidate => {
    spot.dataset.spot = candidate;
    const box = spot.getBoundingClientRect();
    return obstacles.every(other => box.right + 12 <= other.left || box.left - 12 >= other.right
      || box.bottom + 12 <= other.top || box.top - 12 >= other.bottom);
  });
  comboTimeout = setTimeout(clearCombo, 1100);
}

function drawHand(landmarks, connections, matches) {
  const { width, height } = skeleton;
  const ctx = skeletonContext;
  const unit = Math.max(1, width / 480);
  const color = matches ? '#e3fb78' : '#ffc681';
  ctx.beginPath();
  for (const { start, end } of connections) {
    ctx.moveTo(landmarks[start].x * width, landmarks[start].y * height);
    ctx.lineTo(landmarks[end].x * width, landmarks[end].y * height);
  }
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#16121e';
  ctx.lineWidth = 4.5 * unit;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2 * unit;
  ctx.stroke();

  ctx.beginPath();
  for (const { x, y } of landmarks) {
    ctx.moveTo(x * width + 3 * unit, y * height);
    ctx.arc(x * width, y * height, 3 * unit, 0, Math.PI * 2);
  }
  ctx.strokeStyle = '#16121e';
  ctx.lineWidth = unit;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.stroke();
}

function updateTracking(progress = 0, hint = '') {
  const message = nextHand ? `${nextHand} hand next` : 'Either hand can start';
  if (trackingStatus.textContent !== message) trackingStatus.textContent = message;
  const percent = Math.floor(progress * 100);
  if (poseProgress.value !== percent) poseProgress.value = percent;
  if (trackingHint.textContent !== hint) showMessage(trackingHint, hint);
}

function celebrate(current, hand, landmarks) {
  const now = performance.now();
  const roundPoint = challenge.scoreHuss(now);
  if (!roundPoint) {
    count++;
    updateCount();
  }
  renderChallenge(now);
  clearEffect();
  effects.dataset.direction = hand.toLowerCase();
  const effect = effectTemplate.content.cloneNode(true);
  const anchor = effect.firstElementChild;
  const { videoWidth, videoHeight, clientWidth, clientHeight } = video;
  const scale = Math.min(clientWidth / videoWidth, clientHeight / videoHeight);
  const width = videoWidth * scale;
  const height = videoHeight * scale;
  const xs = landmarks.map(point => point.x);
  const x = 1 - (Math.min(...xs) + Math.max(...xs)) / 2;
  const y = Math.min(...landmarks.map(point => point.y));
  // Match the preview's mirrored, contained video rectangle.
  anchor.style.setProperty('--hand-x', `${(clientWidth - width) / 2 + x * width}px`);
  anchor.style.setProperty('--hand-y', `${(clientHeight - height) / 2 + y * height}px`);
  effects.append(effect);
  effectTimeout = setTimeout(clearEffect, 760);
  if (roundPoint?.combo) showCombo(roundPoint.combo, anchor);

  if (soundBuffer && audioContext.state === 'running') {
    try {
      const sound = audioContext.createBufferSource();
      sound.buffer = soundBuffer;
      sound.connect(audioContext.destination);
      sound.onended = () => {
        current.sounds.delete(sound);
        sound.disconnect();
      };
      sound.start();
      current.sounds.add(sound);
      showMessage(audioMessage);
    } catch {
      showMessage(audioMessage, 'Sound is unavailable. Try restarting the camera.');
    }
  }
}

function stopCamera(message = '') {
  const current = session;
  session = undefined;
  const now = performance.now();
  challenge.interrupt(now);
  renderChallenge(now);
  clearCombo();
  if (current) {
    cancelAnimationFrame(current.frameRequest);
    current.stream?.getTracks().forEach(track => track.stop());
    current.landmarker?.close();
    current.sounds.forEach(sound => sound.stop());
  }
  video.srcObject = null;
  stage.dataset.live = 'false';
  skeletonContext.clearRect(0, 0, skeleton.width, skeleton.height);
  tracking.hidden = true;
  updateTracking();
  cameraState.textContent = 'Camera off';
  cameraButton.firstChild.textContent = 'Start camera ';
  clearEffect();
  showMessage(audioMessage);
  showMessage(cameraMessage, message);
}

function readFrame(current, time) {
  if (session !== current) return;
  try {
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime !== current.videoTime) {
      current.videoTime = video.currentTime;
      const result = current.landmarker.detectForVideo(video, time);
      const { videoWidth: width, videoHeight: height } = video;
      if (skeleton.width !== width) skeleton.width = width;
      if (skeleton.height !== height) skeleton.height = height;
      skeletonContext.clearRect(0, 0, width, height);

      const hands = result.landmarks.map((landmarks, index) => {
        const hand = observeHand(landmarks, result.worldLandmarks[index], result.handedness[index]?.[0], width / height);
        drawHand(landmarks, current.handConnections, hand.matches || hand.openPalm);
        return hand;
      });
      const showingTen = hands.length === 2 && hands.every(hand => hand.openPalm);
      const now = performance.now();
      if (challenge.observeStart(showingTen, now)) {
        clearCombo();
        clearEffect();
      }
      const { phase } = challenge.snapshot(now);
      if (phase !== renderedPhase) renderChallenge(now);

      let progress = 0;
      if (phase !== 'countdown') {
        const poses = showingTen ? hands.map(hand => ({ ...hand, matches: false })) : hands;
        const outcome = current.detector.update(poses, time);
        nextHand = outcome.nextHand;
        progress = outcome.progress;
        if (outcome.countedHand) celebrate(current, outcome.countedHand, result.landmarks[outcome.countedIndex]);
      }

      let hint = '';
      if (!hands.length) hint = 'No hand detected';
      else if (showingTen && phase !== 'countdown' && phase !== 'running') hint = 'Hold both hands steady.';
      else if (!showingTen && phase !== 'countdown' && !hands.some(hand => hand.matches)) hint = 'Angle your fingers upward and together.';
      updateTracking(progress, hint);
    }
    current.frameRequest = requestAnimationFrame(nextTime => readFrame(current, nextTime));
  } catch (error) {
    console.error(error);
    stopCamera('Hand tracking stopped. Start the camera to try again.');
  }
}

async function startCamera() {
  const current = { detector: createPoseDetector(nextHand), sounds: new Set(), videoTime: -1 };
  session = current;
  showMessage(cameraMessage);
  cameraState.textContent = 'Starting camera…';
  cameraButton.firstChild.textContent = 'Stop camera ';

  prepareAudio().catch(() => {
    if (session === current) showMessage(audioMessage, 'Sound is unavailable. Try restarting the camera.');
  });

  try {
    if (!navigator.mediaDevices) throw new Error('Camera API unavailable');
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    if (session !== current) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    current.stream = stream;
    stream.getVideoTracks()[0].addEventListener('ended', () => {
      if (session === current) stopCamera('Camera disconnected. Reconnect it and try again.');
    }, { once: true });
    video.srcObject = stream;
    await video.play();
  } catch (error) {
    if (session !== current) return;
    const messages = {
      NotAllowedError: 'Camera access was blocked. Allow it in your browser and try again.',
      NotFoundError: 'No camera was found. Connect one and try again.',
      NotReadableError: 'The camera is busy or unavailable. Close other camera apps and try again.',
    };
    stopCamera(messages[error.name] ?? 'Could not start the camera. Open the app on localhost and try again.');
    return;
  }

  if (session !== current) return;
  stage.dataset.live = 'true';
  cameraState.textContent = 'Loading hand tracking…';
  try {
    const { loadLandmarker, handConnections } = await import('./landmarker.js');
    if (session !== current) return;
    const landmarker = await loadLandmarker();
    if (session !== current) {
      landmarker.close();
      return;
    }
    current.landmarker = landmarker;
    current.handConnections = handConnections;
    updateTracking(0, 'No hand detected');
    tracking.hidden = false;
    cameraState.textContent = 'Camera live';
    renderChallenge();
    current.frameRequest = requestAnimationFrame(time => readFrame(current, time));
  } catch (error) {
    if (session !== current) return;
    console.error(error);
    stopCamera('Could not load hand tracking. Start the camera to try again.');
  }
}

cameraButton.addEventListener('click', () => {
  if (session) stopCamera();
  else startCamera();
});
document.querySelector('#reset').addEventListener('click', () => {
  count = 0;
  nextHand = null;
  challenge.reset();
  session?.detector.reset();
  updateTracking();
  updateCount();
  renderChallenge();
  clearCombo();
  clearEffect();
});
window.addEventListener('pagehide', () => stopCamera());
