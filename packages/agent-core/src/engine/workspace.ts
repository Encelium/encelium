// The task's folder is the boundary for built-in file tools and previews.
import { lstat, realpath } from "node:fs/promises";
import path from "node:path";

export class OutsideWorkspaceError extends Error {
  constructor(p: string) {
    super(`"${p}" is outside the task folder.`);
    this.name = "OutsideWorkspaceError";
  }
}

export class Workspace {
  readonly root: string;
  constructor(root: string) {
    this.root = path.resolve(root);
  }

  /** Resolve inside the selected folder without traversing links or alternate data streams. */
  async resolve(p: string): Promise<string> {
    const absolute = path.resolve(this.root, p || ".");
    const relative = path.relative(this.root, absolute);
    const parts = relative ? relative.split(path.sep) : [];
    if (path.isAbsolute(relative) || parts.some((part) => part === ".." || part.toLowerCase() === ".git" || /[:\x00-\x1f]/.test(part) ||
      (process.platform === "win32" && (/[. ]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part))))) {
      throw new OutsideWorkspaceError(p);
    }
    let target = await realpath(this.root);
    for (const part of parts) {
      target = path.join(target, part);
      const info = await lstat(target).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
        return null;
      });
      if (info?.isSymbolicLink() || (info?.isFile() && info.nlink > 1)) throw new OutsideWorkspaceError(p);
    }
    return absolute;
  }

  /** Path as shown to people and the model: relative to the task folder, forward slashes. */
  display(full: string): string {
    return path.relative(this.root, full).split(path.sep).join("/") || ".";
  }
}
