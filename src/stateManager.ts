import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as crypto from 'crypto';
import { simpleGit, SimpleGit } from 'simple-git';

export interface ProjectState {
    hash: string;
    timestamp: number;
    prompt?: string;
    files: ChangedFile[];
    isBeforePrompt: boolean;
}

export interface ChangedFile {
    path: string;
    content: string;
    status: 'modified' | 'added' | 'deleted';
}

export interface PromptDeltaFile {
    path: string;
    beforeContent?: string;
    afterContent?: string;
    status: 'modified' | 'added' | 'deleted';
}

export class StateManager {
    private git: SimpleGit;
    private statesDir: string;
    private currentStates: Map<string, ProjectState> = new Map();

    constructor() {
        this.git = simpleGit();
        this.statesDir = path.join(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || '', '.git-for-prompt');
        this.ensureStatesDirectory();
    }

    private ensureStatesDirectory(): void {
        if (!fs.existsSync(this.statesDir)) {
            fs.mkdirSync(this.statesDir, { recursive: true });
        }
    }

    public async captureState(prompt?: string, isBeforePrompt: boolean = false): Promise<string> {
        const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (!workspacePath) {
            throw new Error('No workspace folder found');
        }

        // Get the last commit hash
        const lastCommit = await this.getLastCommitHash();
        
        // Get all files that have changed since last commit
        const changedFiles = await this.getChangedFilesSinceLastCommit();
        
        // Create state hash
        const stateHash = this.generateStateHash(changedFiles, isBeforePrompt, prompt);
        
        // Create project state
        const state: ProjectState = {
            hash: stateHash,
            timestamp: Date.now(),
            prompt,
            files: changedFiles,
            isBeforePrompt
        };

        // Store state
        await this.storeState(state);
        this.currentStates.set(stateHash, state);

        return stateHash;
    }

    private async getLastCommitHash(): Promise<string> {
        try {
            const log = await this.git.log({ maxCount: 1 });
            return log.latest?.hash || 'HEAD';
        } catch (error) {
            return 'HEAD';
        }
    }

    private async getChangedFilesSinceLastCommit(): Promise<ChangedFile[]> {
        try {
            const status = await this.git.status();
            const changedFiles: ChangedFile[] = [];

            // Get modified and added files
            for (const file of [...status.modified, ...status.created]) {
                const filePath = path.join(vscode.workspace.workspaceFolders![0].uri.fsPath, file);
                try {
                    const content = fs.readFileSync(filePath, 'utf8');
                    changedFiles.push({
                        path: file,
                        content,
                        status: status.modified.includes(file) ? 'modified' : 'added'
                    });
                } catch (error) {
                    // File might not exist or be unreadable
                }
            }

            // Get deleted files
            for (const file of status.deleted) {
                changedFiles.push({
                    path: file,
                    content: '',
                    status: 'deleted'
                });
            }

            return changedFiles;
        } catch (error) {
            return [];
        }
    }

    private generateStateHash(files: ChangedFile[], isBeforePrompt: boolean, prompt?: string): string {
        const data = JSON.stringify({
            files: files.map(f => ({ path: f.path, status: f.status })),
            prompt,
            isBeforePrompt,
            timestamp: Date.now()
        });
        return crypto.createHash('sha256').update(data).digest('hex').substring(0, 8);
    }

    private async storeState(state: ProjectState): Promise<void> {
        const stateFile = path.join(this.statesDir, `${state.hash}.json`);
        await fs.promises.writeFile(stateFile, JSON.stringify(state, null, 2));
    }

    public async loadState(hash: string): Promise<ProjectState | undefined> {
        // First check in memory
        if (this.currentStates.has(hash)) {
            return this.currentStates.get(hash);
        }

        // Then check on disk
        const stateFile = path.join(this.statesDir, `${hash}.json`);
        if (fs.existsSync(stateFile)) {
            try {
                const content = await fs.promises.readFile(stateFile, 'utf8');
                const state = JSON.parse(content) as ProjectState;
                this.currentStates.set(hash, state);
                return state;
            } catch (error) {
                console.error(`Error loading state ${hash}:`, error);
            }
        }

        return undefined;
    }

    public async getAllStates(): Promise<ProjectState[]> {
        const states: ProjectState[] = [];
        
        // Add in-memory states
        for (const state of this.currentStates.values()) {
            states.push(state);
        }

        // Add disk states
        try {
            const files = await fs.promises.readdir(this.statesDir);
            for (const file of files) {
                if (file.endsWith('.json')) {
                    const hash = file.replace('.json', '');
                    if (!this.currentStates.has(hash)) {
                        const state = await this.loadState(hash);
                        if (state) {
                            states.push(state);
                        }
                    }
                }
            }
        } catch (error) {
            console.error('Error reading states directory:', error);
        }

        // Sort by timestamp (newest first)
        return states.sort((a, b) => b.timestamp - a.timestamp);
    }

    public async restoreState(hash: string): Promise<void> {
        const state = await this.loadState(hash);
        if (!state) {
            vscode.window.showErrorMessage(`State ${hash} not found`);
            return;
        }

        const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (!workspacePath) {
            vscode.window.showErrorMessage('No workspace folder found');
            return;
        }

        // Restore files to their previous state
        for (const file of state.files) {
            const filePath = path.join(workspacePath, file.path);
            
            if (file.status === 'deleted') {
                // Delete the file if it was deleted in this state
                if (fs.existsSync(filePath)) {
                    await fs.promises.unlink(filePath);
                }
            } else {
                // Restore file content
                const dir = path.dirname(filePath);
                if (!fs.existsSync(dir)) {
                    await fs.promises.mkdir(dir, { recursive: true });
                }
                await fs.promises.writeFile(filePath, file.content);
            }
        }

        vscode.window.showInformationMessage(`State ${hash} restored successfully`);
    }

    public async diffState(hash: string): Promise<void> {
        const state = await this.loadState(hash);
        if (!state) {
            vscode.window.showErrorMessage(`State ${hash} not found`);
            return;
        }

        const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (!workspacePath) {
            vscode.window.showErrorMessage('No workspace folder found');
            return;
        }

        // Create a diff view for each changed file vs current content
        for (const file of state.files) {
            await this.diffStateFile(state.hash, file.path);
        }
    }

    public async diffStateFile(stateHash: string, filePathRelative: string): Promise<void> {
        const state = await this.loadState(stateHash);
        if (!state) {
            return;
        }
        const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        if (!workspacePath) {
            return;
        }
        const fileEntry = state.files.find(f => f.path === filePathRelative);
        if (!fileEntry) {
            return;
        }
        const abs = path.join(workspacePath, filePathRelative);
        const currentContent = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : '';
        if (currentContent !== fileEntry.content) {
            const diffContent = this.createDiff(fileEntry.content, currentContent);
            const diffDoc = await vscode.workspace.openTextDocument({ content: diffContent, language: 'diff' });
            await vscode.window.showTextDocument(diffDoc);
        }
    }

    public async diffPromptFile(beforeHash: string, afterHash: string, filePathRelative: string): Promise<void> {
        const before = await this.loadState(beforeHash);
        const after = await this.loadState(afterHash);
        if (!before || !after) {
            return;
        }
        const beforeFile = before.files.find(f => f.path === filePathRelative);
        const afterFile = after.files.find(f => f.path === filePathRelative);
        const beforeContent = beforeFile?.content ?? '';
        const afterContent = afterFile?.content ?? '';
        const diffContent = this.createDiff(beforeContent, afterContent);
        const diffDoc = await vscode.workspace.openTextDocument({ content: diffContent, language: 'diff' });
        await vscode.window.showTextDocument(diffDoc);
    }

    public computePromptDelta(before: ProjectState, after: ProjectState): PromptDeltaFile[] {
        const mapBefore = new Map<string, ChangedFile>();
        before.files.forEach(f => mapBefore.set(f.path, f));
        const mapAfter = new Map<string, ChangedFile>();
        after.files.forEach(f => mapAfter.set(f.path, f));
        const allPaths = new Set<string>([...mapBefore.keys(), ...mapAfter.keys()]);
        const deltas: PromptDeltaFile[] = [];
        for (const filePath of allPaths) {
            const b = mapBefore.get(filePath);
            const a = mapAfter.get(filePath);
            if (!b && a) {
                deltas.push({ path: filePath, beforeContent: '', afterContent: a.content, status: 'added' });
            } else if (b && !a) {
                deltas.push({ path: filePath, beforeContent: b.content, afterContent: '', status: 'deleted' });
            } else if (b && a && b.content !== a.content) {
                deltas.push({ path: filePath, beforeContent: b.content, afterContent: a.content, status: 'modified' });
            }
        }
        return deltas;
    }

    private createDiff(oldContent: string, newContent: string): string {
        const oldLines = oldContent.split('\n');
        const newLines = newContent.split('\n');
        
        let diff = '';
        let i = 0, j = 0;
        
        while (i < oldLines.length || j < newLines.length) {
            if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
                diff += ` ${oldLines[i]}\n`;
                i++;
                j++;
            } else {
                if (i < oldLines.length) {
                    diff += `-${oldLines[i]}\n`;
                    i++;
                }
                if (j < newLines.length) {
                    diff += `+${newLines[j]}\n`;
                    j++;
                }
            }
        }
        
        return diff;
    }
}
