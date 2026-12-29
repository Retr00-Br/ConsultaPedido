function escapeHtml(v = "") {
  return String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatDateOnly(value = "") {
  return String(value || "").trim().slice(0, 10);
}

async function fetchCentralRows(supabaseUrl, serviceRoleKey) {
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
    return { ok: false, error: await resp.text(), rows: [] };
  }

  const rows = await resp.json();
  return { ok: true, error: "", rows: Array.isArray(rows) ? rows : [] };
}

function renderCentralSection(rows, statusBanner = "") {
  const rowsHtml =
    rows.length > 0
      ? rows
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

  return `
    <section id="bloco-central-inputs" class="mt-6 space-y-3">
      ${statusBanner}
      <div class="flex items-center justify-between">
        <h2 class="text-lg font-semibold text-slate-100">Central de Inputs</h2>
        <span class="text-xs text-slate-400">Data no formato DATE (sem hora)</span>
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
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </section>
  `;
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).send("Método não permitido");
  }

  const supabaseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return res
      .status(500)
      .send(`<span class="text-rose-400">SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configuradas na Vercel.</span>`);
  }

  const body = req.body || {};
  const hojeSemHora = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  const payload = {
    data_busca: hojeSemHora,
    pedido: String(body.pedido || "").trim(),
    nota: String(body.nota || "").trim(),
    observacoes: String(body.observacoes || "").trim(),
    possui_canhoto: String(body.possui_canhoto || "").trim(),
    voltar_estoque: String(body.voltar_estoque || "").trim(),
    payload_cifrado: String(body.nota_cifrada || "").trim(),
  };

  if (!payload.pedido || !payload.nota) {
    return res
      .status(400)
      .send(`<span class="text-rose-400">Pedido e NF são obrigatórios para lançar.</span>`);
  }

  const url = `${supabaseUrl}/rest/v1/inputs_lancados`;
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    return res
      .status(500)
      .send(`<span class="text-rose-400">Erro Supabase: ${escapeHtml(errText)}</span>`);
  }

  const central = await fetchCentralRows(supabaseUrl, serviceRoleKey);
  const banner = `
    <div class="rounded border border-emerald-700/60 bg-emerald-950/40 px-3 py-2 text-sm text-emerald-300">
      Gravado no Supabase: Pedido <b>${escapeHtml(payload.pedido)}</b> | NF <b>${escapeHtml(payload.nota)}</b> | Data <b>${escapeHtml(hojeSemHora)}</b>.
    </div>
  `;

  if (!central.ok) {
    return res
      .status(200)
      .send(`${banner}<p class="text-rose-400 text-sm">Erro ao atualizar Central: ${escapeHtml(central.error)}</p>`);
  }

  return res.status(200).send(renderCentralSection(central.rows, banner));
}