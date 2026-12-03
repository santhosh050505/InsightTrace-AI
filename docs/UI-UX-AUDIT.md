# Interface audit · 3 December 2026

The baseline ran against the existing development demo and separate integration database. PostgreSQL was stopped on first run. Starting the existing cluster restored all 27 backend tests. Four frontend tests, the production build and the headless Edge guest walkthrough passed. The walkthrough exercised eight sections, saved evidence and the 390 px overview. These checks establish working flows worth preserving.

| Area | Initial finding | Acceptance check |
| --- | --- | --- |
| Auth and workspaces | Local state switches forms. Reload loses the session, and signing in loses the intended workspace. Password visibility is unavailable. | Open a protected URL, sign in, reload and return to the correct destination. |
| Navigation | Hashes omit workspace identity. Unknown hashes select Overview. The mobile sidebar repeats every link above the content. | Verify history, workspace switching, unknown paths and compact navigation. |
| Visual hierarchy | Sidebar and main canvas share similar pale green tones. Page headings consume space. Active navigation, comparison metrics and error messages need clearer distinctions. | Inspect the rendered interface at four widths. |
| Data sources | Rotation and revocation execute on first click. Import errors are hidden in a hover title. Key display persists until leaving the source. | Confirm or cancel key changes, dismiss the secret, inspect import details. |
| Feedback and incidents | Metadata is mixed into long lists. Incident rows omit the recorded values behind their percentage. | Open keyboard-accessible details and read recorded evidence. |
| Reports | Detail loads history unnecessarily. Polling lacks a client limit and a failed detail request has no retry. | Reopen a saved report without model dispatch and exercise detail navigation. |
| Shared state | Request failures and successes share the same neutral message. Workspace refresh remounts the console. A late investigation start can navigate after switching workspace. | Verify pending, failure and success independently and scope navigation to the active view. |

The original blueprint, implementation brief and progress record informed the audit. Existing local changes predate this work. The app retains its SQL calculations, provider adapters and memory-only bearer session.
