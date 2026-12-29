// The permissions a plugin can ask for, as the app knows them (PluginPermissions.kt). A test compares the two when
// the app's source is beside this repository. The order is the app's.
const none = (title, more = {}) => ({ title, kind: 'none', ...more })
const choice = (title, choices, more = {}) => ({ title, kind: 'choice', choices, ...more })
const list = (title, more = {}) => ({ title, kind: 'list', ...more })
const sections = (title, more = {}) => ({ title, kind: 'sections', ...more })
const always = { alwaysStrong: true }
const wide = (word) => ({ strongChoices: [word] })

// The sections of a settings backup, which the settings permissions can be limited to (SettingsBackup.kt).
export const SETTINGS_SECTIONS = [
  'appearance', 'editor', 'tweaks', 'autosave', 'large_files', 'keys', 'explorer_view', 'explorer', 'explorer_apk', 'snippets', 'lsp', 'remote_dev', 'remote', 'terminal', 'updates', 'hosting', 'assistant', 'settings_sync', 'git',
]

export const PERMISSIONS = {
  'editor.read': choice('Read open files', ['active', 'open'], wide('open')),
  'editor.edit': choice('Change open files', ['active', 'open'], wide('open')),
  'editor.events': choice('Follow what happens in the editor', ['active', 'open'], wide('open')),
  'editor.intercept': none('Stop or change actions before they happen', always),
  'editor.navigate': none('Open files and move around'),
  'editor.decorate': choice('Mark up open files', ['active', 'open']),
  'editor.complete': list('Suggest words and explain names'),
  'fs.read': choice('Read files', ['project']),
  'fs.write': choice('Change files', ['project']),
  'terminal.run': list('Run commands', always),
  'net.fetch': list('Use the internet', always),
  'clipboard.read': none('Read the clipboard', always),
  'clipboard.write': none('Copy text'),
  'git.read': none('Read the Git history'),
  'git.write': choice('Commit and push', ['commit', 'push'], always),
  secrets: none('Keep secrets'),
  'notifications.post': none('Show notifications'),
  'audio.play': none('Play sounds'),
  'audio.record': none('Record audio', always),
  'ui.screens': none('Change every screen', always),
  'assistant.extend': none('Teach the assistant', always),
  'ui.commands': none('Add commands'),
  'ui.panels': none('Add panels and screens'),
  'ui.webview': none('Show web pages', always),
  'ui.keys': none('Add key row buttons'),
  'ui.status': none('Add status items'),
  'ui.theme': none('Change colors'),
  'settings.read': sections("Read the app's settings"),
  'settings.write': sections("Change the app's settings", always),
  'config.snippets': none('Add snippets'),
  'config.tasks': none('Add project tasks', always),
  'config.lsp': none('Add language servers', always),
  'app.override': none('Replace what the app does', always),
}

// editor.complete is strong at any scope in the app (it carries a warning but no alwaysStrong), so it is not listed
// here; the app decides with `isStrong`, which is `alwaysStrong`, a wide choice, or a list that holds "*".
export const isStrong = (def, scope) =>
  Boolean(def.alwaysStrong) || scope.some((s) => def.strongChoices?.includes(s)) || (def.kind === 'list' && scope.includes('*'))
