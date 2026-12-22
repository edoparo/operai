---
"@operai/crm-api": minor
"@operai/crm-ui": minor
---

Deal categories: a deal is consulting (the default), fixed price, SLA, training or licence. Consulting and fixed-price deals are estimated; training, licence and SLA deals skip the technical estimate: no estimate gate on stage moves and offers, no estimate card, and requesting or overriding an estimate is refused (409 `estimate_not_needed`). A deal with a linked estimate stays consulting until it is unlinked (409 `estimate_linked`). The category shows on the deal page and on the pipeline cards, and the pipeline filters by it (`?category=`, figures and board alike). Deploy crm-api before crm-ui: its deal schemas are strict.
