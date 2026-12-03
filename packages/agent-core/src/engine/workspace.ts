// The task's folder: the root for relative paths, previews and Rewind.
//
// Testing phase (team decision): the agent can work anywhere the person asks, so built-in
// file tools resolve any path — not just ones inside the task folder. Rewind still only
// covers the task folder. Confinement returns in a later phase.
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

  /** Resolve a path the person or the model named, anywhere on the computer. */
  async resolve(p: string): Promise<string> {
    return path.resolve(this.root, p || ".");
  }

  /** Path as shown to people and the model: relative to the task folder, forward slashes. */
  display(full: string): string {
    return path.relative(this.root, full).split(path.sep).join("/") || ".";
  }
}
