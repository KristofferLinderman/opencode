# Plugin settings in the TUI settings dialog

## Goal

Let TUI plugins add their own rows to the main TUI settings dialog (`packages/tui/src/component/dialog-config.tsx`). Plugin rows look, behave, persist, and search exactly like built-in rows.

## Scope

- In scope: the TypeScript TUI settings dialog and the TUI plugin API (`packages/plugin/src/tui`).
- Out of scope: the GUI (it already has the `SettingsPage` registry in `packages/plugin/src/gui/registries.ts`) and the Rust TUI (`packages/cli-rs`).
- No feature flag: ships directly.

## Storage

- Values live in `tui.json` under a host-owned namespace: `plugin_settings.<pluginId>.<key>`.
- `pluginId` is the plugin's `Definition.id`; `key` is the setting key the plugin registers.
- Config schema: add `plugin_settings: Schema.optional(Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.Unknown)))` to the TUI config `Info`. Values are not validated by the config schema; validation is per setting at read time (see Invalid values).
- Writes go through the same `config.update` path as built-in rows, so the file watcher, write serialization, and live sync are shared.
- An unset key means the setting's `default`. Choosing the default value in the dialog writes it explicitly, the same as built-in rows do today.
- Secrets are not allowed. The plugin docs state that plugin settings are plain text in `tui.json` and often committed to dotfile repos. Plugins keep secrets in `ctx.storage` or environment variables. There is no masked input and no `secret` flag.

## Plugin API

Plugins register settings at runtime inside `setup`:

```ts
define({
  id: "acme",
  setup(ctx) {
    const settings = ctx.settings.register([
      {
        key: "autoFormat",
        title: "Auto format",
        category: "Input",
        description: "Whether prompts are formatted before sending",
        keywords: ["format", "prettier"],
        default: false,
        values: [false, true],
        labels: ["off", "on"],
      },
    ])
    createEffect(() => {
      settings.get("autoFormat") // reactive
    })
  },
})
```

- `ctx.settings.register(defs)` returns a handle with:
  - `get(key)`: reactive accessor for the raw stored value, or the default when unset. Reading it inside a Solid effect or JSX re-runs on every change, including hand edits to `tui.json`, exactly like built-in settings read through `config.data`.
  - `set(key, value)`: writes through `config.update`, for plugins that change their own settings (for example from a command).
  - a disposer that removes the rows. Registrations are also removed automatically on plugin cleanup and hot reload.
- `ctx.settings.get(key)` and `ctx.settings.set(key, value)` also work outside a handle, scoped to the calling plugin's id.
- There is no `onChange` callback. Plugins react to changes with their own effects, the same pattern built-in settings use (for example `createEffect(() => { renderer.useMouse = config.data.mouse })` in `packages/tui/src/app.tsx`).
- Registering at runtime allows dynamic choices (for example `values` built from server data) and conditional rows (for example only when a binary exists). To change a row, dispose its registration and register it again.

### Setting definition

Fields shared by every kind:

- `key` (required): unique within the plugin.
- `title` (required): row title.
- `category` (required): any string. It can join a built-in category (Appearance, Session, Tabs, Diffs, Input, Alerts, Terminal, Debug) or create a new one. New categories are listed after the built-in ones and before Debug.
- `description` (required): shown below the list while the row is selected, the same as built-in rows.
- `keywords` (optional): extra search terms.
- `default` (required).

Kinds, mirroring the built-in `Setting` type:

1. **Enum or toggle**: `values` plus optional `labels`. ←/→ cycles through them, and so does Enter.
2. **Number stepper**: `step`, `min`, `max`, and an optional `format(value) => string`. ←/→ steps.
3. **Custom action**: `open() => Promise<value | undefined> | value | undefined` (the plugin already holds its context). Enter runs it, and the plugin can use `ctx.ui.dialog.select`, `prompt` and so on. Returning a value makes the host write it; returning `undefined` writes nothing. When the plugin's dialog closes, the host reopens the settings dialog with the row selected, the same as the built-in Theme row.
4. **Free text** (new to the dialog): `text: true` plus an optional `validate(value) => string | undefined` and an optional `placeholder`. Enter opens the host prompt dialog with the current value. If `validate` returns an error message, the prompt shows it inline and the value is not saved. Submitting an empty value removes the stored value, so the default applies again; the prompt says so. There is no separate reset action.

Exactly one kind per def. A def with more than one kind, or with none, is rejected (see Duplicates and errors).

## Dialog behavior

- Plugin rows merge into the same list as built-in rows, grouped by category and searchable by title, category, description and keywords.
- Plugins load asynchronously, so rows appear live as plugins register, including while the dialog is open. The current selection stays on the same row (by identity, not index). There is no loading row.
- When a plugin unregisters (disposed, hot reload), its rows disappear live. If the selected row disappears, selection moves to the next row.
- The display value uses `labels` or `format` like built-in rows. Free-text values are shown truncated to the row width.

## Invalid values

A value is invalid when it does not match its def: not in `values`, outside `min`/`max` or not a number, not a string for free text, or failing `validate`. Custom-action rows are never judged invalid by the host.

- `get(key)` passes the raw stored value through unchanged. Plugins handle invalid input themselves.
- The row shows the raw value (JSON-stringified when it is not a string) with an "invalid" marker in `text.feedback.error`: under new designs an "invalid" label before the value, otherwise `<value> (invalid)` in the error colour. ←/→ or Enter replaces it with a valid value: for an enum, the first value; for a number, clamped and snapped to the nearest step; for free text, the prompt opens with the raw value.
- When the settings dialog opens and any registered plugin setting is invalid, a warning toast says how many are invalid and names the first one, for example "2 plugin settings are invalid: Acme › Auto format".
- The invalid marker is validation status, so it uses `text.feedback.error`; no new theme token was added.

## Duplicates and errors

- A key registered twice by the same plugin: the first registration wins, the duplicate is skipped, and a warning is logged with the plugin id and key.
- Two plugins cannot be loaded under the same id (the plugin provider keys registrations by id), so a namespace always has a single owner.
- A malformed def (no kind, several kinds, missing required fields) is skipped and logged. `register` does not throw, so the plugin keeps running.

## Pruning orphaned values

- `plugin_settings.<id>` is deleted automatically when the plugin is removed from the configured plugin list (uninstalled).
- Values are not pruned when a plugin is disabled, when it fails to load or to run setup, or when a loaded plugin stops registering a key. Those values stay until the plugin is uninstalled.
- Implementation: the config's `plugins` list is keyed by package or path, while `plugin_settings` is keyed by `Definition.id`. After each plugin reconciliation the host records, in TUI storage (`plugin-settings.json`, not `tui.json`), which `tui.json` entry each plugin id was loaded from. It deletes `plugin_settings.<id>` only when that recorded entry is no longer in `plugins` and no other source (project directory discovery, server plugin list, built-ins) still provides the id. Pruning waits until the server's plugin list has loaded once. Ids with no recorded entry (project-directory plugins, server plugins, built-ins, plugins that never loaded) are never pruned.
- Pruning is one `config.update` write and is logged.

## Tests

Read the `tui-tests` and `unit-tests` skills first.

- A TUI story under `packages/tui/src/feature-plugins/system/storybook`, registered in `index.tsx`. A fake plugin registers one row of each kind, a row in a new category, a row joining a built-in category, and a row whose value is preset to something invalid. Story keys can register and unregister rows live (to exercise late rows) and reset the fixture. The bindings are listed in `StoryFooter`.
- Unit tests:
  - value resolution: unset gives the default, set gives the raw value, and an invalid value passes through
  - the invalid check for each kind, and how ←/→ or Enter replaces an invalid value
  - duplicate and malformed defs are skipped and logged
  - registrations are disposed on plugin cleanup
  - pruning: an uninstalled plugin is pruned; disabled, failed, unmapped and built-in plugins are kept
  - free-text `validate` blocks saving
  - selection stays on the same row when rows are added or removed live

## Docs

- Plugin API docs: `ctx.settings`, every setting kind, the reactive-read pattern, the no-secrets rule, and the storage location `plugin_settings.<id>.<key>`.

## Implementation notes

- Plugin API types: `/Users/kristoffer/Code/Web/opencode/packages/plugin/src/tui/context.ts` (`Setting`, `Settings`, `SettingsRegistration`, `SettingValue`).
- Host rules (shape checks, validity, display, ←/→ value, draft writes, uninstall detection): `/Users/kristoffer/Code/Web/opencode/packages/tui/src/plugin/settings.ts`.
- `ctx.settings`: `/Users/kristoffer/Code/Web/opencode/packages/tui/src/plugin/api.tsx`. Registry and pruning: `/Users/kristoffer/Code/Web/opencode/packages/tui/src/plugin/context.tsx`.
- Dialog: `/Users/kristoffer/Code/Web/opencode/packages/tui/src/component/dialog-config.tsx` (rows keyed by id, so selection survives live rows). `ConfigScope` in `/Users/kristoffer/Code/Web/opencode/packages/tui/src/config/index.tsx` keeps the dialog's config when it reopens itself.
- Story: `OPENCODE_STORY=plugin-settings`; saves stay in an in-memory config, and a late row registers 1.5s after the dialog opens (the search field takes typed keys).
- Not covered: plugin rows are not listed in the command palette's per-setting entries.
