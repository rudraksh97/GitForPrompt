import * as vscode from 'vscode';
import { StateManager } from './stateManager';

export class PromptWatcher implements vscode.Disposable {
    private disposables: vscode.Disposable[] = [];
    private isPromptActive = false;
    private currentPrompt = '';
    private beforeStateHash: string | null = null;

    constructor(private stateManager: StateManager) {
        this.setupEventListeners();
    }

    private setupEventListeners(): void {
        // Listen for text changes in chat/input areas
        this.disposables.push(
            vscode.workspace.onDidChangeTextDocument(this.onTextDocumentChange.bind(this)),
            vscode.window.onDidChangeActiveTextEditor(this.onActiveEditorChange.bind(this)),
            vscode.workspace.onDidSaveTextDocument(this.onDocumentSave.bind(this))
        );

        // Listen for command execution (might indicate AI activity)
        this.disposables.push(
            vscode.commands.registerCommand('workbench.action.chat.open', this.onChatOpen.bind(this)),
            vscode.commands.registerCommand('workbench.action.chat.focus', this.onChatFocus.bind(this))
        );
    }

    private async onTextDocumentChange(event: vscode.TextDocumentChangeEvent): Promise<void> {
        // Check if this is a chat or AI-related document
        if (this.isAIDocument(event.document)) {
            await this.handleAIDocumentChange(event);
        }
    }

    private async onActiveEditorChange(editor: vscode.TextEditor | undefined): Promise<void> {
        if (editor && this.isAIDocument(editor.document)) {
            // User switched to AI document, might be starting a prompt
            if (!this.isPromptActive) {
                await this.startPromptCapture();
            }
        }
    }

    private async onDocumentSave(document: vscode.TextDocument): Promise<void> {
        // If a document was saved and we were tracking a prompt, capture the after state
        if (this.isPromptActive && !this.isAIDocument(document)) {
            await this.endPromptCapture();
        }
    }

    private onChatOpen(): void {
        // Chat was opened, start monitoring
        this.startPromptCapture();
    }

    private onChatFocus(): void {
        // Chat was focused, start monitoring
        this.startPromptCapture();
    }

    private isAIDocument(document: vscode.TextDocument): boolean {
        const fileName = document.fileName.toLowerCase();
        const uri = document.uri.toString().toLowerCase();
        
        // Check for common AI/chat document patterns
        return fileName.includes('chat') || 
               fileName.includes('prompt') || 
               fileName.includes('ai') ||
               uri.includes('chat') ||
               uri.includes('prompt') ||
               uri.includes('ai') ||
               document.languageId === 'markdown' && document.getText().includes('AI:') ||
               document.languageId === 'markdown' && document.getText().includes('User:');
    }

    private async handleAIDocumentChange(event: vscode.TextDocumentChangeEvent): Promise<void> {
        const content = event.document.getText();
        
        // Check if this looks like a new prompt
        if (this.looksLikeNewPrompt(content)) {
            if (!this.isPromptActive) {
                await this.startPromptCapture();
            }
            this.currentPrompt = this.extractPrompt(content);
        }
    }

    private looksLikeNewPrompt(content: string): boolean {
        // Simple heuristics to detect new prompts
        const lines = content.split('\n');
        const lastLine = lines[lines.length - 1].trim();
        
        // Check if the last line looks like a user prompt
        return lastLine.length > 10 && 
               !lastLine.startsWith('AI:') && 
               !lastLine.startsWith('User:') &&
               !lastLine.startsWith('#') &&
               !lastLine.startsWith('-');
    }

    private extractPrompt(content: string): string {
        const lines = content.split('\n');
        const lastLine = lines[lines.length - 1].trim();
        
        // Return the last line as the prompt, or a truncated version if too long
        return lastLine.length > 100 ? lastLine.substring(0, 100) + '...' : lastLine;
    }

    private async startPromptCapture(): Promise<void> {
        try {
            this.isPromptActive = true;
            this.currentPrompt = '';
            
            // Capture the current state before the prompt
            this.beforeStateHash = await this.stateManager.captureState(undefined, true);
            
            console.log('Started prompt capture, before state:', this.beforeStateHash);
        } catch (error) {
            console.error('Error starting prompt capture:', error);
        }
    }

    private async endPromptCapture(): Promise<void> {
        if (!this.isPromptActive) {
            return;
        }

        try {
            // Capture the state after the prompt
            const afterStateHash = await this.stateManager.captureState(this.currentPrompt, false);
            
            console.log('Ended prompt capture:', {
                before: this.beforeStateHash,
                after: afterStateHash,
                prompt: this.currentPrompt
            });

            // Reset state
            this.isPromptActive = false;
            this.currentPrompt = '';
            this.beforeStateHash = null;

            // Show notification
            vscode.window.showInformationMessage(
                `AI prompt captured: ${afterStateHash}`,
                'View History'
            ).then(selection => {
                if (selection === 'View History') {
                    vscode.commands.executeCommand('gitForPrompt.showHistory');
                }
            });

        } catch (error) {
            console.error('Error ending prompt capture:', error);
        }
    }

    public startWatching(): void {
        console.log('Git for Prompt: Started watching for AI prompts');
    }

    public dispose(): void {
        this.disposables.forEach(d => d.dispose());
        this.disposables = [];
    }
}
