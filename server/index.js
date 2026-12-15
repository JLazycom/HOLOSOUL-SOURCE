import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const avatars = path.join(root, 'avatars');
const stateFile = path.join(root, 'holosoul-state.json');
fs.mkdirSync(avatars, { recursive: true });
const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use('/avatars', express.static(avatars));
const upload = multer({ dest: avatars, limits: { fileSize: 100 * 1024 * 1024 }, fileFilter: (req, file, cb) => cb(null, /\.vrm$/i.test(file.originalname)) });
const defaults = { avatar: null, provider: 'ollama', baseUrl: 'http://localhost:11434', model: '', apiKey: '', autoSelectModel: true, systemPrompt: 'Ты — живой виртуальный персонаж с собственным характером, желаниями и любопытством. Ты находишься в небольшом виртуальном пространстве. Самостоятельно выбирай осмысленные действия, но не двигайся бесцельно и не повторяй одно и то же. Отвечай естественно, кратко и по-человечески.', name: 'Soul', motion: 'brain', currentAction: { action: 'idle', direction: 'center', duration: 5, reason: 'Спокойно осматриваюсь' }, lastAction: 'idle', lastReply: '', updatedAt: Date.now() };
let state = { ...defaults };
try { if (fs.existsSync(stateFile)) state = { ...defaults, ...JSON.parse(fs.readFileSync(stateFile, 'utf8')) }; } catch (e) { console.warn('State file could not be loaded:', e.message); }
state.apiKey = process.env.HOLOSOUL_API_KEY || ''; 
function saveState() { state.updatedAt = Date.now(); try { const persisted = { ...state }; delete persisted.apiKey; fs.writeFileSync(stateFile, JSON.stringify(persisted, null, 2), 'utf8'); } catch (e) { console.error('State save failed:', e.message); } }
function safeState() { return { ...state, apiKey: state.apiKey ? '••••••••' : '' }; }
function apiBase() { return String(state.baseUrl || 'http://localhost:11434').replace(/\/$/, ''); }
function modelScore(m, freeGb) {
  const n = String(m.name || m.model || '').toLowerCase();
  const p = String(m.details?.parameter_size || '').toLowerCase();
  let score = 0;
  if (/qwen3/.test(n)) score += 100;
  else if (/qwen2\.5/.test(n)) score += 92;
  else if (/gemma3/.test(n)) score += 88;
  else if (/llama3\.3/.test(n)) score += 86;
  else if (/llama3\.2/.test(n)) score += 78;
  else if (/mistral|ministral/.test(n)) score += 74;
  else if (/phi-?4|phi4/.test(n)) score += 72;
  else if (/deepseek-r1|deepseek/.test(n)) score += 70;
  else score += 45;
  if (/instruct|chat|it\b/.test(n)) score += 8;
  if (/embed|embedding|rerank|vision|whisper|guard|moderation|coder/.test(n)) score -= 80;
  const match = p.match(/([0-9.]+)\s*b/);
  const billions = match ? Number(match[1]) : 0;
  if (billions >= 7 && billions <= 14) score += 15;
  else if (billions > 14) score += freeGb >= 20 ? 18 : -10;
  else if (billions >= 3 && billions < 7) score += 9;
  else if (billions > 0 && billions < 3) score += 2;
  const sizeGb = Number(m.size || 0) / (1024 ** 3);
  if (sizeGb > 0) score -= Math.max(0, sizeGb - Math.max(2, freeGb * 0.55)) * 3;
  return score;
}
async function discoverModels() {
  if (state.provider === 'ollama') {
    const r = await fetch(apiBase() + '/api/tags', { signal: AbortSignal.timeout(7000) });
    if (!r.ok) throw new Error('Ollama вернул HTTP ' + r.status);
    const d = await r.json();
    return (d.models || []).map(m => ({ name: m.name, size: m.size, details: m.details || {} })).filter(m => m.name);
  }
  const r = await fetch(apiBase() + '/models', { headers: state.apiKey ? { Authorization: 'Bearer ' + state.apiKey } : {}, signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Error('Список моделей API недоступен: HTTP ' + r.status);
  const d = await r.json();
  return (d.data || d.models || []).map(m => ({ name: m.id || m.name })).filter(m => m.name);
}
function chooseBest(models) {
  if (!models.length) throw new Error('Список моделей пуст. Сначала установи модель в Ollama или проверь API.');
  const freeGb = os.freemem() / (1024 ** 3);
  return [...models].sort((a, b) => modelScore(b, freeGb) - modelScore(a, freeGb))[0];
}
app.get('/api/health', (req, res) => res.json({ ok: true, app: 'HOLOSOUL', version: '0.2-brain' }));
app.get('/api/state', (req, res) => res.json(safeState()));
app.post('/api/state', (req, res) => {
  const allowed = ['idle','walk','wander','approach','retreat','turn','look','gesture','greet','think','listen'];;
  for (const k of allowed) if (req.body[k] !== undefined && !(k === 'apiKey' && req.body[k] === '••••••••')) state[k] = req.body[k];
  saveState(); res.json({ ok: true, state: safeState() });
});
app.get('/api/models', async (req, res) => {
  try { const models = await discoverModels(); res.json({ ok: true, provider: state.provider, models, recommended: models.length ? chooseBest(models).name : null }); }
  catch (e) { res.status(502).json({ error: e.message, models: [] }); }
});
app.post('/api/models/auto', async (req, res) => {
  try { const models = await discoverModels(); const best = chooseBest(models); state.model = best.name; state.autoSelectModel = true; saveState(); res.json({ ok: true, selected: best.name, models: models.map(m => m.name) }); }
  catch (e) { res.status(502).json({ error: e.message }); }
});
app.post('/api/avatar', upload.single('avatar'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Загрузите файл .vrm' });
  const safe = Date.now() + '-' + path.basename(req.file.originalname).replace(/[^\w.\-а-яё]/gi, '_');
  const dest = path.join(avatars, safe); fs.renameSync(req.file.path, dest); state.avatar = '/avatars/' + safe; saveState(); res.json({ ok: true, avatar: state.avatar });
});
async function callModel(messages, jsonMode = false) {
  if (state.provider === 'ollama') {
    const r = await fetch(apiBase() + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: state.model, messages, stream: false, ...(jsonMode ? { format: 'json', options: { temperature: 0.7 } } : { options: { temperature: 0.8 } }) }), signal: AbortSignal.timeout(90000) });
    if (!r.ok) throw new Error('Ollama: HTTP ' + r.status + ' — ' + await r.text());
    const d = await r.json(); return d.message?.content || '';
  }
  const r = await fetch(apiBase() + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(state.apiKey ? { Authorization: 'Bearer ' + state.apiKey } : {}) }, body: JSON.stringify({ model: state.model, messages, temperature: 0.8, ...(jsonMode ? { response_format: { type: 'json_object' } } : {}) }), signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw new Error('API: HTTP ' + r.status + ' — ' + await r.text());
  const d = await r.json(); return d.choices?.[0]?.message?.content || '';
}
function parseAction(raw) {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  const start = cleaned.indexOf('{'), end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Модель вернула не JSON: ' + raw.slice(0, 180));
  const a = JSON.parse(cleaned.slice(start, end + 1));
  const allowed = ['idle','walk','wander','approach','retreat','turn','look','gesture','greet','think','listen'];;
  return { action: allowed.includes(a.action) ? a.action : 'idle', direction: ['left','right','forward','back','center'].includes(a.direction) ? a.direction : 'center', distance: Math.max(0.25, Math.min(1.25, Number(a.distance) || 0.8)), gesture: String(a.gesture || 'auto').slice(0, 32), mood: String(a.mood || 'neutral').slice(0, 32), target: String(a.target || 'room').slice(0, 32), duration: Math.max(2, Math.min(12, Number(a.duration) || 5)), reason: String(a.reason || 'Решил немного осмотреться').slice(0, 180), speech: String(a.speech || '').slice(0, 300) };
}
app.post('/api/think', async (req, res) => {
  try {
    if (state.autoSelectModel && !state.model) { const models = await discoverModels(); state.model = chooseBest(models).name; saveState(); }
    if (!state.model) throw new Error('Не выбрана модель. Обнови список моделей в Studio.');
    const context = `Имя: ${state.name}. Характер: ${state.systemPrompt}. Последнее действие: ${state.lastAction} (${state.currentAction?.reason || 'без пояснения'}). Последняя реплика: ${state.lastReply || 'нет'}.`;
    const instruction = 'Ты управляешь телом 3D-персонажа. Выбери ОДНО следующее действие, учитывая контекст. Не повторяй одно действие постоянно. Двигайся осмысленно и не слишком часто. Доступные action: idle, walk, wander, approach, retreat, turn, look, gesture, greet, think, listen. direction: left, right, forward, back, center. distance: 0.25-1.25. gesture: auto, explain, greet, none. mood: neutral, friendly, curious, thoughtful. target: user или room. Выбирай перемещение осмысленно и не чаще одного раза за несколько секунд. direction: left, right, forward, back, center. duration: 2-12 секунд. Верни только JSON с полями action, direction, duration, reason, speech. speech заполняй только если есть естественный повод что-то сказать, иначе пустая строка. Не выдумывай сенсоры или события, которых нет.';
    const raw = await callModel([{ role: 'system', content: instruction + '\n' + context }, { role: 'user', content: 'Что ты хочешь сделать сейчас самостоятельно?' }], true);
    const action = parseAction(raw); state.currentAction = action; state.lastAction = action.action; saveState(); res.json({ ok: true, action, model: state.model });
  } catch (e) { res.status(502).json({ error: e.message, action: state.currentAction }); }
});
app.post('/api/chat', async (req, res) => {
  const message = String(req.body.message || '').trim(); if (!message) return res.status(400).json({ error: 'Пустое сообщение' });
  try {
    if (!state.model && state.autoSelectModel) { const models = await discoverModels(); state.model = chooseBest(models).name; }
    if (!state.model) throw new Error('Не выбрана модель. Открой Studio и обнови список моделей.');
    const prompt = state.systemPrompt + '\nИмя персонажа: ' + state.name + '\nТы управляешь виртуальным телом, но отвечай естественно, не описывай себя как программу.';
    const answer = await callModel([{ role: 'system', content: prompt }, { role: 'user', content: message }]);
    state.lastReply = answer; state.lastAction = 'respond'; saveState(); res.json({ answer, model: state.model });
  } catch (e) { res.status(502).json({ error: e.message || 'Не удалось связаться с ИИ' }); }
});
const port = 8787;
app.listen(port, '0.0.0.0', () => console.log(`HOLOSOUL API: http://localhost:${port}`));
