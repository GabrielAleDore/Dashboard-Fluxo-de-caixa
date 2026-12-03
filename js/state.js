/**
 * STATE MODULE
 * Centraliza o estado compartilhado da aplicação
 */

const State = {
  version: '3.1.0',
  currentUser: null,
  allData: [],
  filteredData: [],

  // Endpoint do Google Apps Script. É público, mas desde a v3.1.0 toda leitura e
  // escrita exige token de sessão assinado pelo servidor (ver google-apps-script/Code.gs).
  apiUrl: 'https://script.google.com/macros/s/AKfycbztVXzgu6RjW63C34cd8KmhWxEmH7Pmc647t95TlwSrDZrJFK9nNLtyLwN3h0lpHfah0Q/exec',

  // Metadados de integração com o Google Drive e saúde do arquivo
  fileMetadata: {
    fileName: null,
    lastModified: null,
    isOutdated: false,
    daysLag: 0,
    hoursLag: 0,
    syncStatus: 'idle', // 'idle' | 'loading' | 'success' | 'error'
    isForced: false,
    errorMessage: null
  },

  // Ajustes persistidos colaborativamente no Google Drive
  dateOverrides: {},   // { [recordId: string]: 'YYYY-MM-DD' }
  manualEntries: [],   // Array de novos lançamentos manuais

  // Movimentações inativadas/ignoradas manualmente pelo usuário na sessão
  ignoredMovementIds: new Set(),

  isIgnored(id) {
    return this.ignoredMovementIds.has(id);
  },

  toggleIgnored(id) {
    if (this.ignoredMovementIds.has(id)) {
      this.ignoredMovementIds.delete(id);
    } else {
      this.ignoredMovementIds.add(id);
    }
  },

  clearIgnored(tipo = null) {
    if (!tipo) {
      this.ignoredMovementIds.clear();
      return;
    }
    this.allData.forEach(r => {
      if (tipo === 'receber' && r.entrada > 0) this.ignoredMovementIds.delete(r.id);
      if (tipo === 'pagar' && r.saida > 0) this.ignoredMovementIds.delete(r.id);
    });
  },

  getActiveData(records) {
    if (!records) return [];
    if (this.ignoredMovementIds.size === 0) return records;
    return records.filter(r => !this.ignoredMovementIds.has(r.id));
  },

  // Filtros ativos
  dateFrom: null,
  dateTo: null,
  selectedCredor: '',
  selectedAlertFilter: null, // 'vencido' | 'hoje' | '7d' | '30d' | null
  selectedDay: null,          // 'YYYY-MM-DD' | null (dia selecionado na tabela de saldos)

  // Cores personalizáveis e tema (persistidos no localStorage)
  theme: localStorage.getItem('fc_theme') || 'dark', // 'dark' | 'light'
  chartColunasColor: localStorage.getItem('fc_colunas_color') || '#E74C3C',

  // Instâncias dos gráficos Chart.js
  chartColunasInstance: null
};
