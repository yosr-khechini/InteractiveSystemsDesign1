## Documentation duty (after EVERY task)
After finishing any task I give you, and before your final message, update
the project documentation:

1. AI_LOG.md, section 8 (Development prompts to Copilot): add one new row
   with the next DEV-xx ID, today's date, my prompt copied VERBATIM (never
   paraphrase it), a 1-2 sentence summary of what you did, the files you
   changed, and any problems or fixes.
2. If the task involved a bug, a design change or something that went wrong,
   also add a row to AI_LOG.md section 6 (Issues and limitations) or
   section 7 (Design decisions) with the reason.
3. REPORT_BRIEF.md: update ONLY the section titled
   "## 8. Current project status" (create it at the end of the file if it
   does not exist). Keep it short: what is built so far, what is still to do,
   and any decision that differs from PROJECT_BRIEF.md. Do not edit any other
   section of REPORT_BRIEF.md.
4. Never delete or rewrite earlier log entries. Only append or correct
   obvious typos.
5. Never invent. Do not log results, tests or screenshots that did not
   happen. If you are unsure, write [TODO: confirm].
6. End your final message with one line: "Docs updated: AI_LOG.md (DEV-xx),
   REPORT_BRIEF.md status."
