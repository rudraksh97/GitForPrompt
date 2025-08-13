import * as assert from 'assert';
import * as vscode from 'vscode';
import { suite, test } from 'mocha';

suite('Extension Test Suite', () => {
  vscode.window.showInformationMessage('Start all tests.');

  test('Extension should be present', () => {
    assert.ok(vscode.extensions.getExtension('git-for-prompt'));
  });

  test('Should activate', async () => {
    const ext = vscode.extensions.getExtension('git-for-prompt');
    if (ext) {
      await ext.activate();
      assert.ok(ext.isActive);
    }
  });
});
