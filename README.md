# Git for Prompt

A VSCode/Cursor extension that automatically tracks your project's evolving state after every AI prompt or edit, providing a familiar git-like interface for managing AI-generated changes.

## Features

- **Automatic State Tracking**: Captures project state before and after AI prompts
- **Git-like Interface**: Familiar versioning experience for developers
- **Smart Prompt Detection**: Automatically detects when you're working with AI
- **State Restoration**: Restore your project to any previous state
- **Diff Viewing**: Compare changes between different states
- **File-level Tracking**: See exactly which files were modified, added, or deleted

## How It Works

1. **Before Prompt**: When you start typing an AI prompt, the extension automatically captures the current state of your project
2. **After Prompt**: When the AI completes its work, another state is captured
3. **State Management**: Each state gets a unique hash (similar to git commits)
4. **History View**: Browse through all your AI interactions and their resulting changes
5. **Restore & Diff**: Restore previous states or view differences between states

## Installation

### From Source

1. Clone this repository
2. Install dependencies:
   ```bash
   npm install
   ```
3. Compile the extension:
   ```bash
   npm run compile
   ```
4. Press `F5` in VSCode to run the extension in a new Extension Development Host window

### Building for Distribution

1. Install `vsce` globally:
   ```bash
   npm install -g vsce
   ```
2. Package the extension:
   ```bash
   vsce package
   ```
3. Install the generated `.vsix` file in VSCode

## Usage

### Viewing AI Changes History

1. Open the "Git for Prompt" view in the activity bar
2. Browse through your AI interactions grouped by prompt
3. Expand each prompt to see before/after states
4. Click on states to see which files were changed

### Restoring a Previous State

1. Right-click on any state in the history view
2. Select "Restore Project State"
3. Your project will be restored to that exact state

### Viewing Differences

1. Click on any state in the history view
2. The extension will automatically show diffs for changed files
3. Compare what changed between states

### Manual State Capture

You can also manually capture states using the command palette:
- `Git for Prompt: Show AI Changes History`
- `Git for Prompt: Restore Project State`
- `Git for Prompt: Diff Project State`

## Configuration

The extension automatically:
- Detects AI-related documents (chat, prompts, etc.)
- Captures states when you start typing prompts
- Monitors file changes and saves
- Groups related states by prompt

## Requirements

- VSCode 1.74.0 or higher
- Git repository (for tracking changes since last commit)
- Node.js 16.x or higher (for development)

## Development

### Project Structure

```
src/
├── extension.ts          # Main extension entry point
├── stateManager.ts       # Handles state capture and restoration
├── historyProvider.ts    # Provides the tree view
└── promptWatcher.ts      # Monitors for AI prompts
```

### Key Components

- **StateManager**: Core logic for capturing, storing, and restoring project states
- **HistoryProvider**: Tree view provider for displaying AI changes history
- **PromptWatcher**: Monitors user activity to detect AI prompts automatically

### Building

```bash
npm run compile        # Compile TypeScript
npm run watch         # Watch for changes
npm run lint          # Run ESLint
```

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## License

MIT License - see LICENSE file for details

## Support

If you encounter any issues or have questions:
1. Check the [Issues](https://github.com/yourusername/git-for-prompt/issues) page
2. Create a new issue with detailed information
3. Include VSCode version and extension version

## Roadmap

- [ ] Support for multiple AI providers
- [ ] Integration with git branches
- [ ] Export/import of state history
- [ ] Custom state capture triggers
- [ ] State tagging and organization
- [ ] Performance optimizations for large projects
