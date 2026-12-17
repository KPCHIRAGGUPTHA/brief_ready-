# Reply-loop test cases (R01–R05)

Each case has a client request (`request.txt`), the client's later reply (`reply.txt`) and what has to happen (`expected.json`):
- `moveToConfirmed`: the decisions the reply settles. In v2 they must be Confirmed, with a quote found in the reply.
- `mustNotConfirm`: decisions that must not be Confirmed in v2.
- `changedConfirmed`: decisions that were already Confirmed and must now quote this text from the reply (the latest message wins).

The cases were written by hand (by Claude, the AI assistant that writes the code) and committed **before** `npm run eval:reply` was first run.
- R01 is the "done when" case from ROUND3.md.
- R02 covers prompt injection and replies that only sound like answers.
- R03 covers a reply that contradicts the request.
- R04 covers a bare "yes".
- R05 covers a partial answer.
