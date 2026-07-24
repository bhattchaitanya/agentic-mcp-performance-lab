import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const W = 2400;
const H = 1350;
const outputDir = path.join(process.cwd(), "assets", "screenshots");
const white = "#ffffff";
const bg = "#f6f9fc";
const ink = "#172338";
const muted = "#52677d";
const blue = "#0b75d1";
const green = "#07835d";
const amber = "#d97706";
const coral = "#d64545";
const violet = "#6746d7";

function escape(value: string) {
  return value.replace(/[&<>"]/g, (character) => {
    const replacements: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
    };
    return replacements[character];
  });
}

function overlay(body: string) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs>
      <filter id="shadow"><feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#34506d" flood-opacity=".17"/></filter>
      <marker id="arrow-blue" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="${blue}"/></marker>
      <marker id="arrow-coral" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="${coral}"/></marker>
      <marker id="arrow-green" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="${green}"/></marker>
      <marker id="arrow-violet" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="${violet}"/></marker>
      <marker id="arrow-amber" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="${amber}"/></marker>
    </defs>
    ${body}
  </svg>`);
}

function title(text: string, subtitle: string) {
  return `<text x="80" y="82" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="52" font-weight="800">${escape(text)}</text>
    <text x="80" y="132" fill="${muted}" font-family="Inter,Arial,sans-serif" font-size="26">${escape(subtitle)}</text>`;
}

function panelFrame(x: number, y: number, width: number, height: number, color: string) {
  return `<rect x="${x - 3}" y="${y - 3}" width="${width + 6}" height="${height + 6}" rx="24" fill="none" stroke="${color}" stroke-width="2.5" filter="url(#shadow)"/>`;
}

function label(
  x: number,
  y: number,
  width: number,
  heading: string,
  value: string,
  color: string,
) {
  return `<g filter="url(#shadow)">
    <rect x="${x}" y="${y}" width="${width}" height="112" rx="22" fill="${white}" stroke="${color}" stroke-width="2.5"/>
    <rect x="${x}" y="${y}" width="10" height="112" rx="5" fill="${color}"/>
    <text x="${x + 30}" y="${y + 42}" fill="${color}" font-family="Inter,Arial,sans-serif" font-size="22" font-weight="800">${escape(heading)}</text>
    <text x="${x + 30}" y="${y + 82}" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="30" font-weight="800">${escape(value)}</text>
  </g>`;
}

function arrow(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color = blue,
  elbowY = y1 - 52,
) {
  const markers: Record<string, string> = {
    [blue]: "arrow-blue",
    [coral]: "arrow-coral",
    [green]: "arrow-green",
    [violet]: "arrow-violet",
    [amber]: "arrow-amber",
  };
  return `<path d="M${x1} ${y1} V${elbowY} H${x2} V${y2}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#${markers[color] ?? "arrow-blue"})"/>`;
}

async function crop(
  source: string,
  region: { left: number; top: number; width: number; height: number },
  width: number,
  height: number,
) {
  return sharp(source)
    .extract(region)
    .resize(width, height, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 0.7 })
    .png()
    .toBuffer();
}

async function renderLangfuseOverview() {
  const source = path.join(outputDir, "langfuse-cost-quality-overview.png");
  const tracePanel = await crop(source, { left: 190, top: 85, width: 575, height: 500 }, 680, 590);
  const costPanel = await crop(source, { left: 760, top: 85, width: 575, height: 500 }, 680, 590);
  const scorePanel = await crop(source, { left: 1335, top: 85, width: 580, height: 500 }, 680, 590);
  const body = [
    title(
      "Langfuse overview: volume, cost, and performance scores",
      "The original UI is preserved, but the three decision panels are enlarged and labeled.",
    ),
    panelFrame(80, 275, 680, 590, blue),
    panelFrame(860, 275, 680, 590, violet),
    panelFrame(1640, 275, 680, 590, green),
    `<rect x="80" y="196" width="680" height="68" rx="18" fill="#e8f2ff"/><text x="420" y="239" text-anchor="middle" fill="${blue}" font-family="Inter,Arial,sans-serif" font-size="27" font-weight="800">1 · WORKLOAD VOLUME</text>`,
    `<rect x="860" y="196" width="680" height="68" rx="18" fill="#f0ebff"/><text x="1200" y="239" text-anchor="middle" fill="${violet}" font-family="Inter,Arial,sans-serif" font-size="27" font-weight="800">2 · MODEL COST + TOKENS</text>`,
    `<rect x="1640" y="196" width="680" height="68" rx="18" fill="#e6f7f0"/><text x="1980" y="239" text-anchor="middle" fill="${green}" font-family="Inter,Arial,sans-serif" font-size="27" font-weight="800">3 · QUALITY + LATENCY SHARE</text>`,
    label(80, 945, 680, "TRACE COHORT", "54 traces in dashboard hour", blue),
    label(860, 945, 680, "MEASURED MODEL COST", "$0.137708 across captured Kimi work", violet),
    label(1640, 945, 680, "TRACE-LEVEL SCORES", "99 scores · correctness + time share", green),
    arrow(420, 945, 150, 405, blue, 900),
    arrow(1200, 945, 995, 405, violet, 900),
    arrow(1980, 945, 1725, 405, green, 900),
    `<rect x="310" y="1120" width="1780" height="118" rx="28" fill="#fff4e5" stroke="${amber}" stroke-width="2.5"/>
     <text x="1200" y="1170" text-anchor="middle" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="31" font-weight="800">Use tags to split the same workload by model, prompt, journey, and endpoint</text>
     <text x="1200" y="1212" text-anchor="middle" fill="${muted}" font-family="Inter,Arial,sans-serif" font-size="24">Do not compare mixed cohorts and call the result a prompt improvement.</text>`,
  ].join("");
  await sharp({
    create: { width: W, height: H, channels: 4, background: bg },
  })
    .composite([
      { input: tracePanel, left: 80, top: 275 },
      { input: costPanel, left: 860, top: 275 },
      { input: scorePanel, left: 1640, top: 275 },
      { input: overlay(body), left: 0, top: 0 },
    ])
    .png()
    .toFile(path.join(outputDir, "langfuse-overview-annotated.png"));
}

async function renderCloudWatch() {
  const source = path.join(outputDir, "cloudwatch-kimi-mantle-metrics-public.png");
  const topMetrics = await crop(
    source,
    { left: 0, top: 105, width: 1928, height: 535 },
    2240,
    620,
  );
  const body = [
    title(
      "CloudWatch: provider-side volume, throttles, and token pressure",
      "Large callouts preserve the values that matter even when Medium scales the console capture.",
    ),
    panelFrame(80, 235, 2240, 620, blue),
    label(80, 935, 520, "PROVIDER COMPLETIONS", "90 inferences", blue),
    label(650, 935, 520, "CLIENT ERRORS", "0 · including HTTP 429", green),
    label(1220, 935, 520, "BILLABLE TOKENS", "91.6K input · 10.4K output", violet),
    label(1790, 935, 530, "TOKEN TAIL", "input p99 1.62K · output p99 254", amber),
    arrow(340, 935, 450, 407, blue, 890),
    arrow(910, 935, 1195, 407, green, 890),
    arrow(1480, 935, 1765, 407, violet, 890),
    arrow(1915, 935, 995, 632, amber, 890),
    arrow(2200, 935, 2115, 632, amber, 890),
    `<rect x="250" y="1120" width="1900" height="122" rx="28" fill="#fff0f0" stroke="${coral}" stroke-width="2.5"/>
     <text x="1200" y="1170" text-anchor="middle" fill="${ink}" font-family="Inter,Arial,sans-serif" font-size="31" font-weight="800">CloudWatch does not expose Mantle latency or TTFT</text>
     <text x="1200" y="1214" text-anchor="middle" fill="${muted}" font-family="Inter,Arial,sans-serif" font-size="24">Use Langfuse and OpenTelemetry spans to attribute model vs MCP latency.</text>`,
  ].join("");
  await sharp({
    create: { width: W, height: H, channels: 4, background: bg },
  })
    .composite([
      { input: topMetrics, left: 80, top: 235 },
      { input: overlay(body), left: 0, top: 0 },
    ])
    .png()
    .toFile(path.join(outputDir, "cloudwatch-kimi-annotated.png"));
}

async function renderJaeger() {
  const source = path.join(outputDir, "jaeger-llm-vs-mcp-trace.png");
  const waterfall = await sharp(source)
    .resize(2240, 790, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 0.8 })
    .png()
    .toBuffer();
  const body = [
    title(
      "Jaeger: follow the exact parent/child critical path",
      "The trace tree and waterfall separate model turns, MCP transport, and nested tool execution.",
    ),
    panelFrame(80, 240, 2240, 790, blue),
    `<rect x="110" y="174" width="560" height="58" rx="17" fill="#e8f2ff"/>
     <text x="390" y="212" text-anchor="middle" fill="${blue}" font-family="Inter,Arial,sans-serif" font-size="25" font-weight="800">1 · AGENT + MCP TRACE TREE</text>
     <rect x="1180" y="174" width="760" height="58" rx="17" fill="#fff0f0"/>
     <text x="1560" y="212" text-anchor="middle" fill="${coral}" font-family="Inter,Arial,sans-serif" font-size="25" font-weight="800">2 · MODEL-DOMINATED WATERFALL</text>`,
    label(100, 1090, 650, "FAST MODEL TURNS", "1.85 s · 1.49 s · 2.01 s", violet),
    label(875, 1090, 650, "ALL MCP SPANS", "0.611 s total", green),
    label(1650, 1090, 650, "ROOT-CAUSE SPAN", "final LLM turn · 20.37 s", coral),
    arrow(425, 1090, 680, 477, violet, 1048),
    arrow(1200, 1090, 780, 510, green, 1048),
    arrow(1975, 1090, 1030, 1010, coral, 1048),
  ].join("");
  await sharp({
    create: { width: W, height: H, channels: 4, background: bg },
  })
    .composite([
      { input: waterfall, left: 80, top: 240 },
      { input: overlay(body), left: 0, top: 0 },
    ])
    .png()
    .toFile(path.join(outputDir, "jaeger-critical-path-annotated.png"));
}

async function renderLangfuseTrace() {
  const source = path.join(outputDir, "langfuse-tagged-agent-trace.png");
  const traceTree = await crop(
    source,
    { left: 0, top: 0, width: 1180, height: 1197 },
    1420,
    1000,
  );
  const metadata = await crop(
    source,
    { left: 1175, top: 0, width: 752, height: 1197 },
    780,
    1000,
  );
  const body = [
    title(
      "Langfuse trace: workflow graph + LLM metadata",
      "Left: the agent/tool observation tree. Right: tokens, latency, cost, tags, and output.",
    ),
    panelFrame(70, 230, 1420, 1000, violet),
    panelFrame(1550, 230, 780, 1000, blue),
    `<rect x="90" y="162" width="640" height="58" rx="17" fill="#f0ebff"/>
     <text x="410" y="200" text-anchor="middle" fill="${violet}" font-family="Inter,Arial,sans-serif" font-size="25" font-weight="800">1 · OBSERVATION TREE</text>
     <rect x="1600" y="162" width="680" height="58" rx="17" fill="#e8f2ff"/>
     <text x="1940" y="200" text-anchor="middle" fill="${blue}" font-family="Inter,Arial,sans-serif" font-size="25" font-weight="800">2 · GENERATION EVIDENCE</text>`,
    label(170, 1050, 560, "WORKFLOW", "26.42 s · 18 spans", violet),
    label(825, 1050, 560, "TOOLCHAIN", "preflight → approval → schedule", green),
    label(1660, 1050, 560, "BOTTLENECK", "20.37 s final generation", coral),
    arrow(450, 1050, 390, 350, violet, 1000),
    arrow(1105, 1050, 365, 660, green, 1000),
    arrow(1940, 1050, 1380, 960, coral, 1000),
  ].join("");
  await sharp({
    create: { width: W, height: H, channels: 4, background: bg },
  })
    .composite([
      { input: traceTree, left: 70, top: 230 },
      { input: metadata, left: 1550, top: 230 },
      { input: overlay(body), left: 0, top: 0 },
    ])
    .png()
    .toFile(path.join(outputDir, "langfuse-trace-annotated.png"));
}

async function main() {
  await mkdir(outputDir, { recursive: true });
  await renderLangfuseOverview();
  await renderCloudWatch();
  await renderJaeger();
  await renderLangfuseTrace();
  console.log("Rendered 4 light, annotated evidence images.");
}

await main();
