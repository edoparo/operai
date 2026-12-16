---
"@operai/meetings-ui": patch
---

A scheduled meeting's page opens again: it read the planned time at the top level of the meeting, where the API never sends it (it is inside `schedule`), and crashed. The delete dialog opened from that page now also says when the calendar event will be cancelled.
