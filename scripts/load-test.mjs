/**
 * Script de Teste de Carga (100+ requisições concorrentes) — Nostalgiando Desenhos
 *
 * Simula concorrência em rotas públicas e endpoints de API (sem disparar cobranças reais no Asaas).
 *
 * Como rodar:
 *   node scripts/load-test.mjs
 *   node scripts/load-test.mjs --url=https://nostalgiando-desenhos.vercel.app --concurrency=120 --rounds=2
 */

const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const found = args.find((a) => a.startsWith(`--${name}=`));
  return found ? found.split("=").slice(1).join("=") : fallback;
};

const BASE_URL = getArg("url", "https://nostalgiando-desenhos.vercel.app").replace(/\/+$/, "");
const CONCURRENCY = Math.max(1, parseInt(getArg("concurrency", "100"), 10));
const ROUNDS = Math.max(1, parseInt(getArg("rounds", "2"), 10));

const TARGETS = [
  { name: "GET / (Home)", method: "GET", path: "/", expectedStatuses: [200] },
  { name: "GET /ao-vivo", method: "GET", path: "/ao-vivo", expectedStatuses: [200] },
  { name: "GET /vip", method: "GET", path: "/vip", expectedStatuses: [200] },
  {
    name: "GET /api/payment-status (sem token -> 401 esperado)",
    method: "GET",
    path: "/api/payment-status?paymentId=loadtest",
    expectedStatuses: [401],
  },
  {
    name: "POST /api/webhook-payment (sem token -> 401 esperado)",
    method: "POST",
    path: "/api/webhook-payment",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event: "PING" }),
    expectedStatuses: [401],
  },
];

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

async function runSingleRequest(target) {
  const start = performance.now();
  try {
    const res = await fetch(`${BASE_URL}${target.path}`, {
      method: target.method,
      headers: target.headers,
      body: target.body,
    });
    // Consome o corpo para medir o tempo completo de resposta
    await res.arrayBuffer();
    const latencyMs = performance.now() - start;
    const ok = target.expectedStatuses.includes(res.status);
    return { ok, status: res.status, latencyMs };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      latencyMs: performance.now() - start,
      error: err?.message || "network_error",
    };
  }
}

async function runLoadTest() {
  console.log(`\n🚀 Iniciando Teste de Carga — Nostalgiando Desenhos`);
  console.log(`   Alvo: ${BASE_URL}`);
  console.log(`   Concorrência: ${CONCURRENCY} requisições simultâneas | Rodadas: ${ROUNDS}\n`);

  for (const target of TARGETS) {
    const allResults = [];

    for (let r = 0; r < ROUNDS; r++) {
      const batch = Array.from({ length: CONCURRENCY }, () => runSingleRequest(target));
      const batchResults = await Promise.all(batch);
      allResults.push(...batchResults);
    }

    const total = allResults.length;
    const okCount = allResults.filter((x) => x.ok).length;
    const errCount = total - okCount;
    const latencies = allResults.map((x) => x.latencyMs).sort((a, b) => a - b);
    const avg = latencies.reduce((acc, v) => acc + v, 0) / total;
    const p50 = percentile(latencies, 50);
    const p95 = percentile(latencies, 95);
    const p99 = percentile(latencies, 99);

    const statusCounts = {};
    for (const r of allResults) {
      statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
    }

    console.log(`📊 ${target.name}`);
    console.log(
      `   Total: ${total} | OK: ${okCount} (${((okCount / total) * 100).toFixed(1)}%) | Falhas: ${errCount}`
    );
    console.log(
      `   Latência -> Média: ${avg.toFixed(0)}ms | p50: ${p50.toFixed(0)}ms | p95: ${p95.toFixed(0)}ms | p99: ${p99.toFixed(0)}ms`
    );
    console.log(`   Status HTTP: ${JSON.stringify(statusCounts)}\n`);
  }
}

runLoadTest().catch((err) => {
  console.error("Erro fatal no teste de carga:", err);
  process.exit(1);
});
