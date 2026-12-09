# Arquitetura — Comanda Eletrônica (v2)

> Documento vivo. Desenhado por `saas-architect` (Template R1/R2/R3/R4 + ADRs).
> Implementação: `saas-fullstack-engineer`. Revisão de segurança: `saas-security-auditor` antes do lançamento.

## 1. Resumo

Reconstrução do sistema legado PHP (`pauloeugenio/Comanda-em-PHP`) como **monólito modular local**: um **servidor no PC do caixa** (Windows) expõe a API na rede local do restaurante; o **.exe desktop** (caixa/cozinha) e o **APK Android** (garçom/entregador) consomem a **mesma API** e a **mesma web app**. Sem nuvem no MVP — funciona sem internet, como PDV de loja única deve funcionar.

## 2. Requisitos

- **Funcionais:** login por perfil; CRUD de produtos/clientes; novo pedido (mesa/local, balcão ou delivery) com itens e observações; fila de cozinha (KDS) com mudança de status; painel de entregas; fechamento/caixa básico (total, forma de pagamento, troco).
- **Não funcionais:** funciona **sem internet** (LAN apenas); pedido do garçom não se perde se o Wi-Fi oscilar (fila local no Android — pós-MVP); resposta < 200 ms na LAN; instaladores simples (`.exe` + APK); dados em SQLite com backup de arquivo único.

## 3. Premissas

- **[premissa] Loja única, operação local.** Não multi-tenant no MVP (ver ADR-005).
- **[premissa] 1 PC Windows como servidor** na LAN; demais dispositivos são clientes.
- **[premissa] Até ~20 dispositivos simultâneos** (garçons + cozinha + caixa). Se virar SaaS multi-loja, reabrir ADR-001/005.

## 4. Arquitetura geral

```text
                    LAN do restaurante (Wi-Fi/roteador local)
 ┌──────────────────────┐   ┌──────────────────────┐   ┌──────────────────────┐
 │  .exe  (Electron)    │   │  APK Android         │   │  Tablet/TV cozinha   │
 │  Caixa + Admin       │   │  Garçom + Entregador │   │  (navegador/KDS)     │
 │  + servidor embutido │   │  (Capacitor)         │   │                      │
 └──────────┬───────────┘   └──────────┬───────────┘   └──────────┬───────────┘
            │  HTTP/JSON (JWT)          │  HTTP/JSON (JWT)          │
            └──────────────┬────────────┴────────────────────────────┘
                           ▼
              ┌─────────────────────────────┐
              │  API  (Node/TS, Fastify)    │  roda no PC do caixa
              │  domínios: auth, pedidos,   │
              │  produtos, clientes, caixa  │
              └──────────────┬──────────────┘
                           ▼
              ┌─────────────────────────────┐
              │  SQLite (better-sqlite3)    │  arquivo único p/ backup
              └─────────────────────────────┘
```

**Fluxos principais:**
- **Novo pedido:** Garçom (APK) → `POST /pedidos` (JWT) → valida perfil → recalcula preço no servidor a partir de `produto_id`s → grava `pedidos` + `pedido_itens` em **transação** → status `aberto` → **log de auditoria**.
- **Cozinha:** GET fila `status=aberto|em_preparo` (polling 3 s no MVP) → PATCH status → `em_preparo`/`pronto`. Garçom e entregas veem na próxima consulta.
- **Fechamento:** pedido `entregue` → `finalizado` com forma de pagamento; total recalculado no servidor (nunca confiado do cliente).

## 5. Stack (com justificativa)

| Camada | Escolha | Justificativa |
|---|---|---|
| Front único | **React + Vite + TS + Tailwind** | Uma base p/ desktop e Android; tipado; comunidade |
| Desktop `.exe` | **Electron** | Madura; embute o servidor Node local (API + SQLite) no mesmo instalador |
| Android APK | **Capacitor** | Empacota a mesma web app, acesso a câmera/storage nativos quando precisar |
| Backend | **Node/TS + Fastify** | Roda embutido no Electron e exposto na LAN; JSON rápido; ecossistema |
| Banco | **SQLite + Drizzle ORM** | Arquivo único (backup = copiar arquivo), zero servidor de banco, migrations tipadas |
| Auth | **JWT** (access curto + refresh) + bcrypt/argon2 | Stateless p/ HTTP de LAN; senhas só hash |
| Testes | Vitest (unit/integração) + Playwright (fluxo garçom→cozinha) | Matriz da skill de engenharia |

> Alternativa descartada nesta fase: manter PHP/Laravel — viável, mas empacotar servidor PHP no `.exe` é pior que Node embutido. Se preferir PHP, ADR-001 é reversível antes da implementação.

## 6. Módulos por domínio

```text
server/src/
  auth/         login, tokens, RBAC, usuários
  produtos/     catálogo (CRUD, soft delete, busca)
  clientes/     agenda (CRUD, soft delete, busca por nome/telefone)
  pedidos/      comandas: itens, status, log de transições (núcleo)
  cozinha/      fila KDS (consulta + transição de status)  — usa pedidos
  entregas/     pedidos prontos p/ entrega (usa pedidos)
  caixa/        fechamento, formas de pagamento, relatório do dia
web/src/        pages por perfil (garçom, cozinha, entregas, admin)
```

Regra: regra de negócio **nunca** em componente de UI; UI → API → domínio → repositório → DB.

## 7. Banco (R2 resumido) — SQLite/InnoDB-equivalente, `utf8mb4`

Dinheiro em **centavos (INTEGER)** — elimina erro de float (`total varchar`/`preco float` do legado não voltam).

| Tabela | Campos-chave | Invariantes / índices |
|---|---|---|
| `usuarios` | `id` PK, `nome`, `login` UNIQUE, `senha_hash`, `perfil` ENUM(admin,garcom,cozinha,entregador), `ativo` | `login` único; soft delete via `ativo=0` |
| `clientes` | `id`, `nome`, `telefone`, `endereco`, `complemento`, `excluido_em` NULL | soft delete; índice em `nome`, `telefone` |
| `produtos` | `id`, `nome`, `descricao`, `categoria`, `preco_centavos` INT ≥ 0, `ativo`, `excluido_em` NULL | soft delete; índice em `categoria`, `nome` |
| `pedidos` | `id`, `cliente_id` FK→clientes, `garcom_id` FK→usuarios, `mesa` NULL, `tipo` ENUM(local,balcao,delivery), `status` ENUM(aberto,em_preparo,pronto,entregue,finalizado,cancelado), `forma_pagamento` NULL, `subtotal_centavos`, `desconto_centavos` ≥ 0, `taxa_entrega_centavos` ≥ 0, `total_centavos`, `troco_centavos` ≥ 0, `observacao`, timestamps | `total = subtotal − desconto + taxa` (validado no domínio); índices `(status, criado_em)`, `cliente_id`, `garcom_id` |
| `pedido_itens` | `id`, `pedido_id` FK CASCADE, `produto_id` FK, `quantidade` > 0, `preco_unitario_centavos` (congelado no ato), `observacao` | preço copiado do produto **no servidor** |
| `pedido_status_log` | `id`, `pedido_id` FK, `de_status`, `para_status`, `usuario_id` FK, `criado_em` | auditoria completa (quem/quando) |

Transições válidas (domínio): `aberto → em_preparo → pronto → entregue → finalizado`; `cancelado` a partir de `aberto|em_preparo` (só admin/garçom dono).

## 8. APIs principais (R3)

Base `/api/v1`. Erro uniforme: `{ "error": { "code": "...", "message": "..." } }` + HTTP correto. Nunca stack trace ao cliente.

| Método | Endpoint | Auth | Permissão | Regras |
|---|---|---|---|---|
| POST | `/auth/login` | — | — | rate limit 5/min/IP; bcrypt; retorna access+refresh |
| POST | `/auth/refresh` | refresh | — | rotação de token |
| GET/POST | `/usuarios` | JWT | admin | criar/listar; soft delete |
| GET/POST/PATCH/DELETE | `/produtos` | JWT | escrita: admin | soft delete; `preco_centavos ≥ 0` |
| GET/POST/PATCH/DELETE | `/clientes` | JWT | escrita: admin/garcom | soft delete; bloqueia exclusão com pedidos |
| POST | `/pedidos` | JWT | garcom/admin | **recalcula preço no servidor**; transação itens+pedido |
| GET | `/pedidos?status=&mesa=&garcom_id=` | JWT | todos (filtrado por papel) | paginado (limit/offset, máx. 100) |
| PATCH | `/pedidos/:id/status` | JWT | garcom(dono)/cozinha/entregador/admin por transição | valida transição; grava log |
| GET | `/cozinha/fila` | JWT | cozinha/admin | `aberto|em_preparo`, ordem FIFO |
| GET | `/entregas` | JWT | entregador/admin | `pronto` + tipo delivery/local |
| GET | `/caixa/resumo?data=` | JWT | admin | totais por forma de pagamento |

Anti-IDOR (regra fixa): toda operação valida `autenticado && perfil && recurso pertence ao contexto` — garçom só altera pedido dele; cozinha só transiciona status dela.

## 9. Autenticação

- Senha com **argon2id/bcrypt**, nunca texto puro/log.
- JWT access ~15 min + refresh token com rotação, revogação no servidor (tabela de sessões) p/ logout real.
- No Android, tokens em storage seguro (Keystore via plugin Capacitor).

## 10. Autorização (RBAC)

`admin` (tudo) · `garcom` (cria/edita pedidos próprios, clientes) · `cozinha` (fila + status `em_preparo/pronto`) · `entregador` (vê `pronto`, marca `entregue`). Matriz validada **no backend** a cada endpoint.

## 11. Multi-tenancy

**Não no MVP** (premissa loja única). Evolução: adicionar `estabelecimentos` + `estabelecimento_id` em todas as tabelas via migration — reversível, sem reescrever domínio (ADR-005).

## 12. Integrações

Nenhuma externa no MVP. "E se cair?" não se aplica — tudo local. Futuras (impressora térmica, Pix, iFood) entram como módulos com timeout/retry/idempotência.

## 13. Segurança (R4 — resumo)

| Ameaça | Controle | Status |
|---|---|---|
| SQL Injection | ORM parametrizado (Drizzle) em 100% das queries | a implementar |
| Preço/total fraudado no cliente | cálculo **só no servidor** | a implementar |
| Acesso anônimo / IDOR | JWT + RBAC + posse do recurso no backend | a implementar |
| Brute force no login | rate limit + lockout progressivo | a implementar |
| XSS | React (escape padrão) + CSP `default-src 'self'` | a implementar |
| Vazamento de segredo | `.env` fora do git + `.env.example`; segredo JWT gerado na instalação | a implementar |
| Perda de dados | backup do arquivo SQLite (agendado/manual) | a implementar |

## 14. Infra / Deploy

- **Dev:** `pnpm dev` (server + web Vite).
- **Desktop:** build Electron → instalador `.exe` (electron-builder) — sobe server embutido na porta LAN configurável (ex.: 8787) e abre a web app.
- **Android:** `cap sync` + build Gradle → APK/AAB lateral (sideload no MVP).
- **Backup:** cópia do `.db` + exportação JSON — botão no painel admin.

## 15. Observabilidade

Logs estruturados (JSON, sem dado sensível: sem senha/token), `correlation-id` por requisição, tela de status local (versão, último backup). Sem APM externo no MVP (LAN).

## 16. Escalabilidade

| Agora | Depois (se houver demanda) | Não necessário |
|---|---|---|
| Polling 3 s na cozinha; SQLite WAL | WebSocket p/ KDS; fila offline no Android; Postgres | Redis/K8s/microserviços (portão de simplicidade §3 da skill) |

## 17. Custo estimado

R$ 0 de infra no MVP (roda no PC do restaurante). Domínio/certificado só se virar SaaS.

## 18. Riscos

| Risco | Mitigação |
|---|---|
| PC do caixa desliga → restaurante para | Atalho de backup do `.db`; modo degradado: garçom continua com fila local (pós-MVP) |
| Wi-Fi fraco | Fila offline no APK (fase 2); server com retry simples |
| Gramado de volume vira multi-loja | ADR-005 (tenant) preparado no schema evolutivo |

## 19. ADRs

- **ADR-001 — Node/TS em vez de PHP p/ o backend local.** Alternativas: Laravel+PHP (familiaridade, mas empacotar PHP no `.exe` é pior); manter páginas PHP (inviável p/ APK/realtime). Consequência: ecossistema único JS no front+back+empacotamento.
- **ADR-002 — SQLite embutido.** Alternativa: Postgres local (exige instalar/serviço). Consequência: backup trivial; teto de escala aceitável p/ loja única.
- **ADR-003 — Electron + Capacitor sobre a mesma web app.** Alternativa: nativo Kotlin/.NET MAUI (2 bases de código). Consequência: 1 front, 2 instaladores.
- **ADR-004 — Polling no MVP, WebSocket depois.** Simplicidade até medir necessidade real de tempo real.
- **ADR-005 — Sem multi-tenancy no MVP** (premissa loja única; reversível).

## 20. Plano de implementação em etapas

1. **Banco:** schema + migrations (Drizzle/SQLite).
2. **Backend:** auth/RBAC → produtos/clientes → pedidos (+ itens, preço server-side) → cozinha/entregas/caixa.
3. **Frontend:** login → Admin (produtos/clientes) → Garçom (novo pedido/mesa) → Cozinha KDS → Entregas → Caixa.
4. **Empacotamento:** Electron `.exe` → Capacitor APK → teste LAN com celular real.
5. **Testes:** Vitest (regras/transições/RBAC/IDOR) + Playwright (fluxo ponta a ponta) → revisão de segurança → `saas-devops-sre` (release/backup).
