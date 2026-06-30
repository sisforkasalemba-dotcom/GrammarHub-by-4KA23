/* ===========================================================
   TenseSense Core Logic
   =========================================================== */

const STORAGE = {
  settings: 'ts_settings',
  drafts: 'ts_drafts',
  theme: 'ts_theme',
};

const state = {
  settings: { provider: 'groq', apiKey: '' },
  currentTense: null,
  currentPrompt: null,
  lastResult: null,
  saveTimeout: null,
};

/* --- UI Helpers --- */
const DOM = {
  viewSelect: document.getElementById('view-select'),
  viewWorkspace: document.getElementById('view-workspace'),
  tenseGrid: document.getElementById('tense-grid'),
  toastContainer: document.getElementById('toast-container'),

  // Workspace
  lblTense: document.getElementById('active-tense'),
  lblPrompt: document.getElementById('prompt-text'),
  lblHint: document.getElementById('prompt-hint'),
  txtInput: document.getElementById('user-input'),
  btnSubmit: document.getElementById('btn-submit'),
  charCount: document.getElementById('char-count'),
  draftStatus: document.getElementById('draft-status'),

  // Evaluation
  evalEmpty: document.getElementById('eval-empty'),
  evalSkeleton: document.getElementById('eval-skeleton'),
  evalResult: document.getElementById('eval-result'),
  scoreFill: document.getElementById('score-fill'),
  scoreVal: document.getElementById('score-val'),
  scoreTitle: document.getElementById('score-title'),
  badgeTense: document.getElementById('badge-tense'),
  badgeContext: document.getElementById('badge-context'),
  evalExplanation: document.getElementById('eval-explanation'),
  correctionBox: document.getElementById('correction-box'),
  evalOriginal: document.getElementById('eval-original'),
  evalCorrected: document.getElementById('eval-corrected'),
  evalHighlight: document.getElementById('eval-highlight'),

  // Settings
  modalSettings: document.getElementById('modal-settings'),
  apiInput: document.getElementById('api-key-input'),
  providerSelect: document.getElementById('provider-select'),
  connStatus: document.getElementById('conn-status'),
  badgeApi: document.getElementById('api-badge'),
};

const Toast = {
  show(message, type = 'success') {
    const icons = {
      success: '<i class="fa-solid fa-circle-check"></i>',
      error: '<i class="fa-solid fa-circle-xmark"></i>',
      info: '<i class="fa-solid fa-circle-info"></i>',
    };
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.innerHTML = `<span class="toast-icon">${icons[type] || icons.info}</span><span>${message}</span><div class="toast-bar"></div>`;
    DOM.toastContainer.appendChild(t);
    setTimeout(() => {
      t.classList.add('removing');
      setTimeout(() => t.remove(), 300);
    }, 3500);
  },
};

/* --- Theme Manager --- */
const ThemeManager = {
  init() {
    const saved = localStorage.getItem(STORAGE.theme);
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    this.apply(saved || (systemDark ? 'dark' : 'light'));

    document.getElementById('theme-toggle').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      this.apply(cur === 'dark' ? 'light' : 'dark');
    });
  },
  apply(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE.theme, theme);
  },
};

/* --- App Logic --- */
const App = {
  init() {
    ThemeManager.init();
    this.loadSettings();
    this.renderGrid();
    this.bindEvents();
    this.updateApiBadge();
  },

  loadSettings() {
    const saved = JSON.parse(localStorage.getItem(STORAGE.settings) || '{}');
    state.settings = { ...state.settings, ...saved };
    DOM.providerSelect.value = state.settings.provider;
    DOM.apiInput.value = state.settings.apiKey;
  },

  saveSettings() {
    state.settings.provider = DOM.providerSelect.value;
    state.settings.apiKey = DOM.apiInput.value.trim();
    localStorage.setItem(STORAGE.settings, JSON.stringify(state.settings));
    this.updateApiBadge();
    Toast.show('Settings saved successfully');
    DOM.modalSettings.classList.remove('open');
  },

  updateApiBadge() {
    const key = state.settings.apiKey;
    const pName = state.settings.provider === 'groq' ? 'Groq' : 'Gemini';
    DOM.badgeApi.className = `badge ${key ? 'success' : 'neutral'}`;
    DOM.badgeApi.innerHTML = key
      ? `<i class="fa-solid fa-wifi" style="font-size:.6rem"></i> ${pName}`
      : `<i class="fa-solid fa-wifi" style="font-size:.6rem;opacity:.4"></i> Offline`;
  },

  renderGrid() {
    DOM.tenseGrid.innerHTML = '';
    const categories = {
      'Simple Present': 'present', 'Present Continuous': 'present',
      'Present Perfect': 'present', 'Present Perfect Continuous': 'present',
      'Simple Past': 'past', 'Past Continuous': 'past',
      'Past Perfect': 'past', 'Past Perfect Continuous': 'past',
      'Simple Future': 'future', 'Future Continuous': 'future',
      'Future Perfect': 'future', 'Future Perfect Continuous': 'future',
    };

    Object.keys(window.TENSES_DATA).forEach((tense, i) => {
      const data = window.TENSES_DATA[tense];
      const cat = categories[tense] || 'present';
      const card = document.createElement('div');
      card.className = 'tense-card';
      card.dataset.category = cat;
      card.style.animationDelay = `${i * 0.05}s`;
      card.innerHTML = `
        <div class="tense-card-header">
          <div>
            <div class="tense-name">${tense}</div>
            <div class="tense-formula">${data.formula}</div>
          </div>
          <span class="badge ${cat}">${cat}</span>
        </div>
        <div class="tense-desc">${data.explanation}</div>
      `;
      card.addEventListener('click', () => this.openWorkspace(tense));
      DOM.tenseGrid.appendChild(card);
    });
  },

  openWorkspace(tense) {
    state.currentTense = tense;
    state.lastResult = null;
    DOM.lblTense.textContent = tense;

    const data = window.TENSES_DATA[tense];
    if (DOM.lblHint) DOM.lblHint.textContent = `Formula: ${data.formula} — ${data.explanation}`;

    this.generatePrompt();

    // Load draft
    const drafts = JSON.parse(localStorage.getItem(STORAGE.drafts) || '{}');
    DOM.txtInput.value = drafts[tense] || '';
    this.updateStats();

    // Reset eval panel
    DOM.evalEmpty.style.display = '';
    DOM.evalSkeleton.classList.remove('active');
    DOM.evalResult.classList.remove('active');
    DOM.correctionBox.style.display = 'none';

    // Reset score ring
    DOM.scoreFill.style.strokeDashoffset = '213.6';

    // Switch view
    DOM.viewSelect.style.display = 'none';
    DOM.viewWorkspace.classList.add('active');
    DOM.txtInput.focus();
  },

  goBack() {
    DOM.viewWorkspace.classList.remove('active');
    setTimeout(() => {
      DOM.viewSelect.style.display = '';
      DOM.txtInput.value = '';
    }, 250);
  },

  generatePrompt() {
    const prompts = window.ESSAY_PROMPTS;
    state.currentPrompt = prompts[Math.floor(Math.random() * prompts.length)];
    DOM.lblPrompt.textContent = state.currentPrompt;
  },

  updateStats() {
    const text = DOM.txtInput.value;
    const chars = text.length;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const readTime = Math.max(1, Math.ceil(words / 200));
    DOM.charCount.textContent = `${words} word${words !== 1 ? 's' : ''} · ${chars} char${chars !== 1 ? 's' : ''} · ~${readTime} min read`;
  },

  triggerAutosave() {
    DOM.draftStatus.textContent = 'Saving...';
    clearTimeout(state.saveTimeout);
    state.saveTimeout = setTimeout(() => {
      const drafts = JSON.parse(localStorage.getItem(STORAGE.drafts) || '{}');
      drafts[state.currentTense] = DOM.txtInput.value;
      localStorage.setItem(STORAGE.drafts, JSON.stringify(drafts));
      DOM.draftStatus.textContent = 'Draft Saved';
    }, 800);
  },

  async evaluate() {
    const sentence = DOM.txtInput.value.trim();
    if (!sentence) {
      Toast.show('Please write a sentence first.', 'error');
      DOM.txtInput.focus();
      return;
    }

    DOM.btnSubmit.disabled = true;
    DOM.btnSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="font-size:.75rem"></i> Evaluating...';
    DOM.evalEmpty.style.display = 'none';
    DOM.evalResult.classList.remove('active');
    DOM.evalSkeleton.classList.add('active');

    try {
      const res = await fetch('/api/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: state.settings.provider,
          apiKey: state.settings.apiKey,
          tense: state.currentTense,
          prompt: state.currentPrompt,
          sentence: sentence,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Server error ${res.status}`);
      }

      const data = await res.json();
      state.lastResult = { ...data, original: sentence };
      this.renderEvaluation(state.lastResult);
    } catch (err) {
      Toast.show(err.message, 'error');
      DOM.evalEmpty.style.display = '';
      DOM.evalSkeleton.classList.remove('active');
    } finally {
      DOM.btnSubmit.disabled = false;
      DOM.btnSubmit.innerHTML = '<i class="fa-solid fa-sparkles" style="font-size:.75rem"></i> Evaluate';
    }
  },

  renderEvaluation(data) {
    DOM.evalSkeleton.classList.remove('active');
    DOM.evalResult.classList.add('active');
    DOM.evalResult.classList.add('fade-in');
    // Hapus animasi setelah selesai supaya bisa dipanggil ulang
    setTimeout(() => DOM.evalResult.classList.remove('fade-in'), 400);

    // Score ring
    const circumference = 213.6;
    const offset = circumference - (data.score / 100) * circumference;
    const fill = DOM.scoreFill;
    fill.classList.remove('green', 'amber', 'red');
    if (data.score >= 75) fill.classList.add('green');
    else if (data.score >= 45) fill.classList.add('amber');
    else fill.classList.add('red');
    requestAnimationFrame(() => {
      fill.style.strokeDashoffset = offset;
    });

    // Animate score number
    this.animateCounter(DOM.scoreVal, data.score);

    // Title
    if (data.score >= 90) DOM.scoreTitle.textContent = 'Excellent!';
    else if (data.score >= 75) DOM.scoreTitle.textContent = 'Great Job!';
    else if (data.score >= 55) DOM.scoreTitle.textContent = 'Getting There';
    else if (data.score >= 30) DOM.scoreTitle.textContent = 'Needs Improvement';
    else DOM.scoreTitle.textContent = 'Try Again';

    // Badges
    DOM.badgeTense.className = `badge ${data.tenseMatch ? 'success' : 'danger'}`;
    DOM.badgeTense.textContent = data.tenseMatch ? 'Tense Match' : 'Tense Mismatch';

    DOM.badgeContext.className = `badge ${data.contextMatch ? 'success' : 'warning'}`;
    DOM.badgeContext.textContent = data.contextMatch ? 'Context Match' : 'Context Off';

    DOM.evalExplanation.textContent = data.explanation;

    // Correction box
    if (data.score === 100 && data.tenseMatch && data.contextMatch) {
      DOM.correctionBox.style.display = 'none';
    } else {
      DOM.correctionBox.style.display = '';
      DOM.evalOriginal.textContent = data.original;
      DOM.evalCorrected.textContent = data.corrected_tense || data.suggested_context || data.original;
      DOM.evalHighlight.textContent = data.highlight_explanation || '';
    }
  },

  animateCounter(el, target) {
    let current = 0;
    const step = Math.max(1, Math.floor(target / 25));
    const iv = setInterval(() => {
      current += step;
      if (current >= target) {
        current = target;
        clearInterval(iv);
      }
      el.textContent = current;
    }, 28);
  },

  bindEvents() {
    // Navigation
    document.getElementById('logo-btn').addEventListener('click', () => this.goBack());
    document.getElementById('btn-back').addEventListener('click', () => this.goBack());
    document.getElementById('btn-refresh-prompt').addEventListener('click', () => this.generatePrompt());

    // Editor
    DOM.txtInput.addEventListener('input', () => {
      this.updateStats();
      this.triggerAutosave();
    });
    DOM.txtInput.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        this.evaluate();
      }
    });

    DOM.btnSubmit.addEventListener('click', () => this.evaluate());

    document.getElementById('btn-clear').addEventListener('click', () => {
      DOM.txtInput.value = '';
      this.updateStats();
      this.triggerAutosave();
      DOM.evalEmpty.style.display = '';
      DOM.evalResult.classList.remove('active');
      DOM.scoreFill.style.strokeDashoffset = '213.6';
      DOM.txtInput.focus();
    });

    // Settings Modal
    document.getElementById('settings-toggle').addEventListener('click', () => {
      DOM.modalSettings.classList.add('open');
      DOM.connStatus.className = 'connection-status';
      DOM.connStatus.style.display = 'none';
    });
    document.getElementById('btn-close-settings').addEventListener('click', () => {
      DOM.modalSettings.classList.remove('open');
    });
    document.getElementById('btn-save-settings').addEventListener('click', () => this.saveSettings());

    // Backdrop click
    DOM.modalSettings.addEventListener('click', (e) => {
      if (e.target === DOM.modalSettings) DOM.modalSettings.classList.remove('open');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') DOM.modalSettings.classList.remove('open');
    });

    // API Key Tools
    document.getElementById('btn-toggle-key').addEventListener('click', () => {
      DOM.apiInput.type = DOM.apiInput.type === 'password' ? 'text' : 'password';
    });
    document.getElementById('btn-paste-key').addEventListener('click', async () => {
      try {
        DOM.apiInput.value = await navigator.clipboard.readText();
        Toast.show('Pasted from clipboard', 'info');
      } catch (_) {
        Toast.show('Clipboard access denied', 'error');
      }
    });
    document.getElementById('btn-clear-key').addEventListener('click', () => {
      DOM.apiInput.value = '';
    });

    // Test Connection
    document.getElementById('btn-test-conn').addEventListener('click', async () => {
      DOM.connStatus.style.display = 'flex';
      DOM.connStatus.className = 'connection-status loading';
      DOM.connStatus.innerHTML = '<span class="conn-dot"></span><span>Testing connection...</span>';

      try {
        const res = await fetch('/api/evaluate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: DOM.providerSelect.value,
            apiKey: DOM.apiInput.value.trim(),
            tense: 'Simple Present',
            prompt: 'Test connection',
            sentence: 'She writes a letter every day.',
          }),
        });
        if (!res.ok) throw new Error();
        DOM.connStatus.className = 'connection-status ok';
        DOM.connStatus.innerHTML = '<span class="conn-dot"></span><span>Connection successful!</span>';
      } catch (_) {
        DOM.connStatus.className = 'connection-status err';
        DOM.connStatus.innerHTML = '<span class="conn-dot"></span><span>Connection failed. Check your API key.</span>';
      }
    });

    // Result Actions
    document.getElementById('btn-copy-result').addEventListener('click', () => {
      if (!state.lastResult) return;
      const text = state.lastResult.corrected_tense || state.lastResult.original;
      navigator.clipboard.writeText(text).then(() => Toast.show('Copied to clipboard'));
    });

    document.getElementById('btn-download-result').addEventListener('click', () => {
      if (!state.lastResult) return;
      const r = state.lastResult;
      const content = [
        'TenseSense Evaluation Report',
        '─'.repeat(40),
        `Tense:      ${state.currentTense}`,
        `Score:      ${r.score}/100`,
        `Tense:      ${r.tenseMatch ? 'Matched' : 'Mismatched'}`,
        `Context:    ${r.contextMatch ? 'Matched' : 'Mismatched'}`,
        '',
        `Prompt:     ${state.currentPrompt}`,
        '',
        `Original:   ${r.original}`,
        `Corrected:  ${r.corrected_tense || r.original}`,
        '',
        'Analysis:',
        r.explanation,
        '',
        r.highlight_explanation ? `Key Point:  ${r.highlight_explanation}` : '',
      ].join('\n');
      const blob = new Blob([content], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `TenseSense_${state.currentTense.replace(/\s+/g, '_')}_${Date.now()}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      Toast.show('Report downloaded');
    });
  },
};

window.addEventListener('DOMContentLoaded', () => App.init());