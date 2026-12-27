---
title: "The preview URL that outlived its image"
description: "Removing an image leaves one more place to look for the file behind it."
date: "2026-12-27"
tags: ["Browser", "Blob"]
---

A file picker shows a preview. Choose another file and the old image disappears. There’s only ever one `img` on the page.

```js
function show(image, file) {
  image.src = URL.createObjectURL(file)
}
```

After a hundred selections, how many URLs have you created? Try choosing the **same file** twice.

```js
const file = new Blob(['hello'])
const first = URL.createObjectURL(file)
const second = URL.createObjectURL(file)
console.log(first === second) // false

URL.revokeObjectURL(first)
console.log(await (await fetch(second)).text()) // hello
URL.revokeObjectURL(second)
```

![Two different blob URLs point at the same Blob. Revoking the first leaves the second usable.](./images/blob-urls.svg)

Each call creates its own [object URL](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Schemes/blob#memory_management). Changing `image.src` removes the previous value from the element. The browser can still resolve the old URL in the same document if someone saved the string.

## Let the preview own one URL

```js
function previewFor(image) {
  let current

  function clear() {
    if (!current) return
    image.removeAttribute('src')
    URL.revokeObjectURL(current)
    current = undefined
  }

  function show(file) {
    clear()
    current = URL.createObjectURL(file)
    image.src = current
  }

  return { show, clear }
}
```

Create one controller per image. Call `show` for each selection and `clear` when the picker closes. Revoking in the image’s load handler would be too early if the user still wants to open the image in another tab.

A useful test saves the first URL, selects another file and then tries to fetch both. The old URL should fail and the current one should still work.

That test checks the lifetime you control. A count of URLs alone won’t tell you how many bytes you saved. As the two-URL example shows, several URLs can refer to the same data.
