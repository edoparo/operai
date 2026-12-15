---
"@operai/crm-ui": patch
---

The pipeline keeps its filters (entity, company, owner, type, year) in its address: going back from a deal, reloading the page or opening a shared link shows the board filtered as it was. A filter change replaces the address rather than adding a step to the browser's history.
