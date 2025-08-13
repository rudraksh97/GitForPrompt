import * as vscode from 'vscode';
import { StateManager } from './stateManager';
import { HistoryProvider, HistoryItem } from './historyProvider';
import { PromptWatcher } from './promptWatcher';

export function activate(context: vscode.ExtensionContext) {
    console.log('Git for Prompt extension is now active!');

    const stateManager = new StateManager();
    const historyProvider = new HistoryProvider(stateManager);
    const promptWatcher = new PromptWatcher(stateManager);

    const historyView = vscode.window.createTreeView('gitForPromptHistory', {
        treeDataProvider: historyProvider
    });

    // Create status bar items
    const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    statusBarItem.name = 'Git for Prompt Status';
    statusBarItem.text = '$(git-commit) Git for Prompt';
    statusBarItem.tooltip = 'Click to show AI Changes History';
    statusBarItem.command = 'gitForPrompt.showHistory';
    statusBarItem.show();

    const captureBeforeItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 99);
    captureBeforeItem.name = 'Capture Before';
    captureBeforeItem.text = '$(circle-outline) Before';
    captureBeforeItem.tooltip = 'Capture state before prompt';
    captureBeforeItem.command = 'gitForPrompt.captureBefore';
    captureBeforeItem.show();

    const captureAfterItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 98);
    captureAfterItem.name = 'Capture After';
    captureAfterItem.text = '$(circle) After';
    captureAfterItem.tooltip = 'Capture state after prompt';
    captureAfterItem.command = 'gitForPrompt.captureAfter';
    captureAfterItem.show();

    const showHistoryCommand = vscode.commands.registerCommand('gitForPrompt.showHistory', () => {
        const rootItem = new (class extends (HistoryItem as { new(...args: any[]): HistoryItem }) {
            readonly type = 'root';
            readonly collapsibleState = vscode.TreeItemCollapsibleState.Collapsed;
            constructor() { super('AI Changes History'); }
        })();
        historyView.reveal(rootItem, { expand: true });
    });

    const restoreStateCommand = vscode.commands.registerCommand('gitForPrompt.restoreState', (stateHash: string) => {
        stateManager.restoreState(stateHash);
    });

    const diffStateCommand = vscode.commands.registerCommand('gitForPrompt.diffState', (stateHash: string) => {
        stateManager.diffState(stateHash);
    });

    const diffStateFileCommand = vscode.commands.registerCommand('gitForPrompt.diffStateFile', (stateHash: string, filePath: string) => {
        stateManager.diffStateFile(stateHash, filePath);
    });

    const diffPromptFileCommand = vscode.commands.registerCommand('gitForPrompt.diffPromptFile', (beforeHash: string, afterHash: string, filePath: string) => {
        stateManager.diffPromptFile(beforeHash, afterHash, filePath);
    });

    const captureBeforeCommand = vscode.commands.registerCommand('gitForPrompt.captureBefore', async () => {
        await promptWatcher.startManualBefore();
        statusBarItem.text = '$(git-commit) Git for Prompt - Before captured';
        statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    });

    const captureAfterCommand = vscode.commands.registerCommand('gitForPrompt.captureAfter', async () => {
        const prompt = await vscode.window.showInputBox({ 
            prompt: 'Enter prompt summary (optional)',
            placeHolder: 'e.g., "Added user authentication"'
        });
        await promptWatcher.completeManualAfter(prompt ?? undefined);
        statusBarItem.text = '$(git-commit) Git for Prompt - Complete';
        statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.prominentBackground');
    });

    promptWatcher.startWatching();

    context.subscriptions.push(
        showHistoryCommand,
        restoreStateCommand,
        diffStateCommand,
        diffStateFileCommand,
        diffPromptFileCommand,
        captureBeforeCommand,
        captureAfterCommand,
        historyView,
        promptWatcher,
        statusBarItem,
        captureBeforeItem,
        captureAfterItem
    );
}

export function deactivate() {
    console.log('Git for Prompt extension is now deactivated!');
}
