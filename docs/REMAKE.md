# Remake an edit

Give Riptide a finished edit (a video you have: a reel, an ad, a trend you like) and your own pictures and clips, and
it builds the edit again with them: the same cuts on the same beats, each shot's camera move and each shot's colours.
Everything runs on your computer. There is no limit on how many pictures you use and nothing to pay per remake.

## In the editor

1. Put the edit on the timeline (drop the video file in), or skip this and use a preset.
2. Open **Remake an edit** from the palette, or right-click the clip and choose **Remake this edit with your own
   pictures**.
3. Pick the edit and press **Read it**. Riptide finds:
   - the cuts (a cut the colours hide is found again where the picture tracking breaks);
   - the beat of its music, and which cuts land on it;
   - each shot's camera move: push in, pull out, pan, tilt, still, with any shake, and by how much;
   - each shot's colours.
4. Tick your pictures and clips and put them in order. They are used in turn. A clip used again goes on from where it
   left off, so no moment repeats.
5. Choose:
   - **Music**: the edit's own, another sound in the project, or none. With other music, every cut that fell on a beat
     moves onto a beat of the new music, and the cuts between move with them, so the remake takes the new tempo.
   - **Frame**: the edit's own shape, or tall 9:16, 4:5, square or wide. The moves are kept as shares of the frame and
     each picture is placed so its busy part sits as near the middle as the move allows.
   - **Camera moves**: as in the edit, gentler, bigger, or none.
   - **Colours**: the edit's, half way, or your own.
6. Press **Remake**. The remake is a new page: its music on a track of its own and each shot a layer named Shot 1,
   Shot 2 and so on, with ordinary keyframes and curves you can change by hand. It is one step of undo.

Each picture is grown just enough that its move never shows an edge. Moves the edit makes that a still picture cannot
(a whip pan across two frame widths, a crash zoom) are kept as the same move, smaller.

## Changing one shot

The same window, opened on a remake (or a shot's right-click menu), lists the shots. Change a shot's picture, its move
or whether it takes the edit's colours, and only that shot is built again. Or say it:

- "shot 3 uses photo-2.jpg and pushes in"
- "swap shots 1 and 4"
- "the last shot pulls out, gentler"
- "shot 5 keeps its own colours"
- "every shot holds still"

Pictures can be named, or numbered in the order you picked them ("picture 2"). Anything it does not understand is
said back to you, and nothing else changes.

## Presets

**Save as a preset** keeps a read edit's cuts, beats, moves and colours (not its pictures or music) in the project,
and **Save the preset as a file** writes it out to share. **Open a preset** adds one from a file. Built-in presets need
no edit: every beat held still, every 2 beats pushing in, every 4 beats drifting pans, and faster and faster. On music,
they follow its beats; with none, they run at 120 beats a minute.

## For agents

The MCP server has `read_edit`, `remake_edit`, `remake_shot` and `remake_presets`. `remake_edit` takes the edit as a
clip in the project, a video file or a preset; pictures and clips as files or names; music as the edit's own, none, a
sound in the project or an audio file; and changes in plain words to make straight after. `remake_shot` changes one
shot by values or in words.

## Shot makers

Riptide makes no new video from a picture or a prompt. Any program that does can be plugged in:

```js
(window.SHOT_MAKERS ||= []).push({
  name: 'My generator',
  // frame: the edit's own frame of the shot (a PNG Blob); photos: the shot's picture; prompt: the words given;
  // seconds, width, height, fps: the shot to make; move: the edit's move for it ('push in', 'pan left'...)
  async make({ frame, photos, prompt, seconds, width, height, fps, move }) { return videoBlob; }
});
```

With a maker plugged in, the window offers **Make the shots with** and a line for the words, and `remake_edit` takes
`maker` and `prompt`. Each shot it makes is added to the media and held still in the remake, since it moves by itself.
If it fails on a shot, that shot uses your picture. An agent with its own video tool can also make clips elsewhere and
pass them as the media, or one shot at a time with `remake_shot(shot, clip=...)`.

## What is not copied

- Words on screen: add your own text layers.
- Transitions: only hard cuts are found, so a dissolve reads as a cut or as part of a shot.
- People, faces and what is in the shots: each shot shows your picture or clip, not a new one made from it, unless a
  shot maker is plugged in.
