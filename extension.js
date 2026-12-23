const vscode = require('vscode');
const path = require('path');

const VIEW_ID = 'terminalSpeedDial.buttons';
const SECTION = 'terminalSpeedDial';
const MOVED_KEY = 'viewMovedToTerminal'; // marca que a vista já foi movida

// ─── Ativação ────────────────────────────────────────────────

function activate(context) {
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      VIEW_ID,
      { resolveWebviewView },
      { webviewOptions: { retainContextWhenHidden: true } }
    )
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('terminalSpeedDial.add', addCommand)
  );

  moveViewToTerminal(context);
}

// ─── Posicionamento ──────────────────────────────────────────

// Move o Speed Dial para dentro do Terminal, uma única vez,
// para não desfazer ajustes feitos à mão depois.
async function moveViewToTerminal(context) {
  const enabled = vscode.workspace.getConfiguration(SECTION).get('moveToTerminal', true);
  if (!enabled || context.globalState.get(MOVED_KEY)) return;

  try {
    // Comando interno do VS Code (não documentado)
    await vscode.commands.executeCommand('vscode.moveViews', {
      viewIds: [VIEW_ID],
      destinationId: 'terminal'
    });
    await context.globalState.update(MOVED_KEY, true);
  } catch (err) {
    console.error('Speed Dial: não foi possível mover a vista', err);
  }
}

// ─── Vista ───────────────────────────────────────────────────

// Chamada pelo VS Code quando a vista fica visível pela primeira vez
function resolveWebviewView(view) {
  view.webview.options = { enableScripts: true };

  const refresh = () => { view.webview.html = renderHtml(getCommands()); };
  refresh();

  // Redesenha os botões quando os comandos mudam nas settings
  const listener = vscode.workspace.onDidChangeConfiguration(e => {
    if (e.affectsConfiguration(`${SECTION}.commands`)) refresh();
  });
  view.onDidDispose(() => listener.dispose());

  // Cada clique envia o índice do botão
  view.webview.onDidReceiveMessage(msg => msg.add ? addCommand() : runCommand(msg.i));
}

// ─── Comandos ────────────────────────────────────────────────

function getCommands() {
  return vscode.workspace.getConfiguration(SECTION).get('commands', []);
}

// Descobre a root da consola: primeiro pelo cwd, depois pelo nome
function findFolder(terminal) {
  const folders = vscode.workspace.workspaceFolders || [];
  const cwd = terminal.shellIntegration?.cwd?.fsPath;

  const isInside = folder => {
    const rel = path.relative(folder.uri.fsPath, cwd);
    return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
  };

  // Se várias roots contiverem o cwd, ganha a mais específica (caminho maior)
  const byCwd = cwd && folders
    .filter(isInside)
    .sort((a, b) => b.uri.fsPath.length - a.uri.fsPath.length)[0];

  return byCwd || folders.find(f => f.name === terminal.name);
}

// Envia para a consola ativa o comando do botão clicado
function runCommand(index) {
  const terminal = vscode.window.activeTerminal;
  if (!terminal) {
    vscode.window.showWarningMessage('Seleciona uma consola.');
    return;
  }

  const item = getCommands()[index];
  if (!item) return;

  const folder = findFolder(terminal);
  const variants = item.byProject || {};

  // Sem projeto identificado, só avança se o botão não depender dele
  if (!folder && Object.keys(variants).length) {
    vscode.window.showWarningMessage(
      'Projeto não identificado. Renomeia a consola como a pasta do workspace ou ativa a shell integration.'
    );
    return;
  }

  // A exceção do projeto tem prioridade sobre o default
  const command = folder && Object.prototype.hasOwnProperty.call(variants, folder.name)
    ? variants[folder.name]
    : item.default;

  if (typeof command !== 'string' || !command.trim()) {
    vscode.window.showWarningMessage('Sem comando configurado.');
    return;
  }

  terminal.show(false);
  terminal.sendText(command, true);
}

// Cria um botão novo, grava-o no workspace e corre-o
async function addCommand() {
  const command = await vscode.window.showInputBox({
    prompt: 'Comando (com argumentos)',
    ignoreFocusOut: true
  });
  if (!command?.trim()) return; // Esc ou vazio: cancela

  const label = await vscode.window.showInputBox({
    prompt: 'Nome do botão',
    value: command,
    ignoreFocusOut: true
  });
  if (label === undefined) return; // Esc: cancela

  const commands = getCommands();
  const updated = [...commands, { label: label || command, default: command, byProject: {} }];

  await vscode.workspace
    .getConfiguration(SECTION)
    .update('commands', updated, vscode.ConfigurationTarget.Workspace);

  runCommand(commands.length); // índice do botão acabado de criar
}

// ─── HTML (a separar para um ficheiro próprio) ───────────────

function renderHtml(commands) {
  const buttons = commands
    .map((c, i) => `<button data-i="${i}">${esc(String(c.label || 'Comando'))}</button>`)
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
  <style>
    body { font-family: var(--vscode-font-family); padding: 6px; }
    button {
      margin: 4px; padding: 8px; border: 0; border-radius: 4px; cursor: pointer;
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
    }
  </style>
</head>
<body>
  ${buttons}
  <button id="add" title="Adicionar comando">+</button>
  <script>
    const vscode = acquireVsCodeApi();

    // Botões de comando: enviam o índice
    document.querySelectorAll('button[data-i]').forEach(b => {
      b.onclick = () => vscode.postMessage({ i: Number(b.dataset.i) });
    });

    // Botão +: pede para criar um comando
    document.getElementById('add').onclick = () => vscode.postMessage({ add: true });
  </script>
</body>
</html>`;
}

// Escapa texto antes de o meter no HTML
function esc(s) {
  return s.replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

module.exports = { activate };