/**
 * UTILS MODULE
 * Funções utilitárias de formatação, conversão e parsing
 */

const Utils = {
  // Formata valor como moeda brasileira (BRL)
  fmt(v) {
    if (v === undefined || v === null || isNaN(v)) return 'R$ 0,00';
    return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });
  },

  // Formata valor compacto (K / M) para eixos de gráficos e rótulos
  fmtK(v) {
    const a = Math.abs(v);
    if (a >= 1e6) return (v / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'M';
    if (a >= 1e3) return (v / 1e3).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) + 'K';
    return v.toLocaleString('pt-BR', { minimumFractionDigits: 0 });
  },

  // Escapa caracteres especiais para inserção segura em HTML e atributos
  escapeHtml(str) {
    if (str === undefined || str === null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  // Valida identificadores de registro usados em handlers inline (onclick="...('id')").
  // Atenção: escapeHtml NÃO protege contexto JavaScript dentro de atributos, pois o
  // navegador decodifica &#39; de volta para ' antes de executar o handler.
  isSafeId(id) {
    return typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);
  },

  // Converte string para número (suporta formato BR 1.000,00 e formato US 1000.00)
  parseNum(s) {
    if (s === undefined || s === null || s === '') return 0;
    s = String(s).trim();
    // Padrão de milhar brasileiro sem decimais (ex: 1.000 ou 10.000 ou 1.234.567)
    if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
      return parseFloat(s.replace(/\./g, '')) || 0;
    }
    // Formato numérico simples padrão US (ex: 1000 ou 1000.50)
    if (/^-?\d+(\.\d+)?$/.test(s)) return parseFloat(s);
    // Formato brasileiro padrão com decimais (ex: 1.000,50 ou 50,20)
    return parseFloat(s.replace(/\./g, '').replace(',', '.')) || 0;
  },

  // Converte string para Date (suporta YYYY-MM-DD e DD/MM/YYYY) com meio-dia local para neutralizar timezone
  parseDate(s) {
    if (!s) return null;
    s = String(s).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
      const [y, m, d] = s.split('-');
      return new Date(Number(y), Number(m) - 1, Number(d), 12, 0, 0);
    }
    if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) {
      const [d, m, y] = s.split('/');
      return new Date(Number(y), Number(m) - 1, Number(d), 12, 0, 0);
    }
    return null;
  },

  // Formata objeto Date para DD/MM/YYYY
  formatDateBR(d) {
    return d ? d.toLocaleDateString('pt-BR') : '';
  },

  // Formata objeto Date para DD/MM
  formatShortDate(d) {
    return d ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';
  },

  // Converte Date para string de input date (YYYY-MM-DD) usando data local
  toInputDate(d) {
    if (!d || !(d instanceof Date) || isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  },

  // Converte código Hexadecimal para formato RGBA com opacidade
  hexToRgba(hex, alpha) {
    let c = (hex || '#3498DB').replace('#', '').trim();
    if (c.length === 3) c = c.split('').map(x => x + x).join('');
    const num = parseInt(c, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  },

  // Valida se a string é uma data válida completa para filtro (YYYY-MM-DD com ano entre 2000 e 2099, ou vazia)
  isValidDateInput(s) {
    if (!s || String(s).trim() === '') return true;
    const str = String(s).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
    const y = parseInt(str.slice(0, 4), 10);
    return y >= 2000 && y <= 2099;
  },

  // Formata sequência de dígitos de centavos para moeda brasileira sem símbolo (ex: '1' -> '0,01', '11' -> '0,11', '111' -> '1,11')
  formatCentsToBRL(digits) {
    const cleanDigits = String(digits || '').replace(/\D/g, '');
    if (!cleanDigits || cleanDigits === '0') return '0,00';
    const centsNum = parseInt(cleanDigits, 10);
    const floatVal = centsNum / 100;
    return floatVal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },

  // Converte valor formatado em BRL (ex: "10.000,00") de volta para float (10000)
  parseCurrencyInput(s) {
    if (!s) return 0;
    const clean = String(s).replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '');
    return parseFloat(clean) || 0;
  }
};

