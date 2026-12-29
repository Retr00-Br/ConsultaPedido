from __future__ import annotations

import base64
import datetime as dt
import os
import pandas as pd
import streamlit as st
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from supabase import Client, create_client

st.set_page_config(page_title="ConsultaPedidos", layout="wide")


def get_secret_or_env(name: str) -> str:
    try:
        if name in st.secrets:
            return str(st.secrets[name]).strip()
    except Exception:
        pass
    return os.environ.get(name, "").strip()


@st.cache_resource
def get_supabase_client() -> Client:
    url = get_secret_or_env("SUPABASE_URL").rstrip("/")
    key = get_secret_or_env("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        st.error("Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY em Secrets ou variáveis de ambiente.")
        st.stop()
    return create_client(url, key)


def encrypt_aes_gcm(plaintext: str) -> str:
    key_b64 = get_secret_or_env("AES_KEY_B64")
    if not key_b64:
        return ""
    key = base64.b64decode(key_b64)
    if len(key) != 32:
        raise ValueError("AES_KEY_B64 deve decodificar para exatamente 32 bytes.")
    nonce = os.urandom(12)
    cipher = AESGCM(key)
    ciphertext = cipher.encrypt(nonce, plaintext.encode("utf-8"), None)
    return base64.b64encode(nonce + ciphertext).decode("utf-8")


def format_date_only(value: object) -> str:
    if value is None:
        return ""
    text = str(value).strip()
    return text[:10]


sb = get_supabase_client()

st.title("ConsultaPedidos")
st.caption("Fonte única no Supabase • Sem leitura de planilha em runtime • Data no formato DATE (sem hora)")

tab_consulta, tab_central = st.tabs(["Consulta & Lançamento", "Central de Inputs"])

with tab_consulta:
    col_input, col_btn = st.columns([4, 1])
    with col_input:
        pedido_busca = st.text_input(
            "Número do pedido",
            placeholder="Ex.: 60760",
            label_visibility="collapsed",
        ).strip()
    with col_btn:
        consultar = st.button("Consultar", type="primary", use_container_width=True)

    if pedido_busca or consultar:
        if not pedido_busca:
            st.warning("Informe o número do pedido antes de consultar.")
        else:
            response = (
                sb.table("base_pedidos_nf")
                .select("pedido,nota,possui_romaneio,possui_canhoto,voltar_estoque")
                .eq("pedido", pedido_busca)
                .order("nota")
                .execute()
            )
            linhas = response.data or []

            if not linhas:
                st.error(f"Pedido {pedido_busca} não encontrado em public.base_pedidos_nf.")
            else:
                st.success(f"{len(linhas)} nota(s) encontrada(s) para o pedido {pedido_busca}.")
                for idx, item in enumerate(linhas):
                    nota = str(item.get("nota", "")).strip()
                    observacoes = (
                        "Possui Romaneio" if item.get("possui_romaneio") else "Não Possui Romaneio"
                    )
                    possui_canhoto = (
                        "Possui canhoto no sistema"
                        if item.get("possui_canhoto")
                        else "Não possui canhoto"
                    )
                    voltar_estoque = "Sim" if item.get("voltar_estoque") else "Não"

                    with st.form(key=f"form_lancar_{pedido_busca}_{nota}_{idx}"):
                        c1, c2, c3, c4, c5, c6, c7 = st.columns([1.0, 1.2, 1.7, 1.7, 1.7, 1.0, 1.1])
                        c1.markdown(f"**{pedido_busca}**")
                        c2.code(nota)
                        rua_pallet = c3.text_input(
                            "Rua do pallet",
                            placeholder="Ex.: RUA 05-09",
                            label_visibility="collapsed",
                        )
                        c4.write(observacoes)
                        c5.write(possui_canhoto)
                        c6.write(voltar_estoque)
                        submitted = c7.form_submit_button("Lançar", use_container_width=True)

                        if submitted:
                            hoje_date = dt.date.today().isoformat()
                            rua_final = rua_pallet.strip() or "Não Informado"
                            try:
                                nota_cifrada = encrypt_aes_gcm(nota)
                            except Exception as exc:
                                st.error(f"Falha ao cifrar NF: {exc}")
                                st.stop()

                            payload = {
                                "data_busca": hoje_date,
                                "pedido": pedido_busca,
                                "nota": nota,
                                "rua_pallet": rua_final,
                                "observacoes": observacoes,
                                "possui_canhoto": possui_canhoto,
                                "voltar_estoque": voltar_estoque,
                                "nota_cifrada": nota_cifrada,
                            }
                            sb.table("inputs_lancados").insert(payload).execute()
                            st.toast(f"NF {nota} lançada em {hoje_date}.", icon="✅")
                            st.info(
                                f"Gravado em public.inputs_lancados: Pedido **{pedido_busca}** | "
                                f"NF **{nota}** | Rua **{rua_final}** | Data **{hoje_date}**."
                            )

with tab_central:
    col_header, col_refresh = st.columns([5, 1])
    with col_header:
        st.subheader("Central de Inputs")
    with col_refresh:
        if st.button("Atualizar", use_container_width=True):
            st.cache_data.clear()
            st.rerun()

    data_rows = (
        sb.table("inputs_lancados")
        .select("data_busca,pedido,nota,rua_pallet,observacoes,possui_canhoto,voltar_estoque")
        .order("data_busca", desc=True)
        .order("created_at", desc=True)
        .execute()
        .data
        or []
    )

    if data_rows:
        df = pd.DataFrame(data_rows)
        df["data_busca"] = df["data_busca"].apply(format_date_only)
        df["rua_pallet"] = df["rua_pallet"].fillna("Não Informado")
        df = df.rename(
            columns={
                "data_busca": "DATA DA BUSCA",
                "pedido": "PEDIDO",
                "nota": "NOTAS",
                "rua_pallet": "RUA DO PALLET",
                "observacoes": "OBSERVAÇÕES",
                "possui_canhoto": "Possui Canhoto",
                "voltar_estoque": "Voltar P/ Estoque",
            }
        )
        st.dataframe(df, use_container_width=True, hide_index=True)
    else:
        st.info("Nenhum input lançado no Supabase até o momento.")