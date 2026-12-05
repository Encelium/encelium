const { ipcRenderer } = require("electron");

ipcRenderer.on("indicator:searching", (_event, searching) => {
  document.documentElement.toggleAttribute("data-searching", searching === true);
});
