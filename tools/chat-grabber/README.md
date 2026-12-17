# 2%Ai Chat Grabber

A small Chrome extension that copies your own chats and projects from claude.ai, while you are
signed in there, into files the 2%Ai app can import. It talks only to claude.ai from inside your
own tab, never sees your password and sends nothing anywhere else.

1. Chrome, `chrome://extensions`, turn on Developer mode, Load unpacked, pick this folder.
2. Open claude.ai (signed in) and reload the tab once.
3. Click the extension, press the button. Two files land in Downloads:
   `claude-conversations-DATE.json` and `claude-projects-DATE.json`.
4. In 2%Ai, Settings, Data, Import, pick the conversations file.

The sites change without notice, so this can stop working. The official export from the account
settings is the fallback.
