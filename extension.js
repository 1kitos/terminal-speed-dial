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
    ),
    vscode.commands.registerCommand('terminalSpeedDial.add', addCommand)
  );

  moveViewToTerminal(context);
}

// ─── Posicionamento ──────────────────────────────────────────

// Move o Speed Dial para dentro do Terminal, uma única vez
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

function resolveWebviewView(view) {
  view.webview.options = { enableScripts: true };

  const refresh = () => { view.webview.html = renderHtml(getCommands()); };
  refresh();

  // Redesenha os botões quando os comandos mudam
  const listener = vscode.workspace.onDidChangeConfiguration(e => {
    if (e.affectsConfiguration(`${SECTION}.commands`)) refresh();
  });
  view.onDidDispose(() => listener.dispose());

  // Cada mensagem diz a ação e, se preciso, o índice do botão
  const actions = { run: runCommand, add: addCommand, remove: removeCommand, edit: editCommand };
  view.webview.onDidReceiveMessage(msg => actions[msg.action]?.(msg.i));
}

// ─── Configuração ────────────────────────────────────────────

function getCommands() {
  return vscode.workspace.getConfiguration(SECTION).get('commands', []);
}

// Grava a lista no .code-workspace
function saveCommands(commands) {
  return vscode.workspace
    .getConfiguration(SECTION)
    .update('commands', commands, vscode.ConfigurationTarget.Workspace);
}

// Caixa de texto que não aceita vazio (devolve undefined no Esc)
function ask(prompt, value = '') {
  return vscode.window.showInputBox({
    prompt,
    value,
    ignoreFocusOut: true,
    validateInput: text => (text.trim() ? null : 'Não pode ficar vazio')
  });
}

// ─── Adicionar, apagar, editar ───────────────────────────────

async function addCommand() {
  const label = await ask('Nome do botão');
  if (label === undefined) return;

  const command = await ask(`Comando para "${label}" (com argumentos)`);
  if (command === undefined) return;

  await saveCommands([...getCommands(), { label, default: command, byProject: {} }]);
}

// A confirmação (vários cliques) é feita na própria vista
async function removeCommand(index) {
  await saveCommands(getCommands().filter((_, i) => i !== index));
}

async function editCommand(index) {
  const item = getCommands()[index];
  if (!item) return;

  // Opções: nome, comando default e cada exceção por projeto
  const options = [
    { label: 'Nome', description: item.label, field: 'label' },
    { label: 'Comando default', description: item.default, field: 'default' },
    ...Object.entries(item.byProject || {}).map(([project, cmd]) =>
      ({ label: `Comando de ${project}`, description: cmd, project }))
  ];

  const choice = await vscode.window.showQuickPick(options, {
    placeHolder: `O que queres editar em "${item.label}"?`
  });
  if (!choice) return;

  // A caixa começa com o valor atual
  const value = await ask(choice.label, choice.description || '');
  if (value === undefined) return;

  const updated = choice.project
    ? { ...item, byProject: { ...item.byProject, [choice.project]: value } }
    : { ...item, [choice.field]: value };

  await saveCommands(getCommands().map((c, i) => (i === index ? updated : c)));
}

// ─── Executar ────────────────────────────────────────────────

// Descobre a root da consola: primeiro pelo cwd, depois pelo nome
function findFolder(terminal) {
  const folders = vscode.workspace.workspaceFolders || [];
  const cwd = terminal.shellIntegration?.cwd?.fsPath;

  const isInside = folder => {
    const rel = path.relative(folder.uri.fsPath, cwd);
    return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
  };

  // Ganha a root mais específica (caminho maior)
  const byCwd = cwd && folders
    .filter(isInside)
    .sort((a, b) => b.uri.fsPath.length - a.uri.fsPath.length)[0];

  return byCwd || folders.find(f => f.name === terminal.name);
}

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

// ─── HTML (a separar para um ficheiro próprio) ───────────────

function renderHtml(commands) {
  const buttons = commands
    .map((c, i) => {
      const label = esc(String(c.label || 'Comando'));
      return `<button class="cmd" data-i="${i}" title="${label}">${label}</button>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
  <style>
    body { font-family: var(--vscode-font-family); padding: 6px; }

    button {
      border: 0; border-radius: 4px; cursor: pointer;
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
    }

    /* Ações (+ − ✎) no canto superior direito */
    .toolbar { display: flex; justify-content: flex-end; gap: 4px; margin-bottom: 8px; }
    .tool { width: 26px; height: 26px; }
    .tool.active { outline: 2px solid var(--vscode-focusBorder); }

    /* Comandos em 2 colunas, todos do mesmo tamanho */
    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-auto-rows: 36px;
      gap: 6px;
    }
    .cmd { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; padding: 0 8px; }

    /* Modos apagar e editar */
    body.remove .cmd { outline: 2px dashed #e5534b; outline-offset: -2px; }
    body.remove .cmd.armed { background: #a1260d; outline: 2px solid #ff6b61; }
    body.edit .cmd { outline: 2px dashed var(--vscode-focusBorder); outline-offset: -2px; }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="tool" id="add" title="Adicionar">+</button>
    <button class="tool" id="remove" title="Apagar (3 cliques)">−</button>
    <button class="tool" id="edit" title="Editar">✎</button>
  </div>
  <div class="grid">${buttons}</div>
  <script>
    const vscode = acquireVsCodeApi();
    const CLICKS_TO_REMOVE = 3;

    let mode = 'run';   // 'run', 'remove' ou 'edit'
    let armed = null;   // botão que está a ser apagado
    let clicks = 0;

    // Repõe o botão que estava a meio de ser apagado
    function disarm() {
      if (armed) {
        armed.classList.remove('armed');
        armed.textContent = armed.dataset.label;
      }
      armed = null;
      clicks = 0;
    }

    // Liga um modo; clicar outra vez no mesmo desliga-o
    function setMode(next) {
      disarm();
      mode = mode === next ? 'run' : next;
      document.body.className = mode;
      document.getElementById('remove').classList.toggle('active', mode === 'remove');
      document.getElementById('edit').classList.toggle('active', mode === 'edit');
    }

    document.getElementById('add').onclick = () => vscode.postMessage({ action: 'add' });
    document.getElementById('remove').onclick = () => setMode('remove');
    document.getElementById('edit').onclick = () => setMode('edit');

    document.querySelectorAll('.cmd').forEach(b => {
      b.dataset.label = b.textContent;
      b.onclick = () => {
        const i = Number(b.dataset.i);

        if (mode !== 'remove') {
          vscode.postMessage({ action: mode, i });
          if (mode === 'edit') setMode('edit'); // sai do modo de edição
          return;
        }

        // Só apaga depois de vários cliques no mesmo botão
        if (armed !== b) {
          disarm();
          armed = b;
          b.classList.add('armed');
        }
        clicks++;

        if (clicks === CLICKS_TO_REMOVE) {
          vscode.postMessage({ action: 'remove', i });
          setMode('remove');
        } else {
          b.textContent = 'Apagar? (' + (CLICKS_TO_REMOVE - clicks) + ')';
        }
      };
    });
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