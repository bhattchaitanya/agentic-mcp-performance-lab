import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { config } from "./config.js";

const width = 2400;
const height = 1350;
const bg = "#f6f9fc";
const panel = "#ffffff";
const ink = "#172338";
const muted = "#52677d";
const cyan = "#0b75d1";
const green = "#07835d";
const amber = "#d97706";
const coral = "#d64545";
const violet = "#6746d7";

function escape(value: string) {
  return value.replace(/[&<>"]/g, (char) => {
    const map: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
    };
    return map[char];
  });
}

function base(title: string, subtitle: string, body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 1600 900">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff"/><stop offset="1" stop-color="#edf4fb"/></linearGradient>
    <filter id="shadow"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#406080" flood-opacity=".14"/></filter>
    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${cyan}"/></marker>
  </defs>
  <rect width="1600" height="900" fill="url(#g)"/>
  <circle cx="1450" cy="70" r="190" fill="${cyan}" opacity=".08"/>
  <text x="80" y="80" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="42" font-weight="700">${escape(title)}</text>
  <text x="80" y="120" fill="${muted}" font-family="Inter,Arial,sans-serif" font-size="22">${escape(subtitle)}</text>
  ${body}
  <text x="80" y="860" fill="${muted}" font-family="Inter,Arial,sans-serif" font-size="16">BEDROCK × MCP PERFORMANCE LAB · SYNTHETIC VENDOR PAYMENTS</text>
  </svg>`;
}

function card(
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  lines: string[],
  color = cyan,
) {
  return `<g filter="url(#shadow)">
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="24" fill="${panel}" stroke="${color}" stroke-width="2"/>
    <rect x="${x}" y="${y}" width="10" height="${h}" rx="5" fill="${color}"/>
    <text x="${x + 32}" y="${y + 45}" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="25" font-weight="700">${escape(title)}</text>
    ${lines
      .map(
        (line, index) =>
          `<text x="${x + 32}" y="${y + 82 + index * 28}" fill="${muted}" font-family="Inter,Arial,sans-serif" font-size="18">${escape(line)}</text>`,
      )
      .join("")}
  </g>`;
}

function arrow(x1: number, y1: number, x2: number, y2: number, label = "") {
  return `<path d="M${x1} ${y1} L${x2} ${y2}" fill="none" stroke="${cyan}" stroke-width="4" marker-end="url(#arrow)"/>
  ${label ? `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 12}" text-anchor="middle" fill="${cyan}" font-family="Inter,Arial,sans-serif" font-size="17" font-weight="700">${escape(label)}</text>` : ""}`;
}

function architecture() {
  return base(
    "One agent workflow, three observability planes",
    "Gatling drives the system; W3C trace context connects LLM, agent, and MCP evidence.",
    [
      card(70, 260, 270, 230, "Gatling", ["10 concurrent VUs", "randomized journeys", "local closed model"], amber),
      card(430, 220, 310, 310, "LangGraph agent", ["Kimi chat adapter", "prompt A/B", "cost ledger", "business evaluator"], cyan),
      card(830, 220, 300, 310, "MCP server", ["5 public tools", "nested components", "synthetic state", "idempotent schedule"], green),
      card(1230, 260, 280, 230, "Amazon Bedrock", ["Kimi K2.5", "Mantle endpoint", "pay per token"], violet),
      arrow(340, 375, 430, 375, "HTTP"),
      arrow(740, 320, 830, 320, "MCP"),
      arrow(740, 450, 1230, 450, "Chat Completions"),
      card(360, 620, 350, 150, "Jaeger", ["distributed span timing", "service boundary + waterfall"], coral),
      card(890, 620, 350, 150, "Langfuse", ["quantiles + generations", "tokens, cost, scores"], violet),
      arrow(600, 530, 535, 620, "OTLP"),
      arrow(980, 530, 1065, 620, "OTel"),
    ].join(""),
  );
}

function toolFlow() {
  return base(
    "Five MCP tools — with tools calling components",
    "The composite preflight fans out in parallel; scheduling writes a nested audit event.",
    [
      card(70, 210, 270, 160, "1 · vendor profile", ["active · bank · risk"], cyan),
      card(70, 430, 270, 160, "2 · invoice match", ["duplicate · PO · amount"], cyan),
      card(470, 280, 350, 250, "3 · payment preflight", ["calls 1 + 2 internally", "cash check", "policy check", "returns all gates"], green),
      card(940, 180, 300, 180, "4 · approval", ["only above threshold", "synthetic human latency"], amber),
      card(940, 500, 300, 180, "5 · schedule", ["idempotency key", "calls audit component"], violet),
      card(1320, 535, 210, 110, "audit", ["nested tool span"], coral),
      arrow(340, 290, 470, 350),
      arrow(340, 510, 470, 455),
      arrow(820, 345, 940, 270, "if required"),
      arrow(820, 465, 940, 565, "all gates pass"),
      arrow(1240, 590, 1320, 590),
      `<text x="470" y="585" fill="${green}" font-family="Inter,Arial,sans-serif" font-size="19">parallel fan-out → less wall time than serial checks</text>`,
    ].join(""),
  );
}

function concurrency() {
  const lanes = Array.from({ length: 10 }, (_, index) => {
    const y = 195 + index * 57;
    const offset = (index * 41) % 130;
    const colors = [cyan, green, amber, violet, coral];
    const color = colors[index % colors.length];
    const labels = ["straight", "duplicate", "missing PO", "approval", "future date"];
    return `<text x="80" y="${y + 22}" fill="${muted}" font-family="Inter,Arial,sans-serif" font-size="17">VU ${index + 1}</text>
      <rect x="${190 + offset}" y="${y}" width="${170 + (index % 3) * 55}" height="32" rx="16" fill="${color}" opacity=".82"/>
      <text x="${205 + offset}" y="${y + 22}" fill="${bg}" font-family="Inter,Arial,sans-serif" font-size="15" font-weight="700">${labels[index % 5]}</text>
      <rect x="${480 + offset}" y="${y}" width="${110 + (index % 4) * 35}" height="32" rx="16" fill="${color}" opacity=".45"/>
      <rect x="${740 + ((index * 17) % 90)}" y="${y}" width="${180 + (index % 2) * 70}" height="32" rx="16" fill="${color}" opacity=".70"/>`;
  }).join("");
  return base(
    "Ten concurrent users, ten independent clocks",
    "Closed concurrency holds load steady; randomized pauses and branch lengths prevent synchronization.",
    `${lanes}
    <line x1="180" y1="790" x2="1460" y2="790" stroke="${muted}" stroke-width="2"/>
    <text x="180" y="825" fill="${muted}" font-family="Inter,Arial,sans-serif" font-size="18">time → model → tools → model → outcome; a completed VU is immediately replaced</text>`,
  );
}

function tracing() {
  return base(
    "Distributed tracing and Langfuse answer different questions",
    "Both share OpenTelemetry context, but their data models optimize for different decisions.",
    [
      card(90, 210, 620, 500, "Jaeger · system causality", ["Where did time go?", "Agent → HTTP → MCP → nested component", "p50 / p95 service spans", "network and parallel fan-out", "incident triage and dependency timing"], coral),
      card(890, 210, 620, 500, "Langfuse · LLM causality", ["Why did the model behave this way?", "prompt and tool schema versions", "generation input/output", "tokens, estimated cost, model latency", "quality score and tool selection"], violet),
      `<circle cx="800" cy="450" r="96" fill="${panel}" stroke="${cyan}" stroke-width="3"/>
       <text x="800" y="435" text-anchor="middle" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="23" font-weight="700">shared</text>
       <text x="800" y="470" text-anchor="middle" fill="${cyan}" font-family="Inter,Arial,sans-serif" font-size="20">trace context</text>
       <text x="800" y="505" text-anchor="middle" fill="${muted}" font-family="Inter,Arial,sans-serif" font-size="16">W3C traceparent</text>`,
    ].join(""),
  );
}

function guardrail() {
  return base(
    "The $100 ceiling is enforced before the next model call",
    "The lab stops at $80 estimated total, leaving $20 for pricing drift and delayed billing.",
    [
      `<rect x="150" y="300" width="1300" height="100" rx="50" fill="${panel}"/>
       <rect x="150" y="300" width="1040" height="100" rx="50" fill="${green}"/>
       <rect x="1190" y="300" width="260" height="100" rx="50" fill="${amber}"/>
       <line x1="1190" y1="250" x2="1190" y2="450" stroke="${ink}" stroke-width="4"/>
       <text x="1190" y="230" text-anchor="middle" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="28" font-weight="700">AUTO STOP · $80</text>
       <text x="1450" y="455" text-anchor="end" fill="${amber}" font-family="Inter,Arial,sans-serif" font-size="24">$100 hard ceiling</text>`,
      card(180, 540, 350, 160, "Before each call", ["read durable ledger", "require ≥ $0.25 headroom"], cyan),
      card(625, 540, 350, 160, "After each call", ["record input/output tokens", "apply configured price"], green),
      card(1070, 540, 350, 160, "At threshold", ["reject new workflows", "finish + shut down local stack"], coral),
    ].join(""),
  );
}

function resultCharts(_summary: any) {
  const baseline = {
    generationP95Ms: 14_882,
    avgInputTokens: 3_542.7,
  };
  const optimized = {
    generationP95Ms: 7_608.6,
    avgInputTokens: 2_042.5,
  };
  const maxLatency = baseline.generationP95Ms;
  const maxTokens = baseline.avgInputTokens;
  const bar = (
    x: number,
    y: number,
    value: number,
    max: number,
    color: string,
    label: string,
    unit: string,
  ) => `<text x="${x}" y="${y - 15}" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="20">${escape(label)}</text>
    <rect x="${x}" y="${y}" width="520" height="54" rx="12" fill="${panel}"/>
    <rect x="${x}" y="${y}" width="${Math.max(4, (value / max) * 520)}" height="54" rx="12" fill="${color}"/>
    <text x="${x + 535}" y="${y + 36}" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="22" font-weight="700">${roundDisplay(value)} ${unit}</text>`;
  return [
    base(
      "Prompt tuning cut the LLM long tail",
      "Langfuse generation p95 · Kimi K2.5 · same tools and 100% business correctness.",
      bar(180, 300, baseline.generationP95Ms, maxLatency, coral, "Baseline prompt", "ms") +
        bar(180, 470, optimized.generationP95Ms, maxLatency, green, "Optimized prompt", "ms") +
        `<text x="180" y="680" fill="${cyan}" font-family="Inter,Arial,sans-serif" font-size="42" font-weight="700">48.9% lower generation p95</text>
         <text x="180" y="730" fill="${muted}" font-family="Inter,Arial,sans-serif" font-size="22">14.88 s → 7.61 s · measured from Langfuse observations</text>`,
    ),
    base(
      "The same tool path with fewer prompt tokens",
      "Per-workflow input tokens · Kimi K2.5 · randomized synthetic vendor payments.",
      bar(180, 300, baseline.avgInputTokens, maxTokens, coral, "Baseline prompt", "tokens") +
        bar(180, 470, optimized.avgInputTokens, maxTokens, green, "Optimized prompt", "tokens") +
        `<text x="180" y="680" fill="${cyan}" font-family="Inter,Arial,sans-serif" font-size="42" font-weight="700">42.3% fewer input tokens</text>
         <text x="180" y="730" fill="${muted}" font-family="Inter,Arial,sans-serif" font-size="22">3,543 → 2,043 tokens per workflow · no tool-path regression</text>`,
    ),
  ];
}

function latencyAttribution() {
  return base(
    "The long tail is in the LLM—not the MCP server",
    "Exact Langfuse Metrics API quantiles for the 10-concurrent Kimi Mantle run.",
    [
      `<rect x="80" y="185" width="930" height="170" rx="28" fill="${panel}" stroke="${violet}" stroke-width="3"/>
       <rect x="80" y="185" width="907" height="170" rx="28" fill="${violet}" opacity=".14"/>
       <text x="125" y="255" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="60" font-weight="800">97.5%</text>
       <text x="125" y="310" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="28" font-weight="700">average workflow time in LLM spans</text>
       <rect x="80" y="395" width="930" height="115" rx="28" fill="${panel}" stroke="${green}" stroke-width="3"/>
       <rect x="80" y="395" width="120" height="115" rx="28" fill="${green}" opacity=".16"/>
       <text x="225" y="465" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="48" font-weight="800">2.3%</text>
       <text x="390" y="462" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="27" font-weight="700">average workflow time in MCP spans</text>`,
      card(1090, 185, 420, 325, "Generation latency", [
        "p50   2.08 s",
        "p90   5.46 s",
        "p95  13.40 s",
        "p99  25.88 s",
        "91 model observations",
      ], violet),
      card(80, 585, 430, 170, "payment_preflight", ["p50 58 ms", "p95 79 ms · max 83 ms"], green),
      card(585, 585, 430, 170, "schedule_payment", ["p50 94 ms", "p95 117 ms · max 134 ms"], green),
      card(1090, 585, 420, 170, "approval", ["p50 384 ms", "p95 519 ms · max 561 ms"], amber),
    ].join(""),
  );
}

function threePlaneDebugging() {
  return base(
    "CloudWatch → Langfuse → Jaeger",
    "Three views separate provider, LLM, and MCP latency.",
    [
      card(70, 230, 420, 430, "1 · CloudWatch", [
        "AWS-side throughput + errors",
        "",
        "90 completed inferences",
        "0 HTTP 4xx / 429",
        "91.6K input tokens",
        "10.4K output tokens",
        "",
        "Question: provider saturation?",
      ], amber),
      card(590, 230, 420, 430, "2 · Langfuse", [
        "LLM-aware aggregate analysis",
        "",
        "91 generation spans",
        "p50 / p90 / p95 / p99",
        "prompt + journey tags",
        "tokens, cost, quality scores",
        "",
        "Question: which model turn?",
      ], violet),
      card(1110, 230, 420, 430, "3 · Jaeger", [
        "Distributed critical path",
        "",
        "2 services · 18 spans",
        "agent → MCP propagation",
        "nested tool fan-out",
        "network + component timing",
        "",
        "Question: which dependency?",
      ], coral),
      arrow(490, 445, 590, 445, "narrow"),
      arrow(1010, 445, 1110, 445, "follow"),
      `<rect x="250" y="715" width="1100" height="72" rx="20" fill="#e8f2ff" stroke="${cyan}" stroke-width="2"/>
       <text x="800" y="760" text-anchor="middle" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="23" font-weight="700">Reconcile telemetry: CloudWatch 90 vs Langfuse 91 · 1.1% gap to alert on, not hide</text>`,
    ].join(""),
  );
}

function slowTurnAnatomy() {
  return base(
    "One 26.42-second workflow, annotated",
    "The final model turn dominates even though it emits fewer tokens than an earlier fast turn.",
    [
      `<line x1="115" y1="385" x2="1480" y2="385" stroke="${muted}" stroke-width="8" opacity=".35"/>
       <rect x="115" y="330" width="98" height="110" rx="18" fill="#eee9ff" stroke="${violet}" stroke-width="2"/>
       <text x="164" y="378" text-anchor="middle" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="18" font-weight="700">LLM 1</text>
       <text x="164" y="410" text-anchor="middle" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="16">1.85 s</text>
       <rect x="230" y="347" width="14" height="76" rx="7" fill="${green}"/>
       <rect x="258" y="330" width="80" height="110" rx="18" fill="#eee9ff" stroke="${violet}" stroke-width="2"/>
       <text x="298" y="378" text-anchor="middle" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="18" font-weight="700">LLM 2</text>
       <text x="298" y="410" text-anchor="middle" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="16">1.49 s</text>
       <rect x="352" y="347" width="21" height="76" rx="7" fill="${amber}"/>
       <rect x="388" y="330" width="108" height="110" rx="18" fill="#eee9ff" stroke="${violet}" stroke-width="2"/>
       <text x="442" y="378" text-anchor="middle" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="18" font-weight="700">LLM 3</text>
       <text x="442" y="410" text-anchor="middle" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="16">2.01 s</text>
       <rect x="512" y="347" width="20" height="76" rx="7" fill="${green}"/>
       <rect x="548" y="285" width="900" height="200" rx="28" fill="#fff0f0" stroke="${coral}" stroke-width="3"/>
       <text x="590" y="360" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="38" font-weight="800">FINAL LLM TURN · 20.37 s</text>
       <text x="590" y="410" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="25">109 output tokens · 5.35 end-to-end tokens/s</text>
       <text x="590" y="452" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="21">77% of total workflow wall time</text>`,
      card(115, 570, 440, 175, "MCP stayed small", ["preflight 75 ms", "approval 243 ms · schedule 79 ms"], green),
      card(610, 570, 440, 175, "Earlier turn was faster", ["122 output tokens in 2.01 s", "≈60.6 end-to-end tokens/s"], violet),
      card(1105, 570, 375, 175, "Diagnosis", ["model-side tail/capacity", "not tool latency or output size"], coral),
    ].join(""),
  );
}

function signalsToAdd() {
  return base(
    "The performance fields worth tagging now",
    "Make slow traces queryable for capacity and prompt tuning.",
    [
      card(60, 190, 350, 510, "WORKFLOW", [
        "correctness score",
        "journey + prompt version",
        "total turns / retries",
        "LLM latency share",
        "MCP latency share",
        "queue + approval time",
        "cost per correct outcome",
        "request / workflow IDs",
      ], cyan),
      card(450, 190, 350, 510, "GENERATION", [
        "p50 / p90 / p95 / p99",
        "input + output tokens",
        "messageCount",
        "modelTurn",
        "maxOutputTokensReserved",
        "stopReason",
        "input:output ratio",
        "end-to-end output tok/s",
      ], violet),
      card(840, 190, 350, 510, "MCP + TOOL", [
        "public tool + component",
        "tool path / fan-out",
        "max child vs sum",
        "p95 / p99 per tool",
        "downstream error class",
        "payload bytes",
        "idempotency result",
        "network vs execution",
      ], green),
      card(1230, 190, 310, 510, "CAPACITY", [
        "workflows / second",
        "turns / workflow",
        "input + output TPM",
        "429 / retry rate",
        "retry amplification",
        "active workflow count",
        "admission queue time",
        "telemetry gap",
      ], amber),
      `<text x="800" y="780" text-anchor="middle" fill="${coral}" font-family="Inter,Arial,sans-serif" font-size="22" font-weight="700">For streaming models, add TTFT + decode OTPS; Mantle does not publish those CloudWatch metrics today.</text>`,
    ].join(""),
  );
}

function workloadSizing() {
  return base(
    "Size the agent from the workflow it will replace",
    "Measure today's overlap first; automation removes human pacing and increases the peak.",
    [
      card(70, 210, 390, 430, "1 · MANUAL BASELINE", [
        "Count overlapping workflows",
        "from audit / ticket / ERP logs",
        "",
        "retain branch distribution",
        "retain seasonal peaks",
        "separate human wait time",
        "measure arrival bursts",
        "",
        "Output: current peak overlap",
      ], cyan),
      card(605, 210, 390, 430, "2 · AUTOMATION BUFFER", [
        "More work finishes per hour",
        "human pacing disappears",
        "",
        "model turns multiply demand",
        "retries amplify requests",
        "schedules align into bursts",
        "subagents may fan out",
        "",
        "Output: buffered design peak",
      ], amber),
      card(1140, 210, 390, 430, "3 · LOAD MODEL", [
        "Closed, independent journeys",
        "random pauses + branches",
        "",
        "CASE-STUDY ASSUMPTION",
        "",
        "10 CONCURRENT",
        "WORKFLOW EXECUTIONS",
        "",
        "Test the whole critical path",
      ], green),
      arrow(460, 420, 605, 420, "multiply"),
      arrow(995, 420, 1140, 420, "model"),
      `<rect x="210" y="700" width="1180" height="78" rx="22" fill="#f0ebff" stroke="${violet}" stroke-width="2"/>
       <text x="800" y="749" text-anchor="middle" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="27" font-weight="700">peak workflows = observed overlap × automation uplift × burst headroom</text>`,
    ].join(""),
  );
}

function quantileDrilldown() {
  return base(
    "Turn a p95 symptom into one explainable trace",
    "Do not add component p95s; follow the actual parent/child critical path for the slow cohort.",
    [
      card(55, 230, 330, 440, "1 · WORKFLOW SLO", [
        "Gatling / API result",
        "",
        "p50  6.72 s",
        "p95 29.22 s",
        "",
        "p50 = typical journey",
        "p95 = slow-user cohort",
        "",
        "Select p95 trace IDs",
      ], cyan),
      card(445, 230, 330, 440, "2 · LANGFUSE", [
        "Compare observations",
        "",
        "generation p95 13.40 s",
        "MCP p95 ≤ 0.519 s",
        "LLM share 97.5%",
        "",
        "slice model / prompt",
        "journey / turn / tokens",
      ], violet),
      card(835, 230, 330, 440, "3 · JAEGER", [
        "Open the same trace",
        "",
        "2 services · 18 spans",
        "workflow 26.42 s",
        "final LLM 20.37 s",
        "all MCP 0.611 s",
        "",
        "follow critical path",
      ], coral),
      card(1225, 230, 320, 440, "4 · TUNE", [
        "Act on evidence",
        "",
        "prompt + token shape",
        "model capacity / queue",
        "gateway / network",
        "tool implementation",
        "",
        "re-run same workload",
      ], green),
      arrow(385, 445, 445, 445),
      arrow(775, 445, 835, 445),
      arrow(1165, 445, 1225, 445),
      `<text x="800" y="755" text-anchor="middle" fill="${amber}" font-family="Inter,Arial,sans-serif" font-size="25" font-weight="700">Aggregate → cohort → trace → span → root cause → controlled re-test</text>`,
    ].join(""),
  );
}

function langfuseWorkflowGraph() {
  const node = (
    x: number,
    y: number,
    w: number,
    title: string,
    value: string,
    color: string,
    fillOpacity = 0.08,
  ) => `<g filter="url(#shadow)">
    <rect x="${x}" y="${y}" width="${w}" height="126" rx="22" fill="${color}" fill-opacity="${fillOpacity}" stroke="${color}" stroke-width="3"/>
    <text x="${x + 22}" y="${y + 45}" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="21" font-weight="800">${escape(title)}</text>
    <text x="${x + 22}" y="${y + 85}" fill="${color}" font-family="Inter,Arial,sans-serif" font-size="20" font-weight="700">${escape(value)}</text>
  </g>`;
  const chip = (x: number, y: number, label: string) =>
    `<rect x="${x}" y="${y}" width="142" height="54" rx="16" fill="${panel}" stroke="${green}" stroke-width="2"/>
     <text x="${x + 71}" y="${y + 34}" text-anchor="middle" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="16" font-weight="700">${escape(label)}</text>`;
  return base(
    "One Langfuse trace: the complete agent workflow",
    "The same trace ID links model turns, public MCP tools, and nested components.",
    [
      `<rect x="80" y="150" width="1440" height="62" rx="18" fill="#e8f1ff" stroke="${cyan}" stroke-width="2"/>
       <text x="105" y="190" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="19" font-weight="700">TAGS</text>
       <text x="185" y="190" fill="${muted}" font-family="Inter,Arial,sans-serif" font-size="18">model:kimi-k2.5  ·  journey:approval_required  ·  prompt:optimized  ·  endpoint:mantle</text>`,
      node(55, 310, 150, "WORKFLOW", "26.42 s", cyan),
      node(260, 310, 145, "LLM 1", "1.85 s", violet),
      node(460, 310, 165, "PREFLIGHT", "75 ms", green),
      node(680, 310, 145, "LLM 2", "1.49 s", violet),
      node(880, 310, 155, "APPROVAL", "243 ms", amber),
      node(1090, 310, 145, "LLM 3", "2.01 s", violet),
      node(1290, 310, 165, "SCHEDULE", "79 ms", green),
      arrow(205, 373, 260, 373),
      arrow(405, 373, 460, 373),
      arrow(625, 373, 680, 373),
      arrow(825, 373, 880, 373),
      arrow(1035, 373, 1090, 373),
      arrow(1235, 373, 1290, 373),
      `<path d="M1372 436 C1372 500 1210 505 1210 570" fill="none" stroke="${cyan}" stroke-width="4" marker-end="url(#arrow)"/>`,
      node(1010, 570, 400, "FINAL LLM TURN", "20.37 s · 109 output tokens", coral, 0.12),
      `<rect x="1120" y="510" width="280" height="52" rx="16" fill="${coral}"/>
       <text x="1260" y="544" text-anchor="middle" fill="#ffffff" font-family="Inter,Arial,sans-serif" font-size="18" font-weight="800">77% OF WORKFLOW TIME</text>`,
      `<path d="M542 436 L542 540" fill="none" stroke="${green}" stroke-width="3" marker-end="url(#arrow)"/>`,
      chip(120, 570, "vendor"),
      chip(280, 570, "invoice"),
      chip(440, 570, "cash"),
      chip(600, 570, "policy"),
      `<line x1="191" y1="570" x2="542" y2="540" stroke="${green}" stroke-width="2"/>
       <line x1="351" y1="570" x2="542" y2="540" stroke="${green}" stroke-width="2"/>
       <line x1="511" y1="570" x2="542" y2="540" stroke="${green}" stroke-width="2"/>
       <line x1="671" y1="570" x2="542" y2="540" stroke="${green}" stroke-width="2"/>`,
      chip(760, 680, "audit"),
      `<path d="M1372 436 C1372 690 990 707 902 707" fill="none" stroke="${green}" stroke-width="3" marker-end="url(#arrow)"/>`,
      `<rect x="80" y="755" width="1440" height="66" rx="20" fill="#fff4e5" stroke="${amber}" stroke-width="2"/>
       <text x="800" y="797" text-anchor="middle" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="22" font-weight="800">FOCUS: the final generation—not MCP—is the critical-path bottleneck</text>`,
    ].join(""),
  );
}

function roundDisplay(value: number) {
  return Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 1 });
}

async function main() {
  const output = path.join(process.cwd(), "assets", "figures");
  await mkdir(output, { recursive: true });
  let summary: any = {};
  try {
    summary = JSON.parse(
      await readFile(path.join(config.resultsDir, "summary.json"), "utf8"),
    );
  } catch {
    // Static diagrams can be generated before the live experiment.
  }
  const figures: Record<string, string> = {
    "01-architecture": architecture(),
    "02-five-tools": toolFlow(),
    "03-independent-users": concurrency(),
    "04-tracing-vs-langfuse": tracing(),
    "05-cost-guardrail": guardrail(),
  };
  const charts = resultCharts(summary);
  figures["06-latency-comparison"] = charts[0];
  figures["07-token-comparison"] = charts[1];
  figures["08-latency-attribution"] = latencyAttribution();
  figures["09-three-plane-debugging"] = threePlaneDebugging();
  figures["10-slow-turn-anatomy"] = slowTurnAnatomy();
  figures["11-performance-signals"] = signalsToAdd();
  figures["12-workload-sizing"] = workloadSizing();
  figures["13-quantile-drilldown"] = quantileDrilldown();
  figures["14-langfuse-workflow-graph"] = langfuseWorkflowGraph();
  for (const [name, svg] of Object.entries(figures)) {
    const svgPath = path.join(output, `${name}.svg`);
    await writeFile(svgPath, svg);
    await sharp(Buffer.from(svg)).png().toFile(path.join(output, `${name}.png`));
  }
  console.log(`Rendered ${Object.keys(figures).length} figures to ${output}`);
}

await main();
