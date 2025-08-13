import * as vscode from 'vscode';
import { StateManager } from './stateManager';

export class PromptWatcher implements vscode.Disposable {
    private disposables: vscode.Disposable[] = [];
    private isPromptActive = false;
    private sessionStarted = false;
    private currentPrompt = '';
    private beforeStateHash: string | null = null;
    private afterDebounce?: NodeJS.Timeout;

    constructor(private stateManager: StateManager) {
        this.setupEventListeners();
    }

    private setupEventListeners(): void {
        this.disposables.push(
            vscode.workspace.onDidChangeTextDocument(this.onTextDocumentChange.bind(this)),
            vscode.window.onDidChangeActiveTextEditor(this.onActiveEditorChange.bind(this)),
            vscode.workspace.onDidSaveTextDocument(this.onDocumentSave.bind(this))
        );

        this.disposables.push(
            vscode.commands.registerCommand('workbench.action.chat.open', this.onChatOpen.bind(this)),
            vscode.commands.registerCommand('workbench.action.chat.focus', this.onChatFocus.bind(this))
        );
    }

    // Manual controls
    public async startManualBefore(): Promise<void> {
        await this.startPromptCapture();
    }

    public async completeManualAfter(promptFromUser?: string): Promise<void> {
        if (promptFromUser) {
            this.currentPrompt = promptFromUser;
        }
        await this.endPromptCapture();
    }

    private async onTextDocumentChange(event: vscode.TextDocumentChangeEvent): Promise<void> {
        // Do not start multiple sessions
        if (this.sessionStarted) return;

        if (event.document.uri.scheme !== 'file') {
            if (this.isAIDocument(event.document)) {
                await this.handleAIDocumentChange(event);
            }
            return;
        }
        // First workspace edit can start the session
        await this.startPromptCapture();
    }

    private async onActiveEditorChange(editor: vscode.TextEditor | undefined): Promise<void> {
        if (this.sessionStarted) return;
        if (editor && this.isAIDocument(editor.document)) {
            await this.startPromptCapture();
        }
    }

    private async onDocumentSave(document: vscode.TextDocument): Promise<void> {
        if (!this.isPromptActive) return;
        if (document.uri.scheme !== 'file') return;
        // Schedule single after capture; ignore subsequent saves
        if (this.afterDebounce) {
            clearTimeout(this.afterDebounce);
        }
        this.afterDebounce = setTimeout(() => {
            this.endPromptCapture();
        }, 1500);
    }

    private onChatOpen(): void {
        if (!this.sessionStarted) this.startPromptCapture();
    }

    private onChatFocus(): void {
        if (!this.sessionStarted) this.startPromptCapture();
    }

    private isAIDocument(document: vscode.TextDocument): boolean {
        const fileName = document.fileName.toLowerCase();
        const uri = document.uri.toString().toLowerCase();
        return fileName.includes('chat') || 
               fileName.includes('prompt') || 
               fileName.includes('ai') ||
               uri.includes('chat') ||
               uri.includes('prompt') ||
               uri.includes('ai') ||
               (document.languageId === 'markdown' && (document.getText().includes('AI:') || document.getText().includes('User:')));
    }

    private extractPromptFromVisibleEditors(): string {
        for (const editor of vscode.window.visibleTextEditors) {
            const doc = editor.document;
            if (doc.uri.scheme === 'file') continue;
            const text = doc.getText();
            const candidate = this.extractPrompt(text);
            if (candidate && candidate.length > 0) {
                return candidate;
            }
        }
        return '';
    }

    private async handleAIDocumentChange(event: vscode.TextDocumentChangeEvent): Promise<void> {
        const content = event.document.getText();
        if (this.looksLikeNewPrompt(content)) {
            await this.startPromptCapture();
            this.currentPrompt = this.extractPrompt(content);
        }
    }

    private looksLikeNewPrompt(content: string): boolean {
        const lines = content.split('\n');
        const lastLine = lines[lines.length - 1].trim();
        return lastLine.length > 10 && 
               !lastLine.startsWith('AI:') && 
               !lastLine.startsWith('User:') &&
               !lastLine.startsWith('#') &&
               !lastLine.startsWith('-');
    }

    private extractPrompt(content: string): string {
        const lines = content.split('\n');
        for (let i = lines.length - 1; i >= 0; i--) {
            const line = lines[i].trim();
            if (line.length === 0) continue;
            if (line.startsWith('AI:') || line.startsWith('User:') || line.startsWith('#') || line.startsWith('-')) continue;
            return line.length > 100 ? line.substring(0, 100) + '...' : line;
        }
        return '';
    }

    private async startPromptCapture(): Promise<void> {
        if (this.sessionStarted) return;
        try {
            this.sessionStarted = true;
            this.isPromptActive = true;
            const fromEditors = this.extractPromptFromVisibleEditors();
            if (fromEditors) this.currentPrompt = fromEditors;
            this.beforeStateHash = await this.stateManager.captureState(undefined, true);
        } catch {}
    }

    private async endPromptCapture(): Promise<void> {
        if (!this.isPromptActive) return;
        try {
            if (this.afterDebounce) { clearTimeout(this.afterDebounce); this.afterDebounce = undefined; }
            let promptText = this.currentPrompt || this.extractPromptFromVisibleEditors();
            const afterStateHash = await this.stateManager.captureState(promptText || undefined, false);
            if (!promptText) {
                const afterState = await this.stateManager.loadState(afterStateHash);
                if (afterState) {
                    const files = afterState.files || [];
                    const names = files.slice(0, 5).map(f => f.path).join(', ');
                    const summary = files.length > 0
                        ? `Changed ${files.length} file(s): ${names}${files.length > 5 ? ', ...' : ''}`
                        : 'No changes';
                    promptText = summary;
                    await this.stateManager.updateStatePrompt(afterStateHash, summary);
                }
            }
            if (this.beforeStateHash && promptText) {
                await this.stateManager.updateStatePrompt(this.beforeStateHash, promptText);
            }
        } finally {
            this.isPromptActive = false;
            this.sessionStarted = false;
            this.currentPrompt = '';
            this.beforeStateHash = null;
        }
        vscode.window.showInformationMessage(
            'AI prompt captured',
            'View History'
        ).then(selection => {
            if (selection === 'View History') {
                vscode.commands.executeCommand('gitForPrompt.showHistory');
            }
        });
    }

    public startWatching(): void {}

    public dispose(): void {
        this.disposables.forEach(d => d.dispose());
        this.disposables = [];
    }
}
