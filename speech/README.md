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
