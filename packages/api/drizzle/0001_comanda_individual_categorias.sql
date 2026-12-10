-- Comanda individual por cliente + categorias próprias.
-- Backfill simples: snapshot do cliente nas comandas existentes e categoria "Geral"
-- para produtos sem categoria nomeada. Nada é removido.

CREATE TABLE IF NOT EXISTS categorias (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL UNIQUE,
  ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  excluido_em TEXT
);
CREATE INDEX IF NOT EXISTS categorias_nome_idx ON categorias(nome);

INSERT OR IGNORE INTO categorias (nome) VALUES ('Geral');

ALTER TABLE pedidos ADD COLUMN nome_cliente TEXT NOT NULL DEFAULT '';
UPDATE pedidos
SET nome_cliente = COALESCE((SELECT c.nome FROM clientes c WHERE c.id = pedidos.cliente_id), '')
WHERE nome_cliente = '';

ALTER TABLE produtos ADD COLUMN categoria_id INTEGER REFERENCES categorias(id) ON DELETE RESTRICT;
UPDATE produtos
SET categoria_id = (SELECT id FROM categorias WHERE nome = 'Geral')
WHERE categoria_id IS NULL;
CREATE INDEX IF NOT EXISTS produtos_categoria_id_idx ON produtos(categoria_id);
