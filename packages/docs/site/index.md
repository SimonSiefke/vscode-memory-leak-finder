---
layout: home
hero:
  name: See what each session leaves behind.
  text: Measure memory, resources, and performance in VS Code.
  tagline: Repeat a real workflow. Inspect what remains. Follow the evidence to its source.
  actions:
    - theme: brand
      text: Start with the overview
      link: /guide/overview
    - theme: alt
      text: Browse all measures
      link: /measures/
features:
  - title: Reproducible sessions
    details: Run named scenarios against a known VS Code build, then repeat the same lifecycle to make retained state visible.
  - title: Many kinds of evidence
    details: Compare heap objects, DOM state, listeners, processes, allocations, profiles, and runtime performance signals.
  - title: Reports stay close to source
    details: Generated charts and diagnostic artifacts accompany the measurements so you can inspect the underlying evidence.
---

## Find your way around

Start with the [project overview](/guide/overview) for the model and vocabulary, then follow the [quick start](/guide/quick-start). The [measure catalog](/measures/) lists every exported measurement family and links to the detailed source guides where they exist.

The [leak categories](/guide/leak-categories) give each common leak pattern a stable code, such as `ML-1` for an event listener leak, with a short example. The [scenario guide](/guide/scenarios) describes the workflows used to exercise VS Code. For current charts and generated reports, visit [reports](/reports).
