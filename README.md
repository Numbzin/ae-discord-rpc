# Discord Rich Presence para After Effects

Mostra no seu perfil do Discord o que você está editando no After Effects: nome do projeto, composição, número de camadas, progresso do render e há quanto tempo está editando.

Fork reescrito do [adobe-discord-rpc](https://github.com/teeteeteeteetee/adobe-discord-rpc) do Tee. Também carrega no Photoshop, Premiere, Illustrator e nos outros apps da Adobe que o original suportava, mas foi feito e testado no After Effects 2021.

## O que tem de diferente

- **Painel novo** com prévia ao vivo do card do Discord, ajustes que salvam sozinhos e uma aba de log. Segue o brilho da interface do AE.
- **Textos editáveis** com variáveis: `{projeto}`, `{comp}`, `{camadas}`, `{status}`, `{app}` (em inglês: `{project}`, `{layers}`). Durante o render, `{status}` mostra "Renderizando (1 de 3)".
- **Sua própria imagem** no ícone grande. Escolha um PNG, JPG, GIF ou WEBP do PC: ela é enviada pro [litterbox](https://litterbox.catbox.moe) e o link é renovado sozinho antes de expirar (72h).
- **Até 2 botões** com link (portfólio, Instagram...). O Discord só mostra os botões pros outros, não pra você.
- **Seu próprio nome de jogo**: cole o Application ID de um app criado em [discord.com/developers](https://discord.com/developers/applications) pra trocar o "Jogando After Effects".
- **Sem dependências**: cliente de RPC do Discord em JavaScript puro (pipe IPC local), sem `node_modules`.

## Instalar

**Jeito fácil (Windows e Mac):**

1. Baixe o `.zxp` da [última versão](https://github.com/Numbzin/ae-discord-rpc/releases/latest).
2. Instale o [ZXP Installer](https://aescripts.com/learn/zxp-installer/) (grátis) e arraste o `.zxp` pra dentro dele.
3. Reabra o After Effects e abra **Janela > Extensões > Discord Rich Presence**.

**Sem o ZXP Installer (Windows):** baixe o repositório (Code > Download ZIP), extraia, clique com o botão direito em `install.ps1` e escolha **Executar com o PowerShell**. O script copia a extensão para `%APPDATA%\Adobe\CEP\extensions` e liga o `PlayerDebugMode` do CEP.

Se você já tinha o original instalado, desinstale antes pra não carregar duas vezes.

**Não aparece no seu perfil?** O Discord do PC precisa estar aberto, e em **Configurações > Privacidade de atividade** a opção "Compartilhar atividades detectadas" precisa estar ligada. Se o painel ficar em branco depois de instalar pelo ZXP Installer (problema conhecido da Adobe em alguns apps 2025), use o `install.ps1`.

O painel e os textos no Discord ficam em português quando o AE está em português, e em inglês nos outros idiomas.

## Arquivos

| Arquivo | Função |
| --- | --- |
| `rpc.html` / `rpc.js` | Motor invisível: lê o AE a cada 2s e manda a atividade pro Discord |
| `index.html` / `panel.*` | Painel de ajustes |
| `shared.js` | Config, log, cliente IPC do Discord e upload da imagem |
| `host/*.jsx` | Lê as informações de cada app da Adobe (ExtendScript) |
| `build-zxp.ps1` | Gera o `.zxp` assinado |

Configuração, status e log ficam em `%APPDATA%\ae-discord-rpc`.

## Problemas conhecidos

- O Discord não carrega imagens hospedadas em `files.catbox.moe` (o proxy dele responde 502), por isso o upload usa o litterbox.

## Licença

MIT, igual ao original. Veja [LICENSE](LICENSE).
