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

    promptWatcher.startWatching();

    context.subscriptions.push(
        showHistoryCommand,
        restoreStateCommand,
        diffStateCommand,
        diffStateFileCommand,
        diffPromptFileCommand,
        historyView,
        promptWatcher
    );
}

export function deactivate() {
    console.log('Git for Prompt extension is now deactivated!');
}
