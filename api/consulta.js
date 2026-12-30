import { encryptField } from "./_lib/crypto.js";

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

function renderHistoricoOobHtml(rows, error = null) {
  const rowsHtml = rows
    .map((r) => {
      const nota = String(r.nota || "").trim() || "AGUARDANDO_NF";
      const dataEntrega = formatDateOnly(r.data_entrega);
      const cancelado =
        Boolean(r.pedido_cancelado) ||
        (!dataEntrega &&
          r.observacoes === "Não Possui Romaneio" &&
          nota !== "AGUARDANDO_NF");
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
        <td class="p-2.5 font-mono">${escapeHtml(nota)}</td>
        <td class="p-2.5 font-semibold">${escapeHtml(cancelado ? "Sim" : "Não")}</td>
        <td class="p-2.5">${escapeHtml(r.observacoes)}</td>
        <td class="p-2.5">${escapeHtml(r.possui_canhoto)}</td>
        <td class="p-2.5">
          <form hx-post="/api/estoque" hx-target="#historico-lancamentos" hx-swap="outerHTML" class="flex items-center gap-1.5">
            <input type="hidden" name="id" value="${escapeHtml(r.id ?? "")}" />
            <input type="hidden" name="data_busca" value="${escapeHtml(formatDateOnly(r.data_busca))}" />
            <input type="hidden" name="pedido" value="${escapeHtml(r.pedido)}" />
            <input type="hidden" name="nota" value="${escapeHtml(nota)}" />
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

  return `
    <section id="historico-lancamentos" hx-swap-oob="outerHTML" class="mt-5 space-y-2.5">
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
          ? `<p class="text-rose-400 text-sm">Erro ao carregar histórico: ${escapeHtml(error)}</p>`
          : rows.length === 0
            ? `<p class="text-slate-400 text-sm">Nenhum lançamento registrado ainda.</p>`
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
  `;
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");

  const pedido = String(req.query?.pedido || "").trim();
  if (!pedido) {
    return res.status(400).send("<p class='text-rose-400'>Informe o número do pedido.</p>");
  }

  const supabaseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const keyB64 = (process.env.AES_KEY_B64 || "").trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return res
      .status(500)
      .send("<p class='text-rose-400'>SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configuradas na Vercel.</p>");
  }

  const endpoint =
    `${supabaseUrl}/rest/v1/base_pedidos_nf` +
    `?select=pedido,nota,data_entrega,possui_romaneio,possui_canhoto,voltar_estoque` +
    `&pedido=eq.${encodeURIComponent(pedido)}&order=nota.asc`;

  const resp = await fetch(endpoint, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
  });

  if (!resp.ok) {
    const errText = await resp.text();
    return res
      .status(500)
      .send(`<p class='text-rose-400'>Erro ao consultar Supabase (${resp.status}): ${escapeHtml(errText)}</p>`);
  }

  const linhas = await resp.json();
  const { rows, error } = await fetchHistoricoLancamentos(supabaseUrl, serviceRoleKey);
  const historicoOobHtml = renderHistoricoOobHtml(rows, error);

  if (!Array.isArray(linhas) || linhas.length === 0) {
    return res.status(200).send(`
      <div class="space-y-3">
        <p class="text-rose-400 text-sm">
          Pedido <b>${escapeHtml(pedido)}</b> não encontrado na base. Você pode lançá-lo aguardando NF, romaneio e canhoto:
        </p>
        <form hx-post="/api/lancar" hx-target="#historico-lancamentos" hx-swap="outerHTML" class="flex flex-wrap gap-2 items-center">
          <input type="hidden" name="pedido" value="${escapeHtml(pedido)}" />
          <input type="hidden" name="modo_pendente" value="1" />
          <button type="submit" class="px-3 py-1.5 rounded bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300 text-sm">
            Lançar Pedido Sem NF / Romaneio
          </button>
        </form>
      </div>
      ${historicoOobHtml}
    `);
  }

  const rowsHtml = linhas
    .map((l) => {
      const nota = String(l.nota || "").trim();
      const dataEntrega = formatDateOnly(l.data_entrega);
      const possuiRomaneio = Boolean(l.possui_romaneio);
      const possuiCanhoto = Boolean(l.possui_canhoto);
      const pedidoCancelado = !dataEntrega && !possuiRomaneio;
      const obs = possuiRomaneio ? "Possui Romaneio" : "Não Possui Romaneio";
      const canhoto = possuiCanhoto ? "Possui canhoto no sistema" : "Não possui canhoto";
      const voltarConsulta = l.voltar_estoque ? "Sim" : "Não";
      const notaCifrada = keyB64 && nota ? encryptField(keyB64, nota) : "";

      return `
        <tr class="border-t border-slate-800">
          <td class="p-2.5">${escapeHtml(pedido)}</td>
          <td class="p-2.5 font-mono" title="${escapeHtml(notaCifrada)}">${escapeHtml(nota || "AGUARDANDO_NF")}</td>
          <td class="p-2.5">${escapeHtml(obs)}</td>
          <td class="p-2.5">${escapeHtml(canhoto)}</td>
          <td class="p-2.5">${escapeHtml(voltarConsulta)}</td>
          <td class="p-2.5">
            <form hx-post="/api/lancar" hx-target="#historico-lancamentos" hx-swap="outerHTML">
              <input type="hidden" name="pedido" value="${escapeHtml(pedido)}" />
              <input type="hidden" name="nota" value="${escapeHtml(nota)}" />
              <input type="hidden" name="data_entrega" value="${escapeHtml(dataEntrega)}" />
              <input type="hidden" name="pedido_cancelado" value="${pedidoCancelado ? "true" : "false"}" />
              <input type="hidden" name="observacoes" value="${escapeHtml(obs)}" />
              <input type="hidden" name="possui_canhoto" value="${escapeHtml(canhoto)}" />
              <input type="hidden" name="voltar_estoque" value="${escapeHtml(voltarConsulta)}" />
              <input type="hidden" name="nota_cifrada" value="${escapeHtml(notaCifrada)}" />
              <button type="submit" class="px-3 py-1 rounded bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300">
                Lançar
              </button>
            </form>
          </td>
        </tr>`;
    })
    .join("");

  return res.status(200).send(`
    <div class="overflow-x-auto rounded border border-slate-800">
      <table class="w-full text-sm text-left">
        <thead class="bg-slate-900 text-slate-300">
          <tr>
            <th class="p-2.5">PEDIDO</th>
            <th class="p-2.5">NOTAS</th>
            <th class="p-2.5">OBSERVAÇÕES</th>
            <th class="p-2.5">Possui Canhoto</th>
            <th class="p-2.5">Voltar P/ Estoque</th>
            <th class="p-2.5">AÇÃO</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    ${historicoOobHtml}
  `);
}