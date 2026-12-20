# VoltAgent security

Use the no-key demo for public walkthroughs. Live requests send prompts, instructions,
tool definitions and results to the selected provider. Avoid sensitive data.
Check the destination and region before saving. The key is held in tab memory.
Clear it when finished. Changing provider or endpoint clears it too.

Prefix checks reduce routing mistakes. They cannot authenticate a key or prove
who issued it. Custom endpoints require explicit trust and an unrecognized key
format. Use only an HTTPS service you control or trust. The content security
policy allows HTTPS connections for this reason. Browser extensions and scripts
running in this origin are part of the trust boundary.

Review quantities, compatibility and cost before approving live assistant adds
or swaps. The scripted demo can apply exact add and swap commands directly.
These controls cover the chat workflow. They do not isolate same-origin code.
BOM changes are local. Estimates require professional engineering review.

Run node tests/security.test.mjs after changing provider or tool handling.
Also verify cancellation, acceptance and key clearing in a browser using test data.
Never commit credentials or include them in screenshots, URLs or bug reports.
Revoke any suspected exposed key at its provider. Report security concerns
privately to the maintainer with redacted steps and the affected version.
