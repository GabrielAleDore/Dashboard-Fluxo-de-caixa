# Changelog

Todas as alterações notáveis neste projeto serão documentadas neste arquivo.

O formato é baseado no [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/)
e este projeto adere ao [Versionamento Semântico (SemVer)](https://semver.org/lang/pt-BR/).

## [3.1.0] - 2026-11-27

> ⚠️ **Atualização incompatível com a v2.8**: o front-end e o Google Apps Script precisam ser publicados juntos, e os usuários precisam ser recadastrados no Apps Script (ver `DOCUMENTACAO_TECNICA.md`, seção 9).

### Segurança
- **Autenticação movida para o servidor (Google Apps Script)**:
  - O login agora é validado pelo `Code.gs`, que emite um token de sessão assinado com HMAC-SHA256 (12 horas, ou 30 dias com *"Lembrar meu acesso"*).
  - **Toda** leitura e escrita de dados exige token válido. Antes, a URL do Web App entregava o CSV completo a qualquer pessoa e aceitava gravações anônimas.
  - O `doGet` público passou a responder apenas uma verificação de saúde, sem dados financeiros.
  - Senhas armazenadas com PBKDF2-HMAC-SHA256 (3.000 iterações, sal aleatório por usuário) em *Script Properties*, fora do repositório e do navegador.
  - Bloqueio de 5 minutos após 5 tentativas incorretas, aplicado no servidor por usuário (antes era em `sessionStorage` e podia ser contornado).
  - Revogação de sessões: trocar a senha invalida os tokens antigos do usuário; `revogarTodasAsSessoes()` desconecta todos.
  - Novo perfil `viewer` (somente leitura), além de `admin` e `user`.
- **Removidos do repositório** `js/auth-config.js` (hashes e senha inicial em texto) e `scripts/criar_usuario.js`. Usuários agora são gerenciados por funções no editor do Apps Script.
- **Correção de XSS armazenado** no combobox de credores (`HeaderComponent.renderDropdown`): nomes de credor e termo de busca passaram a ser escapados.
- **Correção de injeção via `onclick` inline**: `escapeHtml` não protege strings JavaScript dentro de atributos. IDs de registros agora são validados (`Utils.isSafeId`) no cliente e no servidor antes de entrar em handlers inline.
- **Validação de entrada no servidor**: lançamentos manuais aceitam apenas campos conhecidos, com datas, valores e tamanhos de texto validados. Erros inesperados não expõem detalhes internos.
- **Content-Security-Policy** restringindo origens de scripts, estilos, fontes e conexões, e **Subresource Integrity (SRI)** nas bibliotecas do CDN (Chart.js, ChartDataLabels, PapaParse).

### Corrigido
- **Gravações concorrentes**: escritas em `ajustes_financeiros.json` agora usam `LockService`, então dois salvamentos simultâneos não se sobrescrevem mais.
- **Leitura não cria mais arquivos**: carregar os dados não cria mais `ajustes_financeiros.json`, evitando duplicatas por corrida.
- **Rollback em recusas do servidor**: se o servidor recusar uma reprogramação, inclusão ou exclusão, a alteração otimista é desfeita na tela, em vez de ficar só em memória.

### Adicionado
- **Trilha de auditoria** (`auditLog` em `ajustes_financeiros.json`): registra quem incluiu, reprogramou ou excluiu cada lançamento (últimos 500 eventos). Lançamentos manuais passam a registrar `createdBy` e `createdAt`.
- **Módulo `js/api.js`**: cliente único do backend com tratamento padronizado de erros (`ApiError`) e retorno automático ao login quando a sessão expira.

---

## [2.8.0] - 2026-10-15

### Adicionado
- **Módulo de Autenticação Sem Banco de Dados**:
  - Implementado sistema de proteção de acesso client-side via `AuthConfig` (`js/auth-config.js`) e `AuthComponent` (`js/components/auth.js`).
  - Hashing criptográfico robusto com sal de aplicação (`bachinski-agro-2026-auth-salt`) via WebCrypto nativo (`crypto.subtle.digest('SHA-256')`).
  - Proteção anti-força bruta: bloqueio automático temporário (cooldown de 30s) após 5 tentativas consecutivas incorretas.
  - Persistência inteligente:
    - Com *"Lembrar meu acesso neste dispositivo"* marcado: sessão persistida em `localStorage`.
    - Desmarcado: sessão volátil em `sessionStorage` (encerra ao fechar a aba/janela).
  - Bloqueio completo da API do Google Drive: nenhum dado financeiro é requisitado ou mantido em memória antes de uma autenticação válida.
  - Botão de logout visual (`"🚪 Sair"`) integrado no `HeaderComponent`.
- **Interface Agro Dark Glassmorphism para Login (`css/auth.css`)**:
  - Design temático com glassmorphism, gradientes e identidade visual do Condomínio Bachinski.
  - Alternador interativo de visibilidade de senha (`👁️` / `🙈`) acessível por teclado.
  - Animação de tremor horizontal (*shake*) e alerta contextual em caso de erro de credenciais.
  - Layout totalmente responsivo para desktop e dispositivos móveis.
- **Ferramenta de Linha de Comando para o Administrador (`scripts/criar_usuario.js`)**:
  - Script utilitário em Node.js com paridade criptográfica para cadastrar novos usuários e gerar o bloco de configuração pronto para colar em `js/auth-config.js`.

---

## [2.7.2] - 2026-10-15

### Corrigido & Aprimorado
- **Correção da Lógica das Faixas de Alertas de Vencimento**:
  - Eliminada sobreposição temporal: títulos com vencimento em "Hoje" (D+0) não são mais duplicados dentro dos "Próximos 7 dias".
  - Faixas estritamente exclusivas padronizadas por comparação determinística de data `YYYY-MM-DD`:
    - `🔴 Vencidos`: anteriores a hoje (`< hoje`).
    - `🟡 Vence Hoje`: data de hoje (D+0).
    - `🔵 Próximos 7 dias`: D+1 a D+7 (iniciando em amanhã).
    - `🟢 Próximos 30 dias`: D+8 a D+30.
- **Proteção contra Falha por Valor Nulo no Reset de Filtros**:
  - Adicionado `.filter(Boolean)` no mapeamento de datas em `App.resetFilters()`, prevenindo que registros com data nula ou corrompida quebrem a chamada do calendário.
- **Prevenção de XSS e Quebra de Atributos HTML**:
  - Implementado `Utils.escapeHtml()` com sanitização estrita de caracteres (`&`, `<`, `>`, `"`, `'`).
  - Aplicada proteção em todas as renderizações de tabelas, modais e títulos em `TableComponent`.
  - Mensagens de Toast em `App.showToast()` atualizadas para uso seguro de `textContent`.
- **Desambiguação e Robustez no Parser Numérico Brasileiro**:
  - `Utils.parseNum()` agora reconhece corretamente formatos de milhar brasileiro sem decimais (ex: `"1.000"` agora converte para `1000` em vez de `1`).
- **Sincronização e Higienização de Ponto de Entrada**:
  - `dashboard.html` atualizado para espelho idêntico de `index.html` com versionamento e cache `?v=2.7.2`.
- **Redimensionamento Interativo da Altura do Gráfico**:
  - Implementado listener de ponteiro (`pointerdown`, `pointermove`, `pointerup`) na barra inferior `.chart-drag-handle`, permitindo redimensionar a altura do painel entre 220px e 600px com ajuste instantâneo do Chart.js.
- **Limpeza de Código Morto e Seletores Órfãos**:
  - Removidas buscas a `table-search` e `toggle-hide-saldo` em `App.resetFilters()`.
  - Limpas propriedades não utilizadas em `State` (`manualHideSaldo`, `topN`, `pageSize`, `currentPage`, `chartBarras*`).
  - Removida variável órfã `ignoredCount` em `KpiCardsComponent`.
- **Google Apps Script Defensivo**:
  - Adicionada verificação `!file.isTrashed()` para desconsiderar arquivos CSV na lixeira do Google Drive e proteção contra leitura nula de `ajustes_financeiros.json`.

---

## [2.7.1] - 2026-10-08

### Adicionado / Corrigido
- **Período Padrão Inicial da Data Mais Antiga até Hoje**:
  - Configurado para que a data inicial do filtro (`date-from`) seja a data de vencimento mais antiga encontrada no arquivo CSV (`dates[0]`), e a data final (`date-to`) seja automaticamente a data atual (`new Date()`, hoje).
  - Aplicado de forma consistente tanto na carga inicial (`App.loadData`) quanto na restauração de filtros com "↺ Limpar" (`App.resetFilters`).
- **Otimização Visual do Gráfico de Desembolsos no Celular**:
  - **Eliminação de Colisão de Rótulos (*Datalabels*)**: ocultados rótulos automáticos sobre as barras quando visualizado em telas móveis ($\le$ 680px) com muitas datas, eliminando o borrão escuro de texto acumulado.
  - **Eixo X Adaptativo**: habilitado `autoSkip: true` com limite de 6 datas espaçadas no mobile (`maxTicksLimit: 6`), mantendo a linha de tempo perfeitamente legível.
  - **Tooltips Informativos no Toque**: ao tocar em qualquer barra no celular, o tooltip exibe dia da semana, data formatada e os valores exatos de Entradas e Saídas em R$.
  - **Altura Otimizada**: altura do painel ajustada para 300px no mobile, proporcionando proporção confortável às colunas.

---

## [2.7.0] - 2026-10-08

### Adicionado / Corrigido
- **Digitação Direta no Filtro de Período & Abertura Exclusiva pelo Ícone de Calendário**:
  - Restringida a abertura do seletor gráfico de data exclusivamente ao clique sobre o ícone nativo (`::-webkit-calendar-picker-indicator`), liberando a caixa de texto para digitação direta via teclado sem abrir o pop-up indesejado.
- **Validação de Sanidade Temporal & Prevenção de Dados Sumindo**:
  - Implementação de `Utils.isValidDateInput()`: ignora eventos emitidos durante a digitação de anos intermediários (ex.: `0002` ao digitar `2026`), mantendo a integridade visual da tela.
  - Proteção contra inversão de período (`dateFrom > dateTo`): auto-sincronização automática para evitar que as tabelas e saldos fiquem vazios durante a alteração de datas.
  - Preservação da seleção de dia ativo (`State.selectedDay`) durante transições de filtro.
- **Máscara Monetária Reversa no Modal de Novo Lançamento**:
  - Implementação de digitação monetária estilo caixa eletrônico/bancário: digitação inicia em centavos e cresce da direita para a esquerda (`0,00` $\rightarrow$ `0,01` $\rightarrow$ `0,11` $\rightarrow$ `1,11` $\rightarrow$ `11,10`), com suporte completo a backspace e formatação brasileira padrão BRL.
- **Exclusão de Lançamentos Manuais**:
  - Adicionado botão de lixeira `🗑️` exclusivo nas linhas identificadas com a tag `Manual`.
  - Modal de confirmação seguro com resumo dos dados do título (Favorecido, Documento, Valor, Vencimento).
  - Remoção otimista em memória com recálculo automático de KPIs, tabelas, saldos e gráficos.
  - Sincronização remota via ação `DELETE_MANUAL_ENTRY` no backend do Google Apps Script (`Code.gs`).
- **Transição Suave & Debounce Visual**:
  - Adicionado `App.applyFiltersDebounced(300)` com micro-animação na barra superior de progresso (`#loading-bar`) e classe de transição suave `.content-updating`.
  - Atualização in-place do gráfico Chart.js (`chart.update()`) com animação fluida de 350ms em vez de destruição do canvas.
  - Estabilidade de DOM em Contas a Pagar, Contas a Receber e Saldos Diários evitando repaints bruscos.
- **Remoção do Card "Qtd. Lançamentos" dos Indicadores Executivos**:
  - Excluído o 4º card executivo (`#kpi-qtd`), simplificando a barra de KPIs para focar nos 3 pilares financeiros essenciais: **Total Entradas**, **Total Saídas** e **Resultado Líquido** (com as quantidades de movimentações preservadas nos subtítulos de entradas e saídas).
  - Grid reajustado para 3 colunas simétricas (`repeat(3, 1fr)`), com adaptação responsiva limpa e espaçamento harmônico em todas as resoluções.
- **Responsividade Mobile Completa (Zero Rolagem Lateral)**:
  - **Contas a Pagar e Contas a Receber em Cards Mobile**: em resoluções móveis ($\le$ 680px), as linhas das tabelas são convertidas em cards estruturados (Favorecido em negrito no topo com Valor em destaque à direita; Histórico no meio; Documento e Ações com Data de Vencimento na base). Preserva interações de inativação, reprogramação (`✏️`) e exclusão (`🗑️`).
  - **Alertas de Vencimento sem Cortes**: alinhamento estrito dos valores em Reais e contagens de títulos fixados à direita dentro do viewport do celular.
  - **Saldos Diários por Data Otimizados**: 4 colunas perfeitamente distribuídas (Data com dia da semana integrado, Crédito, Débito e Saldo), eliminando qualquer corte ou necessidade de scroll horizontal.
  - **Contenção Global**: aplicação de `overflow-x: hidden` e `min-width: 0` nas seções mestras (`html`, `body`, `.content`, `.bottom-row`), impedindo estiramento lateral em qualquer smartphone.

---

## [2.6.0] - 2026-09-30

### Adicionado
- **Reprogramação de Data de Vencimento Inline com Persistência em Nuvem**:
  - Botão de ação com ícone `✏️` adicionado na primeira coluna ao lado do documento em Contas a Pagar e Contas a Receber.
  - Prevenção de conflito de clique com `event.stopPropagation()` para não disparar a inativação da linha ao clicar na edição.
  - Modal dinâmico e responsivo exibindo Favorecido, Documento, data original e seletor de nova data de vencimento.
  - Badge visual de destaque `Reprogramado` nas datas alteradas, mantendo tooltip com a data original.
- **Inserção de Novos Lançamentos Manuais**:
  - Botão `+ Novo Lançamento` integrado aos cabeçalhos das tabelas de Contas a Receber e Contas a Pagar.
  - Modal de cadastro completo: tipo (Entrada/Saída), Favorecido/Credor, Documento, Data de Vencimento, Data de Emissão, Valor e Histórico.
  - Badge visual `Manual` para identificação de movimentações criadas diretamente no dashboard.
- **Backend Colaborativo no Google Apps Script (`Code.gs`)**:
  - Criação do arquivo auxiliar `ajustes_financeiros.json` no Google Drive para persistência colaborativa sem necessidade de banco relacional.
  - `doGet(e)`: Retorna o CSV mais recente mesclado com `dateOverrides` e `manualEntries`.
  - `doPost(e)`: Suporta as ações `SAVE_DATE_OVERRIDE` e `ADD_MANUAL_ENTRY`, persistindo as alterações no Drive de forma instantânea.
- **Hash Determinístico de Transações (`js/csv-parser.js`)**:
  - Geração de identificador único via algoritmo djb2 baseado em `${parcela}|${credor}|${vencimento}|${entrada}|${saida}|${historico}` para manter os vínculos de reprogramação estáveis entre sincronizações de CSV.
- **Feedback Visual com Toast Moderno**:
  - Notificações de status de salvamento (Sucesso, Atenção, Erro) flutuantes e animadas com suporte a Dark e Light themes.

---

## [2.5.0] - 2026-09-28

### Adicionado
- **Inativação e Reativação Interativa de Movimentações (Ignorar dos Totais)**:
  - Clique direto em qualquer linha de **Contas a Pagar** ou **Contas a Receber** para inativar/ignorar o título.
  - Linha inativada recebe efeito visual imediato de **traço cinza (*line-through*)**, opacidade atenuada e tag `Inativado`.
  - Recálculo reativo em cascata: os valores inativados são expurgados de todos os agregadores (Total a Pagar/Receber, KPIs executivos de topo, Tabela de Saldos Diários e Histograma de Desembolsos).
  - Clicar novamente sobre a linha inativada a **reativa** instantaneamente, removendo o traço cinza e reintegrando os valores a todos os totais.
  - Adicionado botão de atalho `↺ Reativar` no rodapé dos cards para restauração em lote com um único clique.

---

## [2.4.1] - 2026-09-28

### Adicionado
- **Recálculo Dinâmico dos Cards de Totais Executivos (KPIs)**:
  - Os 4 cards de topo (*Total Entradas*, *Total Saídas*, *Resultado Líquido*, *Qtd. Lançamentos*) recalculam automaticamente para refletir com exatidão o montante do dia selecionado em Saldos Diários.
  - Subtítulos contextuais dinâmicos (*"X lançamentos no dia"*, *"saldo de [Dia]"*, *"títulos em DD/MM/AAAA"*).
  - Banner informativo de escopo ativo com atalho `✕ Ver Totais do Período`.
- **Destaque Interativo no Gráfico de Desembolsos**:
  - A barra do dia selecionado no gráfico de desembolsos ganha foco de destaque cromático enquanto os demais dias sofrem atenuação de opacidade (efeito *cross-filter* nativo de Power BI).
  - Clique em qualquer barra do gráfico também alterna a seleção do dia no dashboard.

---

## [2.4.0] - 2026-09-28

### Adicionado
- **Filtro Interativo por Dia (Saldos Diários ➔ Contas a Pagar e Receber)**:
  - Seleção por clique em qualquer linha da tabela **Saldos Diários por Data** (ex: Quinta-feira, Terça-feira).
  - Filtragem reativa instantânea dos cards de **Contas a Receber** e **Contas a Pagar**, exibindo exclusivamente os lançamentos de débito e crédito que compõem o saldo do dia selecionado.
  - Indicador visual ativo na linha selecionada (`● Selecionado`, borda com destaque azul e efeito glow) com suporte a toggle (clicar novamente na mesma linha desmarca o dia).
  - Botão de controle `✕ Ver Todos os Dias` no cabeçalho dos saldos diários e botões inline `✕ Limpar` nos badges de Contas a Receber e Contas a Pagar.
  - Dica de usabilidade contextual dinâmica (*"💡 Clique em um dia para detalhar"* / *"Filtro diário ativo nas contas"*).

### Corrigido
- **Normalização de Fuso Horário (Timezone GMT-3)**:
  - Eliminação de anomalia de fuso horário em `Utils.parseDate` e `Utils.toInputDate`, garantindo que datas do CSV sejam instanciadas no meio-dia local (`12:00:00`) e neutralizem saltos de dia ou divergências entre dia da semana e chave de filtro.

---

## [2.3.1] - 2026-09-28

### Modificado
- **Reestruturação e Harmonia do Cabeçalho**:
  - O botão "↻ Sincronizar" agora fica permanentemente acoplado ao lado do badge de status (`.sync-cluster`), eliminando qualquer desconexão visual.
  - Criação de layout responsivo em duas camadas (`.header-primary` e `.header-filters`) para telas de notebooks de 14" e 15" ($\le 1480\text{px}$): a linha superior preserva Marca + Alerta + Sincronizar, enquanto a linha inferior acomoda exclusivamente os filtros com espaçamento limpo.
  - Inserção do rodapé informativo com identificação institucional e badge dinâmico da versão atual.
  - Atualização dos links de cache busting para `?v=2.4`.

---

## [2.3.0] - 2026-09-28

### Adicionado
- Integração formal de versionamento semântico e documentação de lançamentos em `CHANGELOG.md`.
- Registro centralizado da versão `2.3.0` no estado da aplicação (`State.version`).

### Modificado
- Inicialização do dashboard imediata e direta: `#dashboard` exibido sem qualquer etapa intermediária de bloqueio.
- Atualização das chaves de cache busting de assets para `?v=2.3` em `index.html` e `dashboard.html`.
- Simplificação do módulo orquestrador `js/app.js` e do cabeçalho `HeaderComponent` para foco total na ingestão via Google Drive.

### Removido
- **Expurgo completo de upload manual**:
  - Removido o overlay e drop zone inicial (`#upload-overlay`, `#drop-zone`).
  - Removido o seletor de arquivos local (`#file-input`).
  - Removidos os métodos `setupUploadHandlers()`, `handleFile()` e `triggerManualUpload()` de `js/app.js`.
  - Removido o botão de contingência "📂 Manual" do cabeçalho.
  - Excluídas mais de 100 linhas de CSS morto em `css/main.css` e `css/header.css`.

---

## [2.2.0] - 2026-09-25

### Adicionado
- **Backend Serverless no Google Apps Script** (`google-apps-script/Code.gs`):
  - Função `doGet(e)` para leitura automática da base CSV mais recente a partir de uma pasta do Google Drive (`FOLDER_ID`).
  - Decodificação de arquivos em `ISO-8859-1` para preservação integral de caracteres especiais e acentuações em português.
  - Resposta JSON estruturada com tratamento de CORS e exceções.
- **Monitor de Saúde e Defasagem Temporal no Cabeçalho**:
  - Badges visuais com semântica de cores: Base Atualizada (Verde), Base Defasada (Âmbar/Laranja com cálculo de dias de atraso), Sincronizando (Azul com spinner) e Erro (Vermelho).
  - Ação sob demanda via botão "↻ Sincronizar".
- **Estado de Metadados**: criação de `State.fileMetadata` e `State.driveApiUrl`.

---

## [2.1.0] - 2026-09-25

### Adicionado
- Documento técnico detalhado de arquitetura e engenharia de software (`DOCUMENTACAO_TECNICA.md`).
- Mecanismo de cache busting via query string nos scripts e folhas de estilo (`?v=2.1`).

### Removido
- Botão e conjunto de dados fictícios de demonstração (`demoData`).

---

## [2.0.0] - 2026-09-24

### Adicionado
- **Tabela de Saldos Diários**:
  - Agrupamento das transações dia a dia por data de vencimento.
  - Cálculo contínuo de saldo acumulado (*running balance*).
  - Interação *drill-down*: ao clicar em uma data da tabela, sincroniza instantaneamente os cards de Contas a Receber e Contas a Pagar.
- **Segregação de Operações**:
  - Card superior dedicado para **Contas a Receber** (entradas em verde).
  - Card inferior dedicado para **Contas a Pagar** (saídas em vermelho).
  - Totalizadores automáticos e contadores de títulos por seção.
- **Combobox Pesquisável de Credores e Clientes**:
  - Busca em tempo real com auto-completar e navegação por teclado (`Enter`, `Escape`).
  - Fechamento inteligente ao clicar fora e botão de limpeza instantânea.
- **Identidade Institucional**:
  - Aplicação da identidade visual oficial do *Condomínio Agrícola Familiar Bachinski*.
- **Alternador de Tema (Dark / Light)**:
  - Suporte nativo a Modo Claro e Modo Escuro com persistência das preferências no `localStorage`.
- **Painel de Desembolsos Redimensionável**:
  - Layout *full-width* para o histograma de saídas e entradas por vencimento.
  - Controle de altura dinâmico via `ResizeObserver` e seletor de paleta de cores customizável.

---

## [1.1.0] - 2026-09-24

### Adicionado
- Modularização da arquitetura em componentes desacoplados (`js/components/` e `css/`).
- Responsividade completa para dispositivos móveis (smartphones e tablets).
- Cabeçalho *edge-to-edge* com alinhamento flexível.

---

## [1.0.0] - 2026-09-24

### Adicionado
- Lançamento inicial da aplicação web de Gestão Financeira e Fluxo de Caixa.
- Ingestão de bases de dados CSV com suporte a separadores vírgula e ponto-e-vírgula (`PapaParse`).
- Cards de indicadores executivos consolidados (Total Entradas, Total Saídas, Resultado Líquido e Quantidade de Títulos).
- Filtros por intervalo de datas de vencimento.
- Visualização gráfica de movimentações financeiras com Chart.js.
