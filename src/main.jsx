import React, { useEffect, useRef, useState, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import './style.css';
import { updateHOLOSOUL, speakHOLOSOUL } from './holosoul-enhancements.js';

const api = async (url, opts = {}) => {
  const r = await fetch(url, opts);
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Ошибка запроса');
  return d;
};

function Avatar({ src, action }) {
  const group = useRef();
  const vrmRef = useRef();
  const actionRef = useRef(action);
  const phase = useRef(0);
  const elapsed = useRef(0);
  const start = useRef(new THREE.Vector3());
  const destination = useRef(new THREE.Vector3());
  const startRotation = useRef(0);
  const { camera } = useThree();

  useEffect(() => {
    if (!src) return;
    let live = true;
    const loader = new GLTFLoader();
    loader.register(parser => new VRMLoaderPlugin(parser));
    loader.load(src, gltf => {
      if (!live) return;
      const vrm = gltf.userData.vrm;
      if (!vrm) return;
      VRMUtils.removeUnnecessaryVertices(gltf.scene);
      VRMUtils.removeUnnecessaryJoints(gltf.scene);
      vrm.scene.rotation.y = Math.PI;
      vrm.scene.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(vrm.scene);
      const height = Math.max(0.01, bounds.max.y - bounds.min.y);
      const scale = 2.25 / height;
      vrm.scene.scale.setScalar(scale);
      vrm.scene.updateMatrixWorld(true);
      const scaledBounds = new THREE.Box3().setFromObject(vrm.scene);
      vrm.scene.position.y -= scaledBounds.min.y;
      vrm.scene.position.x -= (scaledBounds.min.x + scaledBounds.max.x) / 2;
      group.current?.clear();
      group.current?.add(vrm.scene);
      vrmRef.current = vrm;
      camera.position.set(0, 1.25, 5.2);
      camera.lookAt(0, 1.12, 0);
    }, undefined, e => console.error('VRM load error:', e));
    return () => { live = false; };
  }, [src, camera]);

  useEffect(() => {
    actionRef.current = action || { action: 'idle', direction: 'center', duration: 5 };
    elapsed.current = 0;
    if (group.current) {
      start.current.copy(group.current.position);
      startRotation.current = group.current.rotation.y;
      destination.current.copy(group.current.position);
      const dir = actionRef.current.direction;
      const distance = actionRef.current.action === 'walk' ? 1.05 : 0;
      if (dir === 'left') destination.current.x -= distance;
      if (dir === 'right') destination.current.x += distance;
      if (dir === 'forward') destination.current.z -= distance;
      if (dir === 'back') destination.current.z += distance;
      destination.current.x = THREE.MathUtils.clamp(destination.current.x, -1.45, 1.45);
      destination.current.z = THREE.MathUtils.clamp(destination.current.z, -0.75, 0.75);
    }
  }, [action?.action, action?.direction, action?.duration, action?.reason]);

  useFrame((_, delta) => {
    const vrm = vrmRef.current;
    const root = group.current;
    if (!root) return;
    elapsed.current += delta;
    const a = actionRef.current || { action: 'idle', direction: 'center', duration: 5 };
    const walking = a.action === 'walk';
    const turning = a.action === 'turn';
    const progress = Math.min(1, elapsed.current / Math.max(0.5, Number(a.duration) || 5));
    const eased = progress * progress * (3 - 2 * progress);
    if (walking) {
      root.position.lerpVectors(start.current, destination.current, eased);
      root.position.y = Math.abs(Math.sin(elapsed.current * 7)) * 0.025;
    } else {
      root.position.y = 0;
    }
    let targetRot = startRotation.current;
    if (a.direction === 'left') targetRot = Math.PI / 2;
    if (a.direction === 'right') targetRot = -Math.PI / 2;
    if (a.direction === 'back') targetRot = Math.PI;
    if (turning || walking) root.rotation.y = THREE.MathUtils.damp(root.rotation.y, targetRot, 3.5, delta);

    if (vrm) {
      vrm.update(delta);
      updateHOLOSOUL(vrm, action, delta, group.current);
      const h = vrm.humanoid;
      const bone = name => h?.getNormalizedBoneNode(name);
      const leftArm = bone('leftUpperArm');
      const rightArm = bone('rightUpperArm');
      const leftFore = bone('leftLowerArm');
      const rightFore = bone('rightLowerArm');
      const leftLeg = bone('leftUpperLeg');
      const rightLeg = bone('rightUpperLeg');
      const leftKnee = bone('leftLowerLeg');
      const rightKnee = bone('rightLowerLeg');
      const t = elapsed.current;
      const swing = walking ? Math.sin(t * 7) * 0.48 : 0;
      if (leftFore) leftFore.rotation.x = a.action === 'gesture' ? -0.35 : 0;
      if (rightFore) rightFore.rotation.x = a.action === 'gesture' ? -0.35 : 0;
      if (leftLeg) leftLeg.rotation.x = swing;
      if (rightLeg) rightLeg.rotation.x = -swing;
      if (leftKnee) leftKnee.rotation.x = walking ? Math.max(0, -swing) * 0.8 : 0;
      if (rightKnee) rightKnee.rotation.x = walking ? Math.max(0, swing) * 0.8 : 0;
      const head = bone('head');
      if (head) { head.rotation.y = (a.action === 'look' ? Math.sin(t * 1.8) * 0.32 : Math.sin(t * 0.55) * 0.07); head.rotation.x = a.action === 'look' ? Math.sin(t * 1.2) * 0.08 : 0; }
    }
  });
  return <group ref={group} />;
}

function Display() {
  const [state, setState] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState('');
  const stateRef = useRef(null);
  const busyRef = useRef(false);
  const recog = useRef(null);
  useEffect(() => {
    const load = () => api('/api/state').then(s => { stateRef.current = s; setState(s); }).catch(() => {});
    load(); const id = setInterval(load, 1200); return () => clearInterval(id);
  }, []);
  const speak = t => { speakHOLOSOUL(t); };
  const send = async text => {
    if (!text?.trim() || busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try { const d = await api('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text }) }); setReply(d.answer); speakHOLOSOUL(d.answer); }
    catch (e) { setReply('Связь с ИИ не установлена: ' + e.message); }
    finally { busyRef.current = false; setBusy(false); }
  };
  useEffect(() => {
    let cancelled = false; let timer;
    const think = async () => {
      if (cancelled) return;
      const s = stateRef.current;
      if (s?.avatar && !busyRef.current) {
        try {
          const d = await api('/api/think', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
          if (!cancelled && d.action?.speech) { setReply(d.action.speech); speakHOLOSOUL(d.action.speech); }
          const wait = Math.max(3500, (Number(d.action?.duration) || 5) * 1000);
          if (!cancelled) timer = setTimeout(think, wait);
          return;
        } catch (e) { if (!cancelled) setReply('Мозг HOLOSOUL: ' + e.message); }
      }
      if (!cancelled) timer = setTimeout(think, 9000);
    };
    timer = setTimeout(think, 2500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, []);
  const listen = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setReply('Распознавание речи недоступно. Попробуй Chrome.'); return; }
    const r = new SR(); recog.current = r; r.lang = 'ru-RU'; r.onresult = e => send(e.results[0][0].transcript); r.onerror = e => setReply('Ошибка микрофона: ' + e.error); r.start();
  };
  if (!state) return <div className="black loading">HOLOSOUL</div>;
  return <div className="display">
    <Canvas camera={{ position: [0, 1.25, 5.2], fov: 34 }} gl={{ alpha: false, antialias: true }}>
      <color attach="background" args={['#000000']} /><ambientLight intensity={1.8} /><directionalLight position={[2, 4, 3]} intensity={2.2} /><spotLight position={[-3, 4, -2]} intensity={1.5} />
      <Suspense fallback={null}><Avatar src={state.avatar} action={state.currentAction} /></Suspense>
    </Canvas>
    <div className="display-status">{reply && <div>{reply}</div>}</div>
    <div className="display-controls"><button onClick={listen} title="Говорить">🎙</button><form onSubmit={e => { e.preventDefault(); send(message); setMessage(''); }}><input value={message} onChange={e => setMessage(e.target.value)} placeholder="Скажи что-нибудь…" /><button disabled={busy}>➤</button></form></div>
  </div>;
}

function Studio() {
  const [state, setState] = useState(null);
  const [status, setStatus] = useState('');
  const [file, setFile] = useState(null);
  const [models, setModels] = useState([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [recommended, setRecommended] = useState('');
  useEffect(() => { api('/api/state').then(s => { setState(s); }).catch(e => setStatus(e.message)); }, []);
  if (!state) return <main className="studio"><h1>HOLOSOUL STUDIO</h1>{status}</main>;
  const set = (k, v) => setState(s => ({ ...s, [k]: v }));
  const save = async () => {
    try { const d = await api('/api/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state) }); setState(d.state); setStatus('Настройки сохранены'); }
    catch (e) { setStatus(e.message); }
  };
  const upload = async () => {
    if (!file) return;
    const f = new FormData(); f.append('avatar', file);
    try { const d = await api('/api/avatar', { method: 'POST', body: f }); setState(s => ({ ...s, avatar: d.avatar })); setStatus('Аватар загружен'); }
    catch (e) { setStatus(e.message); }
  };
  const refreshModels = async () => {
    setLoadingModels(true); setStatus('Получаю список моделей…');
    try { const d = await api('/api/models'); setModels(d.models || []); setRecommended(d.recommended || ''); if (!state.model && d.recommended) set('model', d.recommended); setStatus(`Найдено моделей: ${(d.models || []).length}`); }
    catch (e) { setModels([]); setStatus(e.message); }
    finally { setLoadingModels(false); }
  };
  const autoModel = async () => {
    setLoadingModels(true);
    try { const d = await api('/api/models/auto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); set('model', d.selected); set('autoSelectModel', true); setModels((d.models || []).map(name => ({ name }))); setRecommended(d.selected); setStatus('ИИ выбрал наиболее подходящую доступную модель: ' + d.selected); }
    catch (e) { setStatus(e.message); }
    finally { setLoadingModels(false); }
  };
  const changeProvider = v => { set('provider', v); set('model', ''); setModels([]); };
  return <main className="studio">
    <header><div><div className="eyebrow">AUTONOMOUS VIRTUAL BEING</div><h1>HOLOSOUL <span>STUDIO</span></h1></div><a href="/display" target="_blank" rel="noreferrer">Открыть экран персонажа ↗</a></header>
    <div className="columns">
      <section className="panel"><h2>01 / ТЕЛО</h2><p>Загрузи риггированную модель VRM 0.x или VRM 1.0. Приложение автоматически центрирует и масштабирует персонажа.</p><label className="upload">{file ? file.name : 'Выбрать файл .VRM'}<input type="file" accept=".vrm" onChange={e => setFile(e.target.files[0])} /></label><button className="primary" onClick={upload} disabled={!file}>Загрузить аватар</button><div className="hint">{state.avatar ? 'Аватар подключён: ' + state.avatar : 'Аватар пока не загружен'}</div></section>
      <section className="panel"><h2>02 / МОЗГ И МОДЕЛЬ</h2><label>Источник ИИ<select value={state.provider} onChange={e => changeProvider(e.target.value)}><option value="ollama">Локально — Ollama</option><option value="openai">Облако / OpenAI-compatible API</option></select></label><label>Адрес сервера<input value={state.baseUrl} onChange={e => set('baseUrl', e.target.value)} /></label><div className="model-actions"><button className="secondary" onClick={refreshModels} disabled={loadingModels}>{loadingModels ? 'Поиск…' : 'Обновить список моделей'}</button><button className="primary" onClick={autoModel} disabled={loadingModels}>Выбрать лучшую автоматически</button></div><label>Доступные модели<select value={state.model} onChange={e => { set('model', e.target.value); set('autoSelectModel', false); }}><option value="">— выбери модель —</option>{models.map(m => <option key={m.name} value={m.name}>{m.name}{m.name === recommended ? ' · рекомендована' : ''}</option>)}</select></label><div className="hint">{recommended ? 'Рекомендация: ' + recommended : 'Список берётся непосредственно из Ollama / API. Автовыбор учитывает семейство модели, назначение и доступную память.'}</div>{state.provider !== 'ollama' && <label>API ключ<input type="password" value={state.apiKey} placeholder="Введи ключ API" onChange={e => set('apiKey', e.target.value)} /></label>}</section>
      <section className="panel"><h2>03 / ЛИЧНОСТЬ И ПОВЕДЕНИЕ</h2><label>Имя персонажа<input value={state.name} onChange={e => set('name', e.target.value)} /></label><label>Личность и инструкции<textarea rows="6" value={state.systemPrompt} onChange={e => set('systemPrompt', e.target.value)} /></label><div className="hint">Мозг самостоятельно выбирает действия: ходить, осматриваться, поворачиваться, жестикулировать или отдыхать. Цикл решений работает, пока открыт экран Display.</div><button className="primary" onClick={save}>Сохранить настройки</button><div className="hint">{status}</div></section>
    </div><footer>HOLOSOUL / AUTONOMOUS BRAIN / BUILD 0.2</footer>
  </main>;
}
function App() { return location.pathname === '/display' ? <Display /> : <Studio />; }
createRoot(document.getElementById('root')).render(<App />);
