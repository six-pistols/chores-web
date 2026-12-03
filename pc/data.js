// Data tools in the PC nav: Sync now, Check phone inbox, Open data folder (pc_pages/data.py).
"use strict";
PC.tool({ title: "Sync now", icon: "sync", order: 10, run: () => PC.act("data.sync") });
PC.tool({ title: "Check phone inbox", icon: "inbox", order: 20, run: () => PC.act("data.inbox") });
PC.tool({ title: "Open data folder", icon: "folder", order: 30, run: () => PC.act("data.folder", {}, { quiet: true }) });
