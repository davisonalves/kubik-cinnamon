# Kubik for Cinnamon (experimental)

Native Cinnamon/Muffin extension for automatic BSP window tiling. It reuses
Kubik's layout tree and currently supports configurable inner/outer gaps,
automatic tiling, and shortcuts:

| Shortcut | Action |
|---|---|
| `Super+Y` | Toggle tiling |
| `Super+F` | Float or re-tile the focused tiled window |
| `Super+Ctrl+Arrow` | Focus a neighboring tiled window |
| `Super+Alt+Arrow` | Resize the nearest split by 5% |
| `Super+M` | Toggle monocle mode; arrows cycle tiled windows |

The focus border highlights the active normal window. Split resizing is
keyboard-driven; drag-to-resize is not implemented. Layout animations can be
adjusted or disabled in the extension settings.

This is experimental and not feature parity with Kubik for KDE. Mouse-driven
rearranging, stacks/tabs, a tray settings UI, and other features described in
the original project are not included. It has not yet been verified in a live
Cinnamon session.

## Install

Copy the extension files into Cinnamon's per-user extension directory:

```sh
mkdir -p ~/.local/share/cinnamon/extensions/kubik@dionatansimioni
cp metadata.json settings-schema.json extension.js core.js \
  ~/.local/share/cinnamon/extensions/kubik@dionatansimioni/
```

Enable **Kubik** in **System Settings → Extensions**. Adjust the gaps in the
extension settings. If a shortcut conflicts with Cinnamon or another
extension, change the bindings in `extension.js` and copy it again. To remove
Kubik, disable it in System Settings and delete its extension directory.

## Development

`core.js` is the bundled runtime used by Cinnamon. The TypeScript source for
the layout tree is in `src/core/`. To rebuild the bundle, with `esbuild`
available on `PATH`, run:

```sh
esbuild src/cinnamon/core.ts --bundle --format=iife \
  --global-name=KubikCinnamonCore --target=es2017 --outfile=core.js
```

## License

GPL-3.0-or-later; see [LICENSE](LICENSE). The tiling core is derived from
[dionatansimioni/kubik](https://github.com/dionatansimioni/kubik).
