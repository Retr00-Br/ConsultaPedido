function parseFormBody(req) {
  if (req.body && typeof req.body === "object") {
    return req.body;
  }
  if (typeof req.body === "string") {
    return Object.fromEntries(new URLSearchParams(req.body));
  }
  return {};
}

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
      .send("<span class='text-rose-400'>SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configuradas na Vercel.</span>");
  }

  const body = parseFormBody(req);
  const rawCancelado = String(body.pedido_cancelado ?? "").trim().toLowerCase();
  const cancelado = rawCancelado === "true" || rawCancelado === "sim" || rawCancelado === "1";

  const id = String(body.id || "").trim();
  const dataBusca = formatDateOnly(body.data_busca);
  const pedido = String(body.pedido || "").trim();
  const nota = String(body.nota || "").trim();

  const filter = id
    ? `id=eq.${encodeURIComponent(id)}`
    : `data_busca=eq.${encodeURIComponent(dataBusca)}&pedido=eq.${encodeURIComponent(pedido)}&nota=eq.${encodeURIComponent(nota)}`;

  const patchPayload = cancelado
    ? { pedido_cancelado: true, voltar_estoque: "Sim" }
    : { pedido_cancelado: false };

  const patchResp = await fetch(`${supabaseUrl}/rest/v1/inputs_lancados?${filter}`, {
    method: "PATCH",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(patchPayload),
  });

  if (!patchResp.ok) {
    const errText = await patchResp.text();
    return res
      .status(500)
      .send(`<span class='text-rose-400'>Erro ao atualizar cancelamento: ${escapeHtml(errText)}</span>`);
  }

  const patchedRows = await patchResp.json();
  if (!Array.isArray(patchedRows) || patchedRows.length === 0) {
    return res
      .status(404)
      .send("<span class='text-rose-400'>Registro não encontrado em inputs_lancados para atualizar.</span>");
  }

  const histResp = await fetch(
    `${supabaseUrl}/rest/v1/inputs_lancados?select=id,data_busca,pedido,nota,observacoes,possui_canhoto,voltar_estoque,pedido_cancelado,data_entrega&order=data_busca.desc,created_at.desc&limit=50`,
    {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
    }
  );

  if (!histResp.ok) {
    const errHist = await histResp.text();
    return res
      .status(500)
      .send(`<span class='text-rose-400'>Erro ao recarregar histórico: ${escapeHtml(errHist)}</span>`);
  }

  const rows = await histResp.json();
  const rowsHtml = (Array.isArray(rows) ? rows : [])
    .map((r) => {
      const notaRow = String(r.nota || "").trim() || "AGUARDANDO_NF";
      const isCancelado = Boolean(r.pedido_cancelado);
      const voltar = isCancelado ? "Sim" : String(r.voltar_estoque || "Não").trim() === "Sim" ? "Sim" : "Não";
      const rowClass = isCancelado
        ? "border-t border-rose-800/70 bg-rose-950/60 text-rose-100"
        : voltar === "Sim"
          ? "border-t border-emerald-800/60 bg-emerald-950/45 text-emerald-100"
          : "border-t border-slate-800";

      return `
      <tr class="${rowClass}" data-voltar="${escapeHtml(voltar)}">
        <td class="p-2.5 font-mono">${escapeHtml(formatDateOnly(r.data_busca))}</td>
        <td class="p-2.5">${escapeHtml(r.pedido)}</td>
        <td class="p-2.5 font-mono">${escapeHtml(notaRow)}</td>
        <td class="p-2.5">
          <form hx-post="/api/cancelado" hx-target="#historico-lancamentos" hx-swap="outerHTML" class="flex items-center">
            <input type="hidden" name="id" value="${escapeHtml(r.id ?? "")}" />
            <input type="hidden" name="data_busca" value="${escapeHtml(formatDateOnly(r.data_busca))}" />
            <input type="hidden" name="pedido" value="${escapeHtml(r.pedido)}" />
            <input type="hidden" name="nota" value="${escapeHtml(notaRow)}" />
            <select
              name="pedido_cancelado"
              onchange="this.form.requestSubmit()"
              class="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 text-xs font-semibold"
            >
              <option value="Sim" ${isCancelado ? "selected" : ""}>Sim</option>
              <option value="Não" ${!isCancelado ? "selected" : ""}>Não</option>
            </select>
          </form>
        </td>
        <td class="p-2.5">${escapeHtml(r.observacoes)}</td>
        <td class="p-2.5">${escapeHtml(r.possui_canhoto)}</td>
        <td class="p-2.5 font-semibold">${escapeHtml(voltar)}</td>
      </tr>`;
    })
    .join("");

  return res.status(200).send(`
    <section id="historico-lancamentos" class="mt-5 space-y-2.5">
      <div class="rounded border border-emerald-700/60 bg-emerald-950/40 px-3 py-2 text-sm text-emerald-300">
        Status atualizado: Pedido <b>${escapeHtml(pedido)}</b> | NF <b>${escapeHtml(nota)}</b> → Pedido Cancelado: <b>${cancelado ? "Sim" : "Não"}</b>.
      </div>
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
              <th class="p-2.5">Pedido Cancelado</th>
              <th class="p-2.5">OBSERVAÇÕES</th>
              <th class="p-2.5">Possui Canhoto</th>
              <th class="p-2.5">Voltar P/ Estoque</th>
            </tr>
          </thead>
          <tbody id="linhas-historico">${rowsHtml}</tbody>
        </table>
      </div>
    </section>
  `);
}
```[cite: 27]