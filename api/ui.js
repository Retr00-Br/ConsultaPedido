import fs from "node:fs";
import path from "node:path";

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatDateOnly(value = "") {
  return String(value || "").trim().slice(0, 10);
}

function readTemplateSafe(filename, fallbackHtml) {
  const candidates = [
    path.join(process.cwd(), "consulta-pedidos", "templates", filename),
    path.join(process.cwd(), "templates", filename),
    path.join(process.cwd(), "public", filename),
  ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return fs.readFileSync(candidate, "utf8");
      }
    } catch {
      // Ignora erro de acesso e tenta o próximo caminho
    }
  }
  return fallbackHtml;
}

const FALLBACK_CONSULTA_HTML = `
<div class="space-y-4">
  <form
    hx-get="/api/consulta"
    hx-target="#resultado-consulta"
    hx-indicator="#loading-consulta"
    class="flex flex-wrap gap-3 items-center"
  >
    <input
      type="text"
      name="pedido"
      placeholder="Digite o número do pedido (ex.: 64885)"
      required
      class="px-3 py-2 rounded bg-slate-900 border border-slate-700 text-slate-100 w-72"
    />
    <button
      type="submit"
      class="px-4 py-2 rounded bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400"
    >
      Consultar
    </button>
    <span id="loading-consulta" class="htmx-indicator text-sm text-slate-400">Buscando...</span>
  </form>
  <div id="resultado-consulta" class="mt-4"></div>
</div>
`;

const FALLBACK_CENTRAL_HTML = `
<section id="bloco-central-inputs" class="mt-6 space-y-3">
  <div class="flex items-center justify-between">
    <h2 class="text-lg font-semibold text-slate-100">Central de Inputs</h2>
    <button
      hx-get="/ui/central"
      hx-target="#bloco-central-inputs"
      hx-swap="outerHTML"
      class="px-3 py-1.5 rounded bg-slate-800 border border-slate-700 text-sm text-slate-200 hover:bg-slate-700"
    >
      Atualizar
    </button>
  </div>
  <div class="overflow-x-auto rounded border border-slate-800">
    <table class="w-full text-sm text-left">
      <thead class="bg-slate-900 text-slate-300">
        <tr>
          <th class="p-2.5">DATA DA BUSCA</th>
          <th class="p-2.5">PEDIDO</th>
          <th class="p-2.5">NOTAS</th>
          <th class="p-2.5">OBSERVAÇÕES</th>
          <th class="p-2.5">Possui Canhoto</th>
          <th class="p-2.5">Voltar P/ Estoque</th>
        </tr>
      </thead>
      <tbody>
        {{ROWS_HTML}}
      </tbody>
    </table>
  </div>
</section>
`;

function resolveTab(req) {
  const queryTab = String(req.query?.tab || "").toLowerCase();
  if (queryTab === "central" || queryTab === "consulta") {
    return queryTab;
  }

  const url = String(req.url || "").toLowerCase();
  if (url.includes("central")) {
    return "central";
  }
  return "consulta";
}

async function fetchCentralRows() {
  const supabaseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return {
      ok: false,
      error: "Variáveis SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configuradas na Vercel.",
      rows: [],
    };
  }

  const endpoint =
    `${supabaseUrl}/rest/v1/inputs_lancados` +
    `?select=data_busca,pedido,nota,observacoes,possui_canhoto,voltar_estoque` +
    `&order=data_busca.desc,created_at.desc&limit=50`;

  const resp = await fetch(endpoint, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
  });

  if (!resp.ok) {
    const body = await resp.text();
    return {
      ok: false,
      error: `Supabase GET (${resp.status}): ${body}`,
      rows: [],
    };
  }

  const rows = await resp.json();
  return { ok: true, error: "", rows: Array.isArray(rows) ? rows : [] };
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");

  const tab = resolveTab(req);
  const centralTemplate = readTemplateSafe("central_partial.html", FALLBACK_CENTRAL_HTML);
  const result = await fetchCentralRows();

  let centralHtml;
  if (!result.ok) {
    const errRow = `
      <tr class="border-t border-slate-800">
        <td colspan="6" class="p-3 text-rose-400">${escapeHtml(result.error)}</td>
      </tr>
    `;
    centralHtml = centralTemplate.includes("{{ROWS_HTML}}")
      ? centralTemplate.replace("{{ROWS_HTML}}", errRow)
      : `${centralTemplate}<p class="mt-3 text-rose-400 text-sm">${escapeHtml(result.error)}</p>`;
  } else {
    const rowsHtml =
      result.rows.length > 0
        ? result.rows
            .map(
              (r) => `
              <tr class="border-t border-slate-800">
                <td class="p-2.5 font-mono">${escapeHtml(formatDateOnly(r.data_busca))}</td>
                <td class="p-2.5">${escapeHtml(r.pedido)}</td>
                <td class="p-2.5 font-mono">${escapeHtml(r.nota)}</td>
                <td class="p-2.5">${escapeHtml(r.observacoes)}</td>
                <td class="p-2.5">${escapeHtml(r.possui_canhoto)}</td>
                <td class="p-2.5">${escapeHtml(r.voltar_estoque)}</td>
              </tr>`
            )
            .join("")
        : `<tr class="border-t border-slate-800"><td colspan="6" class="p-3 text-slate-400">Nenhum input lançado até o momento.</td></tr>`;

    centralHtml = centralTemplate.includes("{{ROWS_HTML}}")
      ? centralTemplate.replace("{{ROWS_HTML}}", rowsHtml)
      : `${centralTemplate}<div class="mt-3">${rowsHtml}</div>`;
  }

  if (tab === "central") {
    return res.status(200).send(centralHtml);
  }

  const consultaHtml = readTemplateSafe("consulta_partial.html", FALLBACK_CONSULTA_HTML);
  return res.status(200).send(`${consultaHtml}${centralHtml}`);
}