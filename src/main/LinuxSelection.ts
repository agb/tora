import { execFile } from "child_process";

interface SelectionCommand {
  file: string;
  args: string[];
}

const SELECTION_COMMANDS: SelectionCommand[] = [
  { file: "wl-paste", args: ["--primary", "--no-newline"] },
  { file: "xclip", args: ["-o", "-selection", "primary"] },
  { file: "xsel", args: ["--primary", "--output"] },
];

function readCommand(command: SelectionCommand): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(command.file, command.args, {
      encoding: "utf8",
      maxBuffer: 1_000_000,
      timeout: 1_000,
      windowsHide: true,
    }, (error, stdout) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(stdout);
    });
  });
}

export async function readLinuxPrimarySelection(): Promise<string> {
  if (process.platform !== "linux") return "";

  for (const command of SELECTION_COMMANDS) {
    try {
      const text = await readCommand(command);
      if (text.trim()) return text;
    } catch {
      // Try the next desktop clipboard implementation.
    }
  }
  return "";
}
