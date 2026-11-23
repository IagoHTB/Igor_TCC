const state = {
  mode: "simulation",
  scenario: "clean",

  irradiance: 812,
  voltage: 20.12,
  current: 4.72,
  power: 94.9,
  temperature: 46.3,
  performance: 82,

  cleaning: false,
  cleaningProgress: 0,

  esp32Connected: false,
  esp32Endpoint: null,
  emergency: false,
  physicalCleaning: false,

  history: {
    simulation: {
      labels: [],
      power: [],
      current: [],
      temperature: [],
      irradiance: []
    },

    real: {
      labels: [],
      power: [],
      current: [],
      temperature: [],
      irradiance: []
    }
  }
};


// ============================================================
// ESP32 — SEM IP FIXO
// ============================================================

function getEsp32Endpoints() {

  const endpoints = [];

  const host =
    window.location.hostname;


  // Se o dashboard estiver hospedado
  // dentro do próprio ESP32, usa o mesmo endereço.

  if (
    window.location.protocol === "http:" &&
    host !== "localhost" &&
    host !== "127.0.0.1" &&
    (
      window.location.port === "" ||
      window.location.port === "80"
    )
  ) {

    endpoints.push(
      `${window.location.origin}/dados`
    );

  }


  // Nome fixo via mDNS.

  endpoints.push(
    "http://solar-monitor.local/dados"
  );


  // Caso o ESP32 esteja funcionando
  // como ponto de acesso TCC-Solar.

  endpoints.push(
    "http://192.168.4.1/dados"
  );


  // Remove duplicados.

  return [
    ...new Set(endpoints)
  ];
}


const FETCH_TIMEOUT_MS = 1800;

let readingRealData = false;


async function fetchWithTimeout(
  url,
  options = {},
  timeout = FETCH_TIMEOUT_MS
) {

  const controller =
    new AbortController();

  const timer =
    setTimeout(
      () => controller.abort(),
      timeout
    );


  try {

    return await fetch(
      url,
      {
        ...options,
        signal: controller.signal
      }
    );

  }

  finally {

    clearTimeout(timer);

  }
}


// ============================================================
// HISTÓRICO
// ============================================================

const HISTORY_STORAGE_KEY =
  "solarMonitorHistoryV2";


// Salva um ponto a cada 5 segundos.

const HISTORY_SAMPLE_INTERVAL =
  5000;


// 720 pontos × 5 segundos
// aproximadamente 1 hora.

const MAX_HISTORY_POINTS =
  720;


let lastHistorySample = 0;


function emptyHistory() {

  return {

    labels: [],

    power: [],

    current: [],

    temperature: [],

    irradiance: []

  };

}


function normalizeHistory(
  history
) {

  const normalized =
    emptyHistory();


  if (
    !history ||
    typeof history !== "object"
  ) {

    return normalized;

  }


  for (
    const key
    of Object.keys(normalized)
  ) {

    normalized[key] =
      Array.isArray(history[key])
        ? history[key]
        : [];

  }


  const lengths =
    Object
      .values(normalized)
      .map(
        array => array.length
      );


  const minLength =
    Math.min(...lengths);


  for (
    const key
    of Object.keys(normalized)
  ) {

    normalized[key] =
      normalized[key]
        .slice(-minLength);

  }


  return normalized;
}


function loadHistory() {

  try {

    const saved =
      localStorage.getItem(
        HISTORY_STORAGE_KEY
      );


    if (!saved) {

      return;

    }


    const parsed =
      JSON.parse(saved);


    state.history.simulation =
      normalizeHistory(
        parsed.simulation
      );


    state.history.real =
      normalizeHistory(
        parsed.real
      );

  }

  catch (error) {

    console.warn(
      "Nao foi possivel carregar o historico:",
      error
    );

  }
}


function saveHistory() {

  try {

    localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(
        state.history
      )
    );

  }

  catch (error) {

    console.warn(
      "Nao foi possivel salvar o historico:",
      error
    );

  }
}


function currentHistory() {

  return state.history[
    state.mode
  ];

}


function trimHistory(
  history
) {

  while (
    history.labels.length >
    MAX_HISTORY_POINTS
  ) {

    history.labels.shift();

    history.power.shift();

    history.current.shift();

    history.temperature.shift();

    history.irradiance.shift();

  }
}


// ============================================================
// CENÁRIOS DE SIMULAÇÃO
// ============================================================

const scenarios = {

  clean: {

    name: "PAINEL LIMPO",

    irradiance: 850,

    voltage: 20.5,

    current: 5.0,

    temperature: 43,

    performance: 100,

    efficiency: 1

  },


  light: {

    name: "SUJEIRA LEVE",

    irradiance: 760,

    voltage: 20.1,

    current: 4.45,

    temperature: 45,

    performance: 88,

    efficiency: 0.88

  },


  moderate: {

    name: "SUJEIRA MODERADA",

    irradiance: 640,

    voltage: 19.6,

    current: 3.65,

    temperature: 48,

    performance: 70,

    efficiency: 0.70

  },


  intense: {

    name: "SUJEIRA INTENSA",

    irradiance: 470,

    voltage: 18.7,

    current: 2.65,

    temperature: 53,

    performance: 48,

    efficiency: 0.48

  },


  shadow: {

    name: "SOMBREAMENTO",

    irradiance: 310,

    voltage: 17.9,

    current: 1.75,

    temperature: 49,

    performance: 31,

    efficiency: 0.31

  }

};


// ============================================================
// ELEMENTOS HTML
// ============================================================

const irradianciaValue =
  document.getElementById(
    "irradianciaValue"
  );


const tensaoValue =
  document.getElementById(
    "tensaoValue"
  );


const correnteValue =
  document.getElementById(
    "correnteValue"
  );


const potenciaValue =
  document.getElementById(
    "potenciaValue"
  );


const temperaturaValue =
  document.getElementById(
    "temperaturaValue"
  );


const desempenhoValue =
  document.getElementById(
    "desempenhoValue"
  );


const systemStatus =
  document.getElementById(
    "systemStatus"
  );


const cleaningStatus =
  document.getElementById(
    "cleaningStatus"
  );


const cleaningProgress =
  document.getElementById(
    "cleaningProgress"
  );


const cleaningBtn =
  document.getElementById(
    "cleaningBtn"
  );


const eventLog =
  document.getElementById(
    "eventLog"
  );


const currentDateTime =
  document.getElementById(
    "currentDateTime"
  );


const scenarioButtons =
  document.querySelectorAll(
    ".scenario-btn"
  );


const modeSelect =
  document.getElementById(
    "modeSelect"
  );


// ============================================================
// GRÁFICOS
// ============================================================

const chartConfig = {

  responsive: true,

  maintainAspectRatio: false,


  animation: {

    duration: 300

  },


  plugins: {

    legend: {

      display: false

    }

  },


  scales: {

    x: {

      ticks: {

        maxTicksLimit: 8

      }

    },


    y: {

      beginAtZero: true

    }

  }

};


function createLineChart(
  canvasId,
  label
) {

  return new Chart(

    document.getElementById(
      canvasId
    ),

    {

      type: "line",


      data: {

        labels: [],


        datasets: [

          {

            label: label,

            data: [],

            borderWidth: 2,

            tension: 0.35,

            fill: true

          }

        ]

      },


      options: chartConfig

    }

  );

}


const powerChart =
  createLineChart(
    "powerChart",
    "Potencia"
  );


const currentChart =
  createLineChart(
    "currentChart",
    "Corrente"
  );


const temperatureChart =
  createLineChart(
    "temperatureChart",
    "Temperatura"
  );


const irradianceChart =
  createLineChart(
    "irradianceChart",
    "Irradiancia"
  );


// ============================================================
// UTILIDADES
// ============================================================

function randomVariation(
  value,
  percentage = 0.03
) {

  const variation =
    value * percentage;


  return value +
    (
      Math.random() *
      variation *
      2 -
      variation
    );

}


function clamp(
  value,
  min,
  max
) {

  return Math.min(
    Math.max(
      value,
      min
    ),
    max
  );

}


function finiteNumber(
  value
) {

  const number =
    Number(value);


  return Number.isFinite(number)
    ? number
    : null;

}


function formatTime(
  date = new Date()
) {

  return date.toLocaleTimeString(
    "pt-BR",
    {

      hour: "2-digit",

      minute: "2-digit",

      second: "2-digit"

    }
  );

}


function formatHistoryTime(
  date = new Date()
) {

  return date.toLocaleString(
    "pt-BR",
    {

      day: "2-digit",

      month: "2-digit",

      hour: "2-digit",

      minute: "2-digit",

      second: "2-digit"

    }
  );

}


function updateClock() {

  currentDateTime.textContent =
    new Date().toLocaleString(
      "pt-BR",
      {

        day: "2-digit",

        month: "2-digit",

        year: "numeric",

        hour: "2-digit",

        minute: "2-digit",

        second: "2-digit"

      }
    );

}


// ============================================================
// EVENTOS
// ============================================================

function addEvent(
  message,
  type = "normal"
) {

  const li =
    document.createElement(
      "li"
    );


  li.className =
    `event-item event-${type}`;


  li.innerHTML = `

    <span class="event-time">
      ${formatTime()}
    </span>

    <span class="event-message">
      ${message}
    </span>

  `;


  eventLog.prepend(li);


  while (
    eventLog.children.length >
    15
  ) {

    eventLog.removeChild(
      eventLog.lastChild
    );

  }

}


// ============================================================
// CARDS
// ============================================================

function updateMetrics() {

  // ==========================================================
  // SIMULAÇÃO
  // ==========================================================

  if (
    state.mode ===
    "simulation"
  ) {

    irradianciaValue.textContent =
      `${Math.round(
        state.irradiance
      )} W/m²`;


    tensaoValue.textContent =
      `${state.voltage.toFixed(2)} V`;


    correnteValue.textContent =
      `${state.current.toFixed(2)} A`;


    potenciaValue.textContent =
      `${state.power.toFixed(1)} W`;


    temperaturaValue.textContent =
      `${state.temperature.toFixed(1)} °C`;


    desempenhoValue.textContent =
      `${Math.round(
        state.performance
      )}%`;


    return;

  }


  // ==========================================================
  // REAL DESCONECTADO
  // ==========================================================

  if (
    !state.esp32Connected
  ) {

    irradianciaValue.textContent =
      "-- W/m²";


    tensaoValue.textContent =
      "-- V";


    correnteValue.textContent =
      "-- A";


    potenciaValue.textContent =
      "-- W";


    temperaturaValue.textContent =
      "-- °C";


    desempenhoValue.textContent =
      "--";


    return;

  }


  // ==========================================================
  // REAL CONECTADO
  // ==========================================================

  irradianciaValue.textContent =

    Number.isFinite(
      state.irradiance
    )

      ? `${Math.round(
          state.irradiance
        )} W/m²`

      : "-- W/m²";


  tensaoValue.textContent =

    Number.isFinite(
      state.voltage
    )

      ? `${state.voltage.toFixed(2)} V`

      : "-- V";


  correnteValue.textContent =

    Number.isFinite(
      state.current
    )

      ? `${state.current.toFixed(2)} A`

      : "-- A";


  potenciaValue.textContent =

    Number.isFinite(
      state.power
    )

      ? `${state.power.toFixed(1)} W`

      : "-- W";


  temperaturaValue.textContent =

    Number.isFinite(
      state.temperature
    )

      ? `${state.temperature.toFixed(1)} °C`

      : "-- °C";


  desempenhoValue.textContent =

    Number.isFinite(
      state.performance
    )

      ? `${Math.round(
          state.performance
        )}%`

      : "--";

}


// ============================================================
// SIMULAÇÃO
// ============================================================

function simulateData() {

  if (
    state.mode !==
      "simulation" ||
    state.cleaning
  ) {

    return;

  }


  const scenario =
    scenarios[
      state.scenario
    ];


  state.irradiance =
    randomVariation(
      scenario.irradiance,
      0.035
    );


  state.voltage =
    randomVariation(
      scenario.voltage,
      0.015
    );


  state.current =
    randomVariation(
      scenario.current,
      0.04
    );


  state.temperature =
    randomVariation(
      scenario.temperature,
      0.025
    );


  const temperatureFactor =

    1 -

    Math.max(
      0,
      state.temperature - 25
    ) *

    0.002;


  state.power =

    state.voltage *

    state.current *

    temperatureFactor;


  state.performance =

    scenario.performance +

    (
      Math.random() *
      4 -
      2
    );


  state.irradiance =
    clamp(
      state.irradiance,
      0,
      1200
    );


  state.voltage =
    clamp(
      state.voltage,
      0,
      25
    );


  state.current =
    clamp(
      state.current,
      0,
      8
    );


  state.temperature =
    clamp(
      state.temperature,
      20,
      80
    );


  state.performance =
    clamp(
      state.performance,
      0,
      100
    );


  state.power =
    clamp(
      state.power,
      0,
      150
    );


  updateMetrics();

  updateSystemStatus();

  maybeRecordHistory();

}


// ============================================================
// ESP32
// ============================================================

async function requestEsp32Data() {

  const candidates =
    getEsp32Endpoints();


  const endpoints =

    state.esp32Endpoint

      ? [

          state.esp32Endpoint,

          ...candidates.filter(
            url =>
              url !==
              state.esp32Endpoint
          )

        ]

      : candidates;


  let lastError =
    null;


  for (
    const url
    of endpoints
  ) {

    try {

      const response =
        await fetchWithTimeout(
          url,
          {

            method: "GET",

            cache: "no-store"

          }
        );


      if (
        !response.ok
      ) {

        throw new Error(
          `HTTP ${response.status}`
        );

      }


      const data =
        await response.json();


      state.esp32Endpoint =
        url;


      return data;

    }

    catch (error) {

      lastError =
        error;

    }

  }


  throw (
    lastError ||
    new Error(
      "ESP32 nao encontrado"
    )
  );

}


async function readRealData() {

  if (
    state.mode !== "real" ||
    readingRealData
  ) {

    return;

  }


  readingRealData =
    true;


  try {

    const data =
      await requestEsp32Data();


    // ========================================================
    // DADOS RECEBIDOS
    // ========================================================

    const temperature =
      finiteNumber(
        data.temperatura
      );


    const irradiance =
      finiteNumber(
        data.irradiancia
      );


    const voltage =
      finiteNumber(
        data.tensao
      );


    const current =
      finiteNumber(
        data.corrente
      );


    let power =
      finiteNumber(
        data.potencia
      );


    const performance =
      finiteNumber(
        data.desempenho
      );


    // ========================================================
    // TEMPERATURA
    // ========================================================

    if (
      temperature !== null &&
      temperature > -100 &&
      temperature <= 125
    ) {

      state.temperature =
        temperature;

    }


    // ========================================================
    // IRRADIÂNCIA
    // ========================================================

    if (
      irradiance !== null &&
      irradiance >= 0
    ) {

      state.irradiance =
        irradiance;

    }


    // ========================================================
    // TENSÃO
    // ========================================================

    if (
      voltage !== null &&
      voltage >= 0
    ) {

      state.voltage =
        voltage;

    }


    // ========================================================
    // CORRENTE
    // ========================================================

    if (
      current !== null
    ) {

      state.current =
        current;

    }


    // ========================================================
    // POTÊNCIA
    // ========================================================

    // Se o ESP32 não enviar potência,
    // o dashboard calcula tensão × corrente.

    if (
      power === null &&
      Number.isFinite(
        state.voltage
      ) &&
      Number.isFinite(
        state.current
      )
    ) {

      power =
        state.voltage *
        state.current;

    }


    if (
      power !== null &&
      power >= 0
    ) {

      state.power =
        power;

    }


    // ========================================================
    // OUTROS ESTADOS
    // ========================================================

    state.performance =
      performance;


    state.emergency =
      data.emergencia === true;


    state.physicalCleaning =
      data.limpeza === true;


    const firstConnection =
      !state.esp32Connected;


    state.esp32Connected =
      true;


    if (
      firstConnection
    ) {

      addEvent(

        `ESP32 conectado${
          state.esp32Endpoint
            ? ` (${state.esp32Endpoint})`
            : ""
        }.`,

        "normal"

      );

    }


    updateMetrics();

    updateSystemStatus();

    updatePhysicalCleaningStatus();

    maybeRecordHistory();

  }

  catch (error) {

    console.error(
      "Erro ao acessar ESP32:",
      error
    );


    if (
      state.esp32Connected
    ) {

      addEvent(
        "Conexao com o ESP32 perdida.",
        "warning"
      );

    }


    state.esp32Connected =
      false;


    state.esp32Endpoint =
      null;


    updateMetrics();

    updateSystemStatus();

  }

  finally {

    readingRealData =
      false;

  }

}


// ============================================================
// STATUS DO SISTEMA
// ============================================================

function updateSystemStatus() {

  // ==========================================================
  // REAL
  // ==========================================================

  if (
    state.mode ===
    "real"
  ) {

    if (
      state.emergency
    ) {

      systemStatus.className =
        "system-status status-danger";


      systemStatus.textContent =
        "🔴 EMERGENCIA ACIONADA";


      return;

    }


    if (
      state.esp32Connected
    ) {

      systemStatus.className =
        "system-status status-normal";


      systemStatus.textContent =
        "🟢 MODO REAL — ESP32 CONECTADO";

    }

    else {

      systemStatus.className =
        "system-status status-danger";


      systemStatus.textContent =
        "🔴 MODO REAL — ESP32 DESCONECTADO";

    }


    return;

  }


  // ==========================================================
  // SIMULAÇÃO
  // ==========================================================

  if (
    state.cleaning
  ) {

    systemStatus.className =
      "system-status status-normal";


    systemStatus.textContent =
      "🔵 LIMPEZA DO SISTEMA EM ANDAMENTO";


    return;

  }


  const statuses = {

    clean: [

      "status-normal",

      "🟢 SISTEMA OPERANDO NORMALMENTE"

    ],


    light: [

      "status-warning",

      "🟡 SUJEIRA LEVE DETECTADA"

    ],


    moderate: [

      "status-warning",

      "🟠 REDUCAO DE DESEMPENHO DETECTADA"

    ],


    intense: [

      "status-danger",

      "🔴 SUJEIRA INTENSA — LIMPEZA RECOMENDADA"

    ],


    shadow: [

      "status-danger",

      "🌑 SOMBREAMENTO DETECTADO"

    ]

  };


  const [
    className,
    text
  ] =

    statuses[
      state.scenario
    ];


  systemStatus.className =
    `system-status ${className}`;


  systemStatus.textContent =
    text;

}


// ============================================================
// STATUS DA LIMPEZA FÍSICA
// ============================================================

function updatePhysicalCleaningStatus() {

  if (
    state.mode !==
    "real"
  ) {

    return;

  }


  if (
    state.emergency
  ) {

    cleaningStatus.textContent =
      "Emergencia acionada";


    cleaningProgress.style.width =
      "0%";


    return;

  }


  if (
    state.physicalCleaning
  ) {

    cleaningStatus.textContent =
      "Limpeza fisica em andamento";


    cleaningProgress.style.width =
      "100%";

  }

  else {

    cleaningStatus.textContent =
      "Sistema fisico aguardando comando";


    cleaningProgress.style.width =
      "0%";

  }

}


// ============================================================
// HISTÓRICO / GRÁFICOS
// ============================================================

function maybeRecordHistory(
  force = false
) {

  const now =
    Date.now();


  if (
    !force &&
    now - lastHistorySample <
      HISTORY_SAMPLE_INTERVAL
  ) {

    return;

  }


  if (
    state.mode === "real" &&
    !state.esp32Connected
  ) {

    return;

  }


  lastHistorySample =
    now;


  const history =
    currentHistory();


  history.labels.push(
    formatHistoryTime()
  );


  history.power.push(

    Number.isFinite(
      state.power
    )

      ? Number(
          state.power.toFixed(1)
        )

      : null

  );


  history.current.push(

    Number.isFinite(
      state.current
    )

      ? Number(
          state.current.toFixed(2)
        )

      : null

  );


  history.temperature.push(

    Number.isFinite(
      state.temperature
    )

      ? Number(
          state.temperature.toFixed(1)
        )

      : null

  );


  history.irradiance.push(

    Number.isFinite(
      state.irradiance
    )

      ? Math.round(
          state.irradiance
        )

      : null

  );


  trimHistory(
    history
  );


  saveHistory();


  syncChartsFromHistory();

}


// ============================================================
// SINCRONIZA GRÁFICOS
// ============================================================

function syncChartsFromHistory() {

  const history =
    currentHistory();


  powerChart.data.labels =
    history.labels;


  powerChart
    .data
    .datasets[0]
    .data =
      history.power;


  currentChart.data.labels =
    history.labels;


  currentChart
    .data
    .datasets[0]
    .data =
      history.current;


  temperatureChart.data.labels =
    history.labels;


  temperatureChart
    .data
    .datasets[0]
    .data =
      history.temperature;


  irradianceChart.data.labels =
    history.labels;


  irradianceChart
    .data
    .datasets[0]
    .data =
      history.irradiance;


  powerChart.update();

  currentChart.update();

  temperatureChart.update();

  irradianceChart.update();

}


// ============================================================
// LIMPAR HISTÓRICO
// ============================================================

function clearCharts(
  mode = state.mode
) {

  state.history[mode] =
    emptyHistory();


  saveHistory();


  syncChartsFromHistory();

}


// ============================================================
// EXPORTAR HISTÓRICO CSV
// ============================================================

function exportHistoryCSV(
  mode = state.mode
) {

  const history =
    state.history[
      mode
    ];


  const rows = [

    [

      "data_hora",

      "potencia_W",

      "corrente_A",

      "temperatura_C",

      "irradiancia_W_m2"

    ]

  ];


  for (
    let i = 0;
    i < history.labels.length;
    i++
  ) {

    rows.push(

      [

        history.labels[i],

        history.power[i] ?? "",

        history.current[i] ?? "",

        history.temperature[i] ?? "",

        history.irradiance[i] ?? ""

      ]

    );

  }


  const csv =

    rows

      .map(

        row =>

          row

            .map(

              value =>

                `"${String(value)
                  .replace(
                    /"/g,
                    '""'
                  )}"`

            )

            .join(";")

      )

      .join("\n");


  const blob =
    new Blob(

      [
        "\uFEFF" +
        csv
      ],

      {
        type:
          "text/csv;charset=utf-8;"
      }

    );


  const url =
    URL.createObjectURL(
      blob
    );


  const link =
    document.createElement(
      "a"
    );


  link.href =
    url;


  link.download =
    `solar-monitor-${mode}-${Date.now()}.csv`;


  document.body.appendChild(
    link
  );


  link.click();


  link.remove();


  URL.revokeObjectURL(
    url
  );

}


// Permite chamar pelo console:
//
// exportSolarHistory()
// clearSolarHistory()

window.exportSolarHistory =
  exportHistoryCSV;


window.clearSolarHistory =
  clearCharts;


// Se adicionarmos esses botões no HTML
// depois, o JS já estará preparado.

const exportHistoryBtn =
  document.getElementById(
    "exportHistoryBtn"
  );


const clearHistoryBtn =
  document.getElementById(
    "clearHistoryBtn"
  );


if (
  exportHistoryBtn
) {

  exportHistoryBtn.addEventListener(
    "click",
    () =>
      exportHistoryCSV()
  );

}


if (
  clearHistoryBtn
) {

  clearHistoryBtn.addEventListener(
    "click",
    () =>
      clearCharts()
  );

}


// ============================================================
// TROCA DE MODO
// ============================================================

modeSelect.addEventListener(

  "change",

  () => {

    const selectedMode =
      modeSelect.value;


    // ========================================================
    // SIMULAÇÃO
    // ========================================================

    if (
      selectedMode ===
      "simulation"
    ) {

      state.mode =
        "simulation";


      state.esp32Connected =
        false;


      state.esp32Endpoint =
        null;


      state.emergency =
        false;


      state.physicalCleaning =
        false;


      scenarioButtons.forEach(

        button => {

          button.disabled =
            false;

        }

      );


      cleaningBtn.disabled =
        false;


      cleaningBtn.textContent =
        "🧹 AUTORIZAR LIMPEZA";


      cleaningStatus.textContent =
        "Aguardando analise";


      cleaningProgress.style.width =
        "0%";


      const scenario =
        scenarios[
          state.scenario
        ];


      state.irradiance =
        scenario.irradiance;


      state.voltage =
        scenario.voltage;


      state.current =
        scenario.current;


      state.temperature =
        scenario.temperature;


      state.performance =
        scenario.performance;


      state.power =
        state.voltage *
        state.current;


      lastHistorySample =
        0;


      updateMetrics();

      updateSystemStatus();

      syncChartsFromHistory();


      addEvent(
        "Modo SIMULACAO ativado.",
        "normal"
      );


      return;

    }


    // ========================================================
    // MODO REAL
    // ========================================================

    state.mode =
      "real";


    state.esp32Connected =
      false;


    state.esp32Endpoint =
      null;


    state.emergency =
      false;


    state.physicalCleaning =
      false;


    // Evita dados antigos
    // da simulação enquanto conecta.

    state.irradiance =
      NaN;


    state.voltage =
      NaN;


    state.current =
      NaN;


    state.power =
      NaN;


    state.temperature =
      NaN;


    state.performance =
      NaN;


    scenarioButtons.forEach(

      button => {

        button.disabled =
          true;

      }

    );


    // Por enquanto a limpeza física
    // continua pelo botão real.

    cleaningBtn.disabled =
      true;


    cleaningBtn.textContent =
      "🧹 LIMPEZA PELO BOTAO FISICO";


    cleaningStatus.textContent =
      "Modo real: aguardando ESP32";


    cleaningProgress.style.width =
      "0%";


    lastHistorySample =
      0;


    updateMetrics();

    updateSystemStatus();

    syncChartsFromHistory();


    addEvent(
      "Modo REAL ativado. Buscando dados do ESP32.",
      "normal"
    );


    readRealData();

  }

);


// ============================================================
// SELEÇÃO DE CENÁRIO
// ============================================================

scenarioButtons.forEach(

  button => {

    button.addEventListener(

      "click",

      () => {

        if (
          state.mode !==
          "simulation"
        ) {

          return;

        }


        if (
          state.cleaning
        ) {

          addEvent(
            "Nao e possivel alterar o cenario durante a limpeza.",
            "warning"
          );


          return;

        }


        const scenarioName =
          button.dataset.scenario;


        state.scenario =
          scenarioName;


        scenarioButtons.forEach(

          btn =>

            btn.classList.remove(
              "active"
            )

        );


        button.classList.add(
          "active"
        );


        const scenario =
          scenarios[
            scenarioName
          ];


        state.irradiance =
          scenario.irradiance;


        state.voltage =
          scenario.voltage;


        state.current =
          scenario.current;


        state.temperature =
          scenario.temperature;


        state.performance =
          scenario.performance;


        state.power =
          state.voltage *
          state.current;


        updateMetrics();

        updateSystemStatus();

        maybeRecordHistory(
          true
        );


        addEvent(

          `Cenario alterado para: ${scenario.name}`,

          scenarioName ===
          "clean"

            ? "normal"

            : "warning"

        );

      }

    );

  }

);


// ============================================================
// LIMPEZA SIMULADA
// ============================================================

cleaningBtn.addEventListener(

  "click",

  () => {

    if (
      state.mode !==
        "simulation" ||
      state.cleaning
    ) {

      return;

    }


    if (
      state.scenario ===
      "clean"
    ) {

      cleaningStatus.textContent =
        "Painel ja esta limpo";


      addEvent(
        "Solicitacao de limpeza ignorada: painel ja esta limpo.",
        "normal"
      );


      return;

    }


    startCleaning();

  }

);


// ============================================================
// INICIA LIMPEZA SIMULADA
// ============================================================

function startCleaning() {

  state.cleaning =
    true;


  state.cleaningProgress =
    0;


  cleaningBtn.disabled =
    true;


  cleaningBtn.textContent =
    "⏳ LIMPEZA EM ANDAMENTO...";


  cleaningStatus.textContent =
    "Preparando sistema de limpeza...";


  cleaningProgress.style.width =
    "0%";


  updateSystemStatus();


  addEvent(
    "Limpeza autorizada pelo operador.",
    "normal"
  );


  const cleaningInterval =
    setInterval(

      () => {

        state.cleaningProgress +=

          Math.random() *
          8 +
          4;


        if (
          state.cleaningProgress >=
          100
        ) {

          state.cleaningProgress =
            100;


          clearInterval(
            cleaningInterval
          );


          finishCleaning();


          return;

        }


        cleaningProgress.style.width =
          `${state.cleaningProgress}%`;


        cleaningStatus.textContent =

          `Limpando painel... ${Math.round(
            state.cleaningProgress
          )}%`;

      },

      500

    );

}


// ============================================================
// FINALIZA LIMPEZA SIMULADA
// ============================================================

function finishCleaning() {

  cleaningProgress.style.width =
    "100%";


  cleaningStatus.textContent =
    "✅ Limpeza concluida com sucesso";


  addEvent(
    "Limpeza concluida. Eficiencia do painel restaurada.",
    "normal"
  );


  state.scenario =
    "clean";


  scenarioButtons.forEach(

    btn => {

      btn.classList.remove(
        "active"
      );


      if (
        btn.dataset.scenario ===
        "clean"
      ) {

        btn.classList.add(
          "active"
        );

      }

    }

  );


  state.irradiance =
    scenarios.clean.irradiance;


  state.voltage =
    scenarios.clean.voltage;


  state.current =
    scenarios.clean.current;


  state.temperature =
    scenarios.clean.temperature;


  state.performance =
    scenarios.clean.performance;


  state.power =
    state.voltage *
    state.current;


  state.cleaning =
    false;


  cleaningBtn.disabled =
    false;


  cleaningBtn.textContent =
    "🧹 AUTORIZAR LIMPEZA";


  updateMetrics();

  updateSystemStatus();

  maybeRecordHistory(
    true
  );


  setTimeout(

    () => {

      cleaningStatus.textContent =
        "Sistema pronto para nova analise";


      cleaningProgress.style.width =
        "0%";

    },

    2500

  );

}


// ============================================================
// NAVEGAÇÃO
// ============================================================

const navLinks =
  document.querySelectorAll(
    ".nav-link"
  );


navLinks.forEach(

  link => {

    link.addEventListener(

      "click",

      () => {

        navLinks.forEach(

          item =>

            item.classList.remove(
              "active"
            )

        );


        link.classList.add(
          "active"
        );

      }

    );

  }

);


// ============================================================
// DETECÇÃO DE SEÇÃO
// ============================================================

const sections =
  document.querySelectorAll(
    "main section[id]"
  );


const observer =
  new IntersectionObserver(

    entries => {

      entries.forEach(

        entry => {

          if (
            !entry.isIntersecting
          ) {

            return;

          }


          navLinks.forEach(

            link => {

              link.classList.remove(
                "active"
              );


              if (

                link.getAttribute(
                  "href"
                ) ===

                `#${entry.target.id}`

              ) {

                link.classList.add(
                  "active"
                );

              }

            }

          );

        }

      );

    },

    {

      threshold: 0.3

    }

  );


sections.forEach(

  section =>

    observer.observe(
      section
    )

);


// ============================================================
// INICIALIZAÇÃO
// ============================================================

function initialize() {

  loadHistory();


  updateClock();


  updateMetrics();


  updateSystemStatus();


  syncChartsFromHistory();


  addEvent(
    "Sistema iniciado em modo de SIMULACAO.",
    "normal"
  );


  addEvent(
    "Monitoramento fotovoltaico iniciado.",
    "normal"
  );


  // Se ainda não houver histórico,
  // registra o primeiro ponto.

  if (
    currentHistory()
      .labels
      .length === 0
  ) {

    maybeRecordHistory(
      true
    );

  }

}


// ============================================================
// INICIA SISTEMA
// ============================================================

initialize();


// Relógio

setInterval(
  updateClock,
  1000
);


// Simulação

setInterval(
  simulateData,
  1500
);


// Leitura do ESP32

setInterval(
  readRealData,
  1500
);