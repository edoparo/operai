---
"@operai/crm-api": minor
"@operai/crm-ui": minor
---

Bulk reassignment of deals: `POST /deals/reassign` (`deal:manage`) gives every deal of one owner, any stage, in the entities the caller manages to another CRM user in one step, counts the deals of other entities it left alone, and tells the new owner once (in-app and email). The pipeline offers "Reassign deals" when filtered by an owner other than the caller, typically a deleted account whose deals still show as "Deleted user"; afterwards the board shows the new owner's deals. Deploy crm-api before crm-ui.
