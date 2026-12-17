import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { promisify } from "node:util";

const run = promisify(execFile);
const title = "Choose a Tetrastar workspace folder";

type Picker = { command: string; args: string[]; cancelCode?: number };

function desktopPickers(): Picker[] {
  switch (process.platform) {
    case "darwin":
      return [
        {
          command: "/usr/bin/osascript",
          args: [
            "-e",
            `try
  return POSIX path of (choose folder with prompt "${title}")
on error number -128
  return ""
end try`,
          ],
        },
      ];
    case "win32":
      return [
        {
          command: "powershell.exe",
          args: [
            "-NoProfile",
            "-STA",
            "-Command",
            `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$dialog = New-Object System.Windows.Forms.FolderBrowserDialog
$dialog.Description = '${title}'
$dialog.ShowNewFolderButton = $false
try {
  if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    [Console]::Write($dialog.SelectedPath)
  }
} finally {
  $dialog.Dispose()
}`,
          ],
        },
      ];
    case "linux": {
      if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return [];
      const kde = {
        command: "kdialog",
        args: ["--title", title, "--getexistingdirectory", homedir()],
        cancelCode: 1,
      };
      const gtk = {
        command: "zenity",
        args: ["--file-selection", "--directory", "--title", title],
        cancelCode: 1,
      };
      return process.env.XDG_CURRENT_DESKTOP?.split(":").includes("KDE")
        ? [kde, gtk]
        : [gtk, kde];
    }
    case "aix":
    case "android":
    case "cygwin":
    case "freebsd":
    case "haiku":
    case "netbsd":
    case "openbsd":
    case "sunos":
      return [];
  }
}

export async function chooseNativeDirectory(): Promise<string | null> {
  for (const { command, args, cancelCode } of desktopPickers()) {
    try {
      const { stdout } = await run(command, args, {
        timeout: 600_000,
        windowsHide: true,
      });
      return stdout.replace(/\n$/, "") || null;
    } catch (error) {
      const code =
        error instanceof Error && "code" in error ? error.code : undefined;
      if (code === "ENOENT") continue;
      if (
        cancelCode !== undefined &&
        code === cancelCode &&
        error instanceof Error &&
        "stderr" in error &&
        typeof error.stderr === "string" &&
        !/cannot open display|could not connect to display/i.test(error.stderr)
      )
        return null;
      throw error;
    }
  }
  throw new Error(
    "No native folder chooser is available in this desktop session.",
  );
}
