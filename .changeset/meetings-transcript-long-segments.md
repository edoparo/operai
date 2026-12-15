---
"@operai/meetings-api": patch
---

Transcription no longer refuses a whole part of a recording because one person spoke for a long time: a transcribed segment may now hold up to 10 000 characters (it was 4 000, shorter than the five minutes a segment may last). When Gemini's reply is still refused, the log says which rule it broke, with sizes only.
