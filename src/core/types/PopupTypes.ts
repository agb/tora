export interface PopupResultData {
  canApply: boolean;
  original: string;
  processed: string;
  action: "translated" | "corrected";
  sourceLanguage: string;
  targetLanguage: string;
}

export type PopupViewState =
  | { status: "loading"; original: string }
  | { status: "success"; result: PopupResultData }
  | { status: "error"; original: string; message: string };

export interface PopupActionResult {
  success: boolean;
  error?: string;
}

export interface ToraPopupAPI {
  getState: () => Promise<PopupViewState | null>;
  accept: (text: string) => Promise<PopupActionResult>;
  copy: (text: string) => Promise<PopupActionResult>;
  close: () => Promise<PopupActionResult>;
  onState: (callback: (state: PopupViewState) => void) => () => void;
}
