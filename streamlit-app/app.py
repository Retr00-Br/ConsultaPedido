from __future__ import annotations

import os
import pandas as pd
import streamlit as st
from supabase import Client, create_client

st.set_page_config(page_title="Alimentador Base • ConsultaPedidos", layout="wide")


def get_secret_or_env(name: str) -> str:
    try:
        if name in st.secrets:
            return str(st.secrets[name]).strip()
    except Exception:
        pass
    return os.environ.get(name, "").strip()


@st.cache_resource
def get_supabase() -> Client:
    url = get_secret_or_env("SUPABASE_URL").rstrip("/")
    key = get_secret_or_env("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        st.error("Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY em Secrets.")
        st.stop()
    return create_client(url, key)


def normalize_code(value: object) -> str:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    text = str(value).strip()
    if text.endswith(".0"):
        text = text[:-2]
    return text.strip()


def read_sheet_auto(uploaded_file, preferred_names: list[str]) -> pd.DataFrame:
    excel = pd.ExcelFile(uploaded_file)
    sheet = next((s for s in preferred_names if s in excel.sheet_names), excel.sheet_names[0])
    return pd.read_excel(excel, sheet_name=sheet, dtype=str)


def sync_inputs_lancados_with_base(sb: Client, records: list[dict[str, object]]) -> int:
    by_pedido_nf: dict[tuple[str, str], dict[str, object]] = {}
    by_pedido_first: dict[str, dict[str, object]] = {}

    for rec in records:
        pv = str(rec["pedido"])
        nf = str(rec["nota"])
        by_pedido_nf[(pv, nf)] = rec
        by_pedido_first.setdefault(pv, rec)

    resp = (
        sb.table("inputs_lancados")
        .select("id,pedido,nota,observacoes,possui_canhoto,voltar_estoque,pedido_cancelado")
        .execute()
    )
    existing = resp.data or []
    updated_count = 0

    for row in existing:
        row_id = row.get("id")
        pv = normalize_code(row.get("pedido"))
        nf_atual = normalize_code(row.get("nota"))
        if not row_id or not pv:
            continue

        is_pending_nf = not nf_atual or nf_atual == "AGUARDANDO_NF"
        match = by_pedido_nf.get((pv, nf_atual))
        if not match and is_pending_nf:
            match = by_pedido_first.get(pv)
        if not match:
            continue

        cancelado = bool(match["pedido_cancelado"])
        obs_novo = "Possui Romaneio" if match["possui_romaneio"] else "Não Possui Romaneio"
        canhoto_novo = "Possui canhoto no sistema" if match["possui_canhoto"] else "Não possui canhoto"
        voltar_novo = "Sim" if match["voltar_estoque"] else "Não"
        nf_novo = str(match["nota"]) if is_pending_nf else nf_atual

        patch = {
            "nota": nf_novo,
            "pedido_cancelado": cancelado,
            "observacoes": obs_novo,
            "possui_canhoto": canhoto_novo,
            "voltar_estoque": voltar_novo,
        }

        needs_update = (
            normalize_code(row.get("nota")) != nf_novo
            or bool(row.get("pedido_cancelado")) != cancelado
            or str(row.get("observacoes") or "") != obs_novo
            or str(row.get("possui_canhoto") or "") != canhoto_novo
            or str(row.get("voltar_estoque") or "") != voltar_novo
        )

        if needs_update:
            sb.table("inputs_lancados").update(patch).eq("id", row_id).execute()
            updated_count += 1

    return updated_count


sb = get_supabase()

st.title("Alimentador de Base • ConsultaPedidos")
st.caption("Carregue as 3 planilhas abaixo para atualizar public.base_pedidos_nf consumida pelo site no Vercel.")

c1, c2, c3 = st.columns(3)
with c1:
    file_pedidos = st.file_uploader("1. DadosPedidos.xlsx", type=["xlsx"])
with c2:
    file_romaneios = st.file_uploader("2. DadosRomaneios.xlsx", type=["xlsx"])
with c3:
    file_entregues = st.file_uploader("3. NFsEntregues.xlsx", type=["xlsx"])

limpar_antes = st.checkbox("Substituir base antiga antes de gravar (recomendado em carga completa)", value=True)
atualizar_historico = st.checkbox(
    "Atualizar histórico (public.inputs_lancados) com novos status / NFs pendentes",
    value=True,
)

if st.button(
    "Processar e Enviar ao Supabase",
    type="primary",
    disabled=not (file_pedidos and file_romaneios and file_entregues),
):
    try:
        df_ped = read_sheet_auto(file_pedidos, ["DadosPedidos"])
        df_rom = read_sheet_auto(file_romaneios, ["DadosRomaneios", "Romaneios"])
        df_ent = read_sheet_auto(file_entregues, ["Plan1", "NFsEntregues"])

        nfs_rom = {normalize_code(v) for v in df_rom.iloc[:, 1].tolist() if normalize_code(v)}
        nfs_ent = {normalize_code(v) for v in df_ent.iloc[:, 5].tolist() if normalize_code(v)}

        dedup: dict[tuple[str, str], dict[str, object]] = {}
        for _, row in df_ped.iloc[:, :2].iterrows():
            pv = normalize_code(row.iloc[0])
            nf = normalize_code(row.iloc[1])
            if not pv or not nf:
                continue

            tem_rom = nf in nfs_rom
            tem_ent = nf in nfs_ent
            # Sem data de entrega na planilha: cancelado só se não tiver romaneio nem entrada em NFsEntregues
            pedido_cancelado = (not tem_rom) and (not tem_ent)
            voltar_estoque = True if pedido_cancelado else tem_ent

            dedup[(pv, nf)] = {
                "pedido": pv,
                "nota": nf,
                "pedido_cancelado": pedido_cancelado,
                "possui_romaneio": tem_rom,
                "possui_canhoto": tem_ent,
                "voltar_estoque": voltar_estoque,
            }

        records = list(dedup.values())
        if not records:
            st.warning("Nenhum par (Pedido, NF) válido encontrado em DadosPedidos.xlsx.")
            st.stop()

        if limpar_antes:
            sb.table("base_pedidos_nf").delete().neq("id", 0).execute()

        batch_size = 500
        progress = st.progress(0.0)
        for i in range(0, len(records), batch_size):
            chunk = records[i : i + batch_size]
            sb.table("base_pedidos_nf").upsert(chunk, on_conflict="pedido,nota").execute()
            progress.progress(min(1.0, (i + len(chunk)) / len(records)))

        atualizados_hist = 0
        if atualizar_historico:
            atualizados_hist = sync_inputs_lancados_with_base(sb, records)

        msg = f"Base sincronizada com sucesso: {len(records)} linhas gravadas em public.base_pedidos_nf."
        if atualizar_historico:
            msg += f" ({atualizados_hist} linha(s) atualizada(s) em public.inputs_lancados.)"

        st.success(msg)
        st.dataframe(pd.DataFrame(records[:20]), use_container_width=True, hide_index=True)

    except Exception as exc:
        st.error(f"Erro ao sincronizar com Supabase: {exc}")