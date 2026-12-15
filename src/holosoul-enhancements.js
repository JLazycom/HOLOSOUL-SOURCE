const rigs = new WeakMap();
const speechState = { active: false, expression: null };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, speed, dt) => a + (b - a) * (1 - Math.exp(-speed * dt));

function getBone(vrm, name) {
  try { return vrm?.humanoid?.getNormalizedBoneNode(name) || null; }
  catch (_) { return null; }
}
function getRig(vrm) {
  let rig = rigs.get(vrm);
  if (rig) return rig;
  const names = ['hips','spine','chest','upperChest','neck','head','leftShoulder','rightShoulder','leftUpperArm','rightUpperArm','leftLowerArm','rightLowerArm','leftHand','rightHand','leftUpperLeg','rightUpperLeg','leftLowerLeg','rightLowerLeg','leftFoot','rightFoot'];
  rig = { time: 0, bones: {}, pose: {}, blink: 0, blinkWait: 2.5, nextWander: 4, destination: null, moving: false, gestureTime: 0, lastAction: '', lastDirection: '', initialized: false };
  for (const name of names) {
    const bone = getBone(vrm, name);
    if (bone) {
      rig.bones[name] = bone;
      rig.pose[name] = { x: 0, y: 0, z: 0 };
    }
  }
  rigs.set(vrm, rig);
  return rig;
}
function actionType(a) { return String(a?.action || a?.type || a?.name || 'idle').toLowerCase(); }
function setPose(target, name, x = 0, y = 0, z = 0) { target[name] = { x, y, z }; }
function setDestination(rig, root, a, type) {
  const direction = String(a?.direction || 'center').toLowerCase();
  const distance = clamp(Number(a?.distance) || (type === 'approach' ? 0.75 : type === 'retreat' ? 0.9 : 0.85), 0.25, 1.25);
  const startX = root.position.x, startZ = root.position.z;
  let dx = 0, dz = 0;
  if (type === 'approach') dz = -distance;
  else if (type === 'retreat') dz = distance;
  else if (direction === 'left') dx = -distance;
  else if (direction === 'right') dx = distance;
  else if (direction === 'forward') dz = -distance;
  else if (direction === 'back') dz = distance;
  else if (type === 'wander') {
    dx = (Math.random() - 0.5) * 1.7;
    dz = (Math.random() - 0.5) * 1.0;
  }
  rig.destination = { x: clamp(startX + dx, -1.35, 1.35), z: clamp(startZ + dz, -0.75, 0.75), startX, startZ, elapsed: 0, duration: clamp(Number(a?.duration) || 4.5, 1.5, 10) };
  rig.moving = Math.abs(dx) + Math.abs(dz) > 0.08;
}
function updateHOLOSOUL(vrm, action, delta, root) {
  if (!vrm?.humanoid) return;
  const dt = clamp(Number(delta) || 0, 0, 0.05);
  const rig = getRig(vrm);
  rig.time += dt;
  const t = rig.time;
  const a = action || {};
  const type = actionType(a);
  const direction = String(a.direction || 'center').toLowerCase();
  const talking = speechState.active || Boolean(a.speech && String(a.speech).length > 0) || ['talk','gesture','explain','greet'].includes(type);
  const movingType = ['walk','approach','retreat','wander'].includes(type);

  if (root) {
    if (type !== rig.lastAction || direction !== rig.lastDirection) {
      if (movingType) setDestination(rig, root, a, type);
      else if (type === 'turn') rig.turnTarget = root.rotation.y + (direction === 'left' ? 0.9 : direction === 'right' ? -0.9 : Math.PI * 0.75);
      rig.lastAction = type; rig.lastDirection = direction;
    }
    if ((type === 'wander' || type === 'idle') && !rig.moving) {
      rig.nextWander -= dt;
      if (rig.nextWander <= 0) { setDestination(rig, root, a, 'wander'); rig.nextWander = 4 + Math.random() * 5; }
    }
    if (rig.destination && rig.moving) {
      const d = rig.destination;
      d.elapsed += dt;
      const p = clamp(d.elapsed / d.duration, 0, 1);
      const eased = p * p * (3 - 2 * p);
      const oldX = root.position.x, oldZ = root.position.z;
      root.position.x = d.startX + (d.x - d.startX) * eased;
      root.position.z = d.startZ + (d.z - d.startZ) * eased;
      const vx = root.position.x - oldX, vz = root.position.z - oldZ;
      if (Math.abs(vx) + Math.abs(vz) > 0.0004) {
        const face = Math.atan2(vx, vz);
        root.rotation.y = damp(root.rotation.y, face, 3.2, dt);
      }
      if (p >= 1) { rig.moving = false; rig.destination = null; }
    }
    const isWalking = rig.moving;
    root.position.y = isWalking ? Math.abs(Math.sin(t * 8.5)) * 0.018 : damp(root.position.y, 0, 5, dt);
    if (Number.isFinite(rig.turnTarget) && type === 'turn') {
      root.rotation.y = damp(root.rotation.y, rig.turnTarget, 2.8, dt);
      if (Math.abs(root.rotation.y - rig.turnTarget) < 0.015) rig.turnTarget = undefined;
    }
  }

  const walkPhase = t * 7.4;
  const gait = Math.sin(walkPhase);
  const breath = Math.sin(t * 1.65);
  const sway = Math.sin(t * 0.58);
  const target = {};
  setPose(target, 'hips', breath * 0.008, 0, sway * 0.012);
  setPose(target, 'spine', breath * 0.012, 0, sway * 0.009);
  setPose(target, 'chest', -breath * 0.01, 0, -sway * 0.006);
  setPose(target, 'upperChest');
  setPose(target, 'neck', 0, Math.sin(t * 0.38) * 0.018, 0);
  setPose(target, 'head', Math.sin(t * 0.62) * 0.018, Math.sin(t * 0.4) * 0.028, 0);

  // Relaxed rest pose. Keep hands below shoulder height.
  setPose(target, 'leftShoulder', 0, 0, -0.035);
  setPose(target, 'rightShoulder', 0, 0, 0.035);
  setPose(target, 'leftUpperArm', 0, 0, 1.10);
  setPose(target, 'rightUpperArm', 0, 0, -1.10);
  setPose(target, 'leftLowerArm', 0, 0, -0.10);
  setPose(target, 'rightLowerArm', 0, 0, 0.10);
  setPose(target, 'leftHand', 0, 0, 0.025);
  setPose(target, 'rightHand', 0, 0, -0.025);

  const walking = root && rig.moving;
  if (walking) {
    setPose(target, 'hips', Math.abs(gait) * 0.018, 0, gait * 0.018);
    setPose(target, 'spine', breath * 0.008, 0, -gait * 0.012);
    setPose(target, 'leftUpperLeg', gait * 0.30, 0, 0);
    setPose(target, 'rightUpperLeg', -gait * 0.30, 0, 0);
    setPose(target, 'leftLowerLeg', Math.max(0, -gait) * 0.48, 0, 0);
    setPose(target, 'rightLowerLeg', Math.max(0, gait) * 0.48, 0, 0);
    setPose(target, 'leftFoot', Math.max(0, gait) * 0.10, 0, 0);
    setPose(target, 'rightFoot', Math.max(0, -gait) * 0.10, 0, 0);
    setPose(target, 'leftUpperArm', 0, 0, 1.10 - gait * 0.16);
    setPose(target, 'rightUpperArm', 0, 0, -1.10 + gait * 0.16);
  } else {
    for (const n of ['leftUpperLeg','rightUpperLeg','leftLowerLeg','rightLowerLeg','leftFoot','rightFoot']) setPose(target, n);
  }

  // Conversation gestures: alternating compact explanatory gestures, not permanent raised arms.
  if (talking && !walking) {
    rig.gestureTime += dt;
    const pulse = Math.sin(rig.gestureTime * 2.25);
    const lift = Math.max(0, pulse) * 0.20;
    const side = Math.sin(rig.gestureTime * 0.82);
    setPose(target, 'rightUpperArm', -0.10 - lift, 0, -0.72 + side * 0.12);
    setPose(target, 'rightLowerArm', -0.48 - Math.max(0, -pulse) * 0.20, 0, 0.10);
    setPose(target, 'rightHand', 0, 0, side * 0.12);
    if (Math.sin(rig.gestureTime * 0.7) > 0.35) {
      setPose(target, 'leftUpperArm', 0.02 - lift * 0.35, 0, 0.82);
      setPose(target, 'leftLowerArm', -0.22, 0, -0.06);
    }
    setPose(target, 'chest', breath * 0.012, 0, -0.025);
  } else if (type === 'think') {
    setPose(target, 'head', 0.08, 0.12, 0.02);
    setPose(target, 'rightUpperArm', -0.12, 0, -0.72);
    setPose(target, 'rightLowerArm', -0.55, 0, 0.12);
  } else if (type === 'listen') {
    setPose(target, 'head', 0.04, -0.12, 0.025);
    setPose(target, 'neck', 0.02, -0.06, 0);
  } else if (type === 'greet') {
    const wave = Math.sin(t * 5.2);
    setPose(target, 'rightUpperArm', -0.18, 0, -0.62 + wave * 0.12);
    setPose(target, 'rightLowerArm', -0.55, 0, 0.08 + wave * 0.12);
    setPose(target, 'rightHand', 0, 0, wave * 0.12);
  } else if (type === 'look') {
    const sign = direction === 'left' || direction === 'back' ? -1 : 1;
    setPose(target, 'head', 0, sign * 0.24, 0);
    setPose(target, 'neck', 0, sign * 0.10, 0);
  }

  for (const [name, bone] of Object.entries(rig.bones)) {
    const p = rig.pose[name], q = target[name] || { x: 0, y: 0, z: 0 };
    const speed = walking ? 12 : 7;
    p.x = damp(p.x, q.x, speed, dt);
    p.y = damp(p.y, q.y, speed, dt);
    p.z = damp(p.z, q.z, speed, dt);
    bone.rotation.x = p.x; bone.rotation.y = p.y; bone.rotation.z = p.z;
  }

  rig.blinkWait -= dt;
  if (rig.blinkWait <= 0) { rig.blink = 0.16; rig.blinkWait = 2.4 + Math.random() * 3.2; }
  rig.blink = Math.max(0, rig.blink - dt);
  const em = vrm.expressionManager;
  if (em?.setValue) {
    try { em.setValue('blink', rig.blink > 0 ? Math.sin((rig.blink / 0.16) * Math.PI) : 0); } catch (_) {}
  }
}

function speakHOLOSOUL(text) {
  if (!('speechSynthesis' in window) || !text) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(String(text));
  utterance.lang = 'ru-RU';
  utterance.rate = window.HOLOSOUL_VOICE_RATE || 0.96;
  utterance.pitch = window.HOLOSOUL_VOICE_PITCH || 0.92;
  const voices = window.speechSynthesis.getVoices();
  const russian = voices.find(v => /^ru/i.test(v.lang || ''));
  if (russian) utterance.voice = russian;
  utterance.onstart = () => { speechState.active = true; };
  utterance.onend = utterance.onerror = () => { speechState.active = false; speechState.expression = null; };
  window.speechSynthesis.speak(utterance);
}
window.HOLOSOUL_VOICE_RATE = window.HOLOSOUL_VOICE_RATE || 0.96;
window.HOLOSOUL_VOICE_PITCH = window.HOLOSOUL_VOICE_PITCH || 0.92;
export { updateHOLOSOUL, speakHOLOSOUL };