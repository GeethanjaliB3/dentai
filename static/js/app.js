let currentResult = null;

// ── GAUGE ────────────────────────────────────────────────────────────────
function polarToXY(cx, cy, angle, radius) {
  const rad = (angle - 90) * Math.PI / 180;
  return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
}
function arcPath(cx, cy, r, startAngle, endAngle) {
  const s = polarToXY(cx, cy, startAngle, r);
  const e = polarToXY(cx, cy, endAngle, r);
  const large = (endAngle - startAngle + 360) % 360 > 180 ? 1 : 0;
  return `M ${s.x} ${s.y} A ${r} ${r} 0 ${large} 1 ${e.x} ${e.y}`;
}
function animateGauge(targetPct) {
  const cx = 100, cy = 130, r = 82;
  const START = 215, TOTAL = 290;
  document.getElementById('gaugeTrack').setAttribute('d', arcPath(cx, cy, r, START, START + TOTAL));
  const fill = document.getElementById('gaugeFill');
  const txt  = document.getElementById('gaugePct');
  const t0   = performance.now();
  const duration = 900;
  function step(now) {
    const p    = Math.min((now - t0) / duration, 1);
    const ease = 1 - Math.pow(1 - p, 3);
    const val  = targetPct * ease;
    fill.setAttribute('d', arcPath(cx, cy, r, START, START + TOTAL * (val / 100)));
    txt.textContent = Math.round(val);
    if (p < 1) requestAnimationFrame(step);
    else txt.textContent = targetPct;
  }
  requestAnimationFrame(step);
}

// ── DRAG & DROP ──────────────────────────────────────────────────────────
const dropZone  = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');

dropZone.addEventListener('dragover',  e => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  if (e.dataTransfer.files[0]) handleFileSelect(e.dataTransfer.files[0]);
});
fileInput.addEventListener('change', () => {
  if (fileInput.files[0]) handleFileSelect(fileInput.files[0]);
});

function handleFileSelect(file) {
  const preview = document.getElementById('previewImg');
  const inner   = document.querySelector('.drop-inner');
  const reader  = new FileReader();
  reader.onload = e => {
    preview.src = e.target.result;
    preview.classList.remove('hidden');
    inner.classList.add('hidden');
  };
  reader.readAsDataURL(file);
  document.getElementById('analyzeBtn').disabled = false;
}

// ── ANALYZE ──────────────────────────────────────────────────────────────
async function analyzeImage() {
  const file = fileInput.files[0];
  if (!file) return;
  const btn = document.getElementById('analyzeBtn');
  btn.textContent = '⏳ Analyzing...';
  btn.disabled = true;
  const formData = new FormData();
  formData.append('file', file);
  try {
    const res  = await fetch('/predict', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.error) { alert('Error: ' + data.error); btn.textContent = 'Analyze X-Ray'; btn.disabled = false; return; }
    currentResult = data;
    showResults(data);
    addBotMessage(`🔬 Done! Diagnosis: ${data.prediction} | Damage: ${data.damage_pct}% | Severity: ${data.severity}\n\n${data.advice}\n\nFeel free to ask me anything!`);
  } catch (e) {
    alert('Server error. Please try again.');
    btn.textContent = 'Analyze X-Ray';
    btn.disabled = false;
  }
}

function showResults(data) {
  document.getElementById('resultsCard').classList.remove('hidden');
  const badge = document.getElementById('resultBadge');
  badge.textContent = data.prediction === 'Caries' ? '🦷 Caries Detected' : '✅ Normal — No Caries';
  badge.className   = 'result-badge ' + (data.prediction === 'Caries' ? 'badge-caries' : 'badge-normal');
  animateGauge(data.damage_pct);
  document.getElementById('damagePct').textContent  = data.damage_pct + '%';
  document.getElementById('severity').textContent   = data.severity;
  document.getElementById('cariesProb').textContent = data.caries_prob + '%';
  document.getElementById('normalProb').textContent = data.normal_prob + '%';
  const colorMap = { Low: '#86efac', Moderate: '#fbbf24', High: '#fca5a5' };
  document.getElementById('severity').style.color = colorMap[data.severity] || '#f1f5f9';
  document.getElementById('visitUrgency').textContent = data.visit_urgency;
  document.getElementById('adviceBox').textContent    = data.advice;
  document.getElementById('resultsCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function resetApp() {
  currentResult = null;
  document.getElementById('resultsCard').classList.add('hidden');
  document.getElementById('previewImg').classList.add('hidden');
  document.querySelector('.drop-inner').classList.remove('hidden');
  document.getElementById('fileInput').value = '';
  document.getElementById('analyzeBtn').disabled = true;
  document.getElementById('analyzeBtn').textContent = 'Analyze X-Ray';
  animateGauge(0);
}

// ── CHAT ─────────────────────────────────────────────────────────────────
async function sendChat() {
  const input = document.getElementById('chatInput');
  const msg   = input.value.trim();
  if (!msg) return;
  addUserMessage(msg);
  input.value = '';
  const status = document.getElementById('chatStatus');
  status.textContent = '⏳ Thinking...';
  status.className   = 'chat-status thinking';
  const thinkingId = addBotMessage('...', true);
  try {
    const res  = await fetch('/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: msg, context: currentResult || {} })
    });
    const data = await res.json();
    document.getElementById(thinkingId)?.remove();
    addBotMessage(data.reply || 'Sorry, could not process that.');
  } catch (e) {
    document.getElementById(thinkingId)?.remove();
    addBotMessage('⚠️ Connection error. Please try again.');
  }
  status.textContent = '● Ready';
  status.className   = 'chat-status';
}

function addUserMessage(text) {
  const msgs = document.getElementById('chatMessages');
  const div  = document.createElement('div');
  div.className   = 'msg user-msg';
  div.textContent = text;
  msgs.appendChild(div);
  msgs.scrollTop  = msgs.scrollHeight;
}

function addBotMessage(text, isThinking = false) {
  const msgs = document.getElementById('chatMessages');
  const div  = document.createElement('div');
  const id   = 'msg-' + Date.now();
  div.id        = id;
  div.className = 'msg bot-msg' + (isThinking ? ' thinking-msg' : '');
  div.textContent = text;
  msgs.appendChild(div);
  msgs.scrollTop  = msgs.scrollHeight;
  return id;
}
