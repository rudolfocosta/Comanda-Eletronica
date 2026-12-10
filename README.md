# Comanda Eletrônica (v2)

Sistema local de comanda eletrônica para restaurantes: garçom lança pedidos, cozinha produz, entregador entrega e o caixa fecha — tudo na rede local, sem depender de internet.

## Arquitetura

Veja [`ARCHITECTURE.md`](ARCHITECTURE.md).

| Plataforma | Pacote | Como roda |
|---|---|---|
| **Desktop (caixa/admin)** | Electron (`.exe` NSIS) | embute a API Node + SQLite e abre a web app |
| **Garçom / entregador** | Capacitor (APK) | aponta para o PC do caixa na LAN (`http://IP:8787`) |
| Banco | SQLite + Drizzle | arquivo único em `userData` no desktop |

## Como rodar (desenvolvimento)

Pré-requisitos: Node >= 22 e pnpm.

```powershell
pnpm install
Copy-Item packages\api\.env.example packages\api\.env   # ajuste JWT_SECRET, DB_PATH etc.
pnpm db:migrate
pnpm dev:api                          # API em http://127.0.0.1:8787
pnpm --filter @comanda/web dev        # front Vite (proxy /api → :8787)
```

### Criar o primeiro administrador

```powershell
$env:ADMIN_LOGIN="admin"; $env:ADMIN_PASSWORD="senha-forte-com-14+-caracteres"; $env:ADMIN_NAME="Administrador"
pnpm db:seed
```

## Build de produção

### Desktop (`.exe`)

Pré-requisito: builds da API e do front prontos.

```powershell
pnpm --filter @comanda/api build
pnpm --filter @comanda/web build
node scripts/prepare-desktop.mjs      # monta runtime + binário SQLite p/ Electron
pnpm --filter comanda-desktop build:installer
```

O instalador sai em `packages/desktop/dist/Comanda-Setup-0.1.0.exe`.

O `.exe` sobe a API em `127.0.0.1:8787` (somente local) e serve a web app na mesma origem. Dados (SQLite) ficam em `%APPDATA%/Comanda/`.

> Sem certificado de assinatura, o Windows exibe o aviso SmartScreen ("Mais informações → Executar assim mesmo").

### Android (APK, sideload)

Pré-requisitos: **JDK 17+** e **Android SDK** (Android Studio ou Command Line Tools). Este PC não os possui — instale antes de gerar o APK.

```powershell
pnpm --filter @comanda/web build
pnpm --filter @comanda/web exec cap sync android
# abrir packages/web/android no Android Studio e Build → Build APK(s)
```

O projeto já está em `packages/web/android` (appId `com.comanda.eletronica`). Para APK release assinado:

1. Gere a keystore: `keytool -genkeypair -v -storetype PKCS12 -keystore comanda-release.keystore -alias comanda -keyalg RSA -keysize 2048 -validity 10000`
2. Copie `packages/web/android/keystore.properties.example` para `android/keystore.properties` e preencha as senhas (nunca versione a keystore nem o `keystore.properties`).
3. Build → Generate Signed App Bundle / APK → release.

No primeiro acesso no celular, informe o endereço do PC do caixa (tela de login → "Alterar endereço do servidor", ex.: `http://192.168.0.10:8787`) e entre com o usuário do garçom.

> **A-05 — cleartext restrito na LAN:** por padrão o APK não permite HTTP puro (`network_security_config.xml` com `cleartextTrafficPermitted="false"` e `allowMixedContent=false`). Para a operação local, copie `android/app/src/main/res/xml/network_security_config.local.example.xml` para `network_security_config.xml`, ajuste o **IP fixo do PC do caixa** no `<domain-config>` e gere o APK. Use rede Wi-Fi exclusiva/segregada do restaurante (senha forte, sem acesso de convidados) e IP fixo/reservado (DHCP) para o caixa. TLS local com certificado/pinning é o próximo endurecimento se a LAN não for confiável.

## Testes

```powershell
pnpm test:api
```

Os testes usam um banco temporário e cobrem: autenticação, RBAC, cálculo de preço no servidor (o preço enviado pelo cliente é ignorado), isolamento entre garçons e a máquina de estados do pedido.

## Estrutura

```
packages/api/src/          backend (Fastify + Drizzle)
  auth/                    login/JWT, usuários e perfis (RBAC)
  products/                catálogo de produtos
  customers/               clientes
  orders/                  pedidos, itens, fila da cozinha e entregas
  cashier/                 resumo e listagem do caixa
  db/                      schema Drizzle + conexão SQLite
packages/api/drizzle/      migrations SQL
packages/api/test/         testes de integração

packages/web/src/          frontend (React/Vite)
  pages/                   Login, Home, Nova comanda, Produtos, Clientes,
                           Comandas, Cozinha, Entregas, Caixa, Usuários
  components/              Shell, Dialog, StatusStamp, …
  lib/                     api (JWT + refresh), auth, format, useResource

packages/desktop/          Electron (main.cjs + preload.cjs)
  runtime/                 (gerado por scripts/prepare-desktop.mjs)

scripts/prepare-desktop.mjs  monta runtime + baixa prebuild do SQLite p/ Electron
```

## Legado

Os arquivos PHP originais deste repositório (fork de `pauloeugenio/Comanda-em-PHP`) permanecem na raiz como referência histórica. O novo sistema (`packages/`) não depende deles.

## Segurança

- Preço e total são recalculados no servidor a partir do catálogo — o cliente nunca define valores.
- Senhas com Argon2id (`@node-rs/argon2`, binários pré-compilados); tokens de acesso curtos + refresh token com rotação e revogação.
- Acesso por perfil (admin, garçom, cozinha, entregador) validado no backend; garçom só enxerga e altera os próprios pedidos.
- `.env`, keystore e `keystore.properties` nunca são versionados — use os `.example` como modelo.
- O desktop ouve apenas `127.0.0.1` por padrão. Para os celulares acessarem a API, inicie o servidor com `HOST=0.0.0.0` na LAN do restaurante.
