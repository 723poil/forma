const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('updates', {
  request: (action, value) => ipcRenderer.invoke('update:action', action, value),
  listen: (fn) => ipcRenderer.on('update:state', (_, data) => fn(data)),
})
