# Auditoria do projeto — Comanda Eletrônica

Data: 2026-12-10  
Commit auditado: `4b3824f` + correções de dependências validadas no working tree (ver §Validações executadas).  
Métodos: leitura de código das rotas/API, desktop Electron, frontend e Android; execução dos testes da API; `pnpm audit` por pacotes. Sem pentest destrutivo, sem acesso a celulares reais e sem revisão jurídica/LGPD.

## Sumário executivo

O núcleo funcional está bem separado (API autenticada com RBAC, preço recalculado no servidor e banco local SQLite). Os riscos imediatos não estão em regra de negócio, mas em **superfície de exposição**: dependências vulneráveis em produção (`fast-jwt` 5.0.6 e `drizzle-orm` 0.44.7 no commit auditado; **atualizadas e revalidadas neste working tree** — ver A-01/A-02), token de acesso curto renovado silenciosamente com refresh token de 30 dias em `localStorage`, HTTP puro na LAN para o APK e logs de API/renderer sem rotação. O segredo JWT efêmero (A-03) foi corrigido neste working tree. Não foram encontradas vulnerabilidades de SQL injection por concatenação nem vazamento de senha nas respostas revisadas.

## Estado por categoria

| Categoria | Estado | Evidência/lacuna |
|---|---|---|
| Autenticação | **Risco** | Argon2id, JWT curto e refresh com rotação existem; mas há renovação automática silenciosa e refresh em `localStorage` por 30 dias. Não há MFA, reset de senha nem lockout por conta. |
| Autorização / IDOR | **OK com ressalvas** | RBAC no backend e posse do garçom são verificados. Cozinha e entregador têm filtros de status, mas não há tenant — premissa de loja única registrada na arquitetura. |
| API | **Risco** | Validação Zod, rate limit global/login e erro uniforme. CSP desativada; refresh não tem rate limit dedicado; `/setup` é público por desenho (apenas enquanto não há usuários). |
| Banco/dados | **OK com ressalvas** | SQLite com FK, transações no pedido e dinheiro em centavos. Sem backup automático, criptografia em repouso nem retenção de logs definida. |
| Frontend/desktop/Android | **Risco** | Electron com `contextIsolation`/`nodeIntegration:false`/`sandbox:true` é ponto positivo. Tokens em `localStorage`, fontes externas por Google Fonts e cleartext amplo no Android aumentam exposição. |
| Dependências | **Crítico em produção** | `pnpm audit` da API encontrou 5 critical, 4 high e 8 moderate. Os críticos de produção estão em `fast-jwt` (via `@fastify/jwt`) e um advisory de SQL injection no Drizzle ORM antigo. |
| Privacidade/LGPD | **Não validado juridicamente** | Há dados pessoais de clientes (nome, telefone, endereço) e logs locais. Não há política de retenção/exclusão nem trilha de consentimento — fora do escopo técnico desta auditoria. |
| Infra/operação | **Pendente** | Sem CI de segurança, sem monitoramento/alertas e sem restore de backup testado. Logs locais crescem sem rotação. |

## Achados (Template A1)

| ID | Sev. | Local | Vulnerabilidade | Impacto | Correção | Teste de validação |
|---|---|---|---|---|---|---|
| A-01 | **CRÍTICO** ✅ corrigido no working tree | `packages/api` → `@fastify/jwt` → `fast-jwt@5.0.6` (GHSA-mvf2-f6gm-w987, GHSA-rp9m-7r4c-75qg) | Versão vulnerável a algorithm confusion e cache confusion de JWT | Um token forjado/confuso pode ser aceito como outro usuário/perfil via `jwtVerify`, quebrando todo o RBAC | **Aplicado:** `@fastify/jwt` `^9.1.0 → ^10.2.9` (traz `fast-jwt@6.3.7`); reauditoria sem critical/high | Teste de regressão: token com `alg:none`/chave errada → 401; token válido → 200; suíte completa verde |
| A-02 | **ALTO** ✅ corrigido no working tree | `packages/api` → `drizzle-orm@0.44.7` (GHSA-gpj5-g38j-94v9) | SQL injection via identificadores mal escapados | Se alguma query montar identificador SQL a partir de entrada, pode vazar/alterar dados do SQLite | **Aplicado:** `drizzle-orm` `^0.44.2 → ^0.45.4`; advisory sumiu da reauditoria | `pnpm audit` sem esse advisory; testes de API passando |
| A-03 | **ALTO** ✅ corrigido no working tree | `packages/api/src/server.ts:15-17`, `packages/desktop/main.cjs:66`, `packages/api/src/auth/auth.ts:81-85` | `JWT_SECRET` efêmero gerado a cada inicialização quando ausente; além, a rotação de refresh chamava `db.transaction` (não função) → 500 em todo refresh | Cada restart invalida todas as sessões; em multi-instância/cluster, segredos diferentes quebram autenticação e podem mascarar incidente | **Aplicado:** segredo persistido em arquivo (API: `packages/api/src/auth/jwt-secret.ts` com `JWT_SECRET_FILE`/`<DB dir>/.jwt-secret`, modo 0600; desktop: `%APPDATA%\comanda-desktop\.jwt-secret`); código de transação corrigido para `sqlite.transaction` e `rotate()`; segredo curto explícito lança erro | Teste de regressão: segredo persistido entre restarts; refresh rotaciona e revoga token anterior; suíte de API verde (8 testes) |
| A-04 | **ALTO** ✅ mitigado no working tree (backend) | `packages/web/src/lib/api.ts:39-61,65-80`, `packages/api/src/auth/auth.ts:12,67-88` | Refresh token (30 dias) em `localStorage`, renovado automaticamente em qualquer 401 | XSS ou acesso físico ao aparelho rouba sessão longa reutilizável; refresh silencioso sem rate limit dedicado facilita abuso | **Aplicado no backend:** TTL deslizante de 7 dias + teto absoluto de sessão de 30 dias (`SESSION_ABSOLUTE_DAYS`), rate limit dedicado em `/auth/refresh` e `/auth/logout` (10/min), logout revoga exatamente a sessão e não renova antes (front marca `/auth/logout` como público). **Pendente:** storage seguro no Android (Keystore) e reduzir exposição do token no desktop | Refresh reutilizado retorna 401; refresh após logout retorna 401; sessão expirada (sliding/absoluta) retorna 401; suíte de API verde (12 testes) |
| A-05 | **ALTO** | `packages/api/src/server.ts:21`, `packages/web/android/.../network_security_config.xml:4` | API em HTTP puro na LAN + cleartext amplo no Android | Credenciais, tokens e dados de clientes trafegam sem TLS; qualquer dispositivo na LAN pode farejar/interceptar | Restringir cleartext ao IP do PC do caixa (domain-config), ou TLS local/self-signed com pinning; segregar Wi-Fi do restaurante | Captura na LAN não deve mostrar `Authorization`; APK só conecta ao domínio/IP permitido |
| A-06 | **MÉDIO** | `packages/api/src/app.ts:24` | Helmet sem CSP (`contentSecurityPolicy:false`) | XSS ganha mais liberdade; fontes/estilos externos ampliam superfície | CSP restritiva compatível (`default-src 'self'`, fonts só `fonts.gstatic.com`/`fonts.googleapis.com` se mantidas) | Headers com CSP presente; UI carrega sem erros no console |
| A-07 | **MÉDIO** | `packages/web/index.html:10-12` | Fontes carregadas do Google Fonts em runtime | Vazamento de IP/UA ao terceiro, quebra offline e falha silenciosa sem internet | Self-host das fontes (woff2 local) ou fallback system-ui suficiente | Sem rede externa, UI abre e fontes locais são usadas |
| A-08 | **MÉDIO** | `packages/desktop/main.cjs:50-55,108-117`, `packages/api/src/app.ts:22` | Logs `api.log` e `renderer.log` em append contínuo, sem rotação/limite | Disco cresce indefinidamente; logs podem reter URLs/headers sensíveis por tempo indeterminado | Rotação por tamanho/dia (ex.: 7 dias/10 MB), redigir tokens/cookies e nunca logar senha | Após gerar volume, arquivos antigos são rotacionados; grep por `Bearer`/senha retorna vazio |
| A-09 | **BAIXO** | `packages/api/src/app.ts:41`, `packages/api/src/auth/setup.ts:21-34` | Gate de `/setup` por prefixo de URL e janela pública inicial | Risco de contorno por encoding/case e corrida na primeira instalação se a LAN tiver terceiros | Comparar rota exata/método; manter `/setup` fechado após primeiro usuário (já retorna 409) e documentar instalar em LAN confiável | `POST /setup` após usuário criado → 409; variações de URL não burlam o gate |
| A-10 | **BAIXO** | `packages/api/src/server.ts:7-12`, `packages/api/src/db/index.ts` (loader `.env`) | Parser `.env` artesanal sem aspas multilinha/escape | Segredos com caracteres especiais podem ser truncados silenciosamente | Usar dotenv consolidado ou documentar formato simples e validar segredo mínimo na subida | `.env` com segredo entre aspas carrega integralmente; segredo curto falha com erro claro |

## Plano de correção (ordem da skill)

1. **Perda de dados / segredos:** ~~A-03 (persistir `JWT_SECRET`)~~ ✅ e backup/restore do SQLite.
2. **Acesso indevido:** A-01/A-02 (atualizar dependências), A-04 (refresh rate limit + TTL/storage), A-09 (gate exato do setup).
3. **Exposição em trânsito:** A-05 (restringir cleartext por IP/domínio ou TLS local).
4. **Hardening:** A-06 (CSP), A-07 (fontes locais), A-08 (rotação de logs), A-10 (dotenv consolidado).

## Validações executadas nesta auditoria

- `pnpm --filter '@comanda/api' test` → **12 testes passaram** (3 arquivos), após correção de A-03, CRUD de comanda/categorias/produtos e endurecimento A-04 de refresh/logout.
- `pnpm --filter '@comanda/api' exec tsc --noEmit` → OK; `pnpm --filter '@comanda/web' typecheck` e `build` → OK.
- `pnpm --filter '@comanda/api' audit --json` antes das atualizações → 5 critical, 4 high, 8 moderate. Depois de atualizar `@fastify/jwt` (`fast-jwt@6.3.7`), `drizzle-orm@0.45.4` e Vitest, o audit reportou 0 critical, 0 high, 1 moderate (dev/test). 
- Instalador verificado na revisão anterior: `packages/desktop/dist/Comanda-Setup-0.1.0.exe`, com `dist/server.js` presente, `WEB_DIR` servindo o front e `better-sqlite3` ABI Electron conferidos.
- Correção de A-03 validada no app instalado: após reiniciar o Comanda, `/health` OK, `/api/v1/setup/status` OK e o refresh longo rotacionou emitindo um token novo (`rotated=True`).
- Ambiente de teste isolado criado em `scripts/test-env.mjs`: sobe a API em `http://127.0.0.1:8878` com banco e `.jwt-secret` separados da instalação real.
- Identidade visual Comandim aplicada no front-end (tokens roxo `#3b052d` / vinho profundo `#28021f`, laranja `#fb3c00`, símbolo e logotipo em `packages/web/public`), builds de API/web e testes verdes; o `.exe` será gerado somente na versão final, conforme solicitado.
- A-04 mitigado: migration `0002_sessoes_expiracao_absoluta.sql` adiciona teto absoluto às sessões; login cria expiração deslizante de 7 dias e teto de 30 dias; refresh respeita o teto e tem rate limit de 10/min; logout revoga só a sessão atual e o front não renova antes do logout. Storage seguro no Android continua pendente.
