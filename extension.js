const vscode = require('vscode');
function activate(context) {
  const provider = {
    resolveWebviewView(view) {
      view.webview.options = { enableScripts: true };
      const refresh = () => {
        const commands = vscode.workspace.getConfiguration('terminalSpeedDial').get('commands', []);
        view.webview.html = makeHtml(commands);
      };
      refresh();
      const sub = vscode.workspace.onDidChangeConfiguration(e => { if(e.affectsConfiguration('terminalSpeedDial.commands')) refresh(); });
      context.subscriptions.push(sub);
      view.webview.onDidReceiveMessage(async msg => {
        if(!msg || msg.type !== 'run' || !Number.isInteger(msg.index)) return;
        const commands = vscode.workspace.getConfiguration('terminalSpeedDial').get('commands', []);
        const item = commands[msg.index];
        const terminal = vscode.window.activeTerminal;
        if(!terminal) { vscode.window.showWarningMessage('Seleciona uma consola primeiro.'); return; }
        if(!item || typeof item !== 'object') return;
        const folders = vscode.workspace.workspaceFolders || [];
        const cwd = terminal.shellIntegration && terminal.shellIntegration.cwd ? terminal.shellIntegration.cwd.fsPath : null;
        let folder = null;
        if(cwd) {
          const path = require('path');
          folder = folders.filter(f => {const rel=path.relative(f.uri.fsPath,cwd);return rel === '' || (rel !== '..' && !rel.startsWith('..'+path.sep) && !path.isAbsolute(rel));})
            .sort((a,b)=>b.uri.fsPath.length-a.uri.fsPath.length)[0];
        }
        // Fallback: identificar a consola pelo nome exato da pasta do workspace.
        if(!folder) folder=folders.find(f => f.name === terminal.name);
        const key = folder && folder.name;
        const byProject = item.byProject && typeof item.byProject==='object' ? item.byProject : {};
        const command = key && Object.prototype.hasOwnProperty.call(byProject,key) ? byProject[key] : item.default;
        if(typeof command !== 'string' || !command.trim()) {
          vscode.window.showWarningMessage('Sem comando para este projeto.'); return;
        }
        // Evitar enviar um comando específico de projeto quando não se sabe qual é.
        if(!key && Object.keys(byProject).length) {
          vscode.window.showWarningMessage('Projeto desconhecido. Ativa shell integration ou renomeia o terminal para o nome da pasta.'); return;
        }
        terminal.show(false);
        terminal.sendText(command, true);
      });
    }
  };
  context.subscriptions.push(vscode.window.registerWebviewViewProvider('terminalSpeedDial.buttons', provider));
}
function makeHtml(commands) {
  let buttons = commands.map((item,idx)=>`<button type="button" data-index="${idx}">${escapeHtml(String(item.label || 'Comando '+(idx+1)))}</button>`).join('');
  return `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>body{font-family:var(--vscode-font-family);padding:8px;margin:0}main{display:flex;flex-wrap:wrap;gap:8px}button{padding:8px 12px;background:var(--vscode-button-background);color:var(--vscode-button-foreground);border:0;border-radius:4px;cursor:pointer}button:hover{background:var(--vscode-button-hoverBackground)}button:focus-visible{outline:2px solid var(--vscode-focusBorder)}</style>
</head><body><main>${buttons || '<p>Configura terminalSpeedDial.commands em settings.json</p>'}</main><script>const vscode=acquireVsCodeApi();document.querySelectorAll('button[data-index]').forEach(el=>el.addEventListener('click',()=>vscode.postMessage({type:'run',index:Number(el.dataset.index)})));</script></body></html>`;
}
function escapeHtml(s){return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function deactivate(){}
module.exports={activate,deactivate};
