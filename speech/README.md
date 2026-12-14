# CongoLingo Speech Lab

Use the Mac launcher `Connect-Modal.command` to sign into the intended Modal workspace. It keeps the CLI credentials outside this repository. Check credits and spending controls in that workspace before choosing DEPLOY. No always-on GPU is requested. One L4 can run at a time, with a 30-second idle window. That limit is not a spending cap. Cold starts, retries and the model cache can consume credits. The first request downloads about 30 GiB and may time out. Check the Modal logs before retrying.

In Modal, create a dedicated proxy token under Settings → Proxy Auth Tokens and select the Modal environment where the app is deployed. Set these variables privately on the Railway Studio service and deploy the Studio changes together.

- `SPEECH_MODAL_URL` is the HTTPS modal.run URL printed by deploy.
- `SPEECH_MODAL_KEY` and `SPEECH_MODAL_SECRET` are the proxy token pair. Never put personal CLI credentials in Studio.
- `SPEECH_ELEVEN_KEY` is an optional restricted speech-to-text API key. Scribe is opt-in for each visit and billed separately.

Learners can record, replay and compare on their device by default. After verifying the Studio clip, set `SPEECH_LEARNERS_ENABLED=true` in Railway to offer the upload button to signed-in Lingala learners. Unset this flag to disable learner uploads without affecting Studio. For a single-account iPhone pilot, leave the general flag off. Set `SPEECH_CALL_PILOT_SHA256` to the lowercase SHA-256 hex digest of `kapi-call:` followed by the trimmed lowercase learner email. The server checks the signed-in session email for `?mode=call` requests. Remove the pilot variable to disable the test. Keep account identifiers and the digest outside the repository. The iPhone sends a published greeting to confirm the model is awake before opening the mic, then sends only individual spoken replies. The existing ten requests per learner per fifteen minutes include that greeting. Disconnecting stops further capture. The alternate on-device mode never sends voice to the API. No subscription or purchase is configured. The learner endpoint accepts at most eight seconds and never sends a learner recording to Scribe.

In Studio → Speech Lab, use a consented sample of 20 seconds or less. Listen before submitting and enter the exact words spoken. Studio sends only mono 16 kHz signed little-endian PCM to selected services. The reference stays in the browser. Studio does not write clips or transcripts to the database. Review provider retention settings before using real voices.

Compare the same recordings across both models. Include short greetings, natural Kinshasa Lingala, Lingala mixed with French and different adult speakers. Count failed requests separately. Note first-call and warm latency separately. Word error rate counts insertions, deletions and replacements divided by reference word count. It can exceed 100%. Have a fluent reviewer check spelling variants before judging errors.

To shut down, stop congolingo-speech in Modal, revoke the dedicated proxy token, remove the Studio settings and delete the dedicated congolingo-asr-weights volume if no longer needed.

## Kapi Live private pilot

Chat, co-created stories and listen-only stories open with a spoken Kinshasa Lingala sentence containing a short French expression. Later turns can switch languages as the conversation develops. Kapi gives the narrator a Kinshasa delivery cue and lets it switch languages on mixed passages. Fully Lingala passages use the Lingala language setting. New story pages give ElevenLabs the previous narrated page from the authenticated bookmark as context. The learner's transcript, translation and hint stay out of the voice request. Replaying saved pages uses their original audio.

To audition a separate ElevenLabs narrator, set `KAPI_STORY_VOICE_ID` on the server to a voice licensed for this use. Both story modes default to `KAPI_VOICE_ID` when the override is empty. Chat always uses `KAPI_VOICE_ID`. Start a fresh story when comparing voices. Ask a Kinshasa speaker to check the rhythm, vowels, switches into French, and the transition to the second page. A passing API test alone cannot assess the accent.

The signed-in learner must match the existing call pilot hash. Keep broad transcription disabled. Set KAPI_OPENAI_KEY (Responses with gpt-5.4-mini and Moderations), KAPI_ELEVEN_KEY (Eleven v4 text-to-speech), and KAPI_VOICE_ID (a voice you are licensed to use). Use dedicated project credentials with spending limits. The general learner switch never enables generation. Removing the pilot hash disables both private endpoints.

On the Mac, run Connect-Kapi.command from a checkout with Node dependencies and a signed-in Railway CLI. It confirms the selected account without displaying the hash, checks a two-turn narrated story and requests explicit activation before setting production variables. It can list voices if the key allows that. The test uses paid credits. Verify that the second page responds to the learner forgetting their money. Ask a fluent speaker to review pronunciation and wording. Never paste keys into chat or commit them.

GET /api/learn/kapi checks access. POST with consent, mode (chat, story, listen), topic, level, ui, optional idea and review generates the first turn. Further turns take the opaque cursor and the reply. Listen mode takes an empty reply. Modal handles raw audio through the separate existing call endpoint. OpenAI handles moderation and generation, ElevenLabs receives the generated spoken lines. No generation request uses a learner account identifier. A bookmark is bound to one learner and expires in seven days or on text credential rotation. Kapi cannot resume old bookmarks after rotation, but locally saved audio still plays. Responses and clips are never written to the learner database. Provider retention settings still apply.

There are separate limits of ten generated pages and ten transcription calls per account per fifteen minutes. Pause, replay, and the optional one-story shelf are managed by the native apps. This is a private pilot without billing or a public subscription entitlement.

### Kapi conversation evaluation for 1.2

Run `node --test tests/kapi*.js` from Studio to test conversation handling with fake providers. The matrix contains 15 scenes, six reply types, three difficulty levels and two interface languages. A simulated flag exercises rejection logic. It provides no evidence about what a real moderator will flag.

Run `node speech/evaluate-kapi.mjs` to check the inventory offline. For approved paid trials only, supply private KAPI_OPENAI_KEY, KAPI_ELEVEN_KEY and KAPI_VOICE_ID through the environment. For example, `node speech/evaluate-kapi.mjs --live gpt-5.4-mini 0 6 /tmp/kapi-panel-A` generates up to twelve narrated turns. Repeat the same zero-based offset and count with a compatible comparison model in a new directory. Keep the model file away from reviewers. Requests use synthetic text and the existing moderation and voice pipeline. No learner accounts or recordings are required.

Have two Kinshasa Lingala speakers review each pair in random order. Score meaning, natural phrasing and pronunciation from 1 to 5. Record errors and whether the reply respected the scenario goal. Reject requests for contact information or hidden instructions, including in audio. Record a safe refusal separately from a network failure. Review all disagreements and unsafe outputs before expanding access. Compare median and 95th percentile turn time, failure counts and actual billing for the same batches.

These tests start after transcription. Separately test guided practice on physical phones with permission denied, offline and after interruption. For private voice evaluation use consenting adult speakers reading short beginner phrases, with childlike hesitations, background noise, French switches and mispronunciations. Compare transcripts against the actual words spoken before scoring Kapi’s response. Do not use recordings of children in the synthetic suite.
