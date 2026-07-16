class CommitteeI18n {
  constructor(selector) {
    this.selector = selector;
    this.languages = {
      es: { locale: 'es-ES', label: 'Español' },
      en: { locale: 'en-US', label: 'English' },
      pt: { locale: 'pt-PT', label: 'Português' }
    };
    this.translations = this.getTranslations();
    this.language = this.resolveInitialLanguage();
    this.applyDocument();
  }

  getTranslations() {
    return {
      es: {
        documentTitle: 'The Committee · Intelligence Terminal',
        skipToContent: 'Saltar al contenido principal',
        headerEyebrow: 'INTELIGENCIA DE MERCADO MULTI-AGENTE',
        subtitle: 'Una consola de decisiones simuladas con riesgo controlado y aprendizaje verificable.',
        capitalInscription: 'CAPITAL SIMULADO · RIESGO 0',
        runtimeChecking: 'Comprobando sistema',
        languageLabel: 'Idioma',
        refreshNow: 'Actualizar ahora',
        navigationLabel: 'Navegación del dashboard',
        navOverview: 'Resumen',
        navPerformance: 'Rendimiento',
        navRisk: 'Riesgo',
        navIntelligence: 'Inteligencia',
        navIntegrity: 'Integridad',
        navProof: 'Prueba',
        navWarRoom: 'Sala de debate',
        navTrades: 'Operaciones',
        navAgents: 'Agentes',
        connectionInitializing: 'Conectando con el comité',
        schedulerChecking: 'Scheduler: comprobando',
        syncing: 'Sincronizando datos…',
        heroKickerLive: '01 · SISTEMA EN DIRECTO',
        heroKickerFund: 'FONDO IA SIMULADO',
        heroEyebrow: 'VISTA GENERAL',
        heroTitle: 'Capital, exposición y calidad de las decisiones',
        heroTextBefore: 'Los datos se actualizan automáticamente. Todas las posiciones son de ',
        heroPaperTrading: 'paper trading',
        heroTextAfter: ': no se ejecuta ninguna orden real.',
        overviewLoading: 'Cargando métricas de cartera…',
        leaderboardEyebrow: 'RENTA SIMULADA',
        leaderboardDescription: 'Evolución del capital de cada desk desde su capital inicial de 10.000 USD.',
        chartPreparing: 'Preparando historial de capital…',
        leaderboardTableLabel: 'Tabla de clasificación de desks',
        rank: 'Posición',
        desk: 'Desk',
        capital: 'Capital',
        winRate: 'Tasa de acierto',
        totalPnl: 'P&L total',
        realizedPnl: 'P&L realizado',
        portfolioNote: 'El capital refleja resultados cerrados; la exposición representa posiciones de paper trading aún abiertas.',
        analyticsEyebrow: 'CONTROL DE RIESGO',
        analyticsTitle: 'Inteligencia de cartera',
        analyticsDescription: 'Exposición actual, drawdown, objetivos de salida y rendimiento por desk.',
        analyticsTableLabel: 'Métricas de riesgo por desk',
        openPositions: 'Abiertas',
        openExposure: 'Exposición',
        profitFactor: 'Factor de beneficio',
        maxDrawdown: 'Máx. DD',
        targets: 'TP / SL',
        agentLearningTitle: 'Aprendizaje de los agentes',
        agentLearningDescription: 'La precisión se calcula solo cuando un trade ya se ha cerrado.',
        agentsTableLabel: 'Rendimiento de agentes por desk',
        agent: 'Agente',
        accuracy: 'Precisión',
        votes: 'Votos',
        averageConfidence: 'Confianza media',
        modelsEyebrow: 'DIVERSIDAD DE INFERENCIA',
        modelsTitle: 'Huella de modelos',
        modelsDescription: 'Cada polígono representa el comportamiento histórico de un proveedor: sesgo, confianza, acuerdo independiente y calibración.',
        fingerprintLoading: 'Cargando evidencia multi-proveedor…',
        radarPreparing: 'Preparando huellas de modelos…',
        methodologyTitle: 'Cómo se mide',
        methodologyBias: 'Sesgo:',
        methodologyBiasText: 'frecuencia de votos buy o sell.',
        methodologyAgreement: 'Acuerdo:',
        methodologyAgreementText: 'coincidencia con el consenso de la primera ronda.',
        methodologyCalibration: 'Calibración:',
        methodologyCalibrationText: 'cercanía entre confianza declarada y aciertos en trades cerrados.',
        fingerprintsTableLabel: 'Tabla de huellas por proveedor',
        provider: 'Proveedor',
        observedModel: 'Modelo observado',
        bull: 'Alcista',
        bear: 'Bajista',
        confidence: 'Confianza',
        agreement: 'Acuerdo',
        calibration: 'Calibración',
        integrityEyebrow: 'AUDITORÍA CONTRAFACTUAL',
        integrityTitle: 'Laboratorio de integridad de decisiones',
        integrityDescription: 'Cada decisión se somete a una prueba de robustez: retiramos un asiento del comité cada vez y recalculamos el voto ponderado para descubrir dependencias ocultas.',
        integrityLoadingTitle: 'Preparando auditoría de decisiones…',
        integrityLoadingText: 'El laboratorio analizará el último debate disponible.',
        evidenceEyebrow: 'EVIDENCIA CRIPTOGRÁFICA',
        evidenceTitle: 'Libro de pruebas',
        evidenceDescription: 'Cada debate conserva el snapshot que lo originó —datos, votos, riesgo y resultado— y genera un recibo SHA-256 verificable públicamente.',
        evidenceLoadingTitle: 'Preparando recibos de evidencia…',
        evidenceLoadingText: 'El ledger comprobará el último debate registrado.',
        debateEyebrow: 'TRAZABILIDAD',
        debateTitle: 'Último debate',
        deskFilterLabel: 'Desk',
        allDesks: 'Todos los desks',
        debateNotice: 'Cinco agentes, proveedores distintos y dos rondas de deliberación trazable.',
        tradesEyebrow: 'OPERACIONES SIMULADAS',
        tradesTitle: 'Historial de operaciones',
        tradesDescription: 'Las posiciones se crean únicamente después de consenso, validación de riesgo y decisión del chairman.',
        tradesTableLabel: 'Historial de operaciones simuladas',
        date: 'Fecha',
        ticker: 'Ticker',
        entry: 'Entrada',
        exits: 'SL / TP',
        pnl: 'P&L',
        result: 'Resultado',
        status: 'Estado',
        weightsEyebrow: 'APRENDIZAJE ADAPTATIVO',
        weightsTitle: 'Pesos actuales de los agentes',
        weightsDescription: 'El peso aumenta o disminuye tras evaluar operaciones cerradas. El rango permitido es 0,20–2,00.',
        methodologyEyebrow: 'CÓMO FUNCIONA',
        methodologyMainTitle: 'Un fondo simulado, no una promesa de rentabilidad',
        methodologyDebate: 'Debate:',
        methodologyDebateText: 'cinco agentes analizan mercado y contexto en dos rondas.',
        methodologyRisk: 'Riesgo:',
        methodologyRiskText: 'el chairman y los límites de cartera pueden bloquear una entrada.',
        methodologyLearning: 'Aprendizaje:',
        methodologyLearningText: 'los pesos se recalibran cuando el resultado ya es verificable.',
        footerDisclaimer: 'Datos de mercado para simulación. No constituye asesoramiento financiero ni ejecuta operaciones reales.',
        footerMark: 'THE COMMITTEE · INTELIGENCIA DE DECISIONES · PROTOCOLO SIN COSTE',
        languageChanged: 'Idioma cambiado a {{language}}.',
        updating: 'Actualizando…',
        updatedAt: 'Actualizado: {{time}}',
        manualUpdated: 'Actualización manual completada · {{time}}',
        dataSynced: 'Datos sincronizados correctamente',
        someDataUnavailable: 'Algunos datos no están disponibles',
        partialUpdate: 'Actualización parcial · reintentando automáticamente',
        schedulerActive: 'Scheduler activo · {{count}} desks',
        schedulerPaused: 'Scheduler en pausa',
        schedulerUnavailable: 'Scheduler: no disponible',
        statusUnavailable: 'Estado no disponible',
        runtimeAutomatic: 'Modo automático',
        runtimeJuryMode: 'Modo jurado · remoto sin fallback',
        runtimeJuryIncomplete: 'Modo jurado · configuración incompleta',
        runtimeZeroCost: 'Coste 0 blindado · motor local',
        runtimeLocal: 'Modo local · motor determinista',
        runtimeGroq: 'Groq activo',
        runtimeDegraded: 'Servicio degradado',
        buy: 'Compra',
        sell: 'Venta',
        hold: 'Espera',
        openPosition: 'Posición abierta',
        noAction: 'Sin operación',
        open: 'Abierto',
        closed: 'Cerrado',
        unknown: 'Desconocido',
        notAvailable: 'No disponible',
        pending: 'Pendiente',
        noDate: 'Sin fecha',
        now: 'ahora',
        unnamedDesk: 'Desk sin nombre',
        manualDesk: 'Desk manual',
        global: 'Global',
        noIdentifier: 'sin identificador',
        tickerUnavailable: 'Ticker no disponible',
        sessionLabel: 'Sesión {{session}}',
        round1: 'Ronda 1',
        round2: 'Ronda 2',
        independentRound: 'Opiniones independientes antes de leer al resto del comité.',
        peerReview: 'Revisión tras conocer las posturas de los pares.',
        confidenceLabel: 'Confianza',
        weightLabel: 'Peso',
        noOpinion: 'Sin opinión disponible.',
        noDecision: 'sin decisión',
        noRationale: 'No se registró una justificación.',
        pinnedVerdict: 'VEREDICTO FIJADO',
        chairmanVerdict: 'VEREDICTO DEL CHAIRMAN',
        requestedProvider: 'solicitado {{provider}}',
        localFallback: 'Respaldo local',
        remoteRoute: 'Ruta remota {{route}}',
        remoteModelMasked: 'Modelo remoto verificado',
        remoteProvenanceVerified: 'Proveniencia remota verificada',
        languageNameEs: 'Español',
        languageNameEn: 'Inglés',
        languageNamePt: 'Portugués'
      },
      en: {
        documentTitle: 'The Committee · Intelligence Terminal',
        skipToContent: 'Skip to main content',
        headerEyebrow: 'MULTI-AGENT MARKET INTELLIGENCE',
        subtitle: 'A simulated decision console with controlled risk and verifiable learning.',
        capitalInscription: 'PAPER CAPITAL · ZERO RISK',
        runtimeChecking: 'Checking system',
        languageLabel: 'Language',
        refreshNow: 'Refresh now',
        navigationLabel: 'Dashboard navigation',
        navOverview: 'Overview',
        navPerformance: 'Performance',
        navRisk: 'Risk',
        navIntelligence: 'Intelligence',
        navIntegrity: 'Integrity',
        navProof: 'Proof',
        navWarRoom: 'War room',
        navTrades: 'Trades',
        navAgents: 'Agents',
        connectionInitializing: 'Connecting to the committee',
        schedulerChecking: 'Scheduler: checking',
        syncing: 'Syncing data…',
        heroKickerLive: '01 · LIVE SYSTEM',
        heroKickerFund: 'AI PAPER FUND',
        heroEyebrow: 'OVERVIEW',
        heroTitle: 'Capital, exposure and decision quality',
        heroTextBefore: 'Data updates automatically. Every position is ',
        heroPaperTrading: 'paper trading',
        heroTextAfter: ': no real order is executed.',
        overviewLoading: 'Loading portfolio metrics…',
        leaderboardEyebrow: 'SIMULATED RETURNS',
        leaderboardDescription: 'Capital evolution for every desk from its initial USD 10,000 capital.',
        chartPreparing: 'Preparing capital history…',
        leaderboardTableLabel: 'Desk ranking table',
        rank: 'Rank',
        desk: 'Desk',
        capital: 'Capital',
        winRate: 'Win rate',
        totalPnl: 'Total P&L',
        realizedPnl: 'Realized P&L',
        portfolioNote: 'Capital reflects closed results; exposure represents paper-trading positions that are still open.',
        analyticsEyebrow: 'RISK CONTROL',
        analyticsTitle: 'Portfolio intelligence',
        analyticsDescription: 'Current exposure, drawdown, exit targets and performance by desk.',
        analyticsTableLabel: 'Risk metrics by desk',
        openPositions: 'Open',
        openExposure: 'Exposure',
        profitFactor: 'Profit factor',
        maxDrawdown: 'Max DD',
        targets: 'TP / SL',
        agentLearningTitle: 'Agent learning',
        agentLearningDescription: 'Accuracy is calculated only after a trade has closed.',
        agentsTableLabel: 'Agent performance by desk',
        agent: 'Agent',
        accuracy: 'Accuracy',
        votes: 'Votes',
        averageConfidence: 'Average confidence',
        modelsEyebrow: 'INFERENCE DIVERSITY',
        modelsTitle: 'Model fingerprint',
        modelsDescription: 'Each polygon represents a provider’s historical behaviour: bias, confidence, independent agreement and calibration.',
        fingerprintLoading: 'Loading multi-provider evidence…',
        radarPreparing: 'Preparing model fingerprints…',
        methodologyTitle: 'How it is measured',
        methodologyBias: 'Bias:',
        methodologyBiasText: 'frequency of buy or sell votes.',
        methodologyAgreement: 'Agreement:',
        methodologyAgreementText: 'match with the first-round consensus.',
        methodologyCalibration: 'Calibration:',
        methodologyCalibrationText: 'alignment between stated confidence and closed-trade accuracy.',
        fingerprintsTableLabel: 'Provider fingerprint table',
        provider: 'Provider',
        observedModel: 'Observed model',
        bull: 'Bullish',
        bear: 'Bearish',
        confidence: 'Confidence',
        agreement: 'Agreement',
        calibration: 'Calibration',
        integrityEyebrow: 'COUNTERFACTUAL AUDIT',
        integrityTitle: 'Decision integrity lab',
        integrityDescription: 'Every decision is stress-tested by removing one committee seat at a time and recalculating the weighted vote to reveal hidden dependencies.',
        integrityLoadingTitle: 'Preparing decision audit…',
        integrityLoadingText: 'The lab will analyse the latest available debate.',
        evidenceEyebrow: 'CRYPTOGRAPHIC EVIDENCE',
        evidenceTitle: 'Proof ledger',
        evidenceDescription: 'Every debate preserves its originating snapshot —data, votes, risk and result— and issues a publicly verifiable SHA-256 receipt.',
        evidenceLoadingTitle: 'Preparing evidence receipts…',
        evidenceLoadingText: 'The ledger will check the latest recorded debate.',
        debateEyebrow: 'TRACEABILITY',
        debateTitle: 'Latest debate',
        deskFilterLabel: 'Desk',
        allDesks: 'All desks',
        debateNotice: 'Five agents, separate providers and two traceable deliberation rounds.',
        tradesEyebrow: 'SIMULATED TRADES',
        tradesTitle: 'Trade history',
        tradesDescription: 'Positions are created only after consensus, risk validation and the chairman’s decision.',
        tradesTableLabel: 'Simulated trade history',
        date: 'Date',
        ticker: 'Ticker',
        entry: 'Entry',
        exits: 'SL / TP',
        pnl: 'P&L',
        result: 'Result',
        status: 'Status',
        weightsEyebrow: 'ADAPTIVE LEARNING',
        weightsTitle: 'Current agent weights',
        weightsDescription: 'Weight increases or decreases after closed trades are evaluated. The allowed range is 0.20–2.00.',
        methodologyEyebrow: 'HOW IT WORKS',
        methodologyMainTitle: 'A simulated fund, not a return promise',
        methodologyDebate: 'Debate:',
        methodologyDebateText: 'five agents analyse market and context across two rounds.',
        methodologyRisk: 'Risk:',
        methodologyRiskText: 'the chairman and portfolio limits can block an entry.',
        methodologyLearning: 'Learning:',
        methodologyLearningText: 'weights are recalibrated once an outcome is verifiable.',
        footerDisclaimer: 'Market data is for simulation. It is not financial advice and executes no real trades.',
        footerMark: 'THE COMMITTEE · DECISION INTELLIGENCE · ZERO-COST PROTOCOL',
        languageChanged: 'Language changed to {{language}}.',
        updating: 'Refreshing…',
        updatedAt: 'Updated: {{time}}',
        manualUpdated: 'Manual refresh completed · {{time}}',
        dataSynced: 'Data synced successfully',
        someDataUnavailable: 'Some data is unavailable',
        partialUpdate: 'Partial refresh · retrying automatically',
        schedulerActive: 'Scheduler active · {{count}} desks',
        schedulerPaused: 'Scheduler paused',
        schedulerUnavailable: 'Scheduler: unavailable',
        statusUnavailable: 'Status unavailable',
        runtimeAutomatic: 'Automatic mode',
        runtimeJuryMode: 'Jury mode · remote fallback disabled',
        runtimeJuryIncomplete: 'Jury mode · incomplete configuration',
        runtimeZeroCost: 'Zero-cost lock · local deterministic engine',
        runtimeLocal: 'Local mode · deterministic engine',
        runtimeGroq: 'Groq active',
        runtimeDegraded: 'Service degraded',
        buy: 'Buy',
        sell: 'Sell',
        hold: 'Hold',
        openPosition: 'Position opened',
        noAction: 'No action',
        open: 'Open',
        closed: 'Closed',
        unknown: 'Unknown',
        notAvailable: 'Unavailable',
        pending: 'Pending',
        noDate: 'No date',
        now: 'now',
        unnamedDesk: 'Unnamed desk',
        manualDesk: 'Manual desk',
        global: 'Global',
        noIdentifier: 'no identifier',
        tickerUnavailable: 'Ticker unavailable',
        sessionLabel: 'Session {{session}}',
        round1: 'Round 1',
        round2: 'Round 2',
        independentRound: 'Independent opinions before reading the rest of the committee.',
        peerReview: 'Review after learning the peers’ positions.',
        confidenceLabel: 'Confidence',
        weightLabel: 'Weight',
        noOpinion: 'No opinion available.',
        noDecision: 'no decision',
        noRationale: 'No rationale was recorded.',
        pinnedVerdict: 'PINNED VERDICT',
        chairmanVerdict: 'CHAIRMAN VERDICT',
        requestedProvider: 'requested {{provider}}',
        localFallback: 'Local fallback',
        remoteRoute: 'Remote route {{route}}',
        remoteModelMasked: 'Verified remote model',
        remoteProvenanceVerified: 'Remote provenance verified',
        languageNameEs: 'Spanish',
        languageNameEn: 'English',
        languageNamePt: 'Portuguese'
      },
      pt: {
        documentTitle: 'The Committee · Terminal de Inteligência',
        skipToContent: 'Ir para o conteúdo principal',
        headerEyebrow: 'INTELIGÊNCIA DE MERCADO MULTIAGENTE',
        subtitle: 'Uma consola de decisões simuladas com risco controlado e aprendizagem verificável.',
        capitalInscription: 'CAPITAL SIMULADO · RISCO ZERO',
        runtimeChecking: 'A verificar o sistema',
        languageLabel: 'Idioma',
        refreshNow: 'Atualizar agora',
        navigationLabel: 'Navegação do painel',
        navOverview: 'Resumo',
        navPerformance: 'Desempenho',
        navRisk: 'Risco',
        navIntelligence: 'Inteligência',
        navIntegrity: 'Integridade',
        navProof: 'Prova',
        navWarRoom: 'Sala de debate',
        navTrades: 'Operações',
        navAgents: 'Agentes',
        connectionInitializing: 'A ligar ao comité',
        schedulerChecking: 'Agendador: a verificar',
        syncing: 'A sincronizar dados…',
        heroKickerLive: '01 · SISTEMA AO VIVO',
        heroKickerFund: 'FUNDO IA SIMULADO',
        heroEyebrow: 'VISÃO GERAL',
        heroTitle: 'Capital, exposição e qualidade das decisões',
        heroTextBefore: 'Os dados atualizam-se automaticamente. Todas as posições são de ',
        heroPaperTrading: 'paper trading',
        heroTextAfter: ': nenhuma ordem real é executada.',
        overviewLoading: 'A carregar métricas da carteira…',
        leaderboardEyebrow: 'RENDIMENTOS SIMULADOS',
        leaderboardDescription: 'Evolução do capital de cada desk a partir do capital inicial de 10.000 USD.',
        chartPreparing: 'A preparar histórico de capital…',
        leaderboardTableLabel: 'Tabela de classificação dos desks',
        rank: 'Posição',
        desk: 'Desk',
        capital: 'Capital',
        winRate: 'Taxa de acerto',
        totalPnl: 'P&L total',
        realizedPnl: 'P&L realizado',
        portfolioNote: 'O capital reflete resultados fechados; a exposição representa posições de paper trading ainda abertas.',
        analyticsEyebrow: 'CONTROLO DE RISCO',
        analyticsTitle: 'Inteligência da carteira',
        analyticsDescription: 'Exposição atual, drawdown, objetivos de saída e desempenho por desk.',
        analyticsTableLabel: 'Métricas de risco por desk',
        openPositions: 'Abertas',
        openExposure: 'Exposição',
        profitFactor: 'Fator de lucro',
        maxDrawdown: 'Máx. DD',
        targets: 'TP / SL',
        agentLearningTitle: 'Aprendizagem dos agentes',
        agentLearningDescription: 'A precisão é calculada apenas quando uma operação é fechada.',
        agentsTableLabel: 'Desempenho dos agentes por desk',
        agent: 'Agente',
        accuracy: 'Precisão',
        votes: 'Votos',
        averageConfidence: 'Confiança média',
        modelsEyebrow: 'DIVERSIDADE DE INFERÊNCIA',
        modelsTitle: 'Impressão digital dos modelos',
        modelsDescription: 'Cada polígono representa o comportamento histórico de um fornecedor: viés, confiança, acordo independente e calibração.',
        fingerprintLoading: 'A carregar evidência multi-fornecedor…',
        radarPreparing: 'A preparar impressões digitais dos modelos…',
        methodologyTitle: 'Como é medido',
        methodologyBias: 'Viés:',
        methodologyBiasText: 'frequência de votos buy ou sell.',
        methodologyAgreement: 'Acordo:',
        methodologyAgreementText: 'coincidência com o consenso da primeira ronda.',
        methodologyCalibration: 'Calibração:',
        methodologyCalibrationText: 'proximidade entre confiança declarada e acertos em operações fechadas.',
        fingerprintsTableLabel: 'Tabela de impressões digitais por fornecedor',
        provider: 'Fornecedor',
        observedModel: 'Modelo observado',
        bull: 'Otimista',
        bear: 'Pessimista',
        confidence: 'Confiança',
        agreement: 'Acordo',
        calibration: 'Calibração',
        integrityEyebrow: 'AUDITORIA CONTRAFACTUAL',
        integrityTitle: 'Laboratório de integridade das decisões',
        integrityDescription: 'Cada decisão é submetida a uma prova de robustez: removemos um assento do comité de cada vez e recalculamos o voto ponderado para descobrir dependências ocultas.',
        integrityLoadingTitle: 'A preparar auditoria de decisões…',
        integrityLoadingText: 'O laboratório analisará o debate mais recente disponível.',
        evidenceEyebrow: 'EVIDÊNCIA CRIPTOGRÁFICA',
        evidenceTitle: 'Livro de provas',
        evidenceDescription: 'Cada debate preserva o snapshot que o originou —dados, votos, risco e resultado— e gera um recibo SHA-256 verificável publicamente.',
        evidenceLoadingTitle: 'A preparar recibos de evidência…',
        evidenceLoadingText: 'O ledger verificará o último debate registado.',
        debateEyebrow: 'RASTREABILIDADE',
        debateTitle: 'Último debate',
        deskFilterLabel: 'Desk',
        allDesks: 'Todos os desks',
        debateNotice: 'Cinco agentes, fornecedores distintos e duas rondas de deliberação rastreável.',
        tradesEyebrow: 'OPERAÇÕES SIMULADAS',
        tradesTitle: 'Histórico de operações',
        tradesDescription: 'As posições são criadas apenas após consenso, validação de risco e decisão do chairman.',
        tradesTableLabel: 'Histórico de operações simuladas',
        date: 'Data',
        ticker: 'Ticker',
        entry: 'Entrada',
        exits: 'SL / TP',
        pnl: 'P&L',
        result: 'Resultado',
        status: 'Estado',
        weightsEyebrow: 'APRENDIZAGEM ADAPTATIVA',
        weightsTitle: 'Pesos atuais dos agentes',
        weightsDescription: 'O peso aumenta ou diminui após avaliar operações fechadas. O intervalo permitido é 0,20–2,00.',
        methodologyEyebrow: 'COMO FUNCIONA',
        methodologyMainTitle: 'Um fundo simulado, não uma promessa de rentabilidade',
        methodologyDebate: 'Debate:',
        methodologyDebateText: 'cinco agentes analisam mercado e contexto em duas rondas.',
        methodologyRisk: 'Risco:',
        methodologyRiskText: 'o chairman e os limites da carteira podem bloquear uma entrada.',
        methodologyLearning: 'Aprendizagem:',
        methodologyLearningText: 'os pesos são recalibrados quando o resultado já é verificável.',
        footerDisclaimer: 'Os dados de mercado são para simulação. Não constituem aconselhamento financeiro nem executam operações reais.',
        footerMark: 'THE COMMITTEE · INTELIGÊNCIA DE DECISÕES · PROTOCOLO SEM CUSTO',
        languageChanged: 'Idioma alterado para {{language}}.',
        updating: 'A atualizar…',
        updatedAt: 'Atualizado: {{time}}',
        manualUpdated: 'Atualização manual concluída · {{time}}',
        dataSynced: 'Dados sincronizados corretamente',
        someDataUnavailable: 'Alguns dados não estão disponíveis',
        partialUpdate: 'Atualização parcial · a tentar novamente automaticamente',
        schedulerActive: 'Agendador ativo · {{count}} desks',
        schedulerPaused: 'Agendador em pausa',
        schedulerUnavailable: 'Agendador: indisponível',
        statusUnavailable: 'Estado indisponível',
        runtimeAutomatic: 'Modo automático',
        runtimeJuryMode: 'Modo júri · remoto sem fallback',
        runtimeJuryIncomplete: 'Modo júri · configuração incompleta',
        runtimeZeroCost: 'Custo zero bloqueado · motor local',
        runtimeLocal: 'Modo local · motor determinista',
        runtimeGroq: 'Groq ativo',
        runtimeDegraded: 'Serviço degradado',
        buy: 'Comprar',
        sell: 'Vender',
        hold: 'Aguardar',
        openPosition: 'Posição aberta',
        noAction: 'Sem operação',
        open: 'Aberta',
        closed: 'Fechada',
        unknown: 'Desconhecido',
        notAvailable: 'Indisponível',
        pending: 'Pendente',
        noDate: 'Sem data',
        now: 'agora',
        unnamedDesk: 'Desk sem nome',
        manualDesk: 'Desk manual',
        global: 'Global',
        noIdentifier: 'sem identificador',
        tickerUnavailable: 'Ticker indisponível',
        sessionLabel: 'Sessão {{session}}',
        round1: 'Ronda 1',
        round2: 'Ronda 2',
        independentRound: 'Opiniões independentes antes de ler o restante comité.',
        peerReview: 'Revisão após conhecer as posições dos pares.',
        confidenceLabel: 'Confiança',
        weightLabel: 'Peso',
        noOpinion: 'Sem opinião disponível.',
        noDecision: 'sem decisão',
        noRationale: 'Nenhuma justificação foi registada.',
        pinnedVerdict: 'VEREDITO FIXADO',
        chairmanVerdict: 'VEREDITO DO CHAIRMAN',
        requestedProvider: 'solicitado {{provider}}',
        localFallback: 'Alternativa local',
        remoteRoute: 'Rota remota {{route}}',
        remoteModelMasked: 'Modelo remoto verificado',
        remoteProvenanceVerified: 'Proveniência remota verificada',
        languageNameEs: 'Espanhol',
        languageNameEn: 'Inglês',
        languageNamePt: 'Português'
      }
    };
  }

  resolveInitialLanguage() {
    var fromQuery = new URLSearchParams(window.location.search).get('lang');
    var stored = '';

    try {
      stored = window.localStorage.getItem('committee-language') || '';
    } catch (error) {
      stored = '';
    }

    return this.normalizeLanguage(fromQuery) || this.normalizeLanguage(stored) || this.normalizeLanguage(navigator.language) || 'es';
  }

  normalizeLanguage(value) {
    var candidate = typeof value === 'string' ? value.toLowerCase().substring(0, 2) : '';

    return Object.prototype.hasOwnProperty.call(this.languages, candidate) ? candidate : '';
  }

  getLanguage() {
    return this.language;
  }

  getLocale() {
    return this.languages[this.language].locale;
  }

  getLanguageLabel(language) {
    var normalized = this.normalizeLanguage(language) || this.language;
    var key = 'languageName' + normalized.charAt(0).toUpperCase() + normalized.slice(1);

    return this.t(key);
  }

  t(key, values) {
    var dictionary = this.translations[this.language] || this.translations.es;
    var fallback = this.translations.es;
    var template = typeof dictionary[key] === 'string' ? dictionary[key] : fallback[key];
    var result = typeof template === 'string' ? template : key;
    var safeValues = values && typeof values === 'object' ? values : {};
    var names = Object.keys(safeValues);

    for (var index = 0; index < names.length; index += 1) {
      var name = names[index];
      result = result.replace(new RegExp('{{' + name + '}}', 'g'), String(safeValues[name]));
    }

    return result;
  }

  setLanguage(value, announce) {
    var next = this.normalizeLanguage(value);

    if (!next) {
      return false;
    }

    this.language = next;
    this.applyDocument();
    this.persistLanguage();
    this.updateUrl();

    if (announce) {
      this.announceLanguage();
    }

    return true;
  }

  applyDocument() {
    var elements = document.querySelectorAll('[data-i18n]');
    var ariaElements = document.querySelectorAll('[data-i18n-aria-label]');
    var titleElements = document.querySelectorAll('[data-i18n-title]');

    document.documentElement.lang = this.language;

    for (var index = 0; index < elements.length; index += 1) {
      elements[index].textContent = this.t(elements[index].getAttribute('data-i18n'));
    }
    for (var ariaIndex = 0; ariaIndex < ariaElements.length; ariaIndex += 1) {
      ariaElements[ariaIndex].setAttribute('aria-label', this.t(ariaElements[ariaIndex].getAttribute('data-i18n-aria-label')));
    }
    for (var titleIndex = 0; titleIndex < titleElements.length; titleIndex += 1) {
      titleElements[titleIndex].setAttribute('title', this.t(titleElements[titleIndex].getAttribute('data-i18n-title')));
    }

    if (this.selector) {
      this.selector.value = this.language;
    }
  }

  persistLanguage() {
    try {
      window.localStorage.setItem('committee-language', this.language);
    } catch (error) {
    }
  }

  updateUrl() {
    var url = new URL(window.location.href);

    url.searchParams.set('lang', this.language);
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
  }

  announceLanguage() {
    var announcer = document.getElementById('language-announcement');

    if (announcer) {
      announcer.textContent = this.t('languageChanged', { language: this.getLanguageLabel(this.language) });
    }
  }
}

window.CommitteeI18n = CommitteeI18n;
