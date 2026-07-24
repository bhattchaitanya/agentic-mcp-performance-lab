import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const W = 2400;
const H = 1350;
const root = process.cwd();
const screenshots = path.join(root, "assets", "screenshots");
const figures = path.join(root, "assets", "figures");
const ink = "#172338";
const muted = "#52677d";
const blue = "#146eb4";
const navy = "#253b80";
const green = "#168363";
const amber = "#e58a12";
const coral = "#d44848";
const violet = "#7155c5";
const border = "#cbd7e3";
const bg = "#f6f9fc";
const white = "#ffffff";

function esc(value: string) {
  return value.replace(/[&<>"]/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
  })[c] ?? c);
}

function svg(body: string) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <filter id="shadow"><feDropShadow dx="0" dy="7" stdDeviation="10" flood-color="#27445f" flood-opacity=".13"/></filter>
    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0 0L10 5L0 10z" fill="context-stroke"/>
    </marker>
    <style>
      text { font-family: Inter, Arial, sans-serif; }
      .title { font-size: 50px; font-weight: 800; fill: ${ink}; }
      .subtitle { font-size: 25px; fill: ${muted}; }
      .kicker { font-size: 22px; font-weight: 800; letter-spacing: 1.4px; }
      .label { font-size: 24px; font-weight: 750; fill: ${ink}; }
      .small { font-size: 21px; fill: ${muted}; }
      .value { font-size: 37px; font-weight: 850; fill: ${ink}; }
      .mono { font-family: "SFMono-Regular", Consolas, monospace; }
    </style>
  </defs>${body}</svg>`);
}

function header(title: string, subtitle: string, step?: string) {
  return `${step ? `<rect x="80" y="50" width="265" height="42" rx="21" fill="#e8f2ff"/><text x="212" y="79" text-anchor="middle" class="kicker" fill="${blue}">${esc(step)}</text>` : ""}
  <text x="80" y="${step ? 150 : 88}" class="title">${esc(title)}</text>
  <text x="80" y="${step ? 194 : 134}" class="subtitle">${esc(subtitle)}</text>`;
}

function line(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color = blue,
  width = 3,
  arrow = true,
) {
  return `<path d="M${x1} ${y1} C${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}" fill="none" stroke="${color}" stroke-width="${width}" ${arrow ? 'marker-end="url(#arrow)"' : ""}/>`;
}

function callout(
  x: number,
  y: number,
  width: number,
  number: number | string,
  heading: string,
  detail: string,
  color = blue,
) {
  return `<g filter="url(#shadow)">
    <rect x="${x}" y="${y}" width="${width}" height="126" rx="22" fill="${white}" stroke="${color}" stroke-width="2"/>
    <circle cx="${x + 46}" cy="${y + 45}" r="26" fill="${color}"/>
    <text x="${x + 46}" y="${y + 54}" text-anchor="middle" fill="${white}" font-size="25" font-weight="850">${esc(String(number))}</text>
    <text x="${x + 88}" y="${y + 44}" class="label">${esc(heading)}</text>
    <text x="${x + 88}" y="${y + 80}" class="small">${esc(detail)}</text>
  </g>`;
}

function metric(x: number, y: number, width: number, label: string, value: string, color: string) {
  return `<g filter="url(#shadow)">
    <rect x="${x}" y="${y}" width="${width}" height="132" rx="22" fill="${white}" stroke="${border}" stroke-width="2"/>
    <rect x="${x}" y="${y}" width="12" height="132" rx="6" fill="${color}"/>
    <text x="${x + 34}" y="${y + 42}" class="kicker" fill="${color}">${esc(label)}</text>
    <text x="${x + 34}" y="${y + 91}" class="value">${esc(value)}</text>
  </g>`;
}

async function crop(
  file: string,
  region: { left: number; top: number; width: number; height: number },
  width: number,
  height: number,
) {
  return sharp(file)
    .extract(region)
    .resize(width, height, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 0.65 })
    .png()
    .toBuffer();
}

async function renderTo(
  file: string,
  composites: Array<{ input: Buffer; left?: number; top?: number }>,
  body: string,
) {
  await sharp({ create: { width: W, height: H, channels: 4, background: bg } })
    .composite([...composites, { input: svg(body), left: 0, top: 0 }])
    .png({ compressionLevel: 9 })
    .toFile(file);
}

async function langfuseSelectSession() {
  const source = path.join(screenshots, "langfuse-sessions-raw.png");
  const browser = await crop(source, { left: 182, top: 88, width: 1735, height: 278 }, 2220, 600);
  const body = [
    header(
      "Pick the slow session that represents the tail",
      "A reproducible p95 drill-down starts with one filtered session—not a random trace.",
      "LANGFUSE · 1 OF 4",
    ),
    `<rect x="80" y="236" width="2240" height="640" rx="24" fill="none" stroke="${border}" stroke-width="2" filter="url(#shadow)"/>`,
    `<rect x="500" y="452" width="285" height="92" rx="10" fill="${white}" stroke="${blue}" stroke-width="2"/>
     <text x="525" y="508" class="mono" font-size="24" fill="${blue}">session_tail_••••</text>`,
    callout(80, 960, 520, 1, "Filter the cohort", "environment · model · prompt · journey", blue),
    callout(650, 960, 520, 2, "Scan duration", "27.00 s is close to workflow p95", coral),
    callout(1220, 960, 520, 3, "Keep context", "tokens, cost, trace count, synthetic VU", violet),
    callout(1790, 960, 530, 4, "Open the session", "debug the exact trace on the critical path", green),
    line(340, 960, 335, 478, blue),
    line(910, 960, 1030, 550, coral),
    line(1480, 960, 1880, 550, violet),
    line(2050, 960, 730, 560, green),
    `<rect x="695" y="1155" width="1010" height="105" rx="24" fill="#fff4e6" stroke="${amber}" stroke-width="2"/>
     <text x="1200" y="1198" text-anchor="middle" class="label">Quantile rule</text>
     <text x="1200" y="1235" text-anchor="middle" class="small">Select a trace near workflow p95; do not add unrelated component p95 values.</text>`,
  ].join("");
  await renderTo(
    path.join(screenshots, "langfuse-01-select-session.png"),
    [{ input: browser, left: 90, top: 256 }],
    body,
  );
}

async function langfuseDebugSession() {
  const source = path.join(screenshots, "langfuse-session-detail-raw.png");
  const metrics = await crop(source, { left: 220, top: 555, width: 1170, height: 420 }, 1400, 640);
  const correctness = await crop(source, { left: 220, top: 1110, width: 1170, height: 126 }, 1400, 178);
  const body = [
    header(
      "Debug one session: compare time, tokens, cost, and correctness",
      "The output panel makes model time and MCP time comparable inside the same workflow.",
      "LANGFUSE · 2 OF 4",
    ),
    `<rect x="80" y="246" width="1460" height="945" rx="24" fill="none" stroke="${border}" stroke-width="2" filter="url(#shadow)"/>
     <rect x="100" y="884" width="1420" height="155" rx="10" fill="${white}" opacity=".96"/>
     <text x="124" y="925" class="kicker" fill="${green}">BUSINESS-LEVEL VERIFICATION</text>
     <text x="124" y="970" class="small">expectedTools = selectedTools · correct = true · synthetic identifiers redacted</text>`,
    metric(1620, 260, 700, "END-TO-END", "26.42 s", navy),
    metric(1620, 430, 700, "BEDROCK", "25.72 s · 97.3%", coral),
    metric(1620, 600, 700, "ALL MCP", "0.611 s · 2.3%", green),
    metric(1620, 770, 700, "TOKENS + COST", "3,290 → 372 · $0.00309", violet),
    callout(1620, 980, 700, "✓", "Optimization target", "The model tail dominates; MCP does not.", coral),
    line(1620, 495, 1120, 665, coral),
    line(1620, 665, 1120, 742, green),
    `<rect x="115" y="1055" width="1380" height="104" rx="18" fill="#e9f7f1" stroke="${green}" stroke-width="2"/>
     <text x="805" y="1097" text-anchor="middle" class="label">Correctness gate passed</text>
     <text x="805" y="1135" text-anchor="middle" class="small">payment_preflight → request_or_check_approval → schedule_payment</text>`,
  ].join("");
  await renderTo(
    path.join(screenshots, "langfuse-02-debug-session.png"),
    [
      { input: metrics, left: 110, top: 270 },
      { input: correctness, left: 110, top: 865 },
    ],
    body,
  );
}

async function langfuseTraceTree() {
  const source = path.join(screenshots, "langfuse-trace-tree-raw.png");
  const tree = await crop(source, { left: 184, top: 90, width: 414, height: 735 }, 1220, 980);
  const body = [
    header(
      "Follow the observation tree to the slow model turn",
      "The same Langfuse trace contains generations, public MCP calls, and nested tool components.",
      "LANGFUSE · 3 OF 4",
    ),
    `<rect x="80" y="245" width="1280" height="1030" rx="24" fill="none" stroke="${border}" stroke-width="2" filter="url(#shadow)"/>
     <rect x="110" y="256" width="1210" height="82" rx="14" fill="${white}" opacity=".97"/>
     <text x="145" y="307" class="mono" font-size="24" fill="${ink}">trace_•••• · session_tail_•••• · synthetic-vu-1</text>`,
    callout(1450, 280, 850, 1, "Fast generations", "1.85 s · 1.49 s · 2.01 s", violet),
    callout(1450, 470, 850, 2, "Composite preflight", "0.07 s with four nested parallel checks", amber),
    callout(1450, 660, 850, 3, "Approval + schedule", "0.24 s + 0.08 s; audit is 0.03 s", green),
    callout(1450, 850, 850, 4, "Critical-path span", "final generation = 20.37 s", coral),
    line(1450, 343, 850, 425, violet),
    line(1450, 533, 780, 545, amber),
    line(1450, 723, 820, 830, green),
    line(1450, 913, 800, 1010, coral),
    `<rect x="1460" y="1075" width="820" height="155" rx="24" fill="#fff0f0" stroke="${coral}" stroke-width="2"/>
     <text x="1870" y="1125" text-anchor="middle" class="label">Root cause, not correlation</text>
     <text x="1870" y="1165" text-anchor="middle" class="small">A 109-token final turn consumed 77% of workflow time.</text>
     <text x="1870" y="1200" text-anchor="middle" class="small">Short output + slow wall time points to model-side tail.</text>`,
  ].join("");
  await renderTo(
    path.join(screenshots, "langfuse-03-trace-tree.png"),
    [{ input: tree, left: 110, top: 270 }],
    body,
  );
}

function dagNode(x: number, y: number, width: number, label: string, sub: string, color: string) {
  return `<g filter="url(#shadow)">
    <rect x="${x}" y="${y}" width="${width}" height="92" rx="18" fill="${white}" stroke="${color}" stroke-width="2"/>
    <rect x="${x}" y="${y}" width="10" height="92" rx="5" fill="${color}"/>
    <text x="${x + 28}" y="${y + 38}" font-size="22" font-weight="800" fill="${ink}">${esc(label)}</text>
    <text x="${x + 28}" y="${y + 69}" font-size="19" fill="${muted}">${esc(sub)}</text>
  </g>`;
}

async function langfuseMcpGraph() {
  const body = [
    header(
      "Langfuse expanded graph: isolate the MCP call chain",
      "Publication-scale redraw of the captured observation DAG; every duration is from the selected trace.",
      "LANGFUSE · 4 OF 4",
    ),
    `<rect x="80" y="245" width="2240" height="1000" rx="28" fill="${white}" stroke="${border}" stroke-width="2" filter="url(#shadow)"/>
     <rect x="110" y="274" width="640" height="54" rx="16" fill="#e8f2ff"/>
     <text x="430" y="310" text-anchor="middle" class="kicker" fill="${blue}">MODEL → MCP → NESTED TOOLS</text>`,
    dagNode(120, 390, 330, "Generation 1", "1.85 s", violet),
    dagNode(560, 390, 380, "payment_preflight", "0.07 s · public MCP", amber),
    dagNode(1050, 300, 350, "vendor profile", "0.02 s", amber),
    dagNode(1050, 420, 350, "invoice ↔ PO", "0.07 s", amber),
    dagNode(1050, 540, 350, "payment policy", "0.03 s", amber),
    dagNode(1050, 660, 350, "cash position", "0.03 s", amber),
    dagNode(1510, 390, 330, "Generation 2", "1.49 s", violet),
    dagNode(1950, 390, 340, "approval", "0.24 s · public MCP", green),
    dagNode(120, 900, 330, "Generation 3", "2.01 s", violet),
    dagNode(560, 900, 380, "schedule_payment", "0.08 s · public MCP", green),
    dagNode(1050, 900, 350, "audit event", "0.03 s · nested", green),
    dagNode(1510, 900, 620, "Final generation", "20.37 s · 109 output tokens", coral),
    line(450, 436, 560, 436, violet, 2.5),
    line(940, 436, 1050, 346, amber, 2.5),
    line(940, 436, 1050, 466, amber, 2.5),
    line(940, 436, 1050, 586, amber, 2.5),
    line(940, 436, 1050, 706, amber, 2.5),
    line(1400, 466, 1510, 436, amber, 2.5),
    line(1840, 436, 1950, 436, violet, 2.5),
    `<path d="M2120 482V800H285V900" fill="none" stroke="${green}" stroke-width="2.5" marker-end="url(#arrow)"/>`,
    line(450, 946, 560, 946, violet, 2.5),
    line(940, 946, 1050, 946, green, 2.5),
    line(1400, 946, 1510, 946, green, 2.5),
    `<rect x="1570" y="1060" width="660" height="120" rx="22" fill="#fff0f0" stroke="${coral}" stroke-width="2"/>
     <text x="1900" y="1106" text-anchor="middle" class="label">Critical path</text>
     <text x="1900" y="1146" text-anchor="middle" class="small">The final LLM turn dwarfs the entire MCP chain.</text>`,
    `<rect x="840" y="1050" width="470" height="136" rx="22" fill="#fff4e6" stroke="${amber}" stroke-width="2"/>
     <text x="1075" y="1094" text-anchor="middle" class="label">Parallel fan-out</text>
     <text x="1075" y="1132" text-anchor="middle" class="small">Preflight wall time follows the</text>
     <text x="1075" y="1162" text-anchor="middle" class="small">slowest child, not their sum.</text>`,
  ].join("");
  await renderTo(path.join(screenshots, "langfuse-04-mcp-graph.png"), [], body);
}

async function gatlingSummary() {
  const source = path.join(screenshots, "gatling-final-stats-raw.png");
  const assertions = await crop(source, { left: 450, top: 590, width: 1325, height: 175 }, 2140, 250);
  const stats = await crop(source, { left: 450, top: 765, width: 1325, height: 190 }, 2140, 310);
  const body = [
    header(
      "Gatling: the end-to-end workflow passes its load gate",
      "The report measures the whole randomized agent journey—not an isolated model request.",
      "GATLING · 1 OF 3",
    ),
    metric(80, 250, 410, "WORKFLOWS", "33 / 33", green),
    metric(535, 250, 410, "FAILURES", "0", green),
    metric(990, 250, 410, "THROUGHPUT", "0.57 / s", blue),
    metric(1445, 250, 410, "WORKFLOW P50", "6.72 s", violet),
    metric(1900, 250, 420, "WORKFLOW P95", "29.22 s", coral),
    `<rect x="80" y="440" width="2240" height="620" rx="24" fill="none" stroke="${border}" stroke-width="2" filter="url(#shadow)"/>`,
    callout(80, 1110, 660, "✓", "Correctness assertion", "successful workflows > 95%", green),
    callout(870, 1110, 660, "✓", "Tail-latency assertion", "p95 < 45 seconds", green),
    callout(1660, 1110, 660, "→", "Investigate the tail", "p99 reaches 31.31 seconds", coral),
    line(410, 1110, 470, 640, green),
    line(1200, 1110, 1280, 640, green),
    line(1990, 1110, 1880, 880, coral),
  ].join("");
  await renderTo(
    path.join(screenshots, "gatling-01-final-report.png"),
    [
      { input: assertions, left: 130, top: 490 },
      { input: stats, left: 130, top: 730 },
    ],
    body,
  );
}

async function gatlingConcurrency() {
  const cSource = path.join(screenshots, "gatling-concurrency-raw.png");
  const tSource = path.join(screenshots, "gatling-throughput-raw.png");
  const concurrency = await crop(cSource, { left: 455, top: 70, width: 1315, height: 370 }, 2150, 470);
  const throughput = await crop(tSource, { left: 455, top: 415, width: 1315, height: 365 }, 2150, 470);
  const body = [
    header(
      "Closed workload: ten independent users, then a natural drain",
      "Workflow starts are randomized across time while the active workflow count stays at the design peak.",
      "GATLING · 2 OF 3",
    ),
    `<rect x="80" y="235" width="2240" height="500" rx="24" fill="none" stroke="${border}" stroke-width="2" filter="url(#shadow)"/>
     <rect x="80" y="770" width="2240" height="500" rx="24" fill="none" stroke="${border}" stroke-width="2" filter="url(#shadow)"/>`,
    `<rect x="130" y="252" width="470" height="50" rx="16" fill="#fff4e6"/>
     <text x="365" y="286" text-anchor="middle" class="kicker" fill="${amber}">10 ACTIVE WORKFLOWS</text>
     <rect x="130" y="788" width="590" height="50" rx="16" fill="#e8f2ff"/>
     <text x="425" y="822" text-anchor="middle" class="kicker" fill="${blue}">RANDOMIZED WORKFLOW STARTS / SECOND</text>`,
    callout(1600, 590, 650, 1, "Steady state", "constantConcurrentUsers(10)", amber),
    line(1900, 590, 1560, 405, amber),
    callout(1600, 1110, 650, 2, "No lockstep artifact", "journey mix + 1–3 second pause", blue),
    line(1900, 1110, 1370, 1010, blue),
    `<rect x="145" y="1185" width="700" height="58" rx="17" fill="#e9f7f1"/>
     <text x="495" y="1223" text-anchor="middle" class="small">Drain begins only after the 30-second injection window.</text>`,
  ].join("");
  await renderTo(
    path.join(screenshots, "gatling-02-concurrency-throughput.png"),
    [
      { input: concurrency, left: 125, top: 250 },
      { input: throughput, left: 125, top: 790 },
    ],
    body,
  );
}

async function gatlingSnippet() {
  const code = [
    `const workflow = scenario("Independent vendor-payment journey")`,
    `  .exec(session => {`,
    `    const seed = nextSeed++;`,
    `    return session`,
    `      .set("journey", journeys[seed % journeys.length])`,
    `      .set("promptVariant", seed % 2 ? "optimized" : "baseline");`,
    `  })`,
    `  .pause(1, 3)                         // independent pacing`,
    `  .exec(http("End-to-end agentic workflow")`,
    `    .post("/workflow")`,
    `    .check(status().is(200), jsonPath("$.correct").is("true")));`,
    ``,
    `setUp(workflow.injectClosed(`,
    `  constantConcurrentUsers(users).during(duration)`,
    `)).assertions(`,
    `  global().successfulRequests().percent().gt(95),`,
    `  global().responseTime().percentile3().lt(45_000),`,
    `);`,
  ];
  const codeLines = code.map((value, index) => {
    const y = 320 + index * 45;
    const highlight =
      /nextSeed|pause|constantConcurrentUsers|correct|assertions/.test(value);
    return `${highlight ? `<rect x="120" y="${y - 31}" width="1410" height="42" rx="8" fill="#e8f2ff"/>` : ""}
      <text x="135" y="${y}" class="mono" font-size="24" fill="${highlight ? navy : ink}">${esc(value)}</text>`;
  }).join("");
  const body = [
    header(
      "The Gatling script models workflows, not raw requests",
      "Unique seeds, varied journeys, randomized pacing, closed concurrency, and business assertions.",
      "GATLING · 3 OF 3",
    ),
    `<rect x="80" y="240" width="1510" height="1015" rx="26" fill="${white}" stroke="${border}" stroke-width="2" filter="url(#shadow)"/>
     ${codeLines}`,
    callout(1650, 300, 650, 1, "Unique state", "every replacement VU gets a new seed", violet),
    callout(1650, 495, 650, 2, "Independent pacing", "1–3 second pause prevents lockstep", blue),
    callout(1650, 690, 650, 3, "Closed workload", "exactly 10 active workflows", amber),
    callout(1650, 885, 650, 4, "Business gate", "HTTP 200 and correct = true", green),
    `<rect x="1650" y="1080" width="650" height="140" rx="22" fill="#f0ebff" stroke="${violet}" stroke-width="2"/>
     <text x="1975" y="1127" text-anchor="middle" class="label">Full runnable source</text>
     <text x="1975" y="1167" text-anchor="middle" class="small">github.com/bhattchaitanya/</text>
     <text x="1975" y="1198" text-anchor="middle" class="small">agentic-mcp-performance-lab</text>`,
    line(1650, 363, 650, 400, violet),
    line(1650, 558, 650, 665, blue),
    line(1650, 753, 650, 910, amber),
    line(1650, 948, 650, 800, green),
  ].join("");
  await renderTo(path.join(screenshots, "gatling-03-script.png"), [], body);
}

async function iconData(relative: string) {
  const raw = await readFile(path.join(root, relative));
  return `data:image/svg+xml;base64,${raw.toString("base64")}`;
}

function serviceNode(
  x: number,
  y: number,
  width: number,
  label: string,
  sub: string,
  icon?: string,
  color = blue,
) {
  return `<g filter="url(#shadow)">
    <rect x="${x}" y="${y}" width="${width}" height="145" rx="22" fill="${white}" stroke="${color}" stroke-width="2"/>
    ${icon ? `<image href="${icon}" x="${x + 24}" y="${y + 25}" width="76" height="76"/>` : `<circle cx="${x + 64}" cy="${y + 64}" r="40" fill="${color}" opacity=".14"/><text x="${x + 64}" y="${y + 75}" text-anchor="middle" font-size="36" font-weight="850" fill="${color}">◆</text>`}
    <text x="${x + 122}" y="${y + 58}" font-size="25" font-weight="850" fill="${ink}">${esc(label)}</text>
    <text x="${x + 122}" y="${y + 95}" font-size="20" fill="${muted}">${esc(sub)}</text>
  </g>`;
}

async function awsArchitecture() {
  const bedrock = await iconData("work/aws-icons/package/Architecture-Service-Icons_04302026/Arch_Artificial-Intelligence/64/Arch_Amazon-Bedrock_64.svg");
  const cloudwatch = await iconData("work/aws-icons/package/Architecture-Service-Icons_04302026/Arch_Management-Tools/64/Arch_Amazon-CloudWatch_64.svg");
  const iam = await iconData("work/aws-icons/package/Architecture-Service-Icons_04302026/Arch_Security-Identity/64/Arch_AWS-Identity-and-Access-Management_64.svg");
  const body = [
    header(
      "AWS-native architecture: end-to-end agent performance lab",
      "Official AWS Architecture Icons · thin arrows show workload, inference, MCP, and telemetry paths.",
      "REFERENCE ARCHITECTURE",
    ),
    `<rect x="70" y="240" width="1390" height="1020" rx="30" fill="#f8fbfe" stroke="${navy}" stroke-width="2"/>
     <text x="110" y="290" class="kicker" fill="${navy}">LOCAL PERFORMANCE LAB</text>
     <rect x="1500" y="240" width="830" height="1020" rx="30" fill="#fffaf4" stroke="#e47724" stroke-width="2"/>
     <text x="1540" y="290" class="kicker" fill="#e47724">AWS CLOUD · US-WEST-2</text>`,
    serviceNode(110, 350, 390, "Gatling", "10 closed, randomized workflows", undefined, violet),
    serviceNode(570, 350, 390, "Agent API", "LangGraph state machine", undefined, blue),
    serviceNode(1030, 350, 390, "MCP server", "5 public tools + nested calls", undefined, green),
    serviceNode(110, 660, 390, "Langfuse", "LLM traces · tokens · cost · scores", undefined, violet),
    serviceNode(570, 660, 390, "Jaeger", "service waterfall · critical path", undefined, navy),
    serviceNode(1030, 660, 390, "OpenTelemetry", "W3C traceparent + OTLP", undefined, blue),
    serviceNode(1550, 350, 720, "Amazon Bedrock", "Kimi / Claude / OpenAI via Runtime or Mantle", bedrock, "#e47724"),
    serviceNode(1550, 585, 720, "AWS IAM", "AWS SDK v3 credentials + Signature V4", iam, "#d13212"),
    serviceNode(1550, 820, 720, "Amazon CloudWatch", "inferences · errors · billable tokens", cloudwatch, "#759c3e"),
    line(500, 423, 570, 423, violet, 2.5),
    line(960, 423, 1030, 423, blue, 2.5),
    `<path d="M765 350V322H1910V350" fill="none" stroke="#e47724" stroke-width="2.5" marker-end="url(#arrow)"/>`,
    `<path d="M1910 585V510" fill="none" stroke="#d13212" stroke-width="2.5" stroke-dasharray="8 7" marker-end="url(#arrow)"/>`,
    `<path d="M2270 423H2300V892H2270" fill="none" stroke="#759c3e" stroke-width="2.5" marker-end="url(#arrow)"/>`,
    `<path d="M1225 495V660" fill="none" stroke="${green}" stroke-width="2.5" marker-end="url(#arrow)"/>`,
    line(1030, 733, 960, 733, blue, 2.5),
    `<path d="M765 495V575H305V660" fill="none" stroke="${violet}" stroke-width="2.5" marker-end="url(#arrow)"/>`,
    `<text x="525" y="403" text-anchor="middle" font-size="18" fill="${muted}">HTTPS</text>
     <text x="995" y="403" text-anchor="middle" font-size="18" fill="${muted}">MCP</text>
     <text x="1310" y="310" text-anchor="middle" font-size="18" fill="#b54e16">AWS SDK v3 · SigV4</text>
     <text x="1262" y="590" font-size="18" fill="${green}">tool spans</text>
     <text x="995" y="705" text-anchor="middle" font-size="18" fill="${blue}">OTLP</text>
     <text x="520" y="565" text-anchor="middle" font-size="18" fill="${violet}">Langfuse spans</text>
     <text x="1965" y="552" font-size="18" fill="#d13212">authorize</text>`,
    `<rect x="110" y="955" width="1310" height="240" rx="24" fill="${white}" stroke="${border}" stroke-width="2"/>
     <text x="150" y="1005" class="label">What is deliberately not provisioned</text>
     <text x="150" y="1050" class="small">No EC2, ECS, managed Bedrock Agent, database, or load generator in AWS.</text>
     <text x="150" y="1092" class="small">Only on-demand model inference incurs AWS experiment cost; observability stays local.</text>
     <text x="150" y="1150" class="small">Business data is entirely synthetic and schedule_payment writes only to process memory.</text>`,
    `<rect x="1550" y="1055" width="720" height="140" rx="22" fill="#fff1e8" stroke="#e47724" stroke-width="2"/>
     <text x="1910" y="1100" text-anchor="middle" class="label">Provider-side truth</text>
     <text x="1910" y="1140" text-anchor="middle" class="small">CloudWatch reconciles completions,</text>
     <text x="1910" y="1172" text-anchor="middle" class="small">errors, throttles, and billable tokens.</text>`,
  ].join("");
  const source = svg(`<rect width="${W}" height="${H}" fill="${bg}"/>${body}`);
  await writeFile(path.join(figures, "15-aws-native-architecture.svg"), source);
  await sharp(source).png({ compressionLevel: 9 }).toFile(path.join(figures, "15-aws-native-architecture.png"));
}

async function main() {
  await mkdir(screenshots, { recursive: true });
  await mkdir(figures, { recursive: true });
  await langfuseSelectSession();
  await langfuseDebugSession();
  await langfuseTraceTree();
  await langfuseMcpGraph();
  await gatlingSummary();
  await gatlingConcurrency();
  await gatlingSnippet();
  await awsArchitecture();
  console.log("Rendered 8 deep-dive visuals at 2400×1350.");
}

await main();
