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
    private gitByDir: Map<string, SimpleGit> = new Map();
    private statesDir: string | undefined;
    private currentStates: Map<string, ProjectState> = new Map();

    private getWorkspacePath(): string | undefined {
        return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    }

    private ensureStatesDirectory(baseDir: string): void {
        const dir = path.join(baseDir, '.git-for-prompt');
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        this.statesDir = dir;
    }

    private getGit(baseDir: string): SimpleGit {
        const existing = this.gitByDir.get(baseDir);
        if (existing) return existing;
        const g = simpleGit({ baseDir });
        this.gitByDir.set(baseDir, g);
        return g;
    }

    public async captureState(prompt?: string, isBeforePrompt: boolean = false): Promise<string> {
        const workspacePath = this.getWorkspacePath();
        if (!workspacePath) {
            throw new Error('No workspace folder is open. Open a folder in the Extension Host window.');
        }
        this.ensureStatesDirectory(workspacePath);

        const changedFiles = await this.getChangedFilesSinceLastCommit(workspacePath);
        const stateHash = this.generateStateHash(changedFiles, isBeforePrompt, prompt);
        const state: ProjectState = {
            hash: stateHash,
            timestamp: Date.now(),
            prompt,
            files: changedFiles,
            isBeforePrompt
        };
        await this.storeState(state);
        this.currentStates.set(stateHash, state);
        return stateHash;
    }

    private async getLastCommitHash(baseDir: string): Promise<string> {
        try {
            const git = this.getGit(baseDir);
            const log = await git.log({ maxCount: 1 });
            return log.latest?.hash || 'HEAD';
        } catch (error) {
            return 'HEAD';
        }
    }

    private async getChangedFilesSinceLastCommit(baseDir: string): Promise<ChangedFile[]> {
        try {
            const git = this.getGit(baseDir);
            const status = await git.status();
            const changedFiles: ChangedFile[] = [];
            for (const file of [...status.modified, ...status.created]) {
                const filePath = path.join(baseDir, file);
                try {
                    const content = fs.readFileSync(filePath, 'utf8');
                    changedFiles.push({
                        path: file,
                        content,
                        status: status.modified.includes(file) ? 'modified' : 'added'
                    });
                } catch {}
            }
            for (const file of status.deleted) {
                changedFiles.push({ path: file, content: '', status: 'deleted' });
            }
            return changedFiles;
        } catch {
            // Not a git repo or error running git; fall back to empty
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
        if (!this.statesDir) {
            const baseDir = this.getWorkspacePath();
            if (!baseDir) throw new Error('No workspace folder found');
            this.ensureStatesDirectory(baseDir);
        }
        const stateFile = path.join(this.statesDir!, `${state.hash}.json`);
        await fs.promises.writeFile(stateFile, JSON.stringify(state, null, 2));
    }

    public async updateStatePrompt(hash: string, prompt: string): Promise<void> {
        const state = await this.loadState(hash);
        if (!state) return;
        state.prompt = prompt;
        if (!this.statesDir) {
            const baseDir = this.getWorkspacePath();
            if (!baseDir) return;
            this.ensureStatesDirectory(baseDir);
        }
        const stateFile = path.join(this.statesDir!, `${hash}.json`);
        await fs.promises.writeFile(stateFile, JSON.stringify(state, null, 2));
        this.currentStates.set(hash, state);
    }

    public async updateStatesPromptBulk(hashes: string[], prompt: string): Promise<void> {
        for (const h of hashes) {
            await this.updateStatePrompt(h, prompt);
        }
    }

    public async loadState(hash: string): Promise<ProjectState | undefined> {
        if (this.currentStates.has(hash)) return this.currentStates.get(hash);
        const baseDir = this.getWorkspacePath();
        if (!baseDir) return undefined;
        this.ensureStatesDirectory(baseDir);
        const stateFile = path.join(this.statesDir!, `${hash}.json`);
        if (fs.existsSync(stateFile)) {
            try {
                const content = await fs.promises.readFile(stateFile, 'utf8');
                const state = JSON.parse(content) as ProjectState;
                this.currentStates.set(hash, state);
                return state;
            } catch {}
        }
        return undefined;
    }

    public async getAllStates(): Promise<ProjectState[]> {
        const baseDir = this.getWorkspacePath();
        if (!baseDir) return [];
        this.ensureStatesDirectory(baseDir);
        const states: ProjectState[] = [];
        for (const state of this.currentStates.values()) states.push(state);
        try {
            const files = await fs.promises.readdir(this.statesDir!);
            for (const file of files) {
                if (file.endsWith('.json')) {
                    const hash = file.replace('.json', '');
                    if (!this.currentStates.has(hash)) {
                        const state = await this.loadState(hash);
                        if (state) states.push(state);
                    }
                }
            }
        } catch {}
        return states.sort((a, b) => b.timestamp - a.timestamp);
    }

    public async restoreState(hash: string): Promise<void> {
        const state = await this.loadState(hash);
        if (!state) {
            vscode.window.showErrorMessage(`State ${hash} not found`);
            return;
        }
        const workspacePath = this.getWorkspacePath();
        if (!workspacePath) {
            vscode.window.showErrorMessage('No workspace folder found');
            return;
        }
        for (const file of state.files) {
            const filePath = path.join(workspacePath, file.path);
            if (file.status === 'deleted') {
                if (fs.existsSync(filePath)) await fs.promises.unlink(filePath);
            } else {
                const dir = path.dirname(filePath);
                if (!fs.existsSync(dir)) await fs.promises.mkdir(dir, { recursive: true });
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
        for (const file of state.files) {
            await this.diffStateFile(state.hash, file.path);
        }
    }

    public async diffStateFile(stateHash: string, filePathRelative: string): Promise<void> {
        const state = await this.loadState(stateHash);
        if (!state) return;
        const workspacePath = this.getWorkspacePath();
        if (!workspacePath) return;
        const fileEntry = state.files.find(f => f.path === filePathRelative);
        if (!fileEntry) return;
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
        if (!before || !after) return;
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
                i++; j++;
            } else {
                if (i < oldLines.length) { diff += `-${oldLines[i]}\n`; i++; }
                if (j < newLines.length) { diff += `+${newLines[j]}\n`; j++; }
            }
        }
        return diff;
    }
}
