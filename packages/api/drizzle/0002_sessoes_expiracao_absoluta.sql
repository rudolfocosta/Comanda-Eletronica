-- Limita a duração máxima de uma sessão, mesmo com refresh contínuo.
-- Sessões existentes mantêm como teto sua expiração atual (backfill conservador).
ALTER TABLE sessoes ADD COLUMN expiracao_absoluta TEXT;
UPDATE sessoes SET expiracao_absoluta = expira_em WHERE expiracao_absoluta IS NULL;
