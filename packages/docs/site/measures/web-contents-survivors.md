# WebContents survivors

```sh
node packages/cli/bin/test.js --measure-node --measure web-contents-survivors --only '^integrated-browser-close-during-creation.ts' --enable-extensions --run-skipped-tests-anyway --check-leaks --runs 3
```

The main process records new Electron WebContents during the measured runs. Each run samples the live count. After the last run, IDs present at both 250 ms and 1 s are survivors. The report separates destroyed instances, late arrivals and missing destruction events. Rows include the creation interval (null for arrivals after the last run), lifetime in milliseconds, type and most recently observed owner window. The tracker keeps weak references for cleanup and records no URLs or titles.

Baseline contents, including previously created reusable views, and recognized DevTools pages are excluded. Use a warm-up with `--measure-after` if a scenario creates a reusable view on its first run. A survivor can also be a deliberately open tab or a newly created pool entry. Compare repeated cycles before inferring a leak.
