use aes_gcm::{
    aead::{Aead, KeyInit, OsRng},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use rand::RngCore;

pub fn encrypt_field(key_b64: &str, plaintext: &str) -> Result<String, String> {
    let key_bytes = STANDARD
        .decode(key_b64.trim())
        .map_err(|e| format!("Falha ao decodificar chave AES: {e}"))?;
    let cipher =
        Aes256Gcm::new_from_slice(&key_bytes).map_err(|e| format!("Tamanho AES inválido: {e}"))?;

    let mut nonce_bytes = [0u8; 12];
    OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ciphertext = cipher
        .encrypt(nonce, plaintext.as_bytes())
        .map_err(|e| format!("Falha ao cifrar campo: {e}"))?;

    let mut combined = Vec::with_capacity(12 + ciphertext.len());
    combined.extend_from_slice(&nonce_bytes);
    combined.extend_from_slice(&ciphertext);

    Ok(STANDARD.encode(combined))
}