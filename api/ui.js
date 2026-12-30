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

async function fetchHistoricoInicial() {
  const supabaseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return `
      <tr>
        <td colspan="6" class="p-3 text-rose-400">
          SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configuradas na Vercel.
        </td>
      </tr>`;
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
    const errText = await resp.text();
    return `
      <tr>
        <td colspan="6" class="p-3 text-rose-400">
          Erro ao carregar histórico (${resp.status}): ${escapeHtml(errText)}
        </td>
      </tr>`;
  }

  const rows = await resp.json();
  if (!Array.isArray(rows) || rows.length === 0) {
    return `
      <tr>
        <td colspan="6" class="p-3 text-slate-400">
          Consulte um pedido ou realize um lançamento para carregar o histórico.
        </td>
      </tr>`;
  }

  return rows
    .map((r) => {
      const voltar = String(r.voltar_estoque || "").trim();
      return `
      <tr class="border-t border-slate-800" data-voltar="${escapeHtml(voltar)}">
        <td class="p-2.5 font-mono">${escapeHtml(formatDateOnly(r.data_busca))}</td>
        <td class="p-2.5">${escapeHtml(r.pedido)}</td>
        <td class="p-2.5 font-mono">${escapeHtml(r.nota)}</td>
        <td class="p-2.5">${escapeHtml(r.observacoes)}</td>
        <td class="p-2.5">${escapeHtml(r.possui_canhoto)}</td>
        <td class="p-2.5">${escapeHtml(voltar)}</td>
      </tr>`;
    })
    .join("");
}

const FALLBACK_CONSULTA_HTML = `
<div class="space-y-5">
  <form
    hx-get="/api/consulta"
    hx-target="#resultado-consulta"
    hx-indicator="#loading-consulta"
    class="flex flex-wrap gap-3 items-center"
  >
    <input
      type="text"
      name="pedido"
      placeholder="Digite o número do pedido (ex.: 64673)"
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

  <div id="resultado-consulta" class="rounded border border-slate-800 bg-slate-900/40 p-4 text-sm text-slate-400">
    Informe um pedido para listar as NFs vinculadas e lançar na base.
  </div>

  <section id="historico-lancamentos" class="space-y-2.5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-base font-semibold text-slate-100">Histórico de Lançamentos</h2>
      <div class="flex items-center gap-3">
        <label class="flex items-center gap-2 text-xs text-slate-300">
          <span>Voltar P/ Estoque:</span>
          <select
            id="filtro-voltar-estoque"
            onchange="filtrarHistoricoEstoque()"
            class="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 text-xs"
          >
            <option value="ALL">Todos</option>
            <option value="Sim">Sim</option>
            <option value="Não">Não</option>
          </select>
        </label>
        <span class="text-xs text-slate-400">Data no formato DATE (sem hora)</span>
      </div>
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
        <tbody id="linhas-historico">
          {{HISTORICO_ROWS_HTML}}
        </tbody>
      </table>
    </div>
  </section>
</div>
<script>
  function filtrarHistoricoEstoque() {
    const sel = document.getElementById("filtro-voltar-estoque");
    const tbody = document.getElementById("linhas-historico");
    if (!sel || !tbody) return;
    const alvo = sel.value;
    for (const tr of tbody.querySelectorAll("tr[data-voltar]")) {
      const val = tr.getAttribute("data-voltar");
      tr.style.display = (alvo === "ALL" || val === alvo) ? "" : "none";
    }
  }
  document.body.addEventListener("htmx:afterSwap", () => filtrarHistoricoEstoque());
  document.body.addEventListener("htmx:oobAfterSwap", () => filtrarHistoricoEstoque());
</script>
`;

export default async function handler(req, res) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");

  const template = readTemplateSafe("consulta_partial.html", FALLBACK_CONSULTA_HTML);
  const rowsHtml = await fetchHistoricoInicial();

  const html = template.includes("{{HISTORICO_ROWS_HTML}}")
    ? template.replace("{{HISTORICO_ROWS_HTML}}", rowsHtml)
    : `${template}\n<!-- histórico carregado -->`;

  return res.status(200).send(html);
}