class Dashboard {
  constructor() {
    this.statusElement = document.getElementById('status');
    this.connectionStatusElement = document.getElementById('connection-status');
    this.schedulerStatusElement = document.getElementById('scheduler-status');
    this.runtimeBadgeElement = document.getElementById('runtime-badge');
    this.refreshButton = document.getElementById('refresh-button');
    this.languageSelector = document.getElementById('language-selector');
    this.deskFilterElement = document.getElementById('desk-filter');
    this.roundsElement = document.getElementById('rounds');
    this.chairmanElement = document.getElementById('chairman');
    this.tradesElement = document.getElementById('trades');
    this.tradesSummaryElement = document.getElementById('trades-summary');
    this.weightsElement = document.getElementById('weights');
    this.metaElement = document.getElementById('debate-meta');
    this.debateNoticeElement = document.getElementById('debate-notice');
    this.leaderboardElement = document.getElementById('leaderboard');
    this.leaderboardUpdatedElement = document.getElementById('leaderboard-updated');
    this.chartStateElement = document.getElementById('chart-state');
    this.portfolioMetricsElement = document.getElementById('portfolio-metrics');
    this.overviewNoteElement = document.getElementById('overview-note');
    this.deskAnalyticsElement = document.getElementById('desk-analytics');
    this.agentAnalyticsElement = document.getElementById('agent-analytics');
    this.analyticsUpdatedElement = document.getElementById('analytics-updated');
    this.agreementSummaryElement = document.getElementById('agreement-summary');
    this.fingerprintUpdatedElement = document.getElementById('fingerprint-updated');
    this.fingerprintInsightElement = document.getElementById('fingerprint-insight');
    this.fingerprintStateElement = document.getElementById('fingerprint-state');
    this.modelFingerprintsElement = document.getElementById('model-fingerprints');
    this.integrityUpdatedElement = document.getElementById('integrity-updated');
    this.integrityLabElement = document.getElementById('integrity-lab');
    this.evidenceUpdatedElement = document.getElementById('evidence-updated');
    this.evidenceLedgerElement = document.getElementById('evidence-ledger');
    this.leaderboardChart = null;
    this.fingerprintChart = null;
    this.isRefreshing = false;
    this.isLoadingCore = false;
    this.isLoadingLeaderboard = false;
    this.isLoadingAnalytics = false;
    this.isLoadingFingerprints = false;
    this.isLoadingIntegrity = false;
    this.isLoadingEvidence = false;
    this.isLoadingStatus = false;
    this.leaderboardData = [];
    this.fingerprintProviders = [];
    this.windowLoaded = document.readyState === 'complete';
    this.chartFallbackRequested = false;
    this.chartFallbackFailed = false;
    this.chartFallbackTimer = null;
    this.handleWindowLoad = this.handleWindowLoad.bind(this);
    this.i18n = new CommitteeI18n(this.languageSelector);
    this.demoSafeMode = false;
    this.restoreDeskFilter();
    this.deskColors = {
      'Crypto Desk': '#6f2434',
      'Commodities Desk': '#9a7541',
      'Macro Desk': '#536964'
    };
    this.providerPresentation = {
      groq: { label: 'Groq', avatar: '⚡', color: '#6f2434' },
      mistral: { label: 'Mistral', avatar: 'M', color: '#985c42' },
      gemini: { label: 'Gemini', avatar: 'G', color: '#59677e' },
      cerebras: { label: 'Cerebras', avatar: 'C', color: '#9a7541' },
      github: { label: 'GitHub Models', avatar: 'GH', color: '#536964' },
      local: { label: 'Local fallback', avatar: '◇', color: '#77716a' }
    };
    this.configureFormatters();
  }

  async initialize() {
    this.bindEvents();
    this.renderLoadingMetrics();
    await this.refreshAll(false);
    this.startPolling();
  }

  bindEvents() {
    const dashboard = this;

    this.refreshButton.addEventListener('click', function() {
      dashboard.refreshAll(true);
    });
    this.deskFilterElement.addEventListener('change', function() {
      dashboard.persistDeskFilter();
      dashboard.loadCoreData();
      dashboard.loadDecisionIntegrity();
      dashboard.loadDecisionEvidence();
    });
    this.languageSelector.addEventListener('change', function() {
      dashboard.changeLanguage();
    });

    if (this.windowLoaded) {
      this.handleWindowLoad();
    } else {
      window.addEventListener('load', this.handleWindowLoad, { once: true });
    }
  }

  handleWindowLoad() {
    this.windowLoaded = true;

    if (this.leaderboardData.length) {
      this.renderLeaderboardChart(this.leaderboardData);
    }
    if (this.fingerprintProviders.length) {
      this.renderFingerprintChart(this.fingerprintProviders);
    }
  }

  t(key, values) {
    return this.i18n.t(key, values);
  }

  configureFormatters() {
    const locale = this.i18n.getLocale();

    this.currencyFormatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'USD',
      currencyDisplay: 'code',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    this.decimalFormatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  changeLanguage() {
    if (!this.i18n.setLanguage(this.languageSelector.value, true)) {
      return;
    }

    this.configureFormatters();
    this.renderLoadingMetrics();
    this.refreshAll(false);
  }

  restoreDeskFilter() {
    const urlValue = new URLSearchParams(window.location.search).get('desk');
    let storedValue = '';

    try {
      storedValue = window.localStorage.getItem('committee-desk-filter') || '';
    } catch (error) {
      storedValue = '';
    }

    const value = this.isKnownDesk(urlValue) ? urlValue : this.isKnownDesk(storedValue) ? storedValue : '';

    this.deskFilterElement.value = value;
  }

  isKnownDesk(value) {
    const options = this.deskFilterElement.options;

    for (let index = 0; index < options.length; index += 1) {
      if (options[index].value === value) {
        return true;
      }
    }

    return false;
  }

  persistDeskFilter() {
    const value = this.deskFilterElement.value;
    const url = new URL(window.location.href);

    try {
      window.localStorage.setItem('committee-desk-filter', value);
    } catch (error) {
    }

    if (value) {
      url.searchParams.set('desk', value);
    } else {
      url.searchParams.delete('desk');
    }

    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
  }

  scheduleChartFallback() {
    const dashboard = this;

    if (this.chartFallbackTimer || this.chartFallbackRequested || this.chartFallbackFailed || typeof Chart !== 'undefined') {
      return;
    }

    this.chartFallbackTimer = setTimeout(function() {
      dashboard.chartFallbackTimer = null;
      if (typeof Chart !== 'undefined') {
        dashboard.renderLeaderboardChart(dashboard.leaderboardData);
        dashboard.renderFingerprintChart(dashboard.fingerprintProviders);
        return;
      }
      dashboard.loadLocalChartFallback();
    }, 1200);
  }

  loadLocalChartFallback() {
    const dashboard = this;
    const script = document.createElement('script');

    if (this.chartFallbackRequested || this.chartFallbackFailed || typeof Chart !== 'undefined') {
      return;
    }

    this.chartFallbackRequested = true;
    script.src = '/vendor/chart.js/chart.umd.js';
    script.async = true;
    script.onload = function() {
      dashboard.renderLeaderboardChart(dashboard.leaderboardData);
      dashboard.renderFingerprintChart(dashboard.fingerprintProviders);
    };
    script.onerror = function() {
      dashboard.chartFallbackFailed = true;
      dashboard.showFingerprintState('El radar no está disponible ahora; la tabla conserva todas las métricas verificables.');
    };
    document.head.appendChild(script);
  }

  startPolling() {
    const dashboard = this;

    setInterval(function() {
      dashboard.loadCoreData();
    }, 10000);
    setInterval(function() {
      dashboard.refreshAll(false);
    }, 30000);
  }

  async refreshAll(userInitiated) {
    if (this.isRefreshing) {
      return;
    }

    this.isRefreshing = true;
    this.setRefreshButtonState(true);
    const results = await Promise.all([
      this.loadSystemStatus(),
      this.loadCoreData(),
      this.loadLeaderboard(),
      this.loadAnalytics(),
      this.loadModelFingerprints(),
      this.loadDecisionIntegrity(),
      this.loadDecisionEvidence()
    ]);
    let failures = 0;

    for (let index = 0; index < results.length; index += 1) {
      if (!results[index]) {
        failures += 1;
      }
    }

    if (failures === 0) {
      this.setConnectionStatus('online', this.t('dataSynced'));
      this.statusElement.textContent = userInitiated ? this.t('manualUpdated', { time: this.formatTime(new Date()) }) : this.t('updatedAt', { time: this.formatTime(new Date()) });
    } else {
      this.setConnectionStatus('offline', this.t('someDataUnavailable'));
      this.statusElement.textContent = this.t('partialUpdate');
    }

    this.setRefreshButtonState(false);
    this.isRefreshing = false;
  }

  async requestJson(url, allowNotFound) {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' }
    });

    if (allowNotFound && response.status === 404) {
      return { notFound: true, data: null };
    }

    if (!response.ok) {
      throw new Error('La API devolvió HTTP ' + response.status + '.');
    }

    return { notFound: false, data: await response.json() };
  }

  async loadSystemStatus() {
    if (this.isLoadingStatus) {
      return true;
    }

    this.isLoadingStatus = true;
    try {
      const result = await this.requestJson('/api/status', false);
      const status = result.data && typeof result.data === 'object' ? result.data : {};
      const operational = status.status === 'operational';

      this.demoSafeMode = status.demoSafeMode === true;
      this.renderRuntimeBadge(status.inferenceMode, operational, status.zeroCostMode === true, status.inferenceReadiness);
      this.schedulerStatusElement.textContent = status.schedulerEnabled ? this.t('schedulerActive', { count: this.formatInteger(Array.isArray(status.desks) ? status.desks.length : 0) }) : this.t('schedulerPaused');
      return operational;
    } catch (error) {
      this.runtimeBadgeElement.textContent = this.t('statusUnavailable');
      this.runtimeBadgeElement.className = 'status-pill status-error';
      this.schedulerStatusElement.textContent = this.t('schedulerUnavailable');
      return false;
    } finally {
      this.isLoadingStatus = false;
    }
  }

  renderRuntimeBadge(inferenceMode, operational, zeroCostMode, inferenceReadiness) {
    let text = this.t('runtimeAutomatic');
    let className = 'status-pill status-warning';
    const juryMode = inferenceReadiness && inferenceReadiness.juryMode === true;
    const juryReady = inferenceReadiness && inferenceReadiness.configurationReady === true;

    if (juryMode && juryReady) {
      text = this.t('runtimeJuryMode');
      className = 'status-pill status-info';
    } else if (juryMode) {
      text = this.t('runtimeJuryIncomplete');
      className = 'status-pill status-error';
    } else if (zeroCostMode) {
      text = this.t('runtimeZeroCost');
      className = 'status-pill status-success';
    } else if (inferenceMode === 'local') {
      text = this.t('runtimeLocal');
      className = 'status-pill status-success';
    } else if (inferenceMode === 'groq') {
      text = this.t('runtimeGroq');
      className = 'status-pill status-info';
    }

    if (!operational) {
      text = this.t('runtimeDegraded');
      className = 'status-pill status-error';
    }

    this.runtimeBadgeElement.textContent = text;
    this.runtimeBadgeElement.className = className;
  }

  async loadCoreData() {
    if (this.isLoadingCore) {
      return true;
    }

    this.isLoadingCore = true;
    const deskQuery = this.getDeskQuery();
    const results = await Promise.allSettled([
      this.requestJson('/api/debate/latest' + deskQuery, true),
      this.requestJson('/api/debate/history' + deskQuery, false),
      this.requestJson('/api/agents/weights', false)
    ]);
    let successful = 0;

    if (results[0].status === 'fulfilled') {
      this.renderLatestDebate(results[0].value);
      successful += 1;
    } else {
      this.renderLatestDebateError();
    }

    if (results[1].status === 'fulfilled') {
      this.renderHistory(results[1].value.data);
      successful += 1;
    } else {
      this.renderHistoryError();
    }

    if (results[2].status === 'fulfilled') {
      this.renderWeights(results[2].value.data);
      successful += 1;
    } else {
      this.renderWeightsError();
    }

    this.isLoadingCore = false;
    return successful === results.length;
  }

  getDeskQuery() {
    const deskName = this.deskFilterElement.value;

    return deskName ? '?deskName=' + encodeURIComponent(deskName) : '';
  }

  async loadLeaderboard() {
    if (this.isLoadingLeaderboard) {
      return true;
    }

    this.isLoadingLeaderboard = true;
    try {
      const result = await this.requestJson('/api/leaderboard', false);
      const leaderboard = Array.isArray(result.data) ? result.data : [];

      this.leaderboardData = leaderboard;
      this.renderLeaderboard(leaderboard);
      this.renderLeaderboardChart(leaderboard);
      this.leaderboardUpdatedElement.textContent = this.t('updatedAt', { time: this.formatTime(new Date()) });
      return true;
    } catch (error) {
      this.leaderboardElement.innerHTML = this.renderTableMessage(5, 'No se pudo cargar el ranking. Se reintentará automáticamente.');
      this.showChartState('El gráfico no está disponible temporalmente.');
      return false;
    } finally {
      this.isLoadingLeaderboard = false;
    }
  }

  renderLeaderboard(leaderboard) {
    let html = '';

    for (let index = 0; index < leaderboard.length; index += 1) {
      const desk = leaderboard[index] || {};
      const totalTrades = Number(desk.totalTrades) || 0;
      const winRate = totalTrades ? Number(desk.winningTrades) / totalTrades * 100 : 0;
      const totalPnL = Number(desk.totalPnL) || 0;
      const pnlClass = this.getPnlClass(totalPnL);
      html += '<tr><td><span class="rank">#' + (index + 1) + '</span></td><td><strong>' + this.escape(desk.deskName || this.t('unnamedDesk')) + '</strong></td><td>' + this.formatCurrency(desk.currentCapital) + '</td><td>' + this.formatPercentage(winRate) + '</td><td class="' + pnlClass + '">' + this.formatSignedCurrency(totalPnL) + '</td></tr>';
    }

    this.leaderboardElement.innerHTML = html || this.renderTableMessage(5, 'Aún no hay rendimiento registrado. El ranking aparecerá al iniciar los desks.');
  }

  renderLeaderboardChart(leaderboard) {
    if (typeof Chart === 'undefined') {
      this.scheduleChartFallback();
      this.showChartState(this.chartFallbackFailed ? 'El gráfico no está disponible ahora; la tabla conserva el ranking verificable.' : 'Preparando evolución de capital…');
      return;
    }

    const historyPoints = [];
    const deskHistories = [];

    for (let deskIndex = 0; deskIndex < leaderboard.length; deskIndex += 1) {
      const desk = leaderboard[deskIndex] || {};
      const history = Array.isArray(desk.capitalHistory) ? desk.capitalHistory : [];
      const normalizedHistory = [];

      for (let historyIndex = 0; historyIndex < history.length; historyIndex += 1) {
        const point = history[historyIndex] || {};
        const timestamp = new Date(point.timestamp).getTime();
        const capital = Number(point.capital);

        if (Number.isFinite(timestamp) && Number.isFinite(capital)) {
          normalizedHistory.push({ timestamp: timestamp, capital: capital });
          historyPoints.push(timestamp);
        }
      }

      deskHistories.push({ deskName: desk.deskName || this.t('unnamedDesk'), history: normalizedHistory });
    }

    if (!historyPoints.length) {
      if (this.leaderboardChart) {
        this.leaderboardChart.destroy();
        this.leaderboardChart = null;
      }
      this.showChartState('Aún no existe historial suficiente para dibujar la evolución del capital.');
      return;
    }

    historyPoints.sort(function(first, second) {
      return first - second;
    });
    const timestamps = this.getUniqueNumbers(historyPoints);
    const labels = [];
    const datasets = [];

    for (let timestampIndex = 0; timestampIndex < timestamps.length; timestampIndex += 1) {
      labels.push(this.formatChartDate(timestamps[timestampIndex]));
    }

    for (let deskIndex = 0; deskIndex < deskHistories.length; deskIndex += 1) {
      const deskHistory = deskHistories[deskIndex];
      const valuesByTimestamp = {};
      const values = [];

      for (let pointIndex = 0; pointIndex < deskHistory.history.length; pointIndex += 1) {
        valuesByTimestamp[String(deskHistory.history[pointIndex].timestamp)] = deskHistory.history[pointIndex].capital;
      }
      for (let timestampIndex = 0; timestampIndex < timestamps.length; timestampIndex += 1) {
        const value = valuesByTimestamp[String(timestamps[timestampIndex])];
        values.push(value === undefined ? null : value);
      }

      const color = this.getDeskColor(deskHistory.deskName, deskIndex);
      datasets.push({
        label: deskHistory.deskName,
        data: values,
        borderColor: color,
        backgroundColor: color,
        borderWidth: 2,
        pointRadius: deskHistory.history.length <= 1 ? 5 : 3,
        pointHoverRadius: 6,
        tension: 0.25,
        spanGaps: true
      });
    }

    if (this.leaderboardChart) {
      this.leaderboardChart.destroy();
    }

    this.leaderboardChart = new Chart(document.getElementById('leaderboard-chart'), {
      type: 'line',
      data: { labels: labels, datasets: datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: '#332b28', usePointStyle: true, boxWidth: 10 } },
          tooltip: {
            callbacks: {
              label: this.getChartTooltipLabel.bind(this)
            }
          }
        },
        scales: {
          x: {
            ticks: { color: '#6b625d', maxRotation: 0, autoSkip: true, maxTicksLimit: 6 },
            grid: { color: 'rgba(53, 43, 40, 0.11)' }
          },
          y: {
            grace: '5%',
            ticks: { color: '#6b625d', callback: this.getChartAxisLabel.bind(this) },
            grid: { color: 'rgba(53, 43, 40, 0.11)' }
          }
        }
      }
    });
    this.hideChartState();
  }

  getUniqueNumbers(numbers) {
    const unique = [];

    for (let index = 0; index < numbers.length; index += 1) {
      if (!unique.length || unique[unique.length - 1] !== numbers[index]) {
        unique.push(numbers[index]);
      }
    }

    return unique;
  }

  getChartTooltipLabel(context) {
    return context.dataset.label + ': ' + this.formatCurrency(context.parsed.y);
  }

  getChartAxisLabel(value) {
    return this.formatCompactCurrency(value);
  }

  showChartState(message) {
    this.chartStateElement.textContent = message;
    this.chartStateElement.classList.remove('hidden');
  }

  hideChartState() {
    this.chartStateElement.classList.add('hidden');
  }

  async loadAnalytics() {
    if (this.isLoadingAnalytics) {
      return true;
    }

    this.isLoadingAnalytics = true;
    try {
      const result = await this.requestJson('/api/analytics/overview', false);
      this.renderAnalytics(result.data);
      this.analyticsUpdatedElement.textContent = this.t('updatedAt', { time: this.formatTime(new Date()) });
      return true;
    } catch (error) {
      this.portfolioMetricsElement.innerHTML = this.renderMetricCard('Estado de cartera', 'No disponible', 'loss');
      this.overviewNoteElement.textContent = 'No se pudo cargar la analítica. El sistema volverá a intentarlo automáticamente.';
      this.deskAnalyticsElement.innerHTML = this.renderTableMessage(7, 'No hay métricas de desks disponibles ahora mismo.');
      this.agentAnalyticsElement.innerHTML = this.renderTableMessage(5, 'No hay métricas de agentes disponibles ahora mismo.');
      return false;
    } finally {
      this.isLoadingAnalytics = false;
    }
  }

  async loadModelFingerprints() {
    if (this.isLoadingFingerprints) {
      return true;
    }

    this.isLoadingFingerprints = true;
    try {
      const result = await this.requestJson('/api/models/fingerprints', false);
      this.renderModelFingerprints(result.data);
      this.fingerprintUpdatedElement.textContent = this.t('updatedAt', { time: this.formatTime(new Date()) });
      return true;
    } catch (error) {
      this.modelFingerprintsElement.innerHTML = this.renderTableMessage(8, 'No se pudieron cargar los fingerprints de modelos.');
      this.fingerprintInsightElement.textContent = 'La analítica de modelos no está disponible temporalmente.';
      this.showFingerprintState('El radar de modelos no está disponible temporalmente.');
      return false;
    } finally {
      this.isLoadingFingerprints = false;
    }
  }

  async loadDecisionIntegrity() {
    if (this.isLoadingIntegrity) {
      return true;
    }

    this.isLoadingIntegrity = true;
    try {
      const result = await this.requestJson('/api/analytics/decision-integrity' + this.getDeskQuery(), false);
      this.renderDecisionIntegrity(result.data);
      this.integrityUpdatedElement.textContent = this.t('updatedAt', { time: this.formatTime(new Date()) });
      return true;
    } catch (error) {
      this.renderDecisionIntegrityError();
      return false;
    } finally {
      this.isLoadingIntegrity = false;
    }
  }

  async loadDecisionEvidence() {
    if (this.isLoadingEvidence) {
      return true;
    }

    this.isLoadingEvidence = true;
    try {
      const result = await this.requestJson('/api/audit/receipts' + this.getDeskQuery(), false);
      this.renderDecisionEvidence(result.data);
      this.evidenceUpdatedElement.textContent = this.t('updatedAt', { time: this.formatTime(new Date()) });
      return true;
    } catch (error) {
      this.renderDecisionEvidenceError();
      return false;
    } finally {
      this.isLoadingEvidence = false;
    }
  }

  renderModelFingerprints(data) {
    const response = data && typeof data === 'object' ? data : {};
    const meta = response.meta && typeof response.meta === 'object' ? response.meta : {};
    const providers = Array.isArray(response.providers) ? response.providers : [];

    this.fingerprintProviders = providers;
    this.renderFingerprintInsight(meta, providers);
    this.renderFingerprintTable(providers);
    this.renderFingerprintChart(providers);
  }

  renderFingerprintInsight(meta, providers) {
    const providerCount = this.formatInteger(meta.actualProviderCount);
    const independentDebates = this.formatInteger(meta.independentCrossProviderDebates);

    if (!providers.length) {
      this.fingerprintInsightElement.className = 'fingerprint-insight fingerprint-insight-warning';
      this.fingerprintInsightElement.textContent = 'Aún no hay votos con procedencia de modelo suficiente para construir una huella.';
      return;
    }

    if (!meta.hasCrossProviderEvidence) {
      this.fingerprintInsightElement.className = 'fingerprint-insight fingerprint-insight-warning';
      this.fingerprintInsightElement.textContent = 'Aún no hay evidencia independiente entre proveedores: se observan ' + providerCount + ' motor(es) efectivo(s). Si falta una clave, el agente usa local fallback y no se presenta como diversidad real.';
      return;
    }

    this.fingerprintInsightElement.className = 'fingerprint-insight fingerprint-insight-success';
    this.fingerprintInsightElement.textContent = 'Evidencia multi-proveedor activa: ' + providerCount + ' motores observados en ' + independentDebates + ' debate(s) independientes de primera ronda.';
  }

  renderFingerprintTable(providers) {
    let html = '';

    for (let index = 0; index < providers.length; index += 1) {
      const fingerprint = providers[index] || {};
      const meta = this.getProviderPresentation(fingerprint.provider);
      const models = this.demoSafeMode && fingerprint.provider !== 'local' ? this.t('remoteModelMasked') : Array.isArray(fingerprint.models) && fingerprint.models.length ? fingerprint.models.join(', ') : '—';
      const calibration = fingerprint.calibrationScore === null || fingerprint.calibrationScore === undefined ? this.t('pending') : this.formatPercentage(fingerprint.calibrationScore);

      html += '<tr><td><span class="provider-table-label provider-' + meta.id + '"><i>' + meta.avatar + '</i>' + this.escape(this.demoSafeMode ? meta.label : fingerprint.displayName || meta.label) + '</span></td><td><span class="model-name">' + this.escape(models) + '</span></td><td>' + this.formatInteger(fingerprint.totalVotes) + '</td><td class="profit">' + this.formatPercentage(fingerprint.bullBias) + '</td><td class="loss">' + this.formatPercentage(fingerprint.bearBias) + '</td><td>' + this.formatPercentage(fingerprint.averageConfidence) + '</td><td>' + this.formatPercentage(fingerprint.agreementRate) + '</td><td>' + calibration + '</td></tr>';
    }

    this.modelFingerprintsElement.innerHTML = html || this.renderTableMessage(8, 'Aún no hay fingerprints de modelos disponibles.');
  }

  renderFingerprintChart(providers) {
    if (typeof Chart === 'undefined') {
      this.scheduleChartFallback();
      this.showFingerprintState(this.chartFallbackFailed ? 'El radar no está disponible ahora; la tabla conserva todas las métricas verificables.' : 'Preparando el radar…');
      return;
    }

    if (!providers.length) {
      if (this.fingerprintChart) {
        this.fingerprintChart.destroy();
        this.fingerprintChart = null;
      }
      this.showFingerprintState('Aún no hay historial de proveedores para comparar.');
      return;
    }

    const hasCalibrationData = this.hasFingerprintCalibration(providers);
    const labels = [this.t('bull'), this.t('bear'), this.t('confidence'), this.t('agreement')];
    const datasets = [];

    if (hasCalibrationData) {
      labels.push(this.t('calibration'));
    }

    for (let index = 0; index < providers.length; index += 1) {
      const fingerprint = providers[index] || {};
      const presentation = this.getProviderPresentation(fingerprint.provider);
      const color = presentation.color;
      const calibrationScore = fingerprint.calibrationScore;
      const values = [
        this.getFingerprintNumber(fingerprint.bullBias),
        this.getFingerprintNumber(fingerprint.bearBias),
        this.getFingerprintNumber(fingerprint.averageConfidence),
        this.getFingerprintNumber(fingerprint.agreementRate)
      ];

      if (hasCalibrationData) {
        values.push(calibrationScore === null || calibrationScore === undefined || !Number.isFinite(Number(calibrationScore)) ? null : this.getFingerprintNumber(calibrationScore));
      }

      datasets.push({
        label: this.demoSafeMode ? presentation.label : fingerprint.displayName || presentation.label,
        data: values,
        borderColor: color,
        backgroundColor: this.addTransparency(color, 0.14),
        pointBackgroundColor: color,
        borderWidth: 2,
        pointRadius: 3,
        fingerprint: fingerprint
      });
    }

    if (this.fingerprintChart) {
      this.fingerprintChart.destroy();
    }

    this.fingerprintChart = new Chart(document.getElementById('fingerprint-chart'), {
      type: 'radar',
      data: {
        labels: labels,
        datasets: datasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: '#332b28', usePointStyle: true, boxWidth: 10 } },
          tooltip: {
            callbacks: {
              label: this.getFingerprintTooltipLabel.bind(this)
            }
          }
        },
        scales: {
          r: {
            min: 0,
            max: 100,
            ticks: { display: false },
            grid: { color: 'rgba(53, 43, 40, 0.18)' },
            angleLines: { color: 'rgba(53, 43, 40, 0.23)' },
            pointLabels: { color: '#4c423d', font: { size: 12, weight: '600' } }
          }
        }
      }
    });
    this.hideFingerprintState();
  }

  getFingerprintTooltipLabel(context) {
    const fingerprint = context.dataset.fingerprint || {};
    const label = context.label === this.t('calibration') && (fingerprint.calibrationScore === null || fingerprint.calibrationScore === undefined) ? this.t('pending') : this.formatPercentage(context.raw);

    return context.dataset.label + ' · ' + context.label + ': ' + label;
  }

  hasFingerprintCalibration(providers) {
    const safeProviders = Array.isArray(providers) ? providers : [];

    for (let index = 0; index < safeProviders.length; index += 1) {
      const calibrationScore = safeProviders[index] ? safeProviders[index].calibrationScore : null;
      if (calibrationScore !== null && calibrationScore !== undefined && Number.isFinite(Number(calibrationScore))) {
        return true;
      }
    }

    return false;
  }

  getFingerprintNumber(value) {
    const numericValue = Number(value);

    return Number.isFinite(numericValue) ? Math.max(0, Math.min(100, numericValue)) : 0;
  }

  showFingerprintState(message) {
    this.fingerprintStateElement.textContent = message;
    this.fingerprintStateElement.classList.remove('hidden');
  }

  hideFingerprintState() {
    this.fingerprintStateElement.classList.add('hidden');
  }

  addTransparency(color, opacity) {
    const normalizedColor = typeof color === 'string' ? color.replace('#', '') : '';

    if (!/^[0-9a-f]{6}$/i.test(normalizedColor)) {
      return 'rgba(52, 214, 208, ' + opacity + ')';
    }

    const red = parseInt(normalizedColor.substring(0, 2), 16);
    const green = parseInt(normalizedColor.substring(2, 4), 16);
    const blue = parseInt(normalizedColor.substring(4, 6), 16);
    return 'rgba(' + red + ', ' + green + ', ' + blue + ', ' + opacity + ')';
  }

  renderDecisionIntegrity(data) {
    const report = data && typeof data === 'object' ? data : {};
    const latest = report.latest && typeof report.latest === 'object' ? report.latest : null;

    if (!latest) {
      this.integrityLabElement.innerHTML = this.renderEmptyState('Aún no hay debates auditables.', 'El Decision Integrity Lab se activará automáticamente cuando termine el primer debate.');
      return;
    }

    const summary = latest.summary && typeof latest.summary === 'object' ? latest.summary : {};
    const scoreComponents = latest.scoreComponents && typeof latest.scoreComponents === 'object' ? latest.scoreComponents : {};
    const providerEvidence = latest.providerEvidence && typeof latest.providerEvidence === 'object' ? latest.providerEvidence : {};
    const counterfactuals = Array.isArray(latest.counterfactuals) ? latest.counterfactuals : [];
    const history = Array.isArray(report.history) ? report.history : [];
    const score = this.getIntegrityScore(latest.integrityScore);
    const grade = this.getIntegrityGrade(latest.grade);
    const providerCount = this.formatInteger(summary.actualProviderCount);
    const providerText = summary.isCrossProvider ? providerCount + ' proveedores efectivos observados' : providerCount + ' motor efectivo observado';
    let seatsHtml = '';
    let historyHtml = '';

    for (let index = 0; index < counterfactuals.length; index += 1) {
      const scenario = counterfactuals[index] || {};
      const isPivotal = scenario.changesWeightedDecision === true;
      const classification = isPivotal ? 'pivotal' : 'resilient';
      const label = isPivotal ? 'Voto decisivo' : 'Decisión resistente';
      const outcome = isPivotal ? 'Sin este voto: ' + this.formatDecision(scenario.counterfactualDecision) : 'Se mantiene: ' + this.formatDecision(latest.weightedDecision);

      seatsHtml += '<article class="integrity-seat integrity-seat-' + classification + '"><div class="integrity-seat-heading"><strong>' + this.escape(scenario.agentName || 'Agente') + '</strong><span>' + label + '</span></div><div class="integrity-seat-vote"><b>' + this.formatDecision(scenario.vote) + '</b><small>Contribución ' + this.formatPercentage(scenario.contributionPercent) + '</small></div><p>' + this.escape(outcome) + '</p></article>';
    }

    for (let historyIndex = 0; historyIndex < history.length && historyIndex < 8; historyIndex += 1) {
      const item = history[historyIndex] || {};
      const historyScore = this.getIntegrityScore(item.integrityScore);
      const historyGrade = this.getIntegrityGrade(item.grade);

      historyHtml += '<div class="integrity-history-item"><div><strong>' + this.escape(item.ticker || '—') + '</strong><small>' + this.escape(item.deskName || 'Desk') + ' · ' + this.escape(this.formatIntegrityDate(item.timestamp)) + '</small></div><span class="integrity-history-meter" aria-label="Integridad ' + historyScore + ' sobre 100"><i style="width:' + historyScore + '%"></i></span><b class="integrity-history-score integrity-grade-' + historyGrade + '">' + historyScore + '</b></div>';
    }

    this.integrityLabElement.innerHTML = '<article class="integrity-overview integrity-grade-' + grade + '"><div class="integrity-score" style="--integrity-score:' + score + '%" aria-label="Índice de integridad ' + score + ' sobre 100"><div><strong>' + score + '</strong><span>/100</span></div></div><div class="integrity-summary"><p class="eyebrow">ÚLTIMO VEREDICTO · ' + this.escape(latest.deskName || 'Manual Desk') + '</p><h3>' + this.escape(latest.gradeLabel || 'Evidencia insuficiente') + ' <span class="integrity-action">' + this.formatDecision(latest.weightedDecision) + '</span></h3><p>El voto ponderado de <strong>' + this.formatInteger(summary.agentCount) + ' agentes</strong> se mantiene en <strong>' + this.formatInteger(summary.resilientScenarios) + ' de ' + this.formatInteger(summary.agentCount) + '</strong> escenarios al retirar un asiento.</p><div class="integrity-context"><span>' + this.escape(latest.ticker || '—') + '</span><span>Chairman: ' + this.formatDecision(latest.chairmanDecision) + '</span><span>' + this.escape(this.formatAction(latest.action)) + '</span></div></div></article><div class="integrity-stat-grid"><article><span>RESILIENCIA</span><strong>' + this.formatPercentage(scoreComponents.resilienceRate) + '</strong><small>Escenarios sin cambio de voto</small></article><article><span>MARGEN PONDERADO</span><strong>' + this.formatPercentage(scoreComponents.weightedMarginPercent) + '</strong><small>Ventaja sobre la segunda opción</small></article><article><span>ACUERDO BRUTO</span><strong>' + this.formatPercentage(scoreComponents.rawAgreementRate) + '</strong><small>Coincidencia sin ponderar</small></article><article><span>EVIDENCIA IA</span><strong>' + this.escape(providerCount) + '</strong><small>' + this.escape(providerText) + '</small></article></div><div class="integrity-seats"><div class="integrity-subheading"><div><p class="eyebrow">SEAT REMOVAL TEST</p><h3>¿Quién era realmente decisivo?</h3></div><span>' + this.formatInteger(summary.pivotalAgents) + ' voto(s) decisivo(s)</span></div><div class="integrity-seat-grid">' + (seatsHtml || this.renderEmptyState('No hay votos para auditar.', 'El debate no contiene suficientes opiniones válidas.')) + '</div></div><div class="integrity-history"><div class="integrity-subheading"><div><p class="eyebrow">TRAZA DE ROBUSTEZ</p><h3>Últimos debates auditados</h3></div><span>' + this.formatInteger(report.meta && report.meta.debatesAnalyzed) + ' analizados</span></div>' + (historyHtml || this.renderEmptyState('Sin historial de auditoría.', 'Los siguientes debates aparecerán aquí automáticamente.')) + '</div><p class="integrity-disclaimer">Prueba contrafactual: se retira un voto y se recalcula exclusivamente el comité ponderado. No se inventa una nueva respuesta del chairman, del riesgo ni del mercado.</p>';
  }

  renderDecisionIntegrityError() {
    this.integrityUpdatedElement.textContent = '';
    this.integrityLabElement.innerHTML = this.renderEmptyState('La auditoría no está disponible ahora.', 'El dashboard volverá a intentarlo automáticamente sin afectar al resto de datos.');
  }

  renderDecisionEvidence(data) {
    const report = data && typeof data === 'object' ? data : {};
    const latest = report.latest && typeof report.latest === 'object' ? report.latest : null;
    const meta = report.meta && typeof report.meta === 'object' ? report.meta : {};
    const signing = report.signing && typeof report.signing === 'object' ? report.signing : {};

    if (!latest) {
      this.evidenceLedgerElement.innerHTML = this.renderEmptyState('Aún no hay recibos de evidencia.', 'El primer debate nuevo sellará automáticamente su snapshot verificable.');
      return;
    }

    const presentation = this.getEvidencePresentation(latest.verificationState);
    const receipt = latest.receipt && typeof latest.receipt === 'object' ? latest.receipt : null;
    const receiptHash = receipt && typeof receipt.receiptHash === 'string' ? receipt.receiptHash : '';
    const signingText = signing.enabled === true ? 'Firma HMAC-SHA256 activa' : 'Digest SHA-256 sin firma configurada';
    const verificationUrl = latest.sessionId ? '/api/audit/receipts/' + encodeURIComponent(latest.sessionId) : '';
    const recordCount = this.formatInteger(meta.recordsAnalyzed);
    const verifiedCount = this.formatInteger(meta.verifiedReceipts);
    const signedCount = this.formatInteger(meta.signedReceipts);
    const legacyCount = this.formatInteger(meta.legacyRecords);
    const action = this.formatAction(latest.action);
    const timestamp = this.formatEvidenceTimestamp(latest.timestamp);
    const receiptHtml = receiptHash ? '<code>' + this.escape(this.shortenHash(receiptHash)) + '</code>' : '<span>Sin recibo</span>';
    const verificationLink = verificationUrl ? '<a class="evidence-verify-link" href="' + this.escape(verificationUrl) + '" target="_blank" rel="noopener">Verificar JSON <span aria-hidden="true">↗</span></a>' : '';

    this.evidenceLedgerElement.innerHTML = '<article class="evidence-overview evidence-state-' + presentation.id + '"><div class="evidence-seal" aria-hidden="true"><span>' + presentation.icon + '</span></div><div class="evidence-summary"><p class="eyebrow">ÚLTIMO RECIBO · ' + this.escape(latest.deskName || 'Manual Desk') + '</p><h3>' + this.escape(presentation.title) + '</h3><p>' + this.escape(presentation.description) + '</p><div class="evidence-context"><span>' + this.escape(latest.ticker || '—') + '</span><span>' + this.escape(action) + '</span><span>' + this.escape(timestamp) + '</span></div></div><div class="evidence-actions"><span class="evidence-signing">' + this.escape(signingText) + '</span>' + verificationLink + '</div></article><div class="evidence-stat-grid"><article><span>REGISTROS</span><strong>' + recordCount + '</strong><small>Debates auditados</small></article><article><span>FIRMADOS</span><strong>' + signedCount + '</strong><small>Con autenticación HMAC</small></article><article><span>VERIFICADOS</span><strong>' + verifiedCount + '</strong><small>Snapshot y firma válidos</small></article><article><span>LEGACY</span><strong>' + legacyCount + '</strong><small>Previos al ledger</small></article></div><article class="evidence-receipt"><div><p class="eyebrow">DECISION RECEIPT</p><h3>Huella del debate</h3><p>El hash cubre datos de mercado, rondas de votación, veredicto, controles de riesgo y trade enlazado.</p></div><div class="evidence-hash"><span>SHA-256</span>' + receiptHtml + '</div></article><p class="evidence-disclaimer">La verificación detecta cambios en el registro actual. Una firma HMAC requiere configurar <code>AUDIT_SIGNING_SECRET</code>; sin ella, el panel no presenta un digest como prueba de autoría.</p>';
  }

  renderDecisionEvidenceError() {
    this.evidenceUpdatedElement.textContent = '';
    this.evidenceLedgerElement.innerHTML = this.renderEmptyState('El Proof Ledger no está disponible ahora.', 'El dashboard volverá a comprobar la evidencia sin afectar al resto del sistema.');
  }

  getEvidencePresentation(state) {
    if (state === 'verified') {
      return { id: 'verified', icon: '✓', title: 'Recibo firmado y verificado', description: 'El snapshot actual coincide y la firma del servidor es válida.' };
    }
    if (state === 'digest_matches') {
      return { id: 'digest', icon: '#', title: 'Digest coincidente', description: 'El snapshot no ha cambiado desde el sellado, pero aún no hay una firma HMAC configurada.' };
    }
    if (state === 'unverifiable') {
      return { id: 'unverifiable', icon: '?', title: 'Digest intacto; firma no disponible', description: 'El registro coincide, pero esta instancia no tiene la clave necesaria para validar su firma.' };
    }
    if (state === 'altered' || state === 'signature_mismatch') {
      return { id: 'alert', icon: '!', title: 'La verificación requiere revisión', description: 'La evidencia persistida no coincide con la comprobación criptográfica actual.' };
    }

    return { id: 'legacy', icon: '·', title: 'Registro anterior al ledger', description: 'Este debate se conserva para trazabilidad, pero fue creado antes de activar los recibos de evidencia.' };
  }

  shortenHash(value) {
    const hash = typeof value === 'string' ? value : '';

    return hash.length > 28 ? hash.slice(0, 14) + '…' + hash.slice(-12) : hash || 'Sin hash';
  }

  formatEvidenceTimestamp(value) {
    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? this.t('noDate') : this.formatDateTime(date);
  }

  getIntegrityScore(value) {
    const numericValue = Number(value);

    return Number.isFinite(numericValue) ? Math.round(Math.max(0, Math.min(100, numericValue))) : 0;
  }

  getIntegrityGrade(value) {
    return value === 'robust' || value === 'stable' || value === 'fragile' ? value : 'insufficient';
  }

  formatDecision(value) {
    if (value === 'buy') {
      return this.t('buy');
    }
    if (value === 'sell') {
      return this.t('sell');
    }

    return this.t('hold');
  }

  formatAction(value) {
    return value === 'open_position' ? this.t('openPosition') : this.t('noAction');
  }

  formatIntegrityDate(value) {
    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? this.t('noDate') : this.formatDateTime(date);
  }

  renderAnalytics(analytics) {
    const safeAnalytics = analytics && typeof analytics === 'object' ? analytics : {};
    const portfolio = safeAnalytics.portfolio && typeof safeAnalytics.portfolio === 'object' ? safeAnalytics.portfolio : {};
    const desks = Array.isArray(safeAnalytics.desks) ? safeAnalytics.desks : [];
    const agents = Array.isArray(safeAnalytics.agents) ? safeAnalytics.agents : [];

    this.portfolioMetricsElement.innerHTML = this.renderMetricCard(this.t('capital'), this.formatCurrency(portfolio.currentCapital)) + this.renderMetricCard(this.t('realizedPnl'), this.formatSignedCurrency(portfolio.realizedPnL), this.getPnlClass(portfolio.realizedPnL)) + this.renderMetricCard(this.t('openPositions'), this.formatInteger(portfolio.openPositions)) + this.renderMetricCard(this.t('openExposure'), this.formatPercentage(portfolio.openExposurePercent)) + this.renderMetricCard(this.t('maxDrawdown'), this.formatPercentage(portfolio.maxDrawdownPercent)) + this.renderMetricCard(this.t('profitFactor'), this.formatNullableNumber(portfolio.profitFactor));
    this.overviewNoteElement.textContent = this.t('portfolioNote');
    this.renderDeskAnalytics(desks);
    this.renderAgentAnalytics(agents);
  }

  renderLoadingMetrics() {
    let html = '';

    for (let index = 0; index < 6; index += 1) {
      html += '<article class="metric-card metric-card-loading" aria-hidden="true"><span></span><strong></strong></article>';
    }

    this.portfolioMetricsElement.innerHTML = html;
  }

  renderMetricCard(label, value, valueClass) {
    return '<article class="metric-card"><span>' + label + '</span><strong class="' + (valueClass || '') + '">' + value + '</strong></article>';
  }

  renderDeskAnalytics(desks) {
    let html = '';

    for (let index = 0; index < desks.length; index += 1) {
      const desk = desks[index] || {};
      const closeReasons = desk.closeReasons && typeof desk.closeReasons === 'object' ? desk.closeReasons : {};
      html += '<tr><td><strong>' + this.escape(desk.deskName || this.t('unnamedDesk')) + '</strong></td><td>' + this.formatInteger(desk.openPositions) + '</td><td>' + this.formatPercentage(desk.openExposurePercent) + '</td><td>' + this.formatPercentage(desk.winRate) + '</td><td>' + this.formatNullableNumber(desk.profitFactor) + '</td><td>' + this.formatPercentage(desk.maxDrawdownPercent) + '</td><td><span class="target-pair">' + this.formatInteger(closeReasons.takeProfit) + ' TP</span> <span class="target-pair target-pair-loss">' + this.formatInteger(closeReasons.stopLoss) + ' SL</span></td></tr>';
    }

    this.deskAnalyticsElement.innerHTML = html || this.renderTableMessage(7, 'Aún no hay métricas de desks.');
  }

  renderAgentAnalytics(agents) {
    let html = '';
    const maximumRows = Math.min(15, agents.length);

    for (let index = 0; index < maximumRows; index += 1) {
      const agent = agents[index] || {};
      const confidence = Number(agent.averageConfidence);
      html += '<tr><td><strong>' + this.escape(agent.agentName || this.t('agent')) + '</strong></td><td>' + this.escape(agent.deskName || this.t('global')) + '</td><td>' + this.formatPercentage(agent.accuracy) + '</td><td>' + this.formatInteger(agent.totalVotes) + '</td><td>' + this.formatPercentage(Number.isFinite(confidence) ? confidence * 100 : null) + '</td></tr>';
    }

    this.agentAnalyticsElement.innerHTML = html || this.renderTableMessage(5, 'Todavía no hay votos cerrados para evaluar.');
  }

  renderLatestDebate(result) {
    if (result.notFound) {
      const selectedDesk = this.deskFilterElement.value;
      const deskText = selectedDesk ? ' · ' + this.escape(selectedDesk) : '';
      this.metaElement.textContent = '';
      this.hideAgreementSummary();
      this.debateNoticeElement.textContent = 'Aún no se ha registrado ningún debate' + deskText + '. El scheduler lo mostrará cuando complete el próximo ciclo.';
      this.roundsElement.innerHTML = this.renderEmptyState('Aún no hay deliberaciones que mostrar.', 'El sistema seguirá comprobando nuevos ciclos automáticamente.');
      this.chairmanElement.classList.add('hidden');
      return;
    }

    const debate = result.data && typeof result.data === 'object' ? result.data : {};
    const timestamp = debate.timestamp ? new Date(debate.timestamp) : null;
    const deskName = debate.deskName ? this.escape(debate.deskName) + ' · ' : '';
    const provider = this.getProviderLabel(debate.provider);

    this.metaElement.textContent = deskName + this.escape(debate.ticker || this.t('tickerUnavailable')) + (timestamp && !Number.isNaN(timestamp.getTime()) ? ' · ' + this.formatDateTime(timestamp) : '');
    this.debateNoticeElement.textContent = this.t('sessionLabel', { session: this.escape(debate.sessionId || this.t('noIdentifier')) }) + (provider ? ' · ' + provider : '');
    this.renderAgreementSummary(debate.modelAgreement);
    this.roundsElement.innerHTML = this.renderWarRoomRound(this.t('round1'), '01', debate.round1, debate.round1Failures, timestamp) + this.renderWarRoomRound(this.t('round2'), '02', debate.round2, debate.round2Failures, timestamp);
    this.renderChairmanVerdict(debate.chairmanVerdict);
  }

  renderLatestDebateError() {
    this.metaElement.textContent = '';
    this.hideAgreementSummary();
    this.debateNoticeElement.textContent = 'No se pudo consultar el último debate. El dashboard volverá a intentarlo automáticamente.';
    this.roundsElement.innerHTML = this.renderEmptyState('Debate no disponible temporalmente.', 'Comprueba la conexión con el servidor.');
    this.chairmanElement.classList.add('hidden');
  }

  renderAgreementSummary(modelAgreement) {
    const agreement = modelAgreement && modelAgreement.round1 && typeof modelAgreement.round1 === 'object' ? modelAgreement.round1 : null;

    if (!agreement) {
      this.hideAgreementSummary();
      return;
    }

    const rate = this.formatPercentage(agreement.agreementRate);
    const consensus = this.normalizeVote(agreement.consensusVote);
    const actualProviderCount = this.formatInteger(agreement.uniqueProviderCount);
    const requestedProviderCount = this.formatInteger(agreement.uniqueRequestedProviderCount);
    let explanation = '';
    let stateClass = 'agreement-summary agreement-summary-warning';

    if (agreement.isCrossProvider) {
      stateClass = 'agreement-summary agreement-summary-success';
      explanation = rate + ' de acuerdo independiente entre ' + actualProviderCount + ' proveedores reales. Consenso de primera ronda: ' + consensus + '.';
    } else {
      explanation = 'Acuerdo de primera ronda: ' + rate + ', pero solo ' + actualProviderCount + ' motor efectivo. Se solicitaron ' + requestedProviderCount + ' proveedores; no se interpreta como confirmación multi-modelo.';
    }

    this.agreementSummaryElement.className = stateClass;
    this.agreementSummaryElement.innerHTML = '<span class="agreement-summary-label">ACUERDO ENTRE MODELOS</span><strong>' + this.escape(explanation) + '</strong>';
  }

  hideAgreementSummary() {
    this.agreementSummaryElement.className = 'agreement-summary hidden';
    this.agreementSummaryElement.textContent = '';
  }

  renderWarRoomRound(title, roundNumber, opinions, failures, timestamp) {
    let html = '<section class="war-room-round"><div class="war-room-round-heading"><span>' + this.escape(roundNumber) + '</span><div><h3>' + this.escape(title) + '</h3><p>' + (roundNumber === '01' ? this.t('independentRound') : this.t('peerReview')) + '</p></div></div><div class="war-room-feed">';
    const safeOpinions = Array.isArray(opinions) ? opinions : [];
    const safeFailures = Array.isArray(failures) ? failures : [];

    if (!safeOpinions.length && !safeFailures.length) {
      return html + this.renderEmptyState('No hay respuestas registradas para esta ronda.', 'El siguiente ciclo volverá a consultar a los agentes.') + '</div></section>';
    }

    for (let index = 0; index < safeOpinions.length; index += 1) {
      const opinion = safeOpinions[index] || {};
      const presentation = this.getProviderPresentation(opinion.provider);
      const vote = this.normalizeVote(opinion.vote);
      const provenanceTrace = this.getProvenanceTrace(opinion);
      const provenanceHtml = provenanceTrace ? '<small>' + this.escape(provenanceTrace) + '</small>' : '';
      const messageTime = timestamp && !Number.isNaN(timestamp.getTime()) ? this.formatTime(timestamp) : this.t('now');

      html += '<article class="war-message provider-' + presentation.id + '"><div class="provider-avatar" aria-hidden="true">' + this.escape(presentation.avatar) + '</div><div class="war-bubble"><div class="war-message-meta"><strong>' + this.escape(opinion.agentName || this.t('agent')) + '</strong><span class="provider-chip provider-' + presentation.id + '">' + this.escape(presentation.label) + '</span><time>' + messageTime + '</time></div><div class="war-message-signals"><span class="vote vote-' + vote + '">' + this.formatDecision(vote) + '</span><span>' + this.t('confidenceLabel') + ' ' + this.formatPercentage(Number(opinion.confidence) * 100) + '</span><span>' + this.t('weightLabel') + ' ' + this.formatNullableNumber(opinion.weight) + '</span></div><p>' + this.escape(opinion.opinion || this.t('noOpinion')) + '</p>' + provenanceHtml + '</div></article>';
    }

    for (let index = 0; index < safeFailures.length; index += 1) {
      const failure = safeFailures[index] || {};
      const requestedPresentation = this.getProviderPresentation(failure.requestedProvider);
      html += '<div class="war-failure"><span class="provider-avatar provider-' + requestedPresentation.id + '" aria-hidden="true">' + this.escape(requestedPresentation.avatar) + '</span><div><strong>' + this.escape(failure.agentName || 'Agente') + '</strong><span>' + this.getSafeFailureMessage(failure.message) + '</span></div></div>';
    }

    return html + '</div></section>';
  }

  renderRound(title, opinions, failures) {
    let html = '<article class="round"><h3>' + title + '</h3>';
    const safeOpinions = Array.isArray(opinions) ? opinions : [];
    const safeFailures = Array.isArray(failures) ? failures : [];

    if (!safeOpinions.length && !safeFailures.length) {
      return html + '<p class="empty">No hay respuestas registradas para esta ronda.</p></article>';
    }

    for (let index = 0; index < safeOpinions.length; index += 1) {
      const opinion = safeOpinions[index] || {};
      const provider = this.getProviderLabel(opinion.provider);
      const vote = this.normalizeVote(opinion.vote);
      html += '<article class="agent-card agent-' + this.escape(opinion.agentName || this.t('unknown')) + '"><div class="agent-card-heading"><strong>' + this.escape(opinion.agentName || this.t('agent')) + '</strong><span class="vote vote-' + vote + '">' + this.formatDecision(vote) + '</span></div><small>' + this.t('confidenceLabel') + ' ' + this.formatPercentage(Number(opinion.confidence) * 100) + ' · ' + this.t('weightLabel') + ' ' + this.formatNullableNumber(opinion.weight) + (provider ? ' · ' + provider : '') + '</small><p>' + this.escape(opinion.opinion || this.t('noOpinion')) + '</p></article>';
    }

    for (let index = 0; index < safeFailures.length; index += 1) {
      const failure = safeFailures[index] || {};
      html += '<div class="round-notice"><strong>' + this.escape(failure.agentName || 'Agente') + '</strong><span>' + this.getSafeFailureMessage(failure.message) + '</span></div>';
    }

    return html + '</article>';
  }

  renderChairmanVerdict(verdict) {
    const safeVerdict = verdict && typeof verdict === 'object' ? verdict : null;

    if (!safeVerdict) {
      this.chairmanElement.classList.add('hidden');
      return;
    }

    const decision = this.escape(safeVerdict.finalDecision ? this.formatDecision(safeVerdict.finalDecision) : this.t('noDecision'));
    const confidence = this.formatPercentage(Number(safeVerdict.confidenceScore) * 100);
    const presentation = this.getProviderPresentation(safeVerdict.provider);
    const provenanceTrace = this.getProvenanceTrace(safeVerdict);
    const provenanceHtml = provenanceTrace ? '<small>' + this.escape(provenanceTrace) + '</small>' : '';
    const rationale = this.escape(safeVerdict.rationale || this.t('noRationale'));

    this.chairmanElement.classList.remove('hidden');
    this.chairmanElement.innerHTML = '<div class="chairman-pin"><span>' + this.t('pinnedVerdict') + '</span><span class="provider-chip provider-' + presentation.id + '">' + this.escape(presentation.avatar + ' ' + presentation.label) + '</span></div><p class="eyebrow">' + this.t('chairmanVerdict') + '</p><h3>' + decision + ' <span>' + confidence + '</span></h3><p>' + rationale + '</p>' + provenanceHtml;
  }

  getProvenanceTrace(record) {
    const values = [];
    const model = record && typeof record.model === 'string' ? record.model.trim() : '';
    const provider = record && typeof record.provider === 'string' ? record.provider.trim().toLowerCase() : '';
    const requestedProvider = record && typeof record.requestedProvider === 'string' ? record.requestedProvider.trim().toLowerCase() : '';

    if (this.demoSafeMode && provider && provider !== 'local') {
      values.push(this.t('remoteProvenanceVerified'));
    } else if (model) {
      values.push(model);
    }
    if (!this.demoSafeMode && provider === 'local' && requestedProvider && requestedProvider !== 'local') {
      values.push(this.t('requestedProvider', { provider: this.getProviderPresentation(requestedProvider).label }));
    }

    return values.join(' · ');
  }

  getSafeFailureMessage(message) {
    const text = typeof message === 'string' ? message.toLowerCase() : '';

    if (text.indexOf('api key') !== -1 || text.indexOf('openaiservice') !== -1 || text.indexOf('groq') !== -1) {
      return 'Esta sesión se registró con un proveedor de inferencia no disponible. Los siguientes ciclos usarán la configuración actual.';
    }

    return 'No se recibió una respuesta utilizable de este agente en esta ronda.';
  }

  normalizeVote(value) {
    if (value === 'buy' || value === 'sell' || value === 'hold') {
      return value;
    }

    return 'hold';
  }

  getProviderLabel(provider) {
    const presentation = this.getProviderPresentation(provider);

    return provider ? presentation.label : '';
  }

  getProviderPresentation(provider) {
    const identifier = typeof provider === 'string' ? provider.trim().toLowerCase() : 'local';
    const resolvedIdentifier = this.providerPresentation[identifier] ? identifier : 'local';
    const presentation = this.providerPresentation[resolvedIdentifier];

    if (this.demoSafeMode && resolvedIdentifier !== 'local') {
      return {
        id: resolvedIdentifier,
        label: this.t('remoteRoute', { route: this.getDemoSafeRoute(resolvedIdentifier) }),
        avatar: this.getDemoSafeRoute(resolvedIdentifier),
        color: presentation.color
      };
    }

    return {
      id: resolvedIdentifier,
      label: resolvedIdentifier === 'local' ? this.t('localFallback') : presentation.label,
      avatar: presentation.avatar,
      color: presentation.color
    };
  }

  getDemoSafeRoute(provider) {
    const routes = { groq: 'A', mistral: 'B', gemini: 'C', cerebras: 'D', github: 'E' };

    return routes[provider] || 'R';
  }

  renderHistory(trades) {
    const safeTrades = Array.isArray(trades) ? trades : [];
    let html = '';

    for (let index = 0; index < safeTrades.length; index += 1) {
      const trade = safeTrades[index] || {};
      const profitLoss = Number(trade.profitLoss);
      const hasProfitLoss = Number.isFinite(profitLoss);
      const status = trade.status === 'open' ? this.t('open') : trade.status === 'closed' ? this.t('closed') : this.escape(trade.status || this.t('unknown'));
      const statusClass = trade.status === 'open' ? 'status-open' : 'status-closed';
      const closeReason = this.getCloseReasonLabel(trade.closeReason);
      const timestamp = trade.timestamp ? new Date(trade.timestamp) : null;
      const stopLoss = this.formatNullableCurrency(trade.stopLossPrice);
      const takeProfit = this.formatNullableCurrency(trade.takeProfitPrice);
      const exitNote = closeReason ? '<small>' + closeReason + '</small>' : '';

      html += '<tr><td>' + (timestamp && !Number.isNaN(timestamp.getTime()) ? this.formatDateTime(timestamp) : '—') + '</td><td>' + this.escape(trade.deskName || 'Manual Desk') + '</td><td><strong>' + this.escape(trade.ticker || '—') + '</strong></td><td>' + this.formatCurrency(trade.entryPrice) + '</td><td><span class="target-pair target-pair-loss">SL ' + stopLoss + '</span><span class="target-pair">TP ' + takeProfit + '</span></td><td class="' + (hasProfitLoss ? this.getPnlClass(profitLoss) : '') + '">' + (hasProfitLoss ? this.formatSignedCurrency(profitLoss) : '—') + '</td><td>' + (trade.result ? this.escape(trade.result) : '—') + exitNote + '</td><td><span class="trade-status ' + statusClass + '">' + status + '</span></td></tr>';
    }

    this.tradesElement.innerHTML = html || this.renderTableMessage(8, 'No hay trades para el filtro seleccionado.');
    this.tradesSummaryElement.textContent = safeTrades.length ? this.formatInteger(safeTrades.length) + ' operaciones mostradas' : '';
  }

  renderHistoryError() {
    this.tradesElement.innerHTML = this.renderTableMessage(8, 'No se pudo cargar el historial de trades.');
    this.tradesSummaryElement.textContent = '';
  }

  getCloseReasonLabel(closeReason) {
    if (closeReason === 'take_profit') {
      return 'Take profit';
    }
    if (closeReason === 'stop_loss') {
      return 'Stop loss';
    }
    if (closeReason === 'evaluation_window') {
      return 'Ventana de evaluación';
    }

    return '';
  }

  renderWeights(data) {
    const activeWeights = data && Array.isArray(data.active) ? data.active : [];
    const selectedDesk = this.deskFilterElement.value;
    const groups = { 'Modelo global': [] };
    const groupNames = ['Modelo global'];

    for (let index = 0; index < activeWeights.length; index += 1) {
      const item = activeWeights[index] || {};
      const parsed = this.parseWeightName(item.agentName);

      if (selectedDesk && parsed.group !== 'Modelo global' && parsed.group !== selectedDesk) {
        continue;
      }
      if (!Object.prototype.hasOwnProperty.call(groups, parsed.group)) {
        groups[parsed.group] = [];
        groupNames.push(parsed.group);
      }
      groups[parsed.group].push({ agentName: parsed.agentName, weight: Number(item.weight) });
    }

    let html = '';
    for (let groupIndex = 0; groupIndex < groupNames.length; groupIndex += 1) {
      const groupName = groupNames[groupIndex];
      const items = groups[groupName];

      if (!items.length) {
        continue;
      }
      html += '<article class="weight-group"><h3>' + this.escape(groupName) + '</h3>';
      for (let itemIndex = 0; itemIndex < items.length; itemIndex += 1) {
        const item = items[itemIndex];
        const weight = Number.isFinite(item.weight) ? Math.max(0.2, Math.min(2, item.weight)) : 1;
        const percentage = Math.round((weight - 0.2) / 1.8 * 100);
        html += '<div class="weight"><div class="weight-label"><strong>' + this.escape(item.agentName) + '</strong><span>' + this.formatNullableNumber(weight) + ' / 2,00</span></div><div class="bar" aria-label="Peso de ' + this.escape(item.agentName) + ': ' + this.formatNullableNumber(weight) + ' sobre 2"><i style="width:' + percentage + '%"></i></div></div>';
      }
      html += '</article>';
    }

    this.weightsElement.innerHTML = html || this.renderEmptyState('No hay pesos disponibles para este desk.', 'Los pesos aparecen cuando el servidor termina de cargar sus agentes.');
  }

  renderWeightsError() {
    this.weightsElement.innerHTML = this.renderEmptyState('No se pudieron cargar los pesos.', 'El dashboard volverá a intentarlo automáticamente.');
  }

  parseWeightName(value) {
    const name = typeof value === 'string' ? value : 'Agente';
    const separator = ' / ';
    const separatorIndex = name.indexOf(separator);

    if (separatorIndex === -1) {
      return { group: 'Modelo global', agentName: name };
    }

    return {
      group: name.substring(0, separatorIndex),
      agentName: name.substring(separatorIndex + separator.length)
    };
  }

  renderTableMessage(colspan, message) {
    return '<tr><td colspan="' + colspan + '" class="empty">' + this.escape(message) + '</td></tr>';
  }

  renderEmptyState(title, description) {
    return '<div class="empty-state"><strong>' + this.escape(title) + '</strong><span>' + this.escape(description) + '</span></div>';
  }

  setConnectionStatus(state, text) {
    this.connectionStatusElement.className = 'connection-status status-' + state;
    this.connectionStatusElement.innerHTML = '<i></i> ' + this.escape(text);
  }

  setRefreshButtonState(isLoading) {
    this.refreshButton.disabled = isLoading;
    this.refreshButton.textContent = isLoading ? this.t('updating') : this.t('refreshNow');
  }

  getDeskColor(deskName, index) {
    const fallbackColors = ['#6f2434', '#9a7541', '#536964'];

    return this.deskColors[deskName] || fallbackColors[index % fallbackColors.length];
  }

  getPnlClass(value) {
    const numericValue = Number(value);

    return numericValue > 0 ? 'profit' : numericValue < 0 ? 'loss' : '';
  }

  formatCurrency(value) {
    if (this.isMissingValue(value)) {
      return '—';
    }
    const numericValue = Number(value);

    return Number.isFinite(numericValue) ? this.currencyFormatter.format(numericValue) : '—';
  }

  formatNullableCurrency(value) {
    return this.isMissingValue(value) ? '—' : this.formatCurrency(value);
  }

  formatCompactCurrency(value) {
    const numericValue = Number(value);

    if (!Number.isFinite(numericValue)) {
      return '—';
    }
    if (Math.abs(numericValue) >= 1000) {
      return Math.round(numericValue / 1000) + 'k';
    }

    return this.decimalFormatter.format(numericValue);
  }

  formatSignedCurrency(value) {
    if (this.isMissingValue(value)) {
      return '—';
    }
    const numericValue = Number(value);

    if (!Number.isFinite(numericValue)) {
      return '—';
    }

    return (numericValue > 0 ? '+' : '') + this.currencyFormatter.format(numericValue);
  }

  formatPercentage(value) {
    if (this.isMissingValue(value)) {
      return '—';
    }
    const numericValue = Number(value);

    return Number.isFinite(numericValue) ? this.decimalFormatter.format(numericValue) + '%' : '—';
  }

  formatNullableNumber(value) {
    if (this.isMissingValue(value)) {
      return '—';
    }
    const numericValue = Number(value);

    return Number.isFinite(numericValue) ? this.decimalFormatter.format(numericValue) : '—';
  }

  formatInteger(value) {
    const numericValue = Number(value);

    return Number.isFinite(numericValue) ? String(Math.round(numericValue)) : '0';
  }

  isMissingValue(value) {
    return value === null || value === undefined || value === '';
  }

  formatTime(value) {
    return value.toLocaleTimeString(this.i18n.getLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  formatDateTime(value) {
    return value.toLocaleString(this.i18n.getLocale(), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  formatChartDate(timestamp) {
    return new Date(timestamp).toLocaleString(this.i18n.getLocale(), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  escape(value) {
    const element = document.createElement('div');
    element.textContent = String(value);
    return element.innerHTML;
  }
}

const dashboard = new Dashboard();
dashboard.initialize();
