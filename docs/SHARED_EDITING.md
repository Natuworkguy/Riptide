# Working together in Riptide

1. Save your project locally. Open the command palette and choose **Work together…**, enter your name, then choose **Share this project**.
2. Copy the invite to a person who is authorized to access your Riptide server. Open an invite in a new browser tab to leave the current project untouched. The invite grants edit access, so keep it private. A shared room is in-memory; save the editor project to preserve your work.
3. Work independently. You can see other participants' colored canvas pointers and selected layers. Each participant can open the same world and orbit/pan their own viewing camera; moving it does not change the others' cameras. Editing a film camera or world geometry intentionally changes the shared scene.
4. Every shared edit carries the revision it was made against. A conflicting edit is refused; the current editor becomes a local draft. Save it separately, then rejoin from the invite. Do not assume it was merged. A disconnect while an edit is being confirmed likewise preserves the local copy rather than blindly retrying. This first implementation conservatively rejects concurrent edits even on separate layers, rather than performing automatic rebases.

## Share one participant's editor with MCP

Click the participant dots next to the project name, select **Enable for this window** under MCP editing. This generates a separate private code, scoped to the current room and window. Copy it for your agent; never give an untrusted third party the code or invite link. Enable requires a secure origin (HTTPS or localhost). Disabling or leaving revokes it. It is not kept across reloads.

The agent calls `list_windows` to see exact IDs and shared routing information. It then calls `shared_project`:

```json
{
  "window": "<exact window ID>",
  "room": "<room ID>",
  "page": "<sequence/page ID>",
  "revision": 1,
  "grant": "<private MCP code>",
  "operation": "get_project",
  "args": {}
}
```

For an edit, set e.g. `operation: "add_layer"` with `args: {"type":"text","name":"Title","props":{"text":"Hello"}}`.
Use the new revision returned by the edit. If another participant changes the project, inspect its new revision before deciding whether to retry. A stale edit is never silently reapplied. The initial safe set covers project/layer inspection, add/update/delete layers, keyframes and worlds. Other tools are unavailable in shared windows. Local projects retain the ordinary MCP workflow.

## Verification

Run `python tests/rooms_test.py` for revision, membership, presence and race tests.
Start a disposable Riptide server on localhost with a test token, then run the Chromium/MCP integration test (never point this test at a real user's project):

```bash
RIPTIDE_URL=http://127.0.0.1:5205 RIPTIDE_TOKEN=disposable-test-token RIPTIDE_CHROMIUM=/path/to/chromium python tests/shared_session_smoke.py
```

It launches two independent browser contexts, joins a disposable room, checks shared state, exercises the actual MCP stdio protocol and verifies wrong codes, stale revisions, revocation, server authentication, and member credentials. Run `python tests/shared_conflict_draft_smoke.py` against the same disposable server/environment for the isolated editor conflict and Save-As draft regression.

Set `RIPTIDE_TEST_3D=1` to additionally check two actual 3D scene viewports, with a capable GPU/browser renderer. The ordinary integration test avoids expensive software WebGL.
