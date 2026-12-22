const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("srkNative", { request: (o) => ipcRenderer.invoke("srk:request", o), saveText: (name, text) => ipcRenderer.invoke("srk:saveText", { name, text }) });
