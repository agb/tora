import { contextBridge, ipcRenderer, IpcRendererEvent } from "electron";
import {
  PopupActionResult,
  PopupViewState,
  ToraPopupAPI,
} from "../core/types/PopupTypes";

const api: ToraPopupAPI = {
  getState: () => ipcRenderer.invoke("popup:get-state") as Promise<PopupViewState | null>,
  accept: (text: string) =>
    ipcRenderer.invoke("popup:accept", text) as Promise<PopupActionResult>,
  copy: (text: string) =>
    ipcRenderer.invoke("popup:copy", text) as Promise<PopupActionResult>,
  close: () => ipcRenderer.invoke("popup:close") as Promise<PopupActionResult>,
  onState: (callback: (state: PopupViewState) => void) => {
    const subscription = (_event: IpcRendererEvent, state: PopupViewState) => {
      callback(state);
    };
    ipcRenderer.on("popup:state", subscription);
    return () => ipcRenderer.removeListener("popup:state", subscription);
  },
};

contextBridge.exposeInMainWorld("toraPopup", api);
