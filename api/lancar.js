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

async function fetchHistoricoLancamentos(supabaseUrl, serviceRoleKey) {
  const endpoint =
    `${supabaseUrl}/rest/v1/inputs_lancados` +
    `?select=id,data_busca,pedido,nota,observacoes,possui_canhoto,voltar_estoque,pedido_cancelado,data_entrega` +
    `&order=data_busca.desc,created_at.desc&limit=50`;

  const resp = await fetch(endpoint, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
  });

  if (!resp.ok) {
    return { rows: [], error: await resp.text() };
  }
  const rows = await resp.json();
  return { rows: Array.isArray(rows) ? rows : [], error: null };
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
  const hojeSemHora = new Date().toISOString().slice(0, 10);
  const pedido = String(body.pedido || "").trim();
  const modoPendente = String(body.modo_pendente || "") === "1";

  if (!pedido) {
    return res
      .status(400)
      .send(`<span class="text-rose-400">Pedido é obrigatório para lançar.</span>`);
  }

  const dataEntrega = formatDateOnly(body.data_entrega) || null;
  const notaInformada = String(body.nota || "").trim();
  const notaFinal = modoPendente ? "AGUARDANDO_NF" : notaInformada || "AGUARDANDO_NF";
  const observacoesFinal = modoPendente
    ? "Aguardando NF e Romaneio"
    : String(body.observacoes || "").trim() || "Não Possui Romaneio";
  const canhotoFinal = modoPendente
    ? "Pendente"
    : String(body.possui_canhoto || "").trim() || "Não possui canhoto";

  const pedidoCancelado =
    !modoPendente &&
    (String(body.pedido_cancelado || "").toLowerCase() === "true" ||
      (!dataEntrega && observacoesFinal === "Não Possui Romaneio" && notaFinal !== "AGUARDANDO_NF"));

  const voltarManual = String(body.voltar_estoque || "").trim();
  const voltarEstoque =
    voltarManual === "Sim" || voltarManual === "Não"
      ? voltarManual
      : pedidoCancelado
        ? "Sim"
        : "Não";

  const payload = {
    data_busca: hojeSemHora,
    pedido,
    nota: notaFinal,
    data_entrega: dataEntrega,
    pedido_cancelado: pedidoCancelado,
    observacoes: observacoesFinal,
    possui_canhoto: canhotoFinal,
    voltar_estoque: voltarEstoque,
    payload_cifrado: String(body.nota_cifrada || "").trim(),
  };

  const resp = await fetch(`${supabaseUrl}/rest/v1/inputs_lancados`, {
    method: "POST",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    return res
      .status(500)
      .send(`<span class="text-rose-400">Erro Supabase: ${escapeHtml(errText)}</span>`);
  }

  const { rows, error } = await fetchHistoricoLancamentos(supabaseUrl, serviceRoleKey);
  const banner = `
    <div class="rounded border border-emerald-700/60 bg-emerald-950/40 px-3 py-2 text-sm text-emerald-300">
      Gravado no Supabase: Pedido <b>${escapeHtml(pedido)}</b> | NF <b>${escapeHtml(notaFinal)}</b> | Pedido Cancelado: <b>${pedidoCancelado ? "Sim" : "Não"}</b> | Voltar P/ Estoque: <b>${escapeHtml(voltarEstoque)}</b> | Data <b>${escapeHtml(hojeSemHora)}</b>.
    </div>
  `;

  const rowsHtml = rows
    .map((r) => {
      const notaRow = String(r.nota || "").trim() || "AGUARDANDO_NF";
      const dataEntregaRow = formatDateOnly(r.data_entrega);
      const cancelado =
        Boolean(r.pedido_cancelado) ||
        (!dataEntregaRow &&
          r.observacoes === "Não Possui Romaneio" &&
          notaRow !== "AGUARDANDO_NF");
      const voltar = String(r.voltar_estoque || "Não").trim() === "Sim" ? "Sim" : "Não";
      const rowClass = cancelado
        ? "border-t border-rose-800/70 bg-rose-950/60 text-rose-100"
        : voltar === "Sim"
          ? "border-t border-emerald-800/60 bg-emerald-950/45 text-emerald-100"
          : "border-t border-slate-800";

      return `
      <tr class="${rowClass}" data-voltar="${escapeHtml(voltar)}">
        <td class="p-2.5 font-mono">${escapeHtml(formatDateOnly(r.data_busca))}</td>
        <td class="p-2.5">${escapeHtml(r.pedido)}</td>
        <td class="p-2.5 font-mono">${escapeHtml(notaRow)}</td>
        <td class="p-2.5 font-semibold">${escapeHtml(cancelado ? "Sim" : "Não")}</td>
        <td class="p-2.5">${escapeHtml(r.observacoes)}</td>
        <td class="p-2.5">${escapeHtml(r.possui_canhoto)}</td>
        <td class="p-2.5">
          <form hx-post="/api/estoque" hx-target="#historico-lancamentos" hx-swap="outerHTML" class="flex items-center gap-1.5">
            <input type="hidden" name="id" value="${escapeHtml(r.id ?? "")}" />
            <input type="hidden" name="data_busca" value="${escapeHtml(formatDateOnly(r.data_busca))}" />
            <input type="hidden" name="pedido" value="${escapeHtml(r.pedido)}" />
            <input type="hidden" name="nota" value="${escapeHtml(notaRow)}" />
            <select
              name="voltar_estoque"
              onchange="this.form.requestSubmit()"
              class="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 text-xs font-semibold"
            >
              <option value="Sim" ${voltar === "Sim" ? "selected" : ""}>Sim</option>
              <option value="Não" ${voltar === "Não" ? "selected" : ""}>Não</option>
            </select>
          </form>
        </td>
      </tr>`;
    })
    .join("");

  return res.status(200).send(`
    <section id="historico-lancamentos" class="mt-5 space-y-2.5">
      ${banner}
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
      ${
        error
          ? `<p class="text-rose-400 text-sm">Erro ao atualizar histórico: ${escapeHtml(error)}</p>`
          : `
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
            </div>`
      }
    </section>
  `);
}