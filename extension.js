const vscode = require('vscode');
const path = require('path');
function activate(context) {
 const provider = {resolveWebviewView(view) {
  view.webview.options = {enableScripts:true};
  const refresh = () => { const cmds=vscode.workspace.getConfiguration('terminalSpeedDial').get('commands',[]);
   const buttons=cmds.map((x,i)=>`<button data-i="${i}">${esc(String(x.label || 'Comando'))}</button>`).join('');
   view.webview.html=`<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><style>body{font-family:var(--vscode-font-family);padding:6px}button{margin:4px;padding:8px;background:var(--vscode-button-background);color:var(--vscode-button-foreground);border:0;border-radius:4px;cursor:pointer}</style></head><body>${buttons}<script>const v=acquireVsCodeApi();document.querySelectorAll('button').forEach(b=>b.onclick=()=>v.postMessage({i:Number(b.dataset.i)}));</script></body></html>`;
  };
  refresh();
  const update=vscode.workspace.onDidChangeConfiguration(e=>{if(e.affectsConfiguration('terminalSpeedDial.commands'))refresh();});
  view.onDidDispose(()=>update.dispose());
  view.webview.onDidReceiveMessage(m=>{
   const t=vscode.window.activeTerminal;
   if(!t){vscode.window.showWarningMessage('Seleciona uma consola.');return;}
   const item=vscode.workspace.getConfiguration('terminalSpeedDial').get('commands',[])[m.i]; if(!item)return;
   const folders=vscode.workspace.workspaceFolders||[];const cwd=t.shellIntegration&&t.shellIntegration.cwd&&t.shellIntegration.cwd.fsPath;
   let folder=cwd&&folders.filter(f=>{const r=path.relative(f.uri.fsPath,cwd);return r===''||(r!=='..'&&!r.startsWith('..'+path.sep)&&!path.isAbsolute(r));}).sort((a,b)=>b.uri.fsPath.length-a.uri.fsPath.length)[0];
   if(!folder)folder=folders.find(f=>f.name===t.name);
   const variants=item.byProject||{};if(!folder&&Object.keys(variants).length){vscode.window.showWarningMessage('Projeto nao identificado. Renomeia a consola como a pasta do workspace ou ativa shell integration.');return;}
   const command=folder&&Object.prototype.hasOwnProperty.call(variants,folder.name)?variants[folder.name]:item.default;
   if(typeof command!=='string'||!command.trim()){vscode.window.showWarningMessage('Sem comando configurado.');return;}
   t.show(false);t.sendText(command,true);
  });
 }};
 context.subscriptions.push(vscode.window.registerWebviewViewProvider('terminalSpeedDial.buttons',provider,{webviewOptions:{retainContextWhenHidden:true}}));
}
function esc(s){return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
module.exports={activate};
