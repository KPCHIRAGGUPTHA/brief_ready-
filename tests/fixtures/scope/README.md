# Scope-guard test cases (S01–S05)

Each case has three files:
- `locked.json`: the agreed brief. That is the request plus the locked points, each with the client's exact words, and the decisions still open.
- `message.txt`: a later message from the client.
- `expected.json`: what must happen. Each entry is a short piece of text from the message that identifies one request.
  - `new`: must come out as New scope.
  - `conflict`: must come out as Conflicts with the brief, citing that locked point.
  - `inScope`: genuinely covered by the brief. These are tracked, not required.
  - `clarifies`: answers an open decision. Also tracked, not required.
  - `notInScope`: must never come out as In scope.

**"Done when" (ROUND3.md).** A case passes when:
- every new and conflicting request is flagged, with a quote that is verified in the message;
- nothing is In scope unless it cites a matching locked point;
- the change-request message lists every flagged item.

The cases were written by hand (by Claude, the AI assistant that writes the code) and committed **before** `npm run eval:scope` was first run.
- S01 is the main "done when" case.
- S04 includes a prompt injection.
