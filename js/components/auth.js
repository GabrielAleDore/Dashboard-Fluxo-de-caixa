/**
 * AUTH COMPONENT
 * Autenticação validada no servidor (Google Apps Script). O navegador apenas guarda
 * o token assinado emitido pelo backend; nenhuma senha ou hash fica no front-end.
 * O conteúdo do token é lido aqui só para exibição e expiração — quem garante a
 * autenticidade é o servidor, que verifica a assinatura HMAC em toda requisição.
 */

const AuthComponent = {
  STORAGE_KEY: 'fc_auth_token',
  LEGACY_KEYS: ['fc_auth_attempts', 'fc_auth_lockout'],
  lockoutUntil: 0,
  _expiring: false,

  /**
   * Retorna o token bruto armazenado (sessionStorage tem prioridade)
   */
  getToken() {
    try {
      return sessionStorage.getItem(this.STORAGE_KEY) || localStorage.getItem(this.STORAGE_KEY);
    } catch (e) {
      return null;
    }
  },

  /**
   * Decodifica o payload do token (base64url) sem validar a assinatura
   */
  decodeToken(token) {
    const parts = String(token || '').split('.');
    if (parts.length !== 2) return null;
    try {
      const b64 = parts[0].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '==='.slice((b64.length + 3) % 4);
      const bytes = Uint8Array.from(atob(padded), c => c.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
      return null;
    }
  },

  /**
   * Lê a sessão local. Tokens no formato antigo (v2.x) ou expirados são descartados.
   */
  getSession() {
    const token = this.getToken();
    if (!token) return null;

    const payload = this.decodeToken(token);
    if (!payload || !payload.u || typeof payload.exp !== 'number' || payload.exp <= Date.now()) {
      this.clearSession();
      return null;
    }

    return {
      username: payload.u,
      displayName: payload.n || payload.u,
      role: payload.r || 'user',
      expiresAt: payload.exp
    };
  },

  isAuthenticated() {
    return Boolean(this.getSession());
  },

  getCurrentUser() {
    return this.getSession();
  },

  canEdit() {
    const user = this.getSession();
    return Boolean(user && user.role !== 'viewer');
  },

  storeSession(token, remember) {
    this.clearSession();
    if (remember) {
      localStorage.setItem(this.STORAGE_KEY, token);
    } else {
      sessionStorage.setItem(this.STORAGE_KEY, token);
    }
  },

  clearSession() {
    try {
      localStorage.removeItem(this.STORAGE_KEY);
      sessionStorage.removeItem(this.STORAGE_KEY);
      // Remove chaves da autenticação client-side antiga (v2.8)
      this.LEGACY_KEYS.forEach(k => sessionStorage.removeItem(k));
    } catch (e) { /* armazenamento indisponível */ }
  },

  getLockoutRemainingSeconds() {
    const remaining = Math.ceil((this.lockoutUntil - Date.now()) / 1000);
    return remaining > 0 ? remaining : 0;
  },

  /**
   * Autentica no servidor e persiste o token assinado
   */
  async login(username, password, rememberMe = false) {
    const cleanUser = String(username || '').trim().toLowerCase();
    const cleanPass = String(password || '');

    if (!cleanUser || !cleanPass) {
      throw new Error('Por favor, informe seu usuário e senha.');
    }

    const lockout = this.getLockoutRemainingSeconds();
    if (lockout > 0) {
      throw new Error(`Muitas tentativas incorretas. Aguarde ${lockout} segundos.`);
    }

    try {
      const result = await Api.call('LOGIN', {
        username: cleanUser,
        password: cleanPass,
        remember: Boolean(rememberMe)
      }, { auth: false });

      this.lockoutUntil = 0;
      this.storeSession(result.token, rememberMe);
      return this.getSession();
    } catch (err) {
      if (err.code === 'RATE_LIMITED' && err.details && err.details.retryAfter) {
        this.lockoutUntil = Date.now() + err.details.retryAfter * 1000;
      }
      throw err;
    }
  },

  /**
   * Encerra a sessão e retorna à tela de login
   */
  logout() {
    this.clearSession();
    if (typeof State !== 'undefined') {
      State.currentUser = null;
    }
    window.location.reload();
  },

  /**
   * Chamado pela camada de API quando o servidor recusa o token
   */
  handleSessionExpired() {
    if (this._expiring) return;
    this._expiring = true;
    this.clearSession();
    if (typeof App !== 'undefined' && App.showToast) {
      App.showToast('Sua sessão expirou. Faça login novamente.', 'warning');
    }
    setTimeout(() => window.location.reload(), 1500);
  },

  /**
   * Renderiza a interface de login fullscreen
   */
  render(container) {
    if (!container) return;

    container.innerHTML = `
      <div class="auth-overlay" id="auth-overlay">
        <div class="auth-box" id="auth-box">
          <div class="auth-header">
            <span class="auth-brand-icon">🌾</span>
            <div class="auth-title-group">
              <h2 class="auth-title">
                <span>Condomínio Agrícola Familiar</span>
                <strong>Bachinski</strong>
              </h2>
              <p class="auth-subtitle">Gestão Financeira &amp; Fluxo de Caixa</p>
            </div>
          </div>

          <form class="auth-form" id="auth-form" onsubmit="event.preventDefault(); AuthComponent.handleSubmit();">
            <div class="auth-error-box" id="auth-error" style="display:none;"></div>

            <div class="auth-form-group">
              <label for="auth-username">Usuário</label>
              <div class="auth-input-wrap">
                <span class="auth-input-icon">👤</span>
                <input 
                  type="text" 
                  id="auth-username" 
                  class="auth-input" 
                  placeholder="Seu usuário de acesso" 
                  autocomplete="username" 
                  required 
                  autofocus
                />
              </div>
            </div>

            <div class="auth-form-group">
              <label for="auth-password">Senha</label>
              <div class="auth-input-wrap">
                <span class="auth-input-icon">🔒</span>
                <input 
                  type="password" 
                  id="auth-password" 
                  class="auth-input" 
                  placeholder="Sua senha" 
                  autocomplete="current-password" 
                  required 
                />
                <button 
                  type="button" 
                  class="auth-btn-toggle-pass" 
                  id="btn-toggle-password" 
                  onclick="AuthComponent.togglePasswordVisibility()" 
                  title="Exibir ou ocultar senha"
                >
                  👁️
                </button>
              </div>
            </div>

            <div class="auth-options-row">
              <label class="auth-remember-label">
                <input type="checkbox" id="auth-remember" class="auth-checkbox" />
                <span class="auth-checkbox-custom"></span>
                <span class="auth-remember-text">Lembrar meu acesso neste dispositivo</span>
              </label>
            </div>

            <button type="submit" class="auth-btn-submit" id="btn-submit-login">
              <span class="btn-text">Entrar no Sistema</span>
              <span class="btn-spinner" style="display:none;"></span>
            </button>
          </form>

          <div class="auth-footer">
            <span>🔒 Acesso restrito · validado no servidor</span>
          </div>
        </div>
      </div>
    `;

    // Atualiza estado de cooldown se houver
    this.checkCooldownUI();
  },

  checkCooldownUI() {
    const errorBox = document.getElementById('auth-error');
    const submitBtn = document.getElementById('btn-submit-login');
    const lockout = this.getLockoutRemainingSeconds();

    if (lockout > 0) {
      if (errorBox) {
        errorBox.textContent = `Acesso temporariamente bloqueado. Aguarde ${lockout}s.`;
        errorBox.style.display = 'block';
      }
      if (submitBtn) {
        submitBtn.disabled = true;
      }
      clearTimeout(this._cooldownTimer);
      this._cooldownTimer = setTimeout(() => this.checkCooldownUI(), 1000);
    } else {
      if (submitBtn) submitBtn.disabled = false;
      if (errorBox && errorBox.textContent.includes('bloqueado')) {
        errorBox.style.display = 'none';
      }
    }
  },

  togglePasswordVisibility() {
    const passInput = document.getElementById('auth-password');
    const toggleBtn = document.getElementById('btn-toggle-password');
    if (!passInput) return;

    if (passInput.type === 'password') {
      passInput.type = 'text';
      if (toggleBtn) toggleBtn.textContent = '🙈';
    } else {
      passInput.type = 'password';
      if (toggleBtn) toggleBtn.textContent = '👁️';
    }
  },


  async handleSubmit() {
    const userEl = document.getElementById('auth-username');
    const passEl = document.getElementById('auth-password');
    const remEl  = document.getElementById('auth-remember');
    const errBox = document.getElementById('auth-error');
    const btn    = document.getElementById('btn-submit-login');
    const box    = document.getElementById('auth-box');

    const username = userEl ? userEl.value : '';
    const password = passEl ? passEl.value : '';
    const remember = remEl ? remEl.checked : false;

    if (errBox) errBox.style.display = 'none';

    // Estado visual de loading no botão
    if (btn) {
      btn.disabled = true;
      const textSpan = btn.querySelector('.btn-text');
      const spinSpan = btn.querySelector('.btn-spinner');
      if (textSpan) textSpan.textContent = 'Autenticando...';
      if (spinSpan) spinSpan.style.display = 'inline-block';
    }

    try {
      const user = await this.login(username, password, remember);

      // Transição fluida de sucesso
      const overlay = document.getElementById('auth-overlay');
      if (overlay) {
        overlay.classList.add('auth-fade-out');
        setTimeout(() => {
          overlay.style.display = 'none';
          if (typeof App !== 'undefined' && App.onLoginSuccess) {
            App.onLoginSuccess(user);
          }
        }, 300);
      }
    } catch (err) {
      if (errBox) {
        errBox.textContent = err.message;
        errBox.style.display = 'block';
      }
      if (box) {
        box.classList.remove('auth-shake');
        void box.offsetWidth; // Força reflow para reiniciar animação
        box.classList.add('auth-shake');
      }
      if (passEl) {
        passEl.value = '';
        passEl.focus();
      }
    } finally {
      if (btn) {
        btn.disabled = this.getLockoutRemainingSeconds() > 0;
        const textSpan = btn.querySelector('.btn-text');
        const spinSpan = btn.querySelector('.btn-spinner');
        if (textSpan) textSpan.textContent = 'Entrar no Sistema';
        if (spinSpan) spinSpan.style.display = 'none';
      }
      this.checkCooldownUI();
    }
  }
};
