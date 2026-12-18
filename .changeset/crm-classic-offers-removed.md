---
"@operai/crm-api": minor
"@operai/crm-ui": minor
---

The classic way of making offers is gone entirely. crm-api no longer serves the old dialog's routes (draft, generate, form, edit of an offer) and refuses to change, duplicate or restore a classic template (409 `template_legacy`; archiving still works). crm-ui's Settings lists wizard templates only and the classic template editor is removed; an old link to a classic template says it is no longer used. Offers made the classic way stay listed, downloadable, markable as sent and deletable.
