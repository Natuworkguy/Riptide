# Picture makers

Riptide makes no picture from words itself. Any program that does can be plugged in, and Fill from words in the
paint tools then fills what is selected with what it makes.

```js
(window.PICTURE_MAKERS ||= []).push({
  name: 'My picture maker',
  // prompt: the words given; picture: the whole picture as a PNG Blob; mask: a PNG Blob, white where it is selected;
  // box: [x, y, w, h], the part to fill; width, height: the whole picture's size
  async make({ prompt, picture, mask, box, width, height }) { return pictureBlob; }
});
```

The maker may give back the part to fill (any size; it is stretched to the box) or the whole picture (the selected
part is taken from it). Either way only what is selected changes, with the selection's soft edge, as one step of
paint that undo takes back.

With no maker plugged in, Fill from words says so, and Fill from around still rebuilds the selection from what is
round it.

Agents with their own picture tool can make the picture elsewhere and pass it in: `paint_pixels` takes a step
`{"do": "fill_with_picture", "picture": <base64 PNG or JPEG>}` (or `"picture_file": <path>` through the MCP server),
covering the selection's box, or stretched to it with `"fit": "stretch"`. `{"do": "fill_from_words", "prompt": ...}`
uses a plugged-in maker.
