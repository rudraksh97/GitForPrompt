# Git for Prompt Extension Demo

This demo shows how the Git for Prompt extension works in practice.

## How to Test the Extension

1. **Install Dependencies and Compile**
   ```bash
   npm install
   npm run compile
   ```

2. **Run in Extension Development Host**
   - Open this project in VSCode/Cursor
   - Press `F5` to run the extension in a new Extension Development Host window
   - The extension will be loaded and active

3. **Test the Extension**
   - In the new window, you'll see a "Git for Prompt" icon in the activity bar
   - Click on it to open the AI Changes History view
   - The view will show "No AI changes yet" initially

4. **Simulate AI Activity**
   - Create a new file called `test.txt` with some content
   - Save the file (this should trigger state capture)
   - Make some changes to the file
   - Save again
   - Check the AI Changes History view to see captured states

5. **Test Commands**
   - Open Command Palette (`Cmd+Shift+P` on Mac, `Ctrl+Shift+P` on Windows/Linux)
   - Type "Git for Prompt" to see available commands
   - Try "Show AI Changes History" command

## Expected Behavior

- **Automatic State Capture**: The extension should automatically detect file changes and capture states
- **History View**: Shows all captured states with before/after information
- **State Restoration**: Right-click on states to restore previous versions
- **Diff Viewing**: Click on states to see differences

## Troubleshooting

If the extension doesn't work as expected:

1. Check the Developer Console for error messages
2. Ensure you're in a git repository
3. Verify the extension is activated (check the status bar)
4. Try reloading the window (`Cmd+Shift+P` → "Developer: Reload Window")

## Features Demonstrated

- ✅ Automatic state capture
- ✅ Git-like interface
- ✅ State restoration
- ✅ Diff viewing
- ✅ File change tracking
- ✅ Prompt detection
- ✅ History management
