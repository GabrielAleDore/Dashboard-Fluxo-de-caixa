/**
 * GOOGLE APPS SCRIPT — API SEGURA DO FLUXO DE CAIXA (v3.1.0)
 * Condomínio Agrícola Familiar Bachinski — Gestão Financeira
 *
 * A partir da v3.1.0 TODA leitura e escrita de dados exige um token de sessão
 * assinado (HMAC-SHA256) emitido por este script após login. Usuários e hashes
 * de senha ficam em Script Properties — nunca no repositório nem no navegador.
 *
 * ─── IMPLANTAÇÃO ────────────────────────────────────────────────────────────
 * 1. Abra o projeto em script.google.com e substitua todo o Code.gs por este arquivo.
 * 2. Configure o ID da pasta do Drive: em "Configurações do projeto" > "Propriedades
 *    do script", crie a propriedade FOLDER_ID (recomendado) ou edite CONFIG.FOLDER_ID.
 * 3. Cadastre os usuários: edite as senhas em configurarUsuariosIniciais(), selecione
 *    essa função no editor e clique em "Executar". DEPOIS APAGUE AS SENHAS DO CÓDIGO.
 *    (Ou execute criarOuAtualizarUsuario(...) por qualquer outra função temporária.)
 * 4. "Implantar" > "Gerenciar implantações" > Editar > Versão: "Nova versão".
 *    Executar como: "Eu". Quem tem acesso: "Qualquer pessoa".
 *    (O acesso público ao endpoint é necessário para a SPA; a proteção agora é o token.)
 *
 * ─── ADMINISTRAÇÃO (executar pelo editor) ───────────────────────────────────
 *   listarUsuarios()                 — lista usuários cadastrados (sem hashes)
 *   removerUsuario('login')          — remove um usuário e invalida suas sessões
 *   revogarSessoes('login')          — desconecta um usuário de todos os dispositivos
 *   revogarTodasAsSessoes()          — troca o segredo de assinatura (desconecta todos)
 */

const CONFIG = {
  FOLDER_ID: 'SEU_FOLDER_ID_DO_GOOGLE_DRIVE_AQUI',
  AJUSTES_FILE_NAME: 'ajustes_financeiros.json',
  SESSION_HOURS: 12,          // sessão comum
  REMEMBER_DAYS: 30,          // "Lembrar meu acesso neste dispositivo"
  MAX_FAILED_ATTEMPTS: 5,     // falhas seguidas antes do bloqueio
  LOCKOUT_SECONDS: 300,       // duração do bloqueio por usuário
  HASH_ITERATIONS: 3000,      // PBKDF2-HMAC-SHA256
  MIN_PASSWORD_LENGTH: 10,
  MAX_BODY_BYTES: 100000,
  MAX_MANUAL_ENTRIES: 2000,
  MAX_DATE_OVERRIDES: 10000,
  MAX_AUDIT_ENTRIES: 500
};

const API_VERSION = '3.1.0';
const ROLES = ['admin', 'user', 'viewer'];
const WRITE_ROLES = ['admin', 'user'];
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const USERNAME_PATTERN = /^[a-z0-9._-]{1,64}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PLACEHOLDER_PASSWORD = 'DEFINA_UMA_SENHA_FORTE';

// ════════════════════════════════════════════════════════════════════════════
// ENDPOINTS
// ════════════════════════════════════════════════════════════════════════════

/**
 * GET público: apenas verificação de saúde. Não retorna nenhum dado financeiro.
 */
function doGet() {
  return json_({ status: 'ok', service: 'fluxo-caixa-api', version: API_VERSION });
}

/**
 * POST: roteador de ações. Corpo JSON (Content-Type text/plain para evitar preflight CORS):
 *   { action: string, token?: string, payload?: object }
 */
function doPost(e) {
  let action = null;
  try {
    const request = parseRequest_(e);
    action = request.action;

    const handler = ACTIONS[action];
    if (!handler) throw apiError_('BAD_REQUEST', 'Ação não reconhecida.');

    const payload = (request.payload && typeof request.payload === 'object') ? request.payload : {};
    let result;

    if (handler.public) {
      result = handler.run(payload);
    } else {
      const user = verifyToken_(request.token);
      if (handler.write && WRITE_ROLES.indexOf(user.role) === -1) {
        throw apiError_('FORBIDDEN', 'Seu perfil não tem permissão para alterar dados.');
      }
      result = handler.run(payload, user);
    }

    return json_(Object.assign({ status: 'success', action: action }, result));
  } catch (err) {
    return json_(errorBody_(err, action));
  }
}

const ACTIONS = {
  LOGIN: { public: true, run: login_ },
  GET_DATA: { run: getData_ },
  SAVE_DATE_OVERRIDE: { write: true, run: saveDateOverride_ },
  ADD_MANUAL_ENTRY: { write: true, run: addManualEntry_ },
  DELETE_MANUAL_ENTRY: { write: true, run: deleteManualEntry_ }
};

// ════════════════════════════════════════════════════════════════════════════
// AÇÕES
// ════════════════════════════════════════════════════════════════════════════

function login_(payload) {
  const username = String(payload.username || '').trim().toLowerCase();
  const password = String(payload.password || '');
  const remember = payload.remember === true;

  if (!username || !password) {
    throw apiError_('BAD_REQUEST', 'Por favor, informe seu usuário e senha.');
  }
  if (!USERNAME_PATTERN.test(username) || password.length > 256) {
    // Mesmo tratamento de credencial inválida, sem revelar o motivo
    failLogin_('invalid');
  }

  assertNotLocked_(username);

  const users = loadUsers_();
  const user = Object.prototype.hasOwnProperty.call(users, username) ? users[username] : null;

  // Calcula o hash mesmo para usuários inexistentes (tempo de resposta uniforme)
  const salt = user ? user.salt : 'usuario-inexistente';
  const iterations = user ? user.iterations : CONFIG.HASH_ITERATIONS;
  const computed = hashPassword_(password, salt, iterations);

  if (!user || !safeEqual_(computed, user.hash)) {
    failLogin_(username);
  }

  clearFailures_(username);

  const expiresAt = Date.now() + (remember
    ? CONFIG.REMEMBER_DAYS * 24 * 3600 * 1000
    : CONFIG.SESSION_HOURS * 3600 * 1000);

  return {
    token: issueToken_(user, expiresAt),
    expiresAt: expiresAt,
    user: publicUser_(user)
  };
}

function getData_(payload, user) {
  const folder = DriveApp.getFolderById(getFolderId_());
  const latestFile = findLatestCsv_(folder);

  // Leitura dos bytes do CSV em ISO-8859-1 para preservar acentuações e caracteres BR
  const csvData = latestFile.getBlob().getDataAsString('ISO-8859-1');
  const ajustes = readAjustes_(folder, false);

  return {
    fileName: latestFile.getName(),
    lastModified: latestFile.getLastUpdated().toISOString(),
    csvData: csvData,
    dateOverrides: ajustes.data.dateOverrides,
    manualEntries: ajustes.data.manualEntries,
    user: publicUser_(user)
  };
}

function saveDateOverride_(payload, user) {
  const id = requireId_(payload.id);
  const newDate = requireDate_(payload.newDate, 'Nova data de vencimento');

  return withLock_(function () {
    const ajustes = readAjustes_(DriveApp.getFolderById(getFolderId_()), true);
    const overrides = ajustes.data.dateOverrides;

    if (!Object.prototype.hasOwnProperty.call(overrides, id) &&
        Object.keys(overrides).length >= CONFIG.MAX_DATE_OVERRIDES) {
      throw apiError_('BAD_REQUEST', 'Limite de reprogramações atingido.');
    }

    overrides[id] = newDate;
    audit_(ajustes.data, user, 'SAVE_DATE_OVERRIDE', id, newDate);
    writeAjustes_(ajustes.file, ajustes.data);

    return {
      message: 'Data de vencimento atualizada com sucesso.',
      dateOverrides: overrides
    };
  });
}

function addManualEntry_(payload, user) {
  const entry = sanitizeManualEntry_(payload);

  return withLock_(function () {
    const ajustes = readAjustes_(DriveApp.getFolderById(getFolderId_()), true);
    const entries = ajustes.data.manualEntries;

    if (entries.length >= CONFIG.MAX_MANUAL_ENTRIES) {
      throw apiError_('BAD_REQUEST', 'Limite de lançamentos manuais atingido.');
    }
    if (entries.some(function (e) { return e.id === entry.id; })) {
      throw apiError_('BAD_REQUEST', 'Já existe um lançamento com este identificador.');
    }

    entry.createdBy = user.username;
    entry.createdAt = new Date().toISOString();
    entries.push(entry);
    audit_(ajustes.data, user, 'ADD_MANUAL_ENTRY', entry.id, entry.vencimento);
    writeAjustes_(ajustes.file, ajustes.data);

    return { message: 'Lançamento manual incluído com sucesso.', entry: entry };
  });
}

function deleteManualEntry_(payload, user) {
  const id = requireId_(payload.id);

  return withLock_(function () {
    const ajustes = readAjustes_(DriveApp.getFolderById(getFolderId_()), true);
    const before = ajustes.data.manualEntries.length;

    ajustes.data.manualEntries = ajustes.data.manualEntries.filter(function (e) {
      return e.id !== id;
    });
    if (ajustes.data.manualEntries.length === before) {
      throw apiError_('NOT_FOUND', 'Lançamento manual não encontrado.');
    }
    delete ajustes.data.dateOverrides[id];

    audit_(ajustes.data, user, 'DELETE_MANUAL_ENTRY', id, null);
    writeAjustes_(ajustes.file, ajustes.data);

    return { message: 'Lançamento manual excluído com sucesso.', id: id };
  });
}

// ════════════════════════════════════════════════════════════════════════════
// VALIDAÇÃO DE ENTRADA
// ════════════════════════════════════════════════════════════════════════════

function requireId_(value) {
  const id = String(value || '');
  if (!ID_PATTERN.test(id)) throw apiError_('BAD_REQUEST', 'Identificador inválido.');
  return id;
}

function requireDate_(value, label) {
  const str = String(value || '');
  if (!DATE_PATTERN.test(str)) throw apiError_('BAD_REQUEST', label + ' inválida.');
  const parts = str.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  if (d.getFullYear() !== parts[0] || d.getMonth() !== parts[1] - 1 || d.getDate() !== parts[2] ||
      parts[0] < 2000 || parts[0] > 2099) {
    throw apiError_('BAD_REQUEST', label + ' inválida.');
  }
  return str;
}

function cleanText_(value, maxLength) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function cleanAmount_(value) {
  const n = Number(value);
  if (!isFinite(n) || n < 0 || n > 1e10) throw apiError_('BAD_REQUEST', 'Valor inválido.');
  return Math.round(n * 100) / 100;
}

/**
 * Monta o lançamento manual apenas com campos conhecidos (whitelist),
 * descartando qualquer propriedade extra enviada pelo cliente.
 */
function sanitizeManualEntry_(p) {
  const entrada = cleanAmount_(p.entrada || 0);
  const saida = cleanAmount_(p.saida || 0);
  if ((entrada > 0) === (saida > 0)) {
    throw apiError_('BAD_REQUEST', 'Informe um valor de entrada OU de saída maior que zero.');
  }

  const id = requireId_(p.id);
  const vencimento = requireDate_(p.vencimento, 'Data de vencimento');
  const emissao = p.emissao ? requireDate_(p.emissao, 'Data de emissão') : vencimento;
  const credor = cleanText_(p.credor, 150);
  if (!credor) throw apiError_('BAD_REQUEST', 'Favorecido / credor é obrigatório.');

  return {
    id: id,
    parcela: cleanText_(p.parcela, 60) || 'MANUAL',
    emissao: emissao,
    vencimento: vencimento,
    credor: credor,
    historico: cleanText_(p.historico, 300),
    entrada: entrada,
    saida: saida,
    saldo: 0,
    liquido: Math.round((entrada - saida) * 100) / 100,
    isManual: true
  };
}

// ════════════════════════════════════════════════════════════════════════════
// ARQUIVOS NO DRIVE
// ════════════════════════════════════════════════════════════════════════════

function getFolderId_() {
  const fromProps = PropertiesService.getScriptProperties().getProperty('FOLDER_ID');
  const id = fromProps || CONFIG.FOLDER_ID;
  if (!id || id === 'SEU_FOLDER_ID_DO_GOOGLE_DRIVE_AQUI') {
    throw apiError_('SERVER_ERROR', 'FOLDER_ID não configurado no Google Apps Script.');
  }
  return id;
}

function findLatestCsv_(folder) {
  const files = folder.getFiles();
  let latestFile = null;
  let latestUpdated = new Date(0);

  while (files.hasNext()) {
    const file = files.next();
    if (!file.isTrashed() && file.getName().toLowerCase().endsWith('.csv')) {
      const updated = file.getLastUpdated();
      if (updated > latestUpdated) {
        latestUpdated = updated;
        latestFile = file;
      }
    }
  }

  if (!latestFile) throw apiError_('SERVER_ERROR', 'Nenhum arquivo .csv encontrado na pasta informada.');
  return latestFile;
}

/**
 * Lê ajustes_financeiros.json. Só cria o arquivo quando createIfMissing=true
 * (escritas, sempre dentro do lock), evitando arquivos duplicados por corrida.
 */
function readAjustes_(folder, createIfMissing) {
  const empty = { dateOverrides: {}, manualEntries: [], auditLog: [] };
  const files = folder.getFilesByName(CONFIG.AJUSTES_FILE_NAME);

  if (!files.hasNext()) {
    if (!createIfMissing) return { file: null, data: empty };
    const created = folder.createFile(CONFIG.AJUSTES_FILE_NAME, JSON.stringify(empty, null, 2), MimeType.PLAIN_TEXT);
    return { file: created, data: empty };
  }

  const file = files.next();
  let parsed = {};
  try {
    parsed = JSON.parse(file.getBlob().getDataAsString('UTF-8')) || {};
  } catch (e) {
    // Arquivo corrompido: não sobrescreve silenciosamente em escritas
    if (createIfMissing) throw apiError_('SERVER_ERROR', 'Arquivo de ajustes corrompido. Verifique ' + CONFIG.AJUSTES_FILE_NAME + ' no Drive.');
    parsed = {};
  }

  return {
    file: file,
    data: {
      dateOverrides: (parsed.dateOverrides && typeof parsed.dateOverrides === 'object') ? parsed.dateOverrides : {},
      manualEntries: Array.isArray(parsed.manualEntries) ? parsed.manualEntries : [],
      auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : []
    }
  };
}

function writeAjustes_(file, data) {
  file.setContent(JSON.stringify(data, null, 2));
}

function audit_(data, user, action, id, detail) {
  data.auditLog.push({ at: new Date().toISOString(), user: user.username, action: action, id: id, detail: detail });
  if (data.auditLog.length > CONFIG.MAX_AUDIT_ENTRIES) {
    data.auditLog = data.auditLog.slice(-CONFIG.MAX_AUDIT_ENTRIES);
  }
}

/**
 * Serializa escritas concorrentes (evita que dois salvamentos simultâneos se sobrescrevam)
 */
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    throw apiError_('BUSY', 'Servidor ocupado salvando outra alteração. Tente novamente.');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// ════════════════════════════════════════════════════════════════════════════
// AUTENTICAÇÃO: SENHAS, TOKENS E LIMITE DE TENTATIVAS
// ════════════════════════════════════════════════════════════════════════════

function props_() {
  return PropertiesService.getScriptProperties();
}

function loadUsers_() {
  const raw = props_().getProperty('USERS');
  return raw ? JSON.parse(raw) : {};
}

function saveUsers_(users) {
  props_().setProperty('USERS', JSON.stringify(users));
}

function publicUser_(user) {
  return { username: user.username, displayName: user.displayName, role: user.role };
}

function toBytes_(str) {
  return Utilities.newBlob(String(str)).getBytes();
}

/**
 * PBKDF2-HMAC-SHA256 (um bloco de 32 bytes), retornado em base64.
 */
function hashPassword_(password, salt, iterations) {
  const key = toBytes_(password);
  let u = Utilities.computeHmacSignature(
    Utilities.MacAlgorithm.HMAC_SHA_256, toBytes_(salt).concat([0, 0, 0, 1]), key);
  const out = u.slice();
  for (let i = 1; i < iterations; i++) {
    u = Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_256, u, key);
    for (let j = 0; j < out.length; j++) out[j] ^= u[j];
  }
  return Utilities.base64Encode(out);
}

function safeEqual_(a, b) {
  a = String(a);
  b = String(b);
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function getTokenSecret_() {
  let secret = props_().getProperty('TOKEN_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
    props_().setProperty('TOKEN_SECRET', secret);
  }
  return secret;
}

function b64url_(bytesOrString) {
  return Utilities.base64EncodeWebSafe(bytesOrString).replace(/=+$/, '');
}

function sign_(data) {
  return b64url_(Utilities.computeHmacSha256Signature(data, getTokenSecret_()));
}

/**
 * Token: base64url(payload JSON) + "." + base64url(HMAC-SHA256(payload))
 * O campo "v" (tokenVersion) permite revogar sessões de um usuário.
 */
function issueToken_(user, expiresAt) {
  const payload = {
    u: user.username,
    n: user.displayName,
    r: user.role,
    v: user.tokenVersion || 0,
    exp: expiresAt
  };
  const body = b64url_(toBytes_(JSON.stringify(payload)));
  return body + '.' + sign_(body);
}

function verifyToken_(token) {
  const unauthorized = apiError_('UNAUTHORIZED', 'Sessão inválida ou expirada. Faça login novamente.');
  if (typeof token !== 'string' || token.length > 2048) throw unauthorized;

  const parts = token.split('.');
  if (parts.length !== 2 || !safeEqual_(sign_(parts[0]), parts[1])) throw unauthorized;

  let payload;
  try {
    const padded = parts[0] + '==='.slice((parts[0].length + 3) % 4);
    payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString('UTF-8'));
  } catch (e) {
    throw unauthorized;
  }

  if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now()) throw unauthorized;

  const users = loadUsers_();
  const user = Object.prototype.hasOwnProperty.call(users, payload.u) ? users[payload.u] : null;
  if (!user || (user.tokenVersion || 0) !== payload.v) throw unauthorized;

  return user;
}

function assertNotLocked_(username) {
  const until = Number(CacheService.getScriptCache().get('lock:' + username) || 0);
  const remaining = Math.ceil((until - Date.now()) / 1000);
  if (remaining > 0) {
    throw apiError_('RATE_LIMITED', 'Muitas tentativas incorretas. Aguarde ' + remaining + ' segundos.', { retryAfter: remaining });
  }
}

function failLogin_(username) {
  const cache = CacheService.getScriptCache();
  const key = 'fail:' + username;
  const count = Number(cache.get(key) || 0) + 1;

  Utilities.sleep(400); // desacelera tentativas automatizadas

  if (count >= CONFIG.MAX_FAILED_ATTEMPTS) {
    cache.put('lock:' + username, String(Date.now() + CONFIG.LOCKOUT_SECONDS * 1000), CONFIG.LOCKOUT_SECONDS);
    cache.remove(key);
    throw apiError_('RATE_LIMITED',
      'Muitas tentativas incorretas. Aguarde ' + CONFIG.LOCKOUT_SECONDS + ' segundos.',
      { retryAfter: CONFIG.LOCKOUT_SECONDS });
  }

  cache.put(key, String(count), 900);
  throw apiError_('INVALID_CREDENTIALS', 'Usuário ou senha inválidos.');
}

function clearFailures_(username) {
  const cache = CacheService.getScriptCache();
  cache.remove('fail:' + username);
  cache.remove('lock:' + username);
}

// ════════════════════════════════════════════════════════════════════════════
// INFRAESTRUTURA
// ════════════════════════════════════════════════════════════════════════════

function apiError_(code, message, extra) {
  const err = new Error(message);
  err.apiCode = code;
  err.extra = extra || null;
  return err;
}

function errorBody_(err, action) {
  if (err && err.apiCode) {
    return Object.assign({ status: 'error', code: err.apiCode, message: err.message }, err.extra || {});
  }
  // Erros inesperados: registra detalhes no log do Apps Script e responde de forma genérica
  console.error('Erro inesperado na ação ' + action + ': ' + (err && err.stack ? err.stack : err));
  return { status: 'error', code: 'SERVER_ERROR', message: 'Erro interno no servidor. Tente novamente mais tarde.' };
}

function parseRequest_(e) {
  if (!e || !e.postData || !e.postData.contents) {
    throw apiError_('BAD_REQUEST', 'Requisição sem conteúdo.');
  }
  if (e.postData.contents.length > CONFIG.MAX_BODY_BYTES) {
    throw apiError_('BAD_REQUEST', 'Requisição muito grande.');
  }
  try {
    const parsed = JSON.parse(e.postData.contents);
    if (!parsed || typeof parsed !== 'object' || typeof parsed.action !== 'string') throw new Error();
    return parsed;
  } catch (err) {
    throw apiError_('BAD_REQUEST', 'JSON da requisição inválido.');
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ════════════════════════════════════════════════════════════════════════════
// ADMINISTRAÇÃO DE USUÁRIOS (executar manualmente pelo editor do Apps Script)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Edite as senhas abaixo, execute esta função UMA vez pelo editor e depois
 * volte as senhas para o texto padrão (não deixe senhas reais salvas no código).
 */
function configurarUsuariosIniciais() {
  criarOuAtualizarUsuario('gabriel.dore', PLACEHOLDER_PASSWORD, 'Gabriel Doré', 'admin');
  criarOuAtualizarUsuario('flavio.dore', PLACEHOLDER_PASSWORD, 'Flavio Doré', 'user');
}

function criarOuAtualizarUsuario(username, senha, nomeExibicao, papel) {
  const login = String(username || '').trim().toLowerCase();
  const role = papel || 'user';

  if (!USERNAME_PATTERN.test(login)) {
    throw new Error('Login inválido: use apenas letras minúsculas, números, ponto, hífen ou sublinhado.');
  }
  if (ROLES.indexOf(role) === -1) {
    throw new Error('Papel inválido. Use: ' + ROLES.join(', '));
  }
  if (!senha || senha === PLACEHOLDER_PASSWORD || String(senha).length < CONFIG.MIN_PASSWORD_LENGTH) {
    throw new Error('Defina uma senha real com pelo menos ' + CONFIG.MIN_PASSWORD_LENGTH + ' caracteres para "' + login + '".');
  }

  const users = loadUsers_();
  const existing = users[login];
  const salt = Utilities.getUuid();
  const now = new Date().toISOString();

  users[login] = {
    username: login,
    displayName: String(nomeExibicao || login).trim(),
    role: role,
    salt: salt,
    iterations: CONFIG.HASH_ITERATIONS,
    hash: hashPassword_(String(senha), salt, CONFIG.HASH_ITERATIONS),
    // Trocar a senha invalida todas as sessões anteriores do usuário
    tokenVersion: existing ? (existing.tokenVersion || 0) + 1 : 0,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now
  };

  saveUsers_(users);
  console.log((existing ? 'Usuário atualizado: ' : 'Usuário criado: ') + login + ' (' + role + ')');
}

function removerUsuario(username) {
  const login = String(username || '').trim().toLowerCase();
  const users = loadUsers_();
  if (!users[login]) throw new Error('Usuário não encontrado: ' + login);
  delete users[login];
  saveUsers_(users);
  console.log('Usuário removido: ' + login);
}

function listarUsuarios() {
  const users = loadUsers_();
  const lista = Object.keys(users).map(function (k) {
    const u = users[k];
    return u.username + ' | ' + u.displayName + ' | ' + u.role + ' | atualizado em ' + u.updatedAt;
  });
  console.log(lista.length ? lista.join('\n') : 'Nenhum usuário cadastrado.');
  return lista;
}

function revogarSessoes(username) {
  const login = String(username || '').trim().toLowerCase();
  const users = loadUsers_();
  if (!users[login]) throw new Error('Usuário não encontrado: ' + login);
  users[login].tokenVersion = (users[login].tokenVersion || 0) + 1;
  saveUsers_(users);
  console.log('Sessões revogadas para: ' + login);
}

function revogarTodasAsSessoes() {
  props_().deleteProperty('TOKEN_SECRET');
  getTokenSecret_();
  console.log('Segredo de assinatura renovado: todas as sessões foram encerradas.');
}
