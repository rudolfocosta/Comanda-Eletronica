PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  login TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  perfil TEXT NOT NULL CHECK (perfil IN ('admin', 'garcom', 'cozinha', 'entregador')),
  ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS clientes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  telefone TEXT NOT NULL,
  endereco TEXT NOT NULL DEFAULT '',
  complemento TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  excluido_em TEXT
);
CREATE INDEX IF NOT EXISTS clientes_nome_idx ON clientes(nome);
CREATE INDEX IF NOT EXISTS clientes_telefone_idx ON clientes(telefone);

CREATE TABLE IF NOT EXISTS produtos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  categoria TEXT NOT NULL DEFAULT 'Geral',
  preco_centavos INTEGER NOT NULL CHECK (preco_centavos >= 0),
  ativo INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  excluido_em TEXT
);
CREATE INDEX IF NOT EXISTS produtos_categoria_idx ON produtos(categoria);
CREATE INDEX IF NOT EXISTS produtos_nome_idx ON produtos(nome);

CREATE TABLE IF NOT EXISTS pedidos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cliente_id INTEGER REFERENCES clientes(id) ON DELETE RESTRICT,
  garcom_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  mesa INTEGER,
  tipo TEXT NOT NULL CHECK (tipo IN ('local', 'balcao', 'delivery')),
  status TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'em_preparo', 'pronto', 'entregue', 'finalizado', 'cancelado')),
  forma_pagamento TEXT CHECK (forma_pagamento IS NULL OR forma_pagamento IN ('dinheiro', 'cartao', 'pix')),
  subtotal_centavos INTEGER NOT NULL CHECK (subtotal_centavos >= 0),
  desconto_centavos INTEGER NOT NULL DEFAULT 0 CHECK (desconto_centavos >= 0),
  taxa_entrega_centavos INTEGER NOT NULL DEFAULT 0 CHECK (taxa_entrega_centavos >= 0),
  total_centavos INTEGER NOT NULL CHECK (total_centavos >= 0),
  troco_centavos INTEGER NOT NULL DEFAULT 0 CHECK (troco_centavos >= 0),
  observacao TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (total_centavos = subtotal_centavos - desconto_centavos + taxa_entrega_centavos)
);
CREATE INDEX IF NOT EXISTS pedidos_status_criado_idx ON pedidos(status, criado_em);
CREATE INDEX IF NOT EXISTS pedidos_cliente_idx ON pedidos(cliente_id);
CREATE INDEX IF NOT EXISTS pedidos_garcom_idx ON pedidos(garcom_id);

CREATE TABLE IF NOT EXISTS pedido_itens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  produto_id INTEGER NOT NULL REFERENCES produtos(id) ON DELETE RESTRICT,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  preco_unitario_centavos INTEGER NOT NULL CHECK (preco_unitario_centavos >= 0),
  observacao TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS pedido_itens_pedido_idx ON pedido_itens(pedido_id);

CREATE TABLE IF NOT EXISTS pedido_status_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  de_status TEXT,
  para_status TEXT NOT NULL,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS pedido_status_log_pedido_idx ON pedido_status_log(pedido_id, criado_em);

CREATE TABLE IF NOT EXISTS sessoes (
  id TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expira_em TEXT NOT NULL,
  revogado_em TEXT,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS sessoes_usuario_idx ON sessoes(usuario_id);
