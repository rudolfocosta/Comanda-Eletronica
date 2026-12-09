# Comanda Eletrônica (v2)

Sistema local de comanda eletrônica para restaurantes: garçom lança pedidos, cozinha produz, entregador entrega e o caixa fecha — tudo na rede local, sem depender de internet.

## Arquitetura

Veja [`ARCHITECTURE.md`](ARCHITECTURE.md). Resumo:

| Parte | Tecnologia |
|---|---|
| Backend | Node/TypeScript + Fastify, servindo a API a partir do PC do caixa |
| Banco | SQLite + Drizzle ORM (arquivo único, backup simples) |
| Desktop (futuro) | Electron (`.exe`) embutindo o servidor |
| Android (futuro) | Capacitor (APK) sobre a web app |

## Como rodar (desenvolvimento)

Pré-requisitos: Node >= 22 e pnpm.

```powershell
pnpm install
Copy-Item packages\api\.env.example packages\api\.env   # ajuste JWT_SECRET, DB_PATH etc.
pnpm db:migrate
pnpm dev:api
```

A API sobe na porta 8787 por padrão. Health check: `GET http://127.0.0.1:8787/health`.

### Criar o primeiro administrador

```powershell
$env:ADMIN_LOGIN="admin"; $env:ADMIN_PASSWORD="senha-forte-com-14+-caracteres"; $env:ADMIN_NAME="Administrador"
pnpm db:seed
```

## Testes

```powershell
pnpm test:api
```

Os testes usam um banco temporário e cobrem: autenticação, RBAC, cálculo de preço no servidor (o preço enviado pelo cliente é ignorado), isolamento entre garçons e a máquina de estados do pedido.

## Estrutura

```
packages/api/src/
  auth/       login/JWT, usuários e perfis (RBAC)
  products/   catálogo de produtos
  customers/  clientes
  orders/     pedidos, itens, fila da cozinha e entregas
  db/         schema Drizzle + conexão SQLite
packages/api/drizzle/   migrations SQL
packages/api/test/      testes de integração
```

## Legado

Os arquivos PHP originais deste repositório (fork de `pauloeugenio/Comanda-em-PHP`) permanecem na raiz como referência histórica. O novo backend está em `packages/api/` e não depende deles.

## Segurança

- Preço e total são recalculados no servidor a partir do catálogo — o cliente nunca define valores.
- Senhas com Argon2id; tokens de acesso curtos + refresh token com rotação e revogação.
- Acesso por perfil (admin, garçom, cozinha, entregador) validado no backend; garçom só enxerga e altera os próprios pedidos.
- `.env` nunca é versionado — use `.env.example` como modelo.
