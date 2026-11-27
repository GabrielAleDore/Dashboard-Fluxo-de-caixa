/**
 * API MODULE
 * Cliente único do backend Google Apps Script. Todas as chamadas usam POST com
 * Content-Type text/plain (evita preflight CORS) e enviam o token de sessão no corpo.
 */

const Api = {
  /**
   * Executa uma ação no backend.
   * @param {string} action  Nome da ação (LOGIN, GET_DATA, SAVE_DATE_OVERRIDE...)
   * @param {object} payload Dados da ação
   * @param {{ auth?: boolean }} options auth=false para ações públicas (login)
   * @returns {Promise<object>} Corpo JSON de sucesso
   * @throws {ApiError} com .code (UNAUTHORIZED, FORBIDDEN, RATE_LIMITED, NETWORK...)
   */
  async call(action, payload = {}, { auth = true } = {}) {
    const body = { action, payload };

    if (auth) {
      const token = AuthComponent.getToken();
      if (!token) {
        AuthComponent.handleSessionExpired();
        throw new ApiError('UNAUTHORIZED', 'Sessão expirada. Faça login novamente.');
      }
      body.token = token;
    }

    let response;
    try {
      response = await fetch(State.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
        cache: 'no-store',
        redirect: 'follow',
        credentials: 'omit'
      });
    } catch (err) {
      throw new ApiError('NETWORK', 'Não foi possível conectar ao servidor. Verifique sua conexão.');
    }

    if (!response.ok) {
      throw new ApiError('NETWORK', `Falha na requisição HTTP: ${response.status}`);
    }

    let json;
    try {
      json = await response.json();
    } catch (err) {
      throw new ApiError('SERVER_ERROR', 'Resposta inválida do servidor.');
    }

    if (json.status !== 'success') {
      const error = new ApiError(json.code || 'SERVER_ERROR', json.message || 'Erro retornado pelo servidor.', json);
      if (auth && error.code === 'UNAUTHORIZED') {
        AuthComponent.handleSessionExpired();
      }
      throw error;
    }

    return json;
  }
};

class ApiError extends Error {
  constructor(code, message, details = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
  }
}
