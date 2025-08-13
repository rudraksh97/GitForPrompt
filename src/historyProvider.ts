import * as vscode from 'vscode';
import { StateManager, ProjectState } from './stateManager';

export class HistoryProvider implements vscode.TreeDataProvider<HistoryItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<HistoryItem | undefined | null | void> = new vscode.EventEmitter<HistoryItem | undefined | null | void>();
    readonly onDidChangeTreeData: vscode.Event<HistoryItem | undefined | null | void> = this._onDidChangeTreeData.event;

    constructor(private stateManager: StateManager) {}

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: HistoryItem): vscode.TreeItem {
        return element;
    }

    async getChildren(element?: HistoryItem): Promise<HistoryItem[]> {
        if (!element) {
            return this.getRootItems();
        } else if (element.type === 'prompt-group') {
            const promptGroup = element as PromptGroupItem;
            // Under a prompt group, show two sections: Files changed (delta) and All files changed (since last commit)
            return [
                new SectionItem('Files changed', 'files-changed-section', promptGroup.beforeState, promptGroup.afterState),
                new SectionItem('All files changed', 'all-files-changed-section', promptGroup.beforeState, promptGroup.afterState)
            ];
        } else if (element.type === 'files-changed-section') {
            const section = element as SectionItem;
            const deltas = this.stateManager.computePromptDelta(section.beforeState, section.afterState);
            return deltas.map(d => new PromptDeltaFileItem(d.path, section.beforeState.hash, section.afterState.hash, d.status));
        } else if (element.type === 'all-files-changed-section') {
            const section = element as SectionItem;
            // Use after state's snapshot as the representation of all files changed since last commit
            return section.afterState.files.map(f => new StateFileItem(f.path, section.afterState.hash, f.status));
        } else if (element.type === 'state') {
            const stateItem = element as StateItem;
            return stateItem.state.files.map(file => new StateFileItem(file.path, stateItem.state.hash, file.status));
        }

        return [];
    }

    private async getRootItems(): Promise<HistoryItem[]> {
        const states = await this.stateManager.getAllStates();
        const promptGroups = new Map<string, ProjectState[]>();

        for (const state of states) {
            const prompt = state.prompt || 'Unknown Prompt';
            if (!promptGroups.has(prompt)) {
                promptGroups.set(prompt, []);
            }
            promptGroups.get(prompt)!.push(state);
        }

        const items: HistoryItem[] = [];
        for (const [prompt, promptStates] of promptGroups) {
            const beforeState = promptStates.find(s => s.isBeforePrompt);
            const afterState = promptStates.find(s => !s.isBeforePrompt);
            if (beforeState && afterState) {
                items.push(new PromptGroupItem(prompt, beforeState, afterState));
            }
        }

        return items;
    }

    public getRootItem(): vscode.TreeItem {
        return new vscode.TreeItem('AI Changes History', vscode.TreeItemCollapsibleState.Collapsed);
    }
}

export abstract class HistoryItem extends vscode.TreeItem {
    abstract readonly type: string;
}

export class PromptGroupItem extends HistoryItem {
    readonly type = 'prompt-group';
    readonly collapsibleState = vscode.TreeItemCollapsibleState.Collapsed;

    constructor(
        public readonly prompt: string,
        public readonly beforeState: ProjectState,
        public readonly afterState: ProjectState
    ) {
        super(prompt, vscode.TreeItemCollapsibleState.Collapsed);
        this.tooltip = prompt;
        this.description = `${beforeState.hash} → ${afterState.hash}`;
        this.iconPath = new vscode.ThemeIcon('git-commit');
    }
}

export class SectionItem extends HistoryItem {
    readonly type: 'files-changed-section' | 'all-files-changed-section';

    constructor(
        public readonly labelText: string,
        sectionType: 'files-changed-section' | 'all-files-changed-section',
        public readonly beforeState: ProjectState,
        public readonly afterState: ProjectState
    ) {
        super(labelText, vscode.TreeItemCollapsibleState.Collapsed);
        this.type = sectionType;
        this.iconPath = new vscode.ThemeIcon(sectionType === 'files-changed-section' ? 'diff' : 'list-selection');
        this.description = sectionType === 'files-changed-section' ? 'Prompt changes' : 'Since last commit';
        this.contextValue = sectionType;
    }
}

export class StateItem extends HistoryItem {
    readonly type = 'state';
    readonly collapsibleState = vscode.TreeItemCollapsibleState.Collapsed;

    constructor(
        public readonly state: ProjectState,
        public readonly label?: string
    ) {
        super(label || `State ${state.hash}`, vscode.TreeItemCollapsibleState.Collapsed);
        this.tooltip = `State ${state.hash} - ${new Date(state.timestamp).toLocaleString()}`;
        this.description = state.isBeforePrompt ? 'Before' : 'After';
        this.iconPath = new vscode.ThemeIcon(state.isBeforePrompt ? 'circle-outline' : 'circle');
        this.contextValue = 'state';
        this.command = {
            command: 'gitForPrompt.diffState',
            title: 'Diff State',
            arguments: [state.hash]
        };
    }
}

export class StateFileItem extends HistoryItem {
    readonly type = 'state-file';
    readonly collapsibleState = vscode.TreeItemCollapsibleState.None;

    constructor(
        public readonly filePath: string,
        public readonly stateHash: string,
        public readonly status: 'modified' | 'added' | 'deleted'
    ) {
        super(filePath, vscode.TreeItemCollapsibleState.None);
        this.tooltip = `${filePath} (${status})`;
        this.description = status;
        this.iconPath = iconForStatus(status);
        this.contextValue = 'state-file';
        this.command = {
            command: 'gitForPrompt.diffStateFile',
            title: 'Diff File (state vs current)',
            arguments: [stateHash, filePath]
        };
    }
}

export class PromptDeltaFileItem extends HistoryItem {
    readonly type = 'prompt-delta-file';
    readonly collapsibleState = vscode.TreeItemCollapsibleState.None;

    constructor(
        public readonly filePath: string,
        public readonly beforeHash: string,
        public readonly afterHash: string,
        public readonly status: 'modified' | 'added' | 'deleted'
    ) {
        super(filePath, vscode.TreeItemCollapsibleState.None);
        this.tooltip = `${filePath} (${status})`;
        this.description = `prompt ${status}`;
        this.iconPath = iconForStatus(status);
        this.contextValue = 'prompt-delta-file';
        this.command = {
            command: 'gitForPrompt.diffPromptFile',
            title: 'Diff File (before ↔ after)',
            arguments: [beforeHash, afterHash, filePath]
        };
    }
}

function iconForStatus(status: string): vscode.ThemeIcon {
    switch (status) {
        case 'modified':
            return new vscode.ThemeIcon('pencil');
        case 'added':
            return new vscode.ThemeIcon('add');
        case 'deleted':
            return new vscode.ThemeIcon('trash');
        default:
            return new vscode.ThemeIcon('file');
    }
}
