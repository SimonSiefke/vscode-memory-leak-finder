---
title: "Why unref() didn’t stop my timer"
description: "A command can exit cleanly while the same code keeps an old session alive in a server."
date: "2026-12-27"
tags: ["Node.js", "Timers"]
---

This program schedules a message once a second. Run it as a Node.js script and you’ll probably never see the message.

```js
const timer = setInterval(() => console.log('tick'), 1000)
timer.unref()
```

It’s tempting to use a clean exit as a test for timer cleanup. Add one line to the end of the file.

```js
setTimeout(() => console.log('done'), 2500)
```

Now you can see the ticks. The extra timeout has nothing to do with the interval. It just gives the interval a chance to run.

![An unreferenced interval can tick while other work keeps Node running. Clearing the interval prevents those ticks.](./images/unref.svg)

## Give it a session

Imagine a development server that checks the health of each connected client. Every time a browser reconnects, it starts a new check.

```js
function watch(session) {
  const timer = setInterval(() => session.ping(), 1000)
  timer.unref()
  return () => clearInterval(timer)
}
```

[unref](https://nodejs.org/api/timers.html#timeoutunref) lets Node exit if nothing else is keeping its event loop alive. A listening server can stay up for weeks. During that time the callback still has access to `session`, even after the client disconnects.

Call the returned function on disconnect. If you also replace sessions while connected, call it before installing the replacement.

## Test it without exiting

Keep one healthy session connected. Open and close a second one five times. Give the sessions different IDs and count pings by ID over the next few ticks.

The healthy client is the control. If every count is zero the test may simply have stopped the clock. If the healthy one keeps ticking and the retired ones stay quiet, you’ve tested what matters while the server is still doing its job.
