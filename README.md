# Terminal Speed Dial (VS Code 1.100.2)

Extensão local experimental, sem dependências npm.

## Instalação
Descompacta o ZIP. Copia a pasta `terminal-speed-dial-local` para a pasta de extensões do VS Code:
- Windows: `%USERPROFILE%\.vscode\extensions\`
- macOS/Linux: `~/.vscode/extensions/`
Reinicia o VS Code. Abre o painel inferior **Speed Dial**. Podes arrastar o separador para junto/debaixo do Terminal.

## Configuração
Em `Preferences: Open Workspace Settings (JSON)` (ou no `settings` do teu `.code-workspace`):
```json
"terminalSpeedDial.commands": [
  {
    "label": "Angular Watch",
    "default": "ng build --watch",
    "byProject": {
      "frontend": "ng build --watch --configuration development",
      "shared": "ng build shared --watch"
    }
  }
]
```
`frontend` e `shared` devem ser os nomes das pastas no workspace.
O botão envia o comando à consola ativa. Reconhece o projeto pelo cwd via shell integration; se indisponível, compara o título do terminal com o nome da pasta. Se houver byProject e não conseguir identificar o projeto, recusa executar para evitar comandos no sítio errado.

**Limitação:** não interrompe um processo `--watch` que já esteja a correr. Para mudar de comando, termina-o primeiro (Ctrl+C). Não foi testada diretamente no VS Code do utilizador.

## VSIX via GitHub Actions
No GitHub, abre Actions > Build VSIX > Run workflow; descarrega o artifact. Ou localmente: `npx @vscode/vsce package --no-dependencies`. Instala via `Extensions: Install from VSIX...`.
