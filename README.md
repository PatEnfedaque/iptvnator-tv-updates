# IPTVnator TV self-updates (Samsung)

Unofficial. Builds each new [IPTVnator](https://github.com/4gray/iptvnator) release and lets
IPTVnator TV on a Samsung TV update itself.

- **GitHub job** (`.github/workflows/publish.yml`): checks daily for a new release, builds it and
  replaces the `tv-updates` branch with the result. Start it by hand with `gh workflow run publish.yml`;
  add `-f ref=master` for the newest development version.
- **Updater** (`loader/update-loader.js`): 15 seconds after the app opens, and every 6 hours while it
  is open, looks for an update. A new one is checked against its SHA-256, saved on the TV and used the
  next time the app starts.
- **Installer** (`install-tv.sh`): builds, signs and installs the app with the updater. Needed once,
  and again if a release changes the app's page or permissions. The TV then shows a message.

An update that leaves the screen empty, or freezes three times, is dropped and the last working version
starts instead. This cannot undo changes a version made to saved data, or notice other bugs.

The repository must be public. Never add your Samsung certificate or its password: nothing here needs them.
